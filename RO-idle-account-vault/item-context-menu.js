(function (root) {
  const M = root.QuickConfigModel;
  const IMG_ID_RE = /\/(?:item|card|collection)\/(\d+)\.(?:png|webp|jpg|gif)(?:[?#]|$)/i;
  const RETRYABLE_CODES = new Set(["BUSY_CATCHING_UP", "SERVER_BUSY", "RATE_LIMITED", "REVISION_CONFLICT"]);
  let dynamicTownMapIds = new Set();
  function setTownMapIds(towns) {
    if (towns instanceof Set) {
      dynamicTownMapIds = new Set([...towns].map((t) => String(t || "").trim().toLowerCase()).filter(Boolean));
    } else if (Array.isArray(towns)) {
      dynamicTownMapIds = new Set(towns.map((t) => String(t || "").trim().toLowerCase()).filter(Boolean));
    } else if (towns && typeof towns === "object") {
      dynamicTownMapIds = new Set(Object.keys(towns).map((t) => String(t || "").trim().toLowerCase()).filter(Boolean));
    } else {
      dynamicTownMapIds = new Set();
    }
  }
  const DEFAULT_AUTO_GUARD = ["refined", "carded", "forged", "egg"];
  const GUARD_LABELS = {
    card: "卡片",
    refined: "精煉過",
    slotted: "有洞",
    carded: "插了卡",
    forged: "鍛造",
    egg: "寵物蛋",
  };
  const EQUIP_SLOT_ORDER = [
    "weapon", "shield", "headTop", "headMid", "headLow",
    "armor", "garment", "shoes", "accessory1", "accessory2", "ammo",
  ];
  const EQUIP_SLOT_LABELS = {
    headTop: "頭上",
    headMid: "頭中",
    headLow: "頭下",
    weapon: "武器",
    shield: "盾牌/副手",
    armor: "鎧甲",
    garment: "披肩",
    shoes: "鞋子",
    accessory1: "飾品1",
    accessory2: "飾品2",
    ammo: "彈藥",
  };
  const DUAL_WIELD_WEAPON_TYPES = new Set(["dagger", "1hSword", "1hAxe"]);

  function isEquippableItem(item) {
    return Boolean(item && (item.cat === "equipment" || item.cat === "ammo"));
  }

  function canCharacterEquip(character, item, equipReq = null) {
    if (!isEquippableItem(item)) return { canEquip: false, dualWield: false, reason: "not_equipment" };
    if (item.cat === "ammo") return { canEquip: true, dualWield: false, reason: "" };
    const req = equipReq?.items?.[String(item.id)];
    if (!Array.isArray(req) || !character || typeof character !== "object") {
      return { canEquip: true, dualWield: false, reason: "" };
    }
    const [equipLevel, jobSetIdx, weaponType] = req;
    const baseLv = Number(character.baseLv || 0);
    if (equipLevel && baseLv > 0 && baseLv < equipLevel) {
      return { canEquip: false, dualWield: false, reason: "level" };
    }
    const job = String(character.job || "");
    if (jobSetIdx >= 0 && job) {
      const allowed = equipReq?.jobSets?.[jobSetIdx];
      if (Array.isArray(allowed) && !allowed.includes(job)) {
        return { canEquip: false, dualWield: false, reason: "job" };
      }
    }
    const isDualWielder = job === "assassin" || job === "assassin_cross" || Number(character.skills?.AS_LEFT || 0) > 0;
    const dualWield = Boolean(isDualWielder && weaponType && DUAL_WIELD_WEAPON_TYPES.has(weaponType));
    return { canEquip: true, dualWield, reason: "" };
  }

  function planEquipActions(snapshot, item, { equipReq = null, contextHint = null } = {}) {
    if (!snapshot || typeof snapshot !== "object" || !isEquippableItem(item)) return [];
    const id = Number(item.id);
    const inv = Array.isArray(snapshot.inventory) ? snapshot.inventory : [];
    const byUid = new Map();
    for (const st of inv) {
      if (st && st.uid != null) byUid.set(st.uid, st);
    }
    const equipMap = snapshot.equipment && typeof snapshot.equipment === "object" ? snapshot.equipment : {};
    const equippedUids = new Set();
    const wornMatches = [];
    for (const slot of EQUIP_SLOT_ORDER) {
      const uid = equipMap[slot];
      if (uid == null) continue;
      equippedUids.add(uid);
      const st = byUid.get(uid);
      if (st && Number(st.itemId) === id) {
        wornMatches.push({
          slot,
          slotLabel: EQUIP_SLOT_LABELS[slot] || slot,
          uid,
          stack: st,
        });
      }
    }

    const unwornMatches = inv.filter((st) => (
      st
      && Number(st.itemId) === id
      && st.uid != null
      && !equippedUids.has(st.uid)
      && !st.unidentified
      && !st.broken
      && (Number(st.qty) || 0) > 0
    ));

    const hint = contextHint && typeof contextHint === "object" ? contextHint : {};
    const pickBestWorn = () => {
      if (!wornMatches.length) return null;
      if (hint.slotHint) {
        const bySlot = wornMatches.find((w) => w.slot === hint.slotHint);
        if (bySlot) return bySlot;
      }
      if (hint.refine != null) {
        const byRef = wornMatches.find((w) => (Number(w.stack.refine) || 0) === hint.refine);
        if (byRef) return byRef;
      }
      return wornMatches[0];
    };
    const pickBestUnworn = () => {
      if (!unwornMatches.length) return null;
      if (hint.refine != null) {
        const byRef = unwornMatches.find((st) => (Number(st.refine) || 0) === hint.refine);
        if (byRef) return byRef;
      }
      return [...unwornMatches].sort((a, b) => (Number(b.refine) || 0) - (Number(a.refine) || 0))[0];
    };

    const bestWorn = pickBestWorn();
    const bestUnworn = pickBestUnworn();
    const isAmmo = item.cat === "ammo";
    const actions = [];

    if (hint.isEquippedRow && bestWorn) {
      actions.push({
        kind: "unequip",
        icon: "📤",
        label: isAmmo
          ? "卸下箭矢"
          : wornMatches.length > 1
            ? `卸下裝備（${bestWorn.slotLabel}）`
            : "卸下裝備",
        command: { type: "unequip", slot: bestWorn.slot },
      });
      return actions;
    }

    if (bestUnworn) {
      const check = canCharacterEquip(snapshot.character, item, equipReq);
      if (check.canEquip) {
        const refTag = (Number(bestUnworn.refine) || 0) > 0 ? `（+${bestUnworn.refine}）` : "";
        actions.push({
          kind: "equip",
          icon: isAmmo ? "🏹" : "⚔",
          label: isAmmo ? "裝進箭矢欄" : `穿上裝備${refTag}`,
          command: { type: "equip", uid: bestUnworn.uid },
        });
        if (check.dualWield) {
          actions.push({
            kind: "equipLeft",
            icon: "🗡",
            label: `裝備到左手${refTag}`,
            command: { type: "equip", uid: bestUnworn.uid, hand: "left" },
          });
        }
      }
    }

    if (bestWorn) {
      actions.push({
        kind: "unequip",
        icon: "📤",
        label: isAmmo
          ? "卸下箭矢"
          : wornMatches.length > 1
            ? `卸下裝備（${bestWorn.slotLabel}）`
            : "卸下裝備",
        command: { type: "unequip", slot: bestWorn.slot },
      });
    }

    return actions;
  }

  function isTownMap(mapId, townIds = null) {
    const key = String(mapId || "").trim().toLowerCase();
    if (!key) return false;
    if (townIds instanceof Set) return townIds.has(key);
    if (Array.isArray(townIds)) return townIds.includes(key);
    return dynamicTownMapIds.has(key);
  }

  function guardHas(guard, key, id) {
    return Array.isArray(guard?.[key]) && guard[key].some(value => Number(value) === Number(id));
  }

  function protectionActions(item, guard, snap) {
    const id = Number(item.id);
    if (!Number.isSafeInteger(id) || id <= 0) return [];
    const actions = [];
    function group(op, enabledLabel, disabledLabel) {
      const active = guardHas(guard, op, id);
      actions.push({ active, label: active ? enabledLabel : disabledLabel, body: { op, ids: [id], on: !active } });
    }
    group("fav", "★ 取消收藏", "☆ 加入收藏");
    if (item.cat !== "equipment" && item.cat !== "card" && !item.isCard) {
      group("lock", "🔓 解除同類鎖定", "🔒 鎖定同類");
    } else {
      for (const st of snap?.inventory || []) {
        if (!st || Number(st.itemId) !== id || st.uid == null || !(st.qty > 0)) continue;
        const active = Boolean(st.locked);
        const detail = [st.refine ? "+" + st.refine : "", "#" + st.uid].filter(Boolean).join(" · ");
        actions.push({ active, label: (active ? "🔓 解鎖" : "🔒 鎖定") + "（" + detail + "）",
          command: { type: "lockItem", uid: st.uid, locked: !active } });
      }
    }
    return actions;
  }

  function checkItemGuard(guard, stack, itemMeta = {}) {
    if (!stack || typeof stack !== "object") return null;
    if (stack.locked) return "手動上鎖";
    const g = guard && typeof guard === "object" ? guard : {};
    const itemId = Number(stack.itemId);
    if (guardHas(g, "lock", itemId)) return "手動上鎖";
    if (guardHas(g, "fav", itemId)) return "★ 收藏";
    const isOn = (key) => {
      if (Array.isArray(g.off) && g.off.includes(key)) return false;
      return (Array.isArray(g.on) && g.on.includes(key)) || DEFAULT_AUTO_GUARD.includes(key);
    };
    const isCard = Boolean(itemMeta.isCard) || itemMeta.cat === "card" || (itemId >= 4001 && itemId <= 4600);
    if (isCard && isOn("card")) return `自動保護：${GUARD_LABELS.card}`;
    if ((Number(stack.refine) || 0) >= 1 && isOn("refined")) return `自動保護：${GUARD_LABELS.refined}`;
    if (Array.isArray(stack.cards) && stack.cards.some((c) => Number(c) > 0) && isOn("carded")) {
      return `自動保護：${GUARD_LABELS.carded}`;
    }
    if (stack.forged && isOn("forged")) return `自動保護：${GUARD_LABELS.forged}`;
    if ((Number(itemMeta.cardSlots) || 0) > 0 && isOn("slotted")) return `自動保護：${GUARD_LABELS.slotted}`;
    if (stack.pet && isOn("egg")) return `自動保護：${GUARD_LABELS.egg}`;
    const name = String(itemMeta.name || "");
    if (name && Array.isArray(g.words)) {
      const hitWord = g.words.find((w) => typeof w === "string" && w && name.includes(w));
      if (hitWord) return `關鍵字「${hitWord}」`;
    }
    return null;
  }

  function extractRowContextHint(target) {
    const el = target && target.nodeType === 1 ? target : target?.parentElement;
    if (!el) return {};
    const pqRow = el.closest?.("[data-pq-item-id], [data-pq-item-name], .pq-st-row, .pq-st-group-head");
    const row = pqRow || el.closest?.("tr, li, [role='row'], [role='option'], button[aria-selected], .border-b") || el.closest?.("button") || el;
    const text = (row.textContent || "").trim();
    const unequipBtn = row.querySelector?.('button[aria-label^="卸下"]');
    const hasUnequipText = [...(row.querySelectorAll?.("button") || [])].some((b) => b.textContent.trim() === "卸下");
    const isEquippedRow = /\[E\]/i.test(text) || Boolean(unequipBtn) || hasUnequipText;
    const dataRefine = Number(pqRow?.dataset?.pqItemRefine);
    const refMatch = text.match(/(?:^|\s)\+(\d{1,2})\s/);
    const refine = Number.isInteger(dataRefine) && dataRefine > 0 ? dataRefine : (refMatch ? Number(refMatch[1]) : null);
    let slotHint = null;
    const aria = unequipBtn?.getAttribute?.("aria-label") || text;
    for (const [slot, label] of Object.entries(EQUIP_SLOT_LABELS)) {
      if (aria.includes(label)) {
        slotHint = slot;
        break;
      }
    }
    const group = el.closest?.('[role="group"][aria-label], [role="region"][aria-label], fieldset');
    const groupLabel = group?.getAttribute?.("aria-label") || "";
    const legendText = group?.tagName === "FIELDSET"
      ? (group.querySelector?.("legend")?.textContent || "").trim()
      : "";
    const isGuildStorage = groupLabel.includes("公會倉庫") || legendText.includes("公會倉庫");
    const rowCheckbox = row.querySelector?.('input[type="checkbox"][aria-label]');
    const cbAria = rowCheckbox?.getAttribute?.("aria-label") || "";
    const isClassicStorageRow = !isGuildStorage && /^(?:取出|賣掉)\s/.test(cbAria);
    const isUi2StorageRow = !isGuildStorage && (groupLabel === "倉庫" || groupLabel === "倉庫物品資訊");
    const isEnhancedStorageRow = !isGuildStorage && (pqRow?.dataset?.pqItemWhere === "storage" || pqRow?.dataset?.pqSelList === "storage");
    const isStorageRow = Boolean(isClassicStorageRow || isUi2StorageRow || isEnhancedStorageRow);
    return { isEquippedRow, refine, slotHint, isStorageRow };
  }

  function formatMarketPrice(price) {
    const n = Math.max(0, Math.floor(Number(price) || 0));
    if (n >= 100000000) {
      const yi = Math.floor(n / 100000000);
      const wan = Math.floor((n % 100000000) / 10000);
      return wan > 0 ? `${yi}億${wan.toLocaleString()}萬 z` : `${yi}億 z`;
    }
    if (n >= 10000) {
      const wan = Math.floor(n / 10000);
      const rem = n % 10000;
      return rem > 0 ? `${wan.toLocaleString()}萬${rem.toLocaleString()} z` : `${wan.toLocaleString()}萬 z`;
    }
    return `${n.toLocaleString()} z`;
  }

  function summarizeVendingListings(shops, itemId, { curMapId = "", refine = null } = {}) {
    const id = Number(itemId);
    const listings = [];
    for (const shop of Array.isArray(shops) ? shops : []) {
      for (const it of Array.isArray(shop?.items) ? shop.items : []) {
        if (Number(it?.itemId) !== id) continue;
        const price = Number(it.price) || 0;
        const qty = Math.max(1, Math.floor(Number(it.qty) || 1));
        if (price <= 0) continue;
        listings.push({
          price,
          qty,
          refine: Number(it.refine) || 0,
          cards: Array.isArray(it.cards) ? it.cards.filter((c) => Number(c) > 0) : [],
          vendorName: String(shop.vendorName || ""),
          title: String(shop.title || ""),
          mapId: String(shop.mapId || ""),
        });
      }
    }
    listings.sort((a, b) => a.price - b.price || b.refine - a.refine);
    if (!listings.length) {
      return {
        count: 0, totalQty: 0, min: null, median: null, max: null,
        townMin: null, sameRefineCount: 0, sameRefineMin: null, topListings: [],
      };
    }
    const prices = listings.map((l) => l.price);
    const mid = Math.floor(prices.length / 2);
    const median = prices.length % 2 === 1 ? prices[mid] : Math.round((prices[mid - 1] + prices[mid]) / 2);
    const totalQty = listings.reduce((s, l) => s + l.qty, 0);
    const townHits = curMapId ? listings.filter((l) => l.mapId === curMapId) : [];
    const wantRef = Number.isInteger(refine) && refine > 0 ? refine : 0;
    const sameRefHits = wantRef > 0 ? listings.filter((l) => l.refine >= wantRef) : [];
    return {
      count: listings.length,
      totalQty,
      min: prices[0],
      median,
      max: prices[prices.length - 1],
      townMin: townHits.length ? townHits[0].price : null,
      sameRefineCount: sameRefHits.length,
      sameRefineMin: sameRefHits.length ? sameRefHits[0].price : null,
      topListings: listings.slice(0, 6),
    };
  }

  const MAX_STORAGE_WITHDRAW_ITEMS = 100;
  const MAX_INVENTORY_SLOTS = 100;

  function toWeight10(v) {
    return typeof v === "number" && Number.isFinite(v) ? Math.round(v * 10) : 0;
  }

  function resolveItemWeight(itemId, { weights = null, dropCatalog = null, storage = null } = {}) {
    const id = Number(itemId);
    const key = String(id);
    const fromWeights = weights?.[key];
    if (typeof fromWeights === "number" && Number.isFinite(fromWeights) && fromWeights >= 0) {
      return fromWeights;
    }
    const dcEntry = dropCatalog?.items?.[key];
    if (Array.isArray(dcEntry) && typeof dcEntry[3] === "number" && Number.isFinite(dcEntry[3]) && dcEntry[3] >= 0) {
      return dcEntry[3];
    }
    const held = Array.isArray(storage?.heldItems)
      ? storage.heldItems.find((d) => d && Number(d.id) === id)
      : null;
    if (held && typeof held.weight === "number" && Number.isFinite(held.weight) && held.weight >= 0) {
      return held.weight;
    }
    return null;
  }

  function planStorageWithdrawAll(snapshot, storage, itemId, {
    weights = null,
    dropCatalog = null,
    maxWithdraw = MAX_STORAGE_WITHDRAW_ITEMS,
  } = {}) {
    const id = Number(itemId);
    if (!snapshot || typeof snapshot !== "object" || !storage || typeof storage !== "object" || !Number.isInteger(id) || id <= 0) {
      return {
        ok: false, reason: "invalid", totalCount: 0, takeCount: 0, skippedCount: 0,
        fee: null, limitBy: "", items: [], command: null,
      };
    }
    const rawItems = Array.isArray(storage.items) ? storage.items : [];
    const matches = rawItems
      .filter((st) => st && Number(st.itemId) === id && st.sid != null && Math.floor(Number(st.qty) || 0) > 0)
      .sort((a, b) => (Number(a.refine) || 0) - (Number(b.refine) || 0) || Number(a.sid) - Number(b.sid));

    const totalCount = matches.length;
    if (totalCount === 0) {
      return {
        ok: false, reason: "empty", totalCount: 0, takeCount: 0, skippedCount: 0,
        fee: null, limitBy: "", items: [], command: null,
      };
    }

    const mapId = String(snapshot.mapId || "").trim();
    const rawFee = mapId && storage.fees && typeof storage.fees === "object" ? storage.fees[mapId] : null;
    const fee = typeof rawFee === "number" && Number.isFinite(rawFee)
      ? rawFee
      : (typeof rawFee === "string" && rawFee.trim() !== "" && Number.isFinite(Number(rawFee)) ? Number(rawFee) : null);

    if (snapshot.activity === "dead") {
      return {
        ok: false, reason: "dead", totalCount, takeCount: 0, skippedCount: totalCount,
        fee, limitBy: "", items: [], command: null,
      };
    }
    if (fee === null) {
      return {
        ok: false, reason: "need_town", totalCount, takeCount: 0, skippedCount: totalCount,
        fee: null, limitBy: "", items: [], command: null,
      };
    }
    const rawZeny = snapshot.zeny ?? snapshot.character?.zeny;
    const hasZeny = typeof rawZeny === "number" && Number.isFinite(rawZeny);
    if (hasZeny && rawZeny < fee) {
      return {
        ok: false, reason: "no_zeny", totalCount, takeCount: 0, skippedCount: totalCount,
        fee, limitBy: "", items: [], command: null,
      };
    }

    const inv = Array.isArray(snapshot.inventory) ? snapshot.inventory : [];
    const freeSlots = Math.max(0, MAX_INVENTORY_SLOTS - inv.length);
    if (freeSlots <= 0) {
      return {
        ok: false, reason: "no_slots", totalCount, takeCount: 0, skippedCount: totalCount,
        fee, limitBy: "slots", items: [], command: null,
      };
    }

    const weight = snapshot.weight;
    const weightMax = snapshot.derived?.weightMax;
    const hasWeight = typeof weight === "number" && Number.isFinite(weight)
      && typeof weightMax === "number" && Number.isFinite(weightMax) && weightMax > 0;
    const unitWeight = resolveItemWeight(id, { weights, dropCatalog, storage });
    const unitWeight10 = unitWeight != null ? toWeight10(unitWeight) : 0;
    const freeWeight10 = hasWeight ? Math.max(0, toWeight10(weightMax) - toWeight10(weight)) : Infinity;

    let maxByWeight = totalCount;
    if (hasWeight && unitWeight10 > 0) {
      maxByWeight = Math.floor(freeWeight10 / unitWeight10);
      if (maxByWeight <= 0) {
        return {
          ok: false, reason: "overweight", totalCount, takeCount: 0, skippedCount: totalCount,
          fee, limitBy: "weight", items: [], command: null,
        };
      }
    }

    const cap = Math.max(1, Math.min(MAX_STORAGE_WITHDRAW_ITEMS, Math.floor(Number(maxWithdraw) || MAX_STORAGE_WITHDRAW_ITEMS)));
    const takeCount = Math.min(totalCount, freeSlots, maxByWeight, cap);

    let limitBy = "";
    if (takeCount < totalCount) {
      const reasons = [];
      if (freeSlots < totalCount && freeSlots <= takeCount) reasons.push("slots");
      if (maxByWeight < totalCount && maxByWeight <= takeCount) reasons.push("weight");
      if (cap < totalCount && cap <= takeCount && reasons.length === 0) reasons.push("cap");
      limitBy = reasons.join("+") || "cap";
    }

    const picked = matches.slice(0, takeCount);
    const items = picked.map((st) => ({
      sid: Number(st.sid),
      qty: Math.max(1, Math.floor(Number(st.qty) || 1)),
    }));

    return {
      ok: true,
      reason: "",
      totalCount,
      takeCount,
      skippedCount: totalCount - takeCount,
      fee,
      limitBy,
      items,
      command: { type: "storageWithdraw", items },
    };
  }

  function formatStorageWithdrawLabel(plan) {
    if (!plan || !plan.totalCount) return "";
    const feeSuffix = plan.fee != null && plan.fee > 0 ? ` · ${plan.fee} Zeny` : "";
    if (plan.ok) {
      if (plan.takeCount === plan.totalCount) {
        return `全部取出（倉庫 ×${plan.totalCount}${feeSuffix}）`;
      }
      const limitLabel = plan.limitBy === "slots"
        ? "背包剩餘格數"
        : plan.limitBy === "weight"
          ? "負重上限"
          : plan.limitBy === "slots+weight"
            ? "格數與負重"
            : "單次上限";
      return `取出 ${plan.takeCount}／${plan.totalCount} 件（受${limitLabel}限制${feeSuffix}）`;
    }
    const reasonText = plan.reason === "need_town"
      ? "需在卡普拉城鎮"
      : plan.reason === "dead"
        ? "死亡狀態無法存取"
        : plan.reason === "no_zeny"
          ? `Zeny 不足 ${plan.fee}`
          : plan.reason === "no_slots"
            ? "背包已滿"
            : plan.reason === "overweight"
              ? "負重不足"
              : "無法取出";
    return `全部取出（倉庫 ×${plan.totalCount} · ${reasonText}）`;
  }

  function planInventoryBulkAction(snapshot, itemId, kind, { guard = null, itemMeta = {} } = {}) {
    const id = Number(itemId);
    if (!snapshot || typeof snapshot !== "object" || !Number.isInteger(id) || id <= 0) {
      return { ok: false, reason: "invalid", inTown: false, eligible: [], skipped: [], totalQty: 0, commands: [] };
    }
    const inTown = isTownMap(snapshot.mapId);
    const inv = Array.isArray(snapshot.inventory) ? snapshot.inventory : [];
    const equip = snapshot.equipment && typeof snapshot.equipment === "object" ? snapshot.equipment : {};
    const equippedUids = new Set(Object.values(equip).filter((uid) => uid != null).map(String));

    const eligible = [];
    const skipped = [];
    for (const st of inv) {
      if (!st || Number(st.itemId) !== id || st.uid == null) continue;
      const qty = Math.max(0, Math.floor(Number(st.qty) || 0));
      if (qty <= 0) continue;
      if (equippedUids.has(String(st.uid))) {
        skipped.push({ uid: st.uid, qty, reason: "裝備中" });
        continue;
      }
      if (st.bound) {
        skipped.push({ uid: st.uid, qty, reason: "帳號綁定" });
        continue;
      }
      const guardReason = checkItemGuard(guard, st, itemMeta);
      if (guardReason) {
        skipped.push({ uid: st.uid, qty, reason: guardReason });
        continue;
      }
      eligible.push({ uid: st.uid, qty });
    }

    const totalQty = eligible.reduce((sum, s) => sum + s.qty, 0);
    if (kind === "sellAll" && !inTown) {
      return { ok: false, reason: "need_town", inTown, eligible, skipped, totalQty, commands: [] };
    }
    if (eligible.length === 0) {
      return {
        ok: false,
        reason: skipped.length > 0 ? "all_protected" : "empty",
        inTown,
        eligible,
        skipped,
        totalQty: 0,
        commands: [],
      };
    }

    const commands = [];
    if (kind === "discardAll") {
      for (const st of eligible) {
        commands.push({ type: "discard", uid: st.uid, qty: st.qty });
      }
    } else if (kind === "sellAll") {
      if (eligible.length === 1) {
        commands.push({ type: "sell", uid: eligible[0].uid, qty: eligible[0].qty });
      } else {
        const CHUNK = 100;
        for (let i = 0; i < eligible.length; i += CHUNK) {
          commands.push({ type: "sellBatch", uids: eligible.slice(i, i + CHUNK).map((s) => s.uid) });
        }
      }
    }
    return { ok: true, reason: "", inTown, eligible, skipped, totalQty, commands };
  }

  function singleBagActions(snap, item, guard) {
    const actions = [];
    const stacks = (snap.inventory || []).filter(st => st && st.uid != null
      && Number(st.itemId) === Number(item.id) && Number(st.qty) > 0);
    const consumable = ["hp", "sp", "hpsp", "buff", "consumable"].includes(item.cat);
    if (consumable && Number(item.id) !== 900001) {
      const st = stacks.find(st => !st.locked && !guard?.lock?.some(id => Number(id) === Number(item.id)));
      if (st) actions.push({ label: "使用 1 個", command: { type: "useItem", uid: st.uid } });
    }
    const plan = planInventoryBulkAction(snap, item.id, "discardAll", { guard, itemMeta: item });
    for (const { uid } of plan.eligible) {
      const st = stacks.find(x => x.uid === uid);
      const detail = [st.refine ? "+" + st.refine : "", stacks.length > 1 ? "#" + uid : ""].filter(Boolean);
      actions.push({
        label: "丟棄 1 個" + (detail.length ? "（" + detail.join(" · ") + "）" : ""),
        command: { type: "discard", uid, qty: 1 },
      });
    }
    return actions;
  }

  function extractItemIdFromImgSrc(src) {
    const m = String(src || "").match(IMG_ID_RE);
    if (!m) return 0;
    const id = Number(m[1]);
    return Number.isInteger(id) && id > 0 ? id : 0;
  }

  function cleanCandidateText(raw) {
    return String(raw || "")
      .replace(/\[(?:E|壞|損壞)\]/gi, " ")
      .replace(/[🔒🔓★☆◆◇•·]/g, " ")
      .replace(/\+\d+\s*/g, "")
      .replace(/\s*\[\d+\]/g, "")
      .replace(/\s*[×xX]\s*\d[\d,]*/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function buildItemLookupIndex(itemLabels = [], dropCatalog = null) {
    const byId = new Map();
    const exactByName = new Map();
    const register = (id, name, cat = "etc", cardSlots = 0) => {
      const nid = Number(id);
      const cleanName = String(name || "").trim();
      if (!Number.isInteger(nid) || nid <= 0 || !cleanName) return;
      const existing = byId.get(nid);
      const isCard = cat === "card" || (nid >= 4001 && nid <= 4600);
      const rec = {
        id: nid,
        name: cleanName,
        cat: existing?.cat && existing.cat !== "etc" ? existing.cat : cat,
        cardSlots: Math.max(Number(cardSlots) || 0, Number(existing?.cardSlots) || 0),
        isCard: isCard || Boolean(existing?.isCard),
      };
      byId.set(nid, rec);
      if (!exactByName.has(cleanName)) exactByName.set(cleanName, new Set());
      exactByName.get(cleanName).add(nid);
    };

    if (dropCatalog && dropCatalog.items && typeof dropCatalog.items === "object") {
      for (const [idStr, info] of Object.entries(dropCatalog.items)) {
        if (!Array.isArray(info)) continue;
        register(Number(idStr), info[0], String(info[1] || "etc"), Number(info[4]) || 0);
      }
    }
    if (Array.isArray(itemLabels)) {
      for (const entry of itemLabels) {
        if (Array.isArray(entry)) {
          register(entry[0], entry[1], String(entry[2] || "etc"), 0);
        } else if (entry && typeof entry === "object") {
          register(entry.id, entry.name, String(entry.cat || "etc"), Number(entry.cardSlots) || 0);
        }
      }
    }

    // Sorted longest-first for substring matching inside combat logs / drop lines
    const namesLongestFirst = [...exactByName.entries()]
      .filter(([nm]) => nm.length >= 2)
      .sort((a, b) => b[0].length - a[0].length);

    return { byId, exactByName, namesLongestFirst };
  }

  function matchItemNameFromText(rawText, index) {
    if (!index || !rawText) return null;
    const raw = String(rawText).trim();
    if (!raw || raw.length > 260) return null;
    const cleaned = cleanCandidateText(raw);
    if (!cleaned) return null;

    const beforeParen = cleaned.replace(/\s*[（(].*$/, "").trim();
    const name = [cleaned, beforeParen].find(n => index.exactByName.has(n))
      || (cleaned.length <= 140 && index.namesLongestFirst.find(([n]) => cleaned.includes(n))?.[0]);
    if (!name) return null;
    return resolveVariant(index, name, raw);
  }

  function slotsAfterName(raw, name) {
    const pos = raw.indexOf(name);
    if (pos < 0 || raw.indexOf(name, pos + name.length) >= 0) return null;
    const suffix = raw.slice(pos + name.length).normalize("NFKC");
    // Card affixes can appear between the displayed name and the slot count.
    const affixed = suffix.match(/^[^\d\[\]×。]{0,24}\[\s*([0-4])\s*\]/u);
    if (affixed) return Number(affixed[1]);
    const match = suffix.match(/^\s*(?:[\[［【(（]\s*(\d+)\s*(?:洞|孔)?\s*[\]］】)）]|(\d+)\s*[洞孔]|(無洞|無孔))/);
    return match ? Number(match[1] ?? match[2] ?? 0) : null;
  }

  function resolveVariant(index, name, raw) {
    const variants = [...index.exactByName.get(name)].map(id => index.byId.get(id));
    const slots = slotsAfterName(raw, name);
    const matches = slots == null ? variants : variants.filter(v => v.cardSlots === slots);
    if (matches.length === 1) return matches[0];
    return { name, variants: matches.length ? matches : variants };
  }

  function hasRarePickup(config, id) {
    return Array.isArray(config?.rarePickup) && config.rarePickup.some(value => Number(value) === Number(id));
  }

  function applyItemMenuActionToSnapshot(model, snapshot, itemId, action, mode = "add") {
    if (!model || !snapshot || typeof snapshot !== "object" || !snapshot.config) {
      return { ok: false, commands: [], changed: false, active: false, note: "缺少角色設定" };
    }
    const id = Number(itemId);
    if (!Number.isInteger(id) || id <= 0) {
      return { ok: false, commands: [], changed: false, active: false, note: "無效道具 ID" };
    }
    const baseConfig = model.ensureDraftShape(snapshot.config);
    const draft = model.clone(baseConfig);
    let actionRes = { ok: true, changed: 0, active: false, note: "" };

    if (action === "removeRarePickup") {
      // Remove only this item, including shared multi-map entries without splitting them.
      draft.rarePickup = draft.rarePickup.filter(value => Number(value) !== id);
      draft.mapOverrides = draft.mapOverrides.filter(entry => {
        if (!hasRarePickup(entry, id)) return true;
        entry.rarePickup = entry.rarePickup.filter(value => Number(value) !== id);
        if (entry.rarePickup.length) return true;
        delete entry.rarePickup;
        return Object.keys(entry).some(key => key !== "maps");
      });
    } else if (mode === "clear" || action === "clear") {
      actionRes = model.applyBulkLootAction(draft, [id], "clear");
    } else if (mode === "toggle") {
      actionRes = model.toggleSingleLootAction(draft, id, action);
    } else {
      // mode === "add": ensure enabled globally
      actionRes = { ...model.applyBulkLootAction(draft, [id], action), active: true };
    }

    if (!actionRes || !actionRes.ok) {
      return { ok: false, commands: [], changed: false, active: false, note: actionRes?.note || "套用失敗" };
    }

    const syncMode = model.recommendSyncMode(snapshot);
    const savePlan = model.buildSaveCommands(snapshot, baseConfig, draft, { syncMode });
    return {
      ok: true,
      commands: savePlan.commands,
      changed: savePlan.commands.length > 0,
      active: Boolean(actionRes.active),
      syncedProfiles: savePlan.syncedProfiles || [],
      note: actionRes.note || "",
    };
  }

  function hasItemConfig(snap, id) {
    const cfg = snap?.config;
    return !!cfg && typeof cfg === "object" && !Array.isArray(cfg)
      && Object.keys(cfg).length > 0
      && (snap.character?.id == null || String(snap.character.id) === String(id));
  }

  function itemRuleStatus(model, snap, itemId) {
    const rules = model.summarizeItemLootRules(snap.config, itemId);
    const labels = [...rules.global.labels];
    const here = rules.mapOverrides.find(r => String(r.mapId) === String(snap.mapId));
    if (here) labels.push("本圖：" + here.labels.join("・"));
    const others = rules.mapOverrides.length - (here ? 1 : 0);
    if (others) labels.push("另有 " + others + " 張地圖設定");
    return labels.length ? "本角目前：" + labels.join("・") : "本角目前：尚未設定";
  }

  const INLINE_INFO_BTN_SELECTOR = 'button[aria-label$="的物品資訊"][aria-expanded]';
  const UI2_STORAGE_INFO_BTN_SELECTOR = 'button[aria-label$="的物品資訊"][aria-pressed]';

  function matchGuardActionButton(text, op) {
    const trimmed = String(text || "").trim();
    if (op === "fav") return /^(?:★|☆)?\s*(?:取消)?收藏$/u.test(trimmed);
    if (op === "lock") return /^(?:🔒|🔓)?\s*(?:上鎖這種道具|解除上鎖)$/u.test(trimmed);
    return false;
  }

  function findNativeGuardTarget(target) {
    const el = target && target.nodeType === 1 ? target : target?.parentElement;
    if (!el || typeof el.closest !== "function") return null;

    // 1. Classic Storage / CharacterPanel expandable row
    const inlineRow = el.closest("li, tr, [role='row']");
    if (inlineRow && inlineRow.querySelectorAll?.(INLINE_INFO_BTN_SELECTOR).length === 1) {
      return { kind: "inline-row", row: inlineRow };
    }

    // 2. Right-clicked directly inside an already-open 物品資訊 / 道具詳情 / 倉庫物品資訊 panel
    const detailRegion = el.closest('[role="region"][aria-label="道具詳情"], [role="region"][aria-label="倉庫物品資訊"]');
    if (detailRegion) {
      return { kind: "open-detail", panel: detailRegion };
    }
    const classicDetail = el.closest(".xp-group");
    if (classicDetail && classicDetail.querySelector?.('button[aria-label="關閉物品資訊"]')) {
      return { kind: "open-detail", panel: classicDetail };
    }

    // 3. UI2 Backpack (Grid CardGrid or List ListDetail)
    const ui2Grid = el.closest('[role="group"][aria-label="道具"]');
    if (ui2Grid) {
      const itemEl = el.closest("button[aria-selected]");
      if (itemEl && itemEl.parentElement === ui2Grid) {
        return {
          kind: "bag-ui2",
          itemEl,
          listEl: ui2Grid,
          detailEl: ui2Grid.parentElement?.querySelector?.('[role="region"][aria-label="道具詳情"]') || null,
          pageRoot: ui2Grid.closest?.(".flex.flex-col") || ui2Grid.parentElement?.parentElement?.parentElement || null,
        };
      }
    }
    const ui2List = el.closest('[role="listbox"][aria-label="道具"]');
    if (ui2List) {
      const itemEl = el.closest('[role="option"][aria-selected]');
      if (itemEl && itemEl.parentElement === ui2List) {
        return {
          kind: "bag-ui2",
          itemEl,
          listEl: ui2List,
          detailEl: ui2List.parentElement?.querySelector?.('[role="region"][aria-label="道具詳情"]') || null,
          pageRoot: ui2List.closest?.(".flex.flex-col") || ui2List.parentElement?.parentElement?.parentElement || null,
        };
      }
    }

    // 4. Classic Backpack (InventoryPanel table.xp-table)
    const classicRow = el.closest("table.xp-table tbody tr[aria-selected]");
    if (classicRow) {
      const scrollEl = classicRow.closest(".xp-sunken");
      const panelRoot = scrollEl?.parentElement?.parentElement || null;
      if (panelRoot && panelRoot.querySelector?.('input[aria-label="搜尋物品"]')) {
        return {
          kind: "bag-classic",
          row: classicRow,
          listEl: classicRow.closest("tbody"),
          scrollEl,
          panelRoot,
        };
      }
    }

    // 5. UI2 Storage (StoragePage Grid or List with ⓘ info button)
    const ui2Storage = el.closest('[role="group"][aria-label="倉庫"]');
    if (ui2Storage) {
      let cur = el;
      while (cur && cur !== ui2Storage && cur.parentElement !== ui2Storage) {
        cur = cur.parentElement;
      }
      if (cur && cur !== ui2Storage) {
        const infoBtns = cur.querySelectorAll?.(UI2_STORAGE_INFO_BTN_SELECTOR);
        if (infoBtns && infoBtns.length === 1) {
          return {
            kind: "storage-ui2",
            infoBtn: infoBtns[0],
            listEl: ui2Storage,
            pageRoot: ui2Storage.parentElement || null,
          };
        }
      }
    }

    return null;
  }

  const exported = {
    hasItemConfig,
    itemRuleStatus,
    setTownMapIds,
    isTownMap,
    isEquippableItem,
    canCharacterEquip,
    planEquipActions,
    checkItemGuard,
    protectionActions,
    matchGuardActionButton,
    findNativeGuardTarget,
    extractRowContextHint,
    formatMarketPrice,
    summarizeVendingListings,
    planStorageWithdrawAll,
    formatStorageWithdrawLabel,
    planInventoryBulkAction,
    singleBagActions,
    extractItemIdFromImgSrc,
    cleanCandidateText,
    buildItemLookupIndex,
    matchItemNameFromText,
    applyItemMenuActionToSnapshot,
  };

  root.PQItemContextMenu = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }

  // Only attach browser UI listeners when running inside a playpq.com web page
  if (typeof document === "undefined" || typeof window === "undefined" || !root.chrome?.runtime?.getURL) {
    return;
  }
  if (!/^https:\/\/playpq\.com$/i.test(window.location.origin)) {
    return;
  }

  const ACTION_LABELS = {
    removeRarePickup: "必撿",
    discard: "丟棄清單",
    sell: "回城賣出",
    storage: "自動存倉",
    clear: "全部處理規則",
  };

  let lookupIndex = null;
  let dropCatalogCache = null;
  let equipReqCache = null;
  let marketWeightsCache = null;
  let marketTownsCache = null;
  const vendingPriceCache = new Map(); // itemId -> { at, shops, truncated, total }
  let catalogLoading = null;
  let menuEl = null;
  let toastEl = null;
  let toastTimer = null;
  let busy = false;

  // Fast in-memory caches populated from live game SSE/fetch traffic + API calls
  const CACHE_CHARS_TTL_MS = 60000;
  const CACHE_GUARD_TTL_MS = 60000;
  const CACHE_SNAP_FRESH_MS = 5000;
  const CACHE_SNAP_MAX_AGE_MS = 60000;
  const MAX_SNAP_CACHE = 2;
  const IDLE_RELEASE_MS = 180000;
  const HIDDEN_RELEASE_MS = 60000;
  let charsCache = null; // { list, withParty, at }
  let guardCache = null; // { guard, at }
  const snapCacheById = new Map(); // charId -> { snap, at }
  const charIdByName = new Map(); // name -> charId
  const inflightSnap = new Map(); // charId -> Promise
  let idleReleaseTimer = 0;

  function pruneSnapCache(now = Date.now()) {
    for (const [cid, entry] of snapCacheById) {
      if (!entry || now - entry.at > CACHE_SNAP_MAX_AGE_MS) snapCacheById.delete(cid);
    }
    while (snapCacheById.size > MAX_SNAP_CACHE) {
      const oldestKey = snapCacheById.keys().next().value;
      if (oldestKey === undefined) break;
      snapCacheById.delete(oldestKey);
    }
  }

  function releaseIdleCaches(includeCatalog = false) {
    if (menuEl || busy) {
      scheduleIdleRelease(IDLE_RELEASE_MS, includeCatalog);
      return;
    }
    charsCache = null;
    guardCache = null;
    snapCacheById.clear();
    if (includeCatalog) {
      lookupIndex = null;
      dropCatalogCache = null;
      equipReqCache = null;
      marketWeightsCache = null;
      catalogLoading = null;
    }
  }

  function scheduleIdleRelease(delayMs = IDLE_RELEASE_MS, includeCatalog = false) {
    clearTimeout(idleReleaseTimer);
    idleReleaseTimer = setTimeout(() => releaseIdleCaches(includeCatalog), delayMs);
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      scheduleIdleRelease(HIDDEN_RELEASE_MS, true);
    } else {
      scheduleIdleRelease(IDLE_RELEASE_MS, false);
      if (!lookupIndex) void ensureIndex();
    }
  });

  const configJsonCache = new WeakMap();
  function cachedConfigJson(cfg) {
    if (!cfg || typeof cfg !== "object") return "";
    let s = configJsonCache.get(cfg);
    if (s === undefined) {
      s = JSON.stringify(cfg);
      configJsonCache.set(cfg, s);
    }
    return s;
  }

  function recordLiveSnapshot(charId, snap, verified = false) {
    if (!snap || typeof snap !== "object") return;
    const cid = String(charId || snap.character?.id || "");
    if (!cid || (snap.character?.id != null && String(snap.character.id) !== cid)) return;
    pruneSnapCache();
    // Partial stream events must never replace a full response or renew its TTL.
    if (verified) {
      snapCacheById.delete(cid);
      snapCacheById.set(cid, { snap, at: Date.now() });
      pruneSnapCache();
    } else if (hasItemConfig(snap, cid)) {
      const prev = snapCacheById.get(cid);
      if (prev && prev.snap.config !== snap.config && cachedConfigJson(prev.snap.config) !== cachedConfigJson(snap.config)) {
        snapCacheById.delete(cid);
      } else if (prev && Array.isArray(snap.inventory) && snap.equipment) {
        prev.snap = { ...prev.snap, ...snap };
      }
    } else {
      const prev = snapCacheById.get(cid);
      if (prev && Array.isArray(snap.inventory) && snap.equipment) {
        prev.snap = { ...prev.snap, ...snap, config: prev.snap.config, profiles: prev.snap.profiles };
      }
    }
    const nm = String(snap.character?.name || "").trim();
    if (nm) charIdByName.set(nm, cid);
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || msg.source !== "ro-vault-log-stream") return;
    if (msg.type === "snapshot" && msg.snapshot) {
      recordLiveSnapshot(msg.characterId, msg.snapshot);
    } else if (msg.type === "guard" && msg.guard && typeof msg.guard === "object") {
      guardCache = { guard: msg.guard, at: Date.now() };
    } else if (msg.type === "characters" && Array.isArray(msg.characters)) {
      const list = [];
      for (const ch of msg.characters) {
        if (ch && ch.id != null) {
          const item = { id: String(ch.id), name: String(ch.name || ch.id) };
          list.push(item);
          charIdByName.set(item.name, item.id);
        }
      }
      if (list.length) charsCache = { list, withParty: false, at: Date.now() };
    }
  });

  if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.pq_cat_meta_v1) {
        lookupIndex = null;
        dropCatalogCache = null;
        equipReqCache = null;
        marketWeightsCache = null;
        catalogLoading = null;
      }
    });
  }

  async function ensureIndex() {
    if (lookupIndex) return lookupIndex;
    if (catalogLoading) return catalogLoading;
    catalogLoading = (async () => {
      const res = await chrome.runtime.sendMessage({
        type: "ro-vault:get-catalogs",
        keys: ["itemLabels", "dropCatalog", "equipReq", "marketTowns", "marketWeights"],
      }).catch(() => null);
      const data = res?.ok && res.catalogs ? res.catalogs : {};
      const labels = Array.isArray(data.itemLabels) ? data.itemLabels : [];
      const dc = data.dropCatalog && typeof data.dropCatalog === "object" ? data.dropCatalog : null;
      const eqReq = data.equipReq && typeof data.equipReq === "object" ? data.equipReq : null;
      const weights = data.marketWeights && typeof data.marketWeights === "object" ? data.marketWeights : null;
      if (data.marketTowns && typeof data.marketTowns === "object") {
        setTownMapIds(data.marketTowns);
        marketTownsCache = data.marketTowns;
      }
      dropCatalogCache = dc;
      equipReqCache = eqReq;
      marketWeightsCache = weights;
      lookupIndex = buildItemLookupIndex(labels, dc);
      scheduleIdleRelease(document.hidden ? HIDDEN_RELEASE_MS : IDLE_RELEASE_MS, document.hidden);
      return lookupIndex;
    })();
    return catalogLoading;
  }

  // Only preload catalog when tab is actually visible; background tabs stay zero-footprint until used
  if (!document.hidden) {
    void ensureIndex();
  }
  try {
    window.postMessage({ source: "ro-vault-ctx-req", type: "sync" }, window.location.origin);
  } catch {}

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
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent)
        .join("")
        .trim();
      if (modern) return modern;
    }
    return document.querySelector(".cz-brand-sub")?.textContent?.trim() || "";
  }

  function findItemRowContainer(el) {
    if (!el) return null;
    const direct = el.closest(
      "[data-pq-item-id], [data-pq-item-name], .pq-st-row, .pq-st-group-head, .pq-vd-item-row, .pq-vd-setup-row, .pq-vd-group-head, li, tr, [role='row'], [role='option'], button[aria-selected], .border-b, .chat-item-link"
    );
    if (direct) return direct;

    // UI2 Backpack / Storage list & grid: direct child of [role="group"], [role="listbox"], [role="grid"]
    const listGroup = el.closest('[role="group"][aria-label], [role="listbox"], [role="grid"]');
    if (listGroup && listGroup !== el) {
      let cur = el;
      while (cur && cur.parentElement && cur.parentElement !== listGroup) {
        cur = cur.parentElement;
      }
      if (cur && cur.parentElement === listGroup) return cur;
    }

    // Fallback: walk up at most 3 ancestors to find a single-item row wrapper (e.g. Classic/UI2 flex div)
    const infoSelector = 'button[aria-label$="的物品資訊"]';
    const iconSelector = 'img[src*="/item/"], img[src*="/card/"], img[src*="/collection/"]';
    let cur = el;
    for (let depth = 0; cur && depth < 4; depth += 1, cur = cur.parentElement) {
      if (cur === document.body || cur === document.documentElement) break;
      if (cur.matches?.("tbody, ul, ol, main, section, [role='group'], [role='listbox'], [role='grid']")) break;
      const infos = cur.querySelectorAll?.(infoSelector);
      if (infos && infos.length === 1) return cur;
      const icons = cur.querySelectorAll?.(iconSelector);
      if (icons && icons.length === 1 && (cur.textContent || "").trim().length <= 180) return cur;
    }
    return null;
  }

  function detectItemAtTarget(target, index) {
    if (!target || !index) return null;
    const el = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
    if (!el || el.closest("#pq-ctx-menu, #pq-ctx-toast")) return null;
    if (el.closest("input:not([type='checkbox']):not([type='radio']), textarea, select, [contenteditable='true']")) return null;

    // 1. Explicit data-pq-item-id / data-pq-item-name from our Storage / Vending / Mail rows (exact ID, full-row hit area!)
    const pqRow = el.closest("[data-pq-item-id], [data-pq-item-name]");
    if (pqRow) {
      const rawId = Number(pqRow.dataset.pqItemId);
      if (Number.isInteger(rawId) && rawId > 0) {
        const hit = index.byId.get(rawId);
        if (hit) return hit;
        return {
          id: rawId,
          name: pqRow.dataset.pqItemName || `道具 #${rawId}`,
          cat: "etc",
          cardSlots: 0,
          isCard: rawId >= 4001 && rawId <= 4600,
        };
      }
      if (pqRow.dataset.pqItemName) {
        const nameHit = matchItemNameFromText(pqRow.dataset.pqItemName, index);
        if (nameHit) return nameHit;
      }
    }

    // 2. Native Backpack / Storage / Chat rows (Classic + UI2 list/grid)
    const container = findItemRowContainer(el);
    const infoSelector = 'button[aria-label$="的物品資訊"]';
    const row = container || el.closest("button");
    const labels = container?.querySelectorAll?.(infoSelector);
    const info = el.closest(infoSelector) || (labels?.length === 1 ? labels[0] : null);
    if (info) {
      const aria = (info.getAttribute("aria-label") || "").trim();
      const label = (info.textContent || "").trim();
      // In UI2, info button text is just "ⓘ", so fall back to aria-label ("傑勒比結晶 的物品資訊")
      const candidate = label && label !== "ⓘ" && label !== "i" ? label : aria;
      const hit = matchItemNameFromText(candidate, index) || (candidate !== aria ? matchItemNameFromText(aria, index) : null);
      if (hit) {
        if (hit.variants && slotsAfterName(aria, hit.name) != null) return resolveVariant(index, hit.name, aria);
        if (hit.variants && row?.textContent && slotsAfterName(row.textContent, hit.name) != null) {
          return resolveVariant(index, hit.name, row.textContent);
        }
        return hit;
      }
    }
    let img = el.tagName === "IMG" ? el : null;
    if (!img && row) {
      const icons = row.querySelectorAll('img[src*="/item/"], img[src*="/card/"], img[src*="/collection/"]');
      if (icons.length === 1) img = icons[0];
    }
    const id = img && extractItemIdFromImgSrc(img.getAttribute("src") || img.src);
    const icon = id && index.byId.get(id);
    const texts = [];
    for (let node = el, depth = 0; node && depth < 4; node = node.parentElement, depth++) {
      if (node === document.body) break;
      for (const value of [node.textContent, node.title, node.getAttribute?.("aria-label"), node.alt]) {
        const text = value?.trim();
        if (text && text.length <= 200) texts.push(text);
      }
      if (node === row) break;
    }
    if (row && (row.textContent || "").length <= 200) texts.push(row.textContent.trim());
    if (icon) {
      if (index.exactByName.get(icon.name)?.size > 1) {
        // Shared sprites and their alt text cannot identify the selected variant.
        const visible = [el.textContent, row?.textContent, el.parentElement?.textContent]
          .find(t => t && t.length <= 200 && slotsAfterName(t, icon.name) != null);
        return resolveVariant(index, icon.name, visible || "");
      }
      return icon;
    }
    if (id) return { id, name: `道具 #${id}`, cat: "etc", cardSlots: 0, isCard: id >= 4001 && id <= 4600 };
    for (const text of texts) {
      const hit = matchItemNameFromText(text, index);
      if (!hit) continue;
      if (!hit.variants) return hit;
      const marked = texts.find(t => slotsAfterName(t, hit.name) != null);
      return marked ? resolveVariant(index, hit.name, marked) : hit;
    }
    return null;
  }

  function showToast(text, tone = "ok") {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.id = "pq-ctx-toast";
      toastEl.className = "pq-ctx-toast";
      toastEl.title = "點擊關閉";
      toastEl.addEventListener("click", () => {
        if (toastTimer) clearTimeout(toastTimer);
        toastEl.hidden = true;
      });
      document.body.append(toastEl);
    }
    toastEl.textContent = text;
    toastEl.dataset.tone = tone;
    toastEl.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    if (tone !== "busy") {
      toastTimer = setTimeout(() => {
        if (toastEl) toastEl.hidden = true;
      }, tone === "error" ? 5000 : 3500);
    }
  }

  function closeMenu() {
    if (menuEl) {
      menuEl.remove();
      menuEl = null;
    }
  }

  async function fetchAccountCharacters({ includeParty = false, force = false } = {}) {
    const now = Date.now();
    if (
      !force
      && charsCache
      && now - charsCache.at < CACHE_CHARS_TTL_MS
      && (!includeParty || charsCache.withParty)
    ) {
      return charsCache.list;
    }
    const res = await fetch("/api/characters", { credentials: "same-origin", signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`無法讀取角色清單（HTTP ${res.status}）`);
    const data = await res.json();
    const primary = Array.isArray(data?.characters) ? data.characters : [];
    const byId = new Map();
    const addChar = (ch) => {
      if (ch && ch.id != null && !byId.has(String(ch.id))) {
        const rec = { id: String(ch.id), name: String(ch.name || ch.id) };
        byId.set(rec.id, rec);
        charIdByName.set(rec.name, rec.id);
      }
    };
    primary.forEach(addChar);
    if (includeParty) {
      const seed = primary.find((ch) => ch && ch.id != null);
      if (seed) {
        try {
          const partyRes = await fetch(`/api/characters/${encodeURIComponent(seed.id)}/party`, {
            credentials: "same-origin",
            signal: AbortSignal.timeout(6000),
          });
          if (partyRes.ok) {
            const partyData = await partyRes.json();
            if (Array.isArray(partyData?.own)) partyData.own.forEach(addChar);
          }
        } catch {}
      }
    }
    const list = [...byId.values()];
    charsCache = { list, withParty: includeParty, at: Date.now() };
    return list;
  }

  async function resolveCurrentChar(curName) {
    if (curName && charIdByName.has(curName)) {
      return { id: charIdByName.get(curName), name: curName };
    }
    const allChars = await fetchAccountCharacters({ includeParty: false });
    if (!allChars.length) throw new Error("找不到角色，請確認已登入遊戲");
    const hit = curName ? allChars.find((c) => c.name === curName) : allChars[0];
    if (!hit) throw new Error(`找不到目前角色「${curName}」`);
    return hit;
  }

  async function fetchCharacterSnapshot(charId, { maxAgeMs = 0 } = {}) {
    const cid = String(charId);
    const cached = snapCacheById.get(cid);
    if (maxAgeMs > 0 && cached && Date.now() - cached.at <= maxAgeMs) {
      return cached.snap;
    }
    if (inflightSnap.has(cid)) return inflightSnap.get(cid);
    const promise = (async () => {
      const res = await fetch(`/api/characters/${encodeURIComponent(cid)}?deferCatchup=1`, {
        credentials: "same-origin",
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(`讀取角色設定失敗（HTTP ${res.status}）`);
      const data = await res.json();
      if (!data?.snapshot || typeof data.snapshot !== "object") {
        throw new Error("伺服器未回傳角色快照");
      }
      if (!hasItemConfig(data.snapshot, cid)) throw new Error("角色設定不完整，請稍後再試");
      recordLiveSnapshot(cid, data.snapshot, true);
      return data.snapshot;
    })();
    inflightSnap.set(cid, promise);
    try {
      return await promise;
    } finally {
      inflightSnap.delete(cid);
    }
  }

  async function fetchItemGuard({ force = false } = {}) {
    if (!force && guardCache && Date.now() - guardCache.at < CACHE_GUARD_TTL_MS) {
      return guardCache.guard;
    }
    try {
      const res = await fetch("/api/account/item-guard", {
        credentials: "same-origin",
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error("無法讀取道具保護設定");
      const data = await res.json();
      const g = data?.guard;
      if (!g || typeof g !== "object" || Array.isArray(g)) throw new Error("未取得道具保護設定");
      guardCache = { guard: g, at: Date.now() };
      return g;
    } catch (err) {
      if (force) throw err;
      return null;
    }
  }

  async function fetchStorage() {
    const res = await fetch("/api/storage", {
      credentials: "same-origin",
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error(`無法讀取倉庫資料（HTTP ${res.status}）`);
    const data = await res.json();
    const st = data?.storage;
    if (!st || typeof st !== "object") throw new Error("伺服器未回傳倉庫資料");
    return st;
  }

  function triggerNativeStorageRefresh() {
    try {
      const buttons = [...document.querySelectorAll("button")];
      const refreshBtn = buttons.find((btn) => {
        if (btn.disabled || btn.textContent.trim() !== "重新整理") return false;
        const bar = btn.parentElement;
        if (!bar) return false;
        const siblings = [...bar.querySelectorAll("button")].map((b) => b.textContent.trim());
        return siblings.some((t) => /^取出\s+\d+\s*項/.test(t) || t === "賣出模式…");
      });
      if (refreshBtn) refreshBtn.click();
    } catch {}
  }

  function waitNextFrame() {
    return new Promise(resolve => requestAnimationFrame(resolve));
  }

  function findGuardButtonInContainer(container, op) {
    if (!container || typeof container.querySelectorAll !== "function") return null;
    const buttons = [...container.querySelectorAll("button[aria-pressed]")].filter(b =>
      matchGuardActionButton(b.textContent, op));
    if (buttons.length !== 1 || buttons[0].disabled) return null;
    return buttons[0];
  }

  function detailPanelMatchesItem(panel, item) {
    if (!panel || !item) return false;
    const titleEl = panel.querySelector(".font-bold, b");
    if (!titleEl) return false;
    const img = titleEl.querySelector("img");
    if (img) {
      const imgId = extractItemIdFromImgSrc(img.getAttribute("src") || img.src || "");
      if (imgId > 0) return imgId === item.id;
    }
    const matched = matchItemNameFromText(titleEl.textContent || "", lookupIndex);
    if (matched?.id) return matched.id === item.id;
    if (Array.isArray(matched?.variants)) return matched.variants.some(v => v.id === item.id);
    return false;
  }

  function findClassicDetailPanel(panelRoot) {
    const closeBtn = panelRoot?.querySelector?.('button[aria-label="關閉物品資訊"]');
    if (!closeBtn) return null;
    return closeBtn.closest(".xp-group") || closeBtn.parentElement?.parentElement || null;
  }

  function waitForGuardWrite(button, op, id, on) {
    const opName = op === "fav" ? "收藏" : "鎖定";
    return new Promise((resolve, reject) => {
      const finish = error => {
        clearTimeout(timer);
        window.removeEventListener("message", receive);
        if (error) reject(error);
        else resolve();
      };
      const receive = event => {
        const data = event.data;
        if (event.source !== window || event.origin !== location.origin ||
            data?.source !== "ro-vault-log-stream" || data.type !== "guard-write" ||
            data.op !== op || data.itemId !== id || data.on !== on) return;
        if (!data.guard || guardHas(data.guard, op, id) !== on) {
          finish(new Error(`遊戲未確認${opName}變更，請檢查畫面`));
          return;
        }
        guardCache = { guard: data.guard, at: Date.now() };
        finish();
      };
      const timer = setTimeout(() => finish(new Error(`遊戲未回覆，請先確認${opName}狀態`)), 12000);
      window.addEventListener("message", receive);
      try { button.click(); } catch (err) { finish(err); }
    });
  }

  async function clickNativeGuardButton(container, item, op, on) {
    const button = findGuardButtonInContainer(container, op);
    if (!button) return false;
    if ((button.getAttribute("aria-pressed") === "true") === on) {
      const guard = await fetchItemGuard({ force: true });
      if (guardHas(guard, op, item.id) !== on) throw new Error("遊戲與伺服器狀態不同，請重新整理遊戲");
      return true;
    }
    guardCache = null;
    await waitForGuardWrite(button, op, item.id, on);
    return true;
  }

  async function toggleNativeGuard(target, item, op, on) {
    if (!target) return false;

    if (target.kind === "inline-row") {
      const row = target.row;
      const info = row?.querySelector?.(INLINE_INFO_BTN_SELECTOR);
      const sameItem = () => Boolean(row?.isConnected && info?.isConnected &&
        matchItemNameFromText(info.textContent || info.getAttribute("aria-label"), lookupIndex)?.id === item.id);
      if (!sameItem()) return false;
      const expanded = info.getAttribute("aria-expanded") === "true";
      const list = row.parentElement;
      const previous = !expanded && list?.querySelector('button[aria-label$="的物品資訊"][aria-expanded="true"]');
      const scrollTop = list?.scrollTop;
      if (!expanded) info.click();
      try {
        await waitNextFrame();
        if (!sameItem()) return false;
        return await clickNativeGuardButton(row, item, op, on);
      } finally {
        if (!expanded && sameItem() && info.getAttribute("aria-expanded") === "true") info.click();
        if (previous?.isConnected && previous.getAttribute("aria-expanded") === "false" &&
            !list?.querySelector('button[aria-label$="的物品資訊"][aria-expanded="true"]')) previous.click();
        if (list?.isConnected && !expanded && typeof scrollTop === "number") list.scrollTop = scrollTop;
      }
    }

    if (target.kind === "open-detail") {
      if (!target.panel?.isConnected || !detailPanelMatchesItem(target.panel, item)) return false;
      return await clickNativeGuardButton(target.panel, item, op, on);
    }

    if (target.kind === "bag-classic") {
      const { row, listEl, scrollEl, panelRoot } = target;
      if (!row?.isConnected || !panelRoot?.isConnected) return false;
      const wasSelected = row.getAttribute("aria-selected") === "true";
      const prevSelected = !wasSelected ? listEl?.querySelector('tr[aria-selected="true"]') : null;
      const scrollTop = scrollEl?.scrollTop;
      if (!wasSelected) row.click();
      try {
        let detail = null;
        for (let i = 0; i < 3; i += 1) {
          await waitNextFrame();
          detail = findClassicDetailPanel(panelRoot);
          if (detail && findGuardButtonInContainer(detail, op)) break;
        }
        if (!detail || !detailPanelMatchesItem(detail, item)) return false;
        return await clickNativeGuardButton(detail, item, op, on);
      } finally {
        if (!wasSelected) {
          if (prevSelected?.isConnected && prevSelected.getAttribute("aria-selected") !== "true") {
            prevSelected.click();
          } else {
            const closeBtn = panelRoot.querySelector('button[aria-label="關閉物品資訊"]');
            if (closeBtn?.isConnected) closeBtn.click();
          }
        }
        if (scrollEl?.isConnected && typeof scrollTop === "number") scrollEl.scrollTop = scrollTop;
      }
    }

    if (target.kind === "bag-ui2") {
      const { itemEl, listEl, pageRoot } = target;
      if (!itemEl?.isConnected || !listEl?.isConnected) return false;
      // Never click UI2 backpack cells/options when multi-sell mode is active
      if (pageRoot?.querySelector?.('[role="region"][aria-label="多選販售"]')) return false;
      const wasSelected = itemEl.getAttribute("aria-selected") === "true";
      const prevSelected = !wasSelected ? listEl.querySelector('[aria-selected="true"]') : null;
      const scrollTop = listEl.scrollTop;
      const winY = window.scrollY;
      if (!wasSelected) itemEl.click();
      try {
        let detail = null;
        for (let i = 0; i < 3; i += 1) {
          await waitNextFrame();
          detail = target.detailEl?.isConnected
            ? target.detailEl
            : listEl.parentElement?.querySelector?.('[role="region"][aria-label="道具詳情"]') || null;
          if (detail && findGuardButtonInContainer(detail, op)) break;
        }
        if (!detail || !detailPanelMatchesItem(detail, item)) return false;
        return await clickNativeGuardButton(detail, item, op, on);
      } finally {
        if (!wasSelected) {
          if (prevSelected?.isConnected && prevSelected.getAttribute("aria-selected") !== "true") {
            prevSelected.click();
          } else {
            const d = target.detailEl?.isConnected
              ? target.detailEl
              : listEl.parentElement?.querySelector?.('[role="region"][aria-label="道具詳情"]');
            const closeBtn = d?.querySelector?.('button[aria-label="關閉物品資訊"]');
            if (closeBtn?.isConnected) closeBtn.click();
          }
        }
        if (listEl.isConnected && typeof scrollTop === "number") listEl.scrollTop = scrollTop;
        if (Math.abs(window.scrollY - winY) > 2) window.scrollTo(window.scrollX, winY);
      }
    }

    if (target.kind === "storage-ui2") {
      const { infoBtn, listEl, pageRoot } = target;
      if (!infoBtn?.isConnected || !pageRoot?.isConnected) return false;
      const wasOpen = infoBtn.getAttribute("aria-pressed") === "true";
      const prevOpen = !wasOpen ? pageRoot.querySelector('button[aria-label$="的物品資訊"][aria-pressed="true"]') : null;
      const scrollTop = listEl?.scrollTop;
      if (!wasOpen) infoBtn.click();
      try {
        let detail = null;
        for (let i = 0; i < 3; i += 1) {
          await waitNextFrame();
          detail = pageRoot.querySelector('[role="region"][aria-label="倉庫物品資訊"]');
          if (detail && findGuardButtonInContainer(detail, op)) break;
        }
        if (!detail || !detailPanelMatchesItem(detail, item)) return false;
        return await clickNativeGuardButton(detail, item, op, on);
      } finally {
        if (!wasOpen) {
          if (prevOpen?.isConnected && prevOpen.getAttribute("aria-pressed") !== "true") {
            prevOpen.click();
          } else if (infoBtn.isConnected && infoBtn.getAttribute("aria-pressed") === "true") {
            infoBtn.click();
          }
        }
        if (listEl?.isConnected && typeof scrollTop === "number") listEl.scrollTop = scrollTop;
      }
    }

    return false;
  }

  async function toggleProtection(item, action, character, guardTarget) {
    if (busy) return;
    busy = true;
    closeMenu();
    try {
      if (action.command) {
        if (!character || detectCurrentCharName() !== character.name) throw new Error("請重新確認角色");
        const snap = await fetchCharacterSnapshot(character.id);
        const stack = snap.inventory?.find(st => st.uid === action.command.uid && Number(st.itemId) === item.id);
        if (!stack || snap.character?.name !== character.name || detectCurrentCharName() !== character.name) {
          throw new Error("角色或背包物品已變更，請重新開啟選單");
        }
        if (Boolean(stack.locked) !== action.command.locked) {
          snapCacheById.delete(String(character.id));
          const result = await sendCharacterCommand(character.id, action.command);
          if (!result.ok) throw new Error(result.error);
          const updated = result.snapshot?.inventory ? result.snapshot : await fetchCharacterSnapshot(character.id);
          const confirmed = updated.inventory?.find(st => st.uid === stack.uid && Number(st.itemId) === item.id);
          if (!confirmed || Boolean(confirmed.locked) !== action.command.locked) throw new Error("無法確認物品鎖定狀態");
        }
      } else {
        const { op, on } = action.body;
        const handledNatively = guardTarget && (op === "fav" || op === "lock")
          ? await toggleNativeGuard(guardTarget, item, op, on)
          : false;
        if (!handledNatively) {
          guardCache = null;
          const res = await fetch("/api/account/item-guard", {
            method: "POST", credentials: "same-origin", signal: AbortSignal.timeout(12000),
            headers: { "content-type": "application/json", "x-ro-client": "1" },
            body: JSON.stringify(action.body),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data?.error?.message || data?.message || "修改失敗（HTTP " + res.status + "）");
          const next = data?.guard;
          if (!next || typeof next !== "object" || Array.isArray(next) || guardHas(next, op, item.id) !== on) {
            throw new Error("無法確認道具保護狀態，請重新開啟選單");
          }
          guardCache = { guard: next, at: Date.now() };
        }
        if (guardCache?.guard) {
          root.pqStorageGuardUpdated?.(guardCache.guard);
          root.pqInventoryGuardUpdated?.(guardCache.guard);
        }
      }
      const variant = item.cat === "equipment" ? ` [${item.cardSlots}] #${item.id}` : "";
      showToast("✓ " + item.name + variant + " · " + action.label);
    } catch (err) {
      showToast("未確認成功：" + err.message, "error");
    } finally {
      busy = false;
    }
  }

  async function sendCharacterCommand(charId, command) {
    const attempts = ["useItem", "discard", "lockItem", "storageWithdraw"].includes(command.type) ? 1 : 4;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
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
          const view = body?.view && typeof body.view === "object" ? body.view : null;
          const snapshot = (view?.snapshot && typeof view.snapshot === "object")
            ? view.snapshot
            : (body?.snapshot && typeof body.snapshot === "object" ? body.snapshot : null);
          if (hasItemConfig(snapshot, charId)) {
            recordLiveSnapshot(charId, snapshot);
          } else {
            snapCacheById.delete(String(charId));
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
        if (attempt + 1 < attempts && (RETRYABLE_CODES.has(code) || [429, 502, 503, 504].includes(res.status))) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          continue;
        }
        return { ok: false, error: message };
      } catch (err) {
        if (attempt + 1 < attempts) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          continue;
        }
        return { ok: false, error: err?.message || String(err) };
      }
    }
    return { ok: false, error: "伺服器忙碌，重試後仍未成功" };
  }

  async function runAction({ item, action, scope, currentlyActive, prefetchedChar = null, prefetchedSnap = null }) {
    if (busy || !M) return;
    const isRiskyDiscard = action === "discard"
      && !(scope === "self" && currentlyActive)
      && (item.isCard || item.cardSlots > 0 || M.findDiscardWarnings([item.id], dropCatalogCache).length > 0);
    if (isRiskyDiscard) {
      const targetTxt = scope === "all" ? "同帳號全部角色" : "目前角色";
      if (!window.confirm(`⚠ 「${item.name}」是卡片或有洞裝備！\n加入「丟棄清單」後，掛機偷到或撿到會直接消失拿不回來。\n確定要套用到${targetTxt}嗎？`)) {
        return;
      }
    }

    busy = true;
    closeMenu();
    const actionLbl = ACTION_LABELS[action] || action;
    showToast(`正在更新「${item.name}」→ ${actionLbl}…`, "busy");

    try {
      let targets;
      if (scope === "self") {
        const curName = detectCurrentCharName();
        const hit = prefetchedChar || await resolveCurrentChar(curName);
        targets = [hit];
      } else {
        const allChars = await fetchAccountCharacters({ includeParty: true });
        if (!allChars.length) throw new Error("找不到角色，請確認已登入遊戲");
        targets = allChars;
      }

      const mode = action === "clear" ? "clear" : scope === "self" ? "toggle" : "add";
      let okCount = 0;
      let lastActive = true;
      const errs = [];

      // Fetch snapshots in parallel when syncing multiple characters
      const snapPairs = await Promise.all(targets.map(async (ch) => {
        try {
          if (scope === "self" && prefetchedSnap) return { ch, snap: prefetchedSnap, err: null };
          const snap = await fetchCharacterSnapshot(ch.id, { maxAgeMs: scope === "self" ? CACHE_SNAP_FRESH_MS : 0 });
          return { ch, snap, err: null };
        } catch (err) {
          return { ch, snap: null, err: err?.message || String(err) };
        }
      }));

      for (let i = 0; i < snapPairs.length; i += 1) {
        const { ch, snap, err } = snapPairs[i];
        if (err || !snap) {
          errs.push(`${ch.name}(${err || "無法讀取"})`);
          continue;
        }
        if (targets.length > 1) {
          showToast(`同步中 (${i + 1}/${targets.length})：${ch.name}…`, "busy");
        }
        const plan = applyItemMenuActionToSnapshot(M, snap, item.id, action, mode);
        if (!plan.ok) {
          errs.push(`${ch.name}(${plan.note})`);
          continue;
        }
        lastActive = plan.active;
        if (!plan.changed) {
          okCount += 1;
          continue;
        }
        let charOk = true;
        for (let j = 0; j < plan.commands.length; j += 1) {
          const r = await sendCharacterCommand(ch.id, plan.commands[j]);
          if (!r.ok) {
            charOk = false;
            errs.push(`${ch.name}(${r.error})`);
            break;
          }
          if (j < plan.commands.length - 1) await new Promise((res) => setTimeout(res, 80));
        }
        if (charOk) okCount += 1;
      }

      if (errs.length === 0) {
        if (scope === "self") {
          const verb = action === "clear" ? "已清除全部設定" : lastActive ? `已加入「${actionLbl}」` : `已移出「${actionLbl}」`;
          showToast(`✓ ${item.name} ${verb}（${targets[0].name}）`, "ok");
        } else {
          const verb = action === "clear" ? "已清除全部設定" : `已加入「${actionLbl}」`;
          showToast(`✓ ${item.name} ${verb}，已同步 ${okCount}/${targets.length} 隻角色`, "ok");
        }
      } else {
        showToast(`部分完成 (${okCount}/${targets.length})：${errs.slice(0, 2).join("、")}`, "error");
      }
    } catch (err) {
      showToast(`操作失敗：${err?.message || String(err)}`, "error");
    } finally {
      busy = false;
    }
  }

  async function runSingleBagAction(item, character, action) {
    if (busy || !character) return;
    const discard = action.command.type === "discard";
    const verb = discard ? "丟棄" : "使用";
    closeMenu();
    busy = true;
    try {
      if (!window.confirm(`確定要對「${item.name}」${action.label}嗎？${discard ? "丟棄後無法復原。" : ""}`)) return;
      const [snap, guard] = await Promise.all([
        fetchCharacterSnapshot(character.id), fetchItemGuard({ force: true }),
      ]);
      if (detectCurrentCharName() !== character.name || (snap.character?.name && snap.character.name !== character.name)) {
        throw new Error("角色已切換，請重新開啟選單");
      }
      const match = singleBagActions(snap, item, guard).find(a =>
        a.command.uid === action.command.uid && a.command.type === action.command.type && a.label === action.label);
      if (!match) throw new Error("物品或保護設定已變更，請重新開啟選單");
      snapCacheById.delete(String(character.id));
      const result = await sendCharacterCommand(character.id, match.command);
      if (!result.ok) throw new Error(result.error);
      showToast(`✓ 已${verb}「${item.name}」×1`);
    } catch (err) {
      showToast(`${verb}未確認成功：${err.message}`, "error");
    } finally {
      busy = false;
    }
  }

  async function runInventoryBulk({ item, kind, prefetchedChar = null }) {
    if (busy) return;
    const isDiscard = kind === "discardAll";
    const verb = isDiscard ? "丟棄" : "賣出";
    busy = true;
    closeMenu();

    try {
      const curName = detectCurrentCharName();
      const hit = prefetchedChar || await resolveCurrentChar(curName);
      if (!curName || hit.name !== curName) throw new Error("角色已切換");
      const [snap, guard] = await Promise.all([fetchCharacterSnapshot(hit.id), fetchItemGuard({ force: true })]);
      if (detectCurrentCharName() !== curName || snap.character?.name !== curName) throw new Error("角色已切換");
      const plan = planInventoryBulkAction(snap, item.id, kind, { guard, itemMeta: item });
      if (!plan.ok) {
        if (plan.reason === "need_town") {
          showToast("需在城鎮才能手動賣出道具", "error");
        } else if (plan.reason === "all_protected") {
          const reasons = [...new Set(plan.skipped.map((s) => s.reason))].join("、");
          showToast(`背包中的「${item.name}」均受保護（${reasons}），已略過`, "error");
        } else {
          showToast(`背包裡目前沒有可${verb}的「${item.name}」`, "error");
        }
        return;
      }

      const skipNote = plan.skipped.length
        ? `\n（已自動略過 ${plan.skipped.length} 件受保護/裝備中/綁定物品）`
        : "";
      const isRisky = item.isCard || item.cardSlots > 0;
      if (isDiscard) {
        const warnPrefix = isRisky ? "⚠ 這是卡片或有洞裝備！\n" : "";
        const ok = window.confirm(
          `${warnPrefix}確定要全部丟棄背包中的「${item.name}」共 ×${plan.totalQty}（${plan.eligible.length} 格）嗎？\n丟棄後無法復原。${skipNote}`
        );
        if (!ok) {
          if (toastEl) toastEl.hidden = true;
          return;
        }
      } else if (isRisky) {
        const ok = window.confirm(
          `⚠ 「${item.name}」是卡片或有洞裝備！\n確定要全部賣出背包中的 ×${plan.totalQty}（${plan.eligible.length} 格）嗎？${skipNote}`
        );
        if (!ok) {
          if (toastEl) toastEl.hidden = true;
          return;
        }
      }

      showToast(`正在${verb}「${item.name}」×${plan.totalQty}…`, "busy");
      for (let i = 0; i < plan.commands.length; i += 1) {
        if (plan.commands.length > 1) {
          showToast(`正在${verb}「${item.name}」(${i + 1}/${plan.commands.length})…`, "busy");
        }
        const r = await sendCharacterCommand(hit.id, plan.commands[i]);
        if (!r.ok) {
          throw new Error(r.error || `${verb}失敗`);
        }
        if (i < plan.commands.length - 1) await new Promise((res) => setTimeout(res, 70));
      }

      const skippedMsg = plan.skipped.length ? `（已略過 ${plan.skipped.length} 件受保護）` : "";
      showToast(`✓ 已全部${verb} ${item.name} ×${plan.totalQty}${skippedMsg}`, "ok");
    } catch (err) {
      showToast(`全部${verb}失敗：${err?.message || String(err)}`, "error");
    } finally {
      busy = false;
    }
  }

  async function runEquipAction({ item, charId, action }) {
    if (busy || !charId || !action?.command) return;
    busy = true;
    closeMenu();
    showToast(`正在${action.label}「${item.name}」…`, "busy");
    try {
      const r = await sendCharacterCommand(charId, action.command);
      if (!r.ok) throw new Error(r.error || `${action.label}失敗`);
      const doneVerb = action.kind === "unequip" ? "已卸下" : "已裝備";
      showToast(`✓ ${doneVerb} ${item.name}`, "ok");
    } catch (err) {
      showToast(`${action.label}失敗：${err?.message || String(err)}`, "error");
    } finally {
      busy = false;
    }
  }

  async function runStorageWithdrawAll({ item, prefetchedChar = null }) {
    if (busy) return;
    busy = true;
    closeMenu();
    showToast(`正在從倉庫取出「${item.name}」…`, "busy");
    try {
      const curName = detectCurrentCharName();
      const hit = prefetchedChar || await resolveCurrentChar(curName);
      if (!curName || hit.name !== curName) throw new Error("角色已切換，請重新開啟選單");
      const [snap, storage] = await Promise.all([
        fetchCharacterSnapshot(hit.id),
        fetchStorage(),
      ]);
      if (detectCurrentCharName() !== curName || (snap.character?.name && snap.character.name !== curName)) {
        throw new Error("角色已切換，請重新開啟選單");
      }
      const plan = planStorageWithdrawAll(snap, storage, item.id, {
        weights: marketWeightsCache,
        dropCatalog: dropCatalogCache,
      });
      if (!plan.ok) {
        const msgMap = {
          empty: `倉庫裡目前沒有「${item.name}」`,
          need_town: "需在有卡普拉服務的城鎮才能從倉庫取出",
          dead: "死亡狀態無法從倉庫取出",
          no_zeny: `Zeny 不足（需倉庫費 ${plan.fee} Zeny）`,
          no_slots: "背包已滿，無法從倉庫取出",
          overweight: "負重不足，無法從倉庫取出",
        };
        showToast(msgMap[plan.reason] || "目前無法從倉庫取出", "error");
        return;
      }
      showToast(`正在從倉庫取出「${item.name}」×${plan.takeCount}…`, "busy");
      snapCacheById.delete(String(hit.id));
      const r = await sendCharacterCommand(hit.id, plan.command);
      if (!r.ok) throw new Error(r.error || "倉庫取出失敗");
      triggerNativeStorageRefresh();
      const feeNote = plan.fee > 0 ? `倉庫費 ${plan.fee} Zeny` : "";
      const remainNote = plan.skippedCount > 0 ? `倉庫尚餘 ${plan.skippedCount} 件` : "";
      const detailParts = [remainNote, feeNote].filter(Boolean);
      const detail = detailParts.length ? `（${detailParts.join(" · ")}）` : "";
      showToast(`✓ 已從倉庫取出 ${item.name} ×${plan.takeCount}${detail}`, "ok");
    } catch (err) {
      showToast(`全部取出失敗：${err?.message || String(err)}`, "error");
    } finally {
      busy = false;
    }
  }

  function openMenu(item, x, y, contextHint = null) {
    closeMenu();
    const curName = detectCurrentCharName();
    const isRisky = item.isCard || item.cardSlots > 0;
    const menu = document.createElement("div");
    menu.id = "pq-ctx-menu";
    menu.className = "pq-ctx-menu";
    menu.setAttribute("role", "menu");

    if (item.variants) {
      const prompt = document.createElement("div");
      prompt.className = "pq-ctx-head";
      prompt.textContent = item.name + " · 請選擇物品版本";
      menu.append(prompt);
      for (const variant of item.variants) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pq-ctx-btn";
        btn.setAttribute("role", "menuitem");
        btn.textContent = `${variant.cardSlots} 洞 · #${variant.id}`;
        btn.addEventListener("click", e => {
          e.stopPropagation();
          openMenu(variant, x, y, contextHint);
        });
        menu.append(btn);
      }
      menuEl = menu;
      document.body.append(menu);
      menu.style.left = Math.max(6, Math.min(x, window.innerWidth - menu.offsetWidth - 8)) + "px";
      menu.style.top = Math.max(6, Math.min(y, window.innerHeight - menu.offsetHeight - 8)) + "px";
      return;
    }

    const head = document.createElement("div");
    head.className = "pq-ctx-head";
    const title = document.createElement("strong");
    title.className = "pq-ctx-title";
    title.textContent = `${item.name}`;
    const idBadge = document.createElement("span");
    idBadge.className = "pq-ctx-id";
    idBadge.textContent = `#${item.id}${item.cardSlots || item.cat === "equipment" ? ` [${item.cardSlots}]` : ""}`;
    head.append(title, idBadge);
    if (isRisky) {
      const warn = document.createElement("span");
      warn.className = "pq-ctx-warn";
      warn.textContent = item.isCard ? "卡片" : "有洞";
      head.append(warn);
    }
    menu.append(head);

    const statusLine = document.createElement("div");
    statusLine.className = "pq-ctx-sub";
    statusLine.textContent = curName ? `讀取「${curName}」目前設定…` : "PQ小助手快捷選單";
    menu.append(statusLine);

    const selfButtons = new Map();
    const selfFlags = { discard: false, sell: false, storage: false };
    const showStorageWithdraw = Boolean(curName && contextHint?.isStorageRow && item.cat === "equipment");
    let storageOpsWrap = null;
    let equipOpsWrap = null;
    let bagOpsWrap = null;
    let hydratedChar = null;
    let hydratedSnap = null;
    let hydratedGuard = null;
    let hydratedStorage = null;
    let storageLoadFailed = false;

    const addSectionTitle = (text) => {
      const sec = document.createElement("div");
      sec.className = "pq-ctx-sec";
      sec.textContent = text;
      menu.append(sec);
    };

    const addBtn = ({ icon, label, action, scope, danger = false, parent = menu, onClick = null }) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `pq-ctx-btn${danger ? " is-danger" : ""}`;
      btn.setAttribute("role", "menuitem");
      btn.textContent = `${icon} ${label}`;
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (onClick) {
          onClick();
        } else {
          void runAction({
            item,
            action,
            scope,
            currentlyActive: Boolean(selfFlags[action]),
            prefetchedChar: scope === "self" ? hydratedChar : null,
            prefetchedSnap: scope === "self" ? hydratedSnap : null,
          });
        }
      });
      parent.append(btn);
      return btn;
    };

    const protection = document.createElement("div");
    protection.className = "pq-ctx-protection";
    protection.textContent = "讀取收藏與鎖定…";
    menu.append(protection);

    // Quick live Vending price check right inside the right-click menu
    const marketWrap = document.createElement("div");
    const marketBox = document.createElement("div");
    marketBox.className = "pq-ctx-market";
    marketBox.hidden = true;
    let marketLoading = false;

    const shortTown = (mapId) => {
      const full = marketTownsCache?.[mapId] || String(mapId || "");
      if (full.length <= 6) return full;
      const parts = full.trim().split(/\s+/);
      return (parts[parts.length - 1] || full).replace(/^首都/, "");
    };

    const renderVendingPriceBox = (entry) => {
      if (menuEl !== menu) return;
      marketBox.hidden = false;
      marketBox.replaceChildren();
      const hd = document.createElement("div");
      hd.className = "pq-ctx-market-head";
      const hdTxt = document.createElement("span");
      hdTxt.textContent = `擺攤市價（#${item.id}）`;
      const refBtn = document.createElement("button");
      refBtn.type = "button";
      refBtn.className = "pq-ctx-market-ref";
      refBtn.textContent = "重查";
      refBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        void runVendingPriceCheck(true);
      });
      hd.append(hdTxt, refBtn);
      marketBox.append(hd);

      if (entry.error) {
        const errEl = document.createElement("div");
        errEl.className = "pq-ctx-market-empty";
        errEl.textContent = entry.error;
        marketBox.append(errEl);
        clampMenu();
        return;
      }

      const stats = summarizeVendingListings(entry.shops, item.id, {
        curMapId: hydratedSnap?.mapId || "",
        refine: contextHint?.refine ?? null,
      });
      if (!stats.count) {
        const emp = document.createElement("div");
        emp.className = "pq-ctx-market-empty";
        emp.textContent = "目前全服無人擺攤販售此物品";
        marketBox.append(emp);
        clampMenu();
        return;
      }

      const sumEl = document.createElement("div");
      sumEl.className = "pq-ctx-market-sum";
      sumEl.innerHTML = `<span>在售 <b>${stats.count}</b> 筆（共 ${stats.totalQty.toLocaleString()} 件）</span>`
        + `<span>最低 <b>${formatMarketPrice(stats.min)}</b></span>`
        + `<span>中位 ${formatMarketPrice(stats.median)}</span>`
        + (stats.townMin != null ? `<span>本城最低 <b>${formatMarketPrice(stats.townMin)}</b></span>` : "")
        + (stats.sameRefineCount > 0 ? `<span>+${contextHint.refine}↑ ${stats.sameRefineCount} 筆（最低 <b>${formatMarketPrice(stats.sameRefineMin)}</b>）</span>` : "");
      marketBox.append(sumEl);

      const listEl = document.createElement("div");
      listEl.className = "pq-ctx-market-list";
      for (const l of stats.topListings) {
        const rEl = document.createElement("div");
        rEl.className = "pq-ctx-market-row";
        const cardTxt = l.cards.length ? ` · 插${l.cards.length}卡` : "";
        rEl.title = `${l.price.toLocaleString()} Zeny ×${l.qty}${l.refine > 0 ? ` (+${l.refine})` : ""}${cardTxt}\n「${l.title}」— ${l.vendorName}（${shortTown(l.mapId)}）`;
        const pEl = document.createElement("span");
        pEl.className = "pq-ctx-market-price";
        pEl.textContent = `${l.refine > 0 ? `+${l.refine} ` : ""}${formatMarketPrice(l.price)}`;
        const mEl = document.createElement("span");
        mEl.className = "pq-ctx-market-meta";
        mEl.textContent = `×${l.qty}${cardTxt} · ${shortTown(l.mapId)} ${l.vendorName}`;
        rEl.append(pEl, mEl);
        listEl.append(rEl);
      }
      marketBox.append(listEl);
      clampMenu();
    };

    const runVendingPriceCheck = async (force = false) => {
      if (marketLoading) return;
      const cacheKey = Number(item.id);
      const cached = !force ? vendingPriceCache.get(cacheKey) : null;
      if (cached && Date.now() - cached.at < 15000) {
        renderVendingPriceBox(cached);
        return;
      }
      marketLoading = true;
      marketBox.hidden = false;
      marketBox.innerHTML = `<div class="pq-ctx-market-empty">正在查詢「${item.name}」擺攤價格…</div>`;
      clampMenu();
      try {
        const q = String(item.name || "").replace(/\s*\[\d+\]\s*$/, "").trim();
        const url = `/api/vending?q=${encodeURIComponent(q)}&order=asc`;
        const res = await fetch(url, { credentials: "same-origin", signal: AbortSignal.timeout(12000) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const msg = (typeof data?.error === "object" ? data.error?.message : data?.error) || data?.message || `查詢失敗 (HTTP ${res.status})`;
          renderVendingPriceBox({ error: msg, shops: [] });
          return;
        }
        const entry = {
          at: Date.now(),
          shops: Array.isArray(data?.shops) ? data.shops : [],
          truncated: Boolean(data?.truncated),
          total: data?.total ?? null,
        };
        vendingPriceCache.set(cacheKey, entry);
        renderVendingPriceBox(entry);
      } catch (err) {
        renderVendingPriceBox({ error: `查詢失敗：${err?.message || String(err)}`, shops: [] });
      } finally {
        marketLoading = false;
      }
    };

    const marketBtn = addBtn({
      icon: "🏷",
      label: "查擺攤中價格",
      parent: marketWrap,
      onClick: () => {
        if (!marketBox.hidden && !marketLoading) {
          marketBox.hidden = true;
          clampMenu();
        } else {
          void runVendingPriceCheck(false);
        }
      },
    });
    marketBtn.title = "立即查詢全服玩家目前擺攤販售此物品的價格與最低價";
    marketWrap.append(marketBox);
    menu.append(marketWrap);
    const renderProtection = (guard, snap = null) => {
      protection.replaceChildren();
      if (!guard) {
        protection.textContent = "無法讀取保護設定，請重新開啟選單";
        return;
      }
      const actions = protectionActions(item, guard, snap);
      protection.classList.toggle("by-stack", !actions.some(a => a.body?.op === "lock"));
      for (const act of actions) {
        const b = addBtn({ icon: "", label: act.label, parent: protection,
          onClick: () => void toggleProtection(item, act, hydratedChar, contextHint?.guardTarget) });
        b.classList.toggle("is-active", act.active);
        b.setAttribute("role", "menuitemcheckbox");
        b.setAttribute("aria-checked", String(act.active));
        b.title = act.command ? "只變更這一件背包物品" : "帳號共用，套用到相同道具 ID";
      }
    };

    if (curName) {
      addSectionTitle(`本角（${curName}）`);
      addBtn({ icon: "⚙", label: "進階設定 ›", onClick: () => {
        closeMenu();
        if (detectCurrentCharName() !== curName) return showToast("角色已切換，請重新開啟選單", "error");
        try {
          chrome.runtime.sendMessage({
            type: "ro-vault:open-item", itemId: Number(item.id), charName: curName,
            charId: hydratedChar?.id ?? null,
          }).then(result => {
            if (!result?.ok) showToast(result?.error || "無法開啟側邊欄", "error");
          }).catch(() => showToast("請重新整理遊戲頁面後再試", "error"));
        } catch { showToast("請重新整理遊戲頁面後再試", "error"); }
      } });
      if (showStorageWithdraw) {
        storageOpsWrap = document.createElement("div");
        const loadingBtn = addBtn({ icon: "📦", label: "讀取倉庫裝備數量…", parent: storageOpsWrap });
        loadingBtn.disabled = true;
        menu.append(storageOpsWrap);
      }
      equipOpsWrap = document.createElement("div");
      menu.append(equipOpsWrap);
      const removeRare = addBtn({ icon: "✓", label: "移除必撿", action: "removeRarePickup", scope: "self" });
      removeRare.style.display = "none";
      selfButtons.set("removeRarePickup", removeRare);
      selfButtons.set("discard", addBtn({ icon: "🗑", label: "加入「丟棄清單」", action: "discard", scope: "self", danger: true }));
      selfButtons.get("discard").disabled = true;
      bagOpsWrap = document.createElement("div");
      menu.append(bagOpsWrap);
    }

    addSectionTitle("同步同帳號全部角色");
    addBtn({ icon: "🗑", label: "加入「丟棄清單」→ 全角色", action: "discard", scope: "all", danger: true });
    addBtn({ icon: "💰", label: "加入「回城賣出」→ 全角色", action: "sell", scope: "all" });
    addBtn({ icon: "📦", label: "加入「自動存倉」→ 全角色", action: "storage", scope: "all" });
    addBtn({ icon: "🧹", label: "從全角色清除此道具設定", action: "clear", scope: "all" });

    const foot = document.createElement("div");
    foot.className = "pq-ctx-foot";
    foot.textContent = "按住 Shift + 右鍵可開啟瀏覽器原選單";
    menu.append(foot);

    const clampMenu = () => {
      if (!menuEl || menuEl !== menu) return;
      const curLeft = parseFloat(menu.style.left) || x;
      const curTop = parseFloat(menu.style.top) || y;
      const rect = menu.getBoundingClientRect();
      const maxX = Math.max(6, window.innerWidth - rect.width - 8);
      const maxY = Math.max(6, window.innerHeight - rect.height - 8);
      menu.style.left = `${Math.min(curLeft, maxX)}px`;
      menu.style.top = `${Math.min(curTop, maxY)}px`;
    };

    const renderStorageOps = () => {
      if (menuEl !== menu || !storageOpsWrap || !showStorageWithdraw) return;
      if (storageLoadFailed) {
        storageOpsWrap.replaceChildren();
        const errBtn = addBtn({ icon: "📦", label: "無法讀取倉庫資料", parent: storageOpsWrap });
        errBtn.disabled = true;
        clampMenu();
        return;
      }
      if (!hydratedSnap || !hydratedStorage) return;
      const plan = planStorageWithdrawAll(hydratedSnap, hydratedStorage, item.id, {
        weights: marketWeightsCache,
        dropCatalog: dropCatalogCache,
      });
      storageOpsWrap.replaceChildren();
      const label = formatStorageWithdrawLabel(plan);
      if (label) {
        const btn = addBtn({
          icon: "📦",
          label,
          parent: storageOpsWrap,
          onClick: () => void runStorageWithdrawAll({ item, prefetchedChar: hydratedChar }),
        });
        btn.disabled = !plan.ok;
        btn.title = plan.ok
          ? `從倉庫取出相同 ID（#${item.id}）的裝備共 ${plan.takeCount} 件`
          : label;
      }
      clampMenu();
    };

    const renderHydrated = (charObj, snap, guard) => {
      if (menuEl !== menu || !snap || !M) return;
      hydratedChar = charObj;
      hydratedSnap = snap;
      hydratedGuard = guard;
      if (snap.character?.name && snap.character.name.trim() !== curName) {
        charIdByName.delete(curName);
        charsCache = null;
        statusLine.textContent = "角色已切換，請重新開啟選單";
        return;
      }
      renderProtection(guard, snap);
      const flags = M.getLootFlags(snap.config);
      const removeRare = selfButtons.get("removeRarePickup");
      if (removeRare) {
        const globalRule = hasRarePickup(snap.config, item.id);
        const mapCount = (Array.isArray(snap.config.mapOverrides) ? snap.config.mapOverrides : [])
          .reduce((n, entry) => n + (hasRarePickup(entry, item.id) ? entry.maps?.length || 0 : 0), 0);
        const scopeLabel = [globalRule && "全域", mapCount && `${mapCount} 張地圖`].filter(Boolean).join("、");
        removeRare.style.display = scopeLabel ? "" : "none";
        removeRare.textContent = `✓ 移除必撿（${scopeLabel}）`;
        removeRare.title = "僅移除本角色此道具的必撿設定，保留優先、存倉、賣出和丟棄等規則";
      }
      selfFlags.discard = flags.discardSet.has(item.id);
      selfFlags.sell = flags.sellSet.has(item.id);
      selfFlags.storage = flags.storageSet.has(item.id);

      const updateBtn = (key, icon, name) => {
        const b = selfButtons.get(key);
        if (!b) return;
        b.disabled = false;
        if (selfFlags[key]) {
          b.classList.add("is-active");
          b.textContent = `✓ 移出「${name}」`;
        } else {
          b.classList.remove("is-active");
          b.textContent = `${icon} 加入「${name}」`;
        }
      };
      updateBtn("discard", "🗑", "丟棄清單");
      updateBtn("sell", "💰", "回城賣出");
      updateBtn("storage", "📦", "自動存倉");
      statusLine.textContent = itemRuleStatus(M, snap, item.id);

      if (equipOpsWrap) {
        const equipActs = planEquipActions(snap, item, { equipReq: equipReqCache, contextHint });
        equipOpsWrap.replaceChildren();
        for (const act of equipActs) {
          addBtn({
            icon: act.icon,
            label: act.label,
            parent: equipOpsWrap,
            onClick: () => void runEquipAction({ item, charId: charObj.id, action: act }),
          });
        }
      }

      if (bagOpsWrap && hydratedGuard) {
        const discardPlan = planInventoryBulkAction(snap, item.id, "discardAll", { guard: hydratedGuard, itemMeta: item });
        const sellPlan = planInventoryBulkAction(snap, item.id, "sellAll", { guard: hydratedGuard, itemMeta: item });
        bagOpsWrap.replaceChildren();
        for (const act of singleBagActions(snap, item, hydratedGuard)) {
          const danger = act.command.type === "discard";
          addBtn({
            icon: danger ? "🗑" : "🧪", label: act.label, danger, parent: bagOpsWrap,
            onClick: () => void runSingleBagAction(item, charObj, act),
          });
        }
        if (discardPlan.ok && discardPlan.totalQty > 1) {
          addBtn({
            icon: "💥",
            label: `全部丟棄（背包 ×${discardPlan.totalQty}）`,
            danger: true,
            parent: bagOpsWrap,
            onClick: () => void runInventoryBulk({
              item,
              kind: "discardAll",
              prefetchedChar: hydratedChar,
            }),
          });
        }
        if (sellPlan.ok && sellPlan.inTown) {
          addBtn({
            icon: "💵",
            label: `全部賣出（背包 ×${sellPlan.totalQty}）`,
            parent: bagOpsWrap,
            onClick: () => void runInventoryBulk({
              item,
              kind: "sellAll",
              prefetchedChar: hydratedChar,
            }),
          });
        }
      }
      renderStorageOps();
      clampMenu();
    };

    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    document.body.append(menu);
    menuEl = menu;

    // Only reuse a recently verified character response.
    const guardReady = guardCache && Date.now() - guardCache.at < CACHE_GUARD_TTL_MS;
    const guardPromise = fetchItemGuard();
    if (showStorageWithdraw) {
      void fetchStorage().then((st) => {
        if (menuEl !== menu) return;
        hydratedStorage = st;
        renderStorageOps();
      }).catch(() => {
        if (menuEl !== menu) return;
        storageLoadFailed = true;
        renderStorageOps();
      });
    }
    void guardPromise.then(guard => {
      if (menuEl === menu && !hydratedSnap) {
        renderProtection(guard);
        clampMenu();
      }
    });
    let cachedAge = Infinity;
    if (curName && M && charIdByName.has(curName)) {
      const cid = charIdByName.get(curName);
      const cached = snapCacheById.get(cid);
      if (guardReady && cached && Date.now() - cached.at <= CACHE_SNAP_FRESH_MS) {
        cachedAge = Date.now() - cached.at;
        renderHydrated({ id: cid, name: curName }, cached.snap, guardCache.guard);
      }
    }
    clampMenu();

    // Refresh silently only if cache is missing or older than CACHE_SNAP_FRESH_MS
    if (curName && M && (cachedAge > CACHE_SNAP_FRESH_MS || !guardReady)) {
      void (async () => {
        try {
          const hit = await resolveCurrentChar(curName);
          if (menuEl !== menu) return;
          const [snap, guard] = await Promise.all([
            fetchCharacterSnapshot(hit.id, { maxAgeMs: CACHE_SNAP_FRESH_MS }),
            guardPromise,
          ]);
          renderHydrated(hit, snap, guard);
        } catch (err) {
          if (menuEl === menu && !hydratedSnap) statusLine.textContent = err.message || "讀取設定失敗，請重新開啟選單";
        }
      })();
    }
  }

  document.addEventListener("contextmenu", (e) => {
    if (e.shiftKey || e.ctrlKey || e.metaKey) return;
    scheduleIdleRelease(IDLE_RELEASE_MS);
    if (!lookupIndex) {
      void ensureIndex();
      return;
    }
    const item = detectItemAtTarget(e.target, lookupIndex);
    if (!item) return;
    const contextHint = extractRowContextHint(e.target);
    contextHint.guardTarget = findNativeGuardTarget(e.target);
    e.preventDefault();
    e.stopPropagation();
    openMenu(item, e.clientX, e.clientY, contextHint);
  }, true);

  document.addEventListener("mousedown", (e) => {
    if (e.button === 2 && !lookupIndex) void ensureIndex();
    if (menuEl && !menuEl.contains(e.target)) closeMenu();
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeMenu();
  }, true);
  window.addEventListener("blur", closeMenu);
  window.addEventListener("resize", closeMenu);
})(typeof globalThis !== "undefined" ? globalThis : this);
