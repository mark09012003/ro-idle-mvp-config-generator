(function (root) {
  const NUMERIC_PROFILE_RE = /^(0[1-9]|10)$/;

  const SYNC_SECTIONS = [
    {
      id: "basic",
      label: "基本與組隊",
      keys: [
        "combat",
        "autoBerserk",
        "partyAssist",
        "partyAssistSkipEscape",
        "partySupport",
        "autoResumeAfterDeath",
        "deathLimit",
        "stopOnOverweight",
        "stopOnNoIncome",
        "stopAtLv",
      ],
    },
    {
      id: "map",
      label: "掛機地圖與輪替",
      keys: ["lockMap", "mapRotation"],
    },
    {
      id: "recovery",
      label: "喝水・Buff・坐下",
      keys: ["hpPotion", "spPotion", "buffPotion", "sit", "recovery"],
    },
    {
      id: "escape",
      label: "逃生與安全防護",
      keys: ["escape", "siegeThreshold", "autoReturnAfterWing"],
    },
    {
      id: "items",
      label: "撿取・存倉・賣物・補貨",
      keys: [
        "autoLoot",
        "autoStorage",
        "supplyWeightPercent",
        "autoRepair",
        "autoIdentify",
        "autoBuy",
        "townBuy",
        "restock",
        "autoSell",
        "rarePickup",
      ],
    },
    {
      id: "skills",
      label: "掛機技能規則",
      keys: ["skills"],
    },
    {
      id: "monsters",
      label: "選怪與怪物控制表",
      keys: ["targets", "monsterRules", "lureCount"],
    },
  ];

  const KEY_TO_SECTION = Object.fromEntries(
    SYNC_SECTIONS.flatMap((sec) => sec.keys.map((k) => [k, sec.id]))
  );

  const DEEP_MERGE_OBJECTS = new Set([
    "hpPotion",
    "spPotion",
    "buffPotion",
    "sit",
    "recovery",
    "escape",
    "autoStorage",
    "autoBuy",
    "combat",
    "targets",
    "mapRotation",
    "stopAtLv",
  ]);

  const QUIVER_ARROWS = [
    { id: 1750, name: "箭矢" },
    { id: 1751, name: "銀箭矢" },
    { id: 1752, name: "火箭矢" },
    { id: 1753, name: "鋼鐵箭矢" },
    { id: 1754, name: "水晶箭矢" },
    { id: 1755, name: "風靈箭矢" },
    { id: 1756, name: "地靈箭矢" },
    { id: 1757, name: "無形箭矢" },
    { id: 1765, name: "神之金屬箭矢" },
    { id: 1770, name: "鐵箭矢" },
  ];

  function clone(value) {
    if (value === undefined) return undefined;
    return JSON.parse(JSON.stringify(value));
  }

  function isPlainObject(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
  }

  function deepEqual(a, b) {
    if (a === b) return true;
    if (a == null || b == null) return a === b;
    if (typeof a !== typeof b) return false;
    if (Array.isArray(a) || Array.isArray(b)) {
      if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
      for (let i = 0; i < a.length; i += 1) {
        if (!deepEqual(a[i], b[i])) return false;
      }
      return true;
    }
    if (typeof a === "object") {
      const ka = Object.keys(a).filter((k) => a[k] !== undefined);
      const kb = Object.keys(b).filter((k) => b[k] !== undefined);
      if (ka.length !== kb.length) return false;
      for (const k of ka) {
        if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
        if (!deepEqual(a[k], b[k])) return false;
      }
      return true;
    }
    return false;
  }

  function clampInt(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  }

  function uniqueIds(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const raw of list) {
      const id = Number(raw);
      if (Number.isInteger(id) && id > 0 && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }

  function ensureDraftShape(rawConfig) {
    const src = isPlainObject(rawConfig) ? clone(rawConfig) : {};
    const hp = isPlainObject(src.hpPotion) ? src.hpPotion : {};
    const sp = isPlainObject(src.spPotion) ? src.spPotion : {};
    const buff = isPlainObject(src.buffPotion) ? src.buffPotion : {};
    const sit = isPlainObject(src.sit) ? src.sit : {};
    const rec = isPlainObject(src.recovery) ? src.recovery : {};
    const esc = isPlainObject(src.escape) ? src.escape : {};
    const sto = isPlainObject(src.autoStorage) ? src.autoStorage : {};
    const buy = isPlainObject(src.autoBuy) ? src.autoBuy : {};
    const combat = isPlainObject(src.combat) ? src.combat : {};
    const targets = isPlainObject(src.targets) ? src.targets : {};
    const mapRot = isPlainObject(src.mapRotation) ? src.mapRotation : null;

    src.lockMap = typeof src.lockMap === "string" ? src.lockMap : "";
    src.autoLoot = src.autoLoot !== false;
    src.autoIdentify = Boolean(src.autoIdentify);
    src.autoResumeAfterDeath = src.autoResumeAfterDeath !== false;
    src.autoReturnAfterWing = src.autoReturnAfterWing !== false;
    src.stopOnOverweight = Boolean(src.stopOnOverweight);
    src.stopOnNoIncome = Boolean(src.stopOnNoIncome);
    src.partyAssist = src.partyAssist !== false;
    src.partySupport = src.partySupport !== false;
    src.autoBerserk = src.autoBerserk !== false;
    src.siegeThreshold = clampInt(src.siegeThreshold, 1, 20, 4);
    src.deathLimit = src.deathLimit === undefined ? 3 : clampInt(src.deathLimit, 0, 99, 3);
    src.supplyWeightPercent = src.supplyWeightPercent === undefined ? 50 : clampInt(src.supplyWeightPercent, 10, 89, 50);

    src.hpPotion = {
      ...hp,
      enabled: Boolean(hp.enabled),
      belowPercent: clampInt(hp.belowPercent, 1, 99, 50),
      items: uniqueIds(hp.items),
    };
    src.spPotion = {
      ...sp,
      enabled: Boolean(sp.enabled),
      belowPercent: clampInt(sp.belowPercent, 1, 99, 25),
      items: uniqueIds(sp.items),
    };
    src.buffPotion = {
      ...buff,
      enabled: Boolean(buff.enabled),
      belowPercent: clampInt(buff.belowPercent, 0, 99, 0),
      items: uniqueIds(buff.items),
    };
    src.sit = {
      ...sit,
      enabled: Boolean(sit.enabled),
      hpBelow: clampInt(sit.hpBelow, 0, 99, 40),
      hpUntil: clampInt(sit.hpUntil, 1, 100, 90),
      spBelow: clampInt(sit.spBelow, 0, 99, 0),
      spUntil: clampInt(sit.spUntil, 0, 100, 90),
    };
    src.recovery = {
      ...rec,
      order: rec.order === "skillFirst" ? "skillFirst" : "itemFirst",
      hysteresis: clampInt(rec.hysteresis, 0, 50, 5),
    };
    src.escape = {
      ...esc,
      lowHp: {
        action: esc.lowHp?.action || "none",
        belowPercent: clampInt(esc.lowHp?.belowPercent, 1, 99, 25),
      },
      siege: esc.siege || "none",
      danger: esc.danger || "none",
      noTarget: esc.noTarget || "none",
      searchTimeoutSec: clampInt(esc.searchTimeoutSec, 1, 300, 15),
      dangerMonsters: uniqueIds(esc.dangerMonsters),
      dangerLvGap: clampInt(esc.dangerLvGap, 0, 99, 0),
      avoidMvp: Boolean(esc.avoidMvp),
      lootFirstSec: clampInt(esc.lootFirstSec, 0, 60, 0),
    };
    src.autoStorage = {
      ...sto,
      enabled: Boolean(sto.enabled),
      abovePercent: clampInt(sto.abovePercent, 10, 89, 70),
      onReturn: Boolean(sto.onReturn),
      items: uniqueIds(sto.items),
    };
    src.autoBuy = {
      ...buy,
      potions: uniqueIds(buy.potions),
      arrows: isPlainObject(buy.arrows)
        ? { ...buy.arrows, enabled: Boolean(buy.arrows.enabled), qty: clampInt(buy.arrows.qty, 1, 30000, 500) }
        : { enabled: false, qty: 500 },
      quivers: uniqueIds(buy.quivers),
      quiverBelow: clampInt(buy.quiverBelow, 0, 30000, 0),
      reserveZeny: clampInt(buy.reserveZeny, 0, 2000000000, 0),
      budget: clampInt(buy.budget, 0, 2000000000, 0),
      stopOnShortage: Boolean(buy.stopOnShortage),
      wings: Boolean(buy.wings),
      glass: Boolean(buy.glass),
    };
    src.combat = {
      ...combat,
      skillOnly: Boolean(combat.skillOnly),
      unavailable: ["recover", "fly", "butterfly", "teleport"].includes(combat.unavailable) ? combat.unavailable : "recover",
    };
    src.targets = {
      ...targets,
      whitelist: uniqueIds(targets.whitelist),
      blacklist: uniqueIds(targets.blacklist),
      minLv: clampInt(targets.minLv, 0, 99, 0),
      maxLv: clampInt(targets.maxLv, 0, 99, 0),
      avoidAggressive: Boolean(targets.avoidAggressive),
      priority: ["arrival", "exp", "loot"].includes(targets.priority) ? targets.priority : "arrival",
    };
    if (mapRot) {
      src.mapRotation = {
        ...mapRot,
        enabled: Boolean(mapRot.enabled),
        maps: Array.isArray(mapRot.maps) ? mapRot.maps : [],
        bossWait: mapRot.bossWait !== false,
        bossWaitMin: clampInt(mapRot.bossWaitMin, 1, 60, 10),
        leaveAfterMvp: Boolean(mapRot.leaveAfterMvp),
        stayForMvp: Boolean(mapRot.stayForMvp),
        stayForMvpMin: clampInt(mapRot.stayForMvpMin, 1, 60, 10),
        skipMvpDown: Boolean(mapRot.skipMvpDown),
      };
    }
    src.autoSell = uniqueIds(src.autoSell);
    src.rarePickup = uniqueIds(src.rarePickup);
    src.townBuy = Array.isArray(src.townBuy) ? src.townBuy : [];
    src.restock = Array.isArray(src.restock) ? src.restock : [];
    src.skills = Array.isArray(src.skills) ? src.skills : [];
    src.equipRules = Array.isArray(src.equipRules) ? src.equipRules : [];
    src.monsterRules = Array.isArray(src.monsterRules) ? src.monsterRules : [];
    return src;
  }

  function diffObjectKeys(baseObj, editedObj, prefix = "") {
    const changes = [];
    const keys = new Set([
      ...Object.keys(isPlainObject(baseObj) ? baseObj : {}),
      ...Object.keys(isPlainObject(editedObj) ? editedObj : {}),
    ]);
    for (const k of keys) {
      const bv = baseObj ? baseObj[k] : undefined;
      const ev = editedObj ? editedObj[k] : undefined;
      if (deepEqual(bv, ev)) continue;
      const fullPath = prefix ? `${prefix}.${k}` : k;
      if (!prefix && DEEP_MERGE_OBJECTS.has(k) && isPlainObject(bv) && isPlainObject(ev)) {
        const sub = diffObjectKeys(bv, ev, fullPath);
        if (sub.length) changes.push(...sub);
      } else {
        changes.push(fullPath);
      }
    }
    return changes;
  }

  function diffConfigPaths(baseConfig, editedConfig) {
    const paths = diffObjectKeys(baseConfig || {}, editedConfig || {});
    const changedKeys = [...new Set(paths.map((p) => p.split(".")[0]))];
    const changedSections = [...new Set(changedKeys.map((k) => KEY_TO_SECTION[k]).filter(Boolean))];
    return {
      dirtyCount: paths.length,
      paths,
      changedKeys,
      changedSections,
    };
  }

  function mergeDeepDiff(baseObj, editedObj, targetObj) {
    const next = isPlainObject(targetObj) ? clone(targetObj) : {};
    const keys = new Set([
      ...Object.keys(isPlainObject(baseObj) ? baseObj : {}),
      ...Object.keys(isPlainObject(editedObj) ? editedObj : {}),
    ]);
    for (const k of keys) {
      const bv = baseObj ? baseObj[k] : undefined;
      const ev = editedObj ? editedObj[k] : undefined;
      if (deepEqual(bv, ev)) continue;
      if (ev === undefined) {
        delete next[k];
      } else if (isPlainObject(bv) && isPlainObject(ev) && isPlainObject(next[k])) {
        next[k] = mergeDeepDiff(bv, ev, next[k]);
      } else {
        next[k] = clone(ev);
      }
    }
    return next;
  }

  function mergeConfigChanges(baseConfig, editedConfig, targetConfig) {
    const base = isPlainObject(baseConfig) ? baseConfig : {};
    const edited = isPlainObject(editedConfig) ? editedConfig : {};
    const next = isPlainObject(targetConfig) ? clone(targetConfig) : {};
    const keys = new Set([...Object.keys(base), ...Object.keys(edited)]);
    for (const k of keys) {
      const bv = base[k];
      const ev = edited[k];
      if (deepEqual(bv, ev)) continue;
      if (ev === undefined) {
        delete next[k];
      } else if (DEEP_MERGE_OBJECTS.has(k) && isPlainObject(bv) && isPlainObject(ev)) {
        next[k] = mergeDeepDiff(bv, ev, isPlainObject(next[k]) ? next[k] : {});
      } else {
        next[k] = clone(ev);
      }
    }
    return next;
  }

  function mergeSectionKeys(targetConfig, sourceConfig, sectionIds) {
    const next = isPlainObject(targetConfig) ? clone(targetConfig) : {};
    const src = isPlainObject(sourceConfig) ? sourceConfig : {};
    const allowed = new Set();
    for (const id of (Array.isArray(sectionIds) ? sectionIds : [])) {
      const def = SYNC_SECTIONS.find((s) => s.id === id);
      if (def) def.keys.forEach((k) => allowed.add(k));
    }
    for (const k of allowed) {
      if (src[k] === undefined) {
        delete next[k];
      } else {
        next[k] = clone(src[k]);
      }
    }
    return next;
  }

  function listNumericProfiles(profiles) {
    return (Array.isArray(profiles) ? profiles : [])
      .filter((p) => p && typeof p.name === "string" && NUMERIC_PROFILE_RE.test(p.name))
      .sort((a, b) => Number(a.name) - Number(b.name));
  }

  function recommendSyncMode(snapshot) {
    const profiles = Array.isArray(snapshot?.profiles) ? snapshot.profiles : [];
    const numeric = listNumericProfiles(profiles);
    if (numeric.length >= 2) return "numeric";
    if (snapshot?.activeProfile && profiles.some((p) => p && p.name === snapshot.activeProfile)) {
      return "active";
    }
    return "live";
  }

  function resolveTargetProfiles(snapshot, syncMode, selectedNames) {
    const profiles = Array.isArray(snapshot?.profiles) ? snapshot.profiles : [];
    if (syncMode === "live") return [];
    if (syncMode === "active") {
      const p = profiles.find((x) => x && x.name === snapshot?.activeProfile);
      return p ? [p] : [];
    }
    if (syncMode === "numeric") return listNumericProfiles(profiles);
    if (syncMode === "all") return profiles.filter((p) => p && typeof p.name === "string");
    if (syncMode === "selected") {
      const set = new Set(Array.isArray(selectedNames) ? selectedNames : []);
      return profiles.filter((p) => p && set.has(p.name));
    }
    return [];
  }

  function buildSaveCommands(snapshot, baseConfig, editedConfig, options = {}) {
    const diff = diffConfigPaths(baseConfig, editedConfig);
    if (diff.dirtyCount === 0) {
      return { commands: [], diff, syncedProfiles: [] };
    }
    const syncMode = options.syncMode || "live";
    const liveConfig = mergeConfigChanges(baseConfig, editedConfig, snapshot?.config || baseConfig);
    const commands = [{ type: "updateConfig", config: liveConfig }];
    const targets = resolveTargetProfiles(snapshot, syncMode, options.profileNames);
    const syncedProfiles = [];
    for (const prof of targets) {
      const mergedProfile = mergeConfigChanges(baseConfig, editedConfig, prof.config || {});
      commands.push({ type: "profileSave", name: prof.name, config: mergedProfile });
      syncedProfiles.push(prof.name);
    }
    return { commands, diff, syncedProfiles };
  }

  function buildBatchSyncPlan(sourceConfig, targetEntries, sectionIds, syncMode = "live") {
    const cleanSections = (Array.isArray(sectionIds) ? sectionIds : []).filter((id) =>
      SYNC_SECTIONS.some((s) => s.id === id)
    );
    return (Array.isArray(targetEntries) ? targetEntries : []).map((entry) => {
      const charId = String(entry.charId ?? entry.id ?? "");
      const charName = String(entry.charName ?? entry.name ?? charId);
      const snap = entry.snapshot;
      if (!snap || !isPlainObject(snap.config)) {
        return { charId, charName, commands: [], syncedProfiles: [], skippedReason: "尚未讀取角色設定" };
      }
      if (!cleanSections.length) {
        return { charId, charName, commands: [], syncedProfiles: [], skippedReason: "未勾選任何同步區塊" };
      }
      const nextLive = mergeSectionKeys(snap.config, sourceConfig, cleanSections);
      const commands = [{ type: "updateConfig", config: nextLive }];
      const targets = resolveTargetProfiles(snap, syncMode);
      const syncedProfiles = [];
      for (const prof of targets) {
        const nextProf = mergeSectionKeys(prof.config || {}, sourceConfig, cleanSections);
        commands.push({ type: "profileSave", name: prof.name, config: nextProf });
        syncedProfiles.push(prof.name);
      }
      return { charId, charName, commands, syncedProfiles, skippedReason: "" };
    });
  }

  // T2 list mutation helpers
  function toggleIdInList(list, itemId) {
    const id = Number(itemId);
    if (!Number.isInteger(id) || id <= 0) return uniqueIds(list);
    const cur = uniqueIds(list);
    return cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
  }

  function upsertRestockRule(list, itemId, below, qty) {
    const id = Number(itemId);
    if (!Number.isInteger(id) || id <= 0) return Array.isArray(list) ? clone(list) : [];
    const cleanBelow = clampInt(below, 1, 30000, 10);
    const cleanQty = clampInt(qty, cleanBelow, 30000, Math.max(cleanBelow, 100));
    const cur = Array.isArray(list) ? clone(list) : [];
    const idx = cur.findIndex((r) => r && Number(r.itemId) === id);
    if (idx >= 0) {
      cur[idx] = { ...cur[idx], itemId: id, below: cleanBelow, qty: cleanQty };
    } else {
      cur.push({ itemId: id, below: cleanBelow, qty: cleanQty });
    }
    return cur;
  }

  function removeRestockRule(list, itemId) {
    const id = Number(itemId);
    return (Array.isArray(list) ? list : []).filter((r) => r && Number(r.itemId) !== id).map(clone);
  }

  function upsertMonsterRule(list, rule) {
    const monsterId = Number(rule?.monsterId);
    if (!Number.isInteger(monsterId) || monsterId <= 0) return Array.isArray(list) ? clone(list) : [];
    const action = ["attack", "priority", "defend", "lure", "ignore"].includes(rule.action) ? rule.action : "attack";
    const escape = ["sight", "attacked", "afterTarget"].includes(rule.escape) ? rule.escape : undefined;
    const cur = Array.isArray(list) ? clone(list) : [];
    const idx = cur.findIndex((r) => r && Number(r.monsterId) === monsterId);
    const prev = idx >= 0 ? cur[idx] : {};
    const next = { ...prev, monsterId, action };
    if (escape) next.escape = escape;
    else delete next.escape;
    if (idx >= 0) cur[idx] = next;
    else if (cur.length < 200) cur.push(next);
    return cur;
  }

  function removeMonsterRule(list, monsterId) {
    const id = Number(monsterId);
    return (Array.isArray(list) ? list : []).filter((r) => r && Number(r.monsterId) !== id).map(clone);
  }

  const exported = {
    NUMERIC_PROFILE_RE,
    SYNC_SECTIONS,
    QUIVER_ARROWS,
    clone,
    deepEqual,
    clampInt,
    uniqueIds,
    ensureDraftShape,
    diffConfigPaths,
    mergeConfigChanges,
    mergeSectionKeys,
    listNumericProfiles,
    recommendSyncMode,
    resolveTargetProfiles,
    buildSaveCommands,
    buildBatchSyncPlan,
    toggleIdInList,
    upsertRestockRule,
    removeRestockRule,
    upsertMonsterRule,
    removeMonsterRule,
  };

  root.QuickConfigModel = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
