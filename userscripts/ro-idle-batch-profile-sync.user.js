// ==UserScript==
// @name         北歐神話：諾倫放置 — 配置強化助手（完整設定／區塊批次套用／掉落物強化／怪物控制）
// @namespace    https://github.com/mark09012003/ro-idle-mvp-config-generator
// @version      4.2.0
// @description  使用 ro-idle.app 原生介面樣式，提供完整設定編輯、配置區塊批次套用、掉落物強化與怪物控制；可直接修改目前角色或任一已存配置。
// @author       mark09012003
// @license      MIT
// @homepageURL  https://github.com/mark09012003/ro-idle-mvp-config-generator
// @supportURL   https://github.com/mark09012003/ro-idle-mvp-config-generator/issues
// @downloadURL  https://mark09012003.github.io/ro-idle-mvp-config-generator/userscripts/ro-idle-batch-profile-sync.user.js
// @updateURL    https://mark09012003.github.io/ro-idle-mvp-config-generator/userscripts/ro-idle-batch-profile-sync.user.js
// @match        https://ro-idle.app/*
// @grant        GM_xmlhttpRequest
// @grant        GM_info
// @connect      mark09012003.github.io
// @connect      raw.githubusercontent.com
// @run-at       document-idle
// ==/UserScript==

(function () {
  "use strict";

  const STYLE_ID = "ro-batch-sync-style";
  const BACKDROP_ID = "ro-batch-sync-backdrop";
  const UPDATE_NOTICE_ID = "ro-batch-sync-update-notice";
  const SCRIPT_VERSION = "4.2.0";
  const SCRIPT_UPDATE_URL = "https://mark09012003.github.io/ro-idle-mvp-config-generator/userscripts/ro-idle-batch-profile-sync.user.js";
  const BACKUP_KEY_PREFIX = "ro-idle:batch-sync:backup:";
  const CATALOG_CACHE_KEY = "ro-idle:batch-sync:catalog:v3";
  const CATALOG_TTL_MS = 24 * 60 * 60 * 1000;
  const CATALOG_URLS = [
    "https://mark09012003.github.io/ro-idle-mvp-config-generator/userscripts/ro-drop-catalog.json",
    "https://raw.githubusercontent.com/mark09012003/ro-idle-mvp-config-generator/main/userscripts/ro-drop-catalog.json",
  ];

  // Official ro-idle.app mapOverrides limits (src/game/ai/mapOverrides.ts)
  const MAP_OVERRIDES_MAX = 12;
  const OVERRIDE_LOOT_MAX = 200;
  const OVERRIDE_PICK_MAX = 50;
  const OVERRIDE_MONSTERS_MAX = 40;
  const MONSTER_RULES_MAX = 200;

  const ITEM_CAT_LABELS = {
    all: "全部分類",
    card: "卡片",
    equipment: "裝備",
    consumable: "消耗品",
    material: "材料",
    etc: "雜物",
    ammo: "箭矢",
  };

  const SECTION_DEFS = [
    {
      id: "items",
      label: "道具・存倉・補給・拾取",
      children: [
        { id: "items.autoStorage", label: "自動存倉（道具存放）", keys: ["autoStorage"] },
        { id: "items.restock", label: "倉庫補給", keys: ["restock"] },
        { id: "items.townBuy", label: "城鎮購買", keys: ["townBuy", "autoBuy"] },
        { id: "items.autoSell", label: "自動販賣", keys: ["autoSell"] },
        { id: "items.loot", label: "拾取與篩選（含優先撿／必撿）", keys: ["autoLoot", "lootFilter", "lootPriority", "rarePickup"] },
        { id: "items.misc", label: "負重／修裝／鑑定", keys: ["supplyWeightPercent", "autoRepair", "autoIdentify"] },
      ],
    },
    {
      id: "recovery",
      label: "藥水・回復・坐下",
      children: [
        { id: "recovery.hpPotion", label: "HP 藥水", keys: ["hpPotion"] },
        { id: "recovery.spPotion", label: "SP 藥水", keys: ["spPotion"] },
        { id: "recovery.buffPotion", label: "Buff 藥水", keys: ["buffPotion"] },
        { id: "recovery.cureItems", label: "異常解除道具", keys: ["cureItems"] },
        { id: "recovery.recovery", label: "恢復順序", keys: ["recovery"] },
        { id: "recovery.sit", label: "坐下回復", keys: ["sit"] },
      ],
    },
    {
      id: "skills",
      label: "技能與切磋",
      children: [
        { id: "skills.main", label: "掛機技能", keys: ["skills"] },
        { id: "skills.duel", label: "切磋技能", keys: ["duel"] },
      ],
    },
    {
      id: "escape",
      label: "逃生與瞬移",
      keys: ["escape", "siegeThreshold", "autoReturnAfterWing"],
    },
    {
      id: "map",
      label: "地圖・輪替・選怪規則",
      children: [
        { id: "map.location", label: "掛機地圖／輪替／依地圖覆寫", keys: ["lockMap", "mapRotation", "mapOverrides"] },
        { id: "map.monsters", label: "選怪／怪物控制／引怪數", keys: ["targets", "monsterRules", "lureCount"] },
      ],
    },
    { id: "equip", label: "換裝規則", keys: ["equipRules"] },
    { id: "macros", label: "事件巨集", keys: ["macros"] },
    {
      id: "party",
      label: "組隊行為・寵物／生命體",
      children: [
        { id: "party.team", label: "組隊協助與輔助", keys: ["partyAssist", "partyAssistSkipEscape", "partyAssistNames", "partySupport"] },
        { id: "party.homun", label: "人工生命體", keys: ["homun"] },
        { id: "party.pet", label: "寵物", keys: ["pet"] },
      ],
    },
    {
      id: "other",
      label: "其他掛機設定",
      children: [
        { id: "other.profileSwitch", label: "自動切換配置檔", keys: ["profileSwitch"] },
        { id: "other.combat", label: "攻擊方式／狂怒", keys: ["combat", "autoBerserk"] },
        { id: "other.stats", label: "自動配點", keys: ["statsAddAuto"] },
        { id: "other.limits", label: "停止條件／死後復掛", keys: ["stopAtLv", "deathLimit", "stopOnNoIncome", "stopOnOverweight", "autoResumeAfterDeath"] },
      ],
    },
  ];

  const CONFIG_FIELD_LABELS = {
    autoBerserk: "自動狂怒",
    autoBuy: "自動購買",
    autoIdentify: "自動鑑定",
    autoLoot: "自動撿取",
    autoRepair: "自動修裝",
    autoResumeAfterDeath: "死後自動復掛",
    autoReturnAfterWing: "返城／瞬移後自動返回",
    autoSell: "自動販賣",
    autoStorage: "自動存倉",
    buffPotion: "Buff 藥水",
    combat: "攻擊方式",
    cureItems: "異常解除藥品",
    deathLimit: "死亡停止門檻",
    duel: "切磋技能",
    equipRules: "換裝規則",
    escape: "逃生與瞬移",
    homun: "人工生命體設定",
    hpPotion: "HP 藥水",
    lockMap: "固定掛機地圖",
    lootFilter: "撿取篩選",
    lootPriority: "撿取優先順序",
    lureCount: "引怪數量",
    macros: "事件巨集",
    mapOverrides: "依地圖覆寫",
    mapRotation: "地圖輪替",
    monsterRules: "怪物規則",
    partyAssist: "組隊協助",
    partyAssistNames: "組隊成員名稱",
    partyAssistSkipEscape: "組隊時略過逃生",
    partySupport: "組隊支援",
    pet: "寵物設定",
    profileSwitch: "自動切換配置",
    rarePickup: "必撿物品",
    recovery: "恢復順序",
    restock: "倉庫補給",
    siegeThreshold: "遭圍攻逃生門檻",
    sit: "坐下恢復",
    skills: "掛機技能",
    spPotion: "SP 藥水",
    statsAddAuto: "自動配點",
    stopAtLv: "停止等級",
    stopOnNoIncome: "無收益停止",
    stopOnOverweight: "超重停止",
    supplyWeightPercent: "負重處理門檻",
    targets: "選怪規則",
    townBuy: "城鎮購買",
  };

  const LEGEND_TO_LEAVES = [
    { match: "道具設定", leaves: ["items.autoStorage", "items.autoSell", "items.restock", "items.townBuy", "items.loot"], quickTab: "loot" },
    { match: "回城與負重", leaves: ["items.autoStorage", "items.autoSell", "items.misc"], quickTab: "loot" },
    { match: "藥水與補給", leaves: ["recovery.hpPotion", "recovery.spPotion", "recovery.buffPotion", "recovery.cureItems", "recovery.recovery", "items.restock", "items.townBuy"] },
    { match: "箭矢與魔力礦石", leaves: ["items.restock", "items.townBuy"] },
    { match: "休息與撿取", leaves: ["recovery.sit", "items.loot"], quickTab: "loot" },
    { match: "依地圖另外設定", leaves: ["map.location"], quickTab: "loot" },
    { match: "掛機地圖", leaves: ["map.location"] },
    { match: "地圖輪替", leaves: ["map.location"] },
    { match: "選怪", leaves: ["map.monsters"], quickTab: "monsters" },
    { match: "怪物控制", leaves: ["map.monsters"], quickTab: "monsters" },
    { match: "逃生", leaves: ["escape", "other.limits"] },
    { match: "換裝規則", leaves: ["equip"] },
    { match: "掛機技能", leaves: ["skills.main"] },
    { match: "切磋技能", leaves: ["skills.duel"] },
    { match: "攻擊方式", leaves: ["other.combat"] },
    { match: "事件巨集", leaves: ["macros"] },
    { match: "組隊行為", leaves: ["party.team"] },
    { match: "人工生命體", leaves: ["party.homun"] },
    { match: "寵物", leaves: ["party.pet"] },
    { match: "自動配點", leaves: ["other.stats"] },
    { match: "自動切換配置檔", leaves: ["other.profileSwitch"] },
  ];

  const LEAF_ITEMS = [];
  for (const sec of SECTION_DEFS) {
    if (Array.isArray(sec.children) && sec.children.length) {
      for (const child of sec.children) {
        LEAF_ITEMS.push({ id: child.id, parentId: sec.id, label: child.label, keys: child.keys });
      }
    } else {
      LEAF_ITEMS.push({ id: sec.id, parentId: sec.id, label: sec.label, keys: sec.keys });
    }
  }
  const LEAF_BY_ID = new Map(LEAF_ITEMS.map((item) => [item.id, item]));

  // =========================================================================
  // Pure Helpers (also unit-tested under Node)
  // =========================================================================

  function cloneJson(value) {
    if (typeof structuredClone === "function") return structuredClone(value);
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  }

  function stableStringify(value) {
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) return "[" + value.map(stableStringify).join(",") + "]";
    const keys = Object.keys(value).sort();
    return "{" + keys.map((k) => JSON.stringify(k) + ":" + stableStringify(value[k])).join(",") + "}";
  }

  function uniqueIds(list, max = 5000) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const raw of list) {
      const n = Number(raw);
      if (!Number.isInteger(n) || n <= 0 || seen.has(n)) continue;
      seen.add(n);
      out.push(n);
      if (out.length >= max) break;
    }
    return out;
  }

  function mergeSelectedKeys(targetConfig, sourceConfig, selectedLeafIds) {
    const next = cloneJson(targetConfig && typeof targetConfig === "object" ? targetConfig : {});
    const src = sourceConfig && typeof sourceConfig === "object" ? sourceConfig : {};
    const keysToCopy = new Set();
    for (const leafId of selectedLeafIds) {
      const leaf = LEAF_BY_ID.get(leafId);
      if (!leaf) continue;
      for (const k of leaf.keys) keysToCopy.add(k);
    }
    for (const key of keysToCopy) {
      if (Object.prototype.hasOwnProperty.call(src, key) && src[key] !== undefined) {
        next[key] = cloneJson(src[key]);
      } else {
        delete next[key];
      }
    }
    return next;
  }

  function resolveConfigTarget(snapshot, target) {
    if (target === "current") {
      return { isCurrent: true, profileName: "", config: cloneJson(snapshot?.config || {}) };
    }
    const profileName = String(target || "").replace(/^profile:/, "");
    const profile = snapshot?.profiles?.find((item) => item.name === profileName);
    if (!profile) throw new Error(`找不到已存配置「${profileName}」。`);
    return { isCurrent: false, profileName, config: cloneJson(profile.config || {}) };
  }

  function mergeConfigChanges(baseConfig, editedConfig, targetConfig) {
    const base = baseConfig && typeof baseConfig === "object" && !Array.isArray(baseConfig) ? baseConfig : {};
    const edited = editedConfig && typeof editedConfig === "object" && !Array.isArray(editedConfig) ? editedConfig : {};
    const target = targetConfig && typeof targetConfig === "object" && !Array.isArray(targetConfig)
      ? cloneJson(targetConfig)
      : {};

    const mergeValue = (baseValue, editedValue, targetValue) => {
      if (stableStringify(baseValue) === stableStringify(editedValue)) return cloneJson(targetValue);
      if (
        baseValue && editedValue &&
        typeof baseValue === "object" && typeof editedValue === "object" &&
        !Array.isArray(baseValue) && !Array.isArray(editedValue)
      ) {
        const result = targetValue && typeof targetValue === "object" && !Array.isArray(targetValue)
          ? cloneJson(targetValue)
          : {};
        for (const key of new Set([...Object.keys(baseValue), ...Object.keys(editedValue)])) {
          if (!Object.prototype.hasOwnProperty.call(editedValue, key)) {
            delete result[key];
          } else if (!Object.prototype.hasOwnProperty.call(baseValue, key)) {
            result[key] = cloneJson(editedValue[key]);
          } else {
            result[key] = mergeValue(baseValue[key], editedValue[key], result[key]);
          }
        }
        return result;
      }
      return cloneJson(editedValue);
    };

    for (const key of new Set([...Object.keys(base), ...Object.keys(edited)])) {
      if (!Object.prototype.hasOwnProperty.call(edited, key)) {
        delete target[key];
      } else if (!Object.prototype.hasOwnProperty.call(base, key)) {
        target[key] = cloneJson(edited[key]);
      } else {
        target[key] = mergeValue(base[key], edited[key], target[key]);
      }
    }
    return target;
  }

  function buildFullConfigSaveCommands(snapshot, target, baseConfig, editedConfig) {
    const resolved = resolveConfigTarget(snapshot, target);
    const targetConfig = resolved.isCurrent
      ? snapshot.config
      : snapshot.profiles.find((item) => item.name === resolved.profileName)?.config;
    const config = mergeConfigChanges(baseConfig, editedConfig, targetConfig);
    if (resolved.isCurrent) return [{ type: "updateConfig", config }];

    const commands = [{ type: "profileSave", name: resolved.profileName, config }];
    if (snapshot.activeProfile === resolved.profileName) {
      commands.push({ type: "updateConfig", config });
    }
    return commands;
  }

  function detectChangedLeafIds(currentConfig, baselineConfig) {
    const cur = currentConfig && typeof currentConfig === "object" ? currentConfig : {};
    const base = baselineConfig && typeof baselineConfig === "object" ? baselineConfig : {};
    const changed = [];
    for (const leaf of LEAF_ITEMS) {
      const differs = leaf.keys.some((key) => stableStringify(cur[key]) !== stableStringify(base[key]));
      if (differs) changed.push(leaf.id);
    }
    return changed;
  }

  function compareProfileName(a, b) {
    const na = String(a?.name ?? a ?? "");
    const nb = String(b?.name ?? b ?? "");
    const numA = /^\d+$/.test(na) ? Number(na) : null;
    const numB = /^\d+$/.test(nb) ? Number(nb) : null;
    if (numA !== null && numB !== null) return numA - numB;
    if (numA !== null) return -1;
    if (numB !== null) return 1;
    return na.localeCompare(nb, "zh-Hant");
  }

  function resolveLegendEntry(legendText) {
    const clean = String(legendText || "").replace(/^[▶▼]\s*/, "").trim();
    return LEGEND_TO_LEAVES.find((entry) => clean.includes(entry.match)) || null;
  }

  function resolveLegendLeaves(legendText) {
    return resolveLegendEntry(legendText)?.leaves ?? null;
  }

  // Ensure a dedicated single-map MapOverride entry exists for mapId without mutating other maps sharing an entry.
  function ensureSingleMapOverride(config, mapId) {
    const list = Array.isArray(config.mapOverrides) ? config.mapOverrides : [];
    const exactIdx = list.findIndex((o) => Array.isArray(o.maps) && o.maps.length === 1 && o.maps[0] === mapId);
    if (exactIdx >= 0) return list[exactIdx];

    // If mapId is inside a multi-map entry, split it off cleanly so editing mapId doesn't unexpectedly change sibling maps.
    const sharedIdx = list.findIndex((o) => Array.isArray(o.maps) && o.maps.includes(mapId));
    if (sharedIdx >= 0) {
      if (list.length >= MAP_OVERRIDES_MAX) {
        throw new Error(`依地圖另外設定已達 ${MAP_OVERRIDES_MAX} 組上限；請先在遊戲中合併或刪除一組。`);
      }
      const shared = list[sharedIdx];
      shared.maps = shared.maps.filter((m) => m !== mapId);
      const splitEntry = cloneJson(shared);
      splitEntry.maps = [mapId];
      if (!shared.maps.length) {
        list.splice(sharedIdx, 1, splitEntry);
      } else {
        list.splice(sharedIdx + 1, 0, splitEntry);
      }
      config.mapOverrides = list;
      return splitEntry;
    }

    if (list.length >= MAP_OVERRIDES_MAX) {
      throw new Error(`依地圖另外設定已達 ${MAP_OVERRIDES_MAX} 組上限；請先在遊戲中刪除一組。`);
    }
    const created = { maps: [mapId] };
    list.push(created);
    config.mapOverrides = list;
    return created;
  }

  function findMapOverride(config, mapId) {
    if (!mapId || !Array.isArray(config?.mapOverrides)) return null;
    return config.mapOverrides.find((o) => Array.isArray(o.maps) && o.maps.includes(mapId)) || null;
  }

  function cleanupEmptyMapOverrides(config) {
    if (!Array.isArray(config.mapOverrides)) return;
    config.mapOverrides = config.mapOverrides.filter((o) => {
      if (!o || !Array.isArray(o.maps) || !o.maps.length) return false;
      const hasLoot = Boolean(o.lootFilter);
      const hasPrio = Boolean(o.lootPriority && (o.lootPriority.rare || o.lootPriority.items?.length));
      const hasRare = Array.isArray(o.rarePickup) && o.rarePickup.length > 0;
      const hasMob = Array.isArray(o.monsterRules) && o.monsterRules.length > 0;
      return hasLoot || hasPrio || hasRare || hasMob;
    });
    if (!config.mapOverrides.length) delete config.mapOverrides;
  }

  /**
   * Apply a bulk loot action to `itemIds` on `config` (mutates cloned config and returns summary).
   * action: "storage" | "sell" | "rarePickup" | "priority" | "skip" | "clear"
   * scopeMapId: "" for global, or a mapId for mapOverrides (note: storage/sell are always global in ro-idle.app).
   */
  function applyBulkLootAction(config, itemIds, action, scopeMapId = "") {
    const ids = uniqueIds(itemIds);
    if (!ids.length) return { changed: 0, note: "" };
    const idSet = new Set(ids);
    let note = "";

    if (action === "storage") {
      if (!config.autoStorage || typeof config.autoStorage !== "object") {
        config.autoStorage = { enabled: true, abovePercent: 50, items: [] };
      }
      config.autoStorage.enabled = true;
      config.autoStorage.items = uniqueIds([...(config.autoStorage.items || []), ...ids]);
      // Avoid conflict with autoSell
      config.autoSell = uniqueIds((config.autoSell || []).filter((id) => !idSet.has(id)));
      return { changed: ids.length, note: "已加入自動存倉並從自動販賣移出" };
    }

    if (action === "sell") {
      config.autoSell = uniqueIds([...(config.autoSell || []), ...ids]);
      if (config.autoStorage && Array.isArray(config.autoStorage.items)) {
        config.autoStorage.items = uniqueIds(config.autoStorage.items.filter((id) => !idSet.has(id)));
      }
      return { changed: ids.length, note: "已加入自動販賣並從自動存倉移出" };
    }

    // Map-scoped or global pickup fields: rarePickup, lootPriority, lootFilter
    const target = scopeMapId ? ensureSingleMapOverride(config, scopeMapId) : config;
    const pickMax = scopeMapId ? OVERRIDE_PICK_MAX : 200;
    const lootMax = scopeMapId ? OVERRIDE_LOOT_MAX : 500;

    if (action === "rarePickup") {
      const merged = uniqueIds([...(target.rarePickup || []), ...ids], pickMax);
      target.rarePickup = merged;
      // Ensure they are not blocked by lootFilter "except"
      if (target.lootFilter?.mode === "except") {
        target.lootFilter.items = uniqueIds((target.lootFilter.items || []).filter((id) => !idSet.has(id)), lootMax);
      }
      if (ids.length > pickMax || (target.rarePickup.length === pickMax && ids.some((id) => !merged.includes(id)))) {
        note = `已達${scopeMapId ? "單圖" : "全域"}必撿上限 ${pickMax} 項，已依目前排序優先保留前 ${pickMax} 項。`;
      }
      return { changed: merged.length, note };
    }

    if (action === "priority") {
      const prev = target.lootPriority && typeof target.lootPriority === "object" ? target.lootPriority : { items: [] };
      const merged = uniqueIds([...(prev.items || []), ...ids], pickMax);
      target.lootPriority = { ...(prev.rare ? { rare: true } : {}), items: merged };
      if (ids.length > pickMax) {
        note = `已達優先撿取上限 ${pickMax} 項，已依目前排序保留前 ${pickMax} 項。`;
      }
      return { changed: merged.length, note };
    }

    if (action === "skip") {
      const curFilter = target.lootFilter && typeof target.lootFilter === "object"
        ? target.lootFilter
        : { mode: "except", items: [] };
      if (curFilter.mode === "only") {
        curFilter.items = uniqueIds((curFilter.items || []).filter((id) => !idSet.has(id)), lootMax);
      } else {
        curFilter.mode = "except";
        curFilter.items = uniqueIds([...(curFilter.items || []), ...ids], lootMax);
      }
      target.lootFilter = curFilter;
      // Remove from rarePickup & lootPriority so it truly skips
      if (Array.isArray(target.rarePickup)) {
        target.rarePickup = target.rarePickup.filter((id) => !idSet.has(id));
      }
      if (target.lootPriority && Array.isArray(target.lootPriority.items)) {
        target.lootPriority.items = target.lootPriority.items.filter((id) => !idSet.has(id));
      }
      return { changed: ids.length, note };
    }

    if (action === "clear") {
      if (config.autoStorage && Array.isArray(config.autoStorage.items)) {
        config.autoStorage.items = config.autoStorage.items.filter((id) => !idSet.has(id));
      }
      if (Array.isArray(config.autoSell)) {
        config.autoSell = config.autoSell.filter((id) => !idSet.has(id));
      }
      if (Array.isArray(target.rarePickup)) {
        target.rarePickup = target.rarePickup.filter((id) => !idSet.has(id));
        if (scopeMapId && !target.rarePickup.length) delete target.rarePickup;
      }
      if (target.lootPriority && Array.isArray(target.lootPriority.items)) {
        target.lootPriority.items = target.lootPriority.items.filter((id) => !idSet.has(id));
        if (scopeMapId && !target.lootPriority.items.length && !target.lootPriority.rare) delete target.lootPriority;
      }
      if (target.lootFilter && Array.isArray(target.lootFilter.items)) {
        target.lootFilter.items = target.lootFilter.items.filter((id) => !idSet.has(id));
        if (scopeMapId && target.lootFilter.mode === "except" && !target.lootFilter.items.length && !target.lootFilter.skipRare) {
          delete target.lootFilter;
        }
      }
      if (scopeMapId) cleanupEmptyMapOverrides(config);
      return { changed: ids.length, note };
    }

    return { changed: 0, note: "" };
  }

  function upsertMonsterRule(config, monsterId, patch, scopeMapId = "") {
    const id = Number(monsterId);
    if (!Number.isInteger(id) || id <= 0) return;
    const target = scopeMapId ? ensureSingleMapOverride(config, scopeMapId) : config;
    const maxRows = scopeMapId ? OVERRIDE_MONSTERS_MAX : MONSTER_RULES_MAX;
    const rows = Array.isArray(target.monsterRules) ? [...target.monsterRules] : [];
    const idx = rows.findIndex((r) => Number(r.monsterId) === id);

    if (patch === null) {
      if (idx >= 0) rows.splice(idx, 1);
      target.monsterRules = rows;
      if (scopeMapId) {
        if (!rows.length) delete target.monsterRules;
        cleanupEmptyMapOverrides(config);
      }
      return;
    }

    const base = idx >= 0 ? { ...rows[idx] } : { monsterId: id, action: "attack" };
    const next = { ...base, ...patch, monsterId: id };
    for (const k of Object.keys(next)) {
      if (next[k] === undefined || next[k] === "" || (k === "weight" && Number(next[k]) === 1)) {
        delete next[k];
      }
    }
    if (idx >= 0) rows[idx] = next;
    else if (rows.length < maxRows) rows.push(next);

    target.monsterRules = rows;
    if (!scopeMapId) {
      if (config.targets && Array.isArray(config.targets.blacklist)) config.targets.blacklist = [];
      if (config.escape && Array.isArray(config.escape.dangerMonsters)) config.escape.dangerMonsters = [];
    }
  }

  // =========================================================================
  // Catalog Loader (Cached in localStorage for 24h)
  // =========================================================================

  let catalogPromise = null;

  function gmFetchText(url) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest === "function") {
        GM_xmlhttpRequest({
          method: "GET",
          url,
          timeout: 15000,
          onload: (res) => {
            if (res.status >= 200 && res.status < 300 && res.responseText) resolve(res.responseText);
            else reject(new Error(`HTTP ${res.status}`));
          },
          onerror: () => reject(new Error("Network error")),
          ontimeout: () => reject(new Error("Timeout")),
        });
        return;
      }
      fetch(url)
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then(resolve, reject);
    });
  }

  function compareVersions(left, right) {
    const a = String(left || "0").split(".").map((part) => Number(part) || 0);
    const b = String(right || "0").split(".").map((part) => Number(part) || 0);
    for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
      if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0);
    }
    return 0;
  }

  function getInstalledScriptVersion() {
    try {
      const installed = typeof GM_info !== "undefined" ? GM_info?.script?.version : "";
      if (installed) return String(installed);
    } catch {
      // Fall back to the packaged @version when GM_info is unavailable.
    }
    return SCRIPT_VERSION;
  }

  function showUpdateNotice(currentVersion, latestVersion) {
    if (document.getElementById(UPDATE_NOTICE_ID)) return;
    const notice = createEl("div", { id: UPDATE_NOTICE_ID, class: "xp-window" }, [
      createEl("span", { class: "rbs-update-text" }, [
        `配置強化助手有新版 ${latestVersion}（目前 ${currentVersion}）。`,
      ]),
      createEl("button", {
        type: "button",
        class: "xp-btn primary",
        onClick: () => window.open(SCRIPT_UPDATE_URL, "_blank"),
      }, ["立即更新"]),
      createEl("button", {
        type: "button",
        class: "xp-btn",
        onClick: () => notice.remove(),
      }, ["稍後"]),
    ]);
    document.body.appendChild(notice);
  }

  let updateCheckStarted = false;
  async function checkForScriptUpdate() {
    if (updateCheckStarted) return;
    updateCheckStarted = true;
    const currentVersion = getInstalledScriptVersion();
    try {
      const source = await gmFetchText(`${SCRIPT_UPDATE_URL}?check=${Date.now()}`);
      const latestVersion = source.match(/^\/\/\s*@version\s+([^\s]+)\s*$/m)?.[1];
      if (latestVersion && compareVersions(latestVersion, currentVersion) > 0) {
        showUpdateNotice(currentVersion, latestVersion);
      }
    } catch {
      // Update checks must never block or disturb the game.
    }
  }

  function hydrateCatalog(raw) {
    const mapsById = new Map();
    const mapsList = [];
    for (const [id, name, monsterIds] of raw.maps || []) {
      const m = { id, name, monsterIds };
      mapsById.set(id, m);
      mapsList.push(m);
    }
    const monstersById = new Map();
    for (const [idStr, arr] of Object.entries(raw.monsters || {})) {
      const id = Number(idStr);
      const [name, lv, boss, aggro, element, race, size, drops] = arr;
      monstersById.set(id, { id, name, lv, boss, aggro: Boolean(aggro), element, race, size, drops: drops || [] });
    }
    const itemsById = new Map();
    const itemsList = [];
    for (const [idStr, arr] of Object.entries(raw.items || {})) {
      const id = Number(idStr);
      const [name, category, sell, weight] = arr;
      const item = { id, name, category, sell, weight };
      itemsById.set(id, item);
      itemsList.push(item);
    }
    return { mapsById, mapsList, monstersById, itemsById, itemsList };
  }

  async function ensureCatalog() {
    if (catalogPromise) return catalogPromise;
    catalogPromise = (async () => {
      try {
        const cached = JSON.parse(localStorage.getItem(CATALOG_CACHE_KEY) || "null");
        if (cached && cached.savedAt && Date.now() - cached.savedAt < CATALOG_TTL_MS && cached.data?.items) {
          return hydrateCatalog(cached.data);
        }
      } catch {
        // ignore cache error
      }
      let lastErr = null;
      for (const url of CATALOG_URLS) {
        try {
          const text = await gmFetchText(url);
          const data = JSON.parse(text);
          if (data && data.items && data.maps) {
            try {
              localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), data }));
            } catch {
              // ignore storage quota
            }
            return hydrateCatalog(data);
          }
        } catch (err) {
          lastErr = err;
        }
      }
      catalogPromise = null;
      throw lastErr || new Error("無法載入掉落物與怪物目錄。");
    })();
    return catalogPromise;
  }

  function getDropsForMap(catalog, mapId) {
    const map = catalog?.mapsById.get(mapId);
    if (!map) return [];
    const byItem = new Map();
    for (const mid of map.monsterIds) {
      const m = catalog.monstersById.get(mid);
      if (!m) continue;
      for (const [itemId, rate, tag] of m.drops) {
        const item = catalog.itemsById.get(itemId);
        if (!item) continue;
        const prev = byItem.get(itemId);
        if (!prev) {
          byItem.set(itemId, { ...item, maxRate: rate, sources: [m.name], isCard: tag === 1, isMvpDrop: tag === 2 });
        } else {
          if (rate > prev.maxRate) prev.maxRate = rate;
          if (!prev.sources.includes(m.name)) prev.sources.push(m.name);
          if (tag === 1) prev.isCard = true;
          if (tag === 2) prev.isMvpDrop = true;
        }
      }
    }
    return [...byItem.values()];
  }

  function getDropsForMaps(catalog, mapIds) {
    const byItem = new Map();
    for (const mapId of [...new Set(mapIds || [])]) {
      const map = catalog?.mapsById.get(mapId);
      for (const item of getDropsForMap(catalog, mapId)) {
        const prev = byItem.get(item.id);
        const mapName = map?.name || mapId;
        if (!prev) {
          byItem.set(item.id, { ...item, sources: item.sources.map((name) => `${mapName}／${name}`) });
        } else {
          prev.maxRate = Math.max(prev.maxRate || 0, item.maxRate || 0);
          prev.isCard ||= item.isCard;
          prev.isMvpDrop ||= item.isMvpDrop;
          for (const name of item.sources) {
            const source = `${mapName}／${name}`;
            if (!prev.sources.includes(source)) prev.sources.push(source);
          }
        }
      }
    }
    return [...byItem.values()];
  }

  function applyRotationLootPriority(config, catalog, mapIds) {
    const next = cloneJson(config && typeof config === "object" ? config : {});
    const uniqueMapIds = [...new Set((mapIds || []).filter(Boolean))];
    let totalDrops = 0;
    let rareDrops = 0;
    let truncatedMaps = 0;
    let truncatedRareMaps = 0;
    for (const mapId of uniqueMapIds) {
      const drops = getDropsForMap(catalog, mapId)
        .sort((a, b) => (b.maxRate || 0) - (a.maxRate || 0) || a.id - b.id);
      totalDrops += drops.length;
      const result = applyBulkLootAction(next, drops.map((item) => item.id), "priority", mapId);
      if (result.note) truncatedMaps += 1;
      const rare = drops.filter((item) => item.isCard || item.isMvpDrop || (item.maxRate > 0 && item.maxRate <= 10));
      rareDrops += rare.length;
      const rareResult = applyBulkLootAction(next, rare.map((item) => item.id), "rarePickup", mapId);
      if (rareResult.note) truncatedRareMaps += 1;
    }
    return { config: next, mapCount: uniqueMapIds.length, totalDrops, rareDrops, truncatedMaps, truncatedRareMaps };
  }

  // =========================================================================
  // ro-idle.app Same-Origin API Helpers
  // =========================================================================

  const pageFetch = (...args) =>
    typeof unsafeWindow !== "undefined" && typeof unsafeWindow.fetch === "function"
      ? unsafeWindow.fetch(...args)
      : fetch(...args);

  async function fetchCharacters() {
    const res = await pageFetch("/api/characters", { credentials: "same-origin" });
    if (!res.ok) throw new Error(`讀取角色列表失敗（HTTP ${res.status}），請先登入遊戲。`);
    const data = await res.json();
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.characters)) return data.characters;
    return [];
  }

  async function fetchCharacterSnapshot(charId) {
    const res = await pageFetch(`/api/characters/${encodeURIComponent(charId)}?deferCatchup=1`, {
      credentials: "same-origin",
    });
    if (!res.ok) throw new Error(`讀取角色設定失敗（HTTP ${res.status}）。`);
    const payload = await res.json();
    const snapshot = payload?.snapshot;
    if (!snapshot || typeof snapshot !== "object" || !snapshot.character) {
      throw new Error("伺服器未回傳有效的角色快照。");
    }
    return {
      character: snapshot.character,
      config: snapshot.config && typeof snapshot.config === "object" ? snapshot.config : {},
      profiles: Array.isArray(snapshot.profiles) ? [...snapshot.profiles].sort(compareProfileName) : [],
      activeProfile: snapshot.activeProfile ?? null,
    };
  }

  async function sendCharacterCommand(charId, command) {
    const retryableCodes = new Set(["BUSY_CATCHING_UP", "SERVER_BUSY", "RATE_LIMITED", "REVISION_CONFLICT"]);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const commandId =
        globalThis.crypto && typeof globalThis.crypto.randomUUID === "function"
          ? globalThis.crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      try {
        const res = await pageFetch(`/api/characters/${encodeURIComponent(charId)}/commands`, {
          method: "POST",
          credentials: "same-origin",
          headers: { "content-type": "application/json", "x-ro-client": "1" },
          body: JSON.stringify({ commandId, command }),
        });
        const text = await res.text();
        let body = {};
        try { body = text ? JSON.parse(text) : {}; } catch { body = {}; }
        if (res.ok) return { ok: true };
        const code = body?.error?.code || `HTTP_${res.status}`;
        const msg = body?.error?.message || `伺服器拒絕請求（HTTP ${res.status}）`;
        if (attempt < 3 && (retryableCodes.has(code) || [429, 502, 503, 504].includes(res.status))) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          continue;
        }
        return { ok: false, error: msg };
      } catch (err) {
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          continue;
        }
        return { ok: false, error: err?.message || String(err) };
      }
    }
    return { ok: false, error: "伺服器忙碌，重試後仍未成功。" };
  }

  function findNativeApplyButton() {
    const btns = document.querySelectorAll("button.xp-btn");
    for (const btn of btns) {
      if (btn.textContent?.trim() === "套用設定") return btn;
    }
    return null;
  }

  function isNativeDraftDirty() {
    const btn = findNativeApplyButton();
    return Boolean(btn && !btn.disabled);
  }

  async function flushNativeDraftIfDirty() {
    const btn = findNativeApplyButton();
    if (!btn || btn.disabled) return false;
    btn.click();
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 120));
      if (btn.disabled) return true;
    }
    return true;
  }

  function detectEditingCharId(characters) {
    if (!characters.length) return "";
    const altSel = document.querySelector('select[aria-label="編輯哪隻角色的掛機設定"]');
    if (altSel && altSel.value) {
      const hit = characters.find((c) => String(c.id) === String(altSel.value));
      if (hit) return String(hit.id);
    }
    const urlMatch = location.href.match(/[?&]char(?:Id)?=([^&#]+)/i) || location.pathname.match(/\/characters\/([^/]+)/i);
    if (urlMatch) {
      const hit = characters.find((c) => String(c.id) === decodeURIComponent(urlMatch[1]));
      if (hit) return String(hit.id);
    }
    const bodyText = document.body?.innerText?.slice(0, 4000) || "";
    const byName = characters.find((c) => c.name && bodyText.includes(c.name));
    if (byName) return String(byName.id);
    return String(characters[0].id);
  }

  function loadBackup(charId) {
    try {
      const raw = localStorage.getItem(BACKUP_KEY_PREFIX + charId);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && Array.isArray(parsed.profiles) && parsed.profiles.length ? parsed : null;
    } catch {
      return null;
    }
  }

  function saveBackup(charId, profilesSnapshot) {
    try {
      localStorage.setItem(
        BACKUP_KEY_PREFIX + charId,
        JSON.stringify({
          savedAt: Date.now(),
          profiles: profilesSnapshot.map((p) => ({ name: p.name, config: cloneJson(p.config) })),
        })
      );
    } catch {
      // ignore
    }
  }

  // =========================================================================
  // 100% Native RO Theme Styles
  // =========================================================================

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      .rbs-legend-link {
        margin-left: 8px;
        padding: 0 3px;
        border: 0;
        background: transparent;
        color: var(--select, #4f72c4);
        font-family: inherit;
        font-size: 11px;
        font-weight: normal;
        line-height: 1.2;
        cursor: pointer;
        opacity: 0.85;
      }
      .rbs-legend-link:hover { opacity: 1; text-decoration: underline; }
      #${BACKDROP_ID} {
        position: fixed;
        inset: 0;
        z-index: 99995;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 10px;
        background: rgba(0, 0, 0, 0.36);
        font-family: var(--ui-font, inherit);
        font-size: 12px;
        color: var(--text);
      }
      #${BACKDROP_ID}[hidden] { display: none; }
      .rbs-win {
        width: min(860px, 100%);
        max-height: min(90vh, 840px);
        display: flex;
        flex-direction: column;
      }
      .rbs-tabs {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        padding: 6px 10px 4px;
        background: var(--face-2);
        border-bottom: 1px solid var(--edge-mid);
      }
      .rbs-body {
        padding: 8px 10px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 8px;
        background: var(--face);
        color: var(--text);
        flex: 1 1 auto;
        min-height: 0;
      }
      .rbs-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
      .rbs-between { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; }
      .rbs-grid { display: grid; grid-template-columns: 1.25fr 1fr; gap: 8px; }
      @media (max-width: 680px) { .rbs-grid { grid-template-columns: 1fr; } }
      .rbs-config-list { display: flex; flex-direction: column; gap: 7px; }
      .rbs-config-group { min-width: 0; }
      .rbs-config-row { display: grid; grid-template-columns: minmax(120px, 0.8fr) minmax(220px, 2fr); align-items: start; gap: 7px; margin: 5px 0; }
      .rbs-config-row > label { padding-top: 4px; overflow-wrap: anywhere; }
      .rbs-config-json { width: 100%; min-height: 54px; resize: vertical; font-family: var(--mono-font, monospace); font-size: 11px; }
      .rbs-config-input { width: 100%; min-width: 0; }
      @media (max-width: 560px) { .rbs-config-row { grid-template-columns: 1fr; gap: 2px; } .rbs-config-row > label { padding-top: 0; } }
      .rbs-scroll {
        max-height: 290px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 4px;
      }
      .rbs-table-scroll {
        max-height: 310px;
        overflow: auto;
        padding: 0;
      }
      .rbs-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 12px;
      }
      .rbs-table th, .rbs-table td {
        padding: 4px 6px;
        border-bottom: 1px solid var(--edge-mid);
        text-align: left;
        vertical-align: middle;
      }
      .rbs-table thead th {
        position: sticky;
        top: 0;
        z-index: 1;
        background: var(--face-2);
        color: var(--title-text, var(--text));
        font-weight: bold;
      }
      .rbs-table tr:hover td { background: var(--face-2); }
      .rbs-sec-item {
        padding: 4px 6px;
        border: 1px solid var(--edge-mid);
        border-radius: 3px;
        background: var(--face);
      }
      .rbs-children {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 3px 8px;
        margin-top: 4px;
        padding: 4px 0 1px 18px;
        border-top: 1px dotted var(--edge-mid);
      }
      .rbs-check {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        cursor: pointer;
        user-select: none;
        color: var(--text);
      }
      .rbs-check input { margin: 0; cursor: pointer; }
      .rbs-tag {
        display: inline-block;
        padding: 0 5px;
        border-radius: 3px;
        font-size: 11px;
        background: var(--select-soft);
        color: var(--title-text, var(--text));
        border: 1px solid var(--edge-mid);
      }
      .rbs-tag-warn { color: var(--accent, #c26a00); border-color: var(--accent, #c26a00); background: var(--face-2); }
      .rbs-tag-danger { color: var(--danger, #d0281c); border-color: var(--danger, #d0281c); background: var(--face-2); font-weight: bold; }
      .rbs-profile-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 4px 6px;
        border: 1px solid var(--edge-mid);
        border-radius: 3px;
        background: var(--face);
      }
      .rbs-profile-row.is-checked { background: var(--select-soft); border-color: var(--select); }
      .rbs-dim { color: var(--text-dim); font-size: 11px; }
      .rbs-status { padding: 5px 8px; font-size: 12px; color: var(--text); }
      .rbs-status.is-err { color: var(--danger); }
      .rbs-status.is-ok { color: var(--rk-ink, var(--text)); }
      .rbs-foot {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 6px 10px;
        background: var(--face-2);
        border-top: 1px solid var(--edge-mid);
      }
      .rbs-btn-group { display: inline-flex; flex-wrap: wrap; gap: 3px; }
      .rbs-mini-num { width: 46px !important; padding: 1px 4px !important; }
      #${UPDATE_NOTICE_ID} {
        position: fixed;
        top: 8px;
        right: 8px;
        z-index: 99994;
        display: flex;
        align-items: center;
        gap: 7px;
        max-width: min(430px, calc(100vw - 16px));
        padding: 7px 9px;
        color: var(--text);
        background: var(--face);
      }
      #${UPDATE_NOTICE_ID} .rbs-update-text { flex: 1; line-height: 1.4; }
    `;
    document.head.appendChild(style);
  }

  function createEl(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") node.className = v;
      else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k in node) node[k] = v;
      else node.setAttribute(k, String(v));
    }
    for (const child of children) {
      if (child === null || child === undefined || child === false) continue;
      node.append(typeof child === "string" ? document.createTextNode(child) : child);
    }
    return node;
  }

  // =========================================================================
  // Application State
  // =========================================================================

  const state = {
    open: false,
    tab: "loot", // "loot" | "monsters" | "batch" | "config"
    busy: false,
    characters: [],
    charId: "",
    snapshot: null,
    draftConfig: null, // Editable copy for Loot & Monster tabs
    fullConfigTarget: "current",
    fullConfigBase: null,
    fullConfigDraft: null,
    fullConfigErrors: new Map(),
    fullConfigPending: new Map(),
    catalog: null,
    catalogError: "",
    // Batch tab
    selectedLeaves: new Set(),
    selectedProfiles: new Set(),
    diffLeaves: new Set(),
    autoFlushDraft: true,
    applyBackAfterSave: false,
    keepBackup: true,
    triggerLabel: "",
    // Loot tab
    lootScope: "global", // "global" | "map"
    lootMapId: "",
    lootSource: "map", // "map" | "rotation" | "all" | "configured"
    lootCat: "all",
    lootStateFilter: "all", // "all" | "unset" | "storage" | "sell" | "rarePickup" | "priority" | "skip"
    lootSort: "rate", // "rate" | "sell" | "name"
    lootSearch: "",
    // Monster tab
    mobScope: "global", // "global" | "map"
    mobMapId: "",
    mobFilter: "all", // "all" | "boss" | "normal" | "aggro" | "configured"
    mobSearch: "",
    mobShowAllCatalog: false,
    // Save targets for Loot & Monster tabs
    saveTargetProfiles: new Set(),
    statusText: "準備就緒。",
    statusKind: "",
  };

  let backdropEl = null;
  let renderedTab = "";
  let scrollRestoreToken = 0;

  function setStatus(text, kind = "") {
    state.statusText = text;
    state.statusKind = kind;
    const el = backdropEl?.querySelector(".rbs-status");
    if (el) {
      el.textContent = text;
      el.className = `xp-sunken rbs-status${kind ? ` is-${kind}` : ""}`;
    }
  }

  function openModal({ tab = "batch", preselectLeaves = null, triggerLabel = "" } = {}) {
    state.open = true;
    state.tab = tab;
    state.triggerLabel = triggerLabel;
    if (Array.isArray(preselectLeaves) && preselectLeaves.length) {
      state.selectedLeaves = new Set(preselectLeaves);
    }
    renderModal();
    loadAllData("", Boolean(preselectLeaves && preselectLeaves.length));
  }

  async function loadAllData(preferredCharId = "", keepPresetSelection = false) {
    state.busy = true;
    renderModal();
    setStatus("正在讀取角色設定與掉落物目錄…");
    try {
      const [chars, catalog] = await Promise.all([
        fetchCharacters(),
        state.catalog ? Promise.resolve(state.catalog) : ensureCatalog().catch((e) => { state.catalogError = e.message; return null; }),
      ]);
      state.characters = chars;
      if (catalog) {
        state.catalog = catalog;
        state.catalogError = "";
      }
      if (!chars.length) {
        state.snapshot = null;
        state.draftConfig = null;
        setStatus("找不到角色資料，請確認已在 ro-idle.app 登入。", "err");
        return;
      }
      const nextId =
        (preferredCharId && chars.some((c) => String(c.id) === String(preferredCharId)) && String(preferredCharId)) ||
        detectEditingCharId(chars);
      state.charId = nextId;
      const snap = await fetchCharacterSnapshot(nextId);
      state.snapshot = snap;
      state.draftConfig = cloneJson(snap.config);
      try {
        const selected = resolveConfigTarget(snap, state.fullConfigTarget);
        state.fullConfigBase = cloneJson(selected.config);
        state.fullConfigDraft = cloneJson(selected.config);
      } catch {
        state.fullConfigTarget = "current";
        state.fullConfigBase = cloneJson(snap.config);
        state.fullConfigDraft = cloneJson(snap.config);
      }
      state.fullConfigErrors.clear();
      state.fullConfigPending.clear();

      const defaultMap = snap.config?.lockMap || (state.catalog?.mapsList[0]?.id ?? "");
      if (!state.lootMapId || (state.catalog && !state.catalog.mapsById.has(state.lootMapId))) {
        state.lootMapId = defaultMap;
      }
      if (!state.mobMapId || (state.catalog && !state.catalog.mapsById.has(state.mobMapId))) {
        state.mobMapId = defaultMap;
      }

      const baseline =
        (snap.activeProfile && snap.profiles.find((p) => p.name === snap.activeProfile)) ||
        snap.profiles.find((p) => p.name === "01") ||
        snap.profiles[0] ||
        null;
      const changed = baseline ? detectChangedLeafIds(snap.config, baseline.config) : [];
      state.diffLeaves = new Set(changed);
      if (!keepPresetSelection && changed.length && state.selectedLeaves.size === 0) {
        state.selectedLeaves = new Set(changed);
      }

      const validNames = new Set(snap.profiles.map((p) => p.name));
      state.selectedProfiles = new Set([...state.selectedProfiles].filter((n) => validNames.has(n)));
      state.saveTargetProfiles = new Set([...state.saveTargetProfiles].filter((n) => validNames.has(n)));

      setStatus(
        `已讀取「${snap.character.name}」（目前地圖：${defaultMap || "未設定"}，共 ${snap.profiles.length} 份已存配置）。`,
        "ok"
      );
    } catch (err) {
      setStatus(err?.message || String(err), "err");
    } finally {
      state.busy = false;
      renderModal();
    }
  }

  function getRelatedMapIds(config) {
    const ids = [];
    if (config?.lockMap) ids.push(config.lockMap);
    for (const m of config?.mapRotation?.maps || []) {
      const id = typeof m === "string" ? m : m?.mapId;
      if (id && !ids.includes(id)) ids.push(id);
    }
    for (const ov of config?.mapOverrides || []) {
      for (const id of ov?.maps || []) {
        if (id && !ids.includes(id)) ids.push(id);
      }
    }
    return ids;
  }

  function buildMapSelect(value, onChange) {
    const maps = state.catalog?.mapsList || [];
    const related = getRelatedMapIds(state.draftConfig);
    const relatedSet = new Set(related);
    const relatedOpts = related
      .map((id) => state.catalog?.mapsById.get(id))
      .filter(Boolean)
      .map((m) => createEl("option", { value: m.id, selected: m.id === value }, [`★ ${m.name} (${m.id})`]));
    const otherOpts = maps
      .filter((m) => !relatedSet.has(m.id))
      .map((m) => createEl("option", { value: m.id, selected: m.id === value }, [`${m.name} (${m.id})`]));
    return createEl(
      "select",
      { class: "xp-input", disabled: state.busy || !maps.length, onChange: (e) => onChange(e.target.value) },
      [
        relatedOpts.length ? createEl("optgroup", { label: "角色相關地圖" }, relatedOpts) : null,
        createEl("optgroup", { label: "全部掛機地圖" }, otherOpts),
      ]
    );
  }

  // =========================================================================
  // Save Actions (Live Character + Multi-Profile Sync)
  // =========================================================================

  async function saveDraftToCurrentAndProfiles(leafIdsForProfiles) {
    if (state.busy || !state.draftConfig || !state.charId) return;
    state.busy = true;
    renderModal();
    try {
      setStatus("正在套用到目前角色…");
      const liveRes = await sendCharacterCommand(state.charId, {
        type: "updateConfig",
        config: state.draftConfig,
      });
      if (!liveRes.ok) {
        setStatus(`套用到目前角色失敗：${liveRes.error}`, "err");
        return;
      }

      const targetNames = [...state.saveTargetProfiles].sort(compareProfileName);
      if (targetNames.length) {
        const fresh = await fetchCharacterSnapshot(state.charId);
        const targets = targetNames.map((n) => fresh.profiles.find((p) => p.name === n)).filter(Boolean);
        if (state.keepBackup && targets.length) saveBackup(state.charId, targets);
        for (let i = 0; i < targets.length; i += 1) {
          const target = targets[i];
          setStatus(`正在同步寫入配置「${target.name}」（${i + 1}/${targets.length}）…`);
          const merged = mergeSelectedKeys(target.config, state.draftConfig, leafIdsForProfiles);
          const res = await sendCharacterCommand(state.charId, {
            type: "profileSave",
            name: target.name,
            config: merged,
          });
          if (!res.ok) {
            setStatus(`已套用到目前角色，但寫入「${target.name}」失敗：${res.error}`, "err");
            return;
          }
          if (i < targets.length - 1) await new Promise((r) => setTimeout(r, 120));
        }
      }

      const updated = await fetchCharacterSnapshot(state.charId);
      state.snapshot = updated;
      state.draftConfig = cloneJson(updated.config);
      setStatus(
        targetNames.length
          ? `已完成：已套用到目前角色，並同步寫入配置 ${targetNames.join("、")}。`
          : "已完成：已套用到目前角色（重新整理掛機設定頁即可見最新狀態）。",
        "ok"
      );
    } catch (err) {
      setStatus(`儲存失敗：${err?.message || String(err)}`, "err");
    } finally {
      state.busy = false;
      renderModal();
    }
  }

  function setFullConfigDraftField(key, value) {
    if (!state.fullConfigDraft || typeof state.fullConfigDraft !== "object") state.fullConfigDraft = {};
    state.fullConfigDraft[key] = value;
    state.fullConfigErrors.delete(key);
    state.fullConfigPending.delete(key);
  }

  async function executeFullConfigSave() {
    if (state.busy || !state.snapshot || !state.fullConfigDraft || !state.charId) return;
    if (state.fullConfigErrors.size) {
      const [key, message] = state.fullConfigErrors.entries().next().value;
      return setStatus(`「${key}」內容尚未通過 JSON 檢查：${message}`, "err");
    }

    state.busy = true;
    renderModal();
    try {
      setStatus("正在讀取最新配置並合併修改…");
      const fresh = await fetchCharacterSnapshot(state.charId);
      const commands = buildFullConfigSaveCommands(
        fresh,
        state.fullConfigTarget,
        state.fullConfigBase || {},
        state.fullConfigDraft
      );
      if (stableStringify(commands[0].config) === stableStringify(
        state.fullConfigTarget === "current"
          ? fresh.config
          : fresh.profiles.find((item) => item.name === commands[0].name)?.config
      )) {
        state.snapshot = fresh;
        return setStatus("設定沒有變更，未送出儲存。", "ok");
      }

      for (let i = 0; i < commands.length; i += 1) {
        const command = commands[i];
        setStatus(command.type === "profileSave"
          ? `正在儲存配置「${command.name}」…`
          : "正在更新目前角色設定…");
        const result = await sendCharacterCommand(state.charId, command);
        if (!result.ok) {
          const alreadySaved = i > 0;
          return setStatus(
            `${alreadySaved ? "配置已儲存，但" : ""}${command.type === "profileSave" ? `儲存「${command.name}」` : "更新目前角色"}失敗：${result.error}`,
            "err"
          );
        }
      }

      const updated = await fetchCharacterSnapshot(state.charId);
      state.snapshot = updated;
      state.draftConfig = cloneJson(updated.config);
      const selected = resolveConfigTarget(updated, state.fullConfigTarget);
      state.fullConfigBase = cloneJson(selected.config);
      state.fullConfigDraft = cloneJson(selected.config);
      state.fullConfigErrors.clear();
      state.fullConfigPending.clear();
      const profileName = commands[0].name;
      setStatus(
        state.fullConfigTarget === "current"
          ? "已更新目前角色設定。"
          : `已儲存配置「${profileName}」${commands.length > 1 ? "，並同步更新目前啟用中的角色設定" : "；未切換目前使用中的配置"}。`,
        "ok"
      );
    } catch (err) {
      setStatus(`儲存失敗：${err?.message || String(err)}`, "err");
    } finally {
      state.busy = false;
      renderModal();
    }
  }

  async function executeBatchApply() {
    if (state.busy || !state.snapshot) return;
    const leafIds = [...state.selectedLeaves];
    const targetNames = [...state.selectedProfiles].sort(compareProfileName);
    if (!leafIds.length) return setStatus("請先勾選至少 1 個設定區塊。", "err");
    if (!targetNames.length) return setStatus("請先勾選至少 1 份目標配置（例如 01、02、03）。", "err");

    state.busy = true;
    renderModal();
    try {
      if (state.autoFlushDraft && isNativeDraftDirty()) {
        setStatus("先送出畫面上尚未套用的修改…");
        await flushNativeDraftIfDirty();
      }
      setStatus("正在同步最新伺服器設定…");
      const fresh = await fetchCharacterSnapshot(state.charId);
      state.snapshot = fresh;
      const targets = targetNames.map((n) => fresh.profiles.find((p) => p.name === n)).filter(Boolean);
      if (!targets.length) return setStatus("勾選的目標配置已不存在，請重新讀取。", "err");
      if (state.keepBackup) saveBackup(state.charId, targets);

      for (let i = 0; i < targets.length; i += 1) {
        const target = targets[i];
        setStatus(`正在寫入配置「${target.name}」（${i + 1}/${targets.length}）…`);
        const merged = mergeSelectedKeys(target.config, fresh.config, leafIds);
        const res = await sendCharacterCommand(state.charId, { type: "profileSave", name: target.name, config: merged });
        if (!res.ok) return setStatus(`寫入配置「${target.name}」失敗：${res.error}`, "err");
        if (i < targets.length - 1) await new Promise((r) => setTimeout(r, 120));
      }

      if (state.applyBackAfterSave && targets.length) {
        const firstName = targets[0].name;
        setStatus(`正在切回配置「${firstName}」…`);
        const applyRes = await sendCharacterCommand(state.charId, { type: "profileApply", name: firstName });
        if (!applyRes.ok) return setStatus(`已寫入 ${targetNames.join("、")}，但切回「${firstName}」失敗：${applyRes.error}`, "err");
      }

      state.snapshot = await fetchCharacterSnapshot(state.charId);
      state.draftConfig = cloneJson(state.snapshot.config);
      setStatus(
        `已完成：已將 ${leafIds.length} 個細項套用至 ${targetNames.join("、")}${state.applyBackAfterSave ? `，並切回「${targets[0].name}」` : ""}。`,
        "ok"
      );
    } catch (err) {
      setStatus(`批次套用失敗：${err?.message || String(err)}`, "err");
    } finally {
      state.busy = false;
      renderModal();
    }
  }

  async function executeRestoreBackup() {
    if (state.busy || !state.charId) return;
    const backup = loadBackup(state.charId);
    if (!backup) return setStatus("此角色目前沒有可還原的備份。", "err");
    state.busy = true;
    renderModal();
    try {
      for (let i = 0; i < backup.profiles.length; i += 1) {
        const p = backup.profiles[i];
        setStatus(`正在還原配置「${p.name}」（${i + 1}/${backup.profiles.length}）…`);
        const res = await sendCharacterCommand(state.charId, { type: "profileSave", name: p.name, config: p.config });
        if (!res.ok) return setStatus(`還原「${p.name}」失敗：${res.error}`, "err");
        if (i < backup.profiles.length - 1) await new Promise((r) => setTimeout(r, 120));
      }
      state.snapshot = await fetchCharacterSnapshot(state.charId);
      state.draftConfig = cloneJson(state.snapshot.config);
      setStatus(`已還原 ${backup.profiles.map((p) => p.name).join("、")} 至上次套用前。`, "ok");
    } catch (err) {
      setStatus(`還原失敗：${err?.message || String(err)}`, "err");
    } finally {
      state.busy = false;
      renderModal();
    }
  }

  // =========================================================================
  // Tab 1: Enhanced Loot Manager
  // =========================================================================

  function getLootFlags(cfg, scopeMapId) {
    const scopeObj = scopeMapId ? (findMapOverride(cfg, scopeMapId) || {}) : cfg;
    const storageSet = new Set(cfg?.autoStorage?.items || []);
    const sellSet = new Set(cfg?.autoSell || []);
    const rareSet = new Set(scopeObj?.rarePickup || []);
    const prioSet = new Set(scopeObj?.lootPriority?.items || []);
    const filter = scopeObj?.lootFilter;
    const isSkipped = (id) => {
      if (!filter || !Array.isArray(filter.items)) return false;
      return filter.mode === "only" ? !filter.items.includes(id) : filter.items.includes(id);
    };
    return { storageSet, sellSet, rareSet, prioSet, isSkipped, hasMapOverride: Boolean(scopeMapId && findMapOverride(cfg, scopeMapId)) };
  }

  function getFilteredLootItems() {
    const cfg = state.draftConfig;
    const cat = state.catalog;
    if (!cfg || !cat) return [];
    const scopeMapId = state.lootScope === "map" ? state.lootMapId : "";
    const flags = getLootFlags(cfg, scopeMapId);

    let list;
    if (state.lootSource === "map") {
      list = getDropsForMap(cat, state.lootMapId);
    } else if (state.lootSource === "rotation") {
      const rotationMapIds = (cfg?.mapRotation?.maps || [])
        .map((m) => typeof m === "string" ? m : m?.mapId)
        .filter(Boolean);
      list = getDropsForMaps(cat, rotationMapIds);
    } else if (state.lootSource === "configured") {
      const configuredIds = new Set([
        ...flags.storageSet,
        ...flags.sellSet,
        ...flags.rareSet,
        ...flags.prioSet,
        ...((scopeMapId ? findMapOverride(cfg, scopeMapId)?.lootFilter?.items : cfg?.lootFilter?.items) || []),
      ]);
      list = [...configuredIds]
        .map((id) => cat.itemsById.get(id) || { id, name: `#${id}`, category: "", sell: 0, weight: 0 })
        .map((it) => ({ ...it, maxRate: 0, sources: [] }));
    } else {
      list = cat.itemsList.map((it) => ({ ...it, maxRate: 0, sources: [] }));
    }

    const q = state.lootSearch.trim().toLowerCase();
    list = list.filter((it) => {
      if (state.lootCat !== "all" && it.category !== state.lootCat) return false;
      if (q && !it.name.toLowerCase().includes(q) && !String(it.id).includes(q)) return false;
      if (state.lootStateFilter === "storage" && !flags.storageSet.has(it.id)) return false;
      if (state.lootStateFilter === "sell" && !flags.sellSet.has(it.id)) return false;
      if (state.lootStateFilter === "rarePickup" && !flags.rareSet.has(it.id)) return false;
      if (state.lootStateFilter === "priority" && !flags.prioSet.has(it.id)) return false;
      if (state.lootStateFilter === "skip" && !flags.isSkipped(it.id)) return false;
      if (
        state.lootStateFilter === "unset" &&
        (flags.storageSet.has(it.id) || flags.sellSet.has(it.id) || flags.rareSet.has(it.id) || flags.prioSet.has(it.id) || flags.isSkipped(it.id))
      ) {
        return false;
      }
      return true;
    });

    if (state.lootSort === "rate") {
      list.sort((a, b) => (b.maxRate || 0) - (a.maxRate || 0) || (b.sell || 0) - (a.sell || 0) || a.id - b.id);
    } else if (state.lootSort === "sell") {
      list.sort((a, b) => (b.sell || 0) - (a.sell || 0) || a.id - b.id);
    } else {
      list.sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"));
    }
    return list;
  }

  function renderLootTab() {
    const cfg = state.draftConfig;
    if (!cfg) return createEl("div", { class: "rbs-dim" }, ["尚無角色設定資料。"]);
    if (!state.catalog) {
      return createEl("div", { class: "xp-sunken rbs-status is-err" }, [
        state.catalogError ? `掉落物目錄載入失敗：${state.catalogError}` : "正在載入官方掉落物目錄…",
      ]);
    }

    const scopeMapId = state.lootScope === "map" ? state.lootMapId : "";
    const flags = getLootFlags(cfg, scopeMapId);
    const items = getFilteredLootItems();
    const visibleIds = items.map((i) => i.id);
    const displayItems = items.slice(0, 150);

    const runBulk = (action, label) => {
      if (!visibleIds.length) return setStatus("目前篩選結果沒有任何道具。", "err");
      const res = applyBulkLootAction(cfg, visibleIds, action, scopeMapId);
      setStatus(`已對篩選出的 ${visibleIds.length} 項執行「${label}」${res.note ? `（${res.note}）` : ""}。按下方「儲存套用」寫入遊戲。`, "ok");
      renderModal();
    };

    const setRotationDropsPriorityByMap = () => {
      const rotationMapIds = (cfg?.mapRotation?.maps || [])
        .map((m) => typeof m === "string" ? m : m?.mapId)
        .filter(Boolean);
      if (!cfg?.mapRotation?.enabled || !rotationMapIds.length) {
        return setStatus("目前配置沒有啟用巡迴地圖，請先在遊戲設定地圖輪替。", "err");
      }
      try {
        const result = applyRotationLootPriority(cfg, state.catalog, rotationMapIds);
        state.draftConfig = result.config;
        state.lootScope = "map";
        state.lootMapId = rotationMapIds[0];
        state.lootSource = "rotation";
        setStatus(
          `已將 ${result.mapCount} 張巡迴地圖分別納入 mapOverrides：各圖掉落物設為優先撿取，並將卡片、MVP 稀有掉落與掉落率 ≤0.1% 的 ${result.rareDrops} 項設為必撿${result.truncatedMaps ? `；其中 ${result.truncatedMaps} 張的優先撿取超過單圖 50 項上限，已保留掉落率較高的前 50 項` : ""}${result.truncatedRareMaps ? `；另有 ${result.truncatedRareMaps} 張的必撿項目達上限` : ""}。按下方「儲存套用」寫入遊戲。`,
          "ok"
        );
      } catch (err) {
        setStatus(`無法建立巡迴地圖覆寫：${err?.message || String(err)}`, "err");
      }
      renderModal();
    };

    const toggleSingle = (itemId, kind) => {
      const id = Number(itemId);
      if (kind === "storage") {
        if (flags.storageSet.has(id)) {
          cfg.autoStorage.items = (cfg.autoStorage.items || []).filter((x) => x !== id);
        } else {
          applyBulkLootAction(cfg, [id], "storage", scopeMapId);
        }
      } else if (kind === "sell") {
        if (flags.sellSet.has(id)) {
          cfg.autoSell = (cfg.autoSell || []).filter((x) => x !== id);
        } else {
          applyBulkLootAction(cfg, [id], "sell", scopeMapId);
        }
      } else if (kind === "rarePickup") {
        const target = scopeMapId ? ensureSingleMapOverride(cfg, scopeMapId) : cfg;
        if (flags.rareSet.has(id)) {
          target.rarePickup = (target.rarePickup || []).filter((x) => x !== id);
          if (scopeMapId) cleanupEmptyMapOverrides(cfg);
        } else {
          applyBulkLootAction(cfg, [id], "rarePickup", scopeMapId);
        }
      } else if (kind === "priority") {
        const target = scopeMapId ? ensureSingleMapOverride(cfg, scopeMapId) : cfg;
        if (flags.prioSet.has(id)) {
          target.lootPriority.items = (target.lootPriority?.items || []).filter((x) => x !== id);
          if (scopeMapId) cleanupEmptyMapOverrides(cfg);
        } else {
          applyBulkLootAction(cfg, [id], "priority", scopeMapId);
        }
      } else if (kind === "skip") {
        const target = scopeMapId ? ensureSingleMapOverride(cfg, scopeMapId) : cfg;
        if (flags.isSkipped(id)) {
          if (target.lootFilter?.mode === "only") {
            target.lootFilter.items = uniqueIds([...(target.lootFilter.items || []), id], scopeMapId ? OVERRIDE_LOOT_MAX : 500);
          } else if (target.lootFilter) {
            target.lootFilter.items = (target.lootFilter.items || []).filter((x) => x !== id);
          }
          if (scopeMapId) cleanupEmptyMapOverrides(cfg);
        } else {
          applyBulkLootAction(cfg, [id], "skip", scopeMapId);
        }
      }
      renderModal();
    };

    const scopeBar = createEl("fieldset", { class: "xp-group" }, [
      createEl("legend", { class: "legend" }, ["作用範圍與快速篩選"]),
      createEl("div", { class: "rbs-row", style: "margin-bottom: 5px;" }, [
        createEl("label", { class: "rbs-check" }, [
          createEl("input", {
            type: "radio",
            name: "rbs-loot-scope",
            checked: state.lootScope === "global",
            onChange: () => { state.lootScope = "global"; renderModal(); },
          }),
          "全域設定",
        ]),
        createEl("label", { class: "rbs-check" }, [
          createEl("input", {
            type: "radio",
            name: "rbs-loot-scope",
            checked: state.lootScope === "map",
            onChange: () => { state.lootScope = "map"; state.lootSource = "map"; renderModal(); },
          }),
          "依地圖另外設定（mapOverrides）",
        ]),
        buildMapSelect(state.lootMapId, (val) => { state.lootMapId = val; renderModal(); }),
        state.lootScope === "map"
          ? createEl("span", { class: "rbs-dim" }, [
              `本圖必撿 ${flags.rareSet.size}/${OVERRIDE_PICK_MAX}、優先撿 ${flags.prioSet.size}/${OVERRIDE_PICK_MAX}（存倉／賣出為全圖共用）`,
            ])
          : createEl("span", { class: "rbs-dim" }, [
              `存倉 ${flags.storageSet.size}、賣出 ${flags.sellSet.size}、必撿進包 ${flags.rareSet.size}`,
            ]),
      ]),
      createEl("div", { class: "rbs-row" }, [
        createEl("input", {
          type: "search",
          class: "xp-input",
          style: "width: 170px;",
          placeholder: "搜尋道具名稱或 ID…",
          value: state.lootSearch,
          onInput: (e) => { state.lootSearch = e.target.value; renderModal(); },
        }),
        createEl(
          "select",
          { class: "xp-input", onChange: (e) => { state.lootSource = e.target.value; renderModal(); } },
          [
            createEl("option", { value: "map", selected: state.lootSource === "map" }, ["此地圖掉落物"]),
            createEl("option", { value: "rotation", selected: state.lootSource === "rotation" }, ["全部巡迴地圖掉落物"]),
            createEl("option", { value: "all", selected: state.lootSource === "all" }, ["全部道具（1,920）"]),
            createEl("option", { value: "configured", selected: state.lootSource === "configured" }, ["僅已設定項目"]),
          ]
        ),
        createEl(
          "select",
          { class: "xp-input", onChange: (e) => { state.lootCat = e.target.value; renderModal(); } },
          Object.entries(ITEM_CAT_LABELS).map(([k, label]) =>
            createEl("option", { value: k, selected: state.lootCat === k }, [label])
          )
        ),
        createEl(
          "select",
          { class: "xp-input", onChange: (e) => { state.lootStateFilter = e.target.value; renderModal(); } },
          [
            ["all", "全部狀態"],
            ["unset", "未設定"],
            ["rarePickup", "必撿（直進背包）"],
            ["priority", "優先撿"],
            ["storage", "存倉"],
            ["sell", "賣出"],
            ["skip", "不撿"],
          ].map(([k, label]) => createEl("option", { value: k, selected: state.lootStateFilter === k }, [label]))
        ),
        createEl(
          "select",
          { class: "xp-input", onChange: (e) => { state.lootSort = e.target.value; renderModal(); } },
          [
            ["rate", "排序：掉落率優先"],
            ["sell", "排序：賣價高→低"],
            ["name", "排序：名稱"],
          ].map(([k, label]) => createEl("option", { value: k, selected: state.lootSort === k }, [label]))
        ),
      ]),
    ]);

    const bulkBar = createEl("div", { class: "xp-sunken rbs-between", style: "padding: 5px 8px;" }, [
      createEl("span", {}, [`篩選結果：${items.length} 項${items.length > displayItems.length ? `（顯示前 ${displayItems.length} 項，一鍵動作會套用全部 ${items.length} 項）` : ""}`]),
      createEl("div", { class: "rbs-btn-group" }, [
        createEl("button", { type: "button", class: "xp-btn small", onClick: setRotationDropsPriorityByMap }, ["巡迴各圖全設優先撿"]),
        createEl("button", { type: "button", class: "xp-btn small", onClick: () => runBulk("rarePickup", "全部必撿直進背包") }, ["全部直進背包（必撿）"]),
        createEl("button", { type: "button", class: "xp-btn small", onClick: () => runBulk("priority", "全部設優先撿") }, ["全部優先撿"]),
        createEl("button", { type: "button", class: "xp-btn small", onClick: () => runBulk("storage", "全部設存倉") }, ["全部存倉"]),
        createEl("button", { type: "button", class: "xp-btn small", onClick: () => runBulk("sell", "全部設賣出") }, ["全部賣出"]),
        createEl("button", { type: "button", class: "xp-btn small", onClick: () => runBulk("skip", "全部設不撿") }, ["全部不撿"]),
        createEl("button", { type: "button", class: "xp-btn small", onClick: () => runBulk("clear", "清除設定") }, ["清除"]),
      ]),
    ]);

    const rows = displayItems.map((it) => {
      const rateText = it.maxRate > 0 ? `${(it.maxRate / 100).toFixed(it.maxRate < 100 ? 2 : 1)}%` : "—";
      const catLabel = ITEM_CAT_LABELS[it.category] || it.category || "—";
      const btn = (kind, label, active) =>
        createEl(
          "button",
          {
            type: "button",
            class: "xp-btn small",
            "aria-pressed": active ? "true" : "false",
            onClick: () => toggleSingle(it.id, kind),
          },
          [label]
        );
      return createEl("tr", {}, [
        createEl("td", {}, [
          createEl("span", { style: "font-weight: bold;" }, [it.name]),
          createEl("span", { class: "rbs-dim", style: "margin-left: 5px;" }, [`#${it.id} · ${catLabel}`]),
          it.sources?.length ? createEl("div", { class: "rbs-dim" }, [`來源：${it.sources.slice(0, 3).join("、")}${it.sources.length > 3 ? "…" : ""}`]) : null,
        ]),
        createEl("td", { class: "rbs-dim" }, [rateText]),
        createEl("td", { class: "rbs-dim" }, [it.sell ? `${it.sell}z` : "—"]),
        createEl("td", {}, [
          createEl("div", { class: "rbs-btn-group" }, [
            btn("rarePickup", "必撿進包", flags.rareSet.has(it.id)),
            btn("priority", "優先撿", flags.prioSet.has(it.id)),
            btn("skip", "不撿", flags.isSkipped(it.id)),
            btn("storage", "存倉", flags.storageSet.has(it.id)),
            btn("sell", "賣出", flags.sellSet.has(it.id)),
          ]),
        ]),
      ]);
    });

    const tableWrap = createEl("div", { class: "xp-sunken rbs-table-scroll" }, [
      createEl("table", { class: "rbs-table" }, [
        createEl("thead", {}, [
          createEl("tr", {}, [
            createEl("th", {}, ["道具"]),
            createEl("th", { style: "width: 62px;" }, ["掉落率"]),
            createEl("th", { style: "width: 66px;" }, ["賣價"]),
            createEl("th", { style: "width: 285px;" }, ["快速設定（點擊切換）"]),
          ]),
        ]),
        createEl("tbody", {}, rows.length ? rows : [createEl("tr", {}, [createEl("td", { colSpan: 4, class: "rbs-dim" }, ["沒有符合篩選條件的掉落物。"])])]),
      ]),
    ]);

    return createEl("div", { style: "display: flex; flex-direction: column; gap: 8px;" }, [
      scopeBar,
      bulkBar,
      tableWrap,
      renderSyncTargetsStrip(),
    ]);
  }

  // =========================================================================
  // Tab 2: Enhanced Monster Control Manager
  // =========================================================================

  function renderMonstersTab() {
    const cfg = state.draftConfig;
    if (!cfg) return createEl("div", { class: "rbs-dim" }, ["尚無角色設定資料。"]);
    if (!state.catalog) {
      return createEl("div", { class: "xp-sunken rbs-status is-err" }, [
        state.catalogError ? `怪物目錄載入失敗：${state.catalogError}` : "正在載入官方怪物目錄…",
      ]);
    }

    const scopeMapId = state.mobScope === "map" ? state.mobMapId : "";
    const targetObj = scopeMapId ? (findMapOverride(cfg, scopeMapId) || {}) : cfg;
    const ruleRows = Array.isArray(targetObj.monsterRules) ? targetObj.monsterRules : [];
    const ruleById = new Map(ruleRows.map((r, idx) => [Number(r.monsterId), { rule: r, idx }]));

    const mapObj = state.catalog.mapsById.get(state.mobMapId);
    const mapMobIds = mapObj ? mapObj.monsterIds : [];

    let mobList;
    if (state.mobShowAllCatalog) {
      mobList = [...state.catalog.monstersById.values()];
    } else {
      const idSet = new Set([...mapMobIds, ...ruleRows.map((r) => Number(r.monsterId))]);
      mobList = [...idSet].map((id) => state.catalog.monstersById.get(id) || { id, name: `#${id}`, lv: 0, boss: 0, aggro: false });
    }

    const q = state.mobSearch.trim().toLowerCase();
    mobList = mobList.filter((m) => {
      if (q && !m.name.toLowerCase().includes(q) && !String(m.id).includes(q)) return false;
      if (state.mobFilter === "boss" && m.boss === 0) return false;
      if (state.mobFilter === "normal" && m.boss > 0) return false;
      if (state.mobFilter === "aggro" && !m.aggro) return false;
      if (state.mobFilter === "configured" && !ruleById.has(m.id)) return false;
      return true;
    });

    // Put configured priority/rules first, then bosses, then higher level
    mobList.sort((a, b) => {
      const ra = ruleById.get(a.id);
      const rb = ruleById.get(b.id);
      if (ra && rb) return ra.idx - rb.idx;
      if (ra) return -1;
      if (rb) return 1;
      return b.boss - a.boss || b.lv - a.lv || a.id - b.id;
    });

    const mapMobSet = new Set(mapMobIds);
    const displayMobs = mobList.slice(0, 120);

    const runMobPreset = (preset) => {
      const targets = mobList;
      if (!targets.length) return;
      if (preset === "bossEscape") {
        const bosses = targets.filter((m) => m.boss > 0);
        for (const m of bosses) upsertMonsterRule(cfg, m.id, { action: "defend", escape: "sight" }, scopeMapId);
        setStatus(`已將 ${bosses.length} 隻 MVP／Mini 設為「不主動打＋見面逃生」。`, "ok");
      } else if (preset === "skipBoss") {
        const bosses = targets.filter((m) => m.boss > 0);
        for (const m of bosses) upsertMonsterRule(cfg, m.id, { action: "defend" }, scopeMapId);
        setStatus(`已將 ${bosses.length} 隻 MVP／Mini 設為「不主動打（跳過）」。`, "ok");
      } else if (preset === "allPriority") {
        for (const m of targets) upsertMonsterRule(cfg, m.id, { action: "priority" }, scopeMapId);
        setStatus(`已將篩選出的 ${targets.length} 隻怪物設為「優先打」。`, "ok");
      } else if (preset === "allDefend") {
        for (const m of targets) upsertMonsterRule(cfg, m.id, { action: "defend" }, scopeMapId);
        setStatus(`已將篩選出的 ${targets.length} 隻怪物設為「不主動打」。`, "ok");
      } else if (preset === "clear") {
        for (const m of targets) upsertMonsterRule(cfg, m.id, null, scopeMapId);
        setStatus(`已清除篩選出的 ${targets.length} 隻怪物規則。`, "ok");
      }
      renderModal();
    };

    const moveRule = (monsterId, dir) => {
      const holder = scopeMapId ? ensureSingleMapOverride(cfg, scopeMapId) : cfg;
      const list = Array.isArray(holder.monsterRules) ? [...holder.monsterRules] : [];
      const i = list.findIndex((r) => Number(r.monsterId) === Number(monsterId));
      const j = i + dir;
      if (i < 0 || j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]];
      holder.monsterRules = list;
      renderModal();
    };

    const scopeBar = createEl("fieldset", { class: "xp-group" }, [
      createEl("legend", { class: "legend" }, ["怪物控制範圍與快速篩選"]),
      createEl("div", { class: "rbs-row", style: "margin-bottom: 5px;" }, [
        createEl("label", { class: "rbs-check" }, [
          createEl("input", {
            type: "radio",
            name: "rbs-mob-scope",
            checked: state.mobScope === "global",
            onChange: () => { state.mobScope = "global"; renderModal(); },
          }),
          "全域怪物控制",
        ]),
        createEl("label", { class: "rbs-check" }, [
          createEl("input", {
            type: "radio",
            name: "rbs-mob-scope",
            checked: state.mobScope === "map",
            onChange: () => { state.mobScope = "map"; state.mobShowAllCatalog = false; renderModal(); },
          }),
          "依地圖另外設定（mapOverrides）",
        ]),
        buildMapSelect(state.mobMapId, (val) => { state.mobMapId = val; renderModal(); }),
        createEl("span", { class: "rbs-dim" }, [`已設 ${ruleRows.length} 隻`]),
      ]),
      createEl("div", { class: "rbs-row" }, [
        createEl("input", {
          type: "search",
          class: "xp-input",
          style: "width: 165px;",
          placeholder: "搜尋怪物名稱或 ID…",
          value: state.mobSearch,
          onInput: (e) => { state.mobSearch = e.target.value; renderModal(); },
        }),
        createEl(
          "select",
          { class: "xp-input", onChange: (e) => { state.mobFilter = e.target.value; renderModal(); } },
          [
            ["all", "全部怪物"],
            ["boss", "僅 MVP / Mini"],
            ["normal", "僅一般怪"],
            ["aggro", "僅主動怪"],
            ["configured", "僅已設定"],
          ].map(([k, label]) => createEl("option", { value: k, selected: state.mobFilter === k }, [label]))
        ),
        createEl("label", { class: "rbs-check" }, [
          createEl("input", {
            type: "checkbox",
            checked: state.mobShowAllCatalog,
            onChange: (e) => { state.mobShowAllCatalog = e.target.checked; renderModal(); },
          }),
          "搜尋全伺服器怪物（529 隻）",
        ]),
      ]),
    ]);

    const presetBar = createEl("div", { class: "xp-sunken rbs-between", style: "padding: 5px 8px;" }, [
      createEl("span", {}, [`顯示 ${displayMobs.length} / ${mobList.length} 隻（上排優先順序由上往下）`]),
      createEl("div", { class: "rbs-btn-group" }, [
        createEl("button", { type: "button", class: "xp-btn small", onClick: () => runMobPreset("bossEscape") }, ["MVP/Mini 見面逃"]),
        createEl("button", { type: "button", class: "xp-btn small", onClick: () => runMobPreset("skipBoss") }, ["跳過 MVP/Mini"]),
        createEl("button", { type: "button", class: "xp-btn small", onClick: () => runMobPreset("allPriority") }, ["全部優先打"]),
        createEl("button", { type: "button", class: "xp-btn small", onClick: () => runMobPreset("allDefend") }, ["全部不主動打"]),
        createEl("button", { type: "button", class: "xp-btn small", onClick: () => runMobPreset("clear") }, ["清除"]),
      ]),
    ]);

    const ACTION_BTNS = [
      [null, "預設"],
      ["attack", "主動"],
      ["priority", "優先"],
      ["defend", "不主動"],
      ["lure", "引怪"],
    ];

    const rows = displayMobs.map((m) => {
      const entry = ruleById.get(m.id);
      const curAction = entry ? entry.rule.action : null;
      const curEscape = entry?.rule.escape || "";
      const curWeight = entry?.rule.weight ?? 1;
      const onThisMap = mapMobSet.has(m.id);

      return createEl("tr", {}, [
        createEl("td", {}, [
          createEl("span", { style: "font-weight: bold;" }, [m.name]),
          createEl("span", { class: "rbs-dim", style: "margin-left: 4px;" }, [`Lv.${m.lv}`]),
          m.boss === 2 ? createEl("span", { class: "rbs-tag rbs-tag-danger", style: "margin-left: 4px;" }, ["MVP"]) : null,
          m.boss === 1 ? createEl("span", { class: "rbs-tag rbs-tag-warn", style: "margin-left: 4px;" }, ["Mini"]) : null,
          m.aggro ? createEl("span", { class: "rbs-tag", style: "margin-left: 4px;" }, ["主動"]) : null,
          !onThisMap && !state.mobShowAllCatalog ? createEl("span", { class: "rbs-dim", style: "margin-left: 4px;" }, ["(他圖)"]) : null,
        ]),
        createEl("td", {}, [
          createEl(
            "div",
            { class: "rbs-btn-group" },
            ACTION_BTNS.map(([act, label]) =>
              createEl(
                "button",
                {
                  type: "button",
                  class: "xp-btn small",
                  "aria-pressed": curAction === act ? "true" : "false",
                  onClick: () => {
                    if (act === null) upsertMonsterRule(cfg, m.id, null, scopeMapId);
                    else upsertMonsterRule(cfg, m.id, { action: act }, scopeMapId);
                    renderModal();
                  },
                },
                [label]
              )
            )
          ),
        ]),
        createEl("td", {}, [
          createEl("div", { class: "rbs-btn-group" }, [
            ["", "不逃"],
            ["sight", "見面逃"],
            ["attacked", "被打逃"],
            ["afterTarget", "打完再逃"],
          ].map(([v, label]) => createEl("label", { class: "rbs-check" }, [
            createEl("input", {
              type: "radio",
              name: `rbs-escape-${scopeMapId || "global"}-${m.id}`,
              value: v,
              checked: curEscape === v,
              onChange: () => {
                if (!entry && !v) return;
                upsertMonsterRule(cfg, m.id, { escape: v || undefined }, scopeMapId);
                renderModal();
              },
            }),
            label,
          ]))),
        ]),
        createEl("td", {}, [
          createEl("input", {
            type: "number",
            class: "xp-input rbs-mini-num",
            min: 0,
            max: 10,
            step: 0.5,
            value: String(curWeight),
            title: "被圍攻時這隻怪算幾隻（預設 1）",
            onChange: (e) => {
              const n = Number(e.target.value);
              if (!Number.isFinite(n)) return;
              upsertMonsterRule(cfg, m.id, { weight: n }, scopeMapId);
              renderModal();
            },
          }),
        ]),
        createEl("td", {}, [
          entry
            ? createEl("div", { class: "rbs-btn-group" }, [
                createEl("button", { type: "button", class: "xp-btn small", title: "提高優先順序", onClick: () => moveRule(m.id, -1) }, ["▲"]),
                createEl("button", { type: "button", class: "xp-btn small", title: "降低優先順序", onClick: () => moveRule(m.id, 1) }, ["▼"]),
              ])
            : createEl("span", { class: "rbs-dim" }, ["—"]),
        ]),
      ]);
    });

    const tableWrap = createEl("div", { class: "xp-sunken rbs-table-scroll" }, [
      createEl("table", { class: "rbs-table" }, [
        createEl("thead", {}, [
          createEl("tr", {}, [
            createEl("th", {}, ["怪物"]),
            createEl("th", { style: "width: 245px;" }, ["打法動作"]),
            createEl("th", { style: "width: 210px;" }, ["逃生"]),
            createEl("th", { style: "width: 58px;" }, ["圍攻重"]),
            createEl("th", { style: "width: 58px;" }, ["順序"]),
          ]),
        ]),
        createEl("tbody", {}, rows.length ? rows : [createEl("tr", {}, [createEl("td", { colSpan: 5, class: "rbs-dim" }, ["沒有符合條件的怪物。"])])]),
      ]),
    ]);

    return createEl("div", { style: "display: flex; flex-direction: column; gap: 8px;" }, [
      scopeBar,
      presetBar,
      tableWrap,
      renderSyncTargetsStrip(),
    ]);
  }

  function renderSyncTargetsStrip() {
    const profiles = state.snapshot?.profiles || [];
    if (!profiles.length) return null;
    return createEl("fieldset", { class: "xp-group" }, [
      createEl("legend", { class: "legend" }, [`同時同步到其他已存配置（選填，已選 ${state.saveTargetProfiles.size} 份）`]),
      createEl("div", { class: "rbs-row" }, [
        ...profiles.map((p) => {
          const checked = state.saveTargetProfiles.has(p.name);
          return createEl("label", { class: "rbs-check" }, [
            createEl("input", {
              type: "checkbox",
              checked,
              disabled: state.busy,
              onChange: (e) => {
                if (e.target.checked) state.saveTargetProfiles.add(p.name);
                else state.saveTargetProfiles.delete(p.name);
                renderModal();
              },
            }),
            p.name,
          ]);
        }),
        createEl("span", { style: "flex: 1;" }),
        createEl("button", {
          type: "button",
          class: "xp-btn small",
          onClick: () => {
            state.saveTargetProfiles = new Set(profiles.filter((p) => /^(0[1-9]|10)$/.test(p.name)).map((p) => p.name));
            renderModal();
          },
        }, ["數字 01-10"]),
        createEl("button", {
          type: "button",
          class: "xp-btn small",
          onClick: () => { state.saveTargetProfiles.clear(); renderModal(); },
        }, ["清除"]),
      ]),
    ]);
  }

  // =========================================================================
  // Tab 3: Batch Section Sync (preserved from v3.0.0)
  // =========================================================================

  function renderSectionGroup(sec) {
    const hasChildren = Array.isArray(sec.children) && sec.children.length > 0;
    const leafIds = hasChildren ? sec.children.map((c) => c.id) : [sec.id];
    const checkedCount = leafIds.filter((id) => state.selectedLeaves.has(id)).length;
    const allChecked = checkedCount === leafIds.length;
    const someChecked = checkedCount > 0 && checkedCount < leafIds.length;
    const hasDiff = leafIds.some((id) => state.diffLeaves.has(id));

    const parentCb = createEl("input", {
      type: "checkbox",
      checked: allChecked,
      disabled: state.busy,
      onChange: (e) => {
        for (const id of leafIds) {
          if (e.target.checked) state.selectedLeaves.add(id);
          else state.selectedLeaves.delete(id);
        }
        renderModal();
      },
    });
    parentCb.indeterminate = someChecked;

    const head = createEl("div", { class: "rbs-between" }, [
      createEl("label", { class: "rbs-check" }, [parentCb, sec.label]),
      hasDiff ? createEl("span", { class: "rbs-tag rbs-tag-warn" }, ["有變更"]) : null,
    ]);
    if (!hasChildren) return createEl("div", { class: "rbs-sec-item" }, [head]);

    const childNodes = sec.children.map((child) =>
      createEl("label", { class: "rbs-check" }, [
        createEl("input", {
          type: "checkbox",
          checked: state.selectedLeaves.has(child.id),
          disabled: state.busy,
          onChange: (e) => {
            if (e.target.checked) state.selectedLeaves.add(child.id);
            else state.selectedLeaves.delete(child.id);
            renderModal();
          },
        }),
        child.label,
        state.diffLeaves.has(child.id) ? createEl("span", { class: "rbs-tag rbs-tag-warn" }, ["改"]) : null,
      ])
    );
    return createEl("div", { class: "rbs-sec-item" }, [head, createEl("div", { class: "rbs-children" }, childNodes)]);
  }

  function renderBatchTab() {
    const profiles = state.snapshot?.profiles ?? [];
    const dirty = isNativeDraftDirty();
    const dirtyBanner = dirty
      ? createEl("div", { class: "xp-sunken rbs-between", style: "padding: 5px 8px;" }, [
          createEl("span", { style: "color: var(--accent, #c26a00);" }, [
            state.autoFlushDraft
              ? "畫面上有尚未按「套用設定」的修改；按套用時會先自動送出。"
              : "畫面上有尚未按「套用設定」的修改，目前將以伺服器現有設定寫入。",
          ]),
          createEl("button", {
            type: "button",
            class: "xp-btn small",
            disabled: state.busy,
            onClick: async () => {
              state.busy = true;
              renderModal();
              await flushNativeDraftIfDirty();
              await loadAllData(state.charId, state.selectedLeaves.size > 0);
            },
          }, ["先套用畫面修改"]),
        ])
      : null;

    const sectionGroup = createEl("fieldset", { class: "xp-group min-w-0" }, [
      createEl("legend", { class: "legend" }, [`1. 要覆寫的區塊（已選 ${state.selectedLeaves.size} 項）`]),
      createEl("div", { class: "rbs-row", style: "margin-bottom: 5px;" }, [
        createEl("button", {
          type: "button",
          class: "xp-btn small",
          disabled: state.busy || !state.diffLeaves.size,
          onClick: () => { state.selectedLeaves = new Set(state.diffLeaves); renderModal(); },
        }, [`只選變更 (${state.diffLeaves.size})`]),
        createEl("button", {
          type: "button",
          class: "xp-btn small",
          disabled: state.busy,
          onClick: () => { state.selectedLeaves = new Set(LEAF_ITEMS.map((i) => i.id)); renderModal(); },
        }, ["全選"]),
        createEl("button", {
          type: "button",
          class: "xp-btn small",
          disabled: state.busy,
          onClick: () => { state.selectedLeaves.clear(); renderModal(); },
        }, ["清除"]),
      ]),
      createEl("div", { class: "xp-sunken rbs-scroll" }, SECTION_DEFS.map(renderSectionGroup)),
    ]);

    const profileRows = profiles.length
      ? profiles.map((p) => {
          const checked = state.selectedProfiles.has(p.name);
          return createEl("div", { class: `rbs-profile-row${checked ? " is-checked" : ""}` }, [
            createEl("label", { class: "rbs-check" }, [
              createEl("input", {
                type: "checkbox",
                checked,
                disabled: state.busy,
                onChange: (e) => {
                  if (e.target.checked) state.selectedProfiles.add(p.name);
                  else state.selectedProfiles.delete(p.name);
                  renderModal();
                },
              }),
              p.name,
            ]),
            createEl("span", { class: "rbs-dim" }, [p.config?.lockMap || "未指定地圖"]),
          ]);
        })
      : [createEl("div", { class: "rbs-dim", style: "padding: 6px;" }, ["目前角色尚未建立任何已存配置。"])];

    const profileGroup = createEl("fieldset", { class: "xp-group min-w-0" }, [
      createEl("legend", { class: "legend" }, [`2. 目標配置（已選 ${state.selectedProfiles.size} 份）`]),
      createEl("div", { class: "rbs-row", style: "margin-bottom: 5px;" }, [
        createEl("button", { type: "button", class: "xp-btn small", disabled: state.busy || !profiles.length, onClick: () => { state.selectedProfiles = new Set(profiles.map((p) => p.name)); renderModal(); } }, ["全選"]),
        createEl("button", { type: "button", class: "xp-btn small", disabled: state.busy || !profiles.length, onClick: () => { state.selectedProfiles = new Set(profiles.filter((p) => /^(0[1-9]|10)$/.test(p.name)).map((p) => p.name)); renderModal(); } }, ["數字 01-10"]),
        createEl("button", { type: "button", class: "xp-btn small", disabled: state.busy, onClick: () => { state.selectedProfiles.clear(); renderModal(); } }, ["清除"]),
      ]),
      createEl("div", { class: "xp-sunken rbs-scroll" }, profileRows),
    ]);

    const optionsGroup = createEl("div", { class: "rbs-row", style: "gap: 6px 14px;" }, [
      createEl("label", { class: "rbs-check" }, [
        createEl("input", { type: "checkbox", checked: state.autoFlushDraft, disabled: state.busy, onChange: (e) => { state.autoFlushDraft = e.target.checked; renderModal(); } }),
        "寫入前自動先按「套用設定」",
      ]),
      createEl("label", { class: "rbs-check" }, [
        createEl("input", { type: "checkbox", checked: state.applyBackAfterSave, disabled: state.busy, onChange: (e) => { state.applyBackAfterSave = e.target.checked; renderModal(); } }),
        "完成後切回第一個勾選的配置",
      ]),
      createEl("label", { class: "rbs-check" }, [
        createEl("input", { type: "checkbox", checked: state.keepBackup, disabled: state.busy, onChange: (e) => { state.keepBackup = e.target.checked; } }),
        "寫入前保留備份",
      ]),
    ]);

    return createEl("div", { style: "display: flex; flex-direction: column; gap: 8px;" }, [
      dirtyBanner,
      createEl("div", { class: "rbs-grid" }, [sectionGroup, profileGroup]),
      optionsGroup,
    ]);
  }

  function renderFullConfigField(key, label) {
    const config = state.fullConfigDraft || {};
    if (!Object.prototype.hasOwnProperty.call(config, key)) return null;
    const value = config[key];
    let control;
    if (typeof value === "boolean") {
      control = createEl("input", {
        type: "checkbox",
        checked: value,
        class: "rbs-config-input",
        disabled: state.busy,
        onChange: (event) => setFullConfigDraftField(key, event.target.checked),
      });
    } else if (typeof value === "number") {
      control = createEl("input", {
        type: "number",
        value: state.fullConfigPending.has(key) ? state.fullConfigPending.get(key) : String(value),
        class: "xp-input rbs-config-input",
        disabled: state.busy,
        onInput: (event) => {
          if (event.target.value === "") {
            state.fullConfigPending.set(key, event.target.value);
            state.fullConfigErrors.set(key, "數字欄位不可留空");
            return;
          }
          const parsed = Number(event.target.value);
          if (!Number.isFinite(parsed)) {
            state.fullConfigPending.set(key, event.target.value);
            state.fullConfigErrors.set(key, "請輸入有效數字");
            return;
          }
          setFullConfigDraftField(key, parsed);
        },
      });
    } else if (typeof value === "string") {
      control = createEl("input", {
        type: "text",
        value,
        class: "xp-input rbs-config-input",
        disabled: state.busy,
        onInput: (event) => setFullConfigDraftField(key, event.target.value),
      });
    } else {
      const isObject = value !== null && typeof value === "object";
      control = createEl("textarea", {
        class: "xp-input rbs-config-json",
        rows: isObject ? 5 : 2,
        value: state.fullConfigPending.has(key)
          ? state.fullConfigPending.get(key)
          : JSON.stringify(value, null, 2),
        disabled: state.busy,
        "aria-label": `${label}（JSON）`,
        onInput: (event) => {
          try {
            setFullConfigDraftField(key, JSON.parse(event.target.value));
          } catch (err) {
            state.fullConfigPending.set(key, event.target.value);
            state.fullConfigErrors.set(key, err?.message || "JSON 格式錯誤");
            setStatus(`「${key}」JSON 尚未完成，修正後才能儲存。`, "err");
          }
        },
      });
    }
    return createEl("div", { class: "rbs-config-row" }, [
      createEl("label", {}, [`${label} `, createEl("span", { class: "rbs-dim" }, [`(${key})`])]),
      control,
    ]);
  }

  function renderMissingConfigField(key, label) {
    const pending = state.fullConfigPending.get(key) || "";
    return createEl("div", { class: "rbs-config-row" }, [
      createEl("label", {}, [`${label} `, createEl("span", { class: "rbs-dim" }, [`(${key})`])]),
      createEl("div", { class: "rbs-row", style: "align-items: stretch;" }, [
        createEl("textarea", {
          class: "xp-input rbs-config-json",
          rows: 2,
          value: pending,
          placeholder: "未設定；輸入合法 JSON 值後按「新增」",
          disabled: state.busy,
          onInput: (event) => state.fullConfigPending.set(key, event.target.value),
        }),
        createEl("button", {
          type: "button",
          class: "xp-btn small",
          disabled: state.busy || !pending.trim(),
          onClick: () => {
            try {
              const value = JSON.parse(state.fullConfigPending.get(key));
              setFullConfigDraftField(key, value);
              renderModal();
            } catch (err) {
              setStatus(`「${key}」內容不是有效 JSON：${err?.message || String(err)}`, "err");
            }
          },
        }, ["新增"]),
      ]),
    ]);
  }

  function renderFullConfigEditor() {
    const profiles = state.snapshot?.profiles || [];
    const targetSelect = createEl("select", {
      class: "xp-input",
      disabled: state.busy,
      value: state.fullConfigTarget,
      onChange: (event) => {
        state.fullConfigTarget = event.target.value;
        const resolved = resolveConfigTarget(state.snapshot, state.fullConfigTarget);
        state.fullConfigBase = cloneJson(resolved.config);
        state.fullConfigDraft = cloneJson(resolved.config);
        state.fullConfigErrors.clear();
        state.fullConfigPending.clear();
        renderModal();
      },
    }, [
      createEl("option", { value: "current", selected: state.fullConfigTarget === "current" }, ["目前角色設定"]),
      ...profiles.map((profile) => createEl("option", {
        value: `profile:${profile.name}`,
        selected: state.fullConfigTarget === `profile:${profile.name}`,
      }, [`已存配置 ${profile.name}${state.snapshot?.activeProfile === profile.name ? "（目前啟用）" : ""}`])),
    ]);

    const knownKeys = new Set(LEAF_ITEMS.flatMap((leaf) => leaf.keys));
    const groups = SECTION_DEFS.map((section) => {
      const children = Array.isArray(section.children) && section.children.length
        ? section.children
        : [{ label: section.label, keys: section.keys || [] }];
      const childNodes = children.map((child) => {
        const keys = [...new Set(child.keys || [])];
        const rows = keys
          .filter((key) => Object.prototype.hasOwnProperty.call(state.fullConfigDraft || {}, key))
          .map((key) => renderFullConfigField(key, CONFIG_FIELD_LABELS[key] || key))
          .filter(Boolean);
        const missing = keys.filter((key) => !Object.prototype.hasOwnProperty.call(state.fullConfigDraft || {}, key));
        if (missing.length) {
          rows.push(createEl("details", { class: "xp-group min-w-0" }, [
            createEl("summary", { class: "legend" }, [`新增未設定欄位（${missing.length}）`]),
            ...missing.map((key) => renderMissingConfigField(key, CONFIG_FIELD_LABELS[key] || key)),
          ]));
        }
        if (!rows.length) return null;
        return createEl("fieldset", { class: "xp-group min-w-0" }, [
          createEl("legend", { class: "legend" }, [child.label]),
          ...rows,
        ]);
      }).filter(Boolean);
      if (!childNodes.length) return null;
      return createEl("fieldset", { class: "xp-group min-w-0 rbs-config-group" }, [
        createEl("legend", { class: "legend" }, [section.label]),
        ...childNodes,
      ]);
    }).filter(Boolean);
    const extraKeys = Object.keys(state.fullConfigDraft || {}).filter((key) => !knownKeys.has(key));
    if (extraKeys.length) {
      groups.push(createEl("fieldset", { class: "xp-group min-w-0" }, [
        createEl("legend", { class: "legend" }, ["其他設定欄位（原樣保留）"]),
        ...extraKeys.map((key) => renderFullConfigField(key, CONFIG_FIELD_LABELS[key] || key)),
      ]));
    }

    return createEl("div", { class: "rbs-config-list" }, [
      createEl("fieldset", { class: "xp-group min-w-0" }, [
        createEl("legend", { class: "legend" }, ["編輯目標"]),
        createEl("div", { class: "rbs-row" }, [
          targetSelect,
          state.fullConfigTarget === "current"
            ? createEl("span", { class: "rbs-dim" }, ["儲存時只更新目前角色設定。"])
            : createEl("span", { class: "rbs-dim" }, [
                state.snapshot?.activeProfile === state.fullConfigTarget.replace(/^profile:/, "")
                  ? "這是目前啟用的配置；儲存時也會同步更新角色設定。"
                  : "只修改所選已存配置，不會切換目前使用中的配置。",
              ]),
        ]),
      ]),
      createEl("div", { class: "xp-sunken rbs-dim", style: "padding: 6px 8px;" }, [
        "欄位名稱依 ro-idle.app 前端設定結構。物件與清單使用 JSON 編輯；未修改欄位及未知欄位會保留。",
      ]),
      ...groups,
      !groups.length
        ? createEl("div", { class: "xp-sunken rbs-dim", style: "padding: 8px;" }, [
            "此設定沒有已儲存欄位；沒有資料的欄位不會自動建立或覆蓋。",
          ])
        : null,
    ]);
  }

  // =========================================================================
  // Main Modal Render
  // =========================================================================

  function renderModal() {
    if (!backdropEl) return;
    const restoreToken = ++scrollRestoreToken;
    const scrollState = renderedTab === state.tab
      ? [...backdropEl.querySelectorAll(".rbs-body, .rbs-scroll, .rbs-table-scroll")]
          .map((node) => ({ top: node.scrollTop, left: node.scrollLeft }))
      : [];
    backdropEl.hidden = !state.open;
    if (!state.open) return;

    const snap = state.snapshot;
    const backup = state.charId ? loadBackup(state.charId) : null;

    const charSelect = createEl(
      "select",
      {
        class: "xp-input",
        disabled: state.busy || !state.characters.length,
        onChange: (e) => {
          state.selectedLeaves.clear();
          state.selectedProfiles.clear();
          state.saveTargetProfiles.clear();
          state.lootMapId = "";
          state.mobMapId = "";
          loadAllData(e.target.value, false);
        },
      },
      state.characters.map((c) =>
        createEl("option", { value: String(c.id), selected: String(c.id) === String(state.charId) }, [
          `${c.name}${c.job ? ` (${c.job})` : ""}`,
        ])
      )
    );

    const activeBadge = snap
      ? createEl("span", { class: `rbs-tag${snap.activeProfile ? "" : " rbs-tag-warn"}` }, [
          snap.activeProfile ? `目前配置：${snap.activeProfile}` : "目前狀態：自訂（未儲存）",
        ])
      : null;

    const topBar = createEl("div", { class: "xp-sunken rbs-row", style: "padding: 5px 8px;" }, [
      createEl("span", {}, ["角色："]),
      charSelect,
      activeBadge,
      createEl("span", { style: "flex: 1;" }),
      createEl("button", { type: "button", class: "xp-btn small", disabled: state.busy, onClick: () => loadAllData(state.charId, true) }, ["重新讀取"]),
    ]);

    const tabBar = createEl("div", { class: "rbs-tabs", role: "tablist" }, [
      ["loot", "掉落物強化管理"],
      ["monsters", "怪物控制強化"],
      ["batch", "配置區塊批次套用"],
      ["config", "完整設定"],
    ].map(([id, label]) =>
      createEl(
        "button",
        {
          type: "button",
          role: "tab",
          class: "xp-btn small",
          "aria-pressed": state.tab === id ? "true" : "false",
          onClick: () => { state.tab = id; renderModal(); },
        },
        [label]
      )
    ));

    const tabBody =
      state.tab === "loot"
        ? renderLootTab()
        : state.tab === "monsters"
        ? renderMonstersTab()
        : state.tab === "batch"
        ? renderBatchTab()
        : renderFullConfigEditor();

    const statusEl = createEl(
      "div",
      { class: `xp-sunken rbs-status${state.statusKind ? ` is-${state.statusKind}` : ""}` },
      [state.statusText]
    );

    const primaryAction =
      state.tab === "config"
        ? createEl(
            "button",
            {
              type: "button",
              class: "xp-btn primary",
              disabled: state.busy || !state.fullConfigDraft,
              onClick: executeFullConfigSave,
            },
            [
              state.busy
                ? "儲存中…"
                : state.fullConfigTarget === "current"
                ? "儲存目前角色設定"
                : `儲存配置 ${state.fullConfigTarget.replace(/^profile:/, "")}`,
            ]
          )
        : state.tab === "loot"
        ? createEl(
            "button",
            {
              type: "button",
              class: "xp-btn primary",
              disabled: state.busy || !state.draftConfig,
              onClick: () => saveDraftToCurrentAndProfiles(["items.autoStorage", "items.autoSell", "items.loot", "map.location"]),
            },
            [
              state.busy
                ? "儲存中…"
                : state.saveTargetProfiles.size
                ? `套用到目前角色＋${state.saveTargetProfiles.size} 份配置`
                : "套用到目前角色",
            ]
          )
        : state.tab === "monsters"
        ? createEl(
            "button",
            {
              type: "button",
              class: "xp-btn primary",
              disabled: state.busy || !state.draftConfig,
              onClick: () => saveDraftToCurrentAndProfiles(["map.monsters", "map.location"]),
            },
            [
              state.busy
                ? "儲存中…"
                : state.saveTargetProfiles.size
                ? `套用到目前角色＋${state.saveTargetProfiles.size} 份配置`
                : "套用到目前角色",
            ]
          )
        : createEl(
            "button",
            {
              type: "button",
              class: "xp-btn primary",
              disabled: state.busy || !state.selectedLeaves.size || !state.selectedProfiles.size,
              onClick: executeBatchApply,
            },
            [state.busy ? "套用中…" : `套用到已選配置（${state.selectedProfiles.size} 份）`]
          );

    const win = createEl("div", { class: "xp-window rbs-win", onClick: (e) => e.stopPropagation() }, [
      createEl("div", { class: "xp-title" }, [
        createEl("span", { "aria-hidden": "true" }, ["▣"]),
        createEl("span", { class: "caption" }, ["掛機配置強化助手"]),
        createEl("button", {
          type: "button",
          class: "xp-title-btn close",
          "aria-label": "關閉",
          onClick: () => { if (!state.busy) { state.open = false; renderModal(); } },
        }, ["×"]),
      ]),
      tabBar,
      createEl("div", { class: "rbs-body" }, [topBar, tabBody, statusEl]),
      createEl("div", { class: "rbs-foot" }, [
        createEl("button", {
          type: "button",
          class: "xp-btn",
          disabled: state.busy || !backup,
          title: backup ? `上次備份：${new Date(backup.savedAt).toLocaleString()}（${backup.profiles.map((p) => p.name).join("、")}）` : "尚無備份",
          onClick: executeRestoreBackup,
        }, [backup ? `還原上次套用（${backup.profiles.map((p) => p.name).join("、")}）` : "還原上次套用"]),
        createEl("div", { class: "rbs-row" }, [
          createEl("button", { type: "button", class: "xp-btn", disabled: state.busy, onClick: () => { state.open = false; renderModal(); } }, ["關閉"]),
          primaryAction,
        ]),
      ]),
    ]);

    backdropEl.replaceChildren(win);
    renderedTab = state.tab;
    const restoreScroll = () => {
      if (restoreToken !== scrollRestoreToken) return;
      [...backdropEl.querySelectorAll(".rbs-body, .rbs-scroll, .rbs-table-scroll")].forEach((node, index) => {
        const saved = scrollState[index];
        if (!saved) return;
        node.scrollTop = saved.top;
        node.scrollLeft = saved.left;
      });
    };
    restoreScroll();
    requestAnimationFrame(() => {
      restoreScroll();
      requestAnimationFrame(restoreScroll);
    });
  }

  // =========================================================================
  // Native DOM Injection inside AutoConfigPanel & ProfileBar
  // =========================================================================

  function embedIntoGameDom() {
    // 1) ProfileBar: plain native xp-btn next to "把目前的設定另存"
    const nameInput = document.querySelector('input[aria-label="配置名稱"]');
    if (nameInput?.parentElement && !nameInput.parentElement.querySelector('[data-rbs-embed="profilebar"]')) {
      const saveBtn = [...nameInput.parentElement.querySelectorAll("button.xp-btn")].find((b) =>
        b.textContent?.includes("把目前的設定另存")
      );
      const batchBtn = createEl("button", {
        type: "button",
        class: "xp-btn",
        "data-rbs-embed": "profilebar",
        onClick: () => openModal({ tab: "batch" }),
      }, ["批次套用區塊…"]);
      if (saveBtn) saveBtn.insertAdjacentElement("afterend", batchBtn);
      else nameInput.parentElement.appendChild(batchBtn);
    }

    // 2) Top action bar: compact native buttons next to "還原"
    const applyBtn = findNativeApplyButton();
    if (applyBtn?.parentElement && !applyBtn.parentElement.querySelector('[data-rbs-embed="toolbar"]')) {
      const resetBtn = [...applyBtn.parentElement.querySelectorAll("button.xp-btn")].find(
        (b) => b.textContent?.trim() === "還原"
      );
      const lootBtn = createEl("button", {
        type: "button",
        class: "xp-btn",
        "data-rbs-embed": "toolbar",
        onClick: () => openModal({ tab: "loot" }),
      }, ["強化掉落物"]);
      const mobBtn = createEl("button", {
        type: "button",
        class: "xp-btn",
        "data-rbs-embed": "toolbar-mob",
        onClick: () => openModal({ tab: "monsters" }),
      }, ["強化怪物控制"]);
      const anchor = resetBtn || applyBtn;
      anchor.insertAdjacentElement("afterend", mobBtn);
      anchor.insertAdjacentElement("afterend", lootBtn);
    }

    // 3) Subtle inline text links inside each section <legend class="legend">
    const legends = document.querySelectorAll("fieldset.xp-group > legend.legend");
    for (const legend of legends) {
      if (legend.querySelector('[data-rbs-embed="section"]')) continue;
      const entry = resolveLegendEntry(legend.textContent);
      if (!entry) continue;
      const cleanTitle = String(legend.textContent || "").replace(/^[▶▼]\s*/, "").trim();
      if (entry.quickTab === "loot") {
        legend.appendChild(createEl("button", {
          type: "button",
          class: "rbs-legend-link",
          "data-rbs-embed": "section-quick",
          onClick: (e) => { e.preventDefault(); e.stopPropagation(); openModal({ tab: "loot" }); },
        }, ["[強化掉落物管理]"]));
      } else if (entry.quickTab === "monsters") {
        legend.appendChild(createEl("button", {
          type: "button",
          class: "rbs-legend-link",
          "data-rbs-embed": "section-quick",
          onClick: (e) => { e.preventDefault(); e.stopPropagation(); openModal({ tab: "monsters" }); },
        }, ["[強化怪物控制]"]));
      }
      legend.appendChild(createEl("button", {
        type: "button",
        class: "rbs-legend-link",
        "data-rbs-embed": "section",
        onClick: (e) => {
          e.preventDefault();
          e.stopPropagation();
          openModal({ tab: "batch", preselectLeaves: entry.leaves, triggerLabel: cleanTitle });
        },
      }, ["[套用到其他配置]"]));
    }
  }

  let rafPending = false;
  function scheduleEmbed() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      embedIntoGameDom();
    });
  }

  function mount() {
    checkForScriptUpdate();
    injectStyles();
    if (!document.getElementById(BACKDROP_ID)) {
      backdropEl = createEl("div", {
        id: BACKDROP_ID,
        hidden: true,
        onClick: () => { if (!state.busy) { state.open = false; renderModal(); } },
      });
      document.body.appendChild(backdropEl);
    }
    embedIntoGameDom();
    const observer = new MutationObserver(scheduleEmbed);
    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      SECTION_DEFS,
      LEAF_ITEMS,
      mergeSelectedKeys,
      resolveConfigTarget,
      mergeConfigChanges,
      buildFullConfigSaveCommands,
      detectChangedLeafIds,
      compareProfileName,
      resolveLegendLeaves,
      applyBulkLootAction,
      upsertMonsterRule,
      ensureSingleMapOverride,
      cleanupEmptyMapOverrides,
      getDropsForMaps,
      applyRotationLootPriority,
      compareVersions,
    };
    return;
  }

  if (document.body) mount();
  else window.addEventListener("DOMContentLoaded", mount, { once: true });
})();
