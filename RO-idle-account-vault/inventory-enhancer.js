// PQ小助手：強化背包介面（清單／格子切換、固定高度左清單＋右詳情與補給設定、Enter 搜尋、多選整理）
// 風格與卡普拉倉庫／攤位強化器完全一致，內建「原版介面」隨時切回原生畫面。

(function (root) {
  "use strict";

  const MAX_INVENTORY_SLOTS = 100;
  const MAX_ZENY = 2000000000;
  const BOX_OPEN_MAX = 100;
  const REPAIR_PRICE = 5000;
  const REPAIR_SP = 30;
  const FLY_WING_ID = 601;
  const BUTTERFLY_WING_ID = 602;
  const MAGNIFIER_ID = 611;
  const FATAL_USE_ITEM_IDS = new Set([678]); // 致命塗毒瓶（非十字刺客使用會死亡）
  const RETRYABLE_CODES = new Set(["BUSY_CATCHING_UP", "SERVER_BUSY", "RATE_LIMITED", "REVISION_CONFLICT"]);

  const INVENTORY_CATEGORIES = [
    { id: "all", label: "全部" },
    { id: "consumable", label: "消耗品" },
    { id: "weapon", label: "武器" },
    { id: "shield", label: "盾牌" },
    { id: "head", label: "頭飾" },
    { id: "armor", label: "鎧甲" },
    { id: "garment", label: "披肩" },
    { id: "shoes", label: "鞋子" },
    { id: "accessory", label: "飾品" },
    { id: "ammo", label: "箭矢" },
    { id: "card", label: "卡片" },
    { id: "material", label: "材料" },
    { id: "etc", label: "其他" },
  ];

  const DEFAULT_AUTO_GUARD_RULES = new Set(["card", "refined", "carded", "forged", "slotted", "egg"]);
  const AUTO_GUARD_LABELS = {
    card: "卡片",
    refined: "已精煉裝備",
    carded: "已插卡裝備",
    forged: "屬性／名匠武器",
    slotted: "有洞裝備",
    egg: "寵物蛋",
  };
  const AUTO_GUARD_RULE_DESCRIPTIONS = [
    ["card", "保護所有卡片"],
    ["refined", "保護已精煉裝備（+1 以上）"],
    ["carded", "保護已插卡裝備"],
    ["forged", "保護鐵匠鍛造屬性武器"],
    ["slotted", "保護有插槽（1 洞以上）裝備"],
    ["egg", "保護寵物蛋"],
  ];

  const ORE_RECIPES = [
    { toId: 984, oreId: 756, fallbackOre: "神之金屬原石", fallbackTo: "神之金屬" },
    { toId: 985, oreId: 757, fallbackOre: "鋁原石", fallbackTo: "鋁" },
  ];

  const SLOT_LABELS = {
    weapon: "右手武器",
    shield: "左手盾牌",
    leftHand: "左手",
    headTop: "頭上",
    headMid: "頭中",
    headLow: "頭下",
    armor: "鎧甲",
    garment: "披肩",
    shoes: "鞋子",
    accessory1: "飾品 1",
    accessory2: "飾品 2",
    ammo: "箭矢",
  };

  const WEAPON_TYPE_LABELS = {
    fist: "空手",
    dagger: "短劍",
    "1hSword": "單手劍",
    "2hSword": "雙手劍",
    "1hSpear": "單手矛",
    "2hSpear": "雙手矛",
    "1hAxe": "單手斧",
    "2hAxe": "雙手斧",
    mace: "鈍器",
    "2hMace": "雙手鈍器",
    staff: "手杖",
    "2hStaff": "雙手杖",
    bow: "弓",
    knuckle: "拳套",
    instrument: "樂器",
    whip: "鞭子",
    book: "書",
    katar: "拳刃",
    revolver: "左輪手槍",
    rifle: "來福槍",
    shotgun: "霰彈槍",
    gatling: "格林機關槍",
    grenade: "榴彈發射器",
    huuma: "風魔飛鏢",
  };

  const BUILTIN_CUSTOM_ITEMS = {
    900040: { name: "同系轉職券", category: "consumable", sell: 0, weight: 0, noTrade: true, noSell: true, usable: true },
    900041: { name: "全職業轉職券", category: "consumable", sell: 0, weight: 0, noTrade: true, noSell: true, usable: true },
    900042: { name: "高級戰鬥教範", category: "consumable", sell: 0, weight: 0, noTrade: true, noSell: true, usable: true },
    900043: { name: "高級掉寶糖", category: "consumable", sell: 0, weight: 0, noTrade: true, noSell: true, usable: true },
    900110: { name: "無限天地樹果實", category: "consumable", sell: 0, weight: 0, noTrade: true, noSell: true, iconId: 607, usable: true },
    900111: { name: "無限蒼蠅翅膀", category: "consumable", sell: 0, weight: 0, noTrade: true, noSell: true, iconId: 601, usable: true },
  };

  const REPAIR_TOWNS = new Set(["prontera", "geffen", "morocc", "payon", "alberta", "aldebaran", "yuno", "einbroch", "lighthalzen", "rachel"]);
  const FORGE_STAR_PREFIX = ["", "一級強悍", "二級強悍", "三級強悍"];
  const CARD_COUNT_PREFIX = { 2: "兩倍卡片", 3: "三倍卡片", 4: "四倍卡片" };
  const ELEMENT_NAMES = {
    neutral: "無", water: "水", earth: "地", fire: "火", wind: "風",
    poison: "毒", holy: "聖", shadow: "暗", ghost: "念", undead: "不死",
  };

  // ── Pure Helpers ─────────────────────────────────────────────────────────
  function toWeight10(w) {
    const n = Number(w);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 10) : 0;
  }

  function formatWeight(w10) {
    const v = Math.max(0, Math.round(Number(w10) || 0)) / 10;
    return Number.isInteger(v) ? v.toLocaleString() : v.toFixed(1);
  }

  function getSocketedCardIds(item) {
    if (!item || !Array.isArray(item.cards)) return [];
    return item.cards.map(Number).filter((id) => Number.isInteger(id) && id > 0);
  }

  function mergeHeldItemsIntoMap(targetMap, ...sources) {
    if (!(targetMap instanceof Map)) return targetMap;
    for (const src of sources) {
      const list = Array.isArray(src) ? src : src?.heldItems;
      if (!Array.isArray(list)) continue;
      for (const def of list) {
        const id = Number(def?.id);
        if (!Number.isInteger(id) || id <= 0) continue;
        targetMap.set(id, def);
      }
    }
    return targetMap;
  }

  function resolveEquipReqMeta(idStr, category, held, catalogs) {
    const reqEntry = catalogs?.equipReq?.items?.[idStr];
    const hasEquipReq = Boolean(
      category === "equipment"
      && (Array.isArray(reqEntry) || held?.equipLevel != null || held?.jobs != null)
    );
    const equipLvRaw = held?.equipLevel != null
      ? Number(held.equipLevel)
      : (Array.isArray(reqEntry) ? Number(reqEntry[0]) : 0);
    const equipLv = Number.isFinite(equipLvRaw) && equipLvRaw > 0 ? equipLvRaw : 0;
    const reqWType = Array.isArray(reqEntry) && typeof reqEntry[2] === "string" ? reqEntry[2] : "";
    const jobLabels = catalogs?.jobLabels || {};

    let jobsLabel = "";
    if (held?.jobs === "all") {
      jobsLabel = "全職業";
    } else if (Array.isArray(held?.jobs)) {
      if (held.jobs.length === 0) {
        jobsLabel = "目前無可裝備職業";
      } else {
        const seen = new Set();
        const names = [];
        for (const j of held.jobs) {
          const label = String(jobLabels[j] || j);
          if (!seen.has(label)) { seen.add(label); names.push(label); }
        }
        jobsLabel = names.join("、");
      }
    } else if (Array.isArray(reqEntry)) {
      const jobIdx = Number(reqEntry[1]);
      if (jobIdx < 0) {
        jobsLabel = "全職業";
      } else {
        const jobList = catalogs?.equipReq?.jobSets?.[jobIdx];
        if (Array.isArray(jobList)) {
          if (jobList.length === 0) {
            jobsLabel = "目前無可裝備職業";
          } else {
            const seen = new Set();
            const names = [];
            for (const j of jobList) {
              const label = String(jobLabels[j] || j);
              if (!seen.has(label)) { seen.add(label); names.push(label); }
            }
            jobsLabel = names.join("、");
          }
        }
      }
    }

    return { hasEquipReq, equipLv, jobsLabel, reqWType };
  }

  function getItemMetaFromCatalog(itemId, catalogs) {
    const id = Number(itemId);
    const idStr = String(id);
    const dropRow = catalogs?.dropCatalog?.items?.[idStr];
    const detail = catalogs?.itemDetails?.[idStr] || {};
    const mailNames = catalogs?.mailItems?.names || {};
    const mailCats = catalogs?.mailItems?.categories || {};
    const held = catalogs?.heldItemsById instanceof Map ? catalogs.heldItemsById.get(id) : null;
    const builtin = BUILTIN_CUSTOM_ITEMS[id] || null;
    const supplyMeta = catalogs?.itemSupplyMeta?.[idStr] || null;

    const name = held?.name || dropRow?.[0] || mailNames[idStr] || supplyMeta?.n || builtin?.name || `#${id}`;
    const category = held?.category || dropRow?.[1] || mailCats[idStr] || supplyMeta?.c || builtin?.category || "etc";
    const sell = Number.isFinite(Number(held?.sell)) ? Number(held.sell) : Number(dropRow?.[2] ?? builtin?.sell ?? 0);
    const weight = Number.isFinite(Number(held?.weight))
      ? Number(held.weight)
      : Number(catalogs?.marketWeights?.[idStr] ?? dropRow?.[3] ?? builtin?.weight ?? 0);
    const cardSlots = Number.isFinite(Number(held?.cardSlots))
      ? Number(held.cardSlots)
      : Number(catalogs?.marketSlots?.[idStr] ?? dropRow?.[4] ?? 0);
    const slots = Array.isArray(held?.slots) ? held.slots : (Array.isArray(detail.slots) ? detail.slots : []);
    const noSell = Boolean(held?.noSell || detail.noSell || builtin?.noSell);
    const noTrade = Boolean(held?.noTrade || detail.noTrade || builtin?.noTrade);
    const iconId = Number(held?.iconId || builtin?.iconId || id);
    const usable = Boolean(
      held?.effect
      || detail.usable
      || builtin?.usable
      || (category === "consumable" && supplyMeta && (supplyMeta.u?.length > 0 || supplyMeta.q || supplyMeta.g || supplyMeta.w || supplyMeta.gl))
    );
    const isBox = Boolean(
      detail.box
      || (held?.effect && ((Array.isArray(held.effect.box?.items) && held.effect.box.items.length > 0) || held.effect.bundle) && !held.effect.broadcast)
    );
    const isBroadcast = Boolean(detail.bcast || held?.effect?.broadcast);
    const { hasEquipReq, equipLv, jobsLabel, reqWType } = resolveEquipReqMeta(idStr, category, held, catalogs);

    return {
      id,
      iconId,
      name,
      category,
      sell,
      weight,
      cardSlots,
      slots,
      slotType: held?.slotType || detail.slotType || "",
      desc: held?.desc || detail.desc || "",
      atk: held?.atk ?? detail.atk ?? 0,
      def: held?.def ?? detail.def ?? null,
      wLv: held?.weaponLevel ?? detail.wLv ?? 0,
      wType: held?.weaponType || detail.wType || reqWType || "",
      twoHanded: Boolean(held?.twoHanded || detail.twoHand),
      useLv: held?.useLevel ?? detail.useLv ?? 0,
      equipLv,
      hasEquipReq,
      jobsLabel,
      ele: held?.element || detail.ele || "",
      unidentifiedName: held?.unidentifiedName || detail.unid || "",
      affix: detail.affix || (held?.affix?.text ? [String(held.affix.text), held.affix.postfix ? 1 : 0] : null),
      quiverId: Number(detail.quiver || 0) || 0,
      refineable: Boolean(held?.refineable || detail.refineable),
      noSell,
      noTrade,
      usable,
      isBox,
      isBroadcast,
    };
  }

  function classifyInventoryCategory(meta) {
    const cat = meta?.category || "etc";
    if (cat !== "equipment") {
      if (cat === "consumable" || cat === "ammo" || cat === "card" || cat === "material") return cat;
      return "etc";
    }
    const slots = Array.isArray(meta.slots) ? meta.slots : [];
    const hasPrefix = (p) => slots.some((s) => String(s).startsWith(p));
    if (hasPrefix("weapon")) return "weapon";
    if (hasPrefix("shield")) return "shield";
    if (hasPrefix("head")) return "head";
    if (hasPrefix("armor")) return "armor";
    if (hasPrefix("garment")) return "garment";
    if (hasPrefix("shoes")) return "shoes";
    return "accessory";
  }

  function isIndividuallyLockable(meta) {
    return meta?.category === "equipment" || meta?.category === "card";
  }

  function formatInventoryItemLabel(item, catalogs) {
    const meta = getItemMetaFromCatalog(item.itemId, catalogs);
    if (item.unidentified) {
      return `${meta.unidentifiedName || meta.name}（未鑑定）`;
    }
    if (meta.category !== "equipment") {
      return meta.name;
    }
    const cardIds = getSocketedCardIds(item);
    const counts = new Map();
    for (const cid of cardIds) counts.set(cid, (counts.get(cid) || 0) + 1);
    const pre = [];
    const post = [];
    for (const [cid, n] of counts) {
      const cMeta = getItemMetaFromCatalog(cid, catalogs);
      const af = cMeta.affix;
      if (Array.isArray(af) && af[0]) {
        const text = `${CARD_COUNT_PREFIX[n] || ""}${af[0]}`;
        if (af[1]) post.push(text);
        else pre.push(text);
      }
    }
    const f = item.forged && typeof item.forged === "object" ? item.forged : null;
    const parts = [
      Number(item.refine) > 0 ? `+${item.refine}` : "",
      ...pre,
      f?.stars ? FORGE_STAR_PREFIX[Math.min(3, Math.max(0, Number(f.stars) || 0))] : "",
      f?.element ? `${ELEMENT_NAMES[f.element] || f.element}屬性` : "",
      meta.name,
      ...post,
      !f && meta.cardSlots > 0 ? `[${meta.cardSlots}]` : "",
    ].filter(Boolean);
    return parts.join(" ")
      + (f?.by ? `（${f.by}製作）` : "")
      + (item.broken ? "（損壞）" : "");
  }

  function resolveCardNames(item, catalogs) {
    const ids = getSocketedCardIds(item);
    if (!ids.length) return [];
    const counts = new Map();
    for (const id of ids) counts.set(id, (counts.get(id) || 0) + 1);
    const out = [];
    for (const [id, qty] of counts) {
      const m = getItemMetaFromCatalog(id, catalogs);
      out.push(qty > 1 ? `${m.name}×${qty}` : m.name);
    }
    return out;
  }

  function resolveSocketedCardDetails(item, catalogs) {
    const ids = getSocketedCardIds(item);
    if (!ids.length) return [];
    const counts = new Map();
    for (const id of ids) counts.set(id, (counts.get(id) || 0) + 1);
    const out = [];
    for (const [id, qty] of counts) {
      const m = getItemMetaFromCatalog(id, catalogs);
      out.push({
        id,
        qty,
        name: m.name,
        label: qty > 1 ? `${m.name}×${qty}` : m.name,
        desc: String(m.desc || "").trim(),
      });
    }
    return out;
  }

  function isAutoGuardRuleOn(guard, rule) {
    if (!guard || typeof guard !== "object") return DEFAULT_AUTO_GUARD_RULES.has(rule);
    if (Array.isArray(guard.off) && guard.off.includes(rule)) return false;
    if (Array.isArray(guard.on) && guard.on.includes(rule)) return true;
    return DEFAULT_AUTO_GUARD_RULES.has(rule);
  }

  function evaluateItemGuard(guard, item, meta) {
    const g = guard && typeof guard === "object" ? guard : {};
    if (item?.locked) return { kind: "locked", strong: true, label: "手動上鎖" };
    if (Array.isArray(g.lock) && g.lock.includes(Number(item?.itemId))) {
      return { kind: "idLock", strong: true, label: "手動上鎖" };
    }
    if (Array.isArray(g.fav) && g.fav.includes(Number(item?.itemId))) {
      return { kind: "fav", strong: false, label: "★ 收藏" };
    }
    const ruleOn = (r) => isAutoGuardRuleOn(g, r);
    let autoKind = null;
    if (meta?.category === "card") {
      if (ruleOn("card")) autoKind = "card";
    } else if (meta?.category === "equipment") {
      if (ruleOn("refined") && (Number(item?.refine) || 0) >= 1) autoKind = "refined";
      else if (ruleOn("carded") && getSocketedCardIds(item).length > 0) autoKind = "carded";
      else if (ruleOn("forged") && item?.forged) autoKind = "forged";
      else if (ruleOn("slotted") && (Number(meta?.cardSlots) || 0) > 0) autoKind = "slotted";
    } else if (ruleOn("egg") && (item?.pet || /寵物蛋|蛋$/.test(meta?.name || ""))) {
      autoKind = "egg";
    }
    if (autoKind) {
      return { kind: "auto", strong: false, label: `自動保護：${AUTO_GUARD_LABELS[autoKind] || autoKind}` };
    }
    if (Array.isArray(g.words) && meta?.name) {
      const hit = g.words.find((w) => w && meta.name.includes(w));
      if (hit) return { kind: "word", strong: false, label: `關鍵字「${hit}」` };
    }
    return null;
  }

  function collectSupplyItemIds(config) {
    const set = new Set();
    if (!config || typeof config !== "object") return set;
    for (const r of [...(config.townBuy || []), ...(config.restock || [])]) {
      if (r?.itemId != null) set.add(Number(r.itemId));
    }
    for (const id of (config.autoBuy?.potions || [])) {
      if (id != null) set.add(Number(id));
    }
    for (const r of (config.autoBuy?.gems || [])) {
      if (r?.itemId != null) set.add(Number(r.itemId));
    }
    if (config.autoBuy?.arrows?.enabled && config.autoBuy.arrows.itemId != null) {
      set.add(Number(config.autoBuy.arrows.itemId));
    }
    for (const id of (config.autoBuy?.quivers || [])) {
      if (id != null) set.add(Number(id));
    }
    if (config.autoBuy?.wings) {
      set.add(FLY_WING_ID);
      set.add(BUTTERFLY_WING_ID);
    }
    if (config.autoBuy?.glass) {
      set.add(MAGNIFIER_ID);
    }
    for (const slot of [config.hpPotion, config.spPotion, config.buffPotion]) {
      if (slot?.enabled && Array.isArray(slot.items)) {
        for (const id of slot.items) if (id != null) set.add(Number(id));
      }
    }
    for (const id of (config.cureItems || [])) {
      if (id != null) set.add(Number(id));
    }
    const esc = config.escape || {};
    const actions = [
      esc.lowHp?.action, esc.siege, esc.danger, esc.noTarget,
      esc.lowSp?.action, esc.bigHit?.action, esc.missStreak?.action,
      config.combat?.unavailable,
    ];
    if (actions.includes("fly") || actions.includes("teleport")) set.add(FLY_WING_ID);
    if (actions.includes("butterfly") || actions.includes("teleport")) set.add(BUTTERFLY_WING_ID);
    return set;
  }

  function computeOverchargeSellPrice(character, baseSell) {
    const sell = Math.max(0, Math.floor(Number(baseSell) || 0));
    if (sell <= 0) return 0;
    const ocLv = Math.max(0, Math.min(10, Math.floor(Number(character?.skills?.MC_OVERCHARGE) || 0)));
    if (ocLv <= 0) return sell;
    const pct = ocLv >= 10 ? 24 : 5 + ocLv * 2;
    return Math.floor((sell * (100 + pct)) / 100);
  }

  function buildEquippedSlotMap(snapshot) {
    const byUid = new Map();
    const eq = snapshot?.equipment;
    if (!eq || typeof eq !== "object") return byUid;
    for (const [slot, uid] of Object.entries(eq)) {
      if (uid != null) byUid.set(Number(uid), slot);
    }
    return byUid;
  }

  function evaluateInventorySellable(character, guard, item, qty, meta, equippedMap) {
    if (!item || !meta) return { ok: false, error: "找不到物品資料" };
    const uid = Number(item.uid);
    if (equippedMap instanceof Map ? equippedMap.has(uid) : (equippedMap instanceof Set && equippedMap.has(uid))) {
      return { ok: false, error: "裝備中的物品不能販售" };
    }
    if (meta.noSell) return { ok: false, error: "此道具不可販售" };
    if (item.bound) return { ok: false, error: "帳號綁定物品不可賣給商店" };
    const hit = evaluateItemGuard(guard, item, meta);
    if (hit) return { ok: false, error: `受保護（${hit.label}），不能販售`, guardHit: hit };
    const unitGain = computeOverchargeSellPrice(character, meta.sell);
    const n = Math.max(1, Math.floor(Number(qty) || 1));
    return { ok: true, unitGain, gain: unitGain * n, zeroPrice: unitGain === 0 };
  }

  function evaluateInventoryDiscardable(guard, item, meta, equippedMap) {
    if (!item || !meta) return { ok: false, error: "找不到物品資料" };
    const uid = Number(item.uid);
    if (equippedMap instanceof Map ? equippedMap.has(uid) : (equippedMap instanceof Set && equippedMap.has(uid))) {
      return { ok: false, error: "裝備中的物品不能丟棄" };
    }
    const hit = evaluateItemGuard(guard, item, meta);
    if (hit) return { ok: false, error: `受保護（${hit.label}），不能丟棄`, guardHit: hit };
    return { ok: true };
  }

  function getInventoryQuickAction(entry, snapshot) {
    if (!entry?.item || !entry?.meta) return null;
    if (snapshot?.activity === "dead") return null;
    if (entry.equippedSlot) {
      return { kind: "unequip", label: "卸下", slot: entry.equippedSlot, title: `卸下（${SLOT_LABELS[entry.equippedSlot] || entry.equippedSlot}）` };
    }
    if (entry.item.unidentified) {
      const hasIdentifySkill = Number(snapshot?.character?.skills?.MC_IDENTIFY || 0) > 0;
      const hasGlass = (snapshot?.inventory || []).some((i) => Number(i.itemId) === MAGNIFIER_ID && Number(i.qty) > 0);
      if (hasIdentifySkill || hasGlass) {
        return { kind: "identify", label: "鑑定", method: hasIdentifySkill ? "skill" : "item", title: hasIdentifySkill ? "使用物品鑑定技能" : "消耗放大鏡 ×1 鑑定" };
      }
      return null;
    }
    if (entry.meta.category === "equipment" || entry.meta.category === "ammo") {
      if (entry.item.broken) return null;
      return { kind: "equip", label: "裝備", title: entry.meta.category === "ammo" ? "裝進箭矢欄" : "穿戴這件裝備" };
    }
    if (entry.meta.usable && !entry.meta.isBroadcast) {
      return { kind: "use", label: entry.meta.isBox ? "開啟" : "使用", title: entry.meta.isBox ? "開啟 1 個" : "使用 1 個" };
    }
    return null;
  }

  function cardMatchesEquipSlotType(cardSlotType, equipSlots) {
    const st = String(cardSlotType || "").toLowerCase();
    const list = (Array.isArray(equipSlots) ? equipSlots : []).map((s) => String(s).toLowerCase());
    if (!st || !list.length) return false;
    if (st === "weapon") return list.some((s) => s.startsWith("weapon"));
    if (st === "shield") return list.some((s) => s.startsWith("shield"));
    if (st === "armor") return list.some((s) => s.startsWith("armor"));
    if (st === "garment") return list.some((s) => s.startsWith("garment"));
    if (st === "shoes") return list.some((s) => s.startsWith("shoes"));
    if (st === "accessory") return list.some((s) => s.startsWith("accessory"));
    if (st === "head" || st === "headgear") return list.some((s) => s.startsWith("head"));
    return list.includes(st);
  }

  function listCompatibleCardTargets(selectedItem, inventory, equippedMap, catalogs) {
    if (!selectedItem || selectedItem.unidentified) return [];
    const selMeta = getItemMetaFromCatalog(selectedItem.itemId, catalogs);
    const isEq = (u) => equippedMap instanceof Map ? equippedMap.has(Number(u)) : (equippedMap instanceof Set && equippedMap.has(Number(u)));
    const inv = Array.isArray(inventory) ? inventory : [];

    if (selMeta.category === "card") {
      if (selectedItem.locked) return [];
      return inv
        .filter((e) => {
          if (!e || e.unidentified || e.broken || isEq(e.uid)) return false;
          const em = getItemMetaFromCatalog(e.itemId, catalogs);
          if (em.category !== "equipment" || !(em.cardSlots > 0)) return false;
          if (getSocketedCardIds(e).length >= em.cardSlots) return false;
          return cardMatchesEquipSlotType(selMeta.slotType, em.slots);
        })
        .map((e) => ({
          cardUid: Number(selectedItem.uid),
          equipUid: Number(e.uid),
          label: `${formatInventoryItemLabel(e, catalogs)}（剩 ${getItemMetaFromCatalog(e.itemId, catalogs).cardSlots - getSocketedCardIds(e).length} 洞）`,
        }));
    }

    if (selMeta.category === "equipment" && selMeta.cardSlots > 0 && !isEq(selectedItem.uid) && !selectedItem.broken) {
      if (getSocketedCardIds(selectedItem).length >= selMeta.cardSlots) return [];
      return inv
        .filter((c) => {
          if (!c || c.locked) return false;
          const cm = getItemMetaFromCatalog(c.itemId, catalogs);
          if (cm.category !== "card") return false;
          return cardMatchesEquipSlotType(cm.slotType, selMeta.slots);
        })
        .map((c) => ({
          cardUid: Number(c.uid),
          equipUid: Number(selectedItem.uid),
          label: `${getItemMetaFromCatalog(c.itemId, catalogs).name} ×${c.qty}`,
        }));
    }
    return [];
  }

  function computeRefineInfo(item, meta, snapshot, catalogs) {
    if (!item || !meta || meta.category !== "equipment" || !meta.refineable || item.unidentified || item.broken) {
      return null;
    }
    const lv = Math.max(0, Math.floor(Number(item.refine) || 0));
    if (lv >= 10) return { maxed: true, lv };
    const isWeapon = Boolean(meta.wType || meta.wLv > 0 || (meta.slots || []).includes("weapon"));
    const safeLimit = isWeapon ? Math.max(4, 8 - Math.min(4, Math.max(1, Number(meta.wLv) || 1))) : 4;
    const stepsMap = catalogs?.toolsCatalog?.steps || {};
    const stepList = isWeapon ? (stepsMap[String(meta.wLv || 1)] || null) : (stepsMap.armor || null);
    const rawStep = Array.isArray(stepList) ? stepList[lv] : null;
    const step = Array.isArray(rawStep)
      ? { material: Number(rawStep[0]), materialName: String(rawStep[1]), rate: Number(rawStep[2]), price: Number(rawStep[3]) }
      : null;

    const inv = Array.isArray(snapshot?.inventory) ? snapshot.inventory : [];
    const countMat = (id) => inv.filter((i) => Number(i.itemId) === Number(id)).reduce((s, i) => s + (Number(i.qty) || 0), 0);
    const equippedMap = buildEquippedSlotMap(snapshot);
    const worn = equippedMap.has(Number(item.uid));
    const refineTowns = Array.isArray(catalogs?.toolsCatalog?.refineTowns) ? catalogs.toolsCatalog.refineTowns : [];
    const inRefineTown = refineTowns.length ? refineTowns.includes(String(snapshot?.mapId || "")) : REPAIR_TOWNS.has(String(snapshot?.mapId || ""));

    // Safe refine plan from lv -> safeLimit
    const safeSteps = [];
    let safeZeny = 0;
    const safeMats = new Map();
    if (Array.isArray(stepList) && lv < safeLimit) {
      for (let i = lv; i < safeLimit; i += 1) {
        const s = stepList[i];
        if (!Array.isArray(s)) break;
        safeSteps.push({ material: Number(s[0]), materialName: String(s[1]), price: Number(s[3]) });
        safeZeny += Number(s[3]) || 0;
        const mId = Number(s[0]);
        const prev = safeMats.get(mId) || { id: mId, name: String(s[1]), qty: 0 };
        prev.qty += 1;
        safeMats.set(mId, prev);
      }
    }
    const zeny = Number(snapshot?.character?.zeny || 0);
    const canAffordSafe = safeSteps.length > 0 && zeny >= safeZeny
      && [...safeMats.values()].every((m) => countMat(m.id) >= m.qty);

    // Batch safe-refine identical copies (unequipped, unlocked, same refine/cards/forged)
    let batchCount = 0;
    if (!worn && safeSteps.length > 0) {
      const sigOf = (x) => JSON.stringify([x.itemId, x.refine || 0, x.cards || [], x.forged || null, Boolean(x.bound), x.expiresWallMs || 0]);
      const targetSig = sigOf(item);
      batchCount = inv.filter((x) => x && !equippedMap.has(Number(x.uid)) && !x.locked && !x.unidentified && !x.broken && sigOf(x) === targetSig).length;
    }

    const enrichedMatId = isWeapon ? (meta.wLv >= 3 ? 7620 : 0) : 7619;
    const enrichedHave = enrichedMatId ? countMat(enrichedMatId) : 0;
    const hdMatId = isWeapon ? (meta.wLv >= 3 ? 6240 : 0) : 6241;
    const hdHave = hdMatId ? countMat(hdMatId) : 0;
    const wsLv = Number(snapshot?.character?.skills?.WS_WEAPONREFINE || 0);
    const canSkillRefine = isWeapon && wsLv > lv;

    return {
      maxed: false,
      lv,
      isWeapon,
      safeLimit,
      worn,
      inRefineTown,
      step,
      stepMatHave: step ? countMat(step.material) : 0,
      safeSteps,
      safeZeny,
      safeMats: [...safeMats.values()],
      canAffordSafe,
      batchCount,
      enrichedMatId,
      enrichedHave,
      hdMatId,
      hdHave,
      canHd: lv >= safeLimit && hdMatId > 0 && hdHave > 0,
      canSkillRefine,
    };
  }

  const EMPTY_NUM_SET = new Set();
  const numericIdSetCache = new WeakMap();
  const numericArraySigCache = new WeakMap();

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

  function numericArraySig(arr) {
    if (!Array.isArray(arr) || arr.length === 0) return "0";
    const len = arr.length;
    const first = arr[0];
    const last = arr[len - 1];
    const cached = numericArraySigCache.get(arr);
    if (cached && cached.len === len && cached.first === first && cached.last === last) {
      return cached.sig;
    }
    let h = 2166136261 >>> 0;
    for (let i = 0; i < len; i += 1) {
      h ^= (Number(arr[i]) || 0);
      h = Math.imul(h, 16777619) >>> 0;
    }
    const sig = `${len}:${h.toString(36)}`;
    numericArraySigCache.set(arr, { len, first, last, sig });
    return sig;
  }

  function filterAndSortInventoryItems(items, {
    category = "all",
    query = "",
    equippedOnly = false,
    hideEquipped = false,
    favOnly = false,
    lockFilter = "all", // "all" | "locked" | "unlocked"
    traitFilter = "all", // "all" | "carded" | "refined" | "unidentified" | "sellable"
    ruleFilter = "all", // "all" | "autoSell" | "autoStorage" | "autoDiscard" | "rarePickup" | "supply"
    sortBy = "default", // "default" | "equipped" | "id" | "name" | "qty" | "weight" | "refine"
    guard = null,
    snapshot = null,
    catalogs = null,
  } = {}) {
    const kw = String(query || "").trim().toLowerCase();
    const tokens = kw ? kw.split(/\s+/).filter(Boolean) : [];
    const equippedMap = buildEquippedSlotMap(snapshot);
    const supplyIds = collectSupplyItemIds(snapshot?.config);
    const autoSellSet = getCachedNumericIdSet(snapshot?.config?.autoSell);
    const autoStorageSet = getCachedNumericIdSet(snapshot?.config?.autoStorage?.items);
    const autoStorageKeepMap = snapshot?.config?.autoStorage?.keep && typeof snapshot.config.autoStorage.keep === "object"
      ? snapshot.config.autoStorage.keep
      : {};
    const autoStorageEnabled = Boolean(snapshot?.config?.autoStorage?.enabled);
    const autoDiscardSet = getCachedNumericIdSet(snapshot?.config?.autoDiscard);
    const rarePickupSet = getCachedNumericIdSet(snapshot?.config?.rarePickup);
    const ignoreDropsSet = getCachedNumericIdSet(snapshot?.config?.ignoreDrops);
    const autoSellHeld = snapshot?.autoSellHeld || {};
    const enriched = [];

    for (let idx = 0; idx < (items || []).length; idx += 1) {
      const item = items[idx];
      if (!item || !(Number(item.qty) > 0)) continue;
      const meta = getItemMetaFromCatalog(item.itemId, catalogs);
      const cat = classifyInventoryCategory(meta);
      if (category !== "all" && cat !== category) continue;

      const uid = Number(item.uid);
      const equippedSlot = equippedMap.get(uid) || "";
      const isEquipped = Boolean(equippedSlot);
      if (equippedOnly && !isEquipped) continue;
      if (hideEquipped && isEquipped) continue;

      const isFav = Boolean(Array.isArray(guard?.fav) && guard.fav.includes(Number(item.itemId)));
      if (favOnly && !isFav) continue;

      const guardHit = evaluateItemGuard(guard, item, meta);
      const isStrongLocked = Boolean(guardHit?.strong);
      if (lockFilter === "locked" && !isStrongLocked) continue;
      if (lockFilter === "unlocked" && isStrongLocked) continue;

      const cardNames = resolveCardNames(item, catalogs);
      const hasCards = cardNames.length > 0;
      const refine = Number(item.refine) || 0;
      if (traitFilter === "carded" && !hasCards) continue;
      if (traitFilter === "refined" && refine <= 0) continue;
      if (traitFilter === "unidentified" && !item.unidentified) continue;
      if (traitFilter === "sellable") {
        const sc = evaluateInventorySellable(snapshot?.character, guard, item, item.qty, meta, equippedMap);
        if (!sc.ok) continue;
      }

      const iid = Number(item.itemId);
      const heldInfo = autoSellHeld[uid] || null;
      const isAutoSell = autoSellSet.has(iid) && !heldInfo;
      const isAutoSellHeld = autoSellSet.has(iid) && Boolean(heldInfo);
      const isAutoStorage = autoStorageSet.has(iid);
      const autoStorageKeep = Math.max(0, Math.floor(Number(autoStorageKeepMap[String(iid)] || 0)));
      const isAutoDiscard = autoDiscardSet.has(iid);
      const isRarePickup = rarePickupSet.has(iid);
      const isIgnoreDrop = ignoreDropsSet.has(iid);
      const isSupply = supplyIds.has(iid);
      if (ruleFilter === "autoSell" && !isAutoSell && !isAutoSellHeld) continue;
      if (ruleFilter === "autoStorage" && !isAutoStorage) continue;
      if (ruleFilter === "autoDiscard" && !isAutoDiscard) continue;
      if (ruleFilter === "rarePickup" && !isRarePickup) continue;
      if (ruleFilter === "supply" && !isSupply) continue;

      const label = formatInventoryItemLabel(item, catalogs);
      if (tokens.length > 0) {
        const hay = [
          label,
          item.unidentified ? (meta.unidentifiedName || meta.name) : meta.name,
          !item.unidentified && meta.unidentifiedName ? meta.unidentifiedName : "",
          String(item.itemId),
          ...cardNames,
          refine > 0 ? `+${refine}` : "",
          meta.cardSlots > 0 ? `[${meta.cardSlots}]` : "",
          isEquipped ? "裝備中" : "",
        ].join(" ").toLowerCase();
        if (!tokens.every((tk) => hay.includes(tk))) continue;
      }

      const totalWeight10 = toWeight10(meta.weight) * (Number(item.qty) || 1);
      enriched.push({
        key: uid,
        origIndex: idx,
        item,
        meta,
        category: cat,
        label,
        cardNames,
        hasCards,
        refine,
        equippedSlot,
        isEquipped,
        isFav,
        guardHit,
        isStrongLocked,
        isSupply,
        isAutoSell,
        isAutoSellHeld,
        heldInfo,
        isAutoStorage,
        autoStorageKeep,
        autoStorageEnabled,
        isAutoDiscard,
        isRarePickup,
        isIgnoreDrop,
        totalWeight10,
      });
    }

    enriched.sort((a, b) => {
      if (sortBy === "equipped") {
        return (Number(b.isEquipped) - Number(a.isEquipped))
          || (a.item.itemId - b.item.itemId)
          || (b.refine - a.refine)
          || (a.key - b.key);
      }
      if (sortBy === "id") {
        return (a.item.itemId - b.item.itemId)
          || (Number(b.isEquipped) - Number(a.isEquipped))
          || (b.refine - a.refine)
          || (a.key - b.key);
      }
      if (sortBy === "qty") {
        return (b.item.qty - a.item.qty)
          || a.meta.name.localeCompare(b.meta.name, "zh-Hant")
          || (a.key - b.key);
      }
      if (sortBy === "weight") {
        return (b.totalWeight10 - a.totalWeight10)
          || a.meta.name.localeCompare(b.meta.name, "zh-Hant")
          || (a.key - b.key);
      }
      if (sortBy === "refine") {
        return (b.refine - a.refine)
          || (Number(b.hasCards) - Number(a.hasCards))
          || a.meta.name.localeCompare(b.meta.name, "zh-Hant")
          || (a.key - b.key);
      }
      if (sortBy === "name") {
        return a.meta.name.localeCompare(b.meta.name, "zh-Hant")
          || (a.item.itemId - b.item.itemId)
          || (b.refine - a.refine)
          || (a.key - b.key);
      }
      if (sortBy === "native") {
        return (Number(b.isEquipped) - Number(a.isEquipped)) || (a.origIndex - b.origIndex);
      }
      // "default" (and legacy "equipped"): equipped items pinned to top, then sorted by item ID
      return (Number(b.isEquipped) - Number(a.isEquipped))
        || (a.item.itemId - b.item.itemId)
        || (b.refine - a.refine)
        || (a.key - b.key);
    });
    return enriched;
  }

  function groupInventoryEntries(entries) {
    const map = new Map();
    for (const entry of (entries || [])) {
      const baseName = entry.item.unidentified
        ? (entry.meta.unidentifiedName || entry.meta.name)
        : entry.meta.name;
      const groupKey = `${baseName.normalize("NFKC").toLowerCase()}::${entry.meta.category}::${entry.item.unidentified ? 1 : 0}`;
      let g = map.get(groupKey);
      if (!g) {
        g = {
          key: groupKey,
          name: baseName,
          itemId: entry.item.itemId,
          entries: [],
          totalQty: 0,
          totalWeight10: 0,
          maxRefine: 0,
          anyEquipped: false,
          anyCarded: false,
          anyLocked: false,
          anyFav: false,
        };
        map.set(groupKey, g);
      }
      g.entries.push(entry);
      g.totalQty += Number(entry.item.qty) || 1;
      g.totalWeight10 += entry.totalWeight10;
      if (entry.refine > g.maxRefine) g.maxRefine = entry.refine;
      if (entry.isEquipped) g.anyEquipped = true;
      if (entry.hasCards) g.anyCarded = true;
      if (entry.isStrongLocked) g.anyLocked = true;
      if (entry.isFav) g.anyFav = true;
    }
    return [...map.values()];
  }

  function mergePartialSnapshot(prev, next, kept = null) {
    if (!next || typeof next !== "object") return prev || null;
    if (!prev || typeof prev !== "object") return next;
    const prevId = prev.character?.id;
    const nextId = next.character?.id;
    if (prevId != null && nextId != null && String(prevId) !== String(nextId)) {
      return next;
    }
    const keys = new Set([...(Array.isArray(kept) ? kept : []), "config", "profiles", "stats", "autoSellHeld"]);
    let out = next;
    let copied = false;
    for (const k of keys) {
      if (out[k] === undefined && prev[k] !== undefined) {
        if (!copied) { out = { ...out }; copied = true; }
        out[k] = prev[k];
      }
    }
    return out;
  }

  function findInventoryPageRoot(doc) {
    if (!doc?.querySelector) return null;
    const searchInput = doc.querySelector('input[aria-label="搜尋物品"]');
    if (!searchInput) return null;
    if (searchInput.closest?.("[data-pq-inv-shell]")) return null;
    const toolbar = searchInput.parentElement;
    const col = toolbar?.parentElement;
    if (!col) return null;
    const parent = col.parentElement;
    const cls = typeof parent?.className === "string" ? parent.className : "";
    if (parent && parent.children?.length >= 2 && /\bmd:flex-row\b/.test(cls)) {
      return { container: parent, layout: "classic" };
    }
    return { container: col, layout: "ui2" };
  }

  function pickRangeSelection(entries, pickedSet, anchorKey, targetKey, targetChecked, canPick = () => true) {
    const list = entries || [];
    const idxA = list.findIndex((x) => Number(x.key) === Number(anchorKey));
    const idxB = list.findIndex((x) => Number(x.key) === Number(targetKey));
    if (idxA < 0 || idxB < 0) return false;
    const [lo, hi] = idxA < idxB ? [idxA, idxB] : [idxB, idxA];
    let changed = false;
    for (let i = lo; i <= hi; i += 1) {
      const target = list[i];
      if (!target || !canPick(target)) continue;
      const k = Number(target.key);
      if (targetChecked) {
        if (!pickedSet.has(k)) { pickedSet.add(k); changed = true; }
      } else if (pickedSet.has(k)) {
        pickedSet.delete(k); changed = true;
      }
    }
    return changed;
  }

  const ITEM_ICON_PATH_RE = /^\/?client\/item\/(\d+)\.(png|webp|jpg|jpeg)$/i;
  const ITEM_DETAIL_ART_PATH_RE = /^\/?client\/(collection|card)\/(\d+)\.(png|webp|jpg|jpeg)$/i;

  function mimeFromImageExt(ext) {
    const e = String(ext || "").toLowerCase();
    if (e === "webp") return "image/webp";
    if (e === "jpg" || e === "jpeg") return "image/jpeg";
    return "image/png";
  }

  function toItemIconBlob(raw, mimeType = "image/png") {
    if (!raw || typeof Blob === "undefined") return null;
    if (raw instanceof Blob) return raw.size ? (raw.type ? raw : raw.slice(0, raw.size, mimeType)) : null;
    if (raw instanceof Uint8Array || raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) {
      const b = new Blob([raw], { type: mimeType });
      return b.size ? b : null;
    }
    if (typeof raw === "object") {
      if (raw.blob instanceof Blob) return raw.blob.size ? (raw.blob.type ? raw.blob : raw.blob.slice(0, raw.blob.size, mimeType)) : null;
      if (raw.bytes) {
        const b = new Blob([raw.bytes], { type: raw.type || mimeType });
        return b.size ? b : null;
      }
    }
    return null;
  }

  function collectPackAssets({ baseRecord = null, watchEntries = [] } = {}) {
    const icons = new Map();
    const detailArt = new Map();
    const scanPairs = (pairs) => {
      for (const [p, raw] of pairs) {
        if (typeof p !== "string") continue;
        let m = p.match(ITEM_ICON_PATH_RE);
        if (m) {
          const id = Number(m[1]);
          if (Number.isInteger(id) && id > 0) icons.set(id, () => toItemIconBlob(raw, mimeFromImageExt(m[2])));
          continue;
        }
        m = p.match(ITEM_DETAIL_ART_PATH_RE);
        if (m) {
          const id = Number(m[2]);
          if (Number.isInteger(id) && id > 0) detailArt.set(`${m[1].toLowerCase()}:${id}`, () => toItemIconBlob(raw, mimeFromImageExt(m[3])));
        }
      }
    };
    if (baseRecord && baseRecord.enabled !== false) {
      const src = baseRecord.files ?? baseRecord.data ?? null;
      if (src instanceof Map) scanPairs(src.entries());
      else if (src && typeof src === "object") scanPairs(Object.entries(src));
    }
    const sortedWatch = (Array.isArray(watchEntries) ? watchEntries : [])
      .slice()
      .sort((a, b) => String(a?.group || "").localeCompare(String(b?.group || "")));
    for (const w of sortedWatch) {
      const archive = w?.archive;
      const table = w?.indexTable;
      if (!archive || typeof archive.slice !== "function" || !table || typeof table !== "object") continue;
      for (const [p, range] of Object.entries(table)) {
        if (!Array.isArray(range) || range.length < 2) continue;
        const start = Number(range[0]);
        const size = Number(range[1]);
        if (!Number.isFinite(start) || !Number.isFinite(size) || start < 0 || size <= 0) continue;
        let m = String(p || "").match(ITEM_ICON_PATH_RE);
        if (m) {
          const id = Number(m[1]);
          if (Number.isInteger(id) && id > 0 && !icons.has(id)) {
            icons.set(id, () => archive.slice(start, start + size, mimeFromImageExt(m[2])));
          }
          continue;
        }
        m = String(p || "").match(ITEM_DETAIL_ART_PATH_RE);
        if (m) {
          const id = Number(m[2]);
          const k = `${m[1].toLowerCase()}:${id}`;
          if (Number.isInteger(id) && id > 0 && !detailArt.has(k)) {
            detailArt.set(k, () => archive.slice(start, start + size, mimeFromImageExt(m[3])));
          }
        }
      }
    }
    return { icons, detailArt };
  }

  const exported = {
    INVENTORY_CATEGORIES,
    AUTO_GUARD_RULE_DESCRIPTIONS,
    ORE_RECIPES,
    BUILTIN_CUSTOM_ITEMS,
    mergeHeldItemsIntoMap,
    getItemMetaFromCatalog,
    classifyInventoryCategory,
    isIndividuallyLockable,
    formatInventoryItemLabel,
    resolveCardNames,
    resolveSocketedCardDetails,
    isAutoGuardRuleOn,
    evaluateItemGuard,
    collectSupplyItemIds,
    computeOverchargeSellPrice,
    buildEquippedSlotMap,
    evaluateInventorySellable,
    evaluateInventoryDiscardable,
    getInventoryQuickAction,
    cardMatchesEquipSlotType,
    listCompatibleCardTargets,
    computeRefineInfo,
    filterAndSortInventoryItems,
    groupInventoryEntries,
    mergePartialSnapshot,
    findInventoryPageRoot,
    pickRangeSelection,
    getCachedNumericIdSet,
    numericArraySig,
  };

  root.PQInventoryEnhancer = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }

  if (typeof document === "undefined" || typeof window === "undefined" || !root.chrome?.runtime?.getURL) {
    return;
  }
  if (!/^https:\/\/playpq\.com$/i.test(window.location.origin)) {
    return;
  }

  // =========================================================================
  // Live Browser Runtime (Zero-FOUC Backpack Workspace Enhancer)
  // =========================================================================
  const LS_VIEW_MODE = "pq_inv_view_mode_v1"; // "list" | "grid"
  const LS_SORT_BY = "pq_inv_sort_by_v1";
  const LS_GROUP_BY_NAME = "pq_inv_group_name_v1";
  const LS_HIDE_EQUIPPED = "pq_inv_hide_equipped_v1";

  function readLs(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v == null ? fallback : v;
    } catch { return fallback; }
  }
  function writeLs(key, val) {
    try { localStorage.setItem(key, String(val)); } catch {}
  }

  const state = {
    charId: "",
    snapshot: null,
    guard: {},
    sellBacks: null,
    sellBacksFetching: null,
    heldItemsById: new Map(),
    catalogs: null,
    catalogPromise: null,
    guardFetching: null,
    watchManifest: {},
    iconPackPromise: null,
    iconPackMap: null,
    detailArtPackMap: null,
    iconPackKey: "",
    iconUrlCache: new Map(),
    detailArtUrlCache: new Map(),
    useNativeView: false,
    viewMode: readLs(LS_VIEW_MODE, "list") === "grid" ? "grid" : "list",
    mobilePane: "list", // "list" | "detail"
    // Filters
    query: "",
    queryDraft: "",
    category: "all",
    equippedOnly: false,
    hideEquipped: readLs(LS_HIDE_EQUIPPED, "0") === "1",
    favOnly: false,
    lockFilter: "all",
    traitFilter: "all",
    ruleFilter: "all",
    sortBy: readLs(LS_SORT_BY, "default"),
    groupByName: readLs(LS_GROUP_BY_NAME, "0") === "1",
    expandedGroups: new Set(),
    // Selection & Batch
    selectedUid: null,
    batchMode: false,
    batchPicked: new Set(),
    batchAnchor: null,
    // Detail form states
    sellQtyInput: "",
    discardQtyInput: "",
    boxQtyInput: "",
    lastBoxResult: null,
    cardPickKey: "",
    cfgDraft: null,
    cfgSaving: false,
    // Modals & status
    busy: false,
    statusText: "",
    statusTone: "ok",
    statusTimer: 0,
    guardModalOpen: false,
    confirmModal: null, // { title, lines, skipped, note, confirmLabel, danger, onConfirm }
    // Mounted DOM
    mountedContainer: null,
    mountedShell: null,
    enhancing: false,
    observer: null,
  };

  let pointerDownInShell = false;
  let pointerDownSafetyTimer = null;
  let pendingDeferredRender = false;
  let lastRenderedBodySig = "";
  let lastRenderedHeaderSig = "";
  let shellResizeObserver = null;
  let dragSession = null;
  let suppressClickUntil = 0;
  let currentEntriesForDrag = [];

  function inventoryBodySig(snap) {
    if (!snap || typeof snap !== "object") return "";
    const inv = Array.isArray(snap.inventory)
      ? snap.inventory.map((i) => `${i.uid}:${i.itemId}:${i.qty}:${i.locked ? 1 : 0}:${i.refine || 0}:${i.broken ? 1 : 0}:${i.unidentified ? 1 : 0}:${(i.cards || []).join(".")}`).join(",")
      : "";
    const eq = snap.equipment && typeof snap.equipment === "object"
      ? Object.entries(snap.equipment).map(([k, v]) => `${k}=${v ?? ""}`).join(";")
      : "";
    const cfgObj = snap.config;
    const cfg = cfgObj
      ? `${numericArraySig(cfgObj.autoSell)}|${cfgObj.autoStorage?.enabled ? 1 : 0}:${numericArraySig(cfgObj.autoStorage?.items)}:${cfgObj.autoStorage?.keep ? Object.keys(cfgObj.autoStorage.keep).length : 0}|${numericArraySig(cfgObj.autoDiscard)}|${numericArraySig(cfgObj.rarePickup)}|${numericArraySig(cfgObj.ignoreDrops)}`
      : "";
    return `${snap.character?.id ?? ""}|${snap.mapId ?? ""}|${snap.activity ?? ""}|${eq}|${cfg}|${inv}`;
  }

  function inventoryHeaderSig(snap) {
    if (!snap || typeof snap !== "object") return "";
    return `${snap.weight ?? ""}|${snap.derived?.weightMax ?? ""}|${snap.character?.zeny ?? ""}`;
  }

  function patchInventoryHeaderInPlace(shell, snap) {
    if (!shell || !snap) return false;
    const zEl = shell.querySelector("[data-pq-inv-zeny-val]");
    const wLbl = shell.querySelector("[data-pq-inv-weight-lbl]");
    const wFill = shell.querySelector("[data-pq-inv-weight-fill]");
    if (!zEl || !wLbl || !wFill) return false;
    const curW10 = toWeight10(snap.weight || 0);
    const maxW10 = toWeight10(snap.derived?.weightMax || 0);
    const wPct = maxW10 > 0 ? Math.min(100, Math.round((curW10 / maxW10) * 100)) : 0;
    const zeny = Number(snap.character?.zeny ?? 0);
    zEl.textContent = zeny.toLocaleString();
    wLbl.textContent = `負重 ${formatWeight(curW10)} / ${formatWeight(maxW10)} (${wPct}%)`;
    wFill.style.width = `${wPct}%`;
    wFill.className = `pq-inv-bar-fill${wPct >= 90 ? " is-danger" : wPct >= 50 ? " is-warn" : ""}`;
    return true;
  }

  function isEditingInShell() {
    const active = document.activeElement;
    if (!active || !/^(INPUT|TEXTAREA|SELECT)$/i.test(active.tagName)) return false;
    if (active.type === "checkbox" || active.type === "radio") return false;
    return Boolean(state.mountedShell?.isConnected && state.mountedShell.contains(active));
  }

  function setStatus(text, tone = "ok", ttlMs = 4000) {
    state.statusText = text || "";
    state.statusTone = tone;
    if (state.statusTimer) window.clearTimeout(state.statusTimer);
    if (text && ttlMs > 0) {
      state.statusTimer = window.setTimeout(() => {
        state.statusText = "";
        state.statusTimer = 0;
        if (state.mountedShell?.isConnected) {
          for (const el of state.mountedShell.querySelectorAll(":scope > .pq-inv-status")) el.remove();
        }
      }, ttlMs);
    }
  }

  function ingestHeldItems(...sources) {
    mergeHeldItemsIntoMap(state.heldItemsById, ...sources);
    if (state.catalogs) state.catalogs.heldItemsById = state.heldItemsById;
  }

  // ── Catalogs & Local Icon Pack ───────────────────────────────────────────
  function clearNegativeIconCache() {
    for (const [k, u] of state.iconUrlCache.entries()) if (!u) state.iconUrlCache.delete(k);
    for (const [k, u] of state.detailArtUrlCache.entries()) if (!u) state.detailArtUrlCache.delete(k);
  }

  function hydratePendingIcons() {
    if (!state.mountedShell?.isConnected) return;
    if (state.iconPackMap && state.iconPackMap.size > 0) {
      for (const el of state.mountedShell.querySelectorAll(".pq-inv-ico[data-pq-ico-id]")) {
        const id = Number(el.dataset.pqIcoId);
        const url = resolveItemIconUrl(id);
        if (!url) continue;
        el.classList.remove("is-placeholder");
        delete el.dataset.pqIcoId;
        const img = document.createElement("img");
        img.src = url;
        img.alt = "";
        img.loading = "lazy";
        img.decoding = "async";
        el.replaceChildren(img);
      }
    }
    if (state.detailArtPackMap && state.detailArtPackMap.size > 0) {
      for (const el of state.mountedShell.querySelectorAll(".pq-inv-detail-art[data-pq-art-id]")) {
        const id = Number(el.dataset.pqArtId);
        const isCard = el.dataset.pqArtCard === "1";
        const url = resolveItemDetailArtUrl(id, isCard);
        if (!url) continue;
        delete el.dataset.pqArtId;
        const img = document.createElement("img");
        img.src = url;
        img.alt = "";
        img.decoding = "async";
        el.replaceChildren(img);
      }
    }
  }

  async function ensureCatalogs() {
    if (state.catalogs?.dropCatalog?.items) return state.catalogs;
    if (state.catalogPromise) return state.catalogPromise;
    state.catalogPromise = (async () => {
      try {
        const res = await chrome.runtime.sendMessage({
          type: "ro-vault:get-catalogs",
          keys: [
            "dropCatalog", "itemDetails", "mailItems",
            "marketSlots", "marketWeights", "marketTowns",
            "itemSupplyMeta", "itemLabels", "toolsCatalog",
            "equipReq", "jobLabels",
          ],
        });
        if (res?.ok && res.catalogs) {
          state.catalogs = { ...res.catalogs, heldItemsById: state.heldItemsById };
          if (res.meta?.watchManifest) {
            const nextKey = Object.keys(res.meta.watchManifest).sort().join(",");
            if (nextKey !== state.iconPackKey) {
              state.watchManifest = res.meta.watchManifest;
              state.iconPackPromise = null;
              clearNegativeIconCache();
              void loadLocalIconPack().then(() => hydratePendingIcons());
            }
          }
          return state.catalogs;
        }
      } catch {}
      if (!state.catalogs) state.catalogs = { heldItemsById: state.heldItemsById };
      return state.catalogs;
    })().finally(() => {
      state.catalogPromise = null;
      if (state.mountedShell?.isConnected) renderMountedShell();
    });
    return state.catalogPromise;
  }

  async function loadLocalIconPack() {
    const key = Object.keys(state.watchManifest || {}).sort().join(",");
    if (state.iconPackPromise && state.iconPackKey === key) return state.iconPackPromise;
    state.iconPackKey = key;
    const emptyPack = () => ({ icons: new Map(), detailArt: new Map() });
    const p = (async () => {
      if (typeof indexedDB === "undefined") return emptyPack();
      try {
        if (typeof indexedDB.databases === "function") {
          const dbs = await indexedDB.databases().catch(() => null);
          if (Array.isArray(dbs) && !dbs.some((d) => d && d.name === "norn-resource-pack")) return emptyPack();
        }
        const records = await new Promise((resolve) => {
          let aborted = false;
          const req = indexedDB.open("norn-resource-pack", 1);
          req.onupgradeneeded = () => { aborted = true; try { req.transaction?.abort(); } catch {} };
          req.onerror = () => resolve(null);
          req.onblocked = () => resolve(null);
          req.onsuccess = () => {
            const db = req.result;
            if (aborted || !db.objectStoreNames.contains("packs")) { db.close(); resolve(null); return; }
            try {
              const tx = db.transaction("packs", "readonly");
              const store = tx.objectStore("packs");
              const keysReq = store.getAllKeys();
              const valsReq = store.getAll();
              tx.oncomplete = () => {
                db.close();
                const map = new Map();
                const keys = keysReq.result || [];
                const vals = valsReq.result || [];
                for (let i = 0; i < keys.length; i += 1) map.set(String(keys[i]), vals[i]);
                resolve(map);
              };
              tx.onerror = () => { db.close(); resolve(null); };
              tx.onabort = () => { db.close(); resolve(null); };
            } catch { db.close(); resolve(null); }
          };
        });
        if (!records || records.size === 0) return emptyPack();
        const baseRecord = records.get("current") || null;
        const watchEntries = [];
        const wm = state.watchManifest && typeof state.watchManifest === "object" ? state.watchManifest : {};
        for (const wk of [...records.keys()].filter((k) => k.startsWith("watch:")).sort()) {
          const entry = records.get(wk);
          if (!entry || typeof entry !== "object") continue;
          const group = String(entry.group || wk.slice(6));
          const meta = wm[group];
          const archive = entry.archive instanceof Blob
            ? entry.archive
            : (entry.bytes ? new Blob([entry.bytes], { type: "application/zip" }) : null);
          if (!archive || !meta || !Number.isFinite(meta.offset) || !Number.isFinite(meta.length)) continue;
          if (archive.size < meta.offset + meta.length) continue;
          try {
            const indexTable = JSON.parse(await archive.slice(meta.offset, meta.offset + meta.length).text());
            if (indexTable && typeof indexTable === "object") watchEntries.push({ group, archive, indexTable });
          } catch {}
        }
        return collectPackAssets({ baseRecord, watchEntries });
      } catch {
        return emptyPack();
      }
    })();
    state.iconPackPromise = p;
    const res = await p;
    if (res.icons.size > 0 || res.detailArt.size > 0) {
      state.iconPackMap = res.icons;
      state.detailArtPackMap = res.detailArt;
      clearNegativeIconCache();
    } else if (state.iconPackPromise === p) {
      state.iconPackPromise = null;
    }
    return res;
  }

  function resolveItemIconUrl(itemId) {
    const id = Number(itemId);
    if (!id) return null;
    if (state.iconUrlCache.has(id)) return state.iconUrlCache.get(id);
    if (state.iconPackMap && state.iconPackMap.size > 0) {
      const getter = state.iconPackMap.get(id);
      if (typeof getter !== "function") { state.iconUrlCache.set(id, ""); return ""; }
      const blob = getter();
      if (!blob || !blob.size) { state.iconUrlCache.set(id, ""); return ""; }
      const url = URL.createObjectURL(blob);
      state.iconUrlCache.set(id, url);
      return url;
    }
    return undefined;
  }

  async function ensureItemIconUrl(itemId) {
    const id = Number(itemId);
    if (!id) return "";
    const syncHit = resolveItemIconUrl(id);
    if (syncHit !== undefined) return syncHit || "";
    const pack = await loadLocalIconPack();
    if (!pack?.icons?.size) return "";
    return resolveItemIconUrl(id) || "";
  }

  function resolveItemDetailArtUrl(itemId, isCard) {
    const id = Number(itemId);
    if (!id) return null;
    const key = `${isCard ? "card" : "collection"}:${id}`;
    if (state.detailArtUrlCache.has(key)) return state.detailArtUrlCache.get(key);
    if (state.detailArtPackMap && (state.detailArtPackMap.size > 0 || (state.iconPackMap && state.iconPackMap.size > 0))) {
      const cands = isCard ? [`card:${id}`, `collection:${id}`] : [`collection:${id}`];
      for (const c of cands) {
        const getter = state.detailArtPackMap.get(c);
        if (typeof getter !== "function") continue;
        const blob = getter();
        if (blob && blob.size) {
          const url = URL.createObjectURL(blob);
          state.detailArtUrlCache.set(key, url);
          return url;
        }
      }
      const small = resolveItemIconUrl(id) || "";
      state.detailArtUrlCache.set(key, small);
      return small;
    }
    return undefined;
  }

  async function ensureItemDetailArtUrl(itemId, isCard) {
    const id = Number(itemId);
    if (!id) return "";
    const syncHit = resolveItemDetailArtUrl(id, isCard);
    if (syncHit !== undefined) return syncHit || "";
    await loadLocalIconPack();
    return resolveItemDetailArtUrl(id, isCard) || "";
  }

  function makeItemIconEl(itemId, alt = "", unidentified = false) {
    const meta = getItemMetaFromCatalog(itemId, state.catalogs);
    const iconId = unidentified ? MAGNIFIER_ID : (meta.iconId || Number(itemId));
    const wrap = document.createElement("span");
    wrap.className = "pq-inv-ico";
    const mkImg = (url) => {
      const img = document.createElement("img");
      img.src = url;
      img.alt = alt;
      img.loading = "lazy";
      img.decoding = "async";
      return img;
    };
    const cached = resolveItemIconUrl(iconId);
    if (cached) {
      wrap.append(mkImg(cached));
    } else if (cached === undefined) {
      wrap.classList.add("is-placeholder");
      wrap.dataset.pqIcoId = String(iconId);
      void ensureItemIconUrl(iconId).then((url) => {
        if (!url || !wrap.isConnected) return;
        wrap.classList.remove("is-placeholder");
        delete wrap.dataset.pqIcoId;
        wrap.replaceChildren(mkImg(url));
      });
    } else {
      wrap.classList.add("is-placeholder");
      wrap.dataset.pqIcoId = String(iconId);
    }
    return wrap;
  }

  function makeDetailArtEl(itemId, isCard, unidentified = false) {
    const meta = getItemMetaFromCatalog(itemId, state.catalogs);
    const artId = unidentified ? MAGNIFIER_ID : (meta.iconId || Number(itemId));
    const box = document.createElement("div");
    box.className = `pq-inv-detail-art${isCard && !unidentified ? " is-card" : ""}`;
    const mkImg = (url) => {
      const img = document.createElement("img");
      img.src = url;
      img.alt = meta.name;
      img.decoding = "async";
      return img;
    };
    const cached = resolveItemDetailArtUrl(artId, isCard && !unidentified);
    if (cached) {
      box.append(mkImg(cached));
    } else if (cached === undefined) {
      box.dataset.pqArtId = String(artId);
      box.dataset.pqArtCard = isCard && !unidentified ? "1" : "0";
      void ensureItemDetailArtUrl(artId, isCard && !unidentified).then((url) => {
        if (!url || !box.isConnected) return;
        delete box.dataset.pqArtId;
        box.replaceChildren(mkImg(url));
      });
    } else {
      box.dataset.pqArtId = String(artId);
      box.dataset.pqArtCard = isCard && !unidentified ? "1" : "0";
    }
    return box;
  }

  // ── API Helpers ──────────────────────────────────────────────────────────
  function detectCurrentCharName() {
    const classicName = [...document.querySelectorAll(".xp-title .caption")]
      .map((c) => {
        const t = (c.textContent || "").trim();
        return t.match(/^.+? - \[([^\]]+)\]\s+.+?\s+Lv\.\d+\s*\/\s*Job\s+\d+$/)?.[1]
          || t.match(/^P文字冒險Q - \[([^\]]+)\]/)?.[1];
      })
      .find(Boolean);
    if (classicName) return classicName;
    const ui2 = document.querySelector(
      '.ui2-avatar + div > b:first-child, .ui2-mstatus button[aria-label="打開完整狀態"] > b:first-child, b[class*="text-[var(--ink-name"]'
    );
    return (ui2?.textContent || "").replace(/^[★☆✦✧✪✫✬✭✮✯]\s*/, "").trim();
  }

  async function resolveCharId() {
    if (state.charId) return state.charId;
    try {
      const res = await fetch("/api/characters", { credentials: "same-origin", signal: AbortSignal.timeout(8000) });
      if (!res.ok) return "";
      const data = await res.json();
      const list = Array.isArray(data?.characters) ? data.characters : [];
      const curName = detectCurrentCharName();
      const hit = (curName ? list.find((c) => String(c?.name || "").trim() === curName) : null) || list[0];
      if (hit?.id != null) {
        state.charId = String(hit.id);
        return state.charId;
      }
    } catch {}
    return state.charId || "";
  }

  async function fetchFreshSnapshot(force = false) {
    if (!force && state.snapshot?.character && state.snapshot?.inventory && state.snapshot?.config) return state.snapshot;
    const cid = await resolveCharId();
    if (!cid) return state.snapshot;
    try {
      const res = await fetch(`/api/characters/${encodeURIComponent(cid)}?deferCatchup=1`, {
        credentials: "same-origin",
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) return state.snapshot;
      const data = await res.json().catch(() => ({}));
      const snap = data?.view?.snapshot || data?.snapshot || null;
      ingestHeldItems(data, data?.view, snap);
      if (snap && typeof snap === "object") {
        state.snapshot = snap;
        pruneSelection();
        renderMountedShell();
      }
    } catch {}
    return state.snapshot;
  }

  async function fetchGuard(force = false) {
    if (!force && state.guard && Object.keys(state.guard).length > 0) return state.guard;
    if (state.guardFetching) return state.guardFetching;
    state.guardFetching = (async () => {
      try {
        const res = await fetch("/api/account/item-guard", { credentials: "same-origin", signal: AbortSignal.timeout(8000) });
        if (!res.ok) return state.guard;
        const data = await res.json().catch(() => ({}));
        if (data?.guard && typeof data.guard === "object") {
          state.guard = data.guard;
          renderMountedShell();
        }
      } catch {}
      return state.guard;
    })().finally(() => { state.guardFetching = null; });
    return state.guardFetching;
  }

  async function postGuardUpdate(payload) {
    const res = await fetch("/api/account/item-guard", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json", "x-ro-client": "1" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    const text = await res.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch {}
    if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
    if (data?.guard && typeof data.guard === "object") state.guard = data.guard;
    try { window.dispatchEvent(new CustomEvent("pq-item-guard-changed", { detail: { guard: state.guard } })); } catch {}
    return state.guard;
  }

  async function fetchSellBacks(force = false) {
    if (!force && state.sellBacks !== null) return state.sellBacks;
    if (state.sellBacksFetching) return state.sellBacksFetching;
    state.sellBacksFetching = (async () => {
      try {
        const res = await fetch("/api/sell-backs", { credentials: "same-origin", signal: AbortSignal.timeout(8000) });
        if (!res.ok) return state.sellBacks;
        const data = await res.json().catch(() => ({}));
        if (Array.isArray(data?.sellBacks)) {
          state.sellBacks = data.sellBacks;
          renderMountedShell();
        }
      } catch {}
      return state.sellBacks;
    })().finally(() => { state.sellBacksFetching = null; });
    return state.sellBacksFetching;
  }

  async function sendCommand(command, { maxAttempts = 2 } = {}) {
    const cid = await resolveCharId();
    if (!cid) throw new Error("找不到角色 ID，請重新整理頁面");
    let lastErr = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const commandId = globalThis.crypto?.randomUUID
          ? globalThis.crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
        const res = await fetch(`/api/characters/${encodeURIComponent(cid)}/commands`, {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "content-type": "application/json",
            "x-ro-client": "1",
            "x-ro-config-level": "11",
          },
          body: JSON.stringify({ commandId, command }),
          signal: AbortSignal.timeout(15000),
        });
        const text = await res.text();
        let body = {};
        try { body = text ? JSON.parse(text) : {}; } catch {}
        if (!res.ok || body?.ok === false) {
          const code = String(body?.error?.code || body?.code || "");
          const msg = body?.error?.message || body?.message || `HTTP ${res.status}`;
          if (attempt < maxAttempts && (RETRYABLE_CODES.has(code) || [429, 502, 503, 504].includes(res.status))) {
            await new Promise((r) => setTimeout(r, 420 * attempt));
            continue;
          }
          throw new Error(msg);
        }
        const view = body?.view && typeof body.view === "object" ? body.view : null;
        const snap = view?.snapshot || body?.snapshot || null;
        ingestHeldItems(body, view, snap);
        if (snap && typeof snap === "object") {
          state.snapshot = snap;
          try {
            window.postMessage({
              source: "ro-vault-cmd-view",
              characterId: cid,
              view: view?.snapshot ? view : { snapshot: snap },
            }, window.location.origin);
          } catch {}
        }
        if (Array.isArray(body?.sellBacks)) state.sellBacks = body.sellBacks;
        pruneSelection();
        return body;
      } catch (err) {
        lastErr = err;
        if (attempt >= maxAttempts) throw err;
        await new Promise((r) => setTimeout(r, 380 * attempt));
      }
    }
    throw lastErr || new Error("指令執行失敗");
  }

  function pruneSelection() {
    const inv = state.snapshot?.inventory || [];
    const uidSet = new Set(inv.filter((i) => i && i.qty > 0).map((i) => Number(i.uid)));
    if (state.selectedUid != null && !uidSet.has(Number(state.selectedUid))) {
      state.selectedUid = null;
      state.cfgDraft = null;
    }
    for (const u of [...state.batchPicked]) {
      if (!uidSet.has(Number(u))) state.batchPicked.delete(u);
    }
  }

  function getMapDisplayName(mapId) {
    return state.catalogs?.marketTowns?.[mapId] || mapId || "—";
  }

  function isTownMapId(mapId) {
    return Boolean(mapId && state.catalogs?.marketTowns && Object.prototype.hasOwnProperty.call(state.catalogs.marketTowns, mapId));
  }

  // ── Command Runners ──────────────────────────────────────────────────────
  async function runAction(fn, okMsg = "") {
    if (state.busy) return null;
    state.busy = true;
    renderMountedShell();
    try {
      const res = await fn();
      if (okMsg) setStatus(typeof okMsg === "function" ? okMsg(res) : okMsg, "ok");
      return res;
    } catch (err) {
      setStatus(`操作失敗：${err?.message || String(err)}`, "error");
      return null;
    } finally {
      state.busy = false;
      renderMountedShell();
    }
  }

  async function runQuickRowAction(entry, qa) {
    if (!qa || state.busy) return;
    if (qa.kind === "unequip") {
      await runAction(() => sendCommand({ type: "unequip", slot: qa.slot }), `已卸下「${entry.meta.name}」`);
    } else if (qa.kind === "equip") {
      await runAction(() => sendCommand({ type: "equip", uid: entry.item.uid }), `已裝備「${entry.meta.name}」`);
    } else if (qa.kind === "identify") {
      await runAction(() => sendCommand({ type: "identify", uid: entry.item.uid, method: qa.method }), "已完成裝備鑑定");
    } else if (qa.kind === "use") {
      if (FATAL_USE_ITEM_IDS.has(Number(entry.item.itemId)) && state.snapshot?.character?.job !== "assassin_cross") {
        if (!window.confirm(`非十字刺客服用「${entry.meta.name}」會立即死亡，確定要使用嗎？`)) return;
      }
      await runAction(() => sendCommand({ type: "useItem", uid: entry.item.uid }), `已使用「${entry.meta.name}」`);
    }
  }

  async function runBulkLock(entries, locked) {
    if (state.busy || !entries.length) return;
    const indivUids = [];
    const stackIds = new Set();
    for (const e of entries) {
      if (isIndividuallyLockable(e.meta)) {
        if (Boolean(e.item.locked) !== locked) indivUids.push(e.item.uid);
      } else {
        stackIds.add(Number(e.item.itemId));
      }
    }
    if (!indivUids.length && !stackIds.size) {
      setStatus(locked ? "選取項目都已經上鎖了" : "選取項目都已經解鎖了", "ok", 2200);
      return;
    }
    await runAction(async () => {
      if (indivUids.length) {
        for (let i = 0; i < indivUids.length; i += 100) {
          await sendCommand({ type: "lockMany", uids: indivUids.slice(i, i + 100), locked }, { maxAttempts: 1 });
        }
      }
      if (stackIds.size) {
        await postGuardUpdate({ op: "lock", ids: [...stackIds], on: locked });
      }
    }, locked ? `已上鎖 ${indivUids.length + stackIds.size} 項` : `已解鎖 ${indivUids.length + stackIds.size} 項`);
  }

  // ── Drag Selection (List View Batch Mode) ────────────────────────────────
  function syncDragVisuals() {
    const scroll = state.mountedShell?.querySelector(".pq-inv-list-scroll");
    if (!scroll) return;
    for (const rowEl of scroll.querySelectorAll("[data-pq-sel-uid]")) {
      const uid = Number(rowEl.dataset.pqSelUid);
      const picked = state.batchPicked.has(uid);
      rowEl.classList.toggle("is-picked", picked);
      const cb = rowEl.querySelector(":scope > .pq-inv-cb");
      if (cb) cb.checked = picked;
    }
  }

  document.addEventListener("pointerdown", (e) => {
    if (e.target?.closest?.("[data-pq-inv-shell]")) {
      pointerDownInShell = true;
      clearTimeout(pointerDownSafetyTimer);
      pointerDownSafetyTimer = window.setTimeout(() => {
        pointerDownInShell = false;
        if (pendingDeferredRender && !state.busy) {
          pendingDeferredRender = false;
          renderMountedShell();
        }
      }, 800);
    }
    if (!state.batchMode || e.button !== 0 || e.pointerType === "touch" || state.busy) return;
    if (e.target?.closest?.("button, select, a, input:not(.pq-inv-cb)")) return;
    const rowEl = e.target?.closest?.("[data-pq-inv-shell] [data-pq-sel-uid]");
    if (!rowEl) return;
    const uid = Number(rowEl.dataset.pqSelUid);
    dragSession = {
      startUid: uid,
      lastUid: uid,
      targetChecked: !state.batchPicked.has(uid),
      active: false,
      changed: false,
    };
  }, true);

  document.addEventListener("pointermove", (e) => {
    if (!dragSession) return;
    if ((e.buttons & 1) === 0) {
      const wasActive = dragSession.active;
      dragSession = null;
      document.body.classList.remove("pq-inv-dragging");
      if (wasActive) renderMountedShell();
      return;
    }
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const rowEl = el?.closest?.("[data-pq-inv-shell] [data-pq-sel-uid]");
    if (!rowEl) return;
    const uid = Number(rowEl.dataset.pqSelUid);
    if (uid === dragSession.lastUid && dragSession.active) return;
    if (!dragSession.active) {
      if (uid === dragSession.startUid) return;
      dragSession.active = true;
      document.body.classList.add("pq-inv-dragging");
    }
    const changed = pickRangeSelection(currentEntriesForDrag, state.batchPicked, dragSession.lastUid, uid, dragSession.targetChecked);
    dragSession.lastUid = uid;
    if (changed) {
      dragSession.changed = true;
      syncDragVisuals();
    }
  }, true);

  function releasePointer() {
    if (pointerDownInShell) {
      clearTimeout(pointerDownSafetyTimer);
      window.setTimeout(() => {
        pointerDownInShell = false;
        if (pendingDeferredRender && !state.busy) {
          pendingDeferredRender = false;
          renderMountedShell();
        }
      }, 0);
    }
    if (!dragSession) return;
    const sess = dragSession;
    dragSession = null;
    document.body.classList.remove("pq-inv-dragging");
    if (sess.active) {
      suppressClickUntil = Date.now() + 90;
      state.batchAnchor = sess.lastUid;
      renderMountedShell();
    }
  }
  document.addEventListener("pointerup", releasePointer, true);
  document.addEventListener("pointercancel", releasePointer, true);

  // ── UI Builders ──────────────────────────────────────────────────────────
  function buildSearchBar({ draftValue = "", activeQuery = "", placeholder = "", focusKey = "", onDraftChange, onCommit, onClear }) {
    const group = document.createElement("div");
    group.className = "pq-inv-search-group";
    const wrap = document.createElement("div");
    wrap.className = "pq-inv-search-wrap";

    const inp = document.createElement("input");
    inp.type = "text";
    inp.enterKeyHint = "search";
    inp.autocomplete = "off";
    inp.spellcheck = false;
    inp.className = "pq-inv-in pq-inv-search";
    inp.placeholder = placeholder;
    inp.value = draftValue;
    if (focusKey) inp.dataset.pqFocusKey = focusKey;

    const clr = document.createElement("button");
    clr.type = "button";
    clr.className = "pq-inv-search-clr";
    clr.textContent = "✕";
    clr.title = "清除搜尋";
    clr.hidden = !draftValue;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pq-inv-btn is-primary";
    btn.textContent = "搜尋";

    let composing = false;
    const syncClr = () => { clr.hidden = !inp.value; };
    inp.addEventListener("compositionstart", () => { composing = true; });
    inp.addEventListener("compositionend", () => {
      composing = false;
      onDraftChange?.(inp.value);
      syncClr();
      if (inp.value === "" && activeQuery !== "") onClear?.();
    });
    inp.addEventListener("input", () => {
      onDraftChange?.(inp.value);
      syncClr();
      if (!composing && inp.value === "" && activeQuery !== "") onClear?.();
    });
    inp.addEventListener("keydown", (e) => {
      if (e.isComposing || composing || e.keyCode === 229) return;
      if (e.key === "Enter") { e.preventDefault(); onCommit?.(inp.value); }
      else if (e.key === "Escape" && (inp.value || activeQuery)) { e.preventDefault(); onClear?.(); }
    });
    clr.addEventListener("click", () => onClear?.());
    btn.addEventListener("click", () => onCommit?.(inp.value));

    wrap.append(inp, clr);
    group.append(wrap, btn);
    return group;
  }

  function selectEntry(entry) {
    if (!entry) return;
    const changed = Number(state.selectedUid) !== Number(entry.key);
    state.selectedUid = Number(entry.key);
    if (changed) {
      state.sellQtyInput = String(entry.item.qty);
      state.discardQtyInput = "1";
      state.boxQtyInput = String(Math.min(entry.item.qty, BOX_OPEN_MAX));
      state.cardPickKey = "";
      state.cfgDraft = null;
    }
    if (window.innerWidth <= 780) state.mobilePane = "detail";
    renderMountedShell();
  }

  function toggleBatchPick(entry, entriesOrder, shiftKey) {
    if (Date.now() < suppressClickUntil || state.busy) return;
    const uid = Number(entry.key);
    const isPicked = state.batchPicked.has(uid);
    if (shiftKey && state.batchAnchor != null) {
      pickRangeSelection(entriesOrder, state.batchPicked, state.batchAnchor, uid, !isPicked);
      state.batchAnchor = uid;
      renderMountedShell();
      return;
    }
    state.batchAnchor = uid;
    if (isPicked) state.batchPicked.delete(uid);
    else state.batchPicked.add(uid);
    renderMountedShell();
  }

  function makeGuardSlots(fav, locked, lockTitle = "", equipped = false, equippedTitle = "") {
    const wrap = document.createElement("span");
    wrap.className = "pq-inv-guard-slots";
    for (const [on, icon, label] of [[fav, "★", "已收藏"], [locked, "🔒", lockTitle || "已上鎖"]]) {
      const slot = document.createElement("span");
      slot.className = "pq-inv-guard-slot";
      if (on) {
        slot.textContent = icon;
        slot.title = label;
        slot.setAttribute("role", "img");
        slot.setAttribute("aria-label", label);
      }
      wrap.append(slot);
    }
    const eqSlot = document.createElement("span");
    eqSlot.className = equipped ? "pq-inv-eq-mark" : "pq-inv-guard-slot";
    if (equipped) {
      const eqLabel = equippedTitle || "裝備中";
      eqSlot.textContent = "E";
      eqSlot.title = eqLabel;
      eqSlot.setAttribute("role", "img");
      eqSlot.setAttribute("aria-label", eqLabel);
    }
    wrap.append(eqSlot);
    return wrap;
  }

  function renderListRow(entry, entriesOrder) {
    const uid = Number(entry.key);
    const isSelected = !state.batchMode && Number(state.selectedUid) === uid;
    const isPicked = state.batchMode && state.batchPicked.has(uid);
    const qa = state.batchMode ? null : getInventoryQuickAction(entry, state.snapshot);

    const row = document.createElement("div");
    row.className = `pq-inv-row${state.batchMode ? " has-cb" : ""}${isSelected ? " is-selected" : ""}${isPicked ? " is-picked" : ""}${entry.isEquipped ? " is-equipped" : ""}`;
    row.dataset.pqSelUid = String(uid);
    row.dataset.pqItemId = String(entry.item.itemId);
    row.dataset.pqItemName = entry.meta.name;
    row.dataset.pqItemWhere = "bag";
    if (entry.refine > 0) row.dataset.pqItemRefine = String(entry.refine);

    if (state.batchMode) {
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.className = "pq-inv-cb";
      cb.checked = isPicked;
      cb.disabled = state.busy;
      cb.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleBatchPick(entry, entriesOrder, e.shiftKey);
      });
      row.append(cb);
    }

    const main = document.createElement("div");
    main.className = "pq-inv-row-main";
    const top = document.createElement("div");
    top.className = "pq-inv-row-top";
    const eqLabel = entry.isEquipped ? `裝備中（${SLOT_LABELS[entry.equippedSlot] || entry.equippedSlot}）` : "";
    top.append(
      makeGuardSlots(entry.isFav, entry.isStrongLocked, entry.guardHit?.label, entry.isEquipped, eqLabel),
      makeItemIconEl(entry.item.itemId, entry.meta.name, Boolean(entry.item.unidentified))
    );

    const nm = document.createElement("span");
    nm.className = "pq-inv-row-name";
    nm.textContent = entry.label;
    nm.title = entry.label;
    top.append(nm);
    main.append(top);

    const ruleSlots = document.createElement("div");
    ruleSlots.className = "pq-inv-rule-slots";
    const addSlot = (text, cls, title) => {
      const sp = document.createElement("span");
      if (text) {
        sp.className = `pq-inv-tag pq-inv-slot-tag ${cls || ""}`.trim();
        sp.textContent = text;
        if (title) sp.title = title;
      } else {
        sp.className = "pq-inv-slot-empty";
        sp.setAttribute("aria-hidden", "true");
      }
      ruleSlots.append(sp);
    };

    // Slot 1: Item state (壞 / 綁 / 護; equipped state is shown as "E" before icon)
    if (entry.item.broken) {
      addSlot("壞", "is-danger", "裝備損壞");
    } else if (entry.item.bound) {
      addSlot("綁", "", "帳號綁定");
    } else if (!entry.isFav && entry.guardHit && !entry.isStrongLocked) {
      addSlot("護", "", entry.guardHit.label);
    } else {
      addSlot("", "", "");
    }

    // Slot 2: Town handling (存 / 賣)
    if (entry.isAutoStorage) {
      addSlot(
        "存",
        entry.autoStorageEnabled ? "is-rule-store" : "",
        entry.autoStorageEnabled
          ? `回城自動存倉${entry.autoStorageKeep > 0 ? `（身上保留 ${entry.autoStorageKeep} 個）` : ""}`
          : "在存倉清單上（回城存倉尚未啟用）"
      );
    } else if (entry.isAutoSell || entry.isAutoSellHeld) {
      addSlot(
        "賣",
        entry.isAutoSell ? "is-rule-sell" : "",
        entry.isAutoSellHeld
          ? `回城賣清單（此件受保護不賣：${entry.heldInfo?.reason || "保護"}）`
          : "已設為回城賣出"
      );
    } else {
      addSlot("", "", "");
    }

    // Slot 3: Supply (補)
    if (entry.isSupply) {
      addSlot("補", "is-rule-supply", "掛機補給設定用到的道具");
    } else {
      addSlot("", "", "");
    }

    // Slot 4: Discard / Pickup (棄 / 撿 / 略)
    if (entry.isAutoDiscard) {
      addSlot("棄", "is-rule-discard", "在丟棄清單上（掛機撿到會直接丟掉）");
    } else if (entry.isRarePickup) {
      addSlot("撿", "is-rule-supply", "已設為必撿道具");
    } else if (entry.isIgnoreDrop) {
      addSlot("略", "", "已設為不撿掉落");
    } else {
      addSlot("", "", "");
    }

    const right = document.createElement("div");
    right.className = "pq-inv-row-right";
    right.append(ruleSlots);
    const qtyEl = document.createElement("span");
    qtyEl.className = "pq-inv-qty";
    qtyEl.textContent = `×${entry.item.qty.toLocaleString()}`;
    right.append(qtyEl);

    if (!state.batchMode) {
      const actSlot = document.createElement("div");
      actSlot.className = "pq-inv-act-slot";
      if (qa) {
        const actBtn = document.createElement("button");
        actBtn.type = "button";
        actBtn.className = `pq-inv-quick-act${qa.kind === "unequip" ? " is-unequip" : ""}`;
        actBtn.textContent = qa.label;
        actBtn.title = qa.title;
        actBtn.disabled = state.busy;
        actBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          void runQuickRowAction(entry, qa);
        });
        actSlot.append(actBtn);
      }
      right.append(actSlot);
    }

    row.append(main, right);
    row.addEventListener("click", (e) => {
      if (e.target.closest("button, input")) return;
      if (state.batchMode) toggleBatchPick(entry, entriesOrder, e.shiftKey);
      else selectEntry(entry);
    });
    return row;
  }

  function renderGridTile(entry, entriesOrder) {
    const uid = Number(entry.key);
    const isSelected = !state.batchMode && Number(state.selectedUid) === uid;
    const isPicked = state.batchMode && state.batchPicked.has(uid);

    const tile = document.createElement("div");
    tile.className = `pq-inv-tile${isSelected ? " is-selected" : ""}${isPicked ? " is-picked" : ""}${entry.isEquipped ? " is-equipped" : ""}`;
    tile.title = `${entry.label} ×${entry.item.qty.toLocaleString()}（${formatWeight(entry.totalWeight10)}w）`;
    tile.dataset.pqSelUid = String(uid);
    tile.dataset.pqItemId = String(entry.item.itemId);
    tile.dataset.pqItemName = entry.meta.name;
    tile.dataset.pqItemWhere = "bag";
    if (entry.refine > 0) tile.dataset.pqItemRefine = String(entry.refine);

    const tl = document.createElement("div");
    tl.className = "pq-inv-tile-tl";
    if (state.batchMode) {
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.className = "pq-inv-cb";
      cb.checked = isPicked;
      cb.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleBatchPick(entry, entriesOrder, e.shiftKey);
      });
      tl.append(cb);
    }
    if (tl.childElementCount) tile.append(tl);

    const tr = document.createElement("div");
    tr.className = "pq-inv-tile-tr";
    if (entry.isFav) {
      const t = document.createElement("span");
      t.className = "pq-inv-guard-slot";
      t.textContent = "★";
      t.title = "已收藏";
      tr.append(t);
    }
    if (entry.isStrongLocked) {
      const t = document.createElement("span");
      t.className = "pq-inv-guard-slot";
      t.textContent = "🔒";
      t.title = entry.guardHit?.label || "已上鎖";
      tr.append(t);
    } else if (!entry.isFav && entry.guardHit) {
      const t = document.createElement("span");
      t.className = "pq-inv-tag";
      t.textContent = "護";
      t.title = entry.guardHit.label;
      tr.append(t);
    }
    if (tr.childElementCount) tile.append(tr);

    const icoWrap = document.createElement("div");
    icoWrap.className = "pq-inv-tile-ico-wrap";
    if (entry.isEquipped) {
      const eqLabel = `裝備中（${SLOT_LABELS[entry.equippedSlot] || entry.equippedSlot}）`;
      const eq = document.createElement("span");
      eq.className = "pq-inv-eq-mark";
      eq.textContent = "E";
      eq.title = eqLabel;
      eq.setAttribute("role", "img");
      eq.setAttribute("aria-label", eqLabel);
      icoWrap.append(eq);
    }
    icoWrap.append(makeItemIconEl(entry.item.itemId, entry.meta.name, Boolean(entry.item.unidentified)));
    tile.append(icoWrap);

    const nm = document.createElement("div");
    nm.className = "pq-inv-tile-name";
    nm.textContent = entry.label;
    tile.append(nm);

    const bl = document.createElement("div");
    bl.className = "pq-inv-tile-bl";
    if (entry.isAutoSell || entry.isAutoSellHeld) {
      const t = document.createElement("span");
      t.className = `pq-inv-tag${entry.isAutoSell ? " is-rule-sell" : ""}`;
      t.textContent = "賣";
      bl.append(t);
    }
    if (entry.isAutoStorage) {
      const t = document.createElement("span");
      t.className = `pq-inv-tag${entry.autoStorageEnabled ? " is-rule-store" : ""}`;
      t.textContent = "存";
      bl.append(t);
    }
    if (entry.isAutoDiscard) {
      const t = document.createElement("span");
      t.className = "pq-inv-tag is-rule-discard";
      t.textContent = "棄";
      bl.append(t);
    }
    if (entry.isSupply) {
      const t = document.createElement("span");
      t.className = "pq-inv-tag is-rule-supply";
      t.textContent = "補";
      bl.append(t);
    }
    if (bl.childElementCount) tile.append(bl);

    if (entry.item.qty > 1) {
      const br = document.createElement("div");
      br.className = "pq-inv-tile-br";
      br.textContent = `×${entry.item.qty.toLocaleString()}`;
      tile.append(br);
    }

    tile.addEventListener("click", (e) => {
      if (e.target.closest("input, button")) return;
      if (state.batchMode) toggleBatchPick(entry, entriesOrder, e.shiftKey);
      else selectEntry(entry);
    });
    return tile;
  }

  function renderItemsContainer(scroll, entries) {
    currentEntriesForDrag = entries;
    scroll.replaceChildren();
    if (!entries.length) {
      const emp = document.createElement("div");
      emp.className = "pq-inv-empty";
      emp.textContent = state.query.trim() ? "找不到符合搜尋條件的道具。" : "此分類目前沒有道具。";
      scroll.append(emp);
      return;
    }

    if (state.viewMode === "grid") {
      const grid = document.createElement("div");
      grid.className = "pq-inv-grid";
      const frag = document.createDocumentFragment();
      for (const e of entries) frag.append(renderGridTile(e, entries));
      grid.append(frag);
      scroll.append(grid);
      return;
    }

    const frag = document.createDocumentFragment();
    if (!state.groupByName) {
      for (const e of entries) frag.append(renderListRow(e, entries));
      scroll.append(frag);
      return;
    }

    const groups = groupInventoryEntries(entries);
    for (const g of groups) {
      if (g.entries.length === 1) {
        frag.append(renderListRow(g.entries[0], entries));
        continue;
      }
      const isOpen = state.expandedGroups.has(g.key);
      const wrap = document.createElement("div");
      wrap.className = `pq-inv-group${isOpen ? " is-open" : ""}`;
      const head = document.createElement("div");
      head.className = "pq-inv-group-head";
      head.dataset.pqItemId = String(g.itemId);
      head.dataset.pqItemName = g.name;

      if (state.batchMode) {
        const pickedInGrp = g.entries.filter((e) => state.batchPicked.has(Number(e.key))).length;
        const gCb = document.createElement("input");
        gCb.type = "checkbox";
        gCb.className = "pq-inv-cb";
        gCb.checked = pickedInGrp === g.entries.length;
        gCb.indeterminate = pickedInGrp > 0 && pickedInGrp < g.entries.length;
        gCb.addEventListener("click", (e) => {
          e.stopPropagation();
          const want = pickedInGrp < g.entries.length;
          for (const itemEntry of g.entries) {
            if (want) state.batchPicked.add(Number(itemEntry.key));
            else state.batchPicked.delete(Number(itemEntry.key));
          }
          renderMountedShell();
        });
        head.append(gCb);
      }

      const toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "pq-inv-group-toggle";
      toggleBtn.addEventListener("click", () => {
        if (state.expandedGroups.has(g.key)) state.expandedGroups.delete(g.key);
        else state.expandedGroups.add(g.key);
        renderMountedShell();
      });

      const chev = document.createElement("span");
      chev.className = "pq-inv-chev";
      chev.textContent = isOpen ? "▾" : "▸";
      const nm = document.createElement("span");
      nm.className = "pq-inv-group-name";
      nm.textContent = g.name;
      const cnt = document.createElement("span");
      cnt.className = "pq-inv-tag is-accent";
      cnt.textContent = `${g.entries.length} 件`;
      toggleBtn.append(
        chev,
        makeGuardSlots(g.anyFav, g.anyLocked, "", g.anyEquipped, "此群組含裝備中道具"),
        makeItemIconEl(g.itemId, g.name),
        nm,
        cnt
      );

      if (g.maxRefine > 0) {
        const b = document.createElement("span");
        b.className = "pq-inv-tag is-warn";
        b.textContent = `最高 +${g.maxRefine}`;
        toggleBtn.append(b);
      }
      if (g.anyCarded) {
        const b = document.createElement("span");
        b.className = "pq-inv-tag is-card";
        b.textContent = "含卡";
        toggleBtn.append(b);
      }
      head.append(toggleBtn);
      wrap.append(head);

      if (isOpen) {
        const body = document.createElement("div");
        body.className = "pq-inv-group-body";
        for (const e of g.entries) body.append(renderListRow(e, entries));
        wrap.append(body);
      }
      frag.append(wrap);
    }
    scroll.append(frag);
  }

  // ── Detail & Hangup Config Pane ──────────────────────────────────────────
  function makeBagCfgDraftFromState(key, st) {
    return {
      key,
      dirty: false,
      use: st.use,
      priorityRank: st.priorityRank || 1,
      listEnabled: st.listEnabled,
      belowPercent: st.belowPercent,
      useRestock: st.useRestock,
      useTownBuy: st.useTownBuy,
      below: st.below,
      qty: st.qty,
      packQuiver: st.packQuiver,
      packKeep: st.packKeep,
      autoOpenQuiver: st.autoOpenQuiver,
      quiverBelow: st.quiverBelow,
      autoBuyArrow: st.autoBuyArrow,
      autoBuyArrowQty: st.autoBuyArrowQty,
      instantPotion: st.instantPotion,
      instantGem: st.instantGem,
      gemBelow: st.gemBelow,
      gemUpTo: st.gemUpTo,
      instantWing: st.instantWing,
      instantGlass: st.instantGlass,
    };
  }

  function getBagCfgPreviewList(cfgState, draft, itemId) {
    if (!draft || draft.use === "none") return [];
    const cur = (cfgState?.listsByUse?.[draft.use]?.items || []).filter((id) => Number(id) !== Number(itemId));
    const idx = Math.max(0, Math.min(cur.length, (Number(draft.priorityRank) || 1) - 1));
    cur.splice(idx, 0, Number(itemId));
    return cur;
  }

  function renderIntegratedConfigSection(parent, entry) {
    const snap = state.snapshot;
    const M = root.QuickConfigModel;
    const BagCfg = root.PQBagItemConfigEnhancer;
    const itemId = Number(entry.item.itemId);
    const meta = entry.meta;
    if (!snap?.config) return;

    const sec = document.createElement("div");
    sec.className = "pq-inv-section";
    const hd = document.createElement("div");
    hd.className = "pq-inv-section-hd";
    hd.textContent = meta.category === "equipment" ? "掛機與回城設定" : "掛機・藥水・補給快速設定";
    sec.append(hd);

    const grid = document.createElement("div");
    grid.className = "pq-inv-cfg-grid";

    // 1. Town Handling (留著 / 回城賣 / 自動存倉) & Pickup (預設 / 必撿 / 不撿)
    const cfg = snap.config;
    const autoSellSet = getCachedNumericIdSet(cfg.autoSell);
    const autoStorageSet = getCachedNumericIdSet(cfg.autoStorage?.items);
    const rarePickupSet = getCachedNumericIdSet(cfg.rarePickup);
    const ignoreDropsSet = getCachedNumericIdSet(cfg.ignoreDrops);

    const townMode = autoSellSet.has(itemId) ? "sell" : autoStorageSet.has(itemId) ? "store" : "keep";
    const pickMode = rarePickupSet.has(itemId) ? "rare" : ignoreDropsSet.has(itemId) ? "ignore" : "normal";
    const inDiscardList = getCachedNumericIdSet(cfg.autoDiscard).has(itemId);
    const keepMap = cfg.autoStorage?.keep && typeof cfg.autoStorage.keep === "object" ? cfg.autoStorage.keep : {};
    const curKeep = Math.max(0, Math.floor(Number(keepMap[String(itemId)] || 0)));

    const updateSimpleRule = async (patchFn, okLabel) => {
      if (!M) return;
      const draft = M.ensureDraftShape(snap.config);
      patchFn(draft);
      await runAction(() => sendCommand({ type: "updateConfig", config: draft }), okLabel);
    };

    const townRow = document.createElement("div");
    townRow.className = "pq-inv-cfg-row";
    const townLbl = document.createElement("span");
    townLbl.className = "pq-inv-cfg-lbl";
    townLbl.textContent = "回城處置";
    townRow.append(townLbl);
    for (const [val, lbl] of [["keep", "留著"], ["sell", "回城賣"], ["store", "自動存倉"]]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `pq-inv-chip${townMode === val ? " is-active" : ""}`;
      b.textContent = lbl;
      b.disabled = state.busy || (val === "sell" && meta.noSell);
      b.addEventListener("click", () => {
        void updateSimpleRule((d) => {
          d.autoSell = (d.autoSell || []).filter((x) => Number(x) !== itemId);
          const stItems = (d.autoStorage?.items || []).filter((x) => Number(x) !== itemId);
          if (val === "sell") d.autoSell.push(itemId);
          else if (val === "store") stItems.push(itemId);
          d.autoStorage = {
            ...(d.autoStorage || { enabled: false, threshold: 50 }),
            items: stItems,
            enabled: val === "store" ? true : Boolean(d.autoStorage?.enabled && stItems.length > 0),
          };
        }, `已更新「${meta.name}」回城處置：${lbl}`);
      });
      townRow.append(b);
    }
    grid.append(townRow);

    // Auto-storage keep quantity & enable notice
    if (townMode === "store") {
      const keepRow = document.createElement("div");
      keepRow.className = "pq-inv-cfg-row";
      const kLbl = document.createElement("span");
      kLbl.className = "pq-inv-cfg-lbl";
      kLbl.textContent = "存倉保留";
      const kIn = document.createElement("input");
      kIn.type = "number"; kIn.min = "0"; kIn.max = "30000"; kIn.className = "pq-inv-num-in";
      kIn.value = String(curKeep);
      kIn.disabled = state.busy;
      const kSave = document.createElement("button");
      kSave.type = "button"; kSave.className = "pq-inv-mini-pill"; kSave.textContent = "套用保留數";
      kSave.disabled = state.busy;
      kSave.addEventListener("click", () => {
        const v = Math.max(0, Math.min(30000, Math.floor(Number(kIn.value) || 0)));
        void updateSimpleRule((d) => {
          const nextKeep = { ...(d.autoStorage?.keep || {}) };
          if (v > 0) nextKeep[String(itemId)] = v;
          else delete nextKeep[String(itemId)];
          d.autoStorage = { ...(d.autoStorage || { enabled: true, threshold: 50, items: [] }), keep: nextKeep };
        }, v > 0 ? `已設定「${meta.name}」存倉時身上保留 ${v} 個` : `已取消「${meta.name}」存倉保留數`);
      });
      keepRow.append(kLbl, document.createTextNode("身上留"), kIn, document.createTextNode("個"), kSave);
      if (!cfg.autoStorage?.enabled) {
        const enSt = document.createElement("button");
        enSt.type = "button"; enSt.className = "pq-inv-mini-pill is-active"; enSt.textContent = "立即開啟回城存倉";
        enSt.addEventListener("click", () => void updateSimpleRule((d) => {
          d.autoStorage = { ...(d.autoStorage || { threshold: 50, items: [itemId] }), enabled: true };
        }, "已開啟回城自動存倉"));
        keepRow.append(enSt);
      }
      grid.append(keepRow);
    }

    // Equipment allowAutoSell / autoSellHeld controls
    if (entry.item.sellOk && meta.category === "equipment") {
      const aRow = document.createElement("div");
      aRow.className = "pq-inv-cfg-row";
      const sp = document.createElement("span");
      sp.className = "pq-inv-inline-note is-danger";
      sp.textContent = "此件裝備已允許回城賣（回城賣清單有它時會直接賣掉）";
      const cancelAllow = document.createElement("button");
      cancelAllow.type = "button"; cancelAllow.className = "pq-inv-mini-pill"; cancelAllow.textContent = "取消允許";
      cancelAllow.disabled = state.busy;
      cancelAllow.addEventListener("click", () => void runAction(
        () => sendCommand({ type: "allowAutoSell", uid: entry.item.uid, allowed: false }, { maxAttempts: 1 }),
        "已取消此裝備的允許回城賣"
      ));
      aRow.append(sp, cancelAllow);
      grid.append(aRow);
    } else if (entry.heldInfo) {
      const aRow = document.createElement("div");
      aRow.className = "pq-inv-cfg-row";
      const sp = document.createElement("span");
      sp.className = "pq-inv-inline-note";
      sp.textContent = `回城賣不賣此件：${entry.heldInfo.reason}`;
      aRow.append(sp);
      if (entry.heldInfo.unlockable) {
        const allowB = document.createElement("button");
        allowB.type = "button"; allowB.className = "pq-inv-mini-pill is-danger"; allowB.textContent = "允許回城賣";
        allowB.disabled = state.busy;
        allowB.addEventListener("click", () => {
          state.confirmModal = {
            title: "允許這件裝備回城賣？",
            lines: [{ name: entry.label, right: entry.heldInfo.reason }],
            note: "允許後下次回城將把這件裝備直接賣給商店且無法復原（穿著、上鎖、精煉、插卡的仍不會賣）。",
            confirmLabel: "確認允許回城賣",
            danger: true,
            onConfirm: () => void runAction(
              () => sendCommand({ type: "allowAutoSell", uid: entry.item.uid, allowed: true }, { maxAttempts: 1 }),
              "已允許這件裝備回城賣"
            ),
          };
          renderMountedShell();
        });
        aRow.append(allowB);
      }
      grid.append(aRow);
    }

    const pickRow = document.createElement("div");
    pickRow.className = "pq-inv-cfg-row";
    const pickLbl = document.createElement("span");
    pickLbl.className = "pq-inv-cfg-lbl";
    pickLbl.textContent = "掉落拾取";
    pickRow.append(pickLbl);
    for (const [val, lbl] of [["normal", "預設"], ["rare", "必撿"], ["ignore", "不撿"]]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `pq-inv-chip${pickMode === val ? " is-active" : ""}`;
      b.textContent = lbl;
      b.disabled = state.busy;
      b.addEventListener("click", () => {
        void updateSimpleRule((d) => {
          d.rarePickup = (d.rarePickup || []).filter((x) => Number(x) !== itemId);
          d.ignoreDrops = (d.ignoreDrops || []).filter((x) => Number(x) !== itemId);
          if (val === "rare") d.rarePickup.push(itemId);
          else if (val === "ignore") d.ignoreDrops.push(itemId);
        }, `已更新「${meta.name}」拾取規則：${lbl}`);
      });
      pickRow.append(b);
    }
    const discListBtn = document.createElement("button");
    discListBtn.type = "button";
    discListBtn.className = `pq-inv-chip${inDiscardList ? " is-danger-on" : ""}`;
    discListBtn.textContent = inDiscardList ? "移出丟棄清單" : "加入丟棄清單";
    discListBtn.title = inDiscardList
      ? "目前在丟棄清單中：掛機中偷到、撿到會直接丟掉（點擊移出）"
      : "掛機中偷到、撿到這個道具時直接丟掉，不進背包";
    discListBtn.disabled = state.busy;
    discListBtn.addEventListener("click", () => {
      if (inDiscardList) {
        void updateSimpleRule((d) => {
          d.autoDiscard = (d.autoDiscard || []).filter((x) => Number(x) !== itemId);
        }, `已將「${meta.name}」移出丟棄清單`);
      } else {
        const risky = meta.category === "card" || (meta.category === "equipment" && meta.cardSlots > 0);
        if (risky && !window.confirm(`「${meta.name}」是卡片或有洞裝備，加入後掛機撿到會直接丟掉且無法找回，確定加入丟棄清單？`)) return;
        void updateSimpleRule((d) => {
          const cur = (d.autoDiscard || []).map(Number);
          if (!cur.includes(itemId)) cur.push(itemId);
          d.autoDiscard = cur;
        }, `已將「${meta.name}」加入丟棄清單`);
      }
    });
    pickRow.append(discListBtn);
    grid.append(pickRow);

    // 2. Full Potion Role, Priority Queue & Supply Quick-Config (powered by PQBagItemConfigEnhancer)
    if (BagCfg && M && meta.category !== "equipment") {
      const supplyMeta = state.catalogs?.itemSupplyMeta?.[String(itemId)] || {
        n: meta.name,
        c: meta.category,
        u: [],
        s: 0,
      };
      const cfgState = BagCfg.readItemBagConfigState(snap, itemId, supplyMeta);
      const draftKey = `${state.charId}:${itemId}`;
      if (!state.cfgDraft || state.cfgDraft.key !== draftKey) {
        state.cfgDraft = makeBagCfgDraftFromState(draftKey, cfgState);
      }
      const d = state.cfgDraft;
      const USE_SHORT = { none: "不用", hp: "HP藥水", sp: "SP藥水", buff: "增益藥水" };

      const mkCfgCheck = (checked, disabled, text, onChange) => {
        const lbl = document.createElement("label");
        lbl.className = "pq-inv-check-inline";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = Boolean(checked);
        cb.disabled = Boolean(disabled || state.busy);
        cb.addEventListener("change", () => onChange(cb.checked));
        lbl.append(cb, document.createTextNode(text));
        return lbl;
      };

      // 2a. Potion Role & Priority
      if (Array.isArray(cfgState.allowedUses) && cfgState.allowedUses.length > 0) {
        const roleRow = document.createElement("div");
        roleRow.className = "pq-inv-cfg-row";
        const rLbl = document.createElement("span");
        rLbl.className = "pq-inv-cfg-lbl";
        rLbl.textContent = "藥水用途";
        roleRow.append(rLbl);
        for (const u of ["none", ...cfgState.allowedUses]) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = `pq-inv-chip${d.use === u ? " is-active" : ""}`;
          b.textContent = USE_SHORT[u] || u;
          b.disabled = state.busy;
          b.addEventListener("click", () => {
            if (d.use === u) return;
            const nextList = u !== "none" ? cfgState.listsByUse?.[u] : null;
            const existingIdx = nextList ? nextList.items.indexOf(itemId) : -1;
            const nextRank = existingIdx >= 0 ? existingIdx + 1 : ((nextList?.items.length || 0) + 1);
            d.use = u;
            d.priorityRank = nextRank;
            if (nextList) d.listEnabled = true;
            if (nextList && (u === "hp" || u === "sp")) d.belowPercent = nextList.belowPercent;
            if (u !== "hp" && u !== "sp") d.instantPotion = false;
            d.dirty = true;
            renderMountedShell();
          });
          roleRow.append(b);
        }
        grid.append(roleRow);

        if (d.use !== "none") {
          const previewList = getBagCfgPreviewList(cfgState, d, itemId);
          const total = previewList.length;
          const curRank = Math.max(1, Math.min(total, previewList.indexOf(itemId) + 1));

          const prioRow = document.createElement("div");
          prioRow.className = "pq-inv-cfg-row";
          const pLbl = document.createElement("span");
          pLbl.className = "pq-inv-cfg-lbl";
          pLbl.textContent = "使用順位";
          const rankSel = document.createElement("select");
          rankSel.className = "pq-inv-in pq-inv-sel";
          rankSel.disabled = state.busy || total <= 1;
          for (let r = 1; r <= total; r += 1) {
            const o = document.createElement("option");
            o.value = String(r);
            o.textContent = `第 ${r} / ${total} 位`;
            if (r === curRank) o.selected = true;
            rankSel.append(o);
          }
          rankSel.addEventListener("change", () => {
            d.priorityRank = Number(rankSel.value) || 1;
            d.dirty = true;
            renderMountedShell();
          });
          const setRank = (nr) => {
            const cl = Math.max(1, Math.min(total, nr));
            if (cl === curRank) return;
            d.priorityRank = cl;
            d.dirty = true;
            renderMountedShell();
          };
          const topB = document.createElement("button");
          topB.type = "button"; topB.className = "pq-inv-mini-pill"; topB.textContent = "置頂";
          topB.disabled = state.busy || curRank <= 1;
          topB.addEventListener("click", () => setRank(1));
          const upB = document.createElement("button");
          upB.type = "button"; upB.className = "pq-inv-mini-pill"; upB.textContent = "▲";
          upB.disabled = state.busy || curRank <= 1;
          upB.addEventListener("click", () => setRank(curRank - 1));
          const dnB = document.createElement("button");
          dnB.type = "button"; dnB.className = "pq-inv-mini-pill"; dnB.textContent = "▼";
          dnB.disabled = state.busy || curRank >= total;
          dnB.addEventListener("click", () => setRank(curRank + 1));
          prioRow.append(pLbl, rankSel, topB, upB, dnB);
          grid.append(prioRow);

          const queueEl = document.createElement("div");
          queueEl.className = "pq-inv-cfg-queue";
          previewList.forEach((pid, idx) => {
            if (idx > 0) queueEl.append(document.createTextNode(" → "));
            const sp = document.createElement("span");
            sp.className = `pq-inv-q-item${pid === itemId ? " is-self" : ""}`;
            sp.textContent = `${idx + 1}.${getItemMetaFromCatalog(pid, state.catalogs).name}`;
            queueEl.append(sp);
          });
          grid.append(queueEl);

          const optRow = document.createElement("div");
          optRow.className = "pq-inv-cfg-row";
          optRow.append(mkCfgCheck(d.listEnabled, false, `啟用自動喝${USE_SHORT[d.use] || ""}`, (v) => {
            d.listEnabled = v; d.dirty = true; renderMountedShell();
          }));
          if (d.use === "hp" || d.use === "sp") {
            const pctIn = document.createElement("input");
            pctIn.type = "number"; pctIn.min = "1"; pctIn.max = "99";
            pctIn.className = "pq-inv-num-in";
            pctIn.value = String(d.belowPercent);
            pctIn.disabled = state.busy;
            pctIn.addEventListener("input", () => { d.belowPercent = Number(pctIn.value) || 0; d.dirty = true; });
            optRow.append(document.createTextNode("低於"), pctIn, document.createTextNode("%"));
          }
          grid.append(optRow);
        }
      }

      // 2b. Supply Presets + Restock / TownBuy
      const supHead = document.createElement("div");
      supHead.className = "pq-inv-cfg-row";
      const sLbl = document.createElement("span");
      sLbl.className = "pq-inv-cfg-lbl";
      sLbl.textContent = cfgState.isAmmo ? "箭矢補給" : (cfgState.allowedUses?.length ? "藥水補給" : "道具補給");
      supHead.append(sLbl);

      const presets = BagCfg.getSupplyPresets(supplyMeta);
      for (const p of presets) {
        const pb = document.createElement("button");
        pb.type = "button";
        pb.className = `pq-inv-chip${(d.useRestock || d.useTownBuy) && d.below === p.below && d.qty === p.qty ? " is-active" : ""}`;
        pb.textContent = p.label;
        pb.disabled = state.busy;
        pb.addEventListener("click", () => {
          const autoSrc = !d.useRestock && !d.useTownBuy;
          if (autoSrc) {
            d.useRestock = !cfgState.shopBuyable;
            d.useTownBuy = Boolean(cfgState.shopBuyable);
          }
          d.below = p.below;
          d.qty = p.qty;
          d.dirty = true;
          renderMountedShell();
        });
        supHead.append(pb);
      }
      grid.append(supHead);

      const srcRow = document.createElement("div");
      srcRow.className = "pq-inv-cfg-row";
      srcRow.append(
        mkCfgCheck(d.useRestock, false, "倉庫補給", (v) => { d.useRestock = v; d.dirty = true; renderMountedShell(); }),
        mkCfgCheck(
          cfgState.shopBuyable ? d.useTownBuy : false,
          !cfgState.shopBuyable,
          cfgState.shopBuyable
            ? `回城購買${cfgState.shopPrice != null ? `（${cfgState.shopPrice.toLocaleString()} z）` : ""}`
            : "回城購買（商店無售）",
          (v) => { d.useTownBuy = v; d.dirty = true; renderMountedShell(); }
        )
      );
      grid.append(srcRow);

      if (d.useRestock || d.useTownBuy) {
        const qtyRow = document.createElement("div");
        qtyRow.className = "pq-inv-cfg-row";
        const bIn = document.createElement("input");
        bIn.type = "number"; bIn.min = "1"; bIn.max = "30000"; bIn.className = "pq-inv-num-in";
        bIn.value = String(d.below);
        bIn.disabled = state.busy;
        bIn.addEventListener("input", () => { d.below = Number(bIn.value) || 0; d.dirty = true; });
        const qIn = document.createElement("input");
        qIn.type = "number"; qIn.min = "1"; qIn.max = "30000"; qIn.className = "pq-inv-num-in";
        qIn.value = String(d.qty);
        qIn.disabled = state.busy;
        qIn.addEventListener("input", () => { d.qty = Number(qIn.value) || 0; d.dirty = true; });
        qtyRow.append(
          document.createTextNode("少於"), bIn,
          document.createTextNode("補到"), qIn,
          document.createTextNode(cfgState.isAmmo ? "支" : "個")
        );
        grid.append(qtyRow);
      }

      // 2c. Arrow Quiver & Instant Buy Extras
      if (cfgState.isAmmo) {
        if (cfgState.hasQuiver && d.useTownBuy) {
          const packRow = document.createElement("div");
          packRow.className = "pq-inv-cfg-row";
          packRow.append(mkCfgCheck(d.packQuiver, false, "買完打包箭筒", (v) => {
            d.packQuiver = v; if (v) d.autoOpenQuiver = true; d.dirty = true; renderMountedShell();
          }));
          if (d.packQuiver) {
            const kIn = document.createElement("input");
            kIn.type = "number"; kIn.min = "0"; kIn.max = "30000"; kIn.className = "pq-inv-num-in";
            kIn.value = String(d.packKeep);
            kIn.addEventListener("input", () => { d.packKeep = Number(kIn.value) || 0; d.dirty = true; });
            packRow.append(document.createTextNode("散裝留"), kIn);
          }
          grid.append(packRow);
        }
        if (cfgState.hasQuiver) {
          const openRow = document.createElement("div");
          openRow.className = "pq-inv-cfg-row";
          openRow.append(mkCfgCheck(d.autoOpenQuiver, false, "用完自動開箭筒", (v) => {
            d.autoOpenQuiver = v; d.dirty = true; renderMountedShell();
          }));
          if (d.autoOpenQuiver) {
            const qbIn = document.createElement("input");
            qbIn.type = "number"; qbIn.min = "0"; qbIn.max = "30000"; qbIn.className = "pq-inv-num-in";
            qbIn.value = String(d.quiverBelow);
            qbIn.addEventListener("input", () => { d.quiverBelow = Number(qbIn.value) || 0; d.dirty = true; });
            openRow.append(document.createTextNode("<"), qbIn, document.createTextNode("開"));
          }
          grid.append(openRow);
        }
        if (cfgState.shopBuyable) {
          const abRow = document.createElement("div");
          abRow.className = "pq-inv-cfg-row";
          abRow.append(mkCfgCheck(d.autoBuyArrow, false, "原地自動買箭", (v) => {
            d.autoBuyArrow = v; d.dirty = true; renderMountedShell();
          }));
          if (d.autoBuyArrow) {
            const aqIn = document.createElement("input");
            aqIn.type = "number"; aqIn.min = "1"; aqIn.max = "30000"; aqIn.className = "pq-inv-num-in";
            aqIn.value = String(d.autoBuyArrowQty);
            aqIn.addEventListener("input", () => { d.autoBuyArrowQty = Number(aqIn.value) || 500; d.dirty = true; });
            abRow.append(document.createTextNode("每次"), aqIn, document.createTextNode("支"));
          }
          grid.append(abRow);
        }
      }

      // 2d. Special Instant-Buy Toggles (Potions / Gems / Wings / Magnifier)
      if (cfgState.canInstantPotion && (d.use === "hp" || d.use === "sp")) {
        const pRow = document.createElement("div");
        pRow.className = "pq-inv-cfg-row";
        pRow.append(mkCfgCheck(d.instantPotion, false, "原地不夠即買即喝", (v) => {
          d.instantPotion = v; d.dirty = true; renderMountedShell();
        }));
        grid.append(pRow);
      }
      if (cfgState.isGem) {
        const gRow = document.createElement("div");
        gRow.className = "pq-inv-cfg-row";
        gRow.append(mkCfgCheck(d.instantGem, false, "原地自動買礦石", (v) => {
          d.instantGem = v; d.dirty = true; renderMountedShell();
        }));
        if (d.instantGem) {
          const gbIn = document.createElement("input");
          gbIn.type = "number"; gbIn.min = "1"; gbIn.max = "30000"; gbIn.className = "pq-inv-num-in";
          gbIn.value = String(d.gemBelow);
          gbIn.addEventListener("input", () => { d.gemBelow = Number(gbIn.value) || 0; d.dirty = true; });
          const guIn = document.createElement("input");
          guIn.type = "number"; guIn.min = "1"; guIn.max = "30000"; guIn.className = "pq-inv-num-in";
          guIn.value = String(d.gemUpTo);
          guIn.addEventListener("input", () => { d.gemUpTo = Number(guIn.value) || 0; d.dirty = true; });
          gRow.append(document.createTextNode("<"), gbIn, document.createTextNode("→"), guIn);
        }
        grid.append(gRow);
      }
      if (cfgState.isWing) {
        const wRow = document.createElement("div");
        wRow.className = "pq-inv-cfg-row";
        wRow.append(mkCfgCheck(d.instantWing, false, "原地自動買翅膀（蒼蠅／蝴蝶）", (v) => {
          d.instantWing = v; d.dirty = true; renderMountedShell();
        }));
        grid.append(wRow);
      }
      if (cfgState.isGlass) {
        const glRow = document.createElement("div");
        glRow.className = "pq-inv-cfg-row";
        glRow.append(mkCfgCheck(d.instantGlass, false, "原地自動買放大鏡", (v) => {
          d.instantGlass = v; d.dirty = true; renderMountedShell();
        }));
        grid.append(glRow);
      }

      // Conflict warning
      const willActivate = d.use !== "none" || d.useRestock || d.useTownBuy;
      const relConflicts = (cfgState.conflicts || []).filter((c) => c !== "自動存倉" || d.useRestock);
      if (willActivate && relConflicts.length > 0) {
        const warn = document.createElement("div");
        warn.className = "pq-inv-cfg-warn";
        warn.textContent = `目前在「${relConflicts.join("、")}」清單，儲存時將自動移出以免衝突。`;
        grid.append(warn);
      }

      // Save & Clear buttons
      const saveSupplyCfg = async (override = null) => {
        const payload = override || {
          use: d.use,
          priorityRank: d.priorityRank,
          listEnabled: d.listEnabled,
          belowPercent: d.belowPercent,
          useRestock: d.useRestock,
          useTownBuy: d.useTownBuy,
          below: d.below,
          qty: d.qty,
          packQuiver: d.packQuiver,
          packKeep: d.packKeep,
          autoOpenQuiver: d.autoOpenQuiver,
          quiverBelow: d.quiverBelow,
          autoBuyArrow: d.autoBuyArrow,
          autoBuyArrowQty: d.autoBuyArrowQty,
          instantPotion: d.instantPotion,
          instantGem: d.instantGem,
          gemBelow: d.gemBelow,
          gemUpTo: d.gemUpTo,
          instantWing: d.instantWing,
          instantGlass: d.instantGlass,
        };
        const plan = BagCfg.buildBagItemConfigPlan(M, snap, itemId, supplyMeta, payload);
        if (!plan.ok) { setStatus(plan.note || "設定無效", "error"); renderMountedShell(); return; }
        if (!plan.changed) { d.dirty = false; setStatus("設定未變更（已是最新狀態）", "ok", 2200); renderMountedShell(); return; }
        await runAction(async () => {
          for (let i = 0; i < plan.commands.length; i += 1) {
            await sendCommand(plan.commands[i]);
            if (i < plan.commands.length - 1) await new Promise((r) => setTimeout(r, 70));
          }
          state.cfgDraft = null;
        }, () => {
          const syncNote = plan.syncedProfiles.length ? `（已同步 ${plan.syncedProfiles.join("、")}）` : "";
          const cleanNote = plan.cleanedConflicts.length ? `；已移出「${plan.cleanedConflicts.join("、")}」` : "";
          return override
            ? `已清除「${meta.name}」用途與補給${syncNote}`
            : `已儲存「${meta.name}」用途與補給設定${syncNote}${cleanNote}`;
        });
      };

      const actRow = document.createElement("div");
      actRow.className = "pq-inv-act-row";
      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.className = `pq-inv-btn${d.dirty ? " is-primary" : ""}`;
      saveBtn.textContent = d.dirty ? "儲存藥水／補給設定 *" : "儲存藥水／補給設定";
      saveBtn.disabled = state.busy;
      saveBtn.addEventListener("click", () => void saveSupplyCfg());
      actRow.append(saveBtn);

      const hasAnyCfg = cfgState.use !== "none" || cfgState.useRestock || cfgState.useTownBuy
        || cfgState.autoOpenQuiver || cfgState.autoBuyArrow || cfgState.instantPotion
        || cfgState.instantGem || cfgState.instantWing || cfgState.instantGlass;
      if (hasAnyCfg) {
        const clrBtn = document.createElement("button");
        clrBtn.type = "button";
        clrBtn.className = "pq-inv-btn";
        clrBtn.textContent = "清除用途與補給";
        clrBtn.disabled = state.busy;
        clrBtn.addEventListener("click", () => void saveSupplyCfg({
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
        }));
        actRow.append(clrBtn);
      }
      grid.append(actRow);
    }

    sec.append(grid);
    parent.append(sec);
  }

  function renderDetailPane(scroll, entry) {
    scroll.replaceChildren();
    if (!entry) {
      const emp = document.createElement("div");
      emp.className = "pq-inv-detail-empty";
      emp.textContent = "點選左側道具查看詳情、穿脫裝備、開箱、插卡、販售與設定掛機補給規則。";
      scroll.append(emp);
      return;
    }

    const snap = state.snapshot;
    const item = entry.item;
    const meta = entry.meta;
    const dead = snap?.activity === "dead";
    const equippedMap = buildEquippedSlotMap(snap);
    const sellCheck = evaluateInventorySellable(snap?.character, state.guard, item, item.qty, meta, equippedMap);
    const discardCheck = evaluateInventoryDiscardable(state.guard, item, meta, equippedMap);
    const indivLockable = isIndividuallyLockable(meta);
    const isLocked = indivLockable
      ? Boolean(item.locked)
      : Boolean(Array.isArray(state.guard?.lock) && state.guard.lock.includes(Number(item.itemId)));

    // 1. Hero Card
    const hero = document.createElement("div");
    hero.className = "pq-inv-detail-hero";
    hero.append(makeDetailArtEl(item.itemId, meta.category === "card", Boolean(item.unidentified)));

    const hInfo = document.createElement("div");
    hInfo.className = "pq-inv-hero-info";
    const hTitle = document.createElement("div");
    hTitle.className = "pq-inv-hero-title";
    hTitle.textContent = `${entry.label}${item.qty > 1 ? ` ×${item.qty.toLocaleString()}` : ""}`;
    hInfo.append(hTitle);

    const hTags = document.createElement("div");
    hTags.className = "pq-inv-hero-tags";
    if (entry.isEquipped) {
      const t = document.createElement("span");
      t.className = "pq-inv-tag is-ok";
      t.textContent = `裝備中（${SLOT_LABELS[entry.equippedSlot] || entry.equippedSlot}）`;
      hTags.append(t);
    }
    if (entry.isStrongLocked) {
      const t = document.createElement("span");
      t.className = "pq-inv-tag is-danger";
      t.textContent = "已上鎖";
      hTags.append(t);
    }
    if (entry.isFav) {
      const t = document.createElement("span");
      t.className = "pq-inv-tag is-warn";
      t.textContent = "★ 收藏";
      hTags.append(t);
    }
    if (entry.guardHit && !entry.isStrongLocked && !entry.isFav) {
      const t = document.createElement("span");
      t.className = "pq-inv-tag";
      t.textContent = entry.guardHit.label;
      hTags.append(t);
    }
    if (item.bound) {
      const t = document.createElement("span");
      t.className = "pq-inv-tag";
      t.textContent = "帳號綁定";
      hTags.append(t);
    }
    if (item.broken) {
      const t = document.createElement("span");
      t.className = "pq-inv-tag is-danger";
      t.textContent = "裝備損壞";
      hTags.append(t);
    }
    if (hTags.childElementCount) hInfo.append(hTags);

    const hBtns = document.createElement("div");
    hBtns.className = "pq-inv-act-row";
    const favBtn = document.createElement("button");
    favBtn.type = "button";
    favBtn.className = `pq-inv-mini-pill${entry.isFav ? " is-active" : ""}`;
    favBtn.textContent = entry.isFav ? "★ 取消收藏" : "☆ 加入收藏";
    favBtn.disabled = state.busy;
    favBtn.addEventListener("click", () => void runAction(
      () => postGuardUpdate({ op: "fav", ids: [Number(item.itemId)], on: !entry.isFav }),
      entry.isFav ? "已取消收藏" : "★ 已加入收藏"
    ));

    const lockBtn = document.createElement("button");
    lockBtn.type = "button";
    lockBtn.className = `pq-inv-mini-pill${isLocked ? " is-danger-on" : ""}`;
    lockBtn.textContent = indivLockable ? (isLocked ? "解鎖這件" : "鎖住這件") : (isLocked ? "解除上鎖" : "上鎖此類");
    lockBtn.disabled = state.busy;
    lockBtn.addEventListener("click", () => void runAction(async () => {
      if (indivLockable) {
        await sendCommand({ type: "lockItem", uid: item.uid, locked: !isLocked }, { maxAttempts: 1 });
      } else {
        await postGuardUpdate({ op: "lock", ids: [Number(item.itemId)], on: !isLocked });
      }
    }, isLocked ? "已解鎖" : "已上鎖"));

    hBtns.append(favBtn, lockBtn);
    hInfo.append(hBtns);
    hero.append(hInfo);
    scroll.append(hero);

    // 2. Specs Grid
    const specs = document.createElement("div");
    specs.className = "pq-inv-spec-grid";
    const addSpec = (k, v, opts = null) => {
      const c = document.createElement("div");
      c.className = `pq-inv-spec-cell${opts?.full ? " is-full" : ""}`;
      const sk = document.createElement("span"); sk.textContent = k;
      const sv = document.createElement("b"); sv.textContent = v;
      c.append(sk, sv);
      specs.append(c);
    };
    const ocUnit = computeOverchargeSellPrice(snap?.character, meta.sell);
    addSpec("持有", `${item.qty.toLocaleString()} 個`);
    addSpec("重量", `${formatWeight(toWeight10(meta.weight))} / 總 ${formatWeight(entry.totalWeight10)}`);
    addSpec("賣店單價", meta.noSell ? "不可販售" : `${ocUnit.toLocaleString()} z`);
    if (!item.unidentified) {
      if (meta.atk) addSpec("ATK", String(meta.atk));
      if (meta.def != null && meta.category === "equipment") addSpec("DEF", String(meta.def));
      if (meta.wType && WEAPON_TYPE_LABELS[meta.wType]) addSpec("武器類型", WEAPON_TYPE_LABELS[meta.wType]);
      if (meta.wLv > 0) addSpec("武器等級", `Lv.${meta.wLv}`);
      if (meta.cardSlots > 0) addSpec("插槽", `${meta.cardSlots} 洞`);
      if (meta.category === "equipment") {
        if (meta.equipLv > 0) addSpec("裝備等級", `Lv.${meta.equipLv} 以上`);
        else if (meta.hasEquipReq) addSpec("裝備等級", "無限制");
      } else if (meta.useLv > 0) {
        addSpec("需求等級", `Lv.${meta.useLv}`);
      }
      if (meta.slots.length) addSpec("部位", meta.slots.map((s) => SLOT_LABELS[s] || s).join("／"));
      if (meta.category === "equipment" && meta.jobsLabel) {
        addSpec("可裝備職業", meta.jobsLabel, { full: true });
      }
    }
    scroll.append(specs);

    if (entry.hasCards) {
      const cardIds = getSocketedCardIds(item);
      const cardDetails = resolveSocketedCardDetails(item, state.catalogs);
      const cBox = document.createElement("div");
      cBox.className = "pq-inv-desc-box pq-inv-cards-box";
      const cHead = document.createElement("div");
      cHead.className = "pq-inv-cards-head";
      cHead.textContent = `已鑲嵌卡片（${cardIds.length}${meta.cardSlots > 0 ? `/${meta.cardSlots}` : ""}）`;
      cBox.append(cHead);
      for (const cd of cardDetails) {
        const row = document.createElement("div");
        row.className = "pq-inv-card-row";
        const nm = document.createElement("div");
        nm.className = "pq-inv-card-name";
        nm.textContent = cd.label;
        row.append(nm);
        if (cd.desc) {
          const ds = document.createElement("div");
          ds.className = "pq-inv-card-desc";
          ds.textContent = cd.desc;
          row.append(ds);
        }
        cBox.append(row);
      }
      scroll.append(cBox);
    }
    if (!item.unidentified && meta.desc) {
      const dBox = document.createElement("div");
      dBox.className = "pq-inv-desc-box";
      dBox.textContent = meta.desc;
      scroll.append(dBox);
    }

    // 3. Direct Item Actions Section
    const actSec = document.createElement("div");
    actSec.className = "pq-inv-section";
    const actHd = document.createElement("div");
    actHd.className = "pq-inv-section-hd";
    actHd.textContent = "道具操作";
    actSec.append(actHd);

    const primaryRow = document.createElement("div");
    primaryRow.className = "pq-inv-act-row";

    if (item.unidentified) {
      const hasSkill = Number(snap?.character?.skills?.MC_IDENTIFY || 0) > 0;
      const hasGlass = (snap?.inventory || []).some((i) => Number(i.itemId) === MAGNIFIER_ID && Number(i.qty) > 0);
      if (hasSkill) {
        const b = document.createElement("button");
        b.type = "button"; b.className = "pq-inv-btn is-primary"; b.textContent = "技能鑑定";
        b.disabled = state.busy || dead;
        b.addEventListener("click", () => void runAction(() => sendCommand({ type: "identify", uid: item.uid, method: "skill" }), "已完成鑑定"));
        primaryRow.append(b);
      }
      const gBtn = document.createElement("button");
      gBtn.type = "button"; gBtn.className = "pq-inv-btn is-primary"; gBtn.textContent = "放大鏡鑑定";
      gBtn.disabled = state.busy || dead || !hasGlass;
      gBtn.title = hasGlass ? "消耗放大鏡 ×1" : "背包沒有放大鏡";
      gBtn.addEventListener("click", () => void runAction(() => sendCommand({ type: "identify", uid: item.uid, method: "item" }), "已完成鑑定"));
      primaryRow.append(gBtn);
    } else if (meta.category === "equipment" || meta.category === "ammo") {
      if (entry.isEquipped) {
        const uBtn = document.createElement("button");
        uBtn.type = "button"; uBtn.className = "pq-inv-btn is-primary";
        uBtn.textContent = meta.category === "ammo" ? "卸下箭矢" : "卸下裝備";
        uBtn.disabled = state.busy || dead;
        uBtn.addEventListener("click", () => void runAction(() => sendCommand({ type: "unequip", slot: entry.equippedSlot }), `已卸下「${meta.name}」`));
        primaryRow.append(uBtn);
      } else {
        const eBtn = document.createElement("button");
        eBtn.type = "button"; eBtn.className = "pq-inv-btn is-primary";
        eBtn.textContent = meta.category === "ammo" ? "裝進箭矢欄" : "裝備";
        eBtn.disabled = state.busy || dead || Boolean(item.broken);
        eBtn.addEventListener("click", () => void runAction(() => sendCommand({ type: "equip", uid: item.uid }), `已裝備「${meta.name}」`));
        primaryRow.append(eBtn);

        // Dual-wield left-hand equip for Assassin / Assassin Cross 1H weapons
        const job = String(snap?.character?.job || "");
        const canDual = (job === "assassin" || job === "assassin_cross")
          && meta.slots.includes("weapon")
          && !meta.twoHanded
          && !item.broken;
        if (canDual) {
          const lhBtn = document.createElement("button");
          lhBtn.type = "button"; lhBtn.className = "pq-inv-btn";
          lhBtn.textContent = "裝備到左手";
          lhBtn.disabled = state.busy || dead;
          lhBtn.addEventListener("click", () => void runAction(() => sendCommand({ type: "equip", uid: item.uid, hand: "left" }), `已裝備「${meta.name}」到左手`));
          primaryRow.append(lhBtn);
        }
      }

      if (item.broken) {
        const inRepairTown = REPAIR_TOWNS.has(String(snap?.mapId || ""));
        const rNpc = document.createElement("button");
        rNpc.type = "button"; rNpc.className = "pq-inv-btn";
        rNpc.textContent = `NPC 修理（${REPAIR_PRICE.toLocaleString()} z）`;
        rNpc.disabled = state.busy || dead || !inRepairTown || Number(snap?.character?.zeny || 0) < REPAIR_PRICE;
        rNpc.addEventListener("click", () => void runAction(() => sendCommand({ type: "repair", uid: item.uid, method: "npc" }), `已修理「${meta.name}」`));
        primaryRow.append(rNpc);

        if (Number(snap?.character?.skills?.BS_REPAIRWEAPON || 0) > 0) {
          const rSk = document.createElement("button");
          rSk.type = "button"; rSk.className = "pq-inv-btn";
          rSk.textContent = `技能修理（SP ${REPAIR_SP}）`;
          rSk.disabled = state.busy || dead;
          rSk.addEventListener("click", () => void runAction(() => sendCommand({ type: "repair", uid: item.uid, method: "skill" }), `已使用技能修理「${meta.name}」`));
          primaryRow.append(rSk);
        }
      }
    } else if (meta.usable) {
      if (meta.isBroadcast) {
        const note = document.createElement("span");
        note.className = "pq-inv-inline-note";
        note.textContent = "廣播道具請點擊上方「原版介面」輸入廣播內容使用。";
        primaryRow.append(note);
      } else {
        const useBtn = document.createElement("button");
        useBtn.type = "button"; useBtn.className = "pq-inv-btn is-primary";
        useBtn.textContent = meta.isBox ? "開啟 1 個" : "使用 1 個";
        useBtn.disabled = state.busy || dead;
        useBtn.addEventListener("click", () => {
          if (FATAL_USE_ITEM_IDS.has(Number(item.itemId)) && snap?.character?.job !== "assassin_cross") {
            if (!window.confirm(`非十字刺客服用「${meta.name}」會立即死亡，確定要使用嗎？`)) return;
          }
          void runAction(() => sendCommand({ type: "useItem", uid: item.uid }), `已使用「${meta.name}」`);
        });
        primaryRow.append(useBtn);
      }
    }

    // Arrow -> Make Quiver (every 500 arrows = 1 quiver)
    if (meta.category === "ammo" && meta.quiverId > 0) {
      const haveArrows = (snap?.inventory || []).filter((i) => Number(i.itemId) === Number(item.itemId)).reduce((s, i) => s + (Number(i.qty) || 0), 0);
      const maxQuivers = Math.min(100, Math.floor(haveArrows / 500));
      const qName = getItemMetaFromCatalog(meta.quiverId, state.catalogs).name;
      if (maxQuivers >= 1) {
        const qIn = document.createElement("input");
        qIn.type = "number"; qIn.className = "pq-inv-num-in"; qIn.min = "1"; qIn.max = String(maxQuivers);
        qIn.value = String(maxQuivers);
        qIn.disabled = state.busy || dead;
        const qBtn = document.createElement("button");
        qBtn.type = "button"; qBtn.className = "pq-inv-btn";
        qBtn.textContent = `做成${qName}`;
        qBtn.disabled = state.busy || dead;
        qBtn.addEventListener("click", () => {
          const n = Math.max(1, Math.min(maxQuivers, Math.floor(Number(qIn.value) || 1)));
          void runAction(() => sendCommand({ type: "makeQuiver", itemId: item.itemId, qty: n }, { maxAttempts: 1 }), `已做成 ${qName} ×${n}`);
        });
        primaryRow.append(qIn, qBtn);
      }
    }

    // Rough Ore Purify (756 -> 984, 757 -> 985)
    const oreRec = ORE_RECIPES.find((r) => r.oreId === Number(item.itemId));
    if (oreRec && !item.locked && item.qty >= 5) {
      const maxMake = Math.floor(item.qty / 5);
      const mkOne = document.createElement("button");
      mkOne.type = "button"; mkOne.className = "pq-inv-btn";
      mkOne.textContent = `合成 1 顆${oreRec.fallbackTo}`;
      mkOne.disabled = state.busy || dead;
      mkOne.addEventListener("click", () => void runAction(
        () => sendCommand({ type: "purifyOre", itemId: oreRec.toId, qty: 1, where: "inventory" }),
        `已合成 1 顆${oreRec.fallbackTo}`
      ));
      const mkAll = document.createElement("button");
      mkAll.type = "button"; mkAll.className = "pq-inv-btn is-primary";
      mkAll.textContent = `全部合成 (${maxMake})`;
      mkAll.disabled = state.busy || dead;
      mkAll.addEventListener("click", () => void runAction(
        () => sendCommand({ type: "purifyOre", itemId: oreRec.toId, qty: maxMake, where: "inventory" }),
        `已合成 ${maxMake} 顆${oreRec.fallbackTo}`
      ));
      primaryRow.append(mkOne, mkAll);
    }

    if (primaryRow.childElementCount) actSec.append(primaryRow);

    // Batch Box Open (when box & qty >= 2)
    if (meta.isBox && item.qty >= 2) {
      const cap = Math.min(item.qty, BOX_OPEN_MAX);
      const boxRow = document.createElement("div");
      boxRow.className = "pq-inv-act-row";
      const bIn = document.createElement("input");
      bIn.type = "number"; bIn.className = "pq-inv-num-in"; bIn.min = "1"; bIn.max = String(cap);
      bIn.value = state.boxQtyInput || String(cap);
      bIn.addEventListener("input", () => { state.boxQtyInput = bIn.value; });
      const bMax = document.createElement("button");
      bMax.type = "button"; bMax.className = "pq-inv-mini-pill";
      bMax.textContent = cap === item.qty ? "全部" : `${cap} 個`;
      bMax.addEventListener("click", () => { state.boxQtyInput = String(cap); bIn.value = String(cap); });
      const bGo = document.createElement("button");
      bGo.type = "button"; bGo.className = "pq-inv-btn is-primary";
      bGo.textContent = "批次開箱";
      bGo.disabled = state.busy || dead;
      bGo.addEventListener("click", async () => {
        const q = Math.max(1, Math.min(cap, Math.floor(Number(bIn.value) || 1)));
        await runAction(async () => {
          const body = await sendCommand({ type: "openBoxes", uid: item.uid, qty: q }, { maxAttempts: 1 });
          if (body?.boxBatch) state.lastBoxResult = body.boxBatch;
          return body;
        }, (body) => {
          const r = body?.boxBatch;
          if (!r) return `已開啟 ${meta.name} ×${q}`;
          const gotTxt = (r.got || []).map((g) => `${getItemMetaFromCatalog(g.itemId, state.catalogs).name}×${g.qty}`).join("、");
          return `開啟 ${meta.name} ×${r.opened}：${gotTxt || "無物品"}`;
        });
      });
      boxRow.append(document.createTextNode("一次開多個"), bIn, bMax, bGo);
      actSec.append(boxRow);
    }

    // Card Insert (Card ↔ Slotted Equipment)
    const cardTargets = listCompatibleCardTargets(item, snap?.inventory, equippedMap, state.catalogs);
    if (cardTargets.length > 0) {
      const cRow = document.createElement("div");
      cRow.className = "pq-inv-act-row";
      const cSel = document.createElement("select");
      cSel.className = "pq-inv-in pq-inv-sel";
      cSel.style.flex = "1 1 140px";
      for (const ct of cardTargets) {
        const k = `${ct.cardUid}:${ct.equipUid}`;
        const o = document.createElement("option");
        o.value = k;
        o.textContent = ct.label;
        if (state.cardPickKey === k) o.selected = true;
        cSel.append(o);
      }
      cSel.addEventListener("change", () => { state.cardPickKey = cSel.value; });
      const cBtn = document.createElement("button");
      cBtn.type = "button"; cBtn.className = "pq-inv-btn";
      cBtn.textContent = "鑲嵌卡片";
      cBtn.disabled = state.busy || dead;
      cBtn.addEventListener("click", () => {
        const chosen = cardTargets.find((ct) => `${ct.cardUid}:${ct.equipUid}` === cSel.value) || cardTargets[0];
        if (!chosen) return;
        state.confirmModal = {
          title: "確認鑲嵌卡片",
          lines: [{ name: chosen.label, right: "永久鑲嵌" }],
          note: "卡片鑲嵌到裝備後無法取下，確定要進行鑲嵌嗎？",
          confirmLabel: "確認鑲嵌",
          danger: true,
          onConfirm: () => void runAction(
            () => sendCommand({ type: "insertCard", card: chosen.cardUid, equip: chosen.equipUid }, { maxAttempts: 1 }),
            "已完成卡片鑲嵌"
          ),
        };
        renderMountedShell();
      });
      cRow.append(cSel, cBtn);
      actSec.append(cRow);
    }

    // Single Sell Row
    const sellRow = document.createElement("div");
    sellRow.className = "pq-inv-act-row";
    let sellIn = null;
    if (item.qty > 1) {
      sellIn = document.createElement("input");
      sellIn.type = "number"; sellIn.className = "pq-inv-num-in";
      sellIn.min = "1"; sellIn.max = String(item.qty);
      sellIn.value = state.sellQtyInput || String(item.qty);
      sellIn.disabled = state.busy || !sellCheck.ok;
      sellIn.addEventListener("input", () => { state.sellQtyInput = sellIn.value; });
      const maxB = document.createElement("button");
      maxB.type = "button"; maxB.className = "pq-inv-mini-pill"; maxB.textContent = "全部";
      maxB.disabled = state.busy || !sellCheck.ok;
      maxB.addEventListener("click", () => { state.sellQtyInput = String(item.qty); sellIn.value = String(item.qty); });
      sellRow.append(sellIn, maxB);
    }
    const sellBtn = document.createElement("button");
    sellBtn.type = "button"; sellBtn.className = "pq-inv-btn";
    const sellQtyNow = item.qty > 1 ? Math.max(1, Math.min(item.qty, Math.floor(Number(state.sellQtyInput) || item.qty))) : 1;
    sellBtn.textContent = sellCheck.ok
      ? `賣給商店（${(ocUnit * sellQtyNow).toLocaleString()} z）`
      : "無法販售";
    sellBtn.disabled = state.busy || dead || !sellCheck.ok;
    if (!sellCheck.ok) sellBtn.title = sellCheck.error;
    sellBtn.addEventListener("click", () => {
      const q = item.qty > 1 ? Math.max(1, Math.min(item.qty, Math.floor(Number(sellIn?.value) || 1))) : 1;
      const gain = ocUnit * q;
      if (Number(snap?.character?.zeny || 0) + gain > MAX_ZENY) {
        setStatus("售出後身上 Zeny 會超過上限，請先存倉庫", "error");
        renderMountedShell();
        return;
      }
      state.confirmModal = {
        title: "確認賣給商店",
        lines: [{ name: `${entry.label} ×${q.toLocaleString()}`, right: `+${gain.toLocaleString()} z` }],
        note: gain === 0
          ? "此物品商店收購價為 0 Zeny，不會獲得金錢。賣錯可在「最近賣出」於 30 分鐘內原價買回。"
          : "賣錯可在背包「最近賣出」於 30 分鐘內原價整筆買回。",
        confirmLabel: `確認賣出（+${gain.toLocaleString()} z）`,
        danger: true,
        onConfirm: () => void runAction(
          () => sendCommand({ type: "sell", uid: item.uid, qty: q }, { maxAttempts: 1 }),
          `已賣出 ${entry.label} ×${q.toLocaleString()}（+${gain.toLocaleString()} z）`
        ),
      };
      renderMountedShell();
    });
    sellRow.append(sellBtn);

    // Single Discard Row
    let discIn = null;
    if (discardCheck.ok) {
      if (item.qty > 1) {
        discIn = document.createElement("input");
        discIn.type = "number"; discIn.className = "pq-inv-num-in";
        discIn.min = "1"; discIn.max = String(item.qty);
        discIn.value = state.discardQtyInput || "1";
        discIn.disabled = state.busy;
        discIn.addEventListener("input", () => { state.discardQtyInput = discIn.value; });
      }
      const dBtn = document.createElement("button");
      dBtn.type = "button"; dBtn.className = "pq-inv-btn is-danger";
      dBtn.textContent = "丟棄";
      dBtn.disabled = state.busy || dead;
      dBtn.addEventListener("click", () => {
        const q = item.qty > 1 ? Math.max(1, Math.min(item.qty, Math.floor(Number(discIn?.value) || 1))) : 1;
        state.confirmModal = {
          title: "確認丟棄道具",
          lines: [{ name: `${entry.label} ×${q.toLocaleString()}`, right: "永久消失" }],
          note: "丟棄後的道具無法找回，確定要丟棄嗎？",
          confirmLabel: "確認丟棄",
          danger: true,
          onConfirm: () => void runAction(
            () => sendCommand({ type: "discard", uid: item.uid, qty: q }, { maxAttempts: 1 }),
            `已丟棄 ${entry.label} ×${q.toLocaleString()}`
          ),
        };
        renderMountedShell();
      });
      if (discIn) sellRow.append(discIn);
      sellRow.append(dBtn);
    }

    actSec.append(sellRow);
    if (!sellCheck.ok && !entry.isEquipped) {
      const note = document.createElement("div");
      note.className = "pq-inv-inline-note";
      note.textContent = sellCheck.error;
      actSec.append(note);
    }
    scroll.append(actSec);

    // 4. Equipment Refine Section (Safe / Batch Safe / NPC / Enriched / HD / Skill Refine)
    const refInfo = computeRefineInfo(item, meta, snap, state.catalogs);
    if (refInfo && !refInfo.maxed && refInfo.step) {
      const rSec = document.createElement("div");
      rSec.className = "pq-inv-section";
      const rHd = document.createElement("div");
      rHd.className = "pq-inv-section-hd";
      rHd.textContent = `裝備精煉（+${refInfo.lv} → +${refInfo.lv + 1} · 安全上限 +${refInfo.safeLimit}）`;
      rSec.append(rHd);

      const rMeta = document.createElement("div");
      rMeta.className = "pq-inv-inline-note";
      rMeta.textContent = `成功率 ${refInfo.step.rate}% · 費用 ${refInfo.step.price.toLocaleString()} z · ${refInfo.step.materialName} ×1（持有 ${refInfo.stepMatHave}）${refInfo.step.rate < 100 ? " · 失敗會損壞消失" : ""}`;
      rSec.append(rMeta);

      const rRow = document.createElement("div");
      rRow.className = "pq-inv-act-row";
      const safeCostTxt = refInfo.safeSteps.length > 0
        ? `${refInfo.safeZeny.toLocaleString()} z、${refInfo.safeMats.map((m) => `${m.name}×${m.qty}`).join("、")}`
        : "";

      if (refInfo.worn && refInfo.inRefineTown) {
        const goB = document.createElement("button");
        goB.type = "button"; goB.className = "pq-inv-btn is-primary";
        goB.textContent = `精煉 +${refInfo.lv + 1}（${refInfo.step.rate}%）`;
        goB.disabled = state.busy || dead || refInfo.stepMatHave < 1 || Number(snap?.character?.zeny || 0) < refInfo.step.price;
        goB.addEventListener("click", () => {
          const doRef = () => void runAction(() => sendCommand({ type: "refine", uid: item.uid }, { maxAttempts: 1 }), `已執行精煉 ${entry.label}`);
          if (refInfo.step.rate < 100) {
            state.confirmModal = {
              title: `確認精煉 +${refInfo.lv} → +${refInfo.lv + 1}`,
              lines: [{ name: entry.label, right: `成功率 ${refInfo.step.rate}%` }],
              note: `費用 ${refInfo.step.price.toLocaleString()} z、${refInfo.step.materialName} ×1。超過安全值失敗時裝備（含插卡）會永久消失！`,
              confirmLabel: "確認精煉",
              danger: true,
              onConfirm: doRef,
            };
            renderMountedShell();
          } else {
            doRef();
          }
        });
        rRow.append(goB);

        if (refInfo.enrichedHave > 0 && refInfo.lv >= refInfo.safeLimit) {
          const enName = getItemMetaFromCatalog(refInfo.enrichedMatId, state.catalogs).name;
          const enB = document.createElement("button");
          enB.type = "button"; enB.className = "pq-inv-btn";
          enB.textContent = `用${enName}精煉（剩 ${refInfo.enrichedHave}）`;
          enB.disabled = state.busy || dead;
          enB.addEventListener("click", () => {
            state.confirmModal = {
              title: `確認濃縮精煉 +${refInfo.lv} → +${refInfo.lv + 1}`,
              lines: [{ name: entry.label, right: `${enName} ×1` }],
              note: "濃縮礦石可提高成功率，失敗時裝備仍會消失，確定要精煉嗎？",
              confirmLabel: "確認濃縮精煉",
              danger: true,
              onConfirm: () => void runAction(() => sendCommand({ type: "refine", uid: item.uid, enriched: true }, { maxAttempts: 1 }), "已執行濃縮精煉"),
            };
            renderMountedShell();
          });
          rRow.append(enB);
        }

        if (refInfo.canHd) {
          const hdName = getItemMetaFromCatalog(refInfo.hdMatId, state.catalogs).name;
          const hdB = document.createElement("button");
          hdB.type = "button"; hdB.className = "pq-inv-btn";
          hdB.textContent = `用${hdName}精煉（剩 ${refInfo.hdHave}）`;
          hdB.disabled = state.busy || dead;
          hdB.addEventListener("click", () => {
            state.confirmModal = {
              title: `確認高濃縮精煉 +${refInfo.lv} → +${refInfo.lv + 1}`,
              lines: [{ name: entry.label, right: `${hdName} ×1` }],
              note: "高濃縮礦石失敗時裝備不會損壞，只會降級，確定要精煉嗎？",
              confirmLabel: "確認高濃縮精煉",
              danger: false,
              onConfirm: () => void runAction(() => sendCommand({ type: "refine", uid: item.uid, hd: true }, { maxAttempts: 1 }), "已執行高濃縮精煉"),
            };
            renderMountedShell();
          });
          rRow.append(hdB);
        }
      }

      if (refInfo.inRefineTown && refInfo.safeSteps.length > 0) {
        const safeB = document.createElement("button");
        safeB.type = "button"; safeB.className = "pq-inv-btn is-primary";
        safeB.textContent = `一鍵安全精煉至 +${refInfo.safeLimit}`;
        safeB.title = safeCostTxt;
        safeB.disabled = state.busy || dead || !refInfo.canAffordSafe;
        safeB.addEventListener("click", () => void runAction(
          () => sendCommand({ type: "refineSafe", uid: item.uid }, { maxAttempts: 1 }),
          `已安全精煉至 +${refInfo.safeLimit}`
        ));
        rRow.append(safeB);

        if (refInfo.batchCount >= 2) {
          const batchB = document.createElement("button");
          batchB.type = "button"; batchB.className = "pq-inv-btn";
          batchB.textContent = `批次安全精煉（${refInfo.batchCount} 件）`;
          batchB.disabled = state.busy || dead || !refInfo.canAffordSafe;
          batchB.addEventListener("click", () => {
            state.confirmModal = {
              title: `批次安全精煉至 +${refInfo.safeLimit}`,
              lines: [{ name: `${entry.label} ×${refInfo.batchCount} 件`, right: "100% 成功" }],
              note: `單件費用 ${safeCostTxt}；材料或 Zeny 不足時會在最後一件停下，已上鎖的會自動略過。`,
              confirmLabel: `確認精煉 ${refInfo.batchCount} 件`,
              danger: false,
              onConfirm: () => void runAction(() => sendCommand({ type: "refineSafeBatch", uid: item.uid }, { maxAttempts: 1 }), "已完成批次安全精煉"),
            };
            renderMountedShell();
          });
          rRow.append(batchB);
        }
      }

      if (refInfo.canSkillRefine) {
        const skB = document.createElement("button");
        skB.type = "button"; skB.className = "pq-inv-btn";
        skB.textContent = `神工匠武器精練 +${refInfo.lv + 1}`;
        skB.disabled = state.busy || dead || refInfo.stepMatHave < 1;
        skB.addEventListener("click", () => {
          state.confirmModal = {
            title: `確認神工匠武器精練 +${refInfo.lv} → +${refInfo.lv + 1}`,
            lines: [{ name: entry.label, right: `${refInfo.step.materialName} ×1 · SP 5` }],
            note: "超過安全值時失敗武器會損壞消失，確定要精練嗎？",
            confirmLabel: "確認技能精練",
            danger: refInfo.lv >= refInfo.safeLimit,
            onConfirm: () => void runAction(() => sendCommand({ type: "refine", uid: item.uid, skill: true }, { maxAttempts: 1 }), "已執行神工匠武器精練"),
          };
          renderMountedShell();
        });
        rRow.append(skB);
      }

      if (rRow.childElementCount) {
        rSec.append(rRow);
      } else if (!refInfo.inRefineTown) {
        const note = document.createElement("div");
        note.className = "pq-inv-inline-note";
        note.textContent = "目前所在位置無精煉服務（請回普隆德拉、夢羅克、斐揚、艾爾貝塔等城鎮）。";
        rSec.append(note);
      }
      scroll.append(rSec);
    }

    // 5. Integrated Hangup / Supply Config Section
    renderIntegratedConfigSection(scroll, entry);
  }

  // ── Modals ───────────────────────────────────────────────────────────────
  function renderModalsInto(shell) {
    if (state.guardModalOpen) {
      const bd = document.createElement("div");
      bd.className = "pq-inv-modal-bd";
      bd.addEventListener("click", (e) => { if (e.target === bd) { state.guardModalOpen = false; renderMountedShell(); } });
      const dlg = document.createElement("div");
      dlg.className = "pq-inv-modal";
      const hd = document.createElement("div");
      hd.className = "pq-inv-modal-hd";
      hd.innerHTML = "<b>帳號物品保護設定（背包與倉庫共用）</b>";
      const cls = document.createElement("button");
      cls.type = "button"; cls.className = "pq-inv-mini-pill"; cls.textContent = "關閉 ✕";
      cls.addEventListener("click", () => { state.guardModalOpen = false; renderMountedShell(); });
      hd.append(cls);
      dlg.append(hd);

      const rulesBox = document.createElement("div");
      rulesBox.className = "pq-inv-guard-rules";
      for (const [ruleKey, ruleLabel] of AUTO_GUARD_RULE_DESCRIPTIONS) {
        const lbl = document.createElement("label");
        lbl.className = "pq-inv-check-inline";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = isAutoGuardRuleOn(state.guard, ruleKey);
        cb.disabled = state.busy;
        cb.addEventListener("change", () => void runAction(() => postGuardUpdate({ op: "rule", rule: ruleKey, on: cb.checked })));
        lbl.append(cb, document.createTextNode(ruleLabel));
        rulesBox.append(lbl);
      }
      dlg.append(rulesBox);

      const kwRow = document.createElement("div");
      kwRow.className = "pq-inv-field";
      kwRow.innerHTML = "<span>關鍵字保護（以頓號或空白分隔，最多 20 個）</span>";
      const kwIn = document.createElement("input");
      kwIn.type = "text"; kwIn.className = "pq-inv-in";
      kwIn.value = (state.guard?.words || []).join("、");
      kwIn.placeholder = "例如：王卡、波利、神之金屬";
      const kwSave = document.createElement("button");
      kwSave.type = "button"; kwSave.className = "pq-inv-btn is-primary"; kwSave.textContent = "儲存關鍵字";
      kwSave.addEventListener("click", () => {
        const words = [...new Set(kwIn.value.split(/[、,，\s]+/).map((s) => s.trim()).filter(Boolean))].slice(0, 20);
        void runAction(() => postGuardUpdate({ op: "words", words }), "已更新保護關鍵字");
      });
      kwRow.append(kwIn, kwSave);
      dlg.append(kwRow);
      bd.append(dlg);
      shell.append(bd);
    }

    if (state.confirmModal) {
      const m = state.confirmModal;
      const bd = document.createElement("div");
      bd.className = "pq-inv-modal-bd";
      bd.addEventListener("click", (e) => { if (e.target === bd) { state.confirmModal = null; renderMountedShell(); } });
      const dlg = document.createElement("div");
      dlg.className = "pq-inv-modal";
      const hd = document.createElement("div");
      hd.className = "pq-inv-modal-hd";
      const tt = document.createElement("b"); tt.textContent = m.title;
      const cls = document.createElement("button");
      cls.type = "button"; cls.className = "pq-inv-mini-pill"; cls.textContent = "取消";
      cls.addEventListener("click", () => { state.confirmModal = null; renderMountedShell(); });
      hd.append(tt, cls);
      dlg.append(hd);

      if (Array.isArray(m.lines) && m.lines.length) {
        const ul = document.createElement("div");
        ul.className = "pq-inv-confirm-list";
        for (const l of m.lines) {
          const r = document.createElement("div");
          r.className = "pq-inv-confirm-row";
          const ln = document.createElement("span"); ln.textContent = l.name;
          const lr = document.createElement("b"); lr.textContent = l.right || "";
          r.append(ln, lr);
          ul.append(r);
        }
        dlg.append(ul);
      }
      if (m.note) {
        const nb = document.createElement("div");
        nb.className = "pq-inv-desc-box";
        nb.textContent = m.note;
        dlg.append(nb);
      }
      const acts = document.createElement("div");
      acts.className = "pq-inv-modal-acts";
      const cancelB = document.createElement("button");
      cancelB.type = "button"; cancelB.className = "pq-inv-btn"; cancelB.textContent = "取消";
      cancelB.addEventListener("click", () => { state.confirmModal = null; renderMountedShell(); });
      const okB = document.createElement("button");
      okB.type = "button"; okB.className = `pq-inv-btn ${m.danger ? "is-danger" : "is-primary"}`;
      okB.textContent = m.confirmLabel || "確認";
      okB.disabled = state.busy;
      okB.addEventListener("click", () => {
        const cb = m.onConfirm;
        state.confirmModal = null;
        cb?.();
      });
      acts.append(cancelB, okB);
      dlg.append(acts);
      bd.append(dlg);
      shell.append(bd);
    }
  }

  // ── Height Management & Shell Renderer ───────────────────────────────────
  function findBoundingScrollParent(el) {
    let cur = el?.parentElement;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const st = getComputedStyle(cur);
      const ovY = st.overflowY;
      if ((ovY === "auto" || ovY === "scroll" || ovY === "hidden" || ovY === "clip") && cur.clientHeight >= 260) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return null;
  }

  function syncShellMaxHeight(shell) {
    if (!shell?.isConnected || state.useNativeView) return;
    if (window.innerWidth <= 780 || window.innerHeight <= 620) {
      shell.style.removeProperty("--pq-inv-max-h");
      return;
    }
    const scrollParent = findBoundingScrollParent(shell);
    let maxH;
    if (scrollParent) {
      const pRect = scrollParent.getBoundingClientRect();
      const sRect = shell.getBoundingClientRect();
      const topOffset = Math.max(0, Math.round(sRect.top - pRect.top));
      maxH = Math.max(340, Math.floor(scrollParent.clientHeight - topOffset - 10));
    } else {
      const rect = shell.getBoundingClientRect();
      const topOffset = Math.max(0, Math.min(260, Math.round(rect.top)));
      maxH = Math.max(400, Math.min(840, Math.floor(window.innerHeight - topOffset - 16)));
    }
    shell.style.setProperty("--pq-inv-max-h", `${maxH}px`);

    if (typeof ResizeObserver === "function") {
      if (!shellResizeObserver) {
        shellResizeObserver = new ResizeObserver(() => {
          if (state.mountedShell?.isConnected) syncShellMaxHeight(state.mountedShell);
        });
      }
      if (scrollParent && shell.__pqObservedParent !== scrollParent) {
        if (shell.__pqObservedParent) { try { shellResizeObserver.unobserve(shell.__pqObservedParent); } catch {} }
        shell.__pqObservedParent = scrollParent;
        try { shellResizeObserver.observe(scrollParent); } catch {}
      }
    }
  }

  window.addEventListener("resize", () => {
    if (state.mountedShell?.isConnected) syncShellMaxHeight(state.mountedShell);
  });

  function renderInventoryShell(shell) {
    const scrollPositions = new Map();
    for (const el of shell.querySelectorAll("[data-pq-scroll-key]")) {
      scrollPositions.set(el.dataset.pqScrollKey, el.scrollTop);
    }

    shell.replaceChildren();
    shell.classList.toggle("is-native-mode", state.useNativeView);

    if (state.useNativeView) {
      shell.style.removeProperty("--pq-inv-max-h");
      const bar = document.createElement("div");
      bar.className = "pq-inv-restore-bar";
      bar.innerHTML = "<span>目前已切換為遊戲原版背包介面</span>";
      const btn = document.createElement("button");
      btn.type = "button"; btn.className = "pq-inv-btn is-primary"; btn.textContent = "切回強化背包介面";
      btn.addEventListener("click", () => {
        state.useNativeView = false;
        syncNativeVisibility();
        renderMountedShell();
      });
      bar.append(btn);
      shell.append(bar);
      return;
    }

    const snap = state.snapshot;
    const invRaw = Array.isArray(snap?.inventory) ? snap.inventory : [];
    const curW10 = toWeight10(snap?.weight || 0);
    const maxW10 = toWeight10(snap?.derived?.weightMax || 0);
    const wPct = maxW10 > 0 ? Math.min(100, Math.round((curW10 / maxW10) * 100)) : 0;
    const zeny = Number(snap?.character?.zeny ?? 0);
    const dead = snap?.activity === "dead";
    const inTown = isTownMapId(snap?.mapId);

    const entries = filterAndSortInventoryItems(invRaw, {
      category: state.category,
      query: state.query,
      equippedOnly: state.equippedOnly,
      hideEquipped: state.hideEquipped,
      favOnly: state.favOnly,
      lockFilter: state.lockFilter,
      traitFilter: state.traitFilter,
      ruleFilter: state.ruleFilter,
      sortBy: state.sortBy,
      guard: state.guard,
      snapshot: snap,
      catalogs: state.catalogs,
    });

    // Auto-keep selected item synced (select first item on wide screen if none picked)
    let selectedEntry = entries.find((e) => Number(e.key) === Number(state.selectedUid)) || null;
    if (!selectedEntry && state.selectedUid != null) {
      const allMap = filterAndSortInventoryItems(invRaw, { guard: state.guard, snapshot: snap, catalogs: state.catalogs });
      selectedEntry = allMap.find((e) => Number(e.key) === Number(state.selectedUid)) || null;
    }
    if (!selectedEntry && entries.length > 0 && window.innerWidth > 780) {
      selectedEntry = entries[0];
      state.selectedUid = Number(selectedEntry.key);
      state.sellQtyInput = String(selectedEntry.item.qty);
      state.discardQtyInput = "1";
      state.boxQtyInput = String(Math.min(selectedEntry.item.qty, BOX_OPEN_MAX));
    }

    // 1. Header Bar
    const header = document.createElement("div");
    header.className = "pq-inv-header";
    const headL = document.createElement("div");
    headL.className = "pq-inv-head-l";
    const title = document.createElement("strong");
    title.className = "pq-inv-title";
    title.textContent = "背包";
    headL.append(title);
    if (dead) {
      const deadPill = document.createElement("span");
      deadPill.className = "pq-inv-pill-badge is-danger";
      deadPill.textContent = "死亡狀態";
      headL.append(deadPill);
    }
    const zPill = document.createElement("span");
    zPill.className = "pq-inv-zeny-badge";
    zPill.innerHTML = `<span class="pq-inv-zeny-lbl">持有</span><b data-pq-inv-zeny-val="1">${zeny.toLocaleString()}</b><span class="pq-inv-zeny-unit">z</span>`;
    headL.append(zPill);

    const meters = document.createElement("div");
    meters.className = "pq-inv-meters";
    const wMeter = document.createElement("div");
    wMeter.className = "pq-inv-meter";
    wMeter.innerHTML = `<span class="pq-inv-meter-lbl" data-pq-inv-weight-lbl="1">負重 ${formatWeight(curW10)} / ${formatWeight(maxW10)} (${wPct}%)</span><div class="pq-inv-bar"><div class="pq-inv-bar-fill${wPct >= 90 ? " is-danger" : wPct >= 50 ? " is-warn" : ""}" data-pq-inv-weight-fill="1" style="width:${wPct}%"></div></div>`;
    const slotPill = document.createElement("span");
    slotPill.className = `pq-inv-pill-badge${invRaw.length >= 90 ? " is-danger" : invRaw.length >= 75 ? " is-warn" : ""}`;
    slotPill.textContent = `${invRaw.length} / ${MAX_INVENTORY_SLOTS} 格`;
    meters.append(wMeter, slotPill);

    const headR = document.createElement("div");
    headR.className = "pq-inv-head-r";

    const viewSeg = document.createElement("div");
    viewSeg.className = "pq-inv-seg";
    for (const [mId, mLbl] of [["list", "清單"], ["grid", "格子"]]) {
      const sb = document.createElement("button");
      sb.type = "button";
      sb.className = `pq-inv-seg-btn${state.viewMode === mId ? " is-active" : ""}`;
      sb.textContent = mLbl;
      sb.addEventListener("click", () => {
        state.viewMode = mId;
        writeLs(LS_VIEW_MODE, mId);
        renderMountedShell();
      });
      viewSeg.append(sb);
    }

    const refBtn = document.createElement("button");
    refBtn.type = "button"; refBtn.className = "pq-inv-mini-pill";
    refBtn.textContent = state.busy ? "載入中…" : "↻ 重整";
    refBtn.disabled = state.busy;
    refBtn.addEventListener("click", () => void runAction(async () => {
      await Promise.all([fetchFreshSnapshot(true), fetchGuard(true), fetchSellBacks(true)]);
    }, "已重新整理背包資料"));

    const guardBtn = document.createElement("button");
    guardBtn.type = "button"; guardBtn.className = "pq-inv-mini-pill"; guardBtn.textContent = "保護設定";
    guardBtn.addEventListener("click", () => { state.guardModalOpen = true; void fetchGuard(); renderMountedShell(); });

    const natBtn = document.createElement("button");
    natBtn.type = "button"; natBtn.className = "pq-inv-mini-pill"; natBtn.textContent = "原版介面";
    natBtn.title = "暫時切回遊戲原版背包（例如精煉、廣播或貼物品到聊天）";
    natBtn.addEventListener("click", () => {
      state.useNativeView = true;
      syncNativeVisibility();
      renderMountedShell();
    });

    headR.append(viewSeg, refBtn, guardBtn, natBtn);
    header.append(headL, meters, headR);
    shell.append(header);

    if (state.statusText) {
      const toast = document.createElement("div");
      toast.className = `pq-inv-status is-${state.statusTone}`;
      toast.textContent = state.statusText;
      shell.append(toast);
    }

    // 2. Search, Sort, Quick Filters & Category Bar
    const filterBar = document.createElement("div");
    filterBar.className = "pq-inv-filter-card";
    const fTop = document.createElement("div");
    fTop.className = "pq-inv-filter-top";

    const searchBar = buildSearchBar({
      draftValue: state.queryDraft,
      activeQuery: state.query,
      placeholder: "搜尋道具名稱、ID、插卡名、+精煉（按 Enter 或點搜尋）…",
      focusKey: "inv-search",
      onDraftChange: (v) => { state.queryDraft = v; },
      onCommit: (v) => {
        state.queryDraft = v;
        state.query = String(v || "").trim();
        renderMountedShell({ preserveFocusKey: "inv-search" });
      },
      onClear: () => {
        state.queryDraft = "";
        state.query = "";
        renderMountedShell({ preserveFocusKey: "inv-search" });
      },
    });

    const sortSel = document.createElement("select");
    sortSel.className = "pq-inv-in pq-inv-sel";
    sortSel.setAttribute("aria-label", "背包排序方式");
    for (const [v, lbl] of [
      ["default", "排序：道具 ID（裝備置頂）"],
      ["id", "排序：純道具 ID"],
      ["native", "排序：背包原順序"],
      ["name", "排序：名稱"],
      ["qty", "排序：數量多→少"],
      ["weight", "排序：重量重→輕"],
      ["refine", "排序：精煉／插卡"],
    ]) {
      const o = document.createElement("option");
      o.value = v; o.textContent = lbl;
      if (state.sortBy === v) o.selected = true;
      sortSel.append(o);
    }
    sortSel.addEventListener("change", () => {
      state.sortBy = sortSel.value;
      writeLs(LS_SORT_BY, state.sortBy);
      renderMountedShell();
    });

    const mkChip = (label, active, onClick, title = "") => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `pq-inv-chip${active ? " is-active" : ""}`;
      b.textContent = label;
      if (title) b.title = title;
      b.addEventListener("click", onClick);
      return b;
    };

    const qFilters = document.createElement("div");
    qFilters.className = "pq-inv-quick-filters";
    qFilters.append(
      mkChip("隱藏裝備中", state.hideEquipped, () => {
        state.hideEquipped = !state.hideEquipped;
        if (state.hideEquipped) state.equippedOnly = false;
        writeLs(LS_HIDE_EQUIPPED, state.hideEquipped ? "1" : "0");
        renderMountedShell();
      }, "隱藏目前穿在身上的裝備與箭矢"),
      mkChip("裝備中", state.equippedOnly, () => {
        state.equippedOnly = !state.equippedOnly;
        if (state.equippedOnly) {
          state.hideEquipped = false;
          writeLs(LS_HIDE_EQUIPPED, "0");
        }
        renderMountedShell();
      }),
      mkChip("★ 收藏", state.favOnly, () => { state.favOnly = !state.favOnly; renderMountedShell(); }),
      mkChip(
        state.lockFilter === "locked" ? "只看已鎖" : state.lockFilter === "unlocked" ? "只看未鎖" : "鎖定：全部",
        state.lockFilter !== "all",
        () => {
          state.lockFilter = state.lockFilter === "all" ? "unlocked" : state.lockFilter === "unlocked" ? "locked" : "all";
          renderMountedShell();
        }
      ),
      mkChip("已插卡", state.traitFilter === "carded", () => {
        state.traitFilter = state.traitFilter === "carded" ? "all" : "carded";
        renderMountedShell();
      }),
      mkChip("未鑑定", state.traitFilter === "unidentified", () => {
        state.traitFilter = state.traitFilter === "unidentified" ? "all" : "unidentified";
        renderMountedShell();
      }),
      mkChip("回城賣", state.ruleFilter === "autoSell", () => {
        state.ruleFilter = state.ruleFilter === "autoSell" ? "all" : "autoSell";
        renderMountedShell();
      }),
      mkChip("自動存倉", state.ruleFilter === "autoStorage", () => {
        state.ruleFilter = state.ruleFilter === "autoStorage" ? "all" : "autoStorage";
        renderMountedShell();
      }),
      mkChip("丟棄清單", state.ruleFilter === "autoDiscard", () => {
        state.ruleFilter = state.ruleFilter === "autoDiscard" ? "all" : "autoDiscard";
        renderMountedShell();
      }),
      mkChip("補給", state.ruleFilter === "supply", () => {
        state.ruleFilter = state.ruleFilter === "supply" ? "all" : "supply";
        renderMountedShell();
      }),
      mkChip("同名分組", state.groupByName, () => {
        state.groupByName = !state.groupByName;
        writeLs(LS_GROUP_BY_NAME, state.groupByName ? "1" : "0");
        renderMountedShell();
      }, "清單模式下把同名裝備折疊成一組")
    );
    fTop.append(searchBar, sortSel, qFilters);

    const catRow = document.createElement("div");
    catRow.className = "pq-inv-cats";
    for (const c of INVENTORY_CATEGORIES) {
      catRow.append(mkChip(c.label, state.category === c.id, () => {
        state.category = c.id;
        renderMountedShell();
      }));
    }
    filterBar.append(fTop, catRow);
    shell.append(filterBar);

    // 3. Optional Recent Sell-Back Strip (when unexpired entries exist)
    const nowMs = Date.now();
    const activeSellBacks = (Array.isArray(state.sellBacks) ? state.sellBacks : []).filter((sb) => !sb.expiresAt || sb.expiresAt > nowMs);
    if (activeSellBacks.length > 0) {
      const det = document.createElement("details");
      det.className = "pq-inv-sellback-strip";
      const sum = document.createElement("summary");
      sum.textContent = `最近賣出買回（${activeSellBacks.length} 筆，30 分鐘內可原價整筆買回）`;
      det.append(sum);
      const list = document.createElement("div");
      list.className = "pq-inv-sellback-list";
      for (const sb of activeSellBacks) {
        const r = document.createElement("div");
        r.className = "pq-inv-sellback-row";
        const desc = document.createElement("span");
        const preview = (sb.lines || []).slice(0, 3).map((l) => `${getItemMetaFromCatalog(l.itemId, state.catalogs).name}×${l.qty}`).join("、");
        desc.textContent = `${preview}${(sb.lines || []).length > 3 ? ` 等 ${sb.lines.length} 項` : ""} · ${Number(sb.total || 0).toLocaleString()} z`;
        const b = document.createElement("button");
        b.type = "button"; b.className = "pq-inv-mini-pill";
        const sameChar = !sb.characterId || String(sb.characterId) === String(state.charId);
        b.textContent = sameChar ? `買回（${Number(sb.total || 0).toLocaleString()} z）` : `需切回 ${sb.characterName || "原角色"}`;
        b.disabled = state.busy || dead || !sameChar || zeny < Number(sb.total || 0);
        b.addEventListener("click", () => void runAction(
          () => sendCommand({ type: "sellUndo", id: sb.id }, { maxAttempts: 1 }),
          "已原價買回該筆賣出物品"
        ));
        r.append(desc, b);
        list.append(r);
      }
      det.append(list);
      shell.append(det);
    }

    // 4. Mobile Pane Switcher
    const mobSw = document.createElement("div");
    mobSw.className = "pq-inv-mobile-switch";
    const mkMob = (id, lbl) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `pq-inv-mob-btn${state.mobilePane === id ? " is-active" : ""}`;
      b.textContent = lbl;
      b.addEventListener("click", () => { state.mobilePane = id; renderMountedShell(); });
      return b;
    };
    mobSw.append(
      mkMob("list", `道具清單 (${entries.length})`),
      mkMob("detail", selectedEntry ? `詳情：${selectedEntry.meta.name}` : "物品詳情")
    );
    shell.append(mobSw);

    // 5. Dual-Pane Workspace: Left Items + Right Detail/Config
    const ws = document.createElement("div");
    ws.className = `pq-inv-workspace is-mob-${state.mobilePane}`;

    // Left Pane
    const itemsPane = document.createElement("section");
    itemsPane.className = `pq-inv-pane is-items${state.batchMode ? " is-batch-mode" : ""}`;
    const pHead = document.createElement("div");
    pHead.className = "pq-inv-pane-head";
    const pTitle = document.createElement("div");
    pTitle.className = "pq-inv-pane-title";
    pTitle.innerHTML = `<b>背包道具</b><span class="pq-inv-count">${entries.length} 項${invRaw.length !== entries.length ? ` / 共 ${invRaw.length}` : ""}</span>`;

    const pTools = document.createElement("div");
    pTools.className = "pq-inv-pane-tools";
    const equippedMap = buildEquippedSlotMap(snap);

    if (state.batchMode) {
      const pickSellBtn = document.createElement("button");
      pickSellBtn.type = "button"; pickSellBtn.className = "pq-inv-mini-pill";
      pickSellBtn.textContent = "全選可賣";
      pickSellBtn.addEventListener("click", () => {
        for (const e of entries) {
          if (evaluateInventorySellable(snap?.character, state.guard, e.item, e.item.qty, e.meta, equippedMap).ok) {
            state.batchPicked.add(Number(e.key));
          }
        }
        renderMountedShell();
      });

      const pickUnlockedBtn = document.createElement("button");
      pickUnlockedBtn.type = "button"; pickUnlockedBtn.className = "pq-inv-mini-pill";
      pickUnlockedBtn.textContent = "全選未鎖";
      pickUnlockedBtn.addEventListener("click", () => {
        for (const e of entries) {
          if (!e.isEquipped && !e.isStrongLocked) state.batchPicked.add(Number(e.key));
        }
        renderMountedShell();
      });

      const invSelBtn = document.createElement("button");
      invSelBtn.type = "button"; invSelBtn.className = "pq-inv-mini-pill"; invSelBtn.textContent = "反選";
      invSelBtn.addEventListener("click", () => {
        for (const e of entries) {
          const u = Number(e.key);
          if (state.batchPicked.has(u)) state.batchPicked.delete(u);
          else state.batchPicked.add(u);
        }
        renderMountedShell();
      });

      const clrBtn = document.createElement("button");
      clrBtn.type = "button"; clrBtn.className = "pq-inv-mini-pill"; clrBtn.textContent = "取消";
      clrBtn.disabled = state.batchPicked.size === 0;
      clrBtn.addEventListener("click", () => { state.batchPicked.clear(); renderMountedShell(); });

      pTools.append(pickSellBtn, pickUnlockedBtn, invSelBtn, clrBtn);
    }

    const batchToggleBtn = document.createElement("button");
    batchToggleBtn.type = "button";
    batchToggleBtn.className = `pq-inv-mini-pill${state.batchMode ? " is-danger-on" : ""}`;
    batchToggleBtn.textContent = state.batchMode ? "離開多選" : "多選整理";
    batchToggleBtn.addEventListener("click", () => {
      state.batchMode = !state.batchMode;
      if (!state.batchMode) state.batchPicked.clear();
      renderMountedShell();
    });
    pTools.append(batchToggleBtn);
    pHead.append(pTitle, pTools);
    itemsPane.append(pHead);

    if (state.batchMode) {
      const ban = document.createElement("div");
      ban.className = "pq-inv-batch-banner";
      ban.textContent = "多選整理模式：點擊、Shift 連選或拖曳勾選道具，可批次賣出、上鎖／解鎖或丟棄（受保護與裝備中項目會自動略過販售／丟棄）。";
      itemsPane.append(ban);
    }

    const listScroll = document.createElement("div");
    listScroll.className = "pq-inv-list-scroll";
    listScroll.dataset.pqScrollKey = "inv-items";
    renderItemsContainer(listScroll, entries);
    itemsPane.append(listScroll);

    if (state.batchMode) {
      const allByUid = new Map(entries.map((e) => [Number(e.key), e]));
      const pickedEntries = [...state.batchPicked].map((u) => allByUid.get(Number(u))).filter(Boolean);
      const sellablePicked = pickedEntries.filter((e) => evaluateInventorySellable(snap?.character, state.guard, e.item, e.item.qty, e.meta, equippedMap).ok);
      const discardablePicked = pickedEntries.filter((e) => evaluateInventoryDiscardable(state.guard, e.item, e.meta, equippedMap).ok);
      const sellTotal = sellablePicked.reduce((s, e) => s + computeOverchargeSellPrice(snap?.character, e.meta.sell) * e.item.qty, 0);

      const foot = document.createElement("div");
      foot.className = "pq-inv-pane-foot";
      const metaEl = document.createElement("div");
      metaEl.className = "pq-inv-foot-meta";
      metaEl.textContent = pickedEntries.length > 0
        ? `已選 ${pickedEntries.length} 項（可賣 ${sellablePicked.length} 項 · +${sellTotal.toLocaleString()} z）`
        : "請勾選要批次處理的道具";

      const acts = document.createElement("div");
      acts.className = "pq-inv-foot-acts";

      const lockB = document.createElement("button");
      lockB.type = "button"; lockB.className = "pq-inv-btn"; lockB.textContent = "批次上鎖";
      lockB.disabled = state.busy || pickedEntries.length === 0;
      lockB.addEventListener("click", () => void runBulkLock(pickedEntries, true));

      const unlockB = document.createElement("button");
      unlockB.type = "button"; unlockB.className = "pq-inv-btn"; unlockB.textContent = "批次解鎖";
      unlockB.disabled = state.busy || pickedEntries.length === 0;
      unlockB.addEventListener("click", () => void runBulkLock(pickedEntries, false));

      const discB = document.createElement("button");
      discB.type = "button"; discB.className = "pq-inv-btn is-danger"; discB.textContent = `批次丟棄 (${discardablePicked.length})`;
      discB.disabled = state.busy || dead || discardablePicked.length === 0;
      discB.addEventListener("click", () => {
        state.confirmModal = {
          title: `確認批次丟棄 ${discardablePicked.length} 項`,
          lines: discardablePicked.map((e) => ({ name: `${e.label} ×${e.item.qty.toLocaleString()}`, right: "丟棄" })),
          note: "丟棄後的道具無法找回，確定要全部丟棄嗎？",
          confirmLabel: `確認丟棄 ${discardablePicked.length} 項`,
          danger: true,
          onConfirm: () => void runAction(async () => {
            for (const e of discardablePicked) {
              await sendCommand({ type: "discard", uid: e.item.uid, qty: e.item.qty }, { maxAttempts: 1 });
            }
            state.batchPicked.clear();
          }, `已批次丟棄 ${discardablePicked.length} 項`),
        };
        renderMountedShell();
      });

      const sellB = document.createElement("button");
      sellB.type = "button"; sellB.className = "pq-inv-btn is-primary";
      sellB.textContent = `批次賣出 (${sellablePicked.length})`;
      sellB.disabled = state.busy || dead || sellablePicked.length === 0 || (zeny + sellTotal > MAX_ZENY);
      sellB.addEventListener("click", () => {
        state.confirmModal = {
          title: `確認批次賣給商店（${sellablePicked.length} 項）`,
          lines: sellablePicked.map((e) => ({
            name: `${e.label} ×${e.item.qty.toLocaleString()}`,
            right: `+${(computeOverchargeSellPrice(snap?.character, e.meta.sell) * e.item.qty).toLocaleString()} z`,
          })),
          note: `合計可獲得 ${sellTotal.toLocaleString()} Zeny。賣錯可在「最近賣出」於 30 分鐘內原價整筆買回。`,
          confirmLabel: `確認賣出（+${sellTotal.toLocaleString()} z）`,
          danger: true,
          onConfirm: () => void runAction(async () => {
            await sendCommand({ type: "sellBatch", uids: sellablePicked.map((e) => e.item.uid) }, { maxAttempts: 1 });
            state.batchPicked.clear();
          }, `已批次賣出 ${sellablePicked.length} 項（+${sellTotal.toLocaleString()} z）`),
        };
        renderMountedShell();
      });

      const setBatchRule = (ruleKind) => {
        const M = root.QuickConfigModel;
        if (!M || !snap?.config || !pickedEntries.length) return;
        const idSet = new Set(pickedEntries.map((e) => Number(e.item.itemId)));
        const ids = [...idSet];
        const draft = M.ensureDraftShape(snap.config);
        draft.autoSell = (draft.autoSell || []).filter((x) => !idSet.has(Number(x)));
        const stItems = (draft.autoStorage?.items || []).filter((x) => !idSet.has(Number(x)));
        if (ruleKind === "sell") {
          for (const id of ids) {
            const m = getItemMetaFromCatalog(id, state.catalogs);
            if (!m.noSell) draft.autoSell.push(id);
          }
        } else if (ruleKind === "store") {
          for (const id of ids) stItems.push(id);
        }
        draft.autoStorage = {
          ...(draft.autoStorage || { enabled: false, threshold: 50 }),
          items: stItems,
          enabled: ruleKind === "store" ? true : Boolean(draft.autoStorage?.enabled && stItems.length > 0),
        };
        const lbl = ruleKind === "store" ? "自動存倉" : "回城賣";
        void runAction(() => sendCommand({ type: "updateConfig", config: draft }), `已將 ${ids.length} 種道具設為${lbl}`);
      };

      const batchStoreB = document.createElement("button");
      batchStoreB.type = "button"; batchStoreB.className = "pq-inv-btn"; batchStoreB.textContent = "批次設存倉";
      batchStoreB.disabled = state.busy || pickedEntries.length === 0;
      batchStoreB.addEventListener("click", () => setBatchRule("store"));

      const batchSellRuleB = document.createElement("button");
      batchSellRuleB.type = "button"; batchSellRuleB.className = "pq-inv-btn"; batchSellRuleB.textContent = "批次設回城賣";
      batchSellRuleB.disabled = state.busy || pickedEntries.length === 0;
      batchSellRuleB.addEventListener("click", () => setBatchRule("sell"));

      acts.append(batchStoreB, batchSellRuleB, lockB, unlockB, discB, sellB);
      foot.append(metaEl, acts);
      itemsPane.append(foot);
    }

    // Right Detail Pane
    const detailPane = document.createElement("section");
    detailPane.className = "pq-inv-pane is-detail";
    const dHead = document.createElement("div");
    dHead.className = "pq-inv-pane-head";
    const dTitle = document.createElement("div");
    dTitle.className = "pq-inv-pane-title";
    dTitle.innerHTML = `<b>物品詳情與設定</b>`;
    dHead.append(dTitle);
    const dScroll = document.createElement("div");
    dScroll.className = "pq-inv-detail-scroll";
    dScroll.dataset.pqScrollKey = "inv-detail";
    renderDetailPane(dScroll, selectedEntry);
    detailPane.append(dHead, dScroll);

    ws.append(itemsPane, detailPane);
    shell.append(ws);

    renderModalsInto(shell);
    syncShellMaxHeight(shell);

    for (const el of shell.querySelectorAll("[data-pq-scroll-key]")) {
      const prev = scrollPositions.get(el.dataset.pqScrollKey);
      if (prev != null) el.scrollTop = prev;
    }
  }

  function syncNativeVisibility() {
    if (!state.mountedContainer?.isConnected) return;
    for (const ch of state.mountedContainer.children) {
      if (ch.hasAttribute?.("data-pq-inv-shell")) continue;
      ch.classList.toggle("pq-inv-native-hidden", !state.useNativeView);
    }
  }

  function renderMountedShell({ preserveFocusKey = "" } = {}) {
    if (state.enhancing) return;
    if (!state.mountedShell?.isConnected) return;
    const active = document.activeElement;
    const focusKey = preserveFocusKey || active?.dataset?.pqFocusKey || "";
    const selStart = active && typeof active.selectionStart === "number" ? active.selectionStart : null;
    const selEnd = active && typeof active.selectionEnd === "number" ? active.selectionEnd : null;

    state.enhancing = true;
    try {
      lastRenderedBodySig = inventoryBodySig(state.snapshot);
      lastRenderedHeaderSig = inventoryHeaderSig(state.snapshot);
      renderInventoryShell(state.mountedShell);
      if (focusKey) {
        const nextFocus = state.mountedShell.querySelector(`[data-pq-focus-key="${focusKey}"]`);
        if (nextFocus && typeof nextFocus.focus === "function") {
          nextFocus.focus({ preventScroll: true });
          if (selStart != null && typeof nextFocus.setSelectionRange === "function") {
            try { nextFocus.setSelectionRange(selStart, selEnd ?? selStart); } catch {}
          }
        }
      }
    } finally {
      if (state.observer) state.observer.takeRecords();
      state.enhancing = false;
    }
  }

  function mountIfPresentSync() {
    if (state.enhancing) return;
    const found = findInventoryPageRoot(document);
    if (found) {
      const { container } = found;
      if (state.mountedContainer !== container || !state.mountedShell?.isConnected) {
        state.enhancing = true;
        try {
          container.setAttribute("data-pq-inv-root", "1");
          const old = container.querySelector(":scope > [data-pq-inv-shell]");
          if (old) old.remove();
          const shell = document.createElement("div");
          shell.className = "pq-inv-shell";
          shell.setAttribute("data-pq-inv-shell", "1");
          container.prepend(shell);
          state.mountedContainer = container;
          state.mountedShell = shell;
          // Reset transient filters/batch mode cleanly on re-entry
          state.batchMode = false;
          state.batchPicked.clear();
          state.confirmModal = null;
          ingestHeldItems(state.snapshot);
          syncNativeVisibility();
          renderInventoryShell(shell);
        } finally {
          if (state.observer) state.observer.takeRecords();
          state.enhancing = false;
        }
        void ensureCatalogs();
        void fetchFreshSnapshot();
        void fetchGuard();
        void fetchSellBacks();
      } else {
        syncNativeVisibility();
      }
    } else if (state.mountedContainer && !state.mountedContainer.isConnected) {
      state.mountedContainer = null;
      state.mountedShell = null;
    }
  }

  // Listen to SSE snapshots & right-click item guard updates
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || msg.source !== "ro-vault-log-stream") return;
    if (msg.type === "snapshot" && msg.snapshot && typeof msg.snapshot === "object") {
      const incomingId = msg.characterId ?? msg.snapshot.character?.id ?? null;
      const charChanged = state.charId && incomingId != null && String(state.charId) !== String(incomingId);
      if (incomingId != null) state.charId = String(incomingId);
      ingestHeldItems(msg, msg.snapshot);
      state.snapshot = charChanged
        ? msg.snapshot
        : mergePartialSnapshot(state.snapshot, msg.snapshot, msg.kept);
      if (charChanged) {
        state.selectedUid = null;
        state.batchPicked.clear();
        state.cfgDraft = null;
      }
      if (!state.snapshot?.config) {
        void fetchFreshSnapshot(true);
      }
      pruneSelection();
      if (state.mountedShell?.isConnected && !state.useNativeView) {
        const nextBodySig = inventoryBodySig(state.snapshot);
        const nextHeaderSig = inventoryHeaderSig(state.snapshot);
        if (!charChanged && nextBodySig === lastRenderedBodySig) {
          if (nextHeaderSig === lastRenderedHeaderSig) return;
          if (!state.batchMode && !state.confirmModal && !state.mountedShell.querySelector(".pq-inv-refine-box")) {
            if (patchInventoryHeaderInPlace(state.mountedShell, state.snapshot)) {
              lastRenderedHeaderSig = nextHeaderSig;
              return;
            }
          }
        }
        if (pointerDownInShell || isEditingInShell()) {
          pendingDeferredRender = true;
          return;
        }
        renderMountedShell();
      }
    }
  });

  root.pqInventoryGuardUpdated = (guard) => {
    if (guard && typeof guard === "object") {
      state.guard = guard;
      if (state.mountedShell?.isConnected && !state.useNativeView) renderMountedShell();
    }
  };

  window.addEventListener("pq-item-guard-changed", (ev) => {
    if (ev?.detail?.guard && typeof ev.detail.guard === "object") {
      state.guard = ev.detail.guard;
      if (state.mountedShell?.isConnected && !state.useNativeView) renderMountedShell();
    } else {
      void fetchGuard(true);
    }
  });

  try {
    window.postMessage({ source: "ro-vault-ctx-req", type: "sync" }, window.location.origin);
  } catch {}

  if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.pq_cat_meta_v1) {
        state.catalogs = null;
        void ensureCatalogs();
      }
    });
  }

  state.observer = new MutationObserver((mutations) => {
    if (state.enhancing) return;
    if (state.mountedShell?.isConnected && state.mountedContainer?.isConnected) {
      let containerChanged = false;
      for (const m of mutations) {
        if (m.target === state.mountedContainer) {
          containerChanged = true;
          break;
        }
      }
      if (!containerChanged) return;
      syncNativeVisibility();
      return;
    }
    let relevant = false;
    for (const m of mutations) {
      const t = m.target?.nodeType === 1 ? m.target : m.target?.parentElement;
      if (t?.closest?.("[data-pq-inv-shell]")) continue;
      relevant = true;
      break;
    }
    if (!relevant) return;
    mountIfPresentSync();
  });

  state.observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true,
  });

  window.addEventListener("pagehide", () => {
    for (const u of state.iconUrlCache.values()) if (u) { try { URL.revokeObjectURL(u); } catch {} }
    state.iconUrlCache.clear();
    for (const u of state.detailArtUrlCache.values()) if (u) { try { URL.revokeObjectURL(u); } catch {} }
    state.detailArtUrlCache.clear();
  });

  void ensureCatalogs();
  void loadLocalIconPack().then(() => hydratePendingIcons());
  mountIfPresentSync();
})(typeof globalThis !== "undefined" ? globalThis : this);
