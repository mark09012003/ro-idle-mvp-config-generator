(function (root) {
  const NUMERIC_PROFILE_RE = /^(0[1-9]|10)$/;

  const SYNC_SECTIONS = [
    { id: "basic.combat", label: "攻擊方式／狂怒", keys: ["combat", "autoBerserk"] },
    { id: "basic.party", label: "組隊協助與輔助", keys: ["partyAssist", "partyAssistSkipEscape", "partyAssistNames", "partySupport"] },
    { id: "basic.stop", label: "復掛／停止條件", keys: ["autoResumeAfterDeath", "deathLimit", "stopOnOverweight", "stopOnNoIncome", "stopAtLv"] },
    { id: "map.lock", label: "固定掛機地圖", keys: ["lockMap"] },
    { id: "map.rotation", label: "地圖輪替", keys: ["mapRotation"] },
    { id: "map.monsters", label: "選怪／怪控／覆寫", keys: ["targets", "monsterRules", "lureCount", "mapOverrides"] },
    { id: "recovery.potions", label: "藥水與解異常", keys: ["hpPotion", "spPotion", "buffPotion", "cureItems"] },
    { id: "recovery.sit", label: "坐下與回復順序", keys: ["sit", "recovery"] },
    { id: "escape", label: "逃生與安全防護", keys: ["escape", "siegeThreshold", "autoReturnAfterWing"] },
    { id: "items.sell", label: "回城賣出清單", keys: ["autoSell"] },
    { id: "items.storage", label: "自動存倉與保留量", keys: ["autoStorage"] },
    { id: "items.supply", label: "補貨／即買／箭筒", keys: ["townBuy", "restock", "autoBuy"] },
    { id: "items.loot", label: "撿取／過濾／必撿", keys: ["autoLoot", "lootFilter", "lootRule", "lootPriority", "rarePickup"] },
    { id: "items.discard", label: "丟棄清單", keys: ["autoDiscard"] },
    { id: "items.misc", label: "負重／修裝／鑑定", keys: ["supplyWeightPercent", "autoRepair", "autoIdentify"] },
    { id: "skills", label: "掛機與切磋技能", keys: ["skills", "duel"] },
    { id: "equip", label: "依怪物換裝規則", keys: ["equipRules"] },
    { id: "homun_pet", label: "生命體與寵物", keys: ["homun", "pet"] },
    { id: "stats", label: "六圍自動配點", keys: ["statsAddAuto"] },
    { id: "macros", label: "巨集與自動切配置", keys: ["macros", "profileSwitch"] },
  ];

  const CLEAR_SECTIONS = [
    { id: "map.lock", tab: "map", label: "固定掛機地圖", keys: ["lockMap"] },
    { id: "map.rotation", tab: "map", label: "地圖輪替", keys: ["mapRotation"] },
    { id: "map.targets", tab: "map", label: "選怪／白黑名單", keys: ["targets", "lureCount"] },
    { id: "map.monsterRules", tab: "map", label: "全域怪物控制", keys: ["monsterRules"] },
    { id: "map.overrides", tab: "map", label: "單一地圖覆寫", keys: ["mapOverrides"] },
    { id: "recovery.potions", tab: "recovery", label: "藥水與解異常", keys: ["hpPotion", "spPotion", "buffPotion", "cureItems"] },
    { id: "recovery.sit", tab: "recovery", label: "坐下與回復順序", keys: ["sit", "recovery"] },
    { id: "escape", tab: "recovery", label: "逃生與安全防護", keys: ["escape", "siegeThreshold", "autoReturnAfterWing"] },
    { id: "basic.stop", tab: "recovery", label: "復掛／停止條件", keys: ["autoResumeAfterDeath", "deathLimit", "stopOnOverweight", "stopOnNoIncome", "stopAtLv"] },
    { id: "items.loot", tab: "items", label: "撿取／過濾／必撿", keys: ["autoLoot", "lootFilter", "lootRule", "lootPriority", "rarePickup"] },
    { id: "items.discard", tab: "items", label: "丟棄清單", keys: ["autoDiscard"] },
    { id: "items.sell", tab: "items", label: "回城賣出清單", keys: ["autoSell"] },
    { id: "items.storage", tab: "items", label: "自動存倉與保留", keys: ["autoStorage"] },
    { id: "items.supply", tab: "items", label: "補貨／即買／箭筒", keys: ["townBuy", "restock", "autoBuy"] },
    { id: "items.misc", tab: "items", label: "負重／修裝／鑑定", keys: ["supplyWeightPercent", "autoRepair", "autoIdentify"] },
    { id: "skills", tab: "skills", label: "掛機與切磋技能", keys: ["skills", "duel"] },
    { id: "equip", tab: "skills", label: "依怪物換裝規則", keys: ["equipRules"] },
    { id: "basic.combat", tab: "party", label: "攻擊方式／狂怒", keys: ["combat", "autoBerserk"] },
    { id: "basic.party", tab: "party", label: "組隊協助與輔助", keys: ["partyAssist", "partyAssistSkipEscape", "partyAssistNames", "partySupport"] },
    { id: "homun_pet", tab: "party", label: "生命體與寵物", keys: ["homun", "pet"] },
    { id: "stats", tab: "party", label: "六圍自動配點", keys: ["statsAddAuto"] },
    { id: "macros", tab: "macros", label: "巨集與自動切配置", keys: ["macros", "profileSwitch"] },
  ];

  const CLEAR_SECTION_ALIASES = {
    "map.monsters": ["map.targets", "map.monsterRules", "map.overrides"],
    monsters: ["map.targets", "map.monsterRules", "map.overrides"],
    basic: ["basic.combat", "basic.party", "basic.stop"],
    map: ["map.lock", "map.rotation"],
    recovery: ["recovery.potions", "recovery.sit"],
    items: ["items.sell", "items.storage", "items.supply", "items.loot", "items.discard", "items.misc"],
  };

  // Legacy coarse group aliases for backward compatibility
  const LEGACY_SECTION_ALIASES = {
    basic: ["basic.combat", "basic.party", "basic.stop"],
    map: ["map.lock", "map.rotation"],
    monsters: ["map.monsters"],
    recovery: ["recovery.potions", "recovery.sit"],
    items: ["items.sell", "items.storage", "items.supply", "items.loot", "items.discard", "items.misc"],
  };

  const TAB_SECTION_MAP = {
    map: { label: "地圖與怪控", sections: ["map.lock", "map.rotation", "map.monsters"] },
    recovery: { label: "喝水與逃生", sections: ["recovery.potions", "recovery.sit", "escape", "basic.stop"] },
    items: { label: "補給與撿取", sections: ["items.loot", "items.discard", "items.sell", "items.storage", "items.supply", "items.misc"] },
    skills: { label: "技能與換裝", sections: ["skills", "equip"] },
    party: { label: "組隊・寵・點", sections: ["basic.combat", "basic.party", "homun_pet", "stats"] },
    macros: { label: "巨集與配置", sections: ["macros"] },
  };

  const SHARED_EXCLUDE_SECTIONS = new Set(["skills", "equip", "stats", "homun_pet"]);

  const SYNC_PRESETS = [
    {
      id: "current_tab",
      label: "目前正在看的頁籤",
      desc: "直接同步你現在打開的這個分頁的全部設定",
      sections: null,
    },
    {
      id: "loot_cleanup",
      label: "掉落與清包",
      desc: "撿取／必撿、丟棄清單、回城賣出、自動存倉",
      sections: ["items.loot", "items.discard", "items.sell", "items.storage"],
    },
    {
      id: "route_monsters",
      label: "地圖路線與怪控",
      desc: "掛機地圖、地圖輪替、選怪、怪控與單圖覆寫",
      sections: ["map.lock", "map.rotation", "map.monsters"],
    },
    {
      id: "survival",
      label: "喝水與保命",
      desc: "HP/SP/輔助藥水、解異常、坐下、逃生與復掛停止",
      sections: ["recovery.potions", "recovery.sit", "escape", "basic.stop"],
    },
    {
      id: "shared_all",
      label: "全部共用設定",
      desc: "同步除技能、換裝、六圍配點、寵物生命體以外的所有設定",
      sections: SYNC_SECTIONS.map((s) => s.id).filter((id) => !SHARED_EXCLUDE_SECTIONS.has(id)),
    },
  ];

  function getSyncPresetSections(presetId, tabId = "map") {
    if (presetId === "current_tab") {
      return [...(TAB_SECTION_MAP[tabId]?.sections || TAB_SECTION_MAP.map.sections)];
    }
    const found = SYNC_PRESETS.find((p) => p.id === presetId);
    return found && Array.isArray(found.sections) ? [...found.sections] : [];
  }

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
    { id: 1750 },
    { id: 1770 },
    { id: 1753 },
    { id: 1765 },
    { id: 1752 },
    { id: 1751 },
    { id: 1755 },
    { id: 1756 },
    { id: 1754 },
    { id: 1767 },
    { id: 1757 },
    { id: 1762 },
    { id: 1772 },
  ];

  const QUIVER_TO_ARROW = {
    12004: 1750,
    12005: 1770,
    12006: 1753,
    12007: 1765,
    12008: 1752,
    12009: 1751,
    12010: 1755,
    12011: 1756,
    12012: 1754,
    12013: 1767,
    12014: 1757,
    12015: 1762,
    12183: 1772,
  };

  const ARROW_TO_QUIVER = Object.fromEntries(
    Object.entries(QUIVER_TO_ARROW).map(([q, a]) => [Number(a), Number(q)])
  );

  function hasArrowQuiver(itemId) {
    return Boolean(ARROW_TO_QUIVER[Number(itemId)]);
  }

  // Runtime-populated world stage & region definitions (parsed dynamically from playpq.com gameplay bundle)
  const DEFAULT_WORLD_STAGE = 8;

  function hashMaskRegion(rawName) {
    const str = `region/${String(rawName)}`;
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 16777619);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return "#" + ((h ^ (h >>> 16)) >>> 0).toString(36).toUpperCase().padStart(7, "0");
  }

  let runtimeWorldMeta = {
    stages: [],
    regionRules: [],
    defaultSwitches: null,
  };

  function compileWorldMeta(meta) {
    if (!meta || typeof meta !== "object") {
      return { stages: [], regionRules: [], defaultSwitches: null };
    }
    const stages = [];
    for (const s of (Array.isArray(meta.stages) ? meta.stages : [])) {
      if (!s || !Number.isInteger(Number(s.stage))) continue;
      let maps = s.maps instanceof RegExp ? s.maps : null;
      if (!maps && typeof s.mapsPattern === "string" && s.mapsPattern) {
        try { maps = new RegExp(s.mapsPattern, s.mapsFlags || ""); } catch {}
      }
      if (!maps) continue;
      stages.push({
        stage: Number(s.stage),
        ep: String(s.ep || ""),
        title: String(s.title || ""),
        maps,
      });
    }
    stages.sort((a, b) => a.stage - b.stage);
    const regionRules = [];
    for (const r of (Array.isArray(meta.regionRules) ? meta.regionRules : [])) {
      if (!Array.isArray(r) || r.length < 2) continue;
      let re = r[1] instanceof RegExp ? r[1] : null;
      if (!re && typeof r[1] === "string" && r[1]) {
        try { re = new RegExp(r[1]); } catch {}
      }
      if (!re) continue;
      const disp = String(r[0] || "");
      const hashed = typeof r[2] === "string" && r[2] ? r[2] : hashMaskRegion(disp);
      regionRules.push([disp, re, hashed]);
    }
    return {
      stages,
      regionRules,
      defaultSwitches: meta.defaultSwitches && typeof meta.defaultSwitches === "object"
        ? meta.defaultSwitches
        : null,
    };
  }

  function setWorldMeta(meta) {
    runtimeWorldMeta = compileWorldMeta(meta);
    return runtimeWorldMeta;
  }

  function getWorldMeta() {
    return runtimeWorldMeta;
  }

  function getMapStage(mapId, meta = null) {
    const src = meta ? compileWorldMeta(meta) : runtimeWorldMeta;
    if (!src.stages.length) return null;
    const id = String(mapId || "");
    const hit = src.stages.find((s) => s.maps.test(id));
    return hit ? hit.stage : src.stages[src.stages.length - 1].stage;
  }

  function getMapRegionEntry(mapId, meta = null) {
    const src = meta ? compileWorldMeta(meta) : runtimeWorldMeta;
    const id = String(mapId || "");
    return src.regionRules.find(([, re]) => re.test(id)) || null;
  }

  function getMapRegion(mapId, meta = null) {
    const hit = getMapRegionEntry(mapId, meta);
    return hit ? hit[0] : "其他";
  }

  function getStageLabel(stage, meta = null) {
    if (stage === null) return "全階段開放";
    const src = meta ? compileWorldMeta(meta) : runtimeWorldMeta;
    const def = src.stages.find((s) => s.stage === Number(stage));
    if (def?.title) return `階段 ${def.stage}（${def.title}）`;
    if (def?.ep) return `階段 ${def.stage}（${def.ep}）`;
    return `階段 ${stage}`;
  }

  function isMapOpenInWorld(mapId, worldSwitches = null, meta = null) {
    if (!mapId) return true;
    const src = meta ? compileWorldMeta(meta) : runtimeWorldMeta;
    const sw = worldSwitches && typeof worldSwitches === "object"
      ? worldSwitches
      : (src.defaultSwitches || { stage: DEFAULT_WORLD_STAGE, mapRegions: {} });
    const regEntry = getMapRegionEntry(mapId, meta);
    if (regEntry) {
      const [disp, , hashed] = regEntry;
      if (sw.mapRegionsHashed && typeof sw.mapRegionsHashed === "object") {
        if (sw.mapRegionsHashed[hashed] === false) return false;
      }
      if (sw.mapRegions && typeof sw.mapRegions === "object") {
        if (sw.mapRegions[disp] === false || sw.mapRegions[hashed] === false) return false;
        for (const [k, v] of Object.entries(sw.mapRegions)) {
          if (v === false && hashMaskRegion(k) === hashed) return false;
        }
      }
    }
    if (sw.stage !== null && sw.stage !== undefined) {
      const stageNum = Number(sw.stage);
      if (Number.isInteger(stageNum) && stageNum >= 1) {
        const mapStage = getMapStage(mapId, meta);
        if (mapStage !== null && mapStage > stageNum) return false;
      }
    }
    return true;
  }

  /**
   * Parses live playpq.com frontend gameplay bundle JS to automatically detect
   * current WORLD_STAGE and mapRegions switches with zero manual updates.
   */
  function parseWorldSwitchesFromBundle(jsText) {
    const src = String(jsText || "");
    if (!src) return null;
    let stage = undefined;
    const mStage = src.match(/RO_CONTENT_STAGE\s*\?\s*Number\([^)]+\)\s*:\s*null\s*:\s*(\d+|null)\s*\}/)
      || src.match(/WORLD_STAGE\s*=\s*(\d+|null)\b/);
    if (mStage) {
      stage = mStage[1] === "null" ? null : Number(mStage[1]);
    }
    let mapRegions = null;
    const mReg = src.match(/mapRegions\s*:\s*\{([^}]+)\}/);
    if (mReg) {
      mapRegions = {};
      const entryRe = /(?:"([^"]+)"|'([^']+)'|([^\s:,{}]+))\s*:\s*(!0|!1|true|false)/g;
      let match;
      while ((match = entryRe.exec(mReg[1])) !== null) {
        const name = match[1] || match[2] || match[3];
        const val = match[4] === "!0" || match[4] === "true";
        if (name) mapRegions[name] = val;
      }
    }
    if (stage === undefined && !mapRegions) return null;
    return {
      stage: stage === undefined ? DEFAULT_WORLD_STAGE : stage,
      mapRegions: mapRegions || {},
    };
  }

  const OVERRIDE_PICK_MAX = 50;
  const OVERRIDE_LOOT_MAX = 200;
  const GLOBAL_PICK_MAX = 200;
  const GLOBAL_LOOT_MAX = 500;

  const ITEM_CAT_LABELS = {
    all: "全部分類",
    card: "卡片",
    equipment: "裝備",
    material: "材料",
    consumable: "消耗品",
    ammo: "箭矢",
    etc: "其他",
  };

  const GEMSTONE_ITEMS = [
    { id: 715 },
    { id: 716 },
    { id: 717 },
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
    { do: "fly", label: "隨機瞬移", itemId: 601 },
    { do: "butterfly", label: "返回城鎮", itemId: 602 },
    { do: "town", label: "回城補給" },
    { do: "map", label: "切換地圖" },
    { do: "profile", label: "切換配置檔" },
    { do: "macro", label: "接著執行巨集" },
    { do: "homunFeed", label: "餵食生命體" },
    { do: "log", label: "寫入紀錄文字" },
    { do: "stop", label: "停止掛機" },
  ];

  // Homunculus skill IDs paired with their species prefix (display names resolved from runtime catalog cache).
  const HOMUN_SKILLS = [
    ["HLIF_HEAL", "HLIF"],
    ["HLIF_AVOID", "HLIF"],
    ["HLIF_CHANGE", "HLIF"],
    ["HAMI_CASTLE", "HAMI"],
    ["HAMI_DEFENCE", "HAMI"],
    ["HAMI_BLOODLUST", "HAMI"],
    ["HFLI_MOON", "HFLI"],
    ["HFLI_FLEET", "HFLI"],
    ["HFLI_SPEED", "HFLI"],
    ["HFLI_SBR44", "HFLI"],
    ["HVAN_CAPRICE", "HVAN"],
    ["HVAN_CHAOTIC", "HVAN"],
    ["HVAN_EXPLOSION", "HVAN"],
  ];

  // Official SUPPORT_SCOPE matching ro-src/src/game/combat/skillEffects.ts
  const SUPPORT_SCOPE = {
    PF_SOULCHANGE: "others",
    SA_DISPELL: "others",
    AS_ENCHANTPOISON: "single",
    HP_ASSUMPTIO: "single",
    SN_WINDWALK: "party",
    AL_HEAL: "single",
    AM_POTIONPITCHER: "single",
    CR_SLIMPITCHER: "party",
    CR_FULLPROTECTION: "single",
    AM_CP_WEAPON: "single",
    AM_CP_SHIELD: "single",
    AM_CP_ARMOR: "single",
    AM_CP_HELM: "single",
    AL_BLESSING: "single",
    AL_INCAGI: "single",
    AL_ANGELUS: "party",
    AL_CURE: "single",
    TF_DETOXIFY: "single",
    PR_STRECOVERY: "others",
    PR_SLOWPOISON: "single",
    PR_IMPOSITIO: "single",
    PR_SUFFRAGIUM: "single",
    PR_ASPERSIO: "single",
    PR_BENEDICTIO: "party",
    SA_VOLCANO: "party",
    SA_DELUGE: "party",
    SA_VIOLENTGALE: "party",
    SA_LANDPROTECTOR: "party",
    SA_FLAMELAUNCHER: "single",
    SA_FROSTWEAPON: "single",
    SA_LIGHTNINGLOADER: "single",
    SA_SEISMICWEAPON: "single",
    PR_SANCTUARY: "party",
    PR_KYRIE: "single",
    MG_SAFETYWALL: "single",
    AL_PNEUMA: "single",
    PR_MAGNIFICAT: "party",
    PR_GLORIA: "party",
    ALL_RESURRECTION: "others",
    BS_ADRENALINE: "party",
    BS_WEAPONPERFECT: "party",
    BS_OVERTHRUST: "party",
    CR_PROVIDENCE: "others",
    CR_DEVOTION: "others",
    CG_MARIONETTE: "others",
    PF_FOGWALL: "party",
  };

  const HEAL_TOO = {
    AL_BLESSING: "解詛咒、石化",
    SA_DISPELL: "對隊友解異常（最後手段）",
    MO_ABSORBSPIRITS: "自己的氣彈換 SP",
  };

  const AILMENT_LABELS = {
    deadlyPoison: "致命毒", poison: "中毒", stun: "暈眩", sleep: "睡眠", silence: "沉默",
    blind: "黑暗", curse: "詛咒", stoneWait: "石化中", stone: "石化", freeze: "冰凍",
    provoke: "挑釁", spiderweb: "易燃之網", decagi: "緩速術", aeterna: "天使之怒",
    slowcast: "減緩詠唱", quagmire: "泥沼地", bleeding: "出血", criticalWound: "致命傷口",
    stop: "無法移動", confusion: "混亂", changeUndead: "不死屬性",
    stripWeapon: "武器被卸除", stripShield: "盾牌被卸除", stripArmor: "鎧甲被卸除",
    stripHelm: "頭盔被卸除", landProtector: "地元素領域", closeConfine: "緊閉牢籠",
  };

  const MOB_STATUS_LABELS = {
    tigerRoot: "伏虎束縛", jointBeat: "關節破壞", stun: "暈眩", freeze: "冰凍",
    stoneWait: "石化中", stone: "石化", deadlyPoison: "致命毒", poison: "中毒",
    blind: "黑暗", decagi: "緩速", provoke: "挑釁", crucis: "天使之光",
    agiup: "加速", autoguard: "自動防禦", endure: "霸體", adrenaline: "速度激發",
    incagi: "加速術", defender: "光之盾", hiding: "隱匿", cloaking: "偽裝",
    assumptio: "聖母之祈福", reflectShield: "反射盾", safetywall: "暗之障壁",
    pneuma: "光之障壁", quagmire: "泥沼地", sleep: "睡眠", silence: "沉默",
    aeterna: "天使之怒", curse: "詛咒", bleeding: "出血", mindBreaker: "精神撼動",
    spiderweb: "易燃之網", fogwall: "薄霧牆", blessing: "天使之賜福",
    criticalWound: "致命傷口", stripWeapon: "卸除武器", stripShield: "卸除盾牌",
    stripArmor: "卸除鎧甲", stripHelm: "卸除頭盔",
  };

  // Job family IDs paired with optional transcendent counterpart (labels resolved from runtime jobLabels).
  const JOB_FAMILY_DEFS = [
    ["swordman", null], ["knight", "lord_knight"], ["crusader", "paladin"],
    ["mage", null], ["wizard", "high_wizard"], ["sage", "professor"],
    ["archer", null], ["hunter", "sniper"], ["bard", "clown"], ["dancer", "gypsy"],
    ["acolyte", null], ["priest", "high_priest"], ["monk", "champion"],
    ["merchant", null], ["blacksmith", "whitesmith"], ["alchemist", "creator"],
    ["thief", null], ["assassin", "assassin_cross"], ["rogue", "stalker"],
  ];

  function formatJobFamilyLabel(jobId, jobLabels = null) {
    const id = String(jobId || "");
    const labels = jobLabels && typeof jobLabels === "object"
      ? jobLabels
      : (root.AccountVault?.getJobLabels?.() || {});
    const def = JOB_FAMILY_DEFS.find(([base]) => base === id);
    const baseName = labels[id] || "";
    if (!def) return baseName || id;
    const [, transId] = def;
    if (!transId) return baseName ? `${baseName}系` : id;
    const transName = labels[transId] || "";
    if (baseName && transName && baseName !== transName) return `${baseName}／${transName}`;
    return baseName || transName || id;
  }

  function getJobFamilyOptions(jobLabels = null) {
    return JOB_FAMILY_DEFS.map(([id]) => [id, formatJobFamilyLabel(id, jobLabels)]);
  }

  const JOB_FAMILY_OPTIONS = JOB_FAMILY_DEFS.map(([id]) => [id, id]);

  // Official add-on-demand condition blocks matching ConditionBlocks.tsx
  const COND_BLOCK_DEFS = [
    // 自己
    { key: "hpAbove", label: "自己 HP ≥ %", group: "自己", type: "num", min: 0, max: 100, defaultVal: 50, unit: "%" },
    { key: "hpBelow", label: "自己 HP < %", group: "自己", type: "num", min: 0, max: 100, defaultVal: 50, unit: "%" },
    { key: "spAbove", label: "自己 SP ≥ %", group: "自己", type: "num", min: 0, max: 100, defaultVal: 30, unit: "%" },
    { key: "spBelow", label: "自己 SP < %", group: "自己", type: "num", min: 0, max: 100, defaultVal: 50, unit: "%" },
    { key: "selfHas", label: "自己有這些狀態", group: "自己", type: "statusList", defaultVal: [] },
    { key: "selfLacks", label: "自己沒有這些狀態", group: "自己", type: "statusList", defaultVal: [] },
    { key: "spheresAtLeast", label: "氣彈 ≥ 顆", group: "自己", type: "num", min: 0, max: 5, defaultVal: 5, unit: "顆" },
    { key: "spheresBelow", label: "氣彈 < 顆", group: "自己", type: "num", min: 0, max: 5, defaultVal: 5, unit: "顆" },
    { key: "performingSec", label: "演奏已超過", group: "自己", type: "num", min: 1, max: 300, defaultVal: 25, unit: "秒" },
    { key: "afterSkill", label: "上一招是", group: "自己", type: "skillList", defaultVal: [] },
    { key: "engaged", label: "交戰狀態", group: "自己", type: "bool", trueLabel: "交戰中", falseLabel: "非交戰", defaultVal: true },
    { key: "minIntervalSec", label: "兩次至少間隔", group: "自己", type: "num", min: 1, max: 3600, defaultVal: 5, unit: "秒" },
    { key: "refreshBeforeSec", label: "Buff 提前刷新", group: "自己", type: "num", min: 0, max: 600, defaultVal: 10, unit: "秒" },
    { key: "weightAbove", label: "負重 ≥ %", group: "自己", type: "num", min: 0, max: 100, defaultVal: 50, unit: "%" },
    { key: "weightBelow", label: "負重 < %", group: "自己", type: "num", min: 0, max: 100, defaultVal: 50, unit: "%" },
    { key: "inTown", label: "城鎮狀態", group: "自己", type: "bool", trueLabel: "在城鎮", falseLabel: "不在城鎮", defaultVal: false },
    { key: "maps", label: "只在這些地圖", group: "自己", type: "mapList", defaultVal: [] },
    // 隊友
    { key: "allyHas", label: "隊友身上有狀態", group: "隊友", type: "statusList", defaultVal: [] },
    { key: "allyLacks", label: "隊友身上都沒有", group: "隊友", type: "statusList", defaultVal: [] },
    { key: "allyAnyLacks", label: "有隊友身上沒有", group: "隊友", type: "statusList", defaultVal: [] },
    { key: "allyHpBelow", label: "有隊友 HP < %", group: "隊友", type: "num", min: 1, max: 100, defaultVal: 50, unit: "%" },
    { key: "allyDead", label: "有同圖隊友死亡", group: "隊友", type: "bool", trueLabel: "成立", falseLabel: "不成立", defaultVal: true },
    { key: "allyTargetHpBelow", label: "目標隊友 HP < %", group: "隊友", type: "num", min: 1, max: 100, defaultVal: 60, unit: "%" },
    { key: "allyTargetSpBelow", label: "目標隊友 SP < %", group: "隊友", type: "num", min: 1, max: 100, defaultVal: 30, unit: "%" },
    { key: "allyTargetHas", label: "目標隊友有狀態", group: "隊友", type: "statusList", defaultVal: [] },
    { key: "allyTargetLacks", label: "目標隊友沒有狀態", group: "隊友", type: "statusList", defaultVal: [] },
    { key: "allyTargetJobs", label: "目標隊友是職業", group: "隊友", type: "jobList", defaultVal: [] },
    { key: "allyTargetNotJobs", label: "目標隊友不是職業", group: "隊友", type: "jobList", defaultVal: [] },
    { key: "inParty", label: "隊伍狀態", group: "隊友", type: "bool", trueLabel: "在隊伍中", falseLabel: "不在隊伍", defaultVal: false },
    { key: "partyAtLeast", label: "同圖隊友 ≥ 位", group: "隊友", type: "num", min: 0, max: 12, defaultVal: 1, unit: "位" },
    { key: "partyBelow", label: "同圖隊友 < 位", group: "隊友", type: "num", min: 1, max: 12, defaultVal: 1, unit: "位" },
    { key: "partyAttackersMin", label: "打隊伍的怪 ≥ 隻", group: "隊友", type: "num", min: 0, max: 30, defaultVal: 3, unit: "隻" },
    { key: "partyAttackersMax", label: "打隊伍的怪 ≤ 隻", group: "隊友", type: "num", min: 0, max: 30, defaultVal: 0, unit: "隻" },
    // 正在打的怪
    { key: "targetHpAbove", label: "目標 HP ≥ %", group: "正在打的怪", type: "num", min: 0, max: 100, defaultVal: 50, unit: "%" },
    { key: "targetHpBelow", label: "目標 HP < %", group: "正在打的怪", type: "num", min: 0, max: 100, defaultVal: 30, unit: "%" },
    { key: "targetHas", label: "目標有這些狀態", group: "正在打的怪", type: "mobStatusList", defaultVal: [] },
    { key: "targetLacks", label: "目標沒有這些狀態", group: "正在打的怪", type: "mobStatusList", defaultVal: [] },
    { key: "monsters", label: "指定目標怪物", group: "正在打的怪", type: "monsterList", defaultVal: [] },
    { key: "elements", label: "目標屬性", group: "正在打的怪", type: "enumList", options: ELEMENTS, defaultVal: [] },
    { key: "races", label: "目標種族", group: "正在打的怪", type: "enumList", options: RACES, defaultVal: [] },
    { key: "sizes", label: "目標體型", group: "正在打的怪", type: "enumList", options: SIZES, defaultVal: [] },
    { key: "boss", label: "目標 Boss", group: "正在打的怪", type: "bool", trueLabel: "僅 Boss", falseLabel: "僅非 Boss", defaultVal: false },
    { key: "targetAggro", label: "目標正在打我", group: "正在打的怪", type: "bool", trueLabel: "打我", falseLabel: "沒打我", defaultVal: true },
    { key: "targetOnAlly", label: "目標正在打隊友", group: "正在打的怪", type: "bool", trueLabel: "打隊友", falseLabel: "沒打隊友", defaultVal: true },
    { key: "targetMisses", label: "對目標打空 ≥ 次", group: "正在打的怪", type: "num", min: 1, max: 50, defaultVal: 3, unit: "次" },
    // 周圍
    { key: "minEnemies", label: "身邊打我怪 ≥ 隻", group: "周圍", type: "num", min: 0, max: 30, defaultVal: 2, unit: "隻" },
    { key: "maxEnemies", label: "身邊打我怪 ≤ 隻", group: "周圍", type: "num", min: 0, max: 30, defaultVal: 1, unit: "隻" },
    { key: "nearMonsters", label: "身邊有這些怪", group: "周圍", type: "monsterList", defaultVal: [] },
    { key: "notNearMonsters", label: "身邊沒有這些怪", group: "周圍", type: "monsterList", defaultVal: [] },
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
    const cleanDiscard = uniqueIds(src.autoDiscard).slice(0, GLOBAL_LOOT_MAX);
    if (cleanDiscard.length) src.autoDiscard = cleanDiscard;
    else delete src.autoDiscard;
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

  function expandClearSectionIds(sectionIds) {
    const out = new Set();
    for (const id of (Array.isArray(sectionIds) ? sectionIds : [])) {
      if (CLEAR_SECTION_ALIASES[id]) {
        CLEAR_SECTION_ALIASES[id].forEach((sub) => out.add(sub));
      } else if (CLEAR_SECTIONS.some((s) => s.id === id)) {
        out.add(id);
      }
    }
    return [...out];
  }

  function clearConfigSections(rawConfig, sectionIds) {
    const next = isPlainObject(rawConfig) ? clone(rawConfig) : {};
    const expanded = expandClearSectionIds(sectionIds);
    if (!expanded.length) return next;
    const cleanDefaults = ensureDraftShape({});
    const keysToClear = new Set();
    for (const id of expanded) {
      const def = CLEAR_SECTIONS.find((s) => s.id === id);
      if (def) def.keys.forEach((k) => keysToClear.add(k));
    }
    for (const k of keysToClear) {
      if (Object.prototype.hasOwnProperty.call(cleanDefaults, k)) {
        next[k] = clone(cleanDefaults[k]);
      } else {
        delete next[k];
      }
    }
    return next;
  }

  function summarizeClearSections(rawConfig) {
    const cur = ensureDraftShape(rawConfig || {});
    const clean = ensureDraftShape({});
    const out = {};
    for (const sec of CLEAR_SECTIONS) {
      let changed = false;
      for (const k of sec.keys) {
        if (!deepEqual(cur[k], clean[k])) {
          changed = true;
          break;
        }
      }
      let badge = "";
      if (changed) {
        if (sec.id === "map.lock") badge = cur.lockMap || "已設";
        else if (sec.id === "map.rotation") badge = `${cur.mapRotation?.maps?.length || 0}站`;
        else if (sec.id === "map.monsterRules") badge = `${cur.monsterRules?.length || 0}隻`;
        else if (sec.id === "map.overrides") badge = `${cur.mapOverrides?.length || 0}張`;
        else if (sec.id === "map.targets") {
          const n = (cur.targets?.whitelist?.length || 0) + (cur.targets?.blacklist?.length || 0);
          badge = n ? `${n}隻` : "已設";
        } else if (sec.id === "items.discard") badge = `${cur.autoDiscard?.length || 0}項`;
        else if (sec.id === "items.sell") badge = `${cur.autoSell?.length || 0}項`;
        else if (sec.id === "items.storage") badge = cur.autoStorage?.items?.length ? `${cur.autoStorage.items.length}項` : "已設";
        else if (sec.id === "items.supply") {
          const n = (cur.townBuy?.length || 0) + (cur.restock?.length || 0) + (cur.autoBuy?.gems?.length || 0);
          badge = n ? `${n}項` : "已設";
        } else if (sec.id === "items.loot") {
          const n = (cur.rarePickup?.length || 0) + (cur.lootFilter?.items?.length || 0) + (cur.lootPriority?.items?.length || 0);
          badge = n ? `${n}項` : "已設";
        } else if (sec.id === "skills") badge = cur.skills?.length ? `${cur.skills.length}招` : "已設";
        else if (sec.id === "equip") badge = `${cur.equipRules?.length || 0}條`;
        else if (sec.id === "stats") badge = cur.statsAddAuto?.list?.length ? `${cur.statsAddAuto.list.length}條` : "已設";
        else if (sec.id === "macros") {
          const n = (cur.macros?.length || 0) + (cur.profileSwitch?.length || 0);
          badge = n ? `${n}條` : "已設";
        } else {
          badge = "已設";
        }
      }
      out[sec.id] = { hasContent: changed, badge };
    }
    return out;
  }

  function buildBatchClearPlan(targetEntries, sectionIds, syncMode = "active") {
    const expanded = expandClearSectionIds(sectionIds);
    const plans = [];
    for (const entry of (Array.isArray(targetEntries) ? targetEntries : [])) {
      const snap = entry?.snapshot;
      if (!snap || !snap.config) {
        plans.push({
          charId: entry?.charId,
          charName: entry?.charName || "",
          commands: [],
          skippedReason: "無法讀取設定",
        });
        continue;
      }
      if (!expanded.length) {
        plans.push({
          charId: entry.charId,
          charName: entry.charName || "",
          commands: [],
          skippedReason: "未選取區塊",
        });
        continue;
      }
      const commands = [];
      const liveCleared = clearConfigSections(snap.config, expanded);
      if (!deepEqual(ensureDraftShape(snap.config), ensureDraftShape(liveCleared))) {
        commands.push({ type: "updateConfig", config: liveCleared });
      }
      const profiles = resolveTargetProfiles(snap, syncMode);
      const syncedProfiles = [];
      for (const prof of profiles) {
        const profCleared = clearConfigSections(prof.config || {}, expanded);
        if (!deepEqual(ensureDraftShape(prof.config || {}), ensureDraftShape(profCleared))) {
          commands.push({ type: "profileSave", name: prof.name, config: profCleared });
          syncedProfiles.push(prof.name);
        }
      }
      plans.push({
        charId: entry.charId,
        charName: entry.charName || "",
        commands,
        syncedProfiles,
        clearedLiveConfig: liveCleared,
        skippedReason: commands.length ? "" : "原本已為空",
      });
    }
    return plans;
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

  function recommendSyncMode(snapshot, diff) {
    const profiles = Array.isArray(snapshot?.profiles) ? snapshot.profiles : [];
    const numeric = listNumericProfiles(profiles);
    if (numeric.length >= 2 && !diff?.changedKeys?.includes("mapOverrides")) return "numeric";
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

  function profileDraftCommand(snapshot, name, base, draft) {
    const profile = snapshot?.profiles?.find(p => p.name === name);
    if (!isPlainObject(profile?.config)) throw new Error("找不到配置內容，請重新讀取");
    const config = mergeConfigChanges(base, draft, profile.config);
    // Automatic profile switching is shared by the character, outside individual profiles.
    delete config.profileSwitch;
    return { type: "profileSave", name, config };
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

  function applyIdArrayDelta(baseArr, editedArr, targetArr, maxLen = 0) {
    const baseIds = uniqueIds(baseArr);
    const editedIds = uniqueIds(editedArr);
    const baseSet = new Set(baseIds);
    const editedSet = new Set(editedIds);
    const added = editedIds.filter((id) => !baseSet.has(id));
    const removed = new Set(baseIds.filter((id) => !editedSet.has(id)));
    const kept = uniqueIds(targetArr).filter((id) => !removed.has(id));
    const merged = uniqueIds([...kept, ...added]);
    return maxLen > 0 ? merged.slice(0, maxLen) : merged;
  }

  function applyStringArrayDelta(baseArr, editedArr, targetArr) {
    const baseList = uniqueStrings(baseArr);
    const editedList = uniqueStrings(editedArr);
    const baseSet = new Set(baseList);
    const editedSet = new Set(editedList);
    const added = editedList.filter((s) => !baseSet.has(s));
    const removed = new Set(baseList.filter((s) => !editedSet.has(s)));
    return uniqueStrings([...uniqueStrings(targetArr).filter((s) => !removed.has(s)), ...added]);
  }

  function applyKeyedRuleDelta(baseArr, editedArr, targetArr, keyField) {
    const toMap = (arr) => {
      const m = new Map();
      for (const row of (Array.isArray(arr) ? arr : [])) {
        if (!row || row[keyField] == null) continue;
        m.set(Number(row[keyField]), row);
      }
      return m;
    };
    const baseMap = toMap(baseArr);
    const editedMap = toMap(editedArr);
    const removed = new Set();
    const upserted = new Map();
    for (const [k, bv] of baseMap.entries()) {
      if (!editedMap.has(k)) removed.add(k);
      else if (!deepEqual(bv, editedMap.get(k))) upserted.set(k, clone(editedMap.get(k)));
    }
    for (const [k, ev] of editedMap.entries()) {
      if (!baseMap.has(k)) upserted.set(k, clone(ev));
    }
    const out = [];
    const seen = new Set();
    for (const row of (Array.isArray(targetArr) ? targetArr : [])) {
      if (!row || row[keyField] == null) continue;
      const k = Number(row[keyField]);
      if (removed.has(k)) continue;
      seen.add(k);
      out.push(upserted.has(k) ? upserted.get(k) : clone(row));
    }
    for (const [k, row] of upserted.entries()) {
      if (!seen.has(k)) out.push(row);
    }
    return out;
  }

  function applyLootFilterDelta(baseFilter, editedFilter, targetFilter, maxLen) {
    if (editedFilter === undefined) {
      if (baseFilter && targetFilter && baseFilter.mode === targetFilter.mode) {
        const nextItems = applyIdArrayDelta(baseFilter.items, [], targetFilter.items, maxLen);
        const nextSkipRare = baseFilter.skipRare ? undefined : targetFilter.skipRare;
        if (!nextItems.length && !nextSkipRare) return undefined;
        return {
          mode: targetFilter.mode,
          items: nextItems,
          ...(nextSkipRare ? { skipRare: true } : {}),
        };
      }
      return undefined;
    }
    if (!isPlainObject(targetFilter) || (baseFilter && baseFilter.mode !== editedFilter.mode) || targetFilter.mode !== editedFilter.mode) {
      return clone(editedFilter);
    }
    const nextItems = applyIdArrayDelta(baseFilter?.items, editedFilter.items, targetFilter.items, maxLen);
    const nextSkipRare = baseFilter?.skipRare !== editedFilter.skipRare ? editedFilter.skipRare : targetFilter.skipRare;
    if (editedFilter.mode === "except" && !nextItems.length && !nextSkipRare) return undefined;
    return {
      mode: editedFilter.mode,
      items: nextItems,
      ...(nextSkipRare ? { skipRare: true } : {}),
    };
  }

  function applyLootPriorityDelta(basePrio, editedPrio, targetPrio, maxLen) {
    if (editedPrio === undefined) {
      if (basePrio && targetPrio) {
        const nextItems = applyIdArrayDelta(basePrio.items, [], targetPrio.items, maxLen);
        const nextRare = basePrio.rare ? undefined : targetPrio.rare;
        if (!nextItems.length && !nextRare) return undefined;
        return { ...(nextRare ? { rare: true } : {}), items: nextItems };
      }
      return undefined;
    }
    const baseItems = basePrio?.items || [];
    const targetItems = targetPrio?.items || [];
    const nextItems = applyIdArrayDelta(baseItems, editedPrio.items, targetItems, maxLen);
    const nextRare = Boolean(basePrio?.rare) !== Boolean(editedPrio.rare) ? Boolean(editedPrio.rare) : Boolean(targetPrio?.rare);
    if (!nextItems.length && !nextRare) return undefined;
    return { ...(nextRare ? { rare: true } : {}), items: nextItems };
  }

  function applyMapOverridesDelta(baseConfig, editedConfig, targetConfig) {
    const mapIds = new Set();
    for (const o of (Array.isArray(baseConfig?.mapOverrides) ? baseConfig.mapOverrides : [])) {
      (o?.maps || []).forEach((m) => mapIds.add(m));
    }
    for (const o of (Array.isArray(editedConfig?.mapOverrides) ? editedConfig.mapOverrides : [])) {
      (o?.maps || []).forEach((m) => mapIds.add(m));
    }
    for (const mid of mapIds) {
      const bEntry = getMapOverrideEntry(baseConfig, mid);
      const eEntry = getMapOverrideEntry(editedConfig, mid);
      const stripMaps = (e) => {
        if (!e) return null;
        const { maps: _m, ...rest } = e;
        return rest;
      };
      if (deepEqual(stripMaps(bEntry), stripMaps(eEntry))) continue;
      if (!eEntry) {
        removeMapOverrideForMap(targetConfig, mid);
        continue;
      }
      if (!deepEqual(bEntry?.monsterRules, eEntry?.monsterRules)) {
        const curTargetRules = getMapOverrideMonsterRules(targetConfig, mid);
        const nextRules = applyKeyedRuleDelta(bEntry?.monsterRules, eEntry?.monsterRules, curTargetRules, "monsterId");
        setMapOverrideMonsterRules(targetConfig, mid, nextRules);
      }
      const lootFieldsChanged = !deepEqual(bEntry?.rarePickup, eEntry?.rarePickup)
        || !deepEqual(bEntry?.lootPriority, eEntry?.lootPriority)
        || !deepEqual(bEntry?.lootFilter, eEntry?.lootFilter);
      if (lootFieldsChanged) {
        patchMapOverrideLoot(targetConfig, mid, (entry) => {
          if (!deepEqual(bEntry?.rarePickup, eEntry?.rarePickup)) {
            const nextRare = applyIdArrayDelta(bEntry?.rarePickup, eEntry?.rarePickup, entry.rarePickup, OVERRIDE_PICK_MAX);
            if (nextRare.length) entry.rarePickup = nextRare;
            else delete entry.rarePickup;
          }
          if (!deepEqual(bEntry?.lootPriority, eEntry?.lootPriority)) {
            const nextPrio = applyLootPriorityDelta(bEntry?.lootPriority, eEntry?.lootPriority, entry.lootPriority, OVERRIDE_PICK_MAX);
            if (nextPrio) entry.lootPriority = nextPrio;
            else delete entry.lootPriority;
          }
          if (!deepEqual(bEntry?.lootFilter, eEntry?.lootFilter)) {
            const nextFilter = applyLootFilterDelta(bEntry?.lootFilter, eEntry?.lootFilter, entry.lootFilter, OVERRIDE_LOOT_MAX);
            if (nextFilter) entry.lootFilter = nextFilter;
            else delete entry.lootFilter;
          }
        });
      }
    }
  }

  /**
   * Smart delta merge for multi-character sync:
   * Applies ONLY the exact changes (additions, removals, edited subfields) between
   * baseConfig and editedConfig onto targetConfig, preserving each character's own
   * untouched items, rules, and map overrides.
   */
  function mergeConfigDelta(baseConfig, editedConfig, targetConfig) {
    const base = isPlainObject(baseConfig) ? baseConfig : {};
    const edited = isPlainObject(editedConfig) ? editedConfig : {};
    const next = isPlainObject(targetConfig) ? clone(targetConfig) : {};
    const keys = new Set([...Object.keys(base), ...Object.keys(edited)]);
    for (const k of keys) {
      const bv = base[k];
      const ev = edited[k];
      if (deepEqual(bv, ev)) continue;
      if (k === "autoDiscard") {
        const merged = applyIdArrayDelta(bv, ev, next.autoDiscard, GLOBAL_LOOT_MAX);
        if (merged.length) next.autoDiscard = merged;
        else delete next.autoDiscard;
      } else if (k === "autoSell") {
        next.autoSell = applyIdArrayDelta(bv, ev, next.autoSell);
      } else if (k === "rarePickup") {
        next.rarePickup = applyIdArrayDelta(bv, ev, next.rarePickup, GLOBAL_PICK_MAX);
      } else if (k === "cureItems") {
        next.cureItems = applyIdArrayDelta(bv, ev, next.cureItems, 10);
      } else if (k === "partyAssistNames") {
        const merged = applyStringArrayDelta(bv, ev, next.partyAssistNames);
        if (merged.length) next.partyAssistNames = merged;
        else delete next.partyAssistNames;
      } else if (k === "lootFilter") {
        const nf = applyLootFilterDelta(bv, ev, next.lootFilter, GLOBAL_LOOT_MAX);
        if (nf) next.lootFilter = nf;
        else delete next.lootFilter;
      } else if (k === "lootPriority") {
        const np = applyLootPriorityDelta(bv, ev, next.lootPriority, GLOBAL_PICK_MAX);
        if (np) next.lootPriority = np;
        else delete next.lootPriority;
      } else if (k === "autoStorage" && isPlainObject(bv) && isPlainObject(ev)) {
        const nextSto = mergeDeepDiff(bv, ev, isPlainObject(next.autoStorage) ? next.autoStorage : {});
        if (!deepEqual(bv.items, ev.items)) {
          nextSto.items = applyIdArrayDelta(bv.items, ev.items, next.autoStorage?.items);
          if (isPlainObject(nextSto.keep)) {
            const itemSet = new Set(nextSto.items);
            const cleaned = Object.fromEntries(Object.entries(nextSto.keep).filter(([id]) => itemSet.has(Number(id))));
            if (Object.keys(cleaned).length) nextSto.keep = cleaned;
            else delete nextSto.keep;
          }
        }
        next.autoStorage = nextSto;
      } else if (k === "townBuy" || k === "restock") {
        next[k] = applyKeyedRuleDelta(bv, ev, next[k], "itemId");
      } else if (k === "monsterRules") {
        next.monsterRules = applyKeyedRuleDelta(bv, ev, next.monsterRules, "monsterId");
      } else if (k === "mapOverrides") {
        applyMapOverridesDelta(base, edited, next);
      } else if (ev === undefined) {
        delete next[k];
      } else if (DEEP_MERGE_OBJECTS.has(k) && isPlainObject(bv) && isPlainObject(ev)) {
        next[k] = mergeDeepDiff(bv, ev, isPlainObject(next[k]) ? next[k] : {});
      } else {
        next[k] = clone(ev);
      }
    }
    return next;
  }

  function namedProfilePlan(entry, merge) {
    const name = entry.profileName;
    const profile = entry.snapshot.profiles?.find(p => p?.name === name);
    const result = { charId: String(entry.charId ?? entry.id ?? ""), charName: entry.charName || entry.name || "",
      commands: [], syncedProfiles: [], skippedReason: "" };
    if (!name || !isPlainObject(profile?.config)) {
      result.skippedReason = name ? "找不到配置「" + name + "」" : "未選擇配置";
      return result;
    }
    const config = merge(profile.config);
    delete config.profileSwitch;
    const original = clone(profile.config);
    delete original.profileSwitch;
    if (deepEqual(config, original)) {
      result.skippedReason = "配置「" + name + "」無變更";
      return result;
    }
    result.commands.push({ type: "profileSave", name, config });
    result.syncedProfiles.push(name);
    return result;
  }

  function buildDeltaBatchSyncPlan(baseConfig, editedConfig, targetEntries, syncMode = "live") {
    const diff = diffConfigPaths(baseConfig, editedConfig);
    return (Array.isArray(targetEntries) ? targetEntries : []).map((entry) => {
      const charId = String(entry.charId ?? entry.id ?? "");
      const charName = String(entry.charName ?? entry.name ?? charId);
      const snap = entry.snapshot;
      if (!snap || !isPlainObject(snap.config)) {
        return { charId, charName, commands: [], syncedProfiles: [], skippedReason: "尚未讀取角色設定" };
      }
      if (diff.dirtyCount === 0) {
        return { charId, charName, commands: [], syncedProfiles: [], skippedReason: "目前沒有可同步的變更" };
      }
      if (syncMode === "named") return namedProfilePlan(entry, config => mergeConfigDelta(baseConfig, editedConfig, config));
      const nextLive = mergeConfigDelta(baseConfig, editedConfig, snap.config);
      const commands = [{ type: "updateConfig", config: nextLive }];
      const targets = resolveTargetProfiles(snap, syncMode);
      const syncedProfiles = [];
      for (const prof of targets) {
        const nextProf = mergeConfigDelta(baseConfig, editedConfig, prof.config || {});
        commands.push({ type: "profileSave", name: prof.name, config: nextProf });
        syncedProfiles.push(prof.name);
      }
      return { charId, charName, commands, syncedProfiles, skippedReason: "" };
    });
  }

  function buildSyncClipboardPayload(opts = {}) {
    const mode = opts.mode === "delta" ? "delta" : "sections";
    const meta = {
      version: 1,
      mode,
      savedAt: Number(opts.savedAt) || Date.now(),
      sourceAccountId: String(opts.sourceAccountId || ""),
      sourceAccountName: String(opts.sourceAccountName || ""),
      sourceCharName: String(opts.sourceCharName || ""),
      label: String(opts.label || ""),
    };
    if (mode === "delta") {
      const baseConfig = ensureDraftShape(opts.baseConfig || {});
      const editedConfig = ensureDraftShape(opts.editedConfig || {});
      const diff = diffConfigPaths(baseConfig, editedConfig);
      if (!diff.dirtyCount) return null;
      return {
        ...meta,
        changeBadges: Array.isArray(opts.changeBadges) && opts.changeBadges.length
          ? opts.changeBadges.map(String)
          : describeConfigDiff(baseConfig, editedConfig),
        baseConfig,
        editedConfig,
      };
    }
    const sectionIds = expandSectionIds(opts.sectionIds);
    if (!sectionIds.length) return null;
    const prunedSource = mergeSectionKeys({}, opts.sourceConfig || {}, sectionIds);
    const sectionLabels = sectionIds.map((id) => SYNC_SECTIONS.find((s) => s.id === id)?.label || id);
    return {
      ...meta,
      sectionIds,
      sectionLabels,
      sourceConfig: prunedSource,
    };
  }

  function followerMemory(snapshot, account, charId, charName) {
    const segments = [];
    if (!readChain(snapshot, segments)) return null;
    return validateSyncClipboard({
      mode: "follower", segments, savedAt: Date.now(),
      sourceAccountId: account?.id, sourceAccountName: account?.name,
      sourceCharId: charId, sourceCharName: charName,
    });
  }

  function followerPlan(clip, entry) {
    const { charId, charName, snapshot } = entry;
    const skip = skippedReason => ({ charId, charName, commands: [], skippedReason });
    if (String(charId) === clip.sourceCharId && (!entry.accountId || !clip.sourceAccountId ||
        String(entry.accountId) === clip.sourceAccountId)) return skip("略過來源隊長");
    if (!isPlainObject(snapshot?.config) || !Array.isArray(snapshot.profiles)) return skip("無法讀取角色配置");
    const profiles = snapshot.profiles;
    const names = clip.segments.map(s => s.name);
    if (new Set([...profiles.map(p => p.name), ...names]).size > 10) return skip("配置格位不足");
    const commands = [];
    const overwritten = [];
    for (const [i, { name, ids }] of clip.segments.entries()) {
      const existing = profiles.find(p => p.name === name);
      if (existing && !isPlainObject(existing.config)) return skip("無法讀取配置 " + name);
      if (existing) overwritten.push(name);
      const config = clone(existing ? existing.config : snapshot.config);
      const macros = (config.macros || []).filter(m => !isHandoff(m));
      if (macros.length >= 10) return skip(name + " 沒有交接巨集空位");
      const next = clip.segments[(i + 1) % names.length];
      const maps = next.ids.filter(id => !ids.includes(id));
      config.lockMap = ids[0];
      config.mapRotation = { enabled: false, maps: [] };
      config.macros = [{
        name: ("輪替交接_" + next.name + "_" + next.ids[0]).slice(0, 40),
        cooldownSec: 5, cond: { maps }, steps: [{ do: "profile", name: next.name }],
      }, ...macros];
      commands.push({ type: "profileSave", name, config });
    }
    commands.push({ type: "profileApply", name: names[0] });
    return { charId, charName, commands, overwritten };
  }

  function validateSyncClipboard(raw) {
    if (!isPlainObject(raw)) return null;
    if (raw.mode === "follower") {
      const parts = raw.segments;
      if (!raw.sourceCharId || !Array.isArray(parts) || parts.length < 2 || parts.length > 10) return null;
      if (!parts.every((s, i) => s?.name === String(i + 1).padStart(2, "0") &&
        Array.isArray(s.ids) && s.ids.length > 0 && s.ids.length <= 11 &&
        s.ids.every(id => typeof id === "string" && id.trim()) && new Set(s.ids).size === s.ids.length)) return null;
      if (parts.some((s, i) => s.ids.includes(parts[(i + 1) % parts.length].ids[0]))) return null;
      return {
        version: 1, mode: "follower", savedAt: Number(raw.savedAt) || 0,
        sourceAccountId: String(raw.sourceAccountId || ""), sourceAccountName: String(raw.sourceAccountName || ""),
        sourceCharId: String(raw.sourceCharId), sourceCharName: String(raw.sourceCharName || ""),
        label: "隊員巡迴（" + parts.reduce((n, s) => n + s.ids.length, 0) + " 站／" + parts.length + " 份）",
        segments: parts.map(s => ({ name: s.name, ids: [...s.ids] })),
      };
    }
    if (raw.mode === "delta") {
      if (!isPlainObject(raw.baseConfig) || !isPlainObject(raw.editedConfig)) return null;
      return {
        version: 1,
        mode: "delta",
        savedAt: Number(raw.savedAt) || 0,
        sourceAccountId: String(raw.sourceAccountId || ""),
        sourceAccountName: String(raw.sourceAccountName || ""),
        sourceCharName: String(raw.sourceCharName || ""),
        label: String(raw.label || "最近修改的差異"),
        changeBadges: Array.isArray(raw.changeBadges) ? raw.changeBadges.map(String) : [],
        baseConfig: clone(raw.baseConfig),
        editedConfig: clone(raw.editedConfig),
      };
    }
    if (raw.mode === "sections") {
      const sectionIds = expandSectionIds(raw.sectionIds);
      if (!sectionIds.length || !isPlainObject(raw.sourceConfig)) return null;
      return {
        version: 1,
        mode: "sections",
        savedAt: Number(raw.savedAt) || 0,
        sourceAccountId: String(raw.sourceAccountId || ""),
        sourceAccountName: String(raw.sourceAccountName || ""),
        sourceCharName: String(raw.sourceCharName || ""),
        label: String(raw.label || `已選 ${sectionIds.length} 個區塊`),
        sectionIds,
        sectionLabels: Array.isArray(raw.sectionLabels) && raw.sectionLabels.length
          ? raw.sectionLabels.map(String)
          : sectionIds.map((id) => SYNC_SECTIONS.find((s) => s.id === id)?.label || id),
        sourceConfig: clone(raw.sourceConfig),
      };
    }
    return null;
  }

  function buildClipboardApplyPlan(clipboard, targetEntries, syncMode = "active") {
    const clip = validateSyncClipboard(clipboard);
    if (!clip) {
      return (Array.isArray(targetEntries) ? targetEntries : []).map((entry) => ({
        charId: entry?.charId,
        charName: entry?.charName || "",
        commands: [],
        skippedReason: "記憶內容無效",
      }));
    }
    if (clip.mode === "follower") return targetEntries.map(entry => followerPlan(clip, entry));
    if (clip.mode === "delta") {
      return buildDeltaBatchSyncPlan(clip.baseConfig, clip.editedConfig, targetEntries, syncMode);
    }
    return buildBatchSyncPlan(clip.sourceConfig, targetEntries, clip.sectionIds, syncMode);
  }

  function formatIdDeltaBadge(baseArr, editedArr, unit = "項") {
    const bSet = new Set(uniqueIds(baseArr));
    const eSet = new Set(uniqueIds(editedArr));
    let added = 0;
    let removed = 0;
    for (const id of eSet) if (!bSet.has(id)) added += 1;
    for (const id of bSet) if (!eSet.has(id)) removed += 1;
    const parts = [];
    if (added) parts.push(`+${added}`);
    if (removed) parts.push(`-${removed}`);
    return parts.length ? `（${parts.join(" / ")} ${unit}）` : "";
  }

  const KEY_DISPLAY_LABELS = {
    lockMap: "掛機地圖",
    mapRotation: "地圖輪替",
    targets: "選怪條件",
    monsterRules: "怪物控制",
    lureCount: "引怪數量",
    mapOverrides: "單圖覆寫",
    hpPotion: "HP 藥水",
    spPotion: "SP 藥水",
    buffPotion: "輔助藥水",
    cureItems: "解異常道具",
    sit: "坐下回復",
    recovery: "回復順序",
    escape: "逃生設定",
    siegeThreshold: "圍攻隻數",
    autoReturnAfterWing: "蝴蝶回城重返",
    autoLoot: "自動撿取",
    lootFilter: "撿取過濾",
    lootRule: "按條件不撿",
    lootPriority: "優先撿取",
    rarePickup: "必撿進包",
    autoDiscard: "丟棄清單",
    autoSell: "回城賣出",
    autoStorage: "自動存倉",
    townBuy: "商店補貨",
    restock: "倉庫補給",
    autoBuy: "即買與箭筒",
    supplyWeightPercent: "回城負重門檻",
    autoRepair: "壞裝修理",
    autoIdentify: "自動鑑定",
    combat: "攻擊方式",
    autoBerserk: "狂怒狀態",
    partyAssist: "組隊協助",
    partyAssistNames: "協助對象",
    partyAssistSkipEscape: "協助不逃生",
    partySupport: "隊伍輔助",
    autoResumeAfterDeath: "死後自動復掛",
    deathLimit: "連續死亡停止",
    stopOnOverweight: "超重停止",
    stopOnNoIncome: "無收益停止",
    stopAtLv: "等級停止",
    skills: "掛機技能",
    duel: "切磋技能",
    equipRules: "換裝規則",
    homun: "人工生命體",
    pet: "寵物設定",
    statsAddAuto: "自動配點",
    macros: "事件巨集",
    profileSwitch: "自動切配置",
  };

  function describeConfigDiff(baseConfig, editedConfig, options = {}) {
    const base = isPlainObject(baseConfig) ? baseConfig : {};
    const edited = isPlainObject(editedConfig) ? editedConfig : {};
    const mapLabelFn = typeof options.mapLabel === "function" ? options.mapLabel : (id) => id;
    const diff = diffConfigPaths(base, edited);
    if (!diff.changedKeys.length) return [];
    const items = [];
    for (const k of diff.changedKeys) {
      const label = KEY_DISPLAY_LABELS[k] || k;
      if (k === "autoDiscard" || k === "autoSell" || k === "rarePickup" || k === "cureItems") {
        items.push(`${label}${formatIdDeltaBadge(base[k], edited[k], "項")}`);
      } else if (k === "autoStorage") {
        const idNote = formatIdDeltaBadge(base.autoStorage?.items, edited.autoStorage?.items, "項");
        items.push(`${label}${idNote}`);
      } else if (k === "lootFilter") {
        const idNote = formatIdDeltaBadge(base.lootFilter?.items, edited.lootFilter?.items, "項");
        items.push(`${label}${idNote}`);
      } else if (k === "lootPriority") {
        const idNote = formatIdDeltaBadge(base.lootPriority?.items, edited.lootPriority?.items, "項");
        items.push(`${label}${idNote}`);
      } else if (k === "townBuy" || k === "restock") {
        const bIds = (base[k] || []).map((r) => r?.itemId);
        const eIds = (edited[k] || []).map((r) => r?.itemId);
        const idNote = formatIdDeltaBadge(bIds, eIds, "項");
        items.push(`${label}${idNote}`);
      } else if (k === "monsterRules") {
        const bIds = (base.monsterRules || []).map((r) => r?.monsterId);
        const eIds = (edited.monsterRules || []).map((r) => r?.monsterId);
        const idNote = formatIdDeltaBadge(bIds, eIds, "隻");
        items.push(`${label}${idNote}`);
      } else if (k === "mapOverrides") {
        const changedMaps = [];
        const allMaps = new Set();
        for (const o of (base.mapOverrides || [])) (o?.maps || []).forEach((m) => allMaps.add(m));
        for (const o of (edited.mapOverrides || [])) (o?.maps || []).forEach((m) => allMaps.add(m));
        for (const mid of allMaps) {
          const bEntry = getMapOverrideEntry(base, mid);
          const eEntry = getMapOverrideEntry(edited, mid);
          const strip = (e) => { if (!e) return null; const { maps: _m, ...r } = e; return r; };
          if (!deepEqual(strip(bEntry), strip(eEntry))) changedMaps.push(mapLabelFn(mid));
        }
        items.push(changedMaps.length
          ? `${label}（${changedMaps.slice(0, 2).join("、")}${changedMaps.length > 2 ? ` 等 ${changedMaps.length} 張` : ""}）`
          : label);
      } else {
        items.push(label);
      }
    }
    return items;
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
      if (syncMode === "named") return namedProfilePlan(entry, config => mergeSectionKeys(config, sourceConfig, cleanSections));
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

  function upsertRestockRule(list, itemId, below, qty, extra = null) {
    const id = Number(itemId);
    if (!Number.isInteger(id) || id <= 0) return Array.isArray(list) ? clone(list) : [];
    const cleanBelow = clampInt(below, 1, 30000, 10);
    const cleanQty = clampInt(qty, cleanBelow, 30000, Math.max(cleanBelow, 100));
    const cur = Array.isArray(list) ? clone(list) : [];
    const idx = cur.findIndex((r) => r && Number(r.itemId) === id);
    const nextRow = idx >= 0
      ? { ...cur[idx], itemId: id, below: cleanBelow, qty: cleanQty }
      : { itemId: id, below: cleanBelow, qty: cleanQty };
    if (extra && Object.prototype.hasOwnProperty.call(extra, "pack")) {
      if (extra.pack === null || extra.pack === undefined) {
        delete nextRow.pack;
      } else if (hasArrowQuiver(id)) {
        nextRow.pack = clampInt(extra.pack, 0, 30000, 0);
      }
    }
    if (idx >= 0) cur[idx] = nextRow;
    else cur.push(nextRow);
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
    if (preset === "no_escape") {
      const ids = new Set(items.map(m => Number(m.id)));
      for (const rule of next) {
        if (ids.has(Number(rule.monsterId))) delete rule.escape;
      }
      return next;
    }
    if (preset === "clear") {
      const idSet = new Set(items.map((m) => Number(m.id)));
      return next.filter((r) => !idSet.has(Number(r.monsterId)));
    }
    for (const m of items) {
      const id = Number(m?.id);
      if (!id) continue;
      const isBoss = m.boss === "mvp" || m.boss === "boss" || m.kind === "mvp" || m.kind === "boss";
      if (preset === "all_sight") {
        next = applyMonsterControlPatch(next, id, { escape: "sight" });
      } else if (preset === "skip_all") {
        next = applyMonsterControlPatch(next, id, { action: "defend", escape: "" });
      } else if (preset === "normal_after_target") {
        if (!isBoss) next = applyMonsterControlPatch(next, id, { escape: "afterTarget" });
      } else if (preset === "mvp_escape") {
        if (isBoss) next = applyMonsterControlPatch(next, id, { action: "defend", escape: "sight" });
      } else if (preset === "mvp_skip") {
        if (isBoss) next = applyMonsterControlPatch(next, id, { action: "defend", escape: "" });
      } else if (preset === "all_priority") {
        next = applyMonsterControlPatch(next, id, { action: "priority" });
      } else if (preset === "all_defend" || preset === "assist_only") {
        next = applyMonsterControlPatch(next, id, { action: "defend" });
      } else if (preset === "lure_mode") {
        if (!isBoss) next = applyMonsterControlPatch(next, id, { action: "lure" });
      }
    }
    return next;
  }

  function getMapOverrideEntry(cfg, mapId) {
    const mid = String(mapId || "").trim();
    if (!mid || !Array.isArray(cfg?.mapOverrides)) return null;
    return cfg.mapOverrides.find((o) => Array.isArray(o?.maps) && o.maps.includes(mid)) || null;
  }

  function hasMapOverrideContent(entry) {
    if (!entry || typeof entry !== "object") return false;
    return Boolean(
      entry.lootFilter
      || entry.lootPriority
      || Array.isArray(entry.rarePickup)
      || (Array.isArray(entry.monsterRules) && entry.monsterRules.length)
    );
  }

  function patchMapOverrideLoot(cfg, mapId, mutator) {
    const mid = String(mapId || "").trim();
    if (!mid) return { ok: false, reason: "no_map" };
    if (!Array.isArray(cfg.mapOverrides)) cfg.mapOverrides = [];
    const idx = cfg.mapOverrides.findIndex((o) => Array.isArray(o?.maps) && o.maps.includes(mid));

    if (idx >= 0) {
      const entry = cfg.mapOverrides[idx];
      if (entry.maps.length > 1) {
        if (cfg.mapOverrides.length >= 12) {
          return { ok: false, reason: "limit_reached" };
        }
        // Check if mutation actually creates content before splitting
        const probe = clone(entry);
        probe.maps = [mid];
        mutator(probe);
        if (!hasMapOverrideContent(probe)) {
          entry.maps = entry.maps.filter((m) => m !== mid);
          return { ok: true };
        }
        entry.maps = entry.maps.filter((m) => m !== mid);
        cfg.mapOverrides.splice(idx + 1, 0, probe);
        return { ok: true };
      }
      mutator(entry);
      if (!hasMapOverrideContent(entry)) cfg.mapOverrides.splice(idx, 1);
      return { ok: true };
    }
    const fresh = { maps: [mid] };
    mutator(fresh);
    if (!hasMapOverrideContent(fresh)) return { ok: true };
    if (cfg.mapOverrides.length >= 12) {
      return { ok: false, reason: "limit_reached" };
    }
    cfg.mapOverrides.push(fresh);
    return { ok: true };
  }

  function getMapOverrideMonsterRules(cfg, mapId) {
    const mid = String(mapId || "").trim();
    if (!mid || !Array.isArray(cfg?.mapOverrides)) return [];
    const hit = cfg.mapOverrides.find((o) => Array.isArray(o?.maps) && o.maps.includes(mid));
    return Array.isArray(hit?.monsterRules) ? hit.monsterRules : [];
  }

  function setMapOverrideMonsterRules(cfg, mapId, nextRules) {
    const mid = String(mapId || "").trim();
    if (!mid) return { ok: false, reason: "no_map" };
    if (!Array.isArray(cfg.mapOverrides)) cfg.mapOverrides = [];
    const cleanRules = Array.isArray(nextRules) ? clone(nextRules).slice(0, 40) : [];
    const idx = cfg.mapOverrides.findIndex((o) => Array.isArray(o?.maps) && o.maps.includes(mid));

    if (idx >= 0) {
      const entry = cfg.mapOverrides[idx];
      if (entry.maps.length > 1) {
        if (cleanRules.length && cfg.mapOverrides.length >= 12) {
          return { ok: false, reason: "limit_reached" };
        }
        // Split this map out cleanly so edits don't accidentally alter sibling maps
        entry.maps = entry.maps.filter((m) => m !== mid);
        if (cleanRules.length) {
          const cloned = clone(entry);
          cloned.maps = [mid];
          cloned.monsterRules = cleanRules;
          cfg.mapOverrides.splice(idx + 1, 0, cloned);
        }
        return { ok: true };
      }
      if (cleanRules.length) {
        entry.monsterRules = cleanRules;
      } else {
        delete entry.monsterRules;
        if (!hasMapOverrideContent(entry)) cfg.mapOverrides.splice(idx, 1);
      }
      return { ok: true };
    }
    if (!cleanRules.length) return { ok: true };
    if (cfg.mapOverrides.length >= 12) {
      return { ok: false, reason: "limit_reached" };
    }
    cfg.mapOverrides.push({ maps: [mid], monsterRules: cleanRules });
    return { ok: true };
  }

  function removeMapOverrideForMap(cfg, mapId) {
    const mid = String(mapId || "").trim();
    if (!mid || !Array.isArray(cfg?.mapOverrides)) return false;
    const idx = cfg.mapOverrides.findIndex((o) => Array.isArray(o?.maps) && o.maps.includes(mid));
    if (idx < 0) return false;
    const entry = cfg.mapOverrides[idx];
    if (entry.maps.length > 1) {
      entry.maps = entry.maps.filter((m) => m !== mid);
    } else {
      cfg.mapOverrides.splice(idx, 1);
    }
    return true;
  }

  function listConfiguredMapOverrides(cfg) {
    const list = Array.isArray(cfg?.mapOverrides) ? cfg.mapOverrides : [];
    const seen = new Set();
    const out = [];
    for (const entry of list) {
      if (!entry || !Array.isArray(entry.maps)) continue;
      const monsterCount = Array.isArray(entry.monsterRules) ? entry.monsterRules.length : 0;
      const lootCount = (Array.isArray(entry.rarePickup) ? entry.rarePickup.length : 0)
        + (Array.isArray(entry.lootPriority?.items) ? entry.lootPriority.items.length : 0)
        + (Array.isArray(entry.lootFilter?.items) ? entry.lootFilter.items.length : 0)
        + (entry.lootPriority?.rare ? 1 : 0)
        + (entry.lootFilter?.skipRare ? 1 : 0);
      const hasLoot = Boolean(entry.lootFilter || entry.lootPriority || (Array.isArray(entry.rarePickup) && entry.rarePickup.length));
      const hasMonsters = monsterCount > 0;
      if (!hasMonsters && !hasLoot) continue;
      for (const mapId of entry.maps) {
        const mid = String(mapId || "").trim();
        if (!mid || seen.has(mid)) continue;
        seen.add(mid);
        out.push({ mapId: mid, monsterCount, lootCount, hasMonsters, hasLoot });
      }
    }
    return out;
  }

  function clearMapOverrideSection(cfg, mapId, section = "all") {
    const mid = String(mapId || "").trim();
    if (!mid || !Array.isArray(cfg?.mapOverrides)) return { ok: false, reason: "missing" };
    if (section === "all") {
      return { ok: removeMapOverrideForMap(cfg, mid) };
    }
    if (section === "loot") {
      return patchMapOverrideLoot(cfg, mid, (entry) => {
        delete entry.lootFilter;
        delete entry.lootPriority;
        delete entry.rarePickup;
      });
    }
    // section === "monsters"
    const idx = cfg.mapOverrides.findIndex((o) => Array.isArray(o?.maps) && o.maps.includes(mid));
    if (idx < 0) return { ok: true };
    const entry = cfg.mapOverrides[idx];
    if (entry.maps.length > 1) {
      const probe = clone(entry);
      probe.maps = [mid];
      delete probe.monsterRules;
      if (!hasMapOverrideContent(probe)) {
        entry.maps = entry.maps.filter((m) => m !== mid);
        return { ok: true };
      }
      if (cfg.mapOverrides.length >= 12) return { ok: false, reason: "limit_reached" };
      entry.maps = entry.maps.filter((m) => m !== mid);
      cfg.mapOverrides.splice(idx + 1, 0, probe);
      return { ok: true };
    }
    delete entry.monsterRules;
    if (!hasMapOverrideContent(entry)) cfg.mapOverrides.splice(idx, 1);
    return { ok: true };
  }

  function clearAllMapOverrideSections(cfg, section = "all") {
    if (!Array.isArray(cfg?.mapOverrides) || !cfg.mapOverrides.length) return 0;
    const before = listConfiguredMapOverrides(cfg);
    if (section === "all") {
      cfg.mapOverrides = [];
      return before.length;
    }
    let clearedMaps = 0;
    const next = [];
    for (const entry of cfg.mapOverrides) {
      if (!entry || !Array.isArray(entry.maps)) continue;
      const copy = clone(entry);
      if (section === "monsters") {
        if (Array.isArray(copy.monsterRules) && copy.monsterRules.length) {
          clearedMaps += copy.maps.length;
          delete copy.monsterRules;
        }
      } else if (section === "loot") {
        if (copy.lootFilter || copy.lootPriority || (Array.isArray(copy.rarePickup) && copy.rarePickup.length)) {
          clearedMaps += copy.maps.length;
          delete copy.lootFilter;
          delete copy.lootPriority;
          delete copy.rarePickup;
        }
      }
      if (hasMapOverrideContent(copy)) next.push(copy);
    }
    cfg.mapOverrides = next;
    return clearedMaps;
  }

  // ============================================================================
  // 15B. Local Extension Stash & Swap for Map Overrides (Bypass 12-slot cap)
  // ============================================================================
  const MAP_OVERRIDE_STASH_KEY = "pq_map_override_stash_v1";
  const MAP_OVERRIDE_STASH_MAX = 200;
  const MAP_OVERRIDES_MAX = 12;
  const VALID_MONSTER_ACTIONS = new Set(["attack", "priority", "defend", "lure"]);
  const VALID_MONSTER_ESCAPES = new Set(["sight", "attacked", "afterTarget"]);

  function sanitizeMapOverrideEntry(entry, { allowEmpty = false } = {}) {
    if (!entry || typeof entry !== "object") return null;
    const rawMaps = Array.isArray(entry.maps) ? entry.maps : [];
    const maps = [];
    const seenMaps = new Set();
    for (const m of rawMaps) {
      const mid = String(m || "").trim();
      if (!mid || !/^[a-z0-9_]{1,30}$/.test(mid) || seenMaps.has(mid)) continue;
      seenMaps.add(mid);
      maps.push(mid);
      if (maps.length >= MAP_OVERRIDES_MAX) break;
    }
    if (!maps.length) return null;

    const out = { maps };
    const f = entry.lootFilter;
    if (f && typeof f === "object" && (f.mode === "only" || f.mode === "except")) {
      out.lootFilter = {
        mode: f.mode,
        items: uniqueIds(f.items || []).slice(0, OVERRIDE_LOOT_MAX),
        ...(f.skipRare ? { skipRare: true } : {}),
      };
    }
    const p = entry.lootPriority;
    if (p && typeof p === "object") {
      out.lootPriority = {
        ...(p.rare ? { rare: true } : {}),
        items: uniqueIds(p.items || []).slice(0, OVERRIDE_PICK_MAX),
      };
    }
    if (Array.isArray(entry.rarePickup)) {
      out.rarePickup = uniqueIds(entry.rarePickup).slice(0, OVERRIDE_PICK_MAX);
    }
    if (Array.isArray(entry.monsterRules)) {
      const seenMon = new Set();
      const rules = [];
      for (const r of entry.monsterRules) {
        const monId = Number(r?.monsterId);
        if (!Number.isInteger(monId) || monId <= 0 || seenMon.has(monId)) continue;
        if (!VALID_MONSTER_ACTIONS.has(r?.action)) continue;
        seenMon.add(monId);
        const rule = { monsterId: monId, action: r.action };
        if (r.escape && VALID_MONSTER_ESCAPES.has(r.escape)) rule.escape = r.escape;
        if (r.weight !== undefined && r.weight !== 1 && Number.isFinite(Number(r.weight))) {
          rule.weight = Math.min(10, Math.max(0, Math.round(Number(r.weight) * 10) / 10));
        }
        if (r.minBaseLv) rule.minBaseLv = clampInt(r.minBaseLv, 1, 99, 1);
        if (r.hpAbove) rule.hpAbove = clampInt(r.hpAbove, 1, 100, 1);
        if (r.spAbove) rule.spAbove = clampInt(r.spAbove, 1, 100, 1);
        rules.push(rule);
        if (rules.length >= 40) break;
      }
      if (rules.length) out.monsterRules = rules;
    }
    if (!allowEmpty && !hasMapOverrideContent(out)) return null;
    return out;
  }

  function summarizeMapOverrideEntry(entry, mapNameFn = (id) => id) {
    const maps = Array.isArray(entry?.maps) ? entry.maps.filter(Boolean) : [];
    const mapNames = maps.map((m) => String(mapNameFn(m) || m));
    const monsterCount = Array.isArray(entry?.monsterRules) ? entry.monsterRules.length : 0;
    const rareCount = Array.isArray(entry?.rarePickup) ? entry.rarePickup.length : 0;
    const prioCount = Array.isArray(entry?.lootPriority?.items) ? entry.lootPriority.items.length : 0;
    const prioRare = Boolean(entry?.lootPriority?.rare);
    const filterCount = Array.isArray(entry?.lootFilter?.items) ? entry.lootFilter.items.length : 0;
    const filterMode = entry?.lootFilter?.mode || "";
    const lootCount = rareCount + prioCount + filterCount + (prioRare ? 1 : 0) + (entry?.lootFilter?.skipRare ? 1 : 0);
    const hasLoot = Boolean(entry?.lootFilter || entry?.lootPriority || rareCount > 0);
    const hasMonsters = monsterCount > 0;
    const tags = [];
    if (hasMonsters) tags.push(`怪${monsterCount}`);
    if (rareCount) tags.push(`必撿${rareCount}`);
    if (prioCount || prioRare) tags.push(`優先${prioCount}${prioRare ? "+稀" : ""}`);
    if (filterMode === "only") tags.push(`只撿${filterCount}`);
    else if (filterMode === "except") tags.push(filterCount ? `不撿${filterCount}` : "全撿");
    return { maps, mapNames, monsterCount, lootCount, hasMonsters, hasLoot, tags };
  }

  function extractMapOverrideForStash(cfg, mapId) {
    const mid = String(mapId || "").trim();
    if (!mid || !Array.isArray(cfg?.mapOverrides)) return null;
    const hit = cfg.mapOverrides.find((o) => Array.isArray(o?.maps) && o.maps.includes(mid));
    if (!hit) return null;
    return sanitizeMapOverrideEntry({ ...clone(hit), maps: [mid] });
  }

  function extractMapOverrideEntryAt(cfg, index) {
    if (!Array.isArray(cfg?.mapOverrides) || index < 0 || index >= cfg.mapOverrides.length) return null;
    return sanitizeMapOverrideEntry(clone(cfg.mapOverrides[index]));
  }

  function normalizeMapOverrideStash(raw) {
    if (!Array.isArray(raw)) return [];
    const seenIds = new Set();
    const out = [];
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const entry = sanitizeMapOverrideEntry(item.entry || item);
      if (!entry) continue;
      let id = String(item.id || "").trim();
      if (!id || seenIds.has(id)) {
        id = `ov_${Number(item.savedAt) || Date.now()}_${out.length}`;
      }
      seenIds.add(id);
      const customLabel = String(item.customLabel || "").trim().slice(0, 40);
      const label = String(item.label || "").trim().slice(0, 60);
      const charName = String(item.charName || "").trim().slice(0, 40);
      const savedAt = Number.isFinite(Number(item.savedAt)) ? Number(item.savedAt) : Date.now();
      out.push({
        id,
        label,
        customLabel,
        maps: entry.maps.slice(),
        entry,
        charName,
        savedAt,
      });
      if (out.length >= MAP_OVERRIDE_STASH_MAX) break;
    }
    out.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
    return out;
  }

  function mapsSignature(maps) {
    return (Array.isArray(maps) ? maps : []).map((m) => String(m || "").trim()).filter(Boolean).sort().join(",");
  }

  function upsertMapOverrideStash(stashList, entry, opts = {}) {
    const clean = sanitizeMapOverrideEntry(entry);
    const base = normalizeMapOverrideStash(stashList);
    if (!clean) return { ok: false, reason: "empty", list: base };
    const now = Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now();
    const customLabel = String(opts.customLabel || "").trim().slice(0, 40);
    const label = String(opts.label || "").trim().slice(0, 60);
    const charName = String(opts.charName || "").trim().slice(0, 40);
    const replaceSameMaps = opts.replaceSameMaps !== false;
    const sig = mapsSignature(clean.maps);

    let matchIdx = -1;
    if (opts.id) {
      matchIdx = base.findIndex((it) => it.id === opts.id);
    } else if (replaceSameMaps && !customLabel) {
      matchIdx = base.findIndex((it) => !it.customLabel && mapsSignature(it.maps) === sig);
    } else if (replaceSameMaps && customLabel) {
      matchIdx = base.findIndex((it) => it.customLabel === customLabel && mapsSignature(it.maps) === sig);
    }

    const next = base.slice();
    let updated = false;
    let savedItem;
    if (matchIdx >= 0) {
      const prev = next[matchIdx];
      savedItem = {
        ...prev,
        label: label || prev.label || "",
        customLabel: customLabel || prev.customLabel || "",
        maps: clean.maps.slice(),
        entry: clean,
        charName: charName || prev.charName || "",
        savedAt: now,
      };
      next.splice(matchIdx, 1);
      next.unshift(savedItem);
      updated = true;
    } else {
      const rand = Math.random().toString(36).slice(2, 7);
      savedItem = {
        id: `ov_${now}_${rand}`,
        label,
        customLabel,
        maps: clean.maps.slice(),
        entry: clean,
        charName,
        savedAt: now,
      };
      next.unshift(savedItem);
    }
    if (next.length > MAP_OVERRIDE_STASH_MAX) next.length = MAP_OVERRIDE_STASH_MAX;
    return { ok: true, item: savedItem, updated, list: next };
  }

  function renameMapOverrideStash(stashList, id, nextCustomLabel) {
    const base = normalizeMapOverrideStash(stashList);
    const idx = base.findIndex((it) => it.id === id);
    if (idx < 0) return { ok: false, list: base };
    const next = base.slice();
    next[idx] = {
      ...next[idx],
      customLabel: String(nextCustomLabel || "").trim().slice(0, 40),
    };
    return { ok: true, item: next[idx], list: next };
  }

  function removeFromMapOverrideStash(stashList, id) {
    const base = normalizeMapOverrideStash(stashList);
    const next = base.filter((it) => it.id !== id);
    return { ok: next.length !== base.length, list: next };
  }

  function applyStashedMapOverride(cfg, stashRecordOrEntry, opts = {}) {
    const incoming = sanitizeMapOverrideEntry(stashRecordOrEntry?.entry || stashRecordOrEntry);
    if (!incoming) return { ok: false, reason: "invalid" };
    const origList = Array.isArray(cfg?.mapOverrides) ? clone(cfg.mapOverrides) : [];
    const incomingSet = new Set(incoming.maps);
    let replacedSameMap = false;

    const working = [];
    for (const o of origList) {
      if (!o || !Array.isArray(o.maps)) continue;
      const overlap = o.maps.some((m) => incomingSet.has(m));
      if (overlap) {
        replacedSameMap = true;
        const remain = o.maps.filter((m) => !incomingSet.has(m));
        if (remain.length) working.push({ ...o, maps: remain });
      } else {
        working.push(o);
      }
    }

    let displacedEntry = null;
    if (working.length >= MAP_OVERRIDES_MAX) {
      const swapOutMapId = String(opts.swapOutMapId || "").trim();
      const swapOutIndex = Number.isInteger(opts.swapOutIndex) ? opts.swapOutIndex : -1;
      let targetIdx = -1;
      if (swapOutMapId) {
        targetIdx = working.findIndex((o) => Array.isArray(o.maps) && o.maps.includes(swapOutMapId));
      } else if (swapOutIndex >= 0 && swapOutIndex < working.length) {
        targetIdx = swapOutIndex;
      }
      if (targetIdx < 0) {
        return { ok: false, reason: "limit_reached", count: origList.length };
      }
      // Always remove the whole entry to guarantee a slot is freed, and return it so caller auto-stashes it
      displacedEntry = sanitizeMapOverrideEntry(working[targetIdx]);
      working.splice(targetIdx, 1);
    }

    if (working.length >= MAP_OVERRIDES_MAX) {
      return { ok: false, reason: "limit_reached", count: origList.length };
    }
    working.push(incoming);
    cfg.mapOverrides = working;
    return {
      ok: true,
      displacedEntry,
      replacedSameMap,
      entry: incoming,
      count: working.length,
    };
  }

  function stashAndReleaseMapOverride(cfg, mapId, stashList, opts = {}) {
    const mid = String(mapId || "").trim();
    const base = normalizeMapOverrideStash(stashList);
    if (!mid || !Array.isArray(cfg?.mapOverrides)) {
      return { ok: false, reason: "missing", list: base };
    }
    const idx = cfg.mapOverrides.findIndex((o) => Array.isArray(o?.maps) && o.maps.includes(mid));
    if (idx < 0) return { ok: false, reason: "missing", list: base };
    const existing = cfg.mapOverrides[idx];
    const releaseWhole = Boolean(opts.wholeGroup) || existing.maps.length <= 1;
    const toStash = releaseWhole
      ? sanitizeMapOverrideEntry(clone(existing))
      : sanitizeMapOverrideEntry({ ...clone(existing), maps: [mid] });
    if (!toStash) {
      removeMapOverrideForMap(cfg, mid);
      return { ok: false, reason: "empty", list: base };
    }
    const up = upsertMapOverrideStash(base, toStash, opts);
    if (!up.ok) return { ok: false, reason: up.reason, list: base };
    const releasedMaps = releaseWhole ? existing.maps.slice() : [mid];
    if (releaseWhole) {
      cfg.mapOverrides.splice(idx, 1);
    } else {
      removeMapOverrideForMap(cfg, mid);
    }
    return { ok: true, item: up.item, updated: up.updated, list: up.list, releasedMaps };
  }

  function stashAllMapOverrides(cfg, stashList, opts = {}) {
    let list = normalizeMapOverrideStash(stashList);
    const entries = Array.isArray(cfg?.mapOverrides) ? cfg.mapOverrides : [];
    let count = 0;
    const baseNow = Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now();
    entries.forEach((entry, i) => {
      const clean = sanitizeMapOverrideEntry(entry);
      if (!clean) return;
      const label = typeof opts.labelFor === "function" ? opts.labelFor(clean) : "";
      const res = upsertMapOverrideStash(list, clean, {
        charName: opts.charName || "",
        label,
        now: baseNow + i,
        replaceSameMaps: true,
      });
      if (res.ok) {
        list = res.list;
        count += 1;
      }
    });
    return { ok: count > 0, count, list };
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

  function needsChain(cfg) {
    const maps = cfg?.mapRotation?.maps || [];
    return maps.length > 12 || new Set(maps.map(s => s.mapId)).size < maps.length;
  }

  function appendMacroCopy(macros, source) {
    if (!Array.isArray(macros) || macros.length >= 10) throw new Error("已達 10 條巨集上限");
    if (!isPlainObject(source) || !Array.isArray(source.steps)) throw new Error("請先複製一條巨集");
    const copy = clone(source);
    const names = new Set(macros.map(m => m.name));
    const original = String(copy.name || "巨集").trim() || "巨集";
    copy.name = original.slice(0, 40);
    for (let n = 1; names.has(copy.name); n++) {
      const prefix = n === 1 ? "副本・" : "副本" + n + "・";
      copy.name = prefix + original.slice(0, 40 - prefix.length);
    }
    macros.push(copy);
    return copy;
  }

  function isHandoff(m) {
    return m?.name?.startsWith("輪替交接_") && m.steps?.[0]?.do === "profile";
  }

  function rotationPartySize(data, charId) {
    if (data?.party === null) return 1;
    const party = data?.party;
    if (!Array.isArray(party?.members) || !party.members.length || party.leaderId == null ||
        party.members.some(m => m?.id == null)) throw new Error(data?.error?.message || (typeof data?.error === "string" && data.error) || "無法確認隊伍名單");
    if (String(party.leaderId) !== String(charId)) throw new Error("目前角色不是隊長，請切換到隊長產生巡迴");
    const size = new Set([String(charId), ...party.members.map(m => String(m.id))]).size;
    if (size > 12) throw new Error("隊伍人數超過 12 人");
    return size;
  }

  function leaderHandoff(name, mapId, partySize) {
    return {
      name: ("輪替交接_" + name + "_" + mapId).slice(0, 40),
      cooldownSec: 5, cond: { maps: [mapId], ...(partySize > 1 ? { partyAtLeast: partySize - 1 } : {}) },
      steps: [{ do: "profile", name }],
    };
  }

  function rotationPlan(cfg, profiles = [], partySize = 1) {
    if (!Number.isInteger(partySize) || partySize < 1 || partySize > 12) throw new Error("隊伍人數須為 1～12 人");
    const stops = cfg.mapRotation.maps;
    const n = stops.length;
    if (!cfg.mapRotation.enabled) throw new Error("多配置巡迴請先啟用輪替。");
    if (n > 110) throw new Error("巡迴最多 110 站。");
    const macros = (cfg.macros || []).filter(m => !isHandoff(m));
    if (macros.length >= 10) throw new Error("請保留 1 格巨集用於輪替交接。");
    const groups = [];
    for (let start = 0; start < n;) {
      const seen = new Set();
      let end = start;
      // The next profile starts on the final (shared) map of this one.
      while (end < n && end - start < 11) {
        seen.add(stops[end].mapId);
        if (seen.has(stops[(end + 1) % n].mapId)) break;
        end++;
      }
      if (end === start) throw new Error("相鄰站點不可同圖（含末站回到首站）。");
      groups.push(stops.slice(start, end));
      start = end;
    }
    const names = groups.map((_, i) => String(i + 1).padStart(2, "0"));
    if (new Set([...profiles.map(p => p.name), ...names]).size > 10)
      throw new Error("巡迴需要 " + groups.length + " 份配置，超過 10 格上限，請縮短路線或騰出格位。");
    const commands = groups.map((group, i) => {
      const next = (i + 1) % groups.length;
      const hand = groups[next][0];
      const config = clone(cfg);
      // Each numbered profile owns its map rules, including an intentionally empty list.
      const saved = profiles.find(p => p.name === names[i])?.config;
      if (saved) {
        if (Array.isArray(saved.mapOverrides)) config.mapOverrides = clone(saved.mapOverrides);
        else delete config.mapOverrides;
      }
      config.lockMap = group[0].mapId;
      config.mapRotation.maps = clone([...group, { ...hand, minutes: Math.max(5, hand.minutes || 10) }]);
      config.macros = [leaderHandoff(names[next], hand.mapId, partySize), ...clone(macros)];
      return { type: "profileSave", name: names[i], config };
    });
    commands.push({ type: "profileApply", name: names[0] });
    return { commands, names, overwritten: names.filter(name => profiles.some(p => p.name === name)) };
  }

  function readChain(snapshot, segments = []) {
    const profiles = snapshot?.profiles || [];
    const stops = [];
    let name = "01";
    const visited = new Set();
    while (!visited.has(name)) {
      visited.add(name);
      const cfg = profiles.find(p => p.name === name)?.config;
      const maps = cfg?.mapRotation?.maps;
      const macro = cfg?.macros?.find(isHandoff);
      if (!macro || !maps || maps.length < 2 || !macro.cond?.maps?.includes(maps.at(-1).mapId)) return null;
      segments.push({ name, ids: maps.slice(0, -1).map(s => s.mapId) });
      stops.push(...maps.slice(0, -1));
      name = macro.steps[0].name;
      if (profiles.find(p => p.name === name)?.config?.mapRotation?.maps?.[0]?.mapId !== maps.at(-1).mapId) return null;
    }
    return name === "01" && visited.has(snapshot.activeProfile) && visited.size > 1 ? clone(stops) : null;
  }

  function copyLeaderRoute(snapshot, sourceName) {
    const segments = [];
    const full = readChain(snapshot, segments);
    const live = snapshot.config;
    if (!full && live?.macros?.some(isHandoff)) throw new Error("無法還原完整路線，請確認來源是隊長且各段配置完整。");
    const rotations = full ? segments.map((part, i) => {
      if (part.name !== String(i + 1).padStart(2, "0")) throw new Error("僅支援從 01 依序串接的巡迴。");
      return snapshot.profiles.find(p => p.name === part.name).config.mapRotation;
    }) : [live?.mapRotation];
    if (rotations.some(r => !r?.enabled || !r.maps?.length || r.maps.length > 12))
      throw new Error("來源沒有啟用中的地圖輪替。");
    return { sourceName, rotations: clone(rotations), count: full ? full.length : rotations[0].maps.length };
  }

  function leaderTransferPlan(memory, snapshot, partySize) {
    const rotations = memory.rotations;
    if (!Array.isArray(rotations) || rotations.length < 2 || rotations.length > 10 ||
        !Number.isInteger(partySize) || partySize < 1 || partySize > 12) throw new Error("輪替或隊伍資料不完整");
    const names = rotations.map((_, i) => String(i + 1).padStart(2, "0"));
    const profiles = snapshot.profiles;
    if (new Set([...profiles.map(p => p.name), ...names]).size > 10) throw new Error("新隊長配置格位不足，最多 10 份。");
    const commands = rotations.map((rotation, i) => {
      const next = (i + 1) % names.length;
      const maps = rotation.maps;
      const hand = maps?.at(-1)?.mapId;
      if (!rotation.enabled || !hand || maps.length < 2 || maps.length > 12 ||
          hand !== rotations[next].maps?.[0]?.mapId) throw new Error("配置 " + names[i] + " 交接地圖不完整");
      const existing = profiles.find(p => p.name === names[i]);
      const base = existing ? existing.config : snapshot.config;
      if (!isPlainObject(base)) throw new Error("無法讀取新隊長配置 " + names[i]);
      const config = clone(base);
      const macros = (config.macros || []).filter(m => !isHandoff(m));
      if (macros.length >= 10) throw new Error("配置 " + names[i] + " 沒有交接巨集空位");
      config.mapRotation = clone(rotation);
      config.lockMap = maps[0].mapId;
      config.macros = [leaderHandoff(names[next], hand, partySize), ...macros];
      return { type: "profileSave", name: names[i], config };
    });
    commands.push({ type: "profileApply", name: "01" });
    return { commands, names, overwritten: names.filter(name => profiles.some(p => p.name === name)) };
  }

  function addRotationStop(cfg, mapId, minutes = 10) {
    const rot = ensureMapRotation(cfg);
    if (rot.maps.length >= 12 || rot.maps.some(s => s.mapId === String(mapId).trim())) return rot;
    return addGeneratorStop(cfg, mapId, minutes);
  }

  function addGeneratorStop(cfg, mapId, minutes = 10) {
    const rot = ensureMapRotation(cfg);
    const id = String(mapId || "").trim();
    if (!id || rot.maps.length >= 110) return rot;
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

  // ==========================================================================
  // Unified Loot Manager (v1.20.0, aligned with Tampermonkey batch-profile-sync)
  // ==========================================================================
  function isMapLootAction(action) {
    return action === "rarePickup" || action === "priority" || action === "skip";
  }

  function getLootFlags(cfg, scopeMapId = "") {
    const safeCfg = cfg && typeof cfg === "object" ? cfg : {};
    const entry = scopeMapId ? (getMapOverrideEntry(safeCfg, scopeMapId) || {}) : safeCfg;
    const rareSet = new Set(Array.isArray(entry.rarePickup) ? entry.rarePickup.map(Number) : []);
    const prioSet = new Set(Array.isArray(entry.lootPriority?.items) ? entry.lootPriority.items.map(Number) : []);
    const storageSet = new Set(Array.isArray(safeCfg.autoStorage?.items) ? safeCfg.autoStorage.items.map(Number) : []);
    const sellSet = new Set(Array.isArray(safeCfg.autoSell) ? safeCfg.autoSell.map(Number) : []);
    const discardSet = new Set(Array.isArray(safeCfg.autoDiscard) ? safeCfg.autoDiscard.map(Number) : []);
    const lf = entry.lootFilter && typeof entry.lootFilter === "object" ? entry.lootFilter : null;
    const filterItems = new Set(Array.isArray(lf?.items) ? lf.items.map(Number) : []);
    const isSkipped = (id) => {
      const nid = Number(id);
      if (!lf) return false;
      if (lf.mode === "only") return !filterItems.has(nid);
      return filterItems.has(nid);
    };
    return { rareSet, prioSet, storageSet, sellSet, discardSet, isSkipped, hasOverride: Boolean(scopeMapId && getMapOverrideEntry(safeCfg, scopeMapId)) };
  }

  function removeIdsFromDiscard(cfg, idSet) {
    if (!Array.isArray(cfg?.autoDiscard)) return;
    const next = cfg.autoDiscard.filter((id) => !idSet.has(Number(id)));
    if (next.length) cfg.autoDiscard = next;
    else delete cfg.autoDiscard;
  }

  function findDiscardWarnings(itemIds, dropCatalog = null) {
    const out = [];
    const seen = new Set();
    for (const raw of (Array.isArray(itemIds) ? itemIds : [])) {
      const id = Number(raw);
      if (!Number.isFinite(id) || id <= 0 || seen.has(id)) continue;
      seen.add(id);
      const info = dropCatalog?.items?.[String(id)];
      const cat = info ? String(info[1] || "") : "";
      const cardSlots = info ? Number(info[4]) || 0 : 0;
      const isCard = cat === "card" || (id >= 4001 && id <= 4600);
      const isSlottedEquip = cat === "equipment" && cardSlots > 0;
      if (isCard || isSlottedEquip) out.push(id);
    }
    return out;
  }

  function collectAllConfiguredLootIds(cfg) {
    const safeCfg = cfg && typeof cfg === "object" ? cfg : {};
    const ids = new Set();
    const addArr = (arr) => {
      if (!Array.isArray(arr)) return;
      for (const raw of arr) {
        const n = Number(raw);
        if (Number.isInteger(n) && n > 0) ids.add(n);
      }
    };
    addArr(safeCfg.rarePickup);
    addArr(safeCfg.lootPriority?.items);
    addArr(safeCfg.lootFilter?.items);
    addArr(safeCfg.autoDiscard);
    addArr(safeCfg.autoStorage?.items);
    addArr(safeCfg.autoSell);
    for (const entry of (Array.isArray(safeCfg.mapOverrides) ? safeCfg.mapOverrides : [])) {
      if (!entry || typeof entry !== "object") continue;
      addArr(entry.rarePickup);
      addArr(entry.lootPriority?.items);
      addArr(entry.lootFilter?.items);
    }
    return [...ids];
  }

  function mapDropsItem(dropCatalog, mapId, itemId) {
    if (!dropCatalog || !Array.isArray(dropCatalog.maps) || !dropCatalog.monsters) return false;
    const mapRow = dropCatalog.maps.find((m) => m && m[0] === mapId);
    if (!mapRow || !Array.isArray(mapRow[2])) return false;
    const nid = Number(itemId);
    for (const monId of mapRow[2]) {
      const mon = dropCatalog.monsters[String(monId)];
      if (!mon || !Array.isArray(mon[7])) continue;
      if (mon[7].some((d) => Number(d[0]) === nid)) return true;
    }
    return false;
  }

  /**
   * Summarizes ALL configured loot handling rules for a single item across
   * global settings (rarePickup, lootPriority, lootFilter, autoDiscard, autoStorage, autoSell)
   * AND every per-map override in mapOverrides.
   */
  function summarizeItemLootRules(cfg, itemId, options = {}) {
    const safeCfg = cfg && typeof cfg === "object" ? cfg : {};
    const id = Number(itemId);
    const mapLabelFn = typeof options.mapLabel === "function" ? options.mapLabel : (mid) => mid;
    const dropCatalog = options.dropCatalog || null;
    if (!Number.isInteger(id) || id <= 0) {
      return {
        itemId: id,
        global: { rarePickup: false, priority: false, skip: false, onlyPick: false, discard: false, storage: false, storageKeep: 0, sell: false, labels: [] },
        mapOverrides: [],
        hasAny: false,
      };
    }

    const hasId = (arr) => Array.isArray(arr) && arr.some((x) => Number(x) === id);
    const gRare = hasId(safeCfg.rarePickup);
    const gPrio = hasId(safeCfg.lootPriority?.items);
    const gLf = safeCfg.lootFilter && typeof safeCfg.lootFilter === "object" ? safeCfg.lootFilter : null;
    const gOnlyPick = Boolean(gLf && gLf.mode === "only" && hasId(gLf.items));
    const gSkip = Boolean(gLf && ((gLf.mode === "except" && hasId(gLf.items)) || (gLf.mode === "only" && !hasId(gLf.items))));
    const gDiscard = hasId(safeCfg.autoDiscard);
    const gStorage = hasId(safeCfg.autoStorage?.items);
    const gKeep = gStorage ? (Number(safeCfg.autoStorage?.keep?.[id] ?? safeCfg.autoStorage?.keep?.[String(id)]) || 0) : 0;
    const gSell = hasId(safeCfg.autoSell);

    const gLabels = [];
    if (gRare) gLabels.push("必撿");
    if (gPrio) gLabels.push("優先");
    if (gOnlyPick) gLabels.push("只撿");
    else if (gSkip) gLabels.push(gLf.mode === "only" ? "不撿(只撿模式)" : "不撿");
    if (gDiscard) gLabels.push("丟棄");
    if (gStorage) gLabels.push(gKeep > 0 ? `存倉(留${gKeep})` : "存倉");
    if (gSell) gLabels.push("賣出");

    const mapOverrides = [];
    for (const entry of (Array.isArray(safeCfg.mapOverrides) ? safeCfg.mapOverrides : [])) {
      if (!entry || !Array.isArray(entry.maps) || !entry.maps.length) continue;
      const mRare = hasId(entry.rarePickup);
      const mPrio = hasId(entry.lootPriority?.items);
      const mLf = entry.lootFilter && typeof entry.lootFilter === "object" ? entry.lootFilter : null;
      const mOnlyPick = Boolean(mLf && mLf.mode === "only" && hasId(mLf.items));
      const mExceptSkip = Boolean(mLf && mLf.mode === "except" && hasId(mLf.items));
      const mOnlyImplicitSkip = Boolean(mLf && mLf.mode === "only" && !hasId(mLf.items));

      for (const mid of entry.maps) {
        const labels = [];
        if (mRare) labels.push("必撿");
        if (mPrio) labels.push("優先");
        if (mOnlyPick) labels.push("只撿");
        else if (mExceptSkip) labels.push("不撿");
        else if (mOnlyImplicitSkip && (!dropCatalog || mapDropsItem(dropCatalog, mid, id))) {
          labels.push("不撿(只撿模式)");
        }
        if (!labels.length) continue;
        mapOverrides.push({
          mapId: mid,
          mapName: mapLabelFn(mid),
          rarePickup: mRare,
          priority: mPrio,
          onlyPick: mOnlyPick,
          skip: mExceptSkip || (mOnlyImplicitSkip && labels.includes("不撿(只撿模式)")),
          labels,
        });
      }
    }

    const hasAny = gLabels.length > 0 || mapOverrides.length > 0;
    return {
      itemId: id,
      global: {
        rarePickup: gRare,
        priority: gPrio,
        skip: gSkip,
        onlyPick: gOnlyPick,
        discard: gDiscard,
        storage: gStorage,
        storageKeep: gKeep,
        sell: gSell,
        labels: gLabels,
      },
      mapOverrides,
      hasAny,
    };
  }

  function applyBulkLootAction(cfg, itemIds, action, scopeMapId = "", dropIds = null) {
    const restrictToMap = Boolean(scopeMapId && isMapLootAction(action));
    const inScope = (id) => !restrictToMap || !dropIds || Boolean(dropIds.has(Number(id)));
    const ids = uniqueIds(restrictToMap && Array.isArray(itemIds) ? itemIds.filter(inScope) : itemIds);
    if (!ids.length) return { ok: true, changed: 0, note: "" };
    const idSet = new Set(ids);

    if (action === "storage") {
      if (!cfg.autoStorage || typeof cfg.autoStorage !== "object") {
        cfg.autoStorage = { enabled: true, abovePercent: 50, items: [] };
      }
      cfg.autoStorage.enabled = true;
      cfg.autoStorage.items = uniqueIds([...(cfg.autoStorage.items || []), ...ids]);
      cfg.autoSell = uniqueIds((cfg.autoSell || []).filter((id) => !idSet.has(id)));
      return { ok: true, changed: ids.length, note: `已設 ${ids.length} 項存倉（已自賣出移出）` };
    }

    if (action === "sell") {
      cfg.autoSell = uniqueIds([...(cfg.autoSell || []), ...ids]);
      if (cfg.autoStorage && Array.isArray(cfg.autoStorage.items)) {
        cfg.autoStorage.items = uniqueIds(cfg.autoStorage.items.filter((id) => !idSet.has(id)));
      }
      return { ok: true, changed: ids.length, note: `已設 ${ids.length} 項賣出（已自存倉移出）` };
    }

    if (action === "discard") {
      const merged = uniqueIds([...(cfg.autoDiscard || []), ...ids]).slice(0, GLOBAL_LOOT_MAX);
      if (merged.length) cfg.autoDiscard = merged;
      else delete cfg.autoDiscard;
      const mergedSet = new Set(merged);
      const appliedSet = new Set(ids.filter((id) => mergedSet.has(id)));
      const clearExemptions = (target, isOverride) => {
        if (Array.isArray(target.rarePickup)) {
          target.rarePickup = target.rarePickup.filter((id) => !appliedSet.has(Number(id)));
          if (!target.rarePickup.length && isOverride) delete target.rarePickup;
        }
        if (target.lootPriority && Array.isArray(target.lootPriority.items)) {
          target.lootPriority.items = target.lootPriority.items.filter((id) => !appliedSet.has(Number(id)));
          if (!target.lootPriority.items.length && !target.lootPriority.rare) delete target.lootPriority;
        }
      };
      if (scopeMapId && getMapOverrideEntry(cfg, scopeMapId)) {
        patchMapOverrideLoot(cfg, scopeMapId, (entry) => clearExemptions(entry, true));
      } else {
        clearExemptions(cfg, false);
      }
      const truncated = ids.some((id) => !mergedSet.has(id));
      return {
        ok: true,
        changed: appliedSet.size,
        note: truncated
          ? `已達丟棄清單上限 ${GLOBAL_LOOT_MAX} 項，保留前 ${GLOBAL_LOOT_MAX} 項`
          : `全圖共用；掛機中偷到／撿到直接丟掉`,
      };
    }

    const pickMax = scopeMapId ? OVERRIDE_PICK_MAX : GLOBAL_PICK_MAX;
    const lootMax = scopeMapId ? OVERRIDE_LOOT_MAX : GLOBAL_LOOT_MAX;

    if (action === "clear") {
      if (cfg.autoStorage && Array.isArray(cfg.autoStorage.items)) {
        cfg.autoStorage.items = cfg.autoStorage.items.filter((id) => !idSet.has(id));
      }
      if (Array.isArray(cfg.autoSell)) {
        cfg.autoSell = cfg.autoSell.filter((id) => !idSet.has(id));
      }
      removeIdsFromDiscard(cfg, idSet);
      const clearTarget = (target) => {
        if (Array.isArray(target.rarePickup)) target.rarePickup = target.rarePickup.filter((id) => !idSet.has(id));
        if (target.lootPriority && Array.isArray(target.lootPriority.items)) {
          target.lootPriority.items = target.lootPriority.items.filter((id) => !idSet.has(id));
          if (!target.lootPriority.items.length && !target.lootPriority.rare) delete target.lootPriority;
        }
        if (target.lootFilter && Array.isArray(target.lootFilter.items)) {
          if (target.lootFilter.mode === "only") {
            target.lootFilter.items = uniqueIds([...target.lootFilter.items, ...ids]);
          } else {
            target.lootFilter.items = target.lootFilter.items.filter((id) => !idSet.has(id));
            if (!target.lootFilter.items.length && !target.lootFilter.skipRare) delete target.lootFilter;
          }
        }
        if (Array.isArray(target.rarePickup) && !target.rarePickup.length && scopeMapId) delete target.rarePickup;
      };
      if (scopeMapId) {
        if (getMapOverrideEntry(cfg, scopeMapId)) {
          patchMapOverrideLoot(cfg, scopeMapId, clearTarget);
        }
      } else {
        clearTarget(cfg);
      }
      return { ok: true, changed: ids.length, note: `已清除 ${ids.length} 項設定` };
    }

    const mutatePickup = (target) => {
      if (action === "rarePickup") {
        const merged = uniqueIds([...(target.rarePickup || []).filter(inScope), ...ids]).slice(0, pickMax);
        target.rarePickup = merged;
        if (target.lootFilter?.mode === "except" && Array.isArray(target.lootFilter.items)) {
          target.lootFilter.items = uniqueIds(target.lootFilter.items.filter((id) => inScope(id) && !idSet.has(id))).slice(0, lootMax);
          if (!target.lootFilter.items.length && !target.lootFilter.skipRare) delete target.lootFilter;
        }
        if (!scopeMapId) removeIdsFromDiscard(cfg, new Set(merged));
        const truncated = ids.some((id) => !merged.includes(id));
        const hasGlobalDiscard = scopeMapId && Array.isArray(cfg.autoDiscard) && merged.some((id) => cfg.autoDiscard.includes(id));
        return {
          changed: merged.length,
          note: truncated
            ? `已達${scopeMapId ? "單圖" : "全域"}必撿上限 ${pickMax} 項，保留前 ${pickMax} 項`
            : (hasGlobalDiscard ? "本圖必撿會覆蓋全域丟棄清單" : ""),
        };
      }
      if (action === "priority") {
        const prev = target.lootPriority && typeof target.lootPriority === "object" ? target.lootPriority : { items: [] };
        const merged = uniqueIds([...(prev.items || []).filter(inScope), ...ids]).slice(0, pickMax);
        target.lootPriority = { ...(prev.rare ? { rare: true } : {}), items: merged };
        if (target.lootFilter?.mode === "except" && Array.isArray(target.lootFilter.items)) {
          target.lootFilter.items = uniqueIds(target.lootFilter.items.filter((id) => inScope(id) && !idSet.has(id))).slice(0, lootMax);
          if (!target.lootFilter.items.length && !target.lootFilter.skipRare) delete target.lootFilter;
        }
        if (!scopeMapId) removeIdsFromDiscard(cfg, new Set(merged));
        const truncated = ids.some((id) => !merged.includes(id));
        const hasGlobalDiscard = scopeMapId && Array.isArray(cfg.autoDiscard) && merged.some((id) => cfg.autoDiscard.includes(id));
        return {
          changed: merged.length,
          note: truncated
            ? `已達優先撿上限 ${pickMax} 項，保留前 ${pickMax} 項`
            : (hasGlobalDiscard ? "本圖優先撿會覆蓋全域丟棄清單" : ""),
        };
      }
      if (action === "skip") {
        const curFilter = target.lootFilter && typeof target.lootFilter === "object"
          ? clone(target.lootFilter)
          : { mode: "except", items: [] };
        if (curFilter.mode === "only") {
          curFilter.items = uniqueIds((curFilter.items || []).filter((id) => inScope(id) && !idSet.has(id))).slice(0, lootMax);
        } else {
          curFilter.mode = "except";
          curFilter.items = uniqueIds([...(curFilter.items || []).filter(inScope), ...ids]).slice(0, lootMax);
        }
        target.lootFilter = curFilter;
        if (Array.isArray(target.rarePickup)) {
          target.rarePickup = target.rarePickup.filter((id) => !idSet.has(id));
          if (!target.rarePickup.length && scopeMapId) delete target.rarePickup;
        }
        if (target.lootPriority && Array.isArray(target.lootPriority.items)) {
          target.lootPriority.items = target.lootPriority.items.filter((id) => !idSet.has(id));
          if (!target.lootPriority.items.length && !target.lootPriority.rare) delete target.lootPriority;
        }
        return { changed: ids.length, note: "" };
      }
      return { changed: 0, note: "" };
    };

    let outcome = { changed: 0, note: "" };
    if (scopeMapId) {
      const res = patchMapOverrideLoot(cfg, scopeMapId, (entry) => { outcome = mutatePickup(entry); });
      if (!res || !res.ok) return { ok: false, changed: 0, reason: res?.reason || "limit_reached", note: "" };
    } else {
      outcome = mutatePickup(cfg);
    }
    return { ok: true, ...outcome };
  }

  function toggleSingleLootAction(cfg, itemId, kind, scopeMapId = "", dropIds = null) {
    const id = Number(itemId);
    if (!Number.isFinite(id) || id <= 0) return { ok: false, changed: 0, note: "" };
    const flags = getLootFlags(cfg, scopeMapId);
    if (kind === "storage") {
      if (flags.storageSet.has(id)) {
        cfg.autoStorage.items = (cfg.autoStorage.items || []).filter((x) => Number(x) !== id);
        return { ok: true, changed: 1, active: false, note: "" };
      }
      return { ...applyBulkLootAction(cfg, [id], "storage", scopeMapId, dropIds), active: true };
    }
    if (kind === "sell") {
      if (flags.sellSet.has(id)) {
        cfg.autoSell = (cfg.autoSell || []).filter((x) => Number(x) !== id);
        return { ok: true, changed: 1, active: false, note: "" };
      }
      return { ...applyBulkLootAction(cfg, [id], "sell", scopeMapId, dropIds), active: true };
    }
    if (kind === "discard") {
      if (flags.discardSet.has(id)) {
        removeIdsFromDiscard(cfg, new Set([id]));
        return { ok: true, changed: 1, active: false, note: "" };
      }
      return { ...applyBulkLootAction(cfg, [id], "discard", scopeMapId, dropIds), active: true };
    }
    if (kind === "rarePickup") {
      if (flags.rareSet.has(id)) {
        const removeRare = (t) => {
          t.rarePickup = (t.rarePickup || []).filter((x) => Number(x) !== id);
          if (!t.rarePickup.length && scopeMapId) delete t.rarePickup;
        };
        if (scopeMapId) patchMapOverrideLoot(cfg, scopeMapId, removeRare);
        else removeRare(cfg);
        return { ok: true, changed: 1, active: false, note: "" };
      }
      return { ...applyBulkLootAction(cfg, [id], "rarePickup", scopeMapId, dropIds), active: true };
    }
    if (kind === "priority") {
      if (flags.prioSet.has(id)) {
        const removePrio = (t) => {
          if (!t.lootPriority) return;
          t.lootPriority.items = (t.lootPriority.items || []).filter((x) => Number(x) !== id);
          if (!t.lootPriority.items.length && !t.lootPriority.rare) delete t.lootPriority;
        };
        if (scopeMapId) patchMapOverrideLoot(cfg, scopeMapId, removePrio);
        else removePrio(cfg);
        return { ok: true, changed: 1, active: false, note: "" };
      }
      return { ...applyBulkLootAction(cfg, [id], "priority", scopeMapId, dropIds), active: true };
    }
    if (kind === "skip") {
      if (flags.isSkipped(id)) {
        const removeSkip = (t) => {
          if (!t.lootFilter) return;
          if (t.lootFilter.mode === "only") {
            t.lootFilter.items = uniqueIds([...(t.lootFilter.items || []), id]);
          } else {
            t.lootFilter.items = (t.lootFilter.items || []).filter((x) => Number(x) !== id);
            if (!t.lootFilter.items.length && !t.lootFilter.skipRare) delete t.lootFilter;
          }
        };
        if (scopeMapId) patchMapOverrideLoot(cfg, scopeMapId, removeSkip);
        else removeSkip(cfg);
        return { ok: true, changed: 1, active: false, note: "" };
      }
      return { ...applyBulkLootAction(cfg, [id], "skip", scopeMapId, dropIds), active: true };
    }
    return { ok: false, changed: 0, note: "" };
  }

  function buildDropItemsForMaps(dropCatalog, mapIds) {
    if (!dropCatalog || !Array.isArray(dropCatalog.maps) || !dropCatalog.monsters || !dropCatalog.items) return [];
    const mapById = new Map(dropCatalog.maps.map((m) => [m[0], m]));
    const agg = new Map();
    const seenMaps = new Set();
    for (const mid of (mapIds || [])) {
      if (!mid || seenMaps.has(mid)) continue;
      seenMaps.add(mid);
      const mapRow = mapById.get(mid);
      if (!mapRow || !Array.isArray(mapRow[2])) continue;
      for (const monId of mapRow[2]) {
        const mon = dropCatalog.monsters[String(monId)];
        if (!mon || !Array.isArray(mon[7])) continue;
        const monName = String(mon[0] || monId);
        for (const drop of mon[7]) {
          const itemId = Number(drop[0]);
          const rate = Number(drop[1]) || 0;
          const isCard = Boolean(drop[2] === 1 || (itemId >= 4001 && itemId <= 4600));
          const info = dropCatalog.items[String(itemId)];
          if (!info) continue;
          let rec = agg.get(itemId);
          if (!rec) {
            rec = {
              id: itemId,
              name: String(info[0] || itemId),
              cat: isCard ? "card" : String(info[1] || "etc"),
              sell: Number(info[2]) || 0,
              weight: Number(info[3]) || 0,
              cardSlots: Number(info[4]) || 0,
              isCard,
              maxRate: rate,
              sources: [monName],
            };
            agg.set(itemId, rec);
          } else {
            if (rate > rec.maxRate) rec.maxRate = rate;
            if (!rec.sources.includes(monName)) rec.sources.push(monName);
          }
        }
      }
    }
    return [...agg.values()];
  }

  function applyRotationRarePickupByMap(cfg, dropCatalog) {
    const rotMaps = uniqueStrings((cfg?.mapRotation?.maps || []).map((s) => (typeof s === "string" ? s : s?.mapId)));
    if (!cfg?.mapRotation?.enabled || !rotMaps.length) {
      return { ok: false, mapCount: 0, truncatedMaps: 0, reason: "no_rotation" };
    }
    let mapCount = 0;
    let truncatedMaps = 0;
    for (const mid of rotMaps) {
      const drops = buildDropItemsForMaps(dropCatalog, [mid])
        .sort((a, b) => (b.maxRate - a.maxRate) || (b.sell - a.sell) || (a.id - b.id));
      if (!drops.length) continue;
      if (drops.length > OVERRIDE_PICK_MAX) truncatedMaps += 1;
      const topIds = drops.slice(0, OVERRIDE_PICK_MAX).map((d) => d.id);
      const dropIds = new Set(drops.map((d) => d.id));
      const res = patchMapOverrideLoot(cfg, mid, (entry) => {
        entry.rarePickup = topIds;
        if (entry.lootFilter?.mode === "except" && Array.isArray(entry.lootFilter.items)) {
          entry.lootFilter.items = entry.lootFilter.items.filter((x) => !topIds.includes(Number(x)));
          if (!entry.lootFilter.items.length && !entry.lootFilter.skipRare) delete entry.lootFilter;
        }
      });
      if (!res || !res.ok) {
        return { ok: false, mapCount, truncatedMaps, reason: res?.reason || "limit_reached" };
      }
      if (dropIds.size) mapCount += 1;
    }
    return { ok: true, mapCount, truncatedMaps, reason: "" };
  }

  // ==========================================================================
  // Unified Supply Manager (v1.21.2: smart shop detection, quick-add & bug-free editing)
  // ==========================================================================
  // Official GENERAL_SHOP_ITEMS + common town arrow shops (src/game/data/shop.ts)
  const GENERAL_SHOP_IDS = new Set([
    501, 502, 503, 504, 645, 656, 657, 601, 602, 713, 715, 716, 717,
    1750, 1751, 1752, 1770,
  ]);

  const QUICK_SUPPLY_ITEMS = [
    { id: 601, source: "townBuy", below: 20, qty: 100 },
    { id: 602, source: "townBuy", below: 5, qty: 20 },
    { id: 504, source: "townBuy", below: 30, qty: 120 },
    { id: 547, source: "restock", below: 30, qty: 150 },
    { id: 505, source: "restock", below: 15, qty: 60 },
    { id: 656, source: "townBuy", below: 3, qty: 15 },
    { id: 657, source: "townBuy", below: 3, qty: 15 },
    { id: 717, source: "townBuy", below: 20, qty: 100 },
    { id: 506, source: "restock", below: 10, qty: 30 },
  ];

  const QUICK_ARROW_ITEMS = [
    { id: 1751, source: "townBuy", below: 200, qty: 1000 },
    { id: 1752, source: "townBuy", below: 200, qty: 1000 },
    { id: 1753, source: "restock", below: 200, qty: 1000 },
    { id: 12009, source: "restock", below: 2, qty: 10 },
    { id: 12008, source: "restock", below: 2, qty: 10 },
    { id: 12006, source: "restock", below: 2, qty: 10 },
  ];

  // Numeric pet monster ID -> food item ID mapping (display names resolved from runtime catalog cache).
  const PET_FOODS = {
    1002: 531, 1113: 508, 1031: 511, 1063: 534, 1049: 507, 1011: 537, 1042: 1002,
    1035: 716, 1167: 537, 1107: 537, 1052: 537, 1014: 537, 1077: 537, 1019: 537,
    1056: 537, 1057: 532, 1023: 537, 1026: 537, 1110: 537, 1170: 537, 1029: 537,
    1155: 537, 1109: 711, 1101: 518, 1188: 537, 1200: 929, 1275: 504, 1122: 7821,
    1123: 7821, 1125: 7821, 1385: 7822, 1382: 7823, 1208: 7824, 1040: 6111, 1143: 6098,
    1148: 6108, 1179: 6100, 1299: 6104, 1379: 6112, 1401: 6099, 1404: 6106, 1416: 6105,
    1495: 6109, 1504: 6107, 1505: 6097, 1513: 6095, 1586: 6096, 1837: 6114,
  };
  const TOWN_PET_FOODS = new Set([504, 537, 6095, 6096, 6097, 6098, 6099, 6100, 6104, 6105, 6106, 6107, 6108, 6109, 6111, 6112, 6114, 7821, 7822, 7823, 7824]);

  function petSupply(mob, catalogs = null) {
    const mobId = Number(mob);
    const id = PET_FOODS[mobId];
    if (!id) return null;
    const name = catalogs?.monsterById?.get?.(mobId) || `#${mobId}`;
    const label = catalogs?.itemById?.get?.(id)?.name || `#${id}`;
    return { name, id, label, source: isShopBuyableItem(id) ? "townBuy" : "restock", below: 5, qty: 30 };
  }

  function isShopBuyableItem(itemId) {
    return GENERAL_SHOP_IDS.has(Number(itemId)) || TOWN_PET_FOODS.has(Number(itemId));
  }

  function defaultSupplyQtyForItem(itemId, cat = "") {
    const id = Number(itemId);
    const preset = QUICK_SUPPLY_ITEMS.find((x) => x.id === id) || QUICK_ARROW_ITEMS.find((x) => x.id === id);
    if (preset) return { below: preset.below, qty: preset.qty, source: preset.source };
    if (QUIVER_TO_ARROW[id]) return { below: 2, qty: 10, source: "restock" };
    if (cat === "ammo" || (id >= 1750 && id <= 1772)) {
      return { below: 200, qty: 1000, source: isShopBuyableItem(id) ? "townBuy" : "restock" };
    }
    if (id === 601) return { below: 20, qty: 100, source: "townBuy" };
    if (id === 602) return { below: 5, qty: 20, source: "townBuy" };
    if (id === 715 || id === 716 || id === 717) return { below: 20, qty: 100, source: "townBuy" };
    if (cat === "sp" || id === 505) return { below: 15, qty: 60, source: "restock" };
    if (cat === "buff" || id === 645 || id === 656 || id === 657) {
      return { below: 3, qty: 15, source: isShopBuyableItem(id) ? "townBuy" : "restock" };
    }
    if (cat === "hp" || cat === "hpsp" || (id >= 501 && id <= 504) || id === 547) {
      return { below: 30, qty: 120, source: isShopBuyableItem(id) ? "townBuy" : "restock" };
    }
    return { below: 20, qty: 100, source: isShopBuyableItem(id) ? "townBuy" : "restock" };
  }

  function listMergedSupplyRules(cfg) {
    const map = new Map();
    for (const r of (cfg?.townBuy || [])) {
      const id = Number(r.itemId);
      if (!Number.isFinite(id) || id <= 0) continue;
      const pack = r.pack !== undefined && hasArrowQuiver(id) ? clampInt(r.pack, 0, 30000, 0) : undefined;
      map.set(id, { itemId: id, below: Number(r.below) || 1, qty: Number(r.qty) || 1, inShop: true, inStorage: false, pack });
    }
    for (const r of (cfg?.restock || [])) {
      const id = Number(r.itemId);
      if (!Number.isFinite(id) || id <= 0) continue;
      const cur = map.get(id);
      if (cur) {
        cur.inStorage = true;
      } else {
        map.set(id, { itemId: id, below: Number(r.below) || 1, qty: Number(r.qty) || 1, inShop: false, inStorage: true, pack: undefined });
      }
    }
    return [...map.values()].map((row) => ({
      itemId: row.itemId,
      below: row.below,
      qty: row.qty,
      source: row.inShop && row.inStorage ? "both" : row.inShop ? "townBuy" : "restock",
      ...(row.pack !== undefined ? { pack: row.pack } : {}),
    }));
  }

  function setSupplyRule(cfg, itemId, opts = {}) {
    const id = Number(itemId);
    if (!Number.isFinite(id) || id <= 0) return { autoLinkedArrow: null, below: 0, qty: 0, pack: undefined };
    const existing = listMergedSupplyRules(cfg).find((r) => r.itemId === id);
    const source = opts.source ?? existing?.source ?? defaultSupplyQtyForItem(id).source;
    if (source === "remove") {
      cfg.townBuy = removeRestockRule(cfg.townBuy, id);
      cfg.restock = removeRestockRule(cfg.restock, id);
      return { autoLinkedArrow: null, below: 0, qty: 0, pack: undefined };
    }
    const below = clampInt(opts.below ?? existing?.below ?? 20, 1, 30000, 20);
    const rawQty = clampInt(opts.qty ?? existing?.qty ?? Math.max(below, 100), 1, 30000, Math.max(below, 100));
    const qty = Math.max(below, rawQty);
    const hasPackOpt = Object.prototype.hasOwnProperty.call(opts, "pack");
    const nextPack = hasPackOpt
      ? (opts.pack === null || opts.pack === undefined ? null : clampInt(opts.pack, 0, 30000, 0))
      : undefined;
    const townBuyExtra = hasPackOpt ? { pack: nextPack } : null;

    if (source === "townBuy") {
      cfg.townBuy = upsertRestockRule(cfg.townBuy, id, below, qty, townBuyExtra);
      cfg.restock = removeRestockRule(cfg.restock, id);
    } else if (source === "restock") {
      cfg.restock = upsertRestockRule(cfg.restock, id, below, qty, { pack: null });
      cfg.townBuy = removeRestockRule(cfg.townBuy, id);
    } else if (source === "both") {
      cfg.townBuy = upsertRestockRule(cfg.townBuy, id, below, qty, townBuyExtra);
      cfg.restock = upsertRestockRule(cfg.restock, id, below, qty, { pack: null });
    }
    let autoLinkedArrow = null;
    const linkedArrowId = QUIVER_TO_ARROW[id] || (typeof nextPack === "number" && hasArrowQuiver(id) ? id : null);
    if (linkedArrowId) {
      if (!cfg.autoBuy || typeof cfg.autoBuy !== "object") cfg.autoBuy = {};
      const quivers = uniqueIds(cfg.autoBuy.quivers || []);
      if (!quivers.includes(linkedArrowId)) {
        cfg.autoBuy.quivers = [...quivers, linkedArrowId];
        autoLinkedArrow = linkedArrowId;
      }
      if (!cfg.autoBuy.quiverBelow) cfg.autoBuy.quiverBelow = 50;
    }
    const finalPack = (source === "townBuy" || source === "both") && hasArrowQuiver(id)
      ? (hasPackOpt ? (nextPack === null ? undefined : nextPack) : existing?.pack)
      : undefined;
    return { autoLinkedArrow, below, qty, pack: finalPack };
  }

  function importPotionsToSupply(cfg, itemCatMap = null) {
    const existing = new Set(listMergedSupplyRules(cfg).map((r) => r.itemId));
    const candidates = [
      ...(cfg?.hpPotion?.items || []).map((id) => [Number(id), "hp"]),
      ...(cfg?.spPotion?.items || []).map((id) => [Number(id), "sp"]),
      ...(cfg?.buffPotion?.items || []).map((id) => [Number(id), "buff"]),
    ];
    let added = 0;
    for (const [id, fallbackCat] of candidates) {
      if (!Number.isFinite(id) || id <= 0 || existing.has(id)) continue;
      const cat = (itemCatMap && itemCatMap.get(id)) || fallbackCat;
      const def = defaultSupplyQtyForItem(id, cat);
      setSupplyRule(cfg, id, { source: def.source, below: def.below, qty: def.qty });
      existing.add(id);
      added += 1;
    }
    return added;
  }

  function importInventorySupplies(cfg, inventory = [], itemCatMap = null) {
    const existing = new Set(listMergedSupplyRules(cfg).map((r) => r.itemId));
    const supplyCats = new Set(["hp", "sp", "hpsp", "buff", "ammo"]);
    const quickIds = new Set([...QUICK_SUPPLY_ITEMS.map((x) => x.id), ...QUICK_ARROW_ITEMS.map((x) => x.id), 715, 716, 717, 678, 525]);
    let added = 0;
    for (const it of (Array.isArray(inventory) ? inventory : [])) {
      const id = Number(it?.itemId ?? it?.id);
      if (!Number.isFinite(id) || id <= 0 || existing.has(id)) continue;
      const cat = (itemCatMap && itemCatMap.get(id)) || "";
      if (!quickIds.has(id) && !QUIVER_TO_ARROW[id] && !supplyCats.has(cat)) continue;
      const def = defaultSupplyQtyForItem(id, cat);
      setSupplyRule(cfg, id, { source: def.source, below: def.below, qty: def.qty });
      existing.add(id);
      added += 1;
    }
    return added;
  }

  const SONG_DANCE_SKILLS = new Set([
    "BA_WHISTLE", "BA_ASSASSINCROSS", "BA_POEMBRAGI", "BA_APPLEIDUN", "BA_DISSONANCE",
    "DC_HUMMING", "DC_DONTFORGETME", "DC_FORTUNEKISS", "DC_SERVICEFORYOU", "DC_UGLYDANCE",
    "BD_LULLABY", "BD_RICHMANKIM", "BD_ETERNALCHAOS", "BD_DRUMBATTLEFIELD",
    "BD_RINGNIBELUNGEN", "BD_ROKISWEIL", "BD_INTOABYSS", "BD_SIEGFRIED",
    "CG_MOONLIT", "CG_HERMODE",
  ]);

  function isSongOrDanceSkill(skillId) {
    return SONG_DANCE_SKILLS.has(String(skillId || ""));
  }

  function toggleSongAllyLackCond(skillRule, mode = "allyLacks") {
    if (!skillRule || !skillRule.skill) return skillRule;
    const key = mode === "allyAnyLacks" ? "allyAnyLacks" : "allyLacks";
    const otherKey = key === "allyLacks" ? "allyAnyLacks" : "allyLacks";
    const sid = String(skillRule.skill);
    const cur = isPlainObject(skillRule.cond) ? clone(skillRule.cond) : {};
    const list = Array.isArray(cur[key]) ? cur[key].map(String) : [];
    const hasIt = list.includes(sid);
    if (hasIt) {
      const nextList = list.filter((x) => x !== sid);
      if (nextList.length) cur[key] = nextList; else delete cur[key];
    } else {
      cur[key] = [...list, sid];
      if (Array.isArray(cur[otherKey])) {
        const nextOther = cur[otherKey].map(String).filter((x) => x !== sid);
        if (nextOther.length) cur[otherKey] = nextOther; else delete cur[otherKey];
      }
    }
    const cleaned = cleanCondObject(cur);
    if (cleaned) skillRule.cond = cleaned; else delete skillRule.cond;
    return skillRule;
  }

  function upsertSongInterruptRule(cfg, sec = 3) {
    if (!cfg || typeof cfg !== "object") return { index: -1, created: false };
    if (!Array.isArray(cfg.skills)) cfg.skills = [];
    const targetSec = clampInt(sec, 1, 300, 3);
    const existingIdx = cfg.skills.findIndex((s) => s && s.skill === "BD_ADAPTATION");
    if (existingIdx >= 0) {
      const cur = cfg.skills[existingIdx];
      cur.lv = 1;
      cur.use = "buff";
      cur.percent = 0;
      delete cur.enabled;
      cur.cond = { ...(isPlainObject(cur.cond) ? cur.cond : {}), performingSec: targetSec };
      return { index: existingIdx, created: false };
    }
    const rule = {
      skill: "BD_ADAPTATION",
      lv: 1,
      use: "buff",
      percent: 0,
      cond: { performingSec: targetSec },
    };
    cfg.skills.unshift(rule);
    return { index: 0, created: true };
  }

  function buildEquipRuleFromWorn(equipment, inventory) {
    const eq = isPlainObject(equipment) ? equipment : {};
    const invUids = new Set(
      (Array.isArray(inventory) ? inventory : [])
        .filter((it) => it && it.uid != null)
        .map((it) => Number(it.uid))
    );
    const hasUid = (u) => {
      const n = Number(u);
      return Number.isFinite(n) && n > 0 && invUids.has(n);
    };
    const rule = {};
    if (hasUid(eq.weapon)) rule.weapon = Number(eq.weapon);
    if (hasUid(eq.shield)) rule.shield = Number(eq.shield);
    if (hasUid(eq.ammo)) rule.ammo = Number(eq.ammo);
    const gearKeys = ["headTop", "headMid", "headLow", "armor", "garment", "shoes", "accessory1", "accessory2"];
    const gear = [];
    for (const k of gearKeys) {
      const u = Number(eq[k]);
      if (hasUid(u) && !gear.includes(u) && gear.length < 8) gear.push(u);
    }
    if (gear.length) rule.gear = gear;
    return rule;
  }

  // ==========================================================================
  // Quick Stat Allocation (/str 99 & 6-stat target planner, official p7.44+)
  // ==========================================================================
  const MAX_STAT_VALUE = 99;
  const ALLOCATE_BATCH_MAX = 300;
  const VALID_STAT_KEYS = STAT_KEYS.map((s) => s.id);

  function statRaiseCost(current) {
    const c = Math.max(1, Math.floor(Number(current) || 1));
    return Math.floor((c - 1) / 10) + 2;
  }

  /**
   * Parses stat command input such as "/str 99", "str 99", or "/str 99 /agi 80 dex 50".
   * Returns { ok, targets, error }.
   */
  function parseStatCommandText(input) {
    const raw = String(input || "").trim();
    if (!raw) return { ok: false, targets: {}, error: "請輸入指令，例如：/str 99" };
    const tokens = raw.split(/[\s,，;；]+/).filter(Boolean);
    const targets = {};
    let i = 0;
    while (i < tokens.length) {
      const key = tokens[i].replace(/^\//, "").toLowerCase();
      if (!VALID_STAT_KEYS.includes(key)) {
        return {
          ok: false,
          targets: {},
          error: `不認得的屬性「${tokens[i]}」；可用：str、agi、vit、int、dex、luk（例如 /str 99）`,
        };
      }
      const valStr = tokens[i + 1];
      if (valStr === undefined || !/^\d+$/.test(valStr)) {
        return {
          ok: false,
          targets: {},
          error: `用法：/${key} 數字（例如 /${key} 99，把 ${key.toUpperCase()} 點到指定數值，上限 ${MAX_STAT_VALUE}）`,
        };
      }
      const val = Number(valStr);
      if (val < 2) {
        return {
          ok: false,
          targets: {},
          error: `${key.toUpperCase()} 目標數值需為 2～${MAX_STAT_VALUE}（是點到這個數字，不是加這麼多）`,
        };
      }
      targets[key] = Math.min(val, MAX_STAT_VALUE);
      i += 2;
    }
    if (!Object.keys(targets).length) {
      return { ok: false, targets: {}, error: "請輸入指令，例如：/str 99" };
    }
    return { ok: true, targets, error: "" };
  }

  /**
   * Computes exact official allocateStats plan(s) for raising currentStats toward targets
   * within availablePoints. Automatically chunks commands if total added points > 300.
   */
  function planStatAllocation(currentStats, availablePoints, targets) {
    const curStats = isPlainObject(currentStats) ? currentStats : {};
    let left = Math.max(0, Math.floor(Number(availablePoints) || 0));
    const plan = {};
    const changes = [];
    let totalAdded = 0;
    let totalSpent = 0;
    let totalShortfall = 0;

    for (const key of VALID_STAT_KEYS) {
      if (!isPlainObject(targets) || targets[key] === undefined || targets[key] === null || targets[key] === "") continue;
      const cur = clampInt(curStats[key], 1, MAX_STAT_VALUE, 1);
      const goal = clampInt(targets[key], 1, MAX_STAT_VALUE, cur);
      if (goal <= cur) continue;

      let n = 0;
      let spent = 0;
      while (cur + n < goal && left >= statRaiseCost(cur + n)) {
        const cost = statRaiseCost(cur + n);
        left -= cost;
        spent += cost;
        n += 1;
      }
      let shortfall = 0;
      for (let v = cur + n; v < goal; v += 1) shortfall += statRaiseCost(v);

      if (n > 0) plan[key] = n;
      totalAdded += n;
      totalSpent += spent;
      totalShortfall += shortfall;
      changes.push({
        stat: key,
        label: key.toUpperCase(),
        from: cur,
        to: cur + n,
        target: goal,
        added: n,
        spent,
        shortfall,
      });
    }

    if (!changes.length) {
      return {
        ok: false,
        plan: {},
        commands: [],
        changes: [],
        totalAdded: 0,
        spent: 0,
        remaining: left,
        shortfall: 0,
        error: "指定屬性皆已達目標數值，無需分配。",
      };
    }
    if (totalAdded === 0) {
      const first = changes[0];
      const nextCost = statRaiseCost(first.from);
      return {
        ok: false,
        plan: {},
        commands: [],
        changes,
        totalAdded: 0,
        spent: 0,
        remaining: left,
        shortfall: totalShortfall,
        error: `屬性點不足：${first.label} ${first.from} → ${first.from + 1} 需要 ${nextCost} 點，目前剩 ${left} 點。`,
      };
    }

    // Chunk into official GROWTH_BATCH_MAX (300) commands
    const commands = [];
    let batch = {};
    let batchCount = 0;
    for (const key of VALID_STAT_KEYS) {
      let rem = plan[key] || 0;
      while (rem > 0) {
        const room = ALLOCATE_BATCH_MAX - batchCount;
        const take = Math.min(rem, room);
        batch[key] = (batch[key] || 0) + take;
        batchCount += take;
        rem -= take;
        if (batchCount >= ALLOCATE_BATCH_MAX) {
          commands.push({ type: "allocateStats", stats: batch });
          batch = {};
          batchCount = 0;
        }
      }
    }
    if (batchCount > 0) commands.push({ type: "allocateStats", stats: batch });

    const parts = changes
      .filter((c) => c.added > 0)
      .map((c) => `${c.label} ${c.from}→${c.to}${c.to < c.target ? `(目標${c.target}差${c.shortfall}點)` : ""}`);
    const summary = totalShortfall > 0
      ? `點數不夠全滿，將先點：${parts.join("、")}（花費 ${totalSpent} 點，剩 ${left} 點）`
      : `${parts.join("、")}（花費 ${totalSpent} 點，剩 ${left} 點）`;

    return {
      ok: true,
      plan,
      commands,
      changes,
      totalAdded,
      spent: totalSpent,
      remaining: left,
      shortfall: totalShortfall,
      summary,
      error: "",
    };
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
    CLEAR_SECTIONS,
    TAB_SECTION_MAP,
    SYNC_PRESETS,
    getSyncPresetSections,
    QUIVER_ARROWS,
    QUIVER_TO_ARROW,
    ARROW_TO_QUIVER,
    hasArrowQuiver,
    DEFAULT_WORLD_STAGE,
    setWorldMeta,
    getWorldMeta,
    hashMaskRegion,
    getMapStage,
    getMapRegion,
    getStageLabel,
    isMapOpenInWorld,
    parseWorldSwitchesFromBundle,
    JOB_FAMILY_DEFS,
    formatJobFamilyLabel,
    getJobFamilyOptions,
    OVERRIDE_PICK_MAX,
    OVERRIDE_LOOT_MAX,
    GLOBAL_LOOT_MAX,
    ITEM_CAT_LABELS,
    GEMSTONE_ITEMS,
    STAT_KEYS,
    ELEMENTS,
    RACES,
    SIZES,
    MACRO_STEP_DEFS,
    HOMUN_SKILLS,
    SUPPORT_SCOPE,
    HEAL_TOO,
    AILMENT_LABELS,
    MOB_STATUS_LABELS,
    JOB_FAMILY_OPTIONS,
    COND_BLOCK_DEFS,
    SONG_DANCE_SKILLS,
    isSongOrDanceSkill,
    toggleSongAllyLackCond,
    upsertSongInterruptRule,
    buildEquipRuleFromWorn,
    clone,
    deepEqual,
    clampInt,
    uniqueIds,
    uniqueStrings,
    moveItem,
    ensureDraftShape,
    diffConfigPaths,
    describeConfigDiff,
    mergeConfigChanges,
    mergeConfigDelta,
    expandSectionIds,
    expandClearSectionIds,
    clearConfigSections,
    summarizeClearSections,
    buildBatchClearPlan,
    mergeSectionKeys,
    listNumericProfiles,
    recommendSyncMode,
    resolveTargetProfiles,
    profileDraftCommand,
    buildSaveCommands,
    buildBatchSyncPlan,
    buildDeltaBatchSyncPlan,
    buildSyncClipboardPayload,
    validateSyncClipboard,
    buildClipboardApplyPlan,
    toggleIdInList,
    upsertRestockRule,
    removeRestockRule,
    upsertGemRule,
    removeGemRule,
    setStorageKeep,
    isMapLootAction,
    getLootFlags,
    collectAllConfiguredLootIds,
    summarizeItemLootRules,
    findDiscardWarnings,
    applyBulkLootAction,
    toggleSingleLootAction,
    buildDropItemsForMaps,
    applyRotationRarePickupByMap,
    QUICK_SUPPLY_ITEMS,
    QUICK_ARROW_ITEMS,
    petSupply,
    isShopBuyableItem,
    defaultSupplyQtyForItem,
    listMergedSupplyRules,
    setSupplyRule,
    importPotionsToSupply,
    importInventorySupplies,
    upsertMonsterRule,
    removeMonsterRule,
    applyMonsterControlPatch,
    applyBatchMonsterPreset,
    getMapOverrideMonsterRules,
    setMapOverrideMonsterRules,
    getMapOverrideEntry,
    patchMapOverrideLoot,
    removeMapOverrideForMap,
    listConfiguredMapOverrides,
    clearMapOverrideSection,
    clearAllMapOverrideSections,
    MAP_OVERRIDE_STASH_KEY,
    MAP_OVERRIDE_STASH_MAX,
    MAP_OVERRIDES_MAX,
    sanitizeMapOverrideEntry,
    summarizeMapOverrideEntry,
    extractMapOverrideForStash,
    extractMapOverrideEntryAt,
    normalizeMapOverrideStash,
    upsertMapOverrideStash,
    renameMapOverrideStash,
    removeFromMapOverrideStash,
    applyStashedMapOverride,
    stashAndReleaseMapOverride,
    stashAllMapOverrides,
    ensureMapRotation,
    addRotationStop,
    addGeneratorStop,
    needsChain,
    copyLeaderRoute,
    leaderTransferPlan,
    rotationPartySize,
    rotationPlan,
    readChain,
    followerMemory,
    appendMacroCopy,
    isHandoff,
    cleanCondObject,
    statRaiseCost,
    parseStatCommandText,
    planStatAllocation,
    exportAutoConfigJson,
    parseImportedAutoConfigJson,
  };

  root.QuickConfigModel = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
