(function (root) {
  const NUMERIC_PROFILE_RE = /^(0[1-9]|10)$/;

  const SYNC_SECTIONS = [
    { id: "basic.combat", label: "攻擊方式／狂怒", keys: ["combat", "autoBerserk"] },
    { id: "basic.party", label: "組隊協助與輔助", keys: ["partyAssist", "partyAssistSkipEscape", "partyAssistNames", "partySupport"] },
    { id: "basic.stop", label: "復掛／停止條件", keys: ["autoResumeAfterDeath", "deathLimit", "stopOnOverweight", "stopOnNoIncome", "stopAtLv"] },
    { id: "map.lock", label: "固定掛機地圖", keys: ["lockMap"] },
    { id: "map.rotation", label: "官方地圖輪替", keys: ["mapRotation"] },
    { id: "map.monsters", label: "選怪／怪控／覆寫", keys: ["targets", "monsterRules", "lureCount", "mapOverrides"] },
    { id: "recovery.potions", label: "藥水與解異常", keys: ["hpPotion", "spPotion", "buffPotion", "cureItems"] },
    { id: "recovery.sit", label: "坐下與回復順序", keys: ["sit", "recovery"] },
    { id: "escape", label: "逃生與安全防護", keys: ["escape", "siegeThreshold", "autoReturnAfterWing"] },
    { id: "items.sell", label: "回城賣出清單", keys: ["autoSell"] },
    { id: "items.storage", label: "自動存倉與保留量", keys: ["autoStorage"] },
    { id: "items.supply", label: "補貨／即買／箭筒", keys: ["townBuy", "restock", "autoBuy"] },
    { id: "items.loot", label: "撿取／過濾／必撿", keys: ["autoLoot", "lootFilter", "lootPriority", "rarePickup"] },
    { id: "items.misc", label: "負重／修裝／鑑定", keys: ["supplyWeightPercent", "autoRepair", "autoIdentify"] },
    { id: "skills", label: "掛機與切磋技能", keys: ["skills", "duel"] },
    { id: "equip", label: "依怪物換裝規則", keys: ["equipRules"] },
    { id: "homun_pet", label: "生命體與寵物", keys: ["homun", "pet"] },
    { id: "stats", label: "六圍自動配點", keys: ["statsAddAuto"] },
    { id: "macros", label: "巨集與自動切配置", keys: ["macros", "profileSwitch"] },
  ];

  // Legacy coarse group aliases for backward compatibility
  const LEGACY_SECTION_ALIASES = {
    basic: ["basic.combat", "basic.party", "basic.stop"],
    map: ["map.lock", "map.rotation"],
    monsters: ["map.monsters"],
    recovery: ["recovery.potions", "recovery.sit"],
    items: ["items.sell", "items.storage", "items.supply", "items.loot", "items.misc"],
  };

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
    "lootFilter",
    "lootPriority",
    "homun",
    "pet",
    "statsAddAuto",
    "duel",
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

  const GEMSTONE_ITEMS = [
    { id: 715, name: "黃色魔力礦石" },
    { id: 716, name: "紅色魔力礦石" },
    { id: 717, name: "藍色魔力礦石" },
  ];

  const STAT_KEYS = [
    { id: "str", label: "STR" },
    { id: "agi", label: "AGI" },
    { id: "vit", label: "VIT" },
    { id: "int", label: "INT" },
    { id: "dex", label: "DEX" },
    { id: "luk", label: "LUK" },
  ];

  const ELEMENTS = [
    ["neutral", "無"], ["water", "水"], ["earth", "地"], ["fire", "火"], ["wind", "風"],
    ["poison", "毒"], ["holy", "聖"], ["shadow", "暗"], ["ghost", "念"], ["undead", "不死"],
  ];
  const RACES = [
    ["formless", "無形"], ["undead", "不死"], ["brute", "動物"], ["plant", "植物"], ["insect", "昆蟲"],
    ["fish", "魚貝"], ["demon", "惡魔"], ["demihuman", "人形"], ["angel", "天使"], ["dragon", "龍族"],
  ];
  const SIZES = [["small", "小型"], ["medium", "中型"], ["large", "大型"]];

  const MACRO_STEP_DEFS = [
    { do: "skill", label: "施放技能" },
    { do: "item", label: "使用道具" },
    { do: "equip", label: "換上裝備" },
    { do: "unequip", label: "卸下部位" },
    { do: "wait", label: "等待秒數" },
    { do: "fly", label: "蒼蠅翅膀" },
    { do: "butterfly", label: "蝴蝶翅膀" },
    { do: "town", label: "回城補給" },
    { do: "map", label: "切換地圖" },
    { do: "profile", label: "切換配置檔" },
    { do: "macro", label: "接著執行巨集" },
    { do: "homunFeed", label: "餵食生命體" },
    { do: "log", label: "寫入紀錄文字" },
    { do: "stop", label: "停止掛機" },
  ];

  const HOMUN_SKILLS = [
    ["HLIF_HEAL", "治癒之手（麗芙）"],
    ["HLIF_AVOID", "緊急迴避（麗芙）"],
    ["HLIF_CHANGE", "智力變換（麗芙）"],
    ["HAMI_CASTLE", "位置互換（艾米斯可魯）"],
    ["HAMI_DEFENCE", "防禦（艾米斯可魯）"],
    ["HAMI_BLOODLUST", "血的渴望（艾米斯可魯）"],
    ["HFLI_MOON", "月光（飛里樂）"],
    ["HFLI_FLEET", "橫越速度（飛里樂）"],
    ["HFLI_SPEED", "緊急加速（飛里樂）"],
    ["HFLI_SBR44", "S.B.R.44（飛里樂）"],
    ["HVAN_CAPRICE", "善變（巴尼米樂斯）"],
    ["HVAN_CHAOTIC", "混亂的祈福（巴尼米樂斯）"],
    ["HVAN_EXPLOSION", "生物自爆（巴尼米樂斯）"],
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

  function uniqueStrings(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const raw of list) {
      const s = String(raw || "").trim();
      if (s && !seen.has(s)) {
        seen.add(s);
        out.push(s);
      }
    }
    return out;
  }

  function moveItem(arr, fromIdx, toIdx) {
    const copy = Array.isArray(arr) ? arr.slice() : [];
    if (fromIdx < 0 || fromIdx >= copy.length || toIdx < 0 || toIdx >= copy.length || fromIdx === toIdx) return copy;
    const [item] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, item);
    return copy;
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
    const homun = isPlainObject(src.homun) ? src.homun : {};
    const pet = isPlainObject(src.pet) ? src.pet : {};
    const statsAuto = isPlainObject(src.statsAddAuto) ? src.statsAddAuto : {};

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
    if (src.lureCount !== undefined) src.lureCount = clampInt(src.lureCount, 2, 20, 3);
    if (Array.isArray(src.partyAssistNames)) src.partyAssistNames = uniqueStrings(src.partyAssistNames);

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
      ...(isPlainObject(sto.keep) && Object.keys(sto.keep).length ? { keep: clone(sto.keep) } : {}),
    };
    src.autoBuy = {
      ...buy,
      potions: uniqueIds(buy.potions),
      arrows: isPlainObject(buy.arrows)
        ? { ...buy.arrows, enabled: Boolean(buy.arrows.enabled), qty: clampInt(buy.arrows.qty, 1, 30000, 500) }
        : { enabled: false, qty: 500 },
      quivers: uniqueIds(buy.quivers),
      quiverBelow: clampInt(buy.quiverBelow, 0, 30000, 0),
      gems: Array.isArray(buy.gems) ? buy.gems.map((g) => ({
        itemId: Number(g.itemId),
        below: clampInt(g.below, 1, 30000, 20),
        upTo: clampInt(g.upTo, 1, 30000, 100),
      })).filter((g) => [715, 716, 717].includes(g.itemId)) : [],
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
    src.homun = {
      ...homun,
      feedBelow: clampInt(homun.feedBelow, 1, 90, 25),
      restWhenStarving: homun.restWhenStarving !== false,
      fightAboveHp: clampInt(homun.fightAboveHp, 0, 99, 50),
      skills: Array.isArray(homun.skills) ? homun.skills : [],
    };
    src.pet = {
      ...pet,
      autoFeed: pet.autoFeed !== false,
      feedBelow: clampInt(pet.feedBelow, 1, 90, 75),
      capture: Array.isArray(pet.capture) ? pet.capture : [],
    };
    src.statsAddAuto = {
      enabled: Boolean(statsAuto.enabled),
      list: Array.isArray(statsAuto.list) ? statsAuto.list : [],
    };
    src.autoSell = uniqueIds(src.autoSell);
    src.rarePickup = uniqueIds(src.rarePickup);
    src.townBuy = Array.isArray(src.townBuy) ? src.townBuy : [];
    src.restock = Array.isArray(src.restock) ? src.restock : [];
    src.skills = Array.isArray(src.skills) ? src.skills : [];
    src.equipRules = Array.isArray(src.equipRules) ? src.equipRules : [];
    src.monsterRules = Array.isArray(src.monsterRules) ? src.monsterRules : [];
    src.macros = Array.isArray(src.macros) ? src.macros : [];
    src.profileSwitch = Array.isArray(src.profileSwitch) ? src.profileSwitch : [];
    src.mapOverrides = Array.isArray(src.mapOverrides) ? src.mapOverrides : [];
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
    return { dirtyCount: paths.length, paths, changedKeys, changedSections };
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

  function expandSectionIds(sectionIds) {
    const out = new Set();
    for (const id of (Array.isArray(sectionIds) ? sectionIds : [])) {
      if (LEGACY_SECTION_ALIASES[id]) {
        LEGACY_SECTION_ALIASES[id].forEach((sub) => out.add(sub));
      } else if (SYNC_SECTIONS.some((s) => s.id === id)) {
        out.add(id);
      }
    }
    return [...out];
  }

  function mergeSectionKeys(targetConfig, sourceConfig, sectionIds) {
    const next = isPlainObject(targetConfig) ? clone(targetConfig) : {};
    const src = isPlainObject(sourceConfig) ? sourceConfig : {};
    const expanded = expandSectionIds(sectionIds);
    const allowed = new Set();
    for (const id of expanded) {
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
    const cleanSections = expandSectionIds(sectionIds);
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

  // Mutation helpers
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
    if (idx >= 0) cur[idx] = { ...cur[idx], itemId: id, below: cleanBelow, qty: cleanQty };
    else cur.push({ itemId: id, below: cleanBelow, qty: cleanQty });
    return cur;
  }

  function removeRestockRule(list, itemId) {
    const id = Number(itemId);
    return (Array.isArray(list) ? list : []).filter((r) => r && Number(r.itemId) !== id).map(clone);
  }

  function upsertGemRule(gems, itemId, below, upTo) {
    const id = Number(itemId);
    if (![715, 716, 717].includes(id)) return Array.isArray(gems) ? clone(gems) : [];
    const cleanBelow = clampInt(below, 1, 30000, 20);
    const cleanUpTo = clampInt(upTo, cleanBelow, 30000, Math.max(cleanBelow, 100));
    const cur = Array.isArray(gems) ? clone(gems) : [];
    const idx = cur.findIndex((g) => g && Number(g.itemId) === id);
    if (idx >= 0) cur[idx] = { itemId: id, below: cleanBelow, upTo: cleanUpTo };
    else cur.push({ itemId: id, below: cleanBelow, upTo: cleanUpTo });
    return cur;
  }

  function removeGemRule(gems, itemId) {
    const id = Number(itemId);
    return (Array.isArray(gems) ? gems : []).filter((g) => g && Number(g.itemId) !== id).map(clone);
  }

  function setStorageKeep(keepObj, itemId, qty) {
    const next = isPlainObject(keepObj) ? clone(keepObj) : {};
    const id = Number(itemId);
    const n = clampInt(qty, 0, 30000, 0);
    if (n > 0) next[id] = n;
    else delete next[id];
    return Object.keys(next).length ? next : undefined;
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
    if (escape) next.escape = escape; else delete next.escape;
    if (rule.weight !== undefined) {
      const w = Math.round(Number(rule.weight) * 10) / 10;
      if (Number.isFinite(w) && w !== 1 && w >= 0 && w <= 10) next.weight = w;
      else delete next.weight;
    }
    if (rule.minBaseLv !== undefined) {
      const lv = clampInt(rule.minBaseLv, 0, 99, 0);
      if (lv > 0) next.minBaseLv = lv; else delete next.minBaseLv;
    }
    if (rule.hpAbove !== undefined) {
      const hp = clampInt(rule.hpAbove, 0, 100, 0);
      if (hp > 0) next.hpAbove = hp; else delete next.hpAbove;
    }
    if (rule.spAbove !== undefined) {
      const sp = clampInt(rule.spAbove, 0, 100, 0);
      if (sp > 0) next.spAbove = sp; else delete next.spAbove;
    }
    if (idx >= 0) cur[idx] = next;
    else if (cur.length < 200) cur.push(next);
    return cur;
  }

  function removeMonsterRule(list, monsterId) {
    const id = Number(monsterId);
    return (Array.isArray(list) ? list : []).filter((r) => r && Number(r.monsterId) !== id).map(clone);
  }

  function applyMonsterControlPatch(list, monsterId, patch = {}) {
    const id = Number(monsterId);
    if (!Number.isInteger(id) || id <= 0) return Array.isArray(list) ? clone(list) : [];
    const cur = Array.isArray(list) ? clone(list) : [];
    const prev = cur.find((r) => r && Number(r.monsterId) === id);

    // Clicking "預設" (action === "") clears the rule if no escape/weight/advanced threshold remains
    const nextEscape = patch.escape !== undefined ? (patch.escape || undefined) : prev?.escape;
    const nextWeight = patch.weight !== undefined ? Number(patch.weight) : (prev?.weight ?? 1);
    const nextMinLv = patch.minBaseLv !== undefined ? clampInt(patch.minBaseLv, 0, 99, 0) : (prev?.minBaseLv || 0);
    const nextHpAbove = patch.hpAbove !== undefined ? clampInt(patch.hpAbove, 0, 100, 0) : (prev?.hpAbove || 0);
    const nextSpAbove = patch.spAbove !== undefined ? clampInt(patch.spAbove, 0, 100, 0) : (prev?.spAbove || 0);

    const hasNonDefaultMeta = Boolean(
      nextEscape
      || (Number.isFinite(nextWeight) && Math.round(nextWeight * 10) / 10 !== 1)
      || nextMinLv > 0
      || nextHpAbove > 0
      || nextSpAbove > 0
    );

    if (patch.action === "") {
      if (!hasNonDefaultMeta) return removeMonsterRule(cur, id);
      return upsertMonsterRule(cur, {
        monsterId: id,
        action: "attack",
        escape: nextEscape,
        weight: nextWeight,
        minBaseLv: nextMinLv,
        hpAbove: nextHpAbove,
        spAbove: nextSpAbove,
      });
    }

    const nextAction = patch.action !== undefined ? patch.action : (prev?.action || "attack");
    return upsertMonsterRule(cur, {
      monsterId: id,
      action: nextAction,
      escape: nextEscape,
      weight: nextWeight,
      minBaseLv: nextMinLv,
      hpAbove: nextHpAbove,
      spAbove: nextSpAbove,
    });
  }

  function applyBatchMonsterPreset(list, monsters, preset) {
    let next = Array.isArray(list) ? clone(list) : [];
    const items = Array.isArray(monsters) ? monsters : [];
    if (preset === "clear") {
      const idSet = new Set(items.map((m) => Number(m.id)));
      return next.filter((r) => !idSet.has(Number(r.monsterId)));
    }
    for (const m of items) {
      const id = Number(m?.id);
      if (!id) continue;
      const isBoss = m.boss === "mvp" || m.boss === "boss" || m.kind === "mvp" || m.kind === "boss";
      if (preset === "mvp_escape") {
        if (isBoss) next = applyMonsterControlPatch(next, id, { action: "defend", escape: "sight" });
      } else if (preset === "mvp_skip") {
        if (isBoss) next = applyMonsterControlPatch(next, id, { action: "defend", escape: "" });
      } else if (preset === "all_priority") {
        next = applyMonsterControlPatch(next, id, { action: "priority" });
      } else if (preset === "all_defend") {
        next = applyMonsterControlPatch(next, id, { action: "defend" });
      }
    }
    return next;
  }

  function getMapOverrideMonsterRules(cfg, mapId) {
    const mid = String(mapId || "").trim();
    if (!mid || !Array.isArray(cfg?.mapOverrides)) return [];
    const hit = cfg.mapOverrides.find((o) => Array.isArray(o?.maps) && o.maps.includes(mid));
    return Array.isArray(hit?.monsterRules) ? hit.monsterRules : [];
  }

  function setMapOverrideMonsterRules(cfg, mapId, nextRules) {
    const mid = String(mapId || "").trim();
    if (!mid) return;
    if (!Array.isArray(cfg.mapOverrides)) cfg.mapOverrides = [];
    const cleanRules = Array.isArray(nextRules) ? clone(nextRules).slice(0, 40) : [];
    const idx = cfg.mapOverrides.findIndex((o) => Array.isArray(o?.maps) && o.maps.includes(mid));

    if (idx >= 0) {
      const entry = cfg.mapOverrides[idx];
      if (entry.maps.length > 1) {
        // Split this map out cleanly so edits don't accidentally alter sibling maps
        entry.maps = entry.maps.filter((m) => m !== mid);
        if (cleanRules.length && cfg.mapOverrides.length < 12) {
          const cloned = clone(entry);
          cloned.maps = [mid];
          cloned.monsterRules = cleanRules;
          cfg.mapOverrides.splice(idx + 1, 0, cloned);
        }
      } else if (cleanRules.length) {
        entry.monsterRules = cleanRules;
      } else {
        delete entry.monsterRules;
        const hasOther = Boolean(
          entry.lootFilter
          || entry.lootPriority?.rare
          || entry.lootPriority?.items?.length
          || entry.rarePickup?.length
        );
        if (!hasOther) cfg.mapOverrides.splice(idx, 1);
      }
    } else if (cleanRules.length && cfg.mapOverrides.length < 12) {
      cfg.mapOverrides.push({ maps: [mid], monsterRules: cleanRules });
    }
  }

  function ensureMapRotation(cfg) {
    if (!isPlainObject(cfg.mapRotation)) {
      cfg.mapRotation = {
        enabled: false,
        maps: [],
        bossWait: true,
        bossWaitMin: 10,
        leaveAfterMvp: false,
        stayForMvp: false,
        stayForMvpMin: 10,
        skipMvpDown: false,
      };
    }
    if (!Array.isArray(cfg.mapRotation.maps)) cfg.mapRotation.maps = [];
    return cfg.mapRotation;
  }

  function addRotationStop(cfg, mapId, minutes = 10) {
    const rot = ensureMapRotation(cfg);
    const id = String(mapId || "").trim();
    if (!id || rot.maps.length >= 12) return rot;
    rot.maps.push({ mapId: id, minutes: clampInt(minutes, 1, 1440, 10) });
    return rot;
  }

  function cleanCondObject(cond) {
    if (!isPlainObject(cond)) return undefined;
    const out = {};
    for (const [k, v] of Object.entries(cond)) {
      if (v === undefined || v === null || v === "") continue;
      if (Array.isArray(v) && !v.length) continue;
      out[k] = v;
    }
    return Object.keys(out).length ? out : undefined;
  }

  function exportAutoConfigJson(config, meta = {}) {
    return {
      format: "ro-idle-autoconfig",
      version: 1,
      name: String(meta.name || "帳號櫃匯出").slice(0, 40),
      job: String(meta.job || ""),
      exportedAt: Date.now(),
      config: clone(config || {}),
    };
  }

  function parseImportedAutoConfigJson(rawText) {
    const parsed = typeof rawText === "string" ? JSON.parse(rawText) : rawText;
    if (!isPlainObject(parsed)) throw new Error("JSON 格式不正確。");
    if (parsed.format === "ro-idle-autoconfig" && isPlainObject(parsed.config)) {
      return {
        name: String(parsed.name || "匯入設定").trim().slice(0, 40),
        sections: Array.isArray(parsed.sections) ? parsed.sections : null,
        config: clone(parsed.config),
      };
    }
    if (typeof parsed.lockMap === "string" || isPlainObject(parsed.hpPotion) || Array.isArray(parsed.skills)) {
      return { name: "匯入設定", sections: null, config: clone(parsed) };
    }
    throw new Error("這不是有效的掛機設定檔（ro-idle-autoconfig）。");
  }

  const exported = {
    NUMERIC_PROFILE_RE,
    SYNC_SECTIONS,
    QUIVER_ARROWS,
    GEMSTONE_ITEMS,
    STAT_KEYS,
    ELEMENTS,
    RACES,
    SIZES,
    MACRO_STEP_DEFS,
    HOMUN_SKILLS,
    clone,
    deepEqual,
    clampInt,
    uniqueIds,
    uniqueStrings,
    moveItem,
    ensureDraftShape,
    diffConfigPaths,
    mergeConfigChanges,
    expandSectionIds,
    mergeSectionKeys,
    listNumericProfiles,
    recommendSyncMode,
    resolveTargetProfiles,
    buildSaveCommands,
    buildBatchSyncPlan,
    toggleIdInList,
    upsertRestockRule,
    removeRestockRule,
    upsertGemRule,
    removeGemRule,
    setStorageKeep,
    upsertMonsterRule,
    removeMonsterRule,
    applyMonsterControlPatch,
    applyBatchMonsterPreset,
    getMapOverrideMonsterRules,
    setMapOverrideMonsterRules,
    ensureMapRotation,
    addRotationStop,
    cleanCondObject,
    exportAutoConfigJson,
    parseImportedAutoConfigJson,
  };

  root.QuickConfigModel = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
