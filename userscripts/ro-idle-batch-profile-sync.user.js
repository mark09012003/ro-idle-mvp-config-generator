// ==UserScript==
// @name         北歐神話：諾倫放置 — 配置強化助手（完整設定介面）
// @namespace    https://github.com/mark09012003/ro-idle-mvp-config-generator
// @version      4.5.0
// @description  使用 playpq.com 原生介面樣式，提供掉落物管理、怪物控制、MVP／BOSS 巡迴與多配置串接、同帳號全角色配置檢視與批次設定，以及可編輯各區塊設定的配置視窗。
// @author       mark09012003
// @license      MIT
// @homepageURL  https://github.com/mark09012003/ro-idle-mvp-config-generator
// @supportURL   https://github.com/mark09012003/ro-idle-mvp-config-generator/issues
// @downloadURL  https://mark09012003.github.io/ro-idle-mvp-config-generator/userscripts/ro-idle-batch-profile-sync.user.js
// @updateURL    https://mark09012003.github.io/ro-idle-mvp-config-generator/userscripts/ro-idle-batch-profile-sync.user.js
// @match        https://playpq.com/*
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
  const SCRIPT_VERSION = "4.5.0";
  const ROTATION_MAX_MAPS = 12;
  const ROTATION_CHAIN_CAPACITY = ROTATION_MAX_MAPS - 1;
  const PROFILE_MAX_COUNT = 10;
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

  const field = (type, label, defaultValue, options) => ({
    type, label, defaultValue, ...(options ? { options } : {}),
  });
  const bool = (label, defaultValue = false) => field("boolean", label, defaultValue);
  const number = (label, defaultValue = 0) => field("number", label, defaultValue);
  const text = (label, defaultValue = "") => field("string", label, defaultValue);
  const choice = (label, options, defaultValue = options[0]?.[0]) =>
    field("enum", label, defaultValue, options);
  const object = (label, fields = {}, defaultValue = {}) => ({ type: "object", label, fields, defaultValue });
  const record = (label, item, defaultValue = {}) => ({ type: "record", label, item, defaultValue });
  const list = (label, item, defaultValue = [], maxItems) => ({
    type: "array", label, item, defaultValue, ...(maxItems ? { maxItems } : {}),
  });
  const conditionSchema = object("使用條件", {
    hpBelow: number("HP 低於 (%)"),
    hpAbove: number("HP 高於 (%)"),
    spBelow: number("SP 低於 (%)"),
    spAbove: number("SP 高於 (%)"),
    baseLvAbove: number("Base 等級高於"),
    baseLvBelow: number("Base 等級低於"),
    jobLvAbove: number("Job 等級高於"),
    jobLvBelow: number("Job 等級低於"),
    targetHpAbove: number("目標 HP 高於 (%)"),
    targetHpBelow: number("目標 HP 低於 (%)"),
    minIntervalSec: number("最短使用間隔 (秒)"),
    refreshBeforeSec: number("提前刷新 (秒)"),
  });
  const potionSchema = (label, belowDefault) => object(label, {
    enabled: bool("啟用"),
    belowPercent: number("低於此百分比時使用", belowDefault),
    items: list("使用道具", field("entity", "道具", 0, { entity: "item" })),
    cond: conditionSchema,
  });
  const skillSchema = object("技能規則", {
    skill: field("entity", "技能", "", { entity: "skill" }),
    lv: number("技能等級", 1),
    percent: number("SP 門檻 (%)", 0),
    repeat: choice("施放次數", [["continuous", "持續施放"], ["once", "整場一次"]], "continuous"),
    use: choice("使用情境", [["attack", "攻擊"], ["self", "自己"], ["party", "隊友"], ["target", "目標"]], "attack"),
    enabled: bool("啟用", true),
    cond: conditionSchema,
    then: list("後續技能", object("後續技能", {
      skill: field("entity", "技能", "", { entity: "skill" }),
      lv: number("技能等級", 1),
    })),
  });
  const supplySchema = object("補給道具", {
    itemId: field("entity", "道具", 0, { entity: "item" }),
    qty: number("補給數量", 1),
    targetQty: number("目標數量", 1),
    mode: choice("購買方式", [["buy", "購買"], ["restock", "倉庫補給"]], "buy"),
    cond: conditionSchema,
  });
  const monsterRuleSchema = object("怪物規則", {
    monsterId: field("entity", "怪物", 0, { entity: "monster" }),
    action: choice("處理方式", [["attack", "攻擊"], ["priority", "優先"], ["defend", "防禦"], ["ignore", "忽略"]], "attack"),
    escape: choice("逃生條件", [["", "不指定"], ["sight", "遇見時"], ["attack", "遭攻擊時"]], ""),
    weight: number("優先權重", 1),
  });
  const mapOverrideSchema = object("地圖覆寫", {
    maps: list("套用地圖", field("entity", "地圖", "", { entity: "map" })),
    targets: object("選怪設定", {
      priority: choice("選怪順序", [["arrival", "最先到的"], ["exp", "經驗最高的"], ["loot", "掉寶價值最高的"]], "arrival"),
      minLv: number("最低怪物等級"),
      maxLv: number("最高怪物等級"),
      avoidAggressive: bool("避開主動攻擊怪物"),
      blacklist: list("排除怪物", field("entity", "怪物", 0, { entity: "monster" })),
      whitelist: list("指定怪物", field("entity", "怪物", 0, { entity: "monster" })),
    }),
    monsterRules: list("怪物規則", monsterRuleSchema, [], 40),
    lootFilter: object("拾取篩選", {
      mode: choice("篩選模式", [["only", "只撿清單"], ["except", "排除清單"]], "except"),
      items: list("道具清單", field("entity", "道具", 0, { entity: "item" })),
      skipRare: bool("略過稀有物"),
    }),
    lootPriority: object("優先撿取", {
      rare: bool("稀有物優先"),
      items: list("優先道具", field("entity", "道具", 0, { entity: "item" })),
    }),
    rarePickup: list("必撿道具", field("entity", "道具", 0, { entity: "item" })),
    lureCount: number("引怪數量", 1),
  });
  const equipmentRuleSchema = object("換裝規則", {
    enabled: bool("啟用", true),
    weapon: field("entity", "武器", "", { entity: "gear" }),
    shield: field("entity", "盾牌", "", { entity: "gear" }),
    ammo: field("entity", "箭矢／彈藥", "", { entity: "gear" }),
    gear: list("其他部位裝備", field("entity", "裝備", "", { entity: "gear" })),
    monsters: list("適用怪物", field("entity", "怪物", 0, { entity: "monster" })),
    elements: list("適用屬性", choice("屬性", [["neutral", "無"], ["water", "水"], ["earth", "地"], ["fire", "火"], ["wind", "風"], ["poison", "毒"], ["holy", "聖"], ["dark", "暗"], ["ghost", "念"], ["undead", "不死"]], "neutral")),
    elementLevels: list("適用屬性等級", number("屬性等級", 1)),
    races: list("適用種族", choice("種族", [["formless", "無形"], ["undead", "不死"], ["brute", "動物"], ["plant", "植物"], ["insect", "昆蟲"], ["fish", "魚貝"], ["demon", "惡魔"], ["demihuman", "人形"], ["angel", "天使"], ["dragon", "龍"]], "formless")),
    sizes: list("適用體型", choice("體型", [["small", "小型"], ["medium", "中型"], ["large", "大型"]], "medium")),
    whileSitting: bool("坐下時套用"),
    cond: conditionSchema,
  });
  const macroSchema = object("巨集", {
    enabled: bool("啟用", true),
    name: text("名稱"),
    trigger: choice("觸發時機", [["always", "持續"], ["map", "地圖"], ["boss", "Boss"], ["manual", "手動"]], "always"),
    steps: list("巨集步驟", object("步驟", {
      do: choice("動作", [["skill", "施放技能"], ["item", "使用道具"], ["equip", "裝備道具"], ["unequip", "卸下裝備"], ["map", "切換地圖"], ["profile", "切換配置"], ["macro", "執行巨集"], ["wait", "等待"], ["arrow", "製作箭矢"], ["produce", "製作道具"], ["quiver", "製作箭袋"], ["log", "寫入訊息"]], "skill"),
      skill: field("entity", "技能", "", { entity: "skill" }),
      lv: number("技能等級", 1),
      itemId: field("entity", "道具", 0, { entity: "item" }),
      mapId: field("entity", "地圖", "", { entity: "map" }),
    name: text("名稱／配置"),
      profile: text("配置名稱"),
      slot: text("裝備欄位"),
      seconds: number("等待秒數", 1),
      sec: number("等待秒數", 1),
      qty: number("數量", 1),
      times: number("次數", 1),
      source: number("來源"),
      arrowId: field("entity", "箭矢", 0, { entity: "item" }),
      text: text("訊息"),
      cond: conditionSchema,
    })),
  });
  const FULL_CONFIG_SCHEMA = {
    skills: list("掛機技能", skillSchema),
    duel: object("切磋技能", {
      skills: list("切磋技能規則", skillSchema),
      skillOnly: bool("只使用技能"),
      custom: bool("自訂切磋技能"),
    }),
    hpPotion: potionSchema("HP 藥水", 50),
    spPotion: potionSchema("SP 藥水", 20),
    buffPotion: potionSchema("Buff 藥水", 0),
    cureItems: list("異常解除道具", field("entity", "道具", 0, { entity: "item" })),
    recovery: object("恢復順序", {
      order: choice("優先使用", [["itemFirst", "藥水優先"], ["skillFirst", "回復技能優先"]], "itemFirst"),
      hysteresis: number("恢復緩衝值 (%)", 5),
    }),
    sit: object("坐下回復", {
      enabled: bool("啟用"),
      hpBelow: number("HP 低於 (%)", 50),
      hpUntil: number("HP 回復至 (%)", 95),
      spBelow: number("SP 低於 (%)", 30),
      spUntil: number("SP 回復至 (%)", 90),
    }),
    escape: object("逃生與瞬移", {
      lowHp: object("低 HP", { action: choice("動作", [["none", "不處理"], ["fly", "蒼蠅翅膀"], ["teleport", "瞬間移動"], ["butterfly", "蝴蝶翅膀"], ["town", "回城"]], "fly"), belowPercent: number("低於 (%)", 25) }),
      lowSp: object("低 SP", { action: choice("動作", [["none", "不處理"], ["fly", "蒼蠅翅膀"], ["teleport", "瞬間移動"], ["butterfly", "蝴蝶翅膀"], ["town", "回城"]], "none"), belowPercent: number("低於 (%)", 10) }),
      bigHit: object("受到高傷害", { action: choice("動作", [["none", "不處理"], ["fly", "蒼蠅翅膀"], ["teleport", "瞬間移動"], ["butterfly", "蝴蝶翅膀"], ["town", "回城"]], "fly"), damage: number("傷害門檻", 1000) }),
      missStreak: object("連續未命中", { action: choice("動作", [["none", "不處理"], ["fly", "蒼蠅翅膀"], ["teleport", "瞬間移動"], ["butterfly", "蝴蝶翅膀"], ["town", "回城"]], "fly"), count: number("次數", 5) }),
      siege: choice("遭圍攻", [["none", "不處理"], ["butterfly", "蝴蝶翅膀"], ["fly", "蒼蠅翅膀"], ["teleport", "瞬間移動"], ["town", "回城"]], "none"),
      danger: choice("危險怪物", [["none", "不處理"], ["fly", "蒼蠅翅膀"], ["teleport", "瞬間移動"], ["butterfly", "蝴蝶翅膀"], ["town", "回城"]], "none"),
      dangerLvGap: number("危險怪物等級差", 10),
      noTarget: choice("沒有目標", [["none", "不處理"], ["fly", "瞬移"], ["town", "回城"]], "none"),
      dangerMonsters: list("危險怪物清單", field("entity", "怪物", 0, { entity: "monster" })),
      conds: record("其他逃生條件", object("逃生條件", { action: text("動作"), belowPercent: number("百分比門檻"), count: number("次數") })),
    }),
    siegeThreshold: number("遭圍攻數量門檻", 5),
    autoReturnAfterWing: bool("翅膀後自動返回"),
    lockMap: field("entity", "固定地圖", "", { entity: "map" }),
    mapRotation: object("地圖輪替", {
      enabled: bool("啟用"),
      maps: list("輪替地圖", object("輪替地圖", {
        mapId: field("entity", "地圖", "", { entity: "map" }),
        minutes: number("此地圖停留分鐘", 60),
      }), [], 12),
      bossWait: bool("等待 MVP"),
      bossWaitMin: number("等待分鐘", 0),
      leaveAfterMvp: bool("MVP 後離開"),
      stayForMvp: bool("等待 MVP 出現"),
      stayForMvpMin: number("最多等待分鐘", 10),
      skipMvpDown: bool("MVP 倒下後略過"),
    }),
    mapOverrides: list("依地圖覆寫", mapOverrideSchema, [], 12),
    targets: object("選怪", {
      priority: choice("選怪順序", [["arrival", "最先到的"], ["exp", "經驗最高的"], ["loot", "掉寶價值最高的"]], "arrival"),
      minLv: number("最低怪物等級"),
      maxLv: number("最高怪物等級"),
      avoidAggressive: bool("避開主動攻擊怪物"),
      blacklist: list("排除怪物", field("entity", "怪物", 0, { entity: "monster" })),
      whitelist: list("指定怪物", field("entity", "怪物", 0, { entity: "monster" })),
    }),
    monsterRules: list("怪物控制", monsterRuleSchema, [], 200),
    lureCount: number("引怪數量", 1),
    equipRules: list("換裝規則", equipmentRuleSchema, [], 20),
    autoLoot: bool("自動撿取", true),
    lootFilter: object("拾取篩選", {
      mode: choice("篩選模式", [["only", "只撿清單"], ["except", "排除清單"]], "except"),
      items: list("道具清單", field("entity", "道具", 0, { entity: "item" })),
      skipRare: bool("略過稀有物"),
    }),
    lootPriority: object("優先撿取", {
      rare: bool("稀有物優先"),
      items: list("優先道具", field("entity", "道具", 0, { entity: "item" })),
    }),
    rarePickup: list("必撿道具", field("entity", "道具", 0, { entity: "item" })),
    autoStorage: object("自動存倉", {
      enabled: bool("啟用"),
      abovePercent: number("負重超過 (%) 時存倉", 70),
      items: list("存倉道具", field("entity", "道具", 0, { entity: "item" })),
      keep: record("個別保留數量", number("保留數量", 0)),
    }),
    restock: list("倉庫補給", supplySchema),
    townBuy: list("城鎮購買", supplySchema),
    autoSell: list("自動販賣道具", field("entity", "道具", 0, { entity: "item" })),
    supplyWeightPercent: number("負重處理門檻 (%)", 70),
    autoRepair: choice("裝備損壞時", [["off", "不修"], ["onReturn", "下次回城修"], ["trip", "立即回城修"]], "off"),
    autoBuy: object("自動購買", {
      potions: list("藥水", field("entity", "道具", 0, { entity: "item" })),
      arrows: object("箭矢", { enabled: bool("啟用"), itemId: field("entity", "道具", 0, { entity: "item" }) }),
      quivers: list("箭袋", field("entity", "道具", 0, { entity: "item" })),
      gems: list("魔力礦石", supplySchema),
      reserveZeny: number("保留 Zeny", 0),
      budget: number("購買預算", 0),
      wings: bool("購買翅膀"),
    }),
    autoIdentify: bool("自動鑑定"),
    macros: list("事件巨集", macroSchema),
    partyAssist: bool("組隊協助"),
    partyAssistNames: list("組隊成員名稱", text("成員名稱")),
    partyAssistSkipEscape: bool("組隊時略過逃生"),
    partySupport: bool("幫隊友補血與施放狀態", true),
    homun: object("人工生命體", {
      feedBelow: number("飢餓度低於時餵食", 30),
      restWhenStarving: bool("無食物時安息", true),
      fightAboveHp: number("HP 高於 (%) 才攻擊", 10),
      skills: list("生命體技能規則", object("生命體技能", {
        skill: field("entity", "技能", "", { entity: "skill" }),
        lv: number("技能等級", 1),
        enabled: bool("啟用", true),
        percent: number("SP 門檻 (%)", 0),
        cond: conditionSchema,
      })),
    }),
    pet: object("寵物", {
      autoFeed: bool("自動餵食", true),
      feedBelow: number("飢餓度低於時餵食", 40),
    }),
    profileSwitch: list("自動切換配置", object("切換規則", {
      enabled: bool("啟用", true),
      profile: text("配置名稱"),
      cond: conditionSchema,
    })),
    combat: object("戰鬥方式", {
      skillOnly: bool("只使用技能"),
      unavailable: choice("技能無法施放時", [["recover", "安全時回復"], ["fly", "蒼蠅翅膀逃生"], ["teleport", "瞬間移動"], ["butterfly", "蝴蝶翅膀回城"]], "recover"),
    }),
    autoBerserk: bool("自動狂怒"),
    stopAtLv: number("停止等級", 0),
    deathLimit: number("死亡停止門檻", 0),
    stopOnNoIncome: bool("無收益停止"),
    stopOnOverweight: bool("超重停止"),
    autoResumeAfterDeath: bool("死亡後自動復掛"),
    statsAddAuto: object("自動配點", {
      enabled: bool("有屬性點時自動配點"),
      list: list("配點順序", object("配點規則", {
        stat: choice("能力值", [["str", "STR"], ["agi", "AGI"], ["vit", "VIT"], ["int", "INT"], ["dex", "DEX"], ["luk", "LUK"]], "str"),
        target: number("目標值", 50),
      })),
    }),
  };

  const CONFIG_NESTED_FIELD_LABELS = {
    abovePercent: "負重門檻 (%)", action: "動作", ammo: "彈藥", armor: "盔甲", arrows: "箭矢",
    baseLvAbove: "Base 等級高於", baseLvBelow: "Base 等級低於", belowPercent: "百分比門檻",
    bossWait: "等待 MVP", bossWaitMin: "等待分鐘", cond: "使用條件", danger: "危險怪物",
    dangerLvGap: "危險怪物等級差", damage: "傷害門檻", do: "動作", enabled: "啟用",
    elements: "適用屬性", elementLevels: "適用屬性等級", feedBelow: "飢餓度門檻",
    fightAboveHp: "HP 攻擊門檻 (%)", hpAbove: "HP 高於 (%)", hpBelow: "HP 低於 (%)",
    hpUntil: "HP 回復至 (%)", itemId: "道具", items: "清單", leaveAfterMvp: "MVP 後離開",
    lowHp: "低 HP", lowSp: "低 SP", mapId: "地圖", maps: "地圖清單",
    missStreak: "連續未命中", mode: "模式", monsterId: "怪物", monsters: "適用怪物",
    name: "名稱", noTarget: "沒有目標", order: "恢復順序", party: "組隊",
    profile: "配置名稱", qty: "數量", rare: "稀有物優先", refreshBeforeSec: "提前刷新 (秒)",
    restWhenStarving: "飢餓時安息", seconds: "等待秒數", shield: "盾牌", shoes: "鞋子",
    siege: "遭圍攻", skill: "技能", skillOnly: "只用技能", skipRare: "略過稀有物",
    skipMvpDown: "MVP 倒下後略過", spAbove: "SP 高於 (%)", spBelow: "SP 低於 (%)",
    spUntil: "SP 回復至 (%)", stat: "能力值", steps: "巨集步驟", stayForMvp: "等待 MVP 出現",
    stayForMvpMin: "最多等待分鐘", target: "目標值", targetQty: "目標數量", trigger: "觸發時機",
    weapon: "武器", whileSitting: "坐下時套用", whitelist: "指定清單", wings: "購買翅膀",
    hysteresis: "恢復緩衝值 (%)", blacklist: "排除清單", priority: "優先順序",
    accessory1: "飾品 1", accessory2: "飾品 2", garment: "披肩", feed: "餵食",
    leaveAfterMvp: "MVP 後離開", lureCount: "引怪數量", restock: "倉庫補給",
    mode: "模式", element: "屬性", elements: "屬性",
  };

  const LEGEND_TO_LEAVES = [
    { match: "道具設定", leaves: ["items.autoStorage", "items.autoSell", "items.restock", "items.townBuy", "items.loot"], quickTab: "loot" },
    { match: "回城與負重", leaves: ["items.autoStorage", "items.autoSell", "items.misc"], quickTab: "loot" },
    { match: "藥水與補給", leaves: ["recovery.hpPotion", "recovery.spPotion", "recovery.buffPotion", "recovery.cureItems", "recovery.recovery", "items.restock", "items.townBuy"] },
    { match: "箭矢與魔力礦石", leaves: ["items.restock", "items.townBuy"] },
    { match: "休息與撿取", leaves: ["recovery.sit", "items.loot"], quickTab: "loot" },
    { match: "依地圖另外設定", leaves: ["map.location"], quickTab: "loot" },
    { match: "掛機地圖", leaves: ["map.location"], quickTab: "rotation" },
    { match: "地圖輪替", leaves: ["map.location"], quickTab: "rotation" },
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
      commands.push({ type: "updateConfig", config: mergeConfigChanges(baseConfig, editedConfig, snapshot.config) });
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

  function summarizeConfigForOverview(config, catalog = null) {
    const cfg = config && typeof config === "object" ? config : {};
    const mapName = (mapId) => {
      if (!mapId) return "未設定";
      const meta = catalog?.mapsById?.get(mapId);
      return meta?.name ? `${meta.name} (${mapId})` : String(mapId);
    };
    const rotationEnabled = Boolean(cfg.mapRotation?.enabled);
    const rotationMaps = getRotationMapIds(cfg);
    const mapLabel = rotationEnabled && rotationMaps.length
      ? `輪替 ${rotationMaps.length} 圖：${mapName(rotationMaps[0])}${rotationMaps.length > 1 ? "…" : ""}`
      : mapName(cfg.lockMap || "");
    const storageCount = Array.isArray(cfg.autoStorage?.items) ? cfg.autoStorage.items.length : 0;
    const sellCount = Array.isArray(cfg.autoSell) ? cfg.autoSell.length : 0;
    const rareCount = Array.isArray(cfg.rarePickup) ? cfg.rarePickup.length : 0;
    const priorityCount = Array.isArray(cfg.lootPriority?.items) ? cfg.lootPriority.items.length : 0;
    const skipCount = Array.isArray(cfg.skipLoot?.items) ? cfg.skipLoot.items.length : 0;
    const overrideCount = Array.isArray(cfg.mapOverrides) ? cfg.mapOverrides.length : 0;
    const monsterRuleCount = Array.isArray(cfg.monsterRules) ? cfg.monsterRules.length : 0;
    return {
      mapLabel,
      rotationEnabled,
      rotationCount: rotationMaps.length,
      storageCount,
      sellCount,
      rareCount,
      priorityCount,
      skipCount,
      overrideCount,
      monsterRuleCount,
    };
  }

  function collectAccountProfileStats(snapshotsByCharId, charIds) {
    const ids = Array.isArray(charIds) ? charIds.map(String) : [...(snapshotsByCharId?.keys?.() || [])].map(String);
    const counts = new Map();
    let loadedCount = 0;
    for (const id of ids) {
      const snap = snapshotsByCharId instanceof Map ? snapshotsByCharId.get(id) : snapshotsByCharId?.[id];
      if (!snap) continue;
      loadedCount += 1;
      const seen = new Set();
      for (const p of snap.profiles || []) {
        const name = String(p?.name || "").trim();
        if (!name || seen.has(name)) continue;
        seen.add(name);
        counts.set(name, (counts.get(name) || 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => compareProfileName(a[0], b[0]))
      .map(([name, count]) => ({ name, count, total: loadedCount }));
  }

  function buildMultiCharacterSyncPlan({
    sourceConfig,
    targetSnapshots,
    leafIds,
    scope = "current",
    profileName = "",
    applyAfterSave = false,
  }) {
    const leaves = Array.isArray(leafIds) ? leafIds : [...(leafIds || [])];
    const cleanProfileName = String(profileName || "").trim();
    const plans = [];
    for (const item of targetSnapshots || []) {
      const charId = String(item?.charId ?? item?.snapshot?.character?.id ?? "");
      const snap = item?.snapshot;
      const charName = String(item?.charName ?? snap?.character?.name ?? charId);
      if (!charId || !snap) {
        plans.push({ charId, charName, backupProfiles: [], commands: [], skippedReason: "尚未讀取角色資料" });
        continue;
      }
      const profiles = Array.isArray(snap.profiles) ? [...snap.profiles].sort(compareProfileName) : [];
      const commands = [];
      const backupProfiles = [];
      let skippedReason = "";

      if (scope === "current") {
        commands.push({ type: "updateConfig", config: mergeSelectedKeys(snap.config, sourceConfig, leaves) });
      } else if (scope === "all_profiles") {
        if (!profiles.length) {
          skippedReason = "沒有已存配置";
        } else {
          for (const p of profiles) {
            backupProfiles.push(p);
            commands.push({
              type: "profileSave",
              name: p.name,
              config: mergeSelectedKeys(p.config, sourceConfig, leaves),
            });
          }
        }
      } else if (scope === "current_and_all_profiles") {
        commands.push({ type: "updateConfig", config: mergeSelectedKeys(snap.config, sourceConfig, leaves) });
        for (const p of profiles) {
          backupProfiles.push(p);
          commands.push({
            type: "profileSave",
            name: p.name,
            config: mergeSelectedKeys(p.config, sourceConfig, leaves),
          });
        }
      } else if (scope === "named_profile") {
        if (!cleanProfileName) {
          skippedReason = "未填寫目標配置名稱";
        } else {
          const existing = profiles.find((p) => p.name === cleanProfileName);
          if (!existing && profiles.length >= PROFILE_MAX_COUNT) {
            skippedReason = `配置已達上限（${PROFILE_MAX_COUNT} 份）`;
          } else {
            if (existing) backupProfiles.push(existing);
            const baseConfig = existing ? existing.config : snap.config;
            const merged = mergeSelectedKeys(baseConfig, sourceConfig, leaves);
            commands.push({ type: "profileSave", name: cleanProfileName, config: merged });
            if (applyAfterSave) {
              commands.push({ type: "profileApply", name: cleanProfileName });
            } else if (snap.activeProfile === cleanProfileName) {
              commands.push({ type: "updateConfig", config: mergeSelectedKeys(snap.config, sourceConfig, leaves) });
            }
          }
        }
      } else {
        skippedReason = `未知套用範圍：${scope}`;
      }

      plans.push({ charId, charName, backupProfiles, commands, skippedReason });
    }
    return plans;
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
      const hasOtherSettings = Object.keys(o).some((key) =>
        !["maps", "lootFilter", "lootPriority", "rarePickup", "monsterRules"].includes(key)
      );
      return hasLoot || hasPrio || hasRare || hasMob || hasOtherSettings;
    });
    if (!config.mapOverrides.length) delete config.mapOverrides;
  }

  function removeOffMapPickup(config, mapId, dropIds) {
    const current = findMapOverride(config, mapId);
    const rare = uniqueIds(current?.rarePickup);
    const priority = uniqueIds(current?.lootPriority?.items);
    const keptRare = rare.filter((id) => dropIds.has(id));
    const keptPriority = priority.filter((id) => dropIds.has(id));
    const removed = rare.length - keptRare.length + priority.length - keptPriority.length;
    if (!removed) return 0;

    const target = ensureSingleMapOverride(config, mapId);
    if (keptRare.length) target.rarePickup = keptRare;
    else delete target.rarePickup;
    if (target.lootPriority) {
      if (keptPriority.length || target.lootPriority.rare) target.lootPriority.items = keptPriority;
      else delete target.lootPriority;
    }
    if (Object.keys(target).every((key) => key === "maps")) {
      config.mapOverrides = config.mapOverrides.filter((entry) => entry !== target);
      if (!config.mapOverrides.length) delete config.mapOverrides;
    }
    return removed;
  }

  function isMapLootAction(action) {
    return action === "rarePickup" || action === "priority" || action === "skip";
  }

  /**
   * Apply a bulk loot action to `itemIds` on `config` (mutates cloned config and returns summary).
   * action: "storage" | "sell" | "rarePickup" | "priority" | "skip" | "clear"
   * scopeMapId: "" for global, or a mapId for mapOverrides (note: storage/sell are always global in ro-idle.app).
   */
  function applyBulkLootAction(config, itemIds, action, scopeMapId = "", dropIds) {
    const restrictToMap = scopeMapId && isMapLootAction(action);
    const inScope = (id) => !restrictToMap || Boolean(dropIds?.has(Number(id)));
    const ids = uniqueIds(restrictToMap && Array.isArray(itemIds) ? itemIds.filter(inScope) : itemIds);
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
      const merged = uniqueIds([...(target.rarePickup || []).filter(inScope), ...ids], pickMax);
      target.rarePickup = merged;
      // Ensure they are not blocked by lootFilter "except"
      if (target.lootFilter?.mode === "except") {
        target.lootFilter.items = uniqueIds((target.lootFilter.items || []).filter((id) => inScope(id) && !idSet.has(id)), lootMax);
      }
      if (ids.length > pickMax || (target.rarePickup.length === pickMax && ids.some((id) => !merged.includes(id)))) {
        note = `已達${scopeMapId ? "單圖" : "全域"}必撿上限 ${pickMax} 項，已依目前排序優先保留前 ${pickMax} 項。`;
      }
      return { changed: merged.length, note };
    }

    if (action === "priority") {
      const prev = target.lootPriority && typeof target.lootPriority === "object" ? target.lootPriority : { items: [] };
      const merged = uniqueIds([...(prev.items || []).filter(inScope), ...ids], pickMax);
      target.lootPriority = { ...(prev.rare ? { rare: true } : {}), items: merged };
      if (ids.some((id) => !merged.includes(id))) {
        note = `已達優先撿取上限 ${pickMax} 項，已依目前排序保留前 ${pickMax} 項。`;
      }
      return { changed: merged.length, note };
    }

    if (action === "skip") {
      const curFilter = target.lootFilter && typeof target.lootFilter === "object"
        ? target.lootFilter
        : { mode: "except", items: [] };
      if (curFilter.mode === "only") {
        curFilter.items = uniqueIds((curFilter.items || []).filter((id) => inScope(id) && !idSet.has(id)), lootMax);
      } else {
        curFilter.mode = "except";
        curFilter.items = uniqueIds([...(curFilter.items || []).filter(inScope), ...ids], lootMax);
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
        onClick: () => location.reload(),
      }, ["重新整理"]),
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

  function applyRotationRarePickup(config, catalog, mapIds, confirmOverflow) {
    const uniqueMapIds = [...new Set((mapIds || []).filter(Boolean))];
    const maps = uniqueMapIds.map((mapId) => ({
      mapId,
      drops: getDropsForMap(catalog, mapId)
        .sort((a, b) => (b.maxRate || 0) - (a.maxRate || 0) || a.id - b.id),
    })).filter(({ drops }) => drops.length);
    const overflowMaps = maps.filter(({ drops }) => drops.length > OVERRIDE_PICK_MAX);
    if (overflowMaps.length) {
      const details = overflowMaps.map(({ mapId, drops }) => {
        const name = catalog.mapsById.get(mapId)?.name;
        return name ? `${name}（${mapId}）：${drops.length} 種` : `${mapId}：${drops.length} 種`;
      });
      const message = [
        `以下巡迴地圖的掉落物超過單圖必撿上限 ${OVERRIDE_PICK_MAX} 種：`,
        ...details,
        `確定後，各超限地圖只會將掉落率最高的前 ${OVERRIDE_PICK_MAX} 種設為必撿。取消則整批不變更。`,
      ].join("\n");
      if (!confirmOverflow?.(message)) return null;
    }

    const next = cloneJson(config && typeof config === "object" ? config : {});
    for (const { mapId, drops } of maps) {
      delete ensureSingleMapOverride(next, mapId).rarePickup;
      const ids = drops.slice(0, OVERRIDE_PICK_MAX).map((item) => item.id);
      applyBulkLootAction(next, ids, "rarePickup", mapId, new Set(drops.map((item) => item.id)));
    }
    return { config: next, mapCount: maps.length, truncatedMaps: overflowMaps.length };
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
      inventory: Array.isArray(snapshot.inventory) ? snapshot.inventory : [],
      equipment: snapshot.equipment && typeof snapshot.equipment === "object" ? snapshot.equipment : {},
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
        width: min(1120px, 100%);
        box-sizing: border-box;
        height: 100%;
        max-height: 100%;
        display: flex;
        flex-direction: column;
      }
      .rbs-batch-win { width: min(1040px, 100%); }
      .rbs-win > :not(.rbs-body), .rbs-body > :first-child { flex-shrink: 0; }
      .rbs-batch-tabs { display: flex; flex-wrap: wrap; gap: 4px; padding-bottom: 6px; border-bottom: 1px solid var(--edge-mid); }
      .rbs-batch-tabs > .xp-btn[aria-selected="true"],
      .rbs-batch-tabs > .xp-btn[aria-pressed="true"] { font-weight: bold; }
      .rbs-leaf-layout { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 10px; align-items: start; }
      @media (max-width: 720px) { .rbs-leaf-layout { grid-template-columns: 1fr; } }
      .rbs-scroll.rbs-leaf-list {
        max-height: min(48vh, 420px);
        margin: 0;
        padding: 0;
        list-style: none;
      }
      .rbs-leaf-group { margin: 0; padding: 4px 0 2px; }
      .rbs-leaf-group-label {
        display: block;
        padding: 4px 8px 2px;
        font-size: 11px;
        color: var(--text-dim);
      }
      .rbs-leaf-list li[role="option"] {
        display: block;
        padding: 5px 8px;
        cursor: pointer;
        border-radius: 2px;
      }
      .rbs-leaf-list li[role="option"][aria-disabled="true"] { cursor: default; }
      .rbs-leaf-list li[role="option"]:not([aria-disabled="true"]):hover,
      .rbs-leaf-list li[role="option"][aria-selected="true"] { background: var(--face-2); }
      .rbs-leaf-list li[role="option"][aria-selected="true"] { font-weight: bold; }
      .rbs-leaf-list li[role="option"]:focus-visible { outline: 2px solid currentColor; outline-offset: -2px; }
      .rbs-leaf-list .rbs-leaf-list { list-style: none; margin: 0; padding: 0 0 4px; }
      .rbs-leaf-form { min-width: 0; display: flex; flex-direction: column; gap: 7px; }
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
      .rbs-config-layout {
        display: grid;
        grid-template-columns: 190px minmax(0, 1fr);
        grid-template-rows: minmax(0, 1fr);
        gap: 12px;
        flex: 1;
        min-height: 0;
      }
      .rbs-config-sidebar { align-self: start; position: sticky; top: 0; background: var(--face); }
      .rbs-scroll.rbs-config-targets {
        max-height: min(36vh, 290px);
        margin: 0 0 6px;
        padding: 0;
        gap: 0;
        list-style: none;
      }
      .rbs-config-targets > li {
        flex-shrink: 0;
        padding: 8px 10px;
        border-bottom: 1px solid var(--edge-mid);
        overflow-wrap: anywhere;
        cursor: pointer;
      }
      .rbs-config-targets > li[aria-disabled="true"] { cursor: default; }
      .rbs-config-targets > li:not([aria-disabled="true"]):hover,
      .rbs-config-targets > [aria-selected="true"] { background: var(--face-2); }
      .rbs-config-targets > [aria-selected="true"] { font-weight: bold; }
      .rbs-config-targets > li:focus-visible { outline: 2px solid currentColor; outline-offset: -2px; }
      .rbs-tool-tabs { display: flex; flex-wrap: wrap; gap: 4px; padding-bottom: 6px; border-bottom: 1px solid var(--edge-mid); }
      .rbs-tool-tabs > .xp-btn[aria-selected="true"],
      .rbs-tool-tabs > .xp-btn[aria-pressed="true"] { font-weight: bold; }
      @media (max-width: 680px) {
        .rbs-config-layout {
          grid-template-columns: minmax(0, 1fr);
          grid-template-rows: auto minmax(0, 1fr);
        }
        .rbs-scroll.rbs-config-targets { max-height: min(20dvh, 160px); }
        .rbs-config-sidebar { position: static; }
      }
      .rbs-config-list, .rbs-table-panel {
        min-width: 0;
        min-height: 0;
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 7px;
      }
      .rbs-config-list > :not(.rbs-config-list, .rbs-table-panel),
      .rbs-table-panel > :not(.rbs-table-scroll) { flex-shrink: 0; }
      .rbs-config-group { min-width: 0; }
      .rbs-config-row { display: grid; grid-template-columns: minmax(120px, 0.8fr) minmax(220px, 2fr); align-items: start; gap: 7px; margin: 5px 0; }
      .rbs-config-row > label { padding-top: 4px; overflow-wrap: anywhere; }
      .rbs-config-json { width: 100%; min-height: 54px; resize: vertical; font-family: var(--mono-font, monospace); font-size: 11px; }
      .rbs-config-object, .rbs-config-array { margin: 4px 0; }
      .rbs-config-list-item { margin: 5px 0; padding: 5px; border: 1px solid var(--edge-mid); border-radius: 3px; }
      .rbs-config-record-row { margin: 4px 0; padding: 4px; border-bottom: 1px solid var(--edge-mid); }
      .rbs-config-entity { min-width: 0; flex: 1; }
      .rbs-config-entity input { min-width: 120px; flex: 1; }
      .rbs-config-array > summary, .rbs-config-advanced > summary { cursor: pointer; }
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
        flex: 1;
        min-height: min(160px, 25dvh);
        max-height: none;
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
      .rbs-char-detail-row td { background: var(--face-2); padding: 6px 8px; }
      .rbs-char-detail-box { display: flex; flex-direction: column; gap: 5px; }
      .rbs-mini-table { width: 100%; border-collapse: collapse; font-size: 11px; }
      .rbs-mini-table th, .rbs-mini-table td { padding: 3px 6px; border-bottom: 1px solid var(--edge-mid); text-align: left; }
      .rbs-char-sync-box { display: flex; flex-direction: column; gap: 6px; }
      .rbs-char-sync-sections { max-height: 155px; }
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
      else if (k !== "list" && k in node) node[k] = v;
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
    toolTab: "loot",
    batchOpen: false,
    batchPanel: "edit",
    editLeafId: LEAF_ITEMS[0]?.id || "",
    busy: false,
    characters: [],
    charId: "",
    snapshot: null,
    draftConfig: null,
    get toolDraft() {
      return this.fullConfigTarget === "current" ? this.draftConfig : this.fullConfigDraft;
    },
    set toolDraft(config) {
      if (this.fullConfigTarget === "current") this.draftConfig = config;
      else this.fullConfigDraft = config;
    },
    fullConfigTarget: "current",
    fullConfigBase: null,
    fullConfigDraft: null,
    fullConfigErrors: new Map(),
    fullConfigPending: new Map(),
    catalog: null,
    catalogError: "",
    // Batch shortcut
    selectedLeaves: new Set(),
    selectedProfiles: new Set(),
    diffLeaves: new Set(),
    autoFlushDraft: true,
    applyBackAfterSave: false,
    keepBackup: true,
    triggerLabel: "",
    // Loot shortcut
    lootScope: "global", // "global" | "map"
    lootMapId: "",
    lootSource: "map", // "map" | "rotation" | "all" | "configured"
    lootCat: "all",
    lootStateFilter: "all", // "all" | "unset" | "storage" | "sell" | "rarePickup" | "priority" | "skip"
    lootSort: "rate", // "rate" | "sell" | "name"
    lootSearch: "",
    // Monster shortcut
    mobScope: "global", // "global" | "map"
    mobMapId: "",
    mobFilter: "all", // "all" | "boss" | "normal" | "aggro" | "configured"
    mobSearch: "",
    mobShowAllCatalog: false,
    // Rotation shortcut
    rotationDefaultMinutes: 10,
    rotationAddMapId: "",
    rotationBossFilter: "all",
    rotationTargetEdits: new Map(),
    // Multi-character account overview & batch sync
    accountSnapshots: new Map(),
    accountErrors: new Map(),
    accountLoading: false,
    accountSelectedIds: new Set(),
    accountExpandedId: "",
    accountApplyProfileName: "",
    accountSyncLeaves: new Set(["items.autoStorage", "items.autoSell", "items.loot", "map.monsters", "map.location"]),
    accountSyncScope: "current", // "current" | "current_and_all_profiles" | "all_profiles" | "named_profile"
    accountSyncProfileName: "01",
    accountSyncApplyAfterSave: false,
    // Save targets for loot and monster shortcuts
    saveTargetProfiles: new Set(),
    statusText: "準備就緒。",
    statusKind: "",
  };

  let backdropEl = null;
  let renderedView;
  const scrollPositions = new Map();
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

  function openModal({ shortcut = "loot", batchPanel = "edit", preselectLeaves = null, triggerLabel = "" } = {}) {
    if (state.busy) return;
    state.open = true;
    if (shortcut === "batch" && blockUnsavedConfig()) {
      renderModal();
      return;
    }
    state.batchOpen = shortcut === "batch";
    if (state.batchOpen) {
      state.batchPanel = batchPanel;
      if (!LEAF_BY_ID.has(state.editLeafId)) state.editLeafId = LEAF_ITEMS[0]?.id || "";
    } else {
      state.toolTab = shortcut;
    }
    state.triggerLabel = triggerLabel;
    if (Array.isArray(preselectLeaves) && preselectLeaves.length) {
      state.selectedLeaves = new Set(preselectLeaves);
    }
    renderModal();
    if (!hasFullConfigEdits() && !hasCurrentToolEdits()) {
      loadAllData("", Boolean(preselectLeaves?.length));
    }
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
        loadFullConfigTarget("current");
        setStatus("找不到角色資料，請確認已在 playpq.com 登入。", "err");
        return;
      }
      const nextId =
        (preferredCharId && chars.some((c) => String(c.id) === String(preferredCharId)) && String(preferredCharId)) ||
        detectEditingCharId(chars);
      const snap = await fetchCharacterSnapshot(nextId);
      const sameCharacter = state.charId === nextId;
      state.charId = nextId;
      state.snapshot = snap;
      state.draftConfig = cloneJson(snap.config);
      syncAccountSnapshot(nextId, snap);
      pruneAccountState(chars);
      const selected = sameCharacter && snap.profiles.some(({ name }) => state.fullConfigTarget === `profile:${name}`)
        ? state.fullConfigTarget
        : "current";
      loadFullConfigTarget(selected);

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

      if (state.toolTab === "characters") {
        await loadAccountSnapshots({ force: true, silent: true });
      }

      setStatus(
        state.toolTab === "characters"
          ? `已讀取同帳號 ${state.accountSnapshots.size}/${chars.length} 隻角色配置。`
          : `已讀取「${snap.character.name}」（目前地圖：${defaultMap || "未設定"}，共 ${snap.profiles.length} 份已存配置）。`,
        "ok"
      );
    } catch (err) {
      setStatus(err?.message || String(err), "err");
    } finally {
      state.busy = false;
      renderModal();
    }
  }

  function syncAccountSnapshot(charId, snap) {
    if (!charId || !snap) return;
    const key = String(charId);
    state.accountSnapshots.set(key, snap);
    state.accountErrors.delete(key);
  }

  function pruneAccountState(chars) {
    const validIds = new Set((chars || []).map((c) => String(c.id)));
    for (const id of [...state.accountSnapshots.keys()]) {
      if (!validIds.has(id)) state.accountSnapshots.delete(id);
    }
    for (const id of [...state.accountErrors.keys()]) {
      if (!validIds.has(id)) state.accountErrors.delete(id);
    }
    for (const id of [...state.accountSelectedIds]) {
      if (!validIds.has(id)) state.accountSelectedIds.delete(id);
    }
    if (state.accountExpandedId && !validIds.has(state.accountExpandedId)) {
      state.accountExpandedId = "";
    }
  }

  let accountSnapshotsPromise = null;

  async function loadAccountSnapshots({ force = false, silent = false } = {}) {
    if (accountSnapshotsPromise) {
      if (!force) return accountSnapshotsPromise;
      await accountSnapshotsPromise;
    }
    const task = (async () => {
      if (!state.characters.length) {
        try {
          state.characters = await fetchCharacters();
        } catch (err) {
          if (!silent) setStatus(err?.message || String(err), "err");
          return;
        }
      }
      pruneAccountState(state.characters);
      const targets = state.characters.filter((c) => {
        const id = String(c.id);
        return force || !state.accountSnapshots.has(id);
      });
      if (!targets.length) {
        if (!silent) setStatus(`同帳號共 ${state.characters.length} 隻角色皆已載入。`, "ok");
        renderModal();
        return;
      }

      state.accountLoading = true;
      if (!silent) setStatus(`正在讀取同帳號 ${targets.length} 隻角色配置…`);
      renderModal();
      try {
        const concurrency = 4;
        for (let i = 0; i < targets.length; i += concurrency) {
          const batch = targets.slice(i, i + concurrency);
          await Promise.all(batch.map(async (c) => {
            const id = String(c.id);
            try {
              const snap = await fetchCharacterSnapshot(id);
              syncAccountSnapshot(id, snap);
              if (id === String(state.charId) && !hasFullConfigEdits() && !hasCurrentToolEdits()) {
                state.snapshot = snap;
                state.draftConfig = cloneJson(snap.config);
                loadFullConfigTarget(state.fullConfigTarget);
              }
            } catch (err) {
              state.accountErrors.set(id, err?.message || String(err));
            }
          }));
        }
        const errCount = state.accountErrors.size;
        if (!silent) {
          setStatus(
            errCount
              ? `已讀取 ${state.accountSnapshots.size}/${state.characters.length} 隻角色（${errCount} 隻讀取失敗）。`
              : `已讀取同帳號全部 ${state.accountSnapshots.size} 隻角色配置。`,
            errCount ? "err" : "ok"
          );
        }
      } finally {
        state.accountLoading = false;
        renderModal();
      }
    })();
    accountSnapshotsPromise = task;
    try {
      await task;
    } finally {
      if (accountSnapshotsPromise === task) accountSnapshotsPromise = null;
    }
  }

  async function switchToCharacterFromOverview(charId, target = "current", nextTab = "loot") {
    if (state.busy) return;
    if (blockUnsavedConfig()) return;
    const id = String(charId);
    const cached = state.accountSnapshots.get(id);
    if (id !== String(state.charId)) {
      state.selectedLeaves.clear();
      state.selectedProfiles.clear();
      state.saveTargetProfiles.clear();
      state.lootMapId = "";
      state.mobMapId = "";
    }
    if (!cached) {
      state.toolTab = nextTab;
      await loadAllData(id, false);
      if (target !== "current" && state.snapshot?.profiles?.some((p) => `profile:${p.name}` === target)) {
        loadFullConfigTarget(target);
        renderModal();
      }
      return;
    }
    state.charId = id;
    state.snapshot = cached;
    state.draftConfig = cloneJson(cached.config);
    const resolvedTarget = target !== "current" && cached.profiles.some((p) => `profile:${p.name}` === target)
      ? target
      : "current";
    loadFullConfigTarget(resolvedTarget);
    const defaultMap = cached.config?.lockMap || (state.catalog?.mapsList[0]?.id ?? "");
    if (!state.lootMapId || (state.catalog && !state.catalog.mapsById.has(state.lootMapId))) {
      state.lootMapId = defaultMap;
    }
    if (!state.mobMapId || (state.catalog && !state.catalog.mapsById.has(state.mobMapId))) {
      state.mobMapId = defaultMap;
    }
    const baseline =
      (cached.activeProfile && cached.profiles.find((p) => p.name === cached.activeProfile)) ||
      cached.profiles.find((p) => p.name === "01") ||
      cached.profiles[0] ||
      null;
    state.diffLeaves = new Set(baseline ? detectChangedLeafIds(cached.config, baseline.config) : []);
    state.toolTab = nextTab;
    setStatus(
      resolvedTarget === "current"
        ? `已切換至「${cached.character.name}」的目前角色設定。`
        : `已切換至「${cached.character.name}」的配置「${resolvedTarget.slice("profile:".length)}」。`,
      "ok"
    );
    renderModal();
  }

  async function executeSingleCharacterProfileApply(charId, profileName) {
    if (state.busy || !charId || !profileName) return;
    const id = String(charId);
    if (id === String(state.charId) && blockUnsavedConfig()) return;
    const labelName = state.accountSnapshots.get(id)?.character?.name ||
      state.characters.find((c) => String(c.id) === id)?.name || id;
    state.busy = true;
    renderModal();
    try {
      setStatus(`正在將「${labelName}」切換為配置「${profileName}」…`);
      const res = await sendCharacterCommand(id, { type: "profileApply", name: profileName });
      if (!res.ok) {
        setStatus(`切換「${labelName}」配置失敗：${res.error}`, "err");
        return;
      }
      const updated = await fetchCharacterSnapshot(id);
      syncAccountSnapshot(id, updated);
      if (id === String(state.charId)) {
        state.snapshot = updated;
        state.draftConfig = cloneJson(updated.config);
        loadFullConfigTarget(`profile:${profileName}`);
      }
      setStatus(`已將「${labelName}」啟用配置切換為「${profileName}」。`, "ok");
    } catch (err) {
      setStatus(`切換配置失敗：${err?.message || String(err)}`, "err");
    } finally {
      state.busy = false;
      renderModal();
    }
  }

  async function executeBatchCharacterProfileApply() {
    if (state.busy) return;
    const targetIds = state.characters.map((c) => String(c.id)).filter((id) => state.accountSelectedIds.has(id));
    const profileName = String(state.accountApplyProfileName || "").trim();
    if (!targetIds.length) return setStatus("請先勾選至少 1 隻目標角色。", "err");
    if (!profileName) return setStatus("請先選擇要批次切換的配置名稱。", "err");
    if (targetIds.includes(String(state.charId)) && blockUnsavedConfig()) return;

    state.busy = true;
    renderModal();
    let okCount = 0;
    const skipped = [];
    const failed = [];
    try {
      for (let i = 0; i < targetIds.length; i += 1) {
        const id = targetIds[i];
        const snap = state.accountSnapshots.get(id) || await fetchCharacterSnapshot(id);
        syncAccountSnapshot(id, snap);
        const charName = snap.character?.name || id;
        if (!snap.profiles.some((p) => p.name === profileName)) {
          skipped.push(charName);
          continue;
        }
        setStatus(`正在將「${charName}」切換至配置「${profileName}」（${i + 1}/${targetIds.length}）…`);
        const res = await sendCharacterCommand(id, { type: "profileApply", name: profileName });
        if (!res.ok) {
          failed.push(`${charName}（${res.error}）`);
          continue;
        }
        const updated = await fetchCharacterSnapshot(id);
        syncAccountSnapshot(id, updated);
        if (id === String(state.charId)) {
          state.snapshot = updated;
          state.draftConfig = cloneJson(updated.config);
          loadFullConfigTarget(`profile:${profileName}`);
        }
        okCount += 1;
        if (i < targetIds.length - 1) await new Promise((r) => setTimeout(r, 120));
      }
      const parts = [`已將 ${okCount} 隻角色切換至「${profileName}」`];
      if (skipped.length) parts.push(`略過無此配置：${skipped.join("、")}`);
      if (failed.length) parts.push(`失敗：${failed.join("、")}`);
      setStatus(`${parts.join("；")}。`, failed.length ? "err" : "ok");
    } catch (err) {
      setStatus(`批次切換配置失敗：${err?.message || String(err)}`, "err");
    } finally {
      state.busy = false;
      renderModal();
    }
  }

  async function executeMultiCharacterSync() {
    if (state.busy || !state.snapshot || !state.toolDraft) return;
    const targetIds = state.characters.map((c) => String(c.id)).filter((id) => state.accountSelectedIds.has(id));
    const leafIds = [...state.accountSyncLeaves];
    if (!targetIds.length) return setStatus("請先勾選至少 1 隻目標角色。", "err");
    if (!leafIds.length) return setStatus("請先勾選至少 1 個要同步的設定區塊。", "err");
    if (state.accountSyncScope === "named_profile" && !String(state.accountSyncProfileName || "").trim()) {
      return setStatus("請先輸入目標配置名稱（例如 01）。", "err");
    }

    const sourceConfig = cloneJson(state.toolDraft);
    state.busy = true;
    renderModal();
    let okChars = 0;
    const skipped = [];
    const failed = [];
    try {
      const freshTargets = [];
      for (let i = 0; i < targetIds.length; i += 1) {
        const id = targetIds[i];
        const charName = state.characters.find((c) => String(c.id) === id)?.name || id;
        setStatus(`正在讀取最新角色資料「${charName}」（${i + 1}/${targetIds.length}）…`);
        try {
          const fresh = await fetchCharacterSnapshot(id);
          syncAccountSnapshot(id, fresh);
          freshTargets.push({ charId: id, charName: fresh.character?.name || charName, snapshot: fresh });
        } catch (err) {
          failed.push(`${charName}（${err?.message || String(err)}）`);
        }
      }

      const plans = buildMultiCharacterSyncPlan({
        sourceConfig,
        targetSnapshots: freshTargets,
        leafIds,
        scope: state.accountSyncScope,
        profileName: state.accountSyncProfileName,
        applyAfterSave: state.accountSyncApplyAfterSave,
      });

      for (let i = 0; i < plans.length; i += 1) {
        const plan = plans[i];
        if (plan.skippedReason || !plan.commands.length) {
          skipped.push(`${plan.charName}（${plan.skippedReason || "無變更"}）`);
          continue;
        }
        if (state.keepBackup && plan.backupProfiles.length) {
          saveBackup(plan.charId, plan.backupProfiles);
        }
        let charError = "";
        for (let j = 0; j < plan.commands.length; j += 1) {
          const cmd = plan.commands[j];
          const actionLabel = cmd.type === "updateConfig"
            ? "更新目前設定"
            : cmd.type === "profileApply"
              ? `啟用配置「${cmd.name}」`
              : `寫入配置「${cmd.name}」`;
          setStatus(`正在同步「${plan.charName}」：${actionLabel}（${i + 1}/${plans.length}）…`);
          const res = await sendCharacterCommand(plan.charId, cmd);
          if (!res.ok) {
            charError = `${actionLabel}失敗：${res.error}`;
            break;
          }
          if (j < plan.commands.length - 1) await new Promise((r) => setTimeout(r, 120));
        }
        if (charError) {
          failed.push(`${plan.charName}（${charError}）`);
        } else {
          const updated = await fetchCharacterSnapshot(plan.charId);
          syncAccountSnapshot(plan.charId, updated);
          if (plan.charId === String(state.charId)) {
            state.snapshot = updated;
            state.draftConfig = cloneJson(updated.config);
            loadFullConfigTarget(state.fullConfigTarget);
          }
          okChars += 1;
        }
      }

      const parts = [`已同步 ${leafIds.length} 個區塊到 ${okChars} 隻角色`];
      if (skipped.length) parts.push(`略過：${skipped.join("、")}`);
      if (failed.length) parts.push(`失敗：${failed.join("、")}`);
      setStatus(`${parts.join("；")}。`, failed.length ? "err" : "ok");
    } catch (err) {
      setStatus(`跨角色同步失敗：${err?.message || String(err)}`, "err");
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
    const related = getRelatedMapIds(state.toolDraft);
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

  function normalizeRotationMinutes(raw, fallback = 10) {
    const n = Math.round(Number(raw));
    if (Number.isFinite(n) && n >= 1 && n <= 600) return n;
    return fallback;
  }

  function ensureMapRotation(cfg) {
    if (!cfg.mapRotation || typeof cfg.mapRotation !== "object") {
      cfg.mapRotation = { enabled: false, maps: [] };
    }
    if (!Array.isArray(cfg.mapRotation.maps)) cfg.mapRotation.maps = [];
    return cfg.mapRotation;
  }

  function normalizeRotationMapEntry(entry, defaultMinutes = 10) {
    if (typeof entry === "string") {
      return { mapId: entry, minutes: normalizeRotationMinutes(defaultMinutes, 10) };
    }
    const mapId = String(entry?.mapId || "");
    return {
      mapId,
      minutes: normalizeRotationMinutes(entry?.minutes, defaultMinutes),
    };
  }

  function getRotationMapIds(cfg) {
    return (cfg?.mapRotation?.maps || [])
      .map((m) => (typeof m === "string" ? m : m?.mapId))
      .filter(Boolean);
  }

  function syncLockMapFromRotation(cfg) {
    const firstId = getRotationMapIds(cfg)[0];
    if (cfg?.mapRotation?.enabled && firstId) cfg.lockMap = firstId;
  }

  function getRotationSegments(maps) {
    if (maps.length <= ROTATION_MAX_MAPS) return [maps];
    const segments = [];
    for (let start = 0; start < maps.length; start += ROTATION_CHAIN_CAPACITY) {
      segments.push(maps.slice(start, start + ROTATION_CHAIN_CAPACITY));
    }
    return segments;
  }

  function applyRotationTargets(config, maps, targetEdits) {
    for (const { mapId } of maps) {
      if (!targetEdits.has(mapId)) continue;
      const override = ensureSingleMapOverride(config, mapId);
      override.targets = { ...override.targets, whitelist: [...targetEdits.get(mapId)] };
      if (Array.isArray(override.targets.blacklist)) {
        override.targets.blacklist = override.targets.blacklist.filter((id) => !override.targets.whitelist.includes(id));
      }
    }
  }

  function buildRotationChain(draft, targetEdits, profiles) {
    const maps = draft.mapRotation.maps.map((row) => normalizeRotationMapEntry(row));
    const routeIds = new Set(maps.map(({ mapId }) => mapId));
    if (routeIds.has("") || routeIds.size !== maps.length) throw new Error("巡迴地圖必須有效且不可重複。");
    const segments = getRotationSegments(maps);
    if (segments.length < 2 || !draft.mapRotation.enabled) throw new Error("請啟用超過 12 站的地圖輪替。");
    if (segments.length > PROFILE_MAX_COUNT) throw new Error("巡迴最多可串接 10 份配置（110 站）。");

    const configs = segments.map((segment, index) => {
      const handoff = segments[(index + 1) % segments.length][0];
      const config = cloneJson(draft);
      const rows = [...segment, { ...handoff, minutes: Math.max(5, handoff.minutes) }];
      config.mapRotation.maps = rows;
      config.lockMap = segment[0].mapId;
      const segmentIds = new Set(rows.map(({ mapId }) => mapId));
      if (Array.isArray(config.mapOverrides)) {
        config.mapOverrides = config.mapOverrides
          .map((override) => ({
            ...override,
            maps: (override.maps || []).filter((id) => !routeIds.has(id) || segmentIds.has(id)),
          }))
          .filter((override) => override.maps.length);
      }
      applyRotationTargets(config, rows, targetEdits);
      // Replace assistant handoffs if a previous segment is used as the base.
      config.macros = (config.macros || []).filter(({ name, steps }) =>
        !(name?.startsWith("助手輪替交接_") && steps?.length === 1 && steps[0].do === "profile")
      );
      if (config.macros.length >= 10) throw new Error("每份配置最多 10 條巨集，請保留一格供輪替交接。");
      delete config.profileSwitch;
      return config;
    });

    const existing = new Map(profiles.map(({ name, config }) => [name, config]));
    for (let routeNumber = 1; ; routeNumber += 1) {
      const names = configs.map((_, index) => `巡迴${routeNumber}-${index + 1}`);
      const commands = configs.map((config, index) => {
        const nextName = names[(index + 1) % names.length];
        const handoff = config.mapRotation.maps.at(-1);
        return {
          type: "profileSave",
          name: names[index],
          config: {
            ...config,
            macros: [{
              name: `助手輪替交接_${nextName}`,
              cooldownSec: 5,
              cond: { maps: [handoff.mapId] },
              steps: [{ do: "profile", name: nextName }],
            }, ...config.macros],
          },
        };
      });
      if (commands.some(({ name, config }) => existing.has(name)
        && stableStringify(existing.get(name)) !== stableStringify(config))) continue;
      const saves = commands.filter(({ name }) => !existing.has(name));
      if (existing.size + saves.length > PROFILE_MAX_COUNT) {
        throw new Error(`需要 ${saves.length} 個空配置欄位，目前剩 ${Math.max(0, PROFILE_MAX_COUNT - existing.size)} 個。`);
      }
      return [...saves, { type: "profileApply", name: names[0] }];
    }
  }

  function runRotationRarePickupByMap() {
    const cfg = state.toolDraft;
    if (!cfg) return setStatus("尚無角色設定資料。", "err");
    const rotationMapIds = getRotationMapIds(cfg);
    if (!cfg?.mapRotation?.enabled || !rotationMapIds.length) {
      return setStatus("目前配置沒有啟用巡迴地圖，請先加入並啟用輪替。", "err");
    }
    if (!state.catalog) {
      return setStatus(state.catalogError ? `道具目錄載入失敗：${state.catalogError}` : "正在載入官方道具目錄…", "err");
    }
    try {
      const result = applyRotationRarePickup(cfg, state.catalog, rotationMapIds, (message) => window.confirm(message));
      if (!result) return setStatus("已取消巡迴各圖全設必撿。");
      if (!result.mapCount) return setStatus("巡迴地圖沒有可設定的掉落物。", "err");
      state.toolDraft = result.config;
      state.lootScope = "map";
      state.lootMapId = rotationMapIds[0];
      state.lootSource = "rotation";
      setStatus(
        `已將 ${result.mapCount} 張巡迴地圖的掉落物設為必撿${result.truncatedMaps ? `，其中 ${result.truncatedMaps} 張僅保留掉落率最高的前 ${OVERRIDE_PICK_MAX} 種` : ""}。按下方「儲存套用」寫入遊戲。`,
        "ok"
      );
    } catch (err) {
      setStatus(`無法建立巡迴地圖覆寫：${err?.message || String(err)}`, "err");
    }
    renderModal();
  }

  // =========================================================================
  // Save Actions (Live Character + Multi-Profile Sync)
  // =========================================================================

  async function saveDraftToCurrentAndProfiles(leafIdsForProfiles, draft = state.draftConfig) {
    if (state.busy || !state.draftConfig || !state.charId) return;
    state.busy = true;
    renderModal();
    try {
      setStatus("正在套用到目前角色…");
      const liveRes = await sendCharacterCommand(state.charId, {
        type: "updateConfig",
        config: draft,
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
          const merged = mergeSelectedKeys(target.config, draft, leafIdsForProfiles);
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
      syncAccountSnapshot(state.charId, updated);
      loadFullConfigTarget(state.fullConfigTarget);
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

  function replaceFullConfigDraft(next) {
    state.fullConfigDraft = next;
    if (state.fullConfigTarget === "current") state.draftConfig = cloneJson(next);
  }

  function setFullConfigDraftPath(key, path, value, pendingKey) {
    const validationKey = pendingKey || fullConfigPathKey(key, path);
    const next = cloneJson(state.fullConfigDraft || {});
    if (!path.length) next[key] = value;
    else {
      let cursor = next[key];
      if (!cursor || typeof cursor !== "object") cursor = next[key] = typeof path[0] === "number" ? [] : {};
      for (let i = 0; i < path.length - 1; i += 1) {
        const part = path[i];
        const nextPart = path[i + 1];
        if (!cursor[part] || typeof cursor[part] !== "object") cursor[part] = typeof nextPart === "number" ? [] : {};
        cursor = cursor[part];
      }
      cursor[path[path.length - 1]] = value;
    }
    replaceFullConfigDraft(next);
    state.fullConfigErrors.delete(validationKey);
    state.fullConfigPending.delete(validationKey);
  }

  function fullConfigDefault(schema, populateObject = true) {
    if (!schema) return null;
    if (schema.type === "object" && populateObject) {
      const value = {};
      for (const [key, child] of Object.entries(schema.fields || {})) {
        if (child.type === "object" || child.type === "array" || child.type === "record") continue;
        value[key] = cloneJson(child.defaultValue);
      }
      return value;
    }
    return cloneJson(schema.defaultValue);
  }

  function appendFullConfigListItem(values, schema) {
    return [...(Array.isArray(values) ? values : []), fullConfigDefault(schema)];
  }

  function removeFullConfigListItem(values, index) {
    if (!Array.isArray(values) || index < 0 || index >= values.length) return Array.isArray(values) ? [...values] : [];
    const next = [...values];
    next.splice(index, 1);
    return next;
  }

  function moveFullConfigListItem(values, index, offset) {
    if (!Array.isArray(values)) return [];
    const target = index + offset;
    if (index < 0 || index >= values.length || target < 0 || target >= values.length) return [...values];
    const next = [...values];
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  }

  function fullConfigPathKey(key, path) {
    return `full:${key}:${path.map((part) => String(part).replaceAll(":", "::")).join("/")}`;
  }

  function fullConfigNameFromSettings(kind, value) {
    const idKeys = {
      item: ["itemId", "id"],
      monster: ["monsterId", "id"],
      map: ["mapId", "id"],
      skill: ["skill", "skillId", "id"],
      gear: ["uid", "itemUid"],
    }[kind] || [];
    const nameKeys = ["name", "itemName", "monsterName", "mapName", "skillName", "label"];
    const stack = [state.fullConfigDraft];
    while (stack.length) {
      const current = stack.pop();
      if (!current || typeof current !== "object") continue;
      if (!Array.isArray(current)) {
        if (idKeys.some((key) => String(current[key]) === String(value))) {
          const name = nameKeys.map((key) => current[key]).find((candidate) => typeof candidate === "string" && candidate.trim());
          if (name) return name;
        }
        stack.push(...Object.values(current));
      } else {
        stack.push(...current);
      }
    }
    return "";
  }

  function fullConfigEntityName(kind, value) {
    if (value === undefined || value === null || value === "") return "";
    if (kind === "item") return state.catalog?.itemsById.get(Number(value))?.name || fullConfigNameFromSettings(kind, value);
    if (kind === "monster") return state.catalog?.monstersById.get(Number(value))?.name || fullConfigNameFromSettings(kind, value);
    if (kind === "map") return state.catalog?.mapsById.get(String(value))?.name || fullConfigNameFromSettings(kind, value);
    if (kind === "gear") {
      const item = (state.snapshot?.inventory || []).find((entry) => String(entry.uid) === String(value));
      return item
        ? state.catalog?.itemsById.get(Number(item.itemId))?.name || item.name || String(value)
        : fullConfigNameFromSettings(kind, value);
    }
    if (kind === "skill") {
      const skills = state.snapshot?.character?.skills || {};
      const entry = skills[value];
      const optionName = [...document.querySelectorAll("option")]
        .find((option) => option.value === String(value) && option.textContent.trim() !== String(value))
        ?.textContent.trim();
      return state.catalog?.skillsById?.get?.(String(value))?.name
        || state.snapshot?.character?.skillNames?.[value]
        || (typeof entry === "string" ? entry : entry?.name)
        || optionName
        || fullConfigNameFromSettings(kind, value)
        || "";
    }
    return "";
  }

  function fullConfigEntityOptions(kind) {
    const rows = kind === "item"
      ? (state.catalog?.itemsList || []).slice(0, 1200)
      : kind === "monster"
        ? [...(state.catalog?.monstersById?.values() || [])].slice(0, 1200)
      : kind === "map"
          ? state.catalog?.mapsList || []
          : kind === "gear"
            ? (state.snapshot?.inventory || []).map((entry) => ({
                id: entry.uid,
                name: state.catalog?.itemsById.get(Number(entry.itemId))?.name || entry.name || String(entry.uid),
              }))
          : Object.keys(state.snapshot?.character?.skills || {}).map((id) => ({
              id,
              name: fullConfigEntityName("skill", id) || id,
            }));
    return rows;
  }

  function renderFullConfigAdvancedField(key, path, label, value, present = true, removeButton = null) {
    const pendingKey = fullConfigPathKey(key, path);
    const serialized = present ? JSON.stringify(value, null, 2) : "";
    return createEl("div", { class: "rbs-config-row" }, [
      createEl("label", {}, [label, createEl("span", { class: "rbs-dim" }, ["（進階 JSON）"])]),
      createEl("div", { class: "rbs-row", style: "align-items: stretch;" }, [
        createEl("textarea", {
          class: "xp-input rbs-config-json",
          rows: 3,
          value: state.fullConfigPending.has(pendingKey) ? state.fullConfigPending.get(pendingKey) : serialized,
          disabled: state.busy,
          "aria-label": `${label}（未知欄位 JSON）`,
          onInput: (event) => {
            try {
              const parsed = JSON.parse(event.target.value);
              setFullConfigDraftPath(key, path, parsed, pendingKey);
            } catch (error) {
              state.fullConfigPending.set(pendingKey, event.target.value);
              state.fullConfigErrors.set(pendingKey, error?.message || "JSON 格式錯誤");
            }
          },
        }),
        removeButton,
      ]),
    ]);
  }

  function renderFullConfigAdvancedNode(key, path, label, value, present = true, removeButton = null) {
    return createEl("details", { class: "xp-group min-w-0 rbs-config-advanced", "data-rbs-details": fullConfigPathKey(key, path) }, [
      createEl("summary", { class: "legend" }, [`${label}・進階結構`]),
      renderFullConfigAdvancedField(key, path, label, value, present, removeButton),
    ]);
  }

  function renderFullConfigSchemaNode(key, schema, value, path, present = true, removeButton = null) {
    const label = schema?.label || CONFIG_NESTED_FIELD_LABELS[path[path.length - 1]] || String(path[path.length - 1] ?? key);
    const pendingKey = fullConfigPathKey(key, path);
    if (!schema) return renderFullConfigAdvancedNode(key, path, label, value, present, removeButton);
    if (!present) {
      return createEl("div", { class: "rbs-config-row" }, [
        createEl("label", {}, [label]),
        createEl("button", {
          type: "button",
          class: "xp-btn small",
          disabled: state.busy,
          onClick: () => {
            setFullConfigDraftPath(key, path, fullConfigDefault(schema));
            renderModal();
          },
        }, ["＋ 新增欄位"]),
      ]);
    }

    if (schema.type === "object" && value && typeof value === "object" && !Array.isArray(value)) {
      const known = new Set(Object.keys(schema.fields || {}));
      const fields = Object.entries(schema.fields || {}).map(([childKey, childSchema]) =>
        renderFullConfigSchemaNode(
          key,
          childSchema,
          value[childKey],
          [...path, childKey],
          Object.prototype.hasOwnProperty.call(value, childKey)
        )
      );
      const unknownKeys = Object.keys(value).filter((childKey) => !known.has(childKey));
      const advanced = unknownKeys.length
        ? createEl("details", { class: "xp-group min-w-0", "data-rbs-details": `unknown:${pendingKey}` }, [
            createEl("summary", { class: "legend" }, [`未知欄位（${unknownKeys.length}）・進階`]),
            ...unknownKeys.map((childKey) => renderFullConfigAdvancedField(
              key, [...path, childKey], CONFIG_NESTED_FIELD_LABELS[childKey] || childKey, value[childKey]
            )),
          ])
        : null;
      return createEl("fieldset", { class: "xp-group min-w-0 rbs-config-object" }, [
        createEl("legend", { class: "legend" }, [label, removeButton]),
        ...fields,
        advanced,
      ]);
    }

    if (schema.type === "record" && value && typeof value === "object" && !Array.isArray(value)) {
      const entityKind = path.includes("keep") ? "item" : path.includes("skills") ? "skill" : "";
      const entries = Object.entries(value).map(([recordKey, recordValue]) => {
        const name = entityKind ? fullConfigEntityName(entityKind, recordKey) : "";
        const input = renderFullConfigSchemaNode(
          key, schema.item, recordValue, [...path, recordKey], true,
          createEl("button", {
            type: "button", class: "xp-btn small", disabled: state.busy,
            onClick: () => {
              const next = cloneJson(state.fullConfigDraft || {});
              let parent = next[key];
              for (const part of path) parent = parent[part];
              delete parent[recordKey];
              replaceFullConfigDraft(next);
              renderModal();
            },
          }, ["刪除"])
        );
        return createEl("div", { class: "rbs-config-record-row" }, [
          createEl("strong", {}, [`${name ? `${name} ` : ""}${recordKey}`]),
          input,
        ]);
      });
      const keyInputId = `rbs-record-${Math.random().toString(36).slice(2)}`;
      const addKey = createEl("input", {
        id: keyInputId, type: "text", class: "xp-input", placeholder: entityKind === "item" ? "道具 ID" : entityKind === "skill" ? "技能代碼" : "欄位名稱",
      });
      return createEl("fieldset", { class: "xp-group min-w-0 rbs-config-object" }, [
        createEl("legend", { class: "legend" }, [label, removeButton]),
        ...entries,
        createEl("div", { class: "rbs-row" }, [
          addKey,
          createEl("button", {
            type: "button", class: "xp-btn small", disabled: state.busy,
            onClick: () => {
              const recordKey = addKey.value.trim();
              if (!recordKey || Object.prototype.hasOwnProperty.call(value, recordKey)) return;
              const next = cloneJson(state.fullConfigDraft || {});
              let parent = next[key];
              for (const part of path) parent = parent[part];
              parent[recordKey] = fullConfigDefault(schema.item, false);
              replaceFullConfigDraft(next);
              renderModal();
            },
          }, ["＋ 新增"]),
        ]),
      ]);
    }

    if (schema.type === "array" && Array.isArray(value)) {
      const currentArray = () => {
        let current = state.fullConfigDraft?.[key];
        for (const part of path) current = current?.[part];
        return Array.isArray(current) ? current : [];
      };
      const items = value.map((item, index) => {
        const itemLabel = `${schema.item?.label || label} ${index + 1}${schema.item?.type === "entity" ? `・${fullConfigEntityName(schema.item.options?.entity, item) || item || "未選擇"}` : ""}`;
        const controls = createEl("span", { class: "rbs-row" }, [
          createEl("button", {
            type: "button", class: "xp-btn small", disabled: state.busy || index === 0,
            "aria-label": `將${itemLabel}上移`,
            onClick: () => { setFullConfigDraftPath(key, path, moveFullConfigListItem(currentArray(), index, -1)); renderModal(); },
          }, ["↑"]),
          createEl("button", {
            type: "button", class: "xp-btn small", disabled: state.busy || index === value.length - 1,
            "aria-label": `將${itemLabel}下移`,
            onClick: () => { setFullConfigDraftPath(key, path, moveFullConfigListItem(currentArray(), index, 1)); renderModal(); },
          }, ["↓"]),
          createEl("button", {
            type: "button", class: "xp-btn small", disabled: state.busy, "aria-label": `刪除${itemLabel}`,
            onClick: () => {
              setFullConfigDraftPath(key, path, removeFullConfigListItem(currentArray(), index));
              renderModal();
            },
          }, ["刪除"]),
        ]);
        return createEl("div", { class: "rbs-config-list-item" }, [
          renderFullConfigSchemaNode(key, schema.item, item, [...path, index], true, controls),
        ]);
      });
      const maxReached = Number.isFinite(schema.maxItems) && value.length >= schema.maxItems;
      const add = createEl("button", {
        type: "button", class: "xp-btn small", disabled: state.busy || maxReached,
        onClick: () => {
          setFullConfigDraftPath(key, path, appendFullConfigListItem(currentArray(), schema.item));
          renderModal();
        },
      }, [maxReached ? `已達上限 ${schema.maxItems} 列` : "＋ 新增一列"]);
      return createEl("details", { class: "xp-group min-w-0 rbs-config-array", open: true, "data-rbs-details": `array:${pendingKey}` }, [
        createEl("summary", { class: "legend" }, [`${label}（${value.length}）`, removeButton]),
        ...items,
        add,
      ]);
    }

    let control;
    if (schema.type === "boolean" && typeof value === "boolean") {
      control = createEl("input", {
        type: "checkbox", checked: value, class: "rbs-config-input", disabled: state.busy,
        onChange: (event) => setFullConfigDraftPath(key, path, event.target.checked),
      });
    } else if (schema.type === "number" && typeof value === "number") {
      control = createEl("input", {
        type: "number", value: state.fullConfigPending.has(pendingKey) ? state.fullConfigPending.get(pendingKey) : String(value),
        class: "xp-input rbs-config-input", disabled: state.busy,
        onInput: (event) => {
          if (event.target.value === "" || !Number.isFinite(Number(event.target.value))) {
            state.fullConfigPending.set(pendingKey, event.target.value);
            state.fullConfigErrors.set(pendingKey, "數字欄位不可留空，且必須是有效數字");
            return;
          }
          setFullConfigDraftPath(key, path, Number(event.target.value), pendingKey);
        },
      });
    } else if (schema.type === "enum" && Array.isArray(schema.options)) {
      const options = [...schema.options];
      if (!options.some(([optionValue]) => String(optionValue) === String(value))) options.unshift([value, `${value}（目前值）`]);
      control = createEl("select", {
        class: "xp-input rbs-config-input", value, disabled: state.busy,
        onChange: (event) => setFullConfigDraftPath(key, path, event.target.value),
      }, options.map(([optionValue, optionLabel]) => createEl("option", {
        value: optionValue, selected: String(value) === String(optionValue),
      }, [optionLabel])));
    } else if (schema.type === "entity") {
      const kind = schema.options?.entity || "item";
      const datalistId = `rbs-config-options-${kind}`;
      const name = fullConfigEntityName(kind, value);
      control = createEl("div", { class: "rbs-row rbs-config-entity" }, [
        createEl("input", {
          type: "text", value: String(value ?? ""), list: datalistId, class: "xp-input rbs-config-input",
          disabled: state.busy, placeholder: kind === "map" ? "輸入或搜尋地圖" : kind === "monster" ? "輸入或搜尋怪物 ID" : kind === "skill" ? "技能代碼" : kind === "gear" ? "背包裝備 UID" : "輸入或搜尋道具 ID",
          onInput: (event) => {
            const raw = event.target.value;
            const nextValue = kind === "map" || kind === "skill"
              ? raw
              : raw.trim() === "" ? 0 : Number(raw);
            if (kind === "map" || kind === "skill" || Number.isFinite(nextValue)) {
              setFullConfigDraftPath(key, path, nextValue);
            }
          },
        }),
        name ? createEl("span", { class: "rbs-dim" }, [name]) : null,
      ]);
    } else if (schema.type === "string" && typeof value === "string") {
      control = createEl("input", {
        type: "text", value, class: "xp-input rbs-config-input", disabled: state.busy,
        onInput: (event) => setFullConfigDraftPath(key, path, event.target.value),
      });
    } else {
      return renderFullConfigAdvancedNode(key, path, label, value, true, removeButton);
    }
    return createEl("div", { class: "rbs-config-row" }, [
      createEl("label", {}, [label, createEl("span", { class: "rbs-dim" }, [` (${path.join(".")})`])]),
      createEl("div", { class: "rbs-row" }, [control, removeButton]),
    ]);
  }

  function renderFullConfigUnknownField(key, value) {
    return renderFullConfigAdvancedField(key, [], key, value);
  }

  function loadFullConfigTarget(target) {
    const { config } = resolveConfigTarget(state.snapshot, target);
    state.fullConfigTarget = target;
    state.fullConfigBase = config;
    state.fullConfigDraft = cloneJson(config);
    if (target === "current") state.draftConfig = cloneJson(config);
    state.fullConfigErrors.clear();
    state.fullConfigPending.clear();
    state.rotationTargetEdits.clear();
  }

  function hasFullConfigEdits() {
    return state.fullConfigPending.size > 0 || state.fullConfigErrors.size > 0
      || stableStringify(state.fullConfigDraft) !== stableStringify(state.fullConfigBase);
  }

  function blockUnsavedFullConfig() {
    if (!hasFullConfigEdits()) return false;
    const message = "完整設定有未儲存的修改，請先儲存，或用「新增」將草稿另存為新配置。";
    setStatus(message, "err");
    window.alert(message);
    return true;
  }

  function hasCurrentToolEdits() {
    return Boolean(state.snapshot && state.draftConfig)
      && stableStringify(state.draftConfig) !== stableStringify(state.snapshot.config);
  }

  function blockUnsavedConfig() {
    if (state.rotationTargetEdits.size || getRotationMapIds(state.toolDraft).length > ROTATION_MAX_MAPS) {
      setStatus("請先在巡迴分頁儲存套用。", "err");
      return true;
    }
    if (blockUnsavedFullConfig()) return true;
    if (!hasCurrentToolEdits()) return false;
    const message = "目前角色有未儲存的修改，請先套用設定。";
    setStatus(message, "err");
    window.alert(message);
    return true;
  }

  function selectFullConfigTarget(target) {
    if (state.busy || target === state.fullConfigTarget || blockUnsavedConfig()) return;
    loadFullConfigTarget(target);
    setStatus(target === "current" ? "正在編輯目前角色設定。" : `正在編輯配置「${target.slice("profile:".length)}」。`);
    renderModal();
  }

  async function executeFullConfigProfileAction(action) {
    if (state.busy || !state.snapshot || !state.charId) return;
    const adding = action === "profileSave";
    const deleting = action === "profileDelete";
    const label = adding ? "新增" : deleting ? "刪除" : "啟用";
    const target = state.fullConfigTarget;
    const selected = state.snapshot.profiles.find(({ name }) => target === `profile:${name}`);
    if (adding ? (hasCurrentToolEdits() || state.rotationTargetEdits.size
      || getRotationMapIds(state.toolDraft).length > ROTATION_MAX_MAPS) && blockUnsavedConfig()
      : !selected || blockUnsavedConfig()) return;
    if (adding && (state.fullConfigErrors.size || state.fullConfigPending.size)) {
      return setStatus("請先修正無效欄位，再將草稿另存為新配置。", "err");
    }
    if (deleting && !window.confirm(`確定刪除配置「${selected.name}」？`)) return;

    state.busy = true;
    setStatus(`正在${label}配置…`);
    renderModal();
    let sent = false;
    try {
      const fresh = await fetchCharacterSnapshot(state.charId);
      let command;
      if (adding) {
        const names = new Set(fresh.profiles.filter(({ name }) => /^\d+$/.test(name)).map(({ name }) => Number(name)));
        let number = 1;
        while (names.has(number)) number += 1;
        const name = String(number).padStart(2, "0");
        command = { type: action, name, config: state.fullConfigDraft ?? fresh.config };
      } else {
        resolveConfigTarget(fresh, target);
        command = { type: action, name: selected.name };
      }
      const result = await sendCharacterCommand(state.charId, command);
      if (!result.ok) throw new Error(result.error);
      sent = true;

      const updated = await fetchCharacterSnapshot(state.charId);
      const nextTarget = deleting ? "current" : `profile:${command.name}`;
      if (!deleting) resolveConfigTarget(updated, nextTarget);
      state.snapshot = updated;
      state.draftConfig = cloneJson(updated.config);
      syncAccountSnapshot(state.charId, updated);
      loadFullConfigTarget(nextTarget);
      if (deleting) {
        state.selectedProfiles.delete(command.name);
        state.saveTargetProfiles.delete(command.name);
      }
      const activeStatus = deleting && fresh.activeProfile === command.name
        ? updated.activeProfile
          ? `目前啟用配置為「${updated.activeProfile}」。`
          : "目前角色使用自訂設定。"
        : "";
      setStatus(`已${label}配置「${command.name}」。${activeStatus}`, "ok");
    } catch (err) {
      const reason = err?.message || String(err);
      setStatus(sent ? `已${label}配置，但重新讀取失敗：${reason}` : `${label}失敗：${reason}`, "err");
    } finally {
      state.busy = false;
      renderModal();
    }
  }

  async function executeFullConfigSave(draft = state.fullConfigDraft) {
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
        draft
      );
      const changedCommands = commands.filter((command) => {
        const existing = command.type === "updateConfig"
          ? fresh.config
          : fresh.profiles.find((item) => item.name === command.name)?.config;
        return stableStringify(command.config) !== stableStringify(existing);
      });
      if (!changedCommands.length) {
        state.snapshot = fresh;
        state.draftConfig = cloneJson(fresh.config);
        loadFullConfigTarget(state.fullConfigTarget);
        return setStatus("設定沒有變更，未送出儲存。", "ok");
      }

      for (const command of changedCommands) {
        setStatus(command.type === "profileSave"
          ? `正在儲存配置「${command.name}」…`
          : "正在更新目前角色設定…");
        const result = await sendCharacterCommand(state.charId, command);
        if (!result.ok) {
          const alreadySaved = command.type === "updateConfig" && commands[0].type === "profileSave";
          return setStatus(
            `${alreadySaved ? "配置已儲存，但" : ""}${command.type === "profileSave" ? `儲存「${command.name}」` : "更新目前角色"}失敗：${result.error}`,
            "err"
          );
        }
      }

      const updated = await fetchCharacterSnapshot(state.charId);
      state.snapshot = updated;
      state.draftConfig = cloneJson(updated.config);
      syncAccountSnapshot(state.charId, updated);
      loadFullConfigTarget(state.fullConfigTarget);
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
      syncAccountSnapshot(state.charId, state.snapshot);
      loadFullConfigTarget(state.fullConfigTarget);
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
      syncAccountSnapshot(state.charId, state.snapshot);
      loadFullConfigTarget(state.fullConfigTarget);
      setStatus(`已還原 ${backup.profiles.map((p) => p.name).join("、")} 至上次套用前。`, "ok");
    } catch (err) {
      setStatus(`還原失敗：${err?.message || String(err)}`, "err");
    } finally {
      state.busy = false;
      renderModal();
    }
  }

  // =========================================================================
  // Shortcut: Enhanced Loot Manager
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
    const cfg = state.toolDraft;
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

  function renderLootTools() {
    const cfg = state.toolDraft;
    if (!cfg) return createEl("div", { class: "rbs-dim" }, ["尚無角色設定資料。"]);
    if (!state.catalog) {
      return createEl("div", { class: "xp-sunken rbs-status is-err" }, [
        state.catalogError ? `掉落物目錄載入失敗：${state.catalogError}` : "正在載入官方掉落物目錄…",
      ]);
    }

    const scopeMapId = state.lootScope === "map" ? state.lootMapId : "";
    const flags = getLootFlags(cfg, scopeMapId);
    const hasKnownMap = state.catalog.mapsById.has(scopeMapId);
    const dropIds = new Set(getDropsForMap(state.catalog, scopeMapId).map((item) => item.id));
    const offMapRare = hasKnownMap ? [...flags.rareSet].filter((id) => !dropIds.has(Number(id))).length : 0;
    const offMapPriority = hasKnownMap ? [...flags.prioSet].filter((id) => !dropIds.has(Number(id))).length : 0;
    const items = getFilteredLootItems();
    const visibleIds = items.map((i) => i.id);
    const displayItems = items.slice(0, 150);

    const runBulk = (action, label) => {
      if (!visibleIds.length) return setStatus("目前篩選結果沒有任何道具。", "err");
      const ids = state.lootScope === "map" && isMapLootAction(action)
        ? visibleIds.filter((id) => dropIds.has(id))
        : visibleIds;
      if (!ids.length) return setStatus("目前篩選結果沒有本圖掉落物。", "err");
      try {
        const res = applyBulkLootAction(cfg, ids, action, scopeMapId, dropIds);
        setStatus(`已對篩選出的 ${ids.length} 項執行「${label}」${res.note ? `（${res.note}）` : ""}。按下方「儲存套用」寫入遊戲。`, "ok");
      } catch (err) {
        setStatus(err.message, "err");
      }
      renderModal();
    };

    const clearOffMapPickup = () => {
      try {
        const removed = removeOffMapPickup(cfg, scopeMapId, dropIds);
        setStatus(`已清除 ${removed} 筆非本圖必撿／優先撿設定。按下方「儲存套用」寫入遊戲。`, "ok");
      } catch (err) {
        setStatus(err.message, "err");
      }
      renderModal();
    };

    const toggleSingle = (itemId, kind) => {
      const id = Number(itemId);
      if (state.lootScope === "map" && isMapLootAction(kind) && !dropIds.has(id)) return;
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
          applyBulkLootAction(cfg, [id], "rarePickup", scopeMapId, dropIds);
        }
      } else if (kind === "priority") {
        const target = scopeMapId ? ensureSingleMapOverride(cfg, scopeMapId) : cfg;
        if (flags.prioSet.has(id)) {
          target.lootPriority.items = (target.lootPriority?.items || []).filter((x) => x !== id);
          if (scopeMapId) cleanupEmptyMapOverrides(cfg);
        } else {
          applyBulkLootAction(cfg, [id], "priority", scopeMapId, dropIds);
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
          applyBulkLootAction(cfg, [id], "skip", scopeMapId, dropIds);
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
              `本圖必撿 ${flags.rareSet.size - offMapRare}/${OVERRIDE_PICK_MAX}${offMapRare ? `（另有非本圖 ${offMapRare} 項）` : ""}、優先撿 ${flags.prioSet.size - offMapPriority}/${OVERRIDE_PICK_MAX}${offMapPriority ? `（另有非本圖 ${offMapPriority} 項）` : ""}（存倉／賣出為全圖共用）`,
            ])
          : createEl("span", { class: "rbs-dim" }, [
              `存倉 ${flags.storageSet.size}、賣出 ${flags.sellSet.size}、必撿進包 ${flags.rareSet.size}`,
            ]),
        offMapRare || offMapPriority
          ? createEl("button", { type: "button", class: "xp-btn small", onClick: clearOffMapPickup }, ["清除非本圖必撿／優先撿"])
          : null,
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
        createEl("button", { type: "button", class: "xp-btn small", onClick: runRotationRarePickupByMap }, ["巡迴各圖全設必撿"]),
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
            disabled: state.lootScope === "map" && isMapLootAction(kind) && !dropIds.has(it.id),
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

    return createEl("div", { class: "rbs-table-panel" }, [
      scopeBar,
      bulkBar,
      tableWrap,
      state.fullConfigTarget === "current" && renderSyncTargetsStrip(),
    ]);
  }

  // =========================================================================
  // Shortcut: Enhanced Monster Control Manager
  // =========================================================================

  function renderMonsterTools() {
    const cfg = state.toolDraft;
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
      createEl("span", {}, [`顯示 ${displayMobs.length} / ${mobList.length} 隻`]),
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
    const ESCAPE_BTNS = [
      ["", "不逃"],
      ["sight", "見面逃"],
      ["attacked", "被打逃"],
      ["afterTarget", "打完再逃"],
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
          createEl(
            "div",
            { class: "rbs-btn-group" },
            ESCAPE_BTNS.map(([v, label]) =>
              createEl(
                "button",
                {
                  type: "button",
                  class: "xp-btn small",
                  "aria-pressed": curEscape === v ? "true" : "false",
                  onClick: () => {
                    if (!entry && !v) return;
                    upsertMonsterRule(cfg, m.id, { escape: v || undefined }, scopeMapId);
                    renderModal();
                  },
                },
                [label]
              )
            )
          ),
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
      ]);
    });

    const tableWrap = createEl("div", { class: "xp-sunken rbs-table-scroll" }, [
      createEl("table", { class: "rbs-table" }, [
        createEl("thead", {}, [
          createEl("tr", {}, [
            createEl("th", {}, ["怪物"]),
            createEl("th", { style: "width: 245px;" }, ["打法動作"]),
            createEl("th", { style: "width: 245px;" }, ["逃生"]),
            createEl("th", { style: "width: 58px;" }, ["圍攻重"]),
          ]),
        ]),
        createEl("tbody", {}, rows.length ? rows : [createEl("tr", {}, [createEl("td", { colSpan: 4, class: "rbs-dim" }, ["沒有符合條件的怪物。"])])]),
      ]),
    ]);

    return createEl("div", { class: "rbs-table-panel" }, [
      scopeBar,
      presetBar,
      tableWrap,
      state.fullConfigTarget === "current" && renderSyncTargetsStrip(),
    ]);
  }

  // =========================================================================
  // Shortcut: Official mapRotation editor
  // =========================================================================

  async function saveRotation() {
    if (state.busy || !state.toolDraft || !state.charId) return;
    const draft = cloneJson(state.toolDraft);
    const maps = draft.mapRotation?.maps || [];
    const editingCurrent = state.fullConfigTarget === "current";
    if (draft.mapRotation?.enabled && maps.length < 2) {
      return setStatus("啟用地圖輪替至少需要 2 張地圖。", "err");
    }
    if (maps.length <= ROTATION_MAX_MAPS) {
      try {
        applyRotationTargets(draft, maps, state.rotationTargetEdits);
      } catch (err) {
        return setStatus(err.message, "err");
      }
      return editingCurrent
        ? saveDraftToCurrentAndProfiles(["map.location"], draft)
        : executeFullConfigSave(draft);
    }

    state.busy = true;
    renderModal();
    const saved = [];
    let applied = false;
    try {
      const fresh = await fetchCharacterSnapshot(state.charId);
      const base = editingCurrent ? state.snapshot.config : state.fullConfigBase;
      const latest = resolveConfigTarget(fresh, state.fullConfigTarget).config;
      const merged = mergeConfigChanges(base, draft, latest);
      const commands = buildRotationChain(merged, state.rotationTargetEdits, fresh.profiles);
      for (const command of commands) {
        const saving = command.type === "profileSave";
        setStatus(`正在${saving ? "儲存" : "啟用"}配置「${command.name}」…`);
        const result = await sendCharacterCommand(state.charId, command);
        if (!result.ok) throw new Error(`「${command.name}」：${result.error}`);
        if (saving) saved.push(command.name);
        else applied = true;
      }
      state.snapshot = await fetchCharacterSnapshot(state.charId);
      syncAccountSnapshot(state.charId, state.snapshot);
      loadFullConfigTarget("current");
      setStatus(`已儲存 ${getRotationSegments(maps).length} 段巡迴配置，並啟用「${commands.at(-1).name}」。`, "ok");
    } catch (err) {
      const progress = applied ? "已啟用第 1 段，重新讀取失敗"
        : saved.length ? `已儲存 ${saved.join("、")}，尚未啟用` : "巡迴儲存失敗";
      setStatus(`${progress}：${err.message}`, "err");
    } finally {
      state.busy = false;
      renderModal();
    }
  }

  function renderRotationTools() {
    const cfg = state.toolDraft;
    if (!cfg) return createEl("div", { class: "rbs-dim" }, ["尚無角色設定資料。"]);
    if (!state.catalog) {
      return createEl("div", { class: "xp-sunken rbs-status is-err" }, [
        state.catalogError ? `地圖目錄載入失敗：${state.catalogError}` : "正在載入官方地圖目錄…",
      ]);
    }

    const rotation = ensureMapRotation(cfg);
    const defaultMinutes = normalizeRotationMinutes(state.rotationDefaultMinutes, 10);
    state.rotationDefaultMinutes = defaultMinutes;
    rotation.maps = rotation.maps.map((entry) => normalizeRotationMapEntry(entry, defaultMinutes));
    const usedIds = new Set(rotation.maps.map((entry) => entry.mapId).filter(Boolean));
    const segments = getRotationSegments(rotation.maps);
    const chained = segments.length > 1;
    const getMapMonsters = (map) => [...new Set(map?.monsterIds || [])]
      .map((id) => state.catalog.monstersById.get(id))
      .filter(Boolean);
    const addCandidates = (state.catalog.mapsList || []).filter((map) =>
      !usedIds.has(map.id) && (state.rotationBossFilter === "all"
        || getMapMonsters(map).some(({ boss }) => String(boss) === state.rotationBossFilter))
    );
    if (!addCandidates.some(({ id }) => id === state.rotationAddMapId)) {
      state.rotationAddMapId = addCandidates[0]?.id || "";
    }

    const touch = () => {
      syncLockMapFromRotation(cfg);
      renderModal();
    };

    const setEnabled = (enabled) => {
      rotation.enabled = Boolean(enabled);
      if (rotation.enabled && rotation.maps.length < 2) {
        setStatus("官方地圖輪替至少需要 2 張地圖；可先加入地圖後再啟用。", "err");
      } else {
        setStatus(rotation.enabled ? "已啟用地圖輪替。按下方「儲存套用」寫入遊戲。" : "已關閉地圖輪替。按下方「儲存套用」寫入遊戲。", "ok");
      }
      touch();
    };

    const addMap = () => {
      const mapId = state.rotationAddMapId;
      if (!mapId) return setStatus("沒有可加入的地圖。", "err");
      if (usedIds.has(mapId)) return setStatus("此地圖已在巡迴清單中。", "err");
      rotation.maps.push({ mapId, minutes: defaultMinutes });
      state.rotationAddMapId = "";
      setStatus(`已加入巡迴地圖（目前 ${rotation.maps.length} 站）。`, "ok");
      touch();
    };

    const removeAt = (index) => {
      state.rotationTargetEdits.delete(rotation.maps[index].mapId);
      rotation.maps.splice(index, 1);
      setStatus(`已移除第 ${index + 1} 站。`, "ok");
      touch();
    };

    const moveAt = (index, delta) => {
      const next = index + delta;
      if (next < 0 || next >= rotation.maps.length) return;
      const [row] = rotation.maps.splice(index, 1);
      rotation.maps.splice(next, 0, row);
      touch();
    };

    const applyMinutesAll = () => {
      for (const entry of rotation.maps) entry.minutes = defaultMinutes;
      setStatus(`已將全部站點設為 ${defaultMinutes} 分鐘。`, "ok");
      touch();
    };

    const optionsBar = createEl("fieldset", { class: "xp-group" }, [
      createEl("legend", { class: "legend" }, ["官方地圖輪替"]),
      createEl("div", { class: "rbs-row", style: "margin-bottom: 5px;" }, [
        createEl("label", { class: "rbs-check" }, [
          createEl("input", {
            type: "checkbox",
            checked: Boolean(rotation.enabled),
            disabled: state.busy,
            onChange: (e) => setEnabled(e.target.checked),
          }),
          "啟用地圖輪替",
        ]),
        createEl("span", { class: "rbs-dim" }, [`${rotation.maps.length} 站・共 ${segments.length} 段`]),
      ]),
      createEl("div", { class: "rbs-row" }, [
        createEl("label", { class: "rbs-check" }, [
          "預設每站停留",
          createEl("input", {
            type: "number",
            class: "xp-input",
            style: "width: 72px; margin: 0 4px;",
            min: 1,
            max: 600,
            step: 1,
            value: defaultMinutes,
            disabled: state.busy,
            onChange: (e) => {
              state.rotationDefaultMinutes = normalizeRotationMinutes(e.target.value, defaultMinutes);
              renderModal();
            },
          }),
          "分鐘",
        ]),
        createEl("button", {
          type: "button",
          class: "xp-btn small",
          disabled: state.busy || !rotation.maps.length,
          onClick: applyMinutesAll,
        }, ["套用到全部站點"]),
      ]),
    ]);

    const addBar = createEl("div", { class: "xp-sunken rbs-between", style: "padding: 5px 8px;" }, [
      createEl("div", { class: "rbs-row" }, [
        createEl("span", {}, ["加入地圖"]),
        createEl("select", {
          class: "xp-input",
          "aria-label": "依出沒怪物篩選地圖",
          disabled: state.busy,
          onChange: (e) => { state.rotationBossFilter = e.target.value; renderModal(); },
        }, [["all", "所有地圖"], ["2", "MVP 出沒"], ["1", "BOSS／Mini 出沒"]].map(([value, label]) =>
          createEl("option", { value, selected: value === state.rotationBossFilter }, [label])
        )),
        createEl(
          "select",
          {
            class: "xp-input",
            disabled: state.busy || !addCandidates.length,
            onChange: (e) => { state.rotationAddMapId = e.target.value; },
          },
          addCandidates.length
            ? addCandidates.map((m) =>
              createEl("option", { value: m.id, selected: m.id === state.rotationAddMapId }, [`${m.name} (${m.id})`])
            )
            : [createEl("option", { value: "" }, ["沒有可加入的地圖"])]
        ),
        createEl("button", {
          type: "button",
          class: "xp-btn small",
          disabled: state.busy || !addCandidates.length,
          onClick: addMap,
        }, ["加入"]),
      ]),
    ]);

    const renderTargets = (mapId) => {
      const monsters = getMapMonsters(state.catalog.mapsById.get(mapId))
        .sort((a, b) => b.boss - a.boss || a.lv - b.lv);
      if (!monsters.length) return null;
      const targets = findMapOverride(cfg, mapId)?.targets;
      const whitelist = state.rotationTargetEdits.get(mapId) ?? targets?.whitelist ?? cfg.targets?.whitelist ?? [];
      const selected = new Set(monsters.filter(({ id }) => whitelist.includes(id)).map(({ id }) => id));
      const summary = createEl("summary", {}, [`指定怪物（${selected.size}）`]);
      return createEl("details", {}, [summary, ...monsters.map((monster) =>
        createEl("label", { class: "rbs-check", style: "display: flex;" }, [
          createEl("input", {
            type: "checkbox", checked: selected.has(monster.id), disabled: state.busy,
            onChange: (e) => {
              if (e.target.checked) selected.add(monster.id);
              else selected.delete(monster.id);
              state.rotationTargetEdits.set(mapId, [...selected]);
              summary.textContent = `指定怪物（${selected.size}）`;
            },
          }),
          `${monster.name}${monster.boss === 2 ? "（MVP）" : monster.boss === 1 ? "（BOSS／Mini）" : ""}`,
        ])
      )]);
    };

    const rows = rotation.maps.map((entry, index) => createEl("tr", {}, [
        createEl("td", { class: "rbs-dim" }, [
          String(index + 1),
          chained && createEl("div", {}, [`第 ${Math.floor(index / ROTATION_CHAIN_CAPACITY) + 1}／${segments.length} 段`]),
        ]),
        createEl("td", {}, [
          createEl(
            "select",
            {
              class: "xp-input",
              disabled: state.busy,
              onChange: (e) => {
                const nextId = e.target.value;
                if (!nextId) return;
                if (nextId !== entry.mapId && usedIds.has(nextId)) {
                  setStatus("此地圖已在巡迴清單中。", "err");
                  return renderModal();
                }
                if (nextId !== entry.mapId) state.rotationTargetEdits.delete(entry.mapId);
                entry.mapId = nextId;
                touch();
              },
            },
            (state.catalog.mapsList || []).map((m) =>
              createEl("option", {
                value: m.id,
                selected: m.id === entry.mapId,
                disabled: usedIds.has(m.id) && m.id !== entry.mapId,
              }, [`${m.name} (${m.id})`])
            )
          ),
          renderTargets(entry.mapId),
        ]),
        createEl("td", { style: "width: 110px;" }, [
          createEl("input", {
            type: "number",
            class: "xp-input",
            style: "width: 72px;",
            min: 1,
            max: 600,
            step: 1,
            value: entry.minutes,
            disabled: state.busy,
            onChange: (e) => {
              entry.minutes = normalizeRotationMinutes(e.target.value, defaultMinutes);
              touch();
            },
          }),
          createEl("span", { class: "rbs-dim", style: "margin-left: 4px;" }, ["分"]),
        ]),
        createEl("td", { style: "width: 150px;" }, [
          createEl("div", { class: "rbs-btn-group" }, [
            createEl("button", {
              type: "button", class: "xp-btn small", disabled: state.busy || index === 0,
              onClick: () => moveAt(index, -1),
            }, ["▲"]),
            createEl("button", {
              type: "button", class: "xp-btn small", disabled: state.busy || index >= rotation.maps.length - 1,
              onClick: () => moveAt(index, 1),
            }, ["▼"]),
            createEl("button", {
              type: "button", class: "xp-btn small", disabled: state.busy,
              onClick: () => removeAt(index),
            }, ["移除"]),
          ]),
        ]),
      ]));

    const tableWrap = createEl("div", { class: "xp-sunken rbs-table-scroll" }, [
      createEl("table", { class: "rbs-table" }, [
        createEl("thead", {}, [
          createEl("tr", {}, [
            createEl("th", {}, ["#"]),
            createEl("th", {}, ["地圖"]),
            createEl("th", {}, ["停留"]),
            createEl("th", {}, ["排序"]),
          ]),
        ]),
        createEl("tbody", {}, rows.length
          ? rows
          : [createEl("tr", {}, [createEl("td", { colSpan: 4, class: "rbs-dim" }, ["尚未加入巡迴地圖，請從上方選圖加入。"])])]),
      ]),
    ]);

    return createEl("div", { class: "rbs-table-panel" }, [
      optionsBar,
      addBar,
      tableWrap,
      createEl("div", { class: "rbs-dim" }, [chained
        ? "每段最多 11 站＋1 個交接地圖。儲存後啟用第 1 段，抵達交接地圖時切換，末段接回第 1 段。"
        : "展開各站的「指定怪物」即可勾選；清空清單會取消該站的指定怪物限制。"]),
      !chained && state.fullConfigTarget === "current" && renderSyncTargetsStrip(),
    ]);
  }

  function renderSyncTargetsStrip(showWhenEmpty = false) {
    const profiles = state.snapshot?.profiles || [];
    if (!profiles.length && !showWhenEmpty) return null;
    return createEl("fieldset", { class: "xp-group" }, [
      createEl("legend", { class: "legend" }, [`同時同步到其他已存配置（選填，已選 ${state.saveTargetProfiles.size} 份）`]),
      profiles.length ? createEl("div", { class: "rbs-row" }, [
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
      ]) : createEl("div", { class: "rbs-dim" }, ["目前沒有已存配置。"]),
    ]);
  }

  // =========================================================================
  // Shortcut: Batch Section Sync + per-leaf schema editor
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

  function selectBatchPanel(id) {
    if (state.busy || state.batchPanel === id) return;
    state.batchPanel = id;
    renderModal();
    backdropEl?.querySelector("#rbs-batch-tab-" + id)?.focus();
  }

  function selectEditLeaf(leafId) {
    if (state.busy || !LEAF_BY_ID.has(leafId) || state.editLeafId === leafId) return;
    state.editLeafId = leafId;
    renderModal();
    backdropEl?.querySelector('.rbs-leaf-list li[role="option"][aria-selected="true"]')?.focus();
  }

  function renderLeafPicker() {
    const editingPaused = state.busy || !state.snapshot;
    const leafIds = LEAF_ITEMS.map((item) => item.id);
    if (!LEAF_BY_ID.has(state.editLeafId)) state.editLeafId = leafIds[0] || "";

    const leafRow = (leaf) => createEl("li", {
      role: "option",
      tabIndex: !editingPaused && state.editLeafId === leaf.id ? 0 : -1,
      "aria-disabled": String(editingPaused),
      "aria-selected": String(state.editLeafId === leaf.id),
      onClick: () => selectEditLeaf(leaf.id),
      onKeyDown: (event) => {
        const index = leafIds.indexOf(leaf.id);
        const targetIndex = { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: leafIds.length - 1 }[event.key];
        if (typeof targetIndex !== "number") return;
        event.preventDefault();
        selectEditLeaf(leafIds[Math.max(0, Math.min(leafIds.length - 1, targetIndex))]);
      },
    }, [
      leaf.label,
      state.diffLeaves.has(leaf.id) ? createEl("span", { class: "rbs-tag rbs-tag-warn" }, ["改"]) : null,
    ]);

    const groups = SECTION_DEFS.map((section) => {
      const leaves = Array.isArray(section.children) && section.children.length
        ? section.children
        : [{ id: section.id, label: section.label, keys: section.keys || [] }];
      return createEl("li", { class: "rbs-leaf-group", role: "presentation" }, [
        createEl("span", { class: "rbs-leaf-group-label" }, [section.label]),
        createEl("ul", { class: "rbs-leaf-list", role: "group", "aria-label": section.label },
          leaves.map((leaf) => leafRow(LEAF_BY_ID.get(leaf.id) || leaf))),
      ]);
    });

    return createEl("fieldset", { class: "xp-group min-w-0 rbs-config-sidebar" }, [
      createEl("legend", { class: "legend" }, ["選擇區塊"]),
      createEl("ul", {
        class: "xp-sunken rbs-scroll rbs-leaf-list",
        role: "listbox",
        "aria-label": "選擇要編輯的設定區塊",
      }, groups),
    ]);
  }

  function renderLeafSchemaForm() {
    const leaf = LEAF_BY_ID.get(state.editLeafId);
    if (!leaf) {
      return createEl("div", { class: "xp-sunken rbs-dim", style: "padding: 8px;" }, ["請選擇左側區塊。"]);
    }
    const draft = state.fullConfigDraft || {};
    const rows = [...new Set(leaf.keys || [])].map((key) =>
      renderFullConfigSchemaNode(
        key,
        FULL_CONFIG_SCHEMA[key],
        draft[key],
        [],
        Object.prototype.hasOwnProperty.call(draft, key)
      )
    );
    return createEl("div", { class: "rbs-leaf-form" }, [
      createEl("div", { class: "xp-sunken rbs-dim", style: "padding: 6px 8px;" }, [
        `編輯「${leaf.label}」・僅顯示此區塊欄位`,
      ]),
      state.fullConfigTarget === "current" ? renderSyncTargetsStrip(true) : null,
      ...rows,
    ]);
  }

  function renderBatchEditPanel() {
    return createEl("div", { class: "rbs-leaf-layout" }, [
      renderLeafPicker(),
      renderLeafSchemaForm(),
    ]);
  }

  function renderBatchApplyPanel() {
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

  function renderBatchTools() {
    const panels = [
      { id: "edit", label: "編輯區塊" },
      { id: "batch", label: "批次套用" },
    ];
    const tabs = createEl("div", { class: "rbs-batch-tabs", role: "tablist", "aria-label": "區塊配置" },
      panels.map(({ id, label }, index) => {
        const selected = state.batchPanel === id;
        return createEl("button", {
          id: "rbs-batch-tab-" + id,
          type: "button",
          class: "xp-btn",
          role: "tab",
          "aria-selected": String(selected),
          "aria-pressed": String(selected),
          "aria-controls": "rbs-batch-panel",
          tabIndex: selected ? 0 : -1,
          disabled: state.busy,
          onClick: () => selectBatchPanel(id),
          onKeydown: (event) => {
            const nextIndex = {
              ArrowLeft: (index + panels.length - 1) % panels.length,
              ArrowRight: (index + 1) % panels.length,
              Home: 0,
              End: panels.length - 1,
            }[event.key];
            if (typeof nextIndex !== "number") return;
            event.preventDefault();
            selectBatchPanel(panels[nextIndex].id);
          },
        }, [label]);
      })
    );
    return createEl("div", { style: "display: flex; flex-direction: column; gap: 8px;" }, [
      tabs,
      createEl("section", {
        id: "rbs-batch-panel",
        role: "tabpanel",
        "aria-labelledby": "rbs-batch-tab-" + state.batchPanel,
      }, [state.batchPanel === "batch" ? renderBatchApplyPanel() : renderBatchEditPanel()]),
    ]);
  }

  function renderAccountSyncSectionGroup(sec) {
    const hasChildren = Array.isArray(sec.children) && sec.children.length > 0;
    const leafIds = hasChildren ? sec.children.map((c) => c.id) : [sec.id];
    const allChecked = leafIds.every((id) => state.accountSyncLeaves.has(id));
    const someChecked = leafIds.some((id) => state.accountSyncLeaves.has(id));

    const parentInput = createEl("input", {
      type: "checkbox",
      checked: allChecked,
      disabled: state.busy,
      onChange: (e) => {
        for (const id of leafIds) {
          if (e.target.checked) state.accountSyncLeaves.add(id);
          else state.accountSyncLeaves.delete(id);
        }
        renderModal();
      },
    });
    parentInput.indeterminate = !allChecked && someChecked;

    const head = createEl("label", { class: "rbs-check", style: hasChildren ? "font-weight: bold;" : "" }, [parentInput, sec.label]);
    if (!hasChildren) return createEl("div", { class: "rbs-sec-item" }, [head]);

    return createEl("div", { class: "rbs-sec-item" }, [
      head,
      createEl("div", { class: "rbs-children" }, sec.children.map((child) =>
        createEl("label", { class: "rbs-check" }, [
          createEl("input", {
            type: "checkbox",
            checked: state.accountSyncLeaves.has(child.id),
            disabled: state.busy,
            onChange: (e) => {
              if (e.target.checked) state.accountSyncLeaves.add(child.id);
              else state.accountSyncLeaves.delete(child.id);
              renderModal();
            },
          }),
          child.label,
        ])
      )),
    ]);
  }

  function renderCharactersTools() {
    const chars = state.characters || [];
    const allIds = chars.map((c) => String(c.id));
    const selectedIds = allIds.filter((id) => state.accountSelectedIds.has(id));
    const loadedCount = allIds.filter((id) => state.accountSnapshots.has(id)).length;
    const allSelected = allIds.length > 0 && selectedIds.length === allIds.length;
    const paused = state.busy || state.accountLoading;

    const overviewBar = createEl("div", { class: "rbs-between" }, [
      createEl("span", { class: "rbs-dim" }, [
        state.accountLoading
          ? `正在讀取全角色配置（${loadedCount}/${chars.length}）…`
          : `同帳號共 ${chars.length} 隻角色（已載入 ${loadedCount} 隻，已勾選 ${selectedIds.length} 隻）`,
      ]),
      createEl("div", { class: "rbs-row" }, [
        createEl("button", {
          type: "button",
          class: "xp-btn small",
          disabled: paused || !chars.length,
          onClick: () => { state.accountSelectedIds = new Set(allIds); renderModal(); },
        }, ["全選"]),
        createEl("button", {
          type: "button",
          class: "xp-btn small",
          disabled: paused || chars.length <= 1,
          onClick: () => {
            state.accountSelectedIds = new Set(allIds.filter((id) => id !== String(state.charId)));
            renderModal();
          },
        }, ["只選其他角色"]),
        createEl("button", {
          type: "button",
          class: "xp-btn small",
          disabled: paused || !selectedIds.length,
          onClick: () => { state.accountSelectedIds.clear(); renderModal(); },
        }, ["清除"]),
        createEl("button", {
          type: "button",
          class: "xp-btn small",
          disabled: paused || !chars.length,
          onClick: () => loadAccountSnapshots({ force: true }),
        }, ["重新整理全角色"]),
      ]),
    ]);

    const headCheckbox = createEl("input", {
      type: "checkbox",
      checked: allSelected,
      disabled: paused || !chars.length,
      "aria-label": "全選同帳號角色",
      onChange: (e) => {
        if (e.target.checked) state.accountSelectedIds = new Set(allIds);
        else state.accountSelectedIds.clear();
        renderModal();
      },
    });
    headCheckbox.indeterminate = !allSelected && selectedIds.length > 0;

    const tableRows = [];
    for (const c of chars) {
      const id = String(c.id);
      const snap = state.accountSnapshots.get(id) || null;
      const err = state.accountErrors.get(id) || "";
      const isCurrent = id === String(state.charId);
      const checked = state.accountSelectedIds.has(id);
      const expanded = state.accountExpandedId === id;
      const summary = snap ? summarizeConfigForOverview(snap.config, state.catalog) : null;
      const profiles = snap?.profiles || [];
      const activeProfile = snap?.activeProfile || "";
      const levelText = c.baseLv != null ? `Lv.${c.baseLv}` : "";
      const jobText = c.job || snap?.character?.job || "";
      const metaText = [jobText, levelText].filter(Boolean).join(" ");

      const profileSelect = snap
        ? createEl("select", {
            class: "xp-input",
            style: "max-width: 145px;",
            disabled: paused || !profiles.length,
            "aria-label": `切換 ${c.name} 啟用配置`,
            onChange: (e) => {
              const nextName = e.target.value;
              if (!nextName) {
                e.target.value = activeProfile;
                return;
              }
              executeSingleCharacterProfileApply(id, nextName);
            },
          }, [
            createEl("option", { value: "", selected: !activeProfile }, [activeProfile ? "（自訂）" : "自訂（未啟用）"]),
            ...profiles.map((p) =>
              createEl("option", { value: p.name, selected: activeProfile === p.name }, [p.name])
            ),
          ])
        : createEl("span", { class: "rbs-dim" }, [err ? "讀取失敗" : "讀取中…"]);

      const profileSummaryText = !snap
        ? (err || "—")
        : profiles.length
          ? `${profiles.length} 份（${profiles.slice(0, 5).map((p) => p.name).join("、")}${profiles.length > 5 ? "…" : ""}）`
          : "0 份";

      tableRows.push(createEl("tr", {}, [
        createEl("td", {}, [
          createEl("input", {
            type: "checkbox",
            checked,
            disabled: paused,
            "aria-label": `選取角色 ${c.name}`,
            onChange: (e) => {
              if (e.target.checked) state.accountSelectedIds.add(id);
              else state.accountSelectedIds.delete(id);
              renderModal();
            },
          }),
        ]),
        createEl("td", {}, [
          createEl("div", { class: "rbs-row", style: "gap: 4px;" }, [
            createEl("strong", {}, [c.name]),
            isCurrent ? createEl("span", { class: "rbs-tag" }, ["編輯中"]) : null,
          ]),
          metaText ? createEl("div", { class: "rbs-dim" }, [metaText]) : null,
        ]),
        createEl("td", {}, [
          summary
            ? createEl("div", {}, [
                summary.mapLabel,
                summary.overrideCount ? createEl("div", { class: "rbs-dim" }, [`單圖覆寫 ${summary.overrideCount} 組・怪規 ${summary.monsterRuleCount} 條`]) : null,
              ])
            : createEl("span", { class: err ? "rbs-tag rbs-tag-danger" : "rbs-dim" }, [err || "讀取中…"]),
        ]),
        createEl("td", {}, [profileSelect]),
        createEl("td", { class: "rbs-dim" }, [profileSummaryText]),
        createEl("td", {}, [
          createEl("div", { class: "rbs-btn-group" }, [
            createEl("button", {
              type: "button",
              class: "xp-btn small",
              disabled: paused || !snap,
              onClick: () => {
                state.accountExpandedId = expanded ? "" : id;
                renderModal();
              },
            }, [expanded ? "收合" : "檢視"]),
            createEl("button", {
              type: "button",
              class: "xp-btn small",
              disabled: paused,
              onClick: () => switchToCharacterFromOverview(id, "current", "loot"),
            }, ["編輯"]),
          ]),
        ]),
      ]));

      if (expanded && snap) {
        const detailTargets = [
          { target: "current", name: "目前角色設定", active: !activeProfile, config: snap.config, isCurrentRow: true },
          ...profiles.map((p) => ({ target: `profile:${p.name}`, name: p.name, active: activeProfile === p.name, config: p.config, isCurrentRow: false })),
        ];
        tableRows.push(createEl("tr", { class: "rbs-char-detail-row" }, [
          createEl("td", { colSpan: 6 }, [
            createEl("div", { class: "rbs-char-detail-box" }, [
              createEl("div", { class: "rbs-dim" }, [`「${c.name}」所有配置明細（共 ${profiles.length} 份已存配置）：`]),
              createEl("table", { class: "rbs-mini-table" }, [
                createEl("thead", {}, [
                  createEl("tr", {}, [
                    createEl("th", {}, ["配置"]),
                    createEl("th", {}, ["地圖／輪替"]),
                    createEl("th", {}, ["掉落／怪物規則"]),
                    createEl("th", {}, ["操作"]),
                  ]),
                ]),
                createEl("tbody", {}, detailTargets.map((row) => {
                  const s = summarizeConfigForOverview(row.config, state.catalog);
                  const ruleText = `存倉 ${s.storageCount} / 賣出 ${s.sellCount} / 必撿 ${s.rareCount} / 優先 ${s.priorityCount} / 不撿 ${s.skipCount} / 怪規 ${s.monsterRuleCount}`;
                  return createEl("tr", {}, [
                    createEl("td", {}, [
                      createEl("span", { class: "rbs-row", style: "gap: 4px;" }, [
                        row.name,
                        row.active ? createEl("span", { class: "rbs-tag" }, [row.isCurrentRow ? "自訂使用中" : "已啟用"]) : null,
                      ]),
                    ]),
                    createEl("td", {}, [s.mapLabel]),
                    createEl("td", { class: "rbs-dim" }, [ruleText]),
                    createEl("td", {}, [
                      createEl("div", { class: "rbs-btn-group" }, [
                        !row.isCurrentRow ? createEl("button", {
                          type: "button",
                          class: "xp-btn small",
                          disabled: paused || row.active,
                          onClick: () => executeSingleCharacterProfileApply(id, row.name),
                        }, ["啟用"]) : null,
                        createEl("button", {
                          type: "button",
                          class: "xp-btn small",
                          disabled: paused,
                          onClick: () => switchToCharacterFromOverview(id, row.target, "loot"),
                        }, ["編輯"]),
                      ]),
                    ]),
                  ]);
                })),
              ]),
            ]),
          ]),
        ]));
      }
    }

    const overviewTable = createEl("div", { class: "xp-sunken rbs-table-scroll" }, [
      chars.length
        ? createEl("table", { class: "rbs-table" }, [
            createEl("thead", {}, [
              createEl("tr", {}, [
                createEl("th", { style: "width: 28px;" }, [headCheckbox]),
                createEl("th", {}, ["角色"]),
                createEl("th", {}, ["目前地圖／輪替"]),
                createEl("th", {}, ["啟用配置（即時切換）"]),
                createEl("th", {}, ["已存配置"]),
                createEl("th", { style: "width: 108px;" }, ["操作"]),
              ]),
            ]),
            createEl("tbody", {}, tableRows),
          ])
        : createEl("div", { class: "rbs-dim", style: "padding: 8px;" }, ["找不到同帳號角色。"]),
    ]);

    // Batch profile switch across checked characters
    const statsTargetIds = selectedIds.length ? selectedIds : allIds;
    const profileStats = collectAccountProfileStats(state.accountSnapshots, statsTargetIds);
    if (profileStats.length && !profileStats.some((s) => s.name === state.accountApplyProfileName)) {
      state.accountApplyProfileName = profileStats[0].name;
    } else if (!profileStats.length) {
      state.accountApplyProfileName = "";
    }

    const batchSwitchRow = createEl("div", { class: "rbs-row" }, [
      createEl("span", {}, ["批次切換啟用配置："]),
      createEl("select", {
        class: "xp-input",
        disabled: paused || !profileStats.length,
        "aria-label": "批次切換目標配置",
        onChange: (e) => { state.accountApplyProfileName = e.target.value; renderModal(); },
      }, profileStats.length
        ? profileStats.map((s) =>
            createEl("option", { value: s.name, selected: state.accountApplyProfileName === s.name }, [
              `${s.name}（${s.count}/${s.total} 隻有此配置）`,
            ])
          )
        : [createEl("option", { value: "" }, ["尚無可用配置"])]
      ),
      createEl("button", {
        type: "button",
        class: "xp-btn small",
        disabled: paused || !selectedIds.length || !state.accountApplyProfileName,
        onClick: executeBatchCharacterProfileApply,
      }, [`批次切換（${selectedIds.length} 隻）`]),
    ]);

    // Cross-character section sync from currently focused source config
    const sourceCharName = state.snapshot?.character?.name || "未選擇";
    const sourceTargetLabel = state.fullConfigTarget === "current"
      ? "目前角色設定"
      : `配置「${state.fullConfigTarget.slice("profile:".length)}」`;

    const presetButtons = [
      ["全選", LEAF_ITEMS.map((i) => i.id)],
      ["掉落物", ["items.autoStorage", "items.autoSell", "items.loot"]],
      ["怪物", ["map.monsters"]],
      ["地圖與巡迴", ["map.location"]],
      ["藥水與補給", ["recovery.hpPotion", "recovery.spPotion", "recovery.buffPotion", "recovery.cureItems", "recovery.recovery", "items.restock", "items.townBuy"]],
      ["清除", []],
    ];

    const scopeSelect = createEl("select", {
      class: "xp-input",
      disabled: paused,
      "aria-label": "跨角色同步目標範圍",
      onChange: (e) => {
        state.accountSyncScope = e.target.value;
        if (state.accountSyncScope === "named_profile" && !state.accountSyncProfileName) {
          state.accountSyncProfileName = state.fullConfigTarget.startsWith("profile:")
            ? state.fullConfigTarget.slice("profile:".length)
            : "01";
        }
        renderModal();
      },
    }, [
      createEl("option", { value: "current", selected: state.accountSyncScope === "current" }, ["套用到勾選角色的目前設定"]),
      createEl("option", { value: "current_and_all_profiles", selected: state.accountSyncScope === "current_and_all_profiles" }, ["套用到目前設定＋全部已存配置"]),
      createEl("option", { value: "all_profiles", selected: state.accountSyncScope === "all_profiles" }, ["只寫入勾選角色的全部已存配置"]),
      createEl("option", { value: "named_profile", selected: state.accountSyncScope === "named_profile" }, ["寫入／建立指定名稱配置"]),
    ]);

    const namedProfileInputs = state.accountSyncScope === "named_profile"
      ? [
          createEl("input", {
            type: "text",
            class: "xp-input",
            style: "width: 96px;",
            placeholder: "配置名稱，如 01",
            value: state.accountSyncProfileName,
            disabled: paused,
            "aria-label": "跨角色目標配置名稱",
            onInput: (e) => { state.accountSyncProfileName = e.target.value; },
          }),
          createEl("label", { class: "rbs-check" }, [
            createEl("input", {
              type: "checkbox",
              checked: state.accountSyncApplyAfterSave,
              disabled: paused,
              onChange: (e) => { state.accountSyncApplyAfterSave = e.target.checked; renderModal(); },
            }),
            "寫入後立即啟用",
          ]),
        ]
      : [];

    const syncGroup = createEl("fieldset", { class: "xp-group min-w-0 rbs-char-sync-box" }, [
      createEl("legend", { class: "legend" }, ["跨角色批次設定"]),
      batchSwitchRow,
      createEl("div", { class: "xp-sunken rbs-dim", style: "padding: 5px 8px;" }, [
        `同步來源：「${sourceCharName}」的${sourceTargetLabel}（可從上方角色下拉或左側配置清單切換來源）`,
      ]),
      createEl("div", { class: "rbs-row" }, [
        createEl("span", {}, [`同步區塊（已選 ${state.accountSyncLeaves.size} 項）：`]),
        ...presetButtons.map(([label, ids]) =>
          createEl("button", {
            type: "button",
            class: "xp-btn small",
            disabled: paused,
            onClick: () => {
              state.accountSyncLeaves = new Set(ids);
              renderModal();
            },
          }, [label])
        ),
      ]),
      createEl("details", { class: "rbs-config-advanced", "data-rbs-details": "account:sync-sections" }, [
        createEl("summary", { class: "rbs-dim" }, [`展開細選設定區塊（共 ${LEAF_ITEMS.length} 項，目前已選 ${state.accountSyncLeaves.size} 項）`]),
        createEl("div", { class: "xp-sunken rbs-scroll rbs-char-sync-sections", style: "margin-top: 4px;" }, SECTION_DEFS.map(renderAccountSyncSectionGroup)),
      ]),
      createEl("div", { class: "rbs-row" }, [
        createEl("span", {}, ["寫入範圍："]),
        scopeSelect,
        ...namedProfileInputs,
        createEl("label", { class: "rbs-check" }, [
          createEl("input", {
            type: "checkbox",
            checked: state.keepBackup,
            disabled: paused,
            onChange: (e) => { state.keepBackup = e.target.checked; },
          }),
          "保留各角色備份",
        ]),
      ]),
    ]);

    return createEl("div", { class: "rbs-table-panel" }, [
      overviewBar,
      overviewTable,
      syncGroup,
    ]);
  }

  const TOOL_TABS = [
    { id: "loot", label: "掉落物管理", render: renderLootTools, leaves: ["items.autoStorage", "items.autoSell", "items.loot", "map.location"] },
    { id: "monsters", label: "怪物控制", render: renderMonsterTools, leaves: ["map.monsters", "map.location"] },
    { id: "rotation", label: "巡迴", render: renderRotationTools, leaves: ["map.location"] },
    { id: "characters", label: "全角色", render: renderCharactersTools, leaves: [] },
  ];

  function selectToolTab(id) {
    if (state.busy || state.toolTab === id) return;
    state.toolTab = id;
    renderModal();
    backdropEl.querySelector("#rbs-tab-" + id)?.focus();
    if (id === "characters" && state.characters.some((c) => !state.accountSnapshots.has(String(c.id)))) {
      loadAccountSnapshots();
    }
  }

  function renderConfigTabs() {
    const selected = TOOL_TABS.find(({ id }) => id === state.toolTab) || TOOL_TABS[0];
    const tabs = createEl("div", { class: "rbs-tool-tabs", role: "tablist", "aria-label": "掛機設定" },
      TOOL_TABS.map(({ id, label }, index) => {
        const selected = state.toolTab === id;
        return createEl("button", {
          id: "rbs-tab-" + id,
          type: "button",
          class: "xp-btn",
          role: "tab",
          "aria-selected": String(selected),
          "aria-pressed": String(selected),
          "aria-controls": "rbs-tool-panel",
          tabIndex: selected ? 0 : -1,
          disabled: state.busy,
          onClick: () => selectToolTab(id),
          onKeydown: (event) => {
            const nextIndex = {
              ArrowLeft: (index + TOOL_TABS.length - 1) % TOOL_TABS.length,
              ArrowRight: (index + 1) % TOOL_TABS.length,
              Home: 0,
              End: TOOL_TABS.length - 1,
            }[event.key];
            if (typeof nextIndex !== "number") return;
            event.preventDefault();
            selectToolTab(TOOL_TABS[nextIndex].id);
          },
        }, [label]);
      })
    );
    return createEl("div", { class: "rbs-config-list" }, [
      tabs,
      createEl("section", {
        id: "rbs-tool-panel",
        class: "rbs-config-list",
        role: "tabpanel",
        "aria-labelledby": "rbs-tab-" + selected.id,
      }, [selected.render()]),
    ]);
  }

  function renderPrimaryAction() {
    const selected = TOOL_TABS.find(({ id }) => id === state.toolTab);
    const editingCurrent = state.fullConfigTarget === "current";
    const syncCount = state.saveTargetProfiles.size;
    const batch = state.batchOpen;
    const batchApply = batch && state.batchPanel === "batch";
    const multiCharSync = !batch && selected?.id === "characters";
    const rotationSave = !batch && !multiCharSync && (selected.id === "rotation" || state.rotationTargetEdits.size
      || getRotationMapIds(state.toolDraft).length > ROTATION_MAX_MAPS);
    const chained = rotationSave && getRotationMapIds(state.toolDraft).length > ROTATION_MAX_MAPS;
    const editLeaf = LEAF_BY_ID.get(state.editLeafId);
    const label = batchApply
      ? `套用到已選配置（${state.selectedProfiles.size} 份）`
      : multiCharSync
      ? `同步設定到已選角色（${state.accountSelectedIds.size} 隻）`
      : chained ? "儲存並啟用串接巡迴"
      : editingCurrent
      ? syncCount ? `套用到目前角色＋${syncCount} 份配置` : "套用到目前角色"
      : `儲存配置 ${state.fullConfigTarget.slice("profile:".length)}`;
    const saveLeafEdit = () => {
      if (editingCurrent) {
        state.draftConfig = cloneJson(state.fullConfigDraft);
        return saveDraftToCurrentAndProfiles(editLeaf ? [editLeaf.id] : []);
      }
      return executeFullConfigSave();
    };
    return createEl("button", {
      type: "button",
      class: "xp-btn primary",
      disabled: state.busy || state.accountLoading || !state.snapshot || (batchApply
        ? !state.selectedLeaves.size || !state.selectedProfiles.size
        : multiCharSync ? !state.toolDraft || !state.accountSelectedIds.size || !state.accountSyncLeaves.size
        : batch ? !state.fullConfigDraft || !editLeaf
        : !state.toolDraft),
      onClick: batchApply ? executeBatchApply
        : multiCharSync ? executeMultiCharacterSync
        : batch ? saveLeafEdit
        : rotationSave ? saveRotation
        : editingCurrent ? () => saveDraftToCurrentAndProfiles(selected.leaves)
        : executeFullConfigSave,
    }, [state.busy ? "處理中…" : label]);
  }

  function renderFullConfigEditor() {
    const profiles = state.snapshot?.profiles || [];
    const editingPaused = state.busy || !state.snapshot;
    const selected = profiles.find(({ name }) => state.fullConfigTarget === `profile:${name}`);
    const active = state.snapshot?.activeProfile;
    const targets = ["current", ...profiles.map(({ name }) => `profile:${name}`)];
    const selectTarget = (target) => {
      if (editingPaused) return;
      selectFullConfigTarget(target);
      backdropEl?.querySelector('.rbs-config-targets > [aria-selected="true"]')?.focus();
    };
    const targetRow = (target, label) => createEl("li", {
      role: "option",
      tabIndex: !editingPaused && state.fullConfigTarget === target ? 0 : -1,
      "aria-disabled": String(editingPaused),
      "aria-selected": String(state.fullConfigTarget === target),
      onClick: () => selectTarget(target),
      onKeyDown: (event) => {
        const index = targets.indexOf(target);
        const targetIndex = { ArrowUp: index - 1, ArrowDown: index + 1, Home: 0, End: targets.length - 1 }[event.key];
        if (typeof targetIndex !== "number") return;
        event.preventDefault();
        selectTarget(targets[Math.max(0, Math.min(targets.length - 1, targetIndex))]);
      },
    }, [label]);

    const sidebar = createEl("fieldset", { class: "xp-group min-w-0 rbs-config-sidebar" }, [
      createEl("legend", { class: "legend" }, ["配置清單"]),
      createEl("ul", { class: "rbs-scroll rbs-config-targets", role: "listbox", "aria-label": "選擇編輯配置" }, [
        targetRow("current", active ? "目前角色設定" : "目前角色設定（自訂）"),
        ...profiles.map(({ name }) => targetRow(`profile:${name}`, `${name}${active === name ? "（已啟用）" : ""}`)),
      ]),
      createEl("div", { class: "rbs-row" }, [
        createEl("button", {
          type: "button", class: "xp-btn small", disabled: editingPaused || !selected,
          onClick: () => executeFullConfigProfileAction("profileApply"),
        }, ["啟用"]),
        createEl("button", {
          type: "button", class: "xp-btn small", disabled: editingPaused,
          onClick: () => executeFullConfigProfileAction("profileSave"),
        }, ["新增"]),
        createEl("button", {
          type: "button", class: "xp-btn small", disabled: editingPaused || !selected,
          onClick: () => executeFullConfigProfileAction("profileDelete"),
        }, ["刪除"]),
      ]),
    ]);

    return createEl("div", { class: "rbs-config-layout" }, [
      sidebar,
      createEl("div", { class: "rbs-config-list" }, [
        createEl("div", { class: "xp-sunken rbs-dim", style: "padding: 6px 8px;" }, [
          !selected ? "編輯目前角色設定"
            : selected.name === active ? `編輯配置「${selected.name}」・儲存時同步更新角色設定`
            : `編輯配置「${selected.name}」`,
        ]),
        renderConfigTabs(),
      ]),
    ]);
  }

  // =========================================================================
  // Main Modal Render
  // =========================================================================

  function renderModal() {
    if (!backdropEl) return;
    const restoreToken = ++scrollRestoreToken;
    if (renderedView && !backdropEl.hidden) {
      scrollPositions.set(renderedView,
        [...backdropEl.querySelectorAll(".rbs-body, .rbs-scroll, .rbs-table-scroll")]
          .map((node) => ({ top: node.scrollTop, left: node.scrollLeft })));
    }
    backdropEl.hidden = !state.open;
    if (!state.open) return;
    const view = state.batchOpen ? `batch:${state.batchPanel}` : state.toolTab;
    const scrollState = scrollPositions.get(view) || [];

    const snap = state.snapshot;
    const backup = state.charId ? loadBackup(state.charId) : null;

    const charSelect = createEl(
      "select",
      {
        class: "xp-input",
        disabled: state.busy || !state.characters.length,
        onChange: (e) => {
          if (blockUnsavedConfig()) {
            e.target.value = state.charId;
            return;
          }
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
      createEl("button", { type: "button", class: "xp-btn small", disabled: state.busy, onClick: () => { if (!blockUnsavedConfig()) loadAllData(state.charId, true); } }, ["重新讀取"]),
    ]);

    const statusEl = createEl(
      "div",
      { class: `xp-sunken rbs-status${state.statusKind ? ` is-${state.statusKind}` : ""}`, role: "status" },
      [state.statusText]
    );

    const win = createEl("div", { class: state.batchOpen ? "xp-window rbs-win rbs-batch-win" : "xp-window rbs-win", role: "dialog", "aria-modal": "true", "aria-labelledby": "rbs-window-title", onClick: (e) => e.stopPropagation() }, [
      createEl("div", { class: "xp-title" }, [
        createEl("span", { "aria-hidden": "true" }, ["▣"]),
        createEl("span", { class: "caption", id: "rbs-window-title" }, [state.batchOpen ? "區塊配置／批次套用" : "掛機配置強化助手"]),
        createEl("button", {
          type: "button",
          class: "xp-title-btn close",
          "aria-label": "關閉",
          onClick: () => { if (!state.busy) { state.open = false; renderModal(); } },
        }, ["×"]),
      ]),
      createEl("div", { class: "rbs-body" }, [topBar, state.batchOpen ? renderBatchTools() : renderFullConfigEditor()]),
      statusEl,
      createEl("div", { class: "rbs-foot" }, [
        state.batchOpen ? createEl("button", {
          type: "button",
          class: "xp-btn",
          disabled: state.busy || !backup,
          title: backup ? `上次備份：${new Date(backup.savedAt).toLocaleString()}（${backup.profiles.map((p) => p.name).join("、")}）` : "尚無備份",
          onClick: executeRestoreBackup,
        }, [backup ? `還原上次套用（${backup.profiles.map((p) => p.name).join("、")}）` : "還原上次套用"]) : createEl("button", {
          type: "button", class: "xp-btn", disabled: state.busy || !snap,
          onClick: () => {
            if (blockUnsavedConfig()) return;
            state.triggerLabel = "";
            state.batchOpen = true;
            state.batchPanel = "edit";
            if (!LEAF_BY_ID.has(state.editLeafId)) state.editLeafId = LEAF_ITEMS[0]?.id || "";
            renderModal();
          },
        }, ["區塊配置…"]),
        createEl("div", { class: "rbs-row" }, [
          state.batchOpen && createEl("button", {
            type: "button", class: "xp-btn", disabled: state.busy,
            onClick: () => { state.batchOpen = false; renderModal(); },
          }, ["返回設定"]),
          createEl("button", { type: "button", class: "xp-btn", disabled: state.busy, onClick: () => { state.open = false; renderModal(); } }, ["關閉"]),
          renderPrimaryAction(),
        ]),
      ]),
    ]);

    const disclosureState = new Map(
      [...backdropEl.querySelectorAll("[data-rbs-details]")].map((node) => [node.getAttribute("data-rbs-details"), node.open])
    );
    for (const node of win.querySelectorAll("[data-rbs-details]")) {
      const key = node.getAttribute("data-rbs-details");
      if (disclosureState.has(key)) node.open = disclosureState.get(key);
    }
    backdropEl.replaceChildren(win);
    renderedView = view;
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
  // Native DOM Injection inside AutoConfigPanel
  // =========================================================================

  function embedIntoGameDom() {
    const toolbar = findNativeApplyButton()?.parentElement;
    if (toolbar && !toolbar.querySelector('[data-rbs-embed="toolbar"]')) {
      const resetBtn = [...toolbar.querySelectorAll("button.xp-btn")].find(
        (button) => button.textContent?.trim() === "還原"
      );
      if (resetBtn) {
        resetBtn.insertAdjacentElement("afterend", createEl("button", {
          type: "button",
          class: "xp-btn",
          "data-rbs-embed": "toolbar",
          onClick: () => openModal(),
        }, ["掛機配置強化助手…"]));
      }
    }

    for (const legend of document.querySelectorAll("fieldset.xp-group > legend.legend")) {
      if (legend.querySelector('[data-rbs-embed="section"]')) continue;
      const entry = resolveLegendEntry(legend.textContent);
      if (!entry) continue;
      const cleanTitle = String(legend.textContent || "").replace(/^[▶▼]\s*/, "").trim();
      if (entry.quickTab === "loot") {
        legend.appendChild(createEl("button", {
          type: "button",
          class: "rbs-legend-link",
          "data-rbs-embed": "section-quick",
          onClick: (event) => { event.preventDefault(); event.stopPropagation(); openModal({ shortcut: "loot" }); },
        }, ["[強化掉落物管理]"]));
      } else if (entry.quickTab === "monsters") {
        legend.appendChild(createEl("button", {
          type: "button",
          class: "rbs-legend-link",
          "data-rbs-embed": "section-quick",
          onClick: (event) => { event.preventDefault(); event.stopPropagation(); openModal({ shortcut: "monsters" }); },
        }, ["[強化怪物控制]"]));
      } else if (entry.quickTab === "rotation") {
        legend.appendChild(createEl("button", {
          type: "button",
          class: "rbs-legend-link",
          "data-rbs-embed": "section-quick",
          onClick: (event) => { event.preventDefault(); event.stopPropagation(); openModal({ shortcut: "rotation" }); },
        }, ["[強化地圖巡迴]"]));
      }
      legend.appendChild(createEl("button", {
        type: "button",
        class: "rbs-legend-link",
        "data-rbs-embed": "section",
        onClick: (event) => {
          event.preventDefault();
          event.stopPropagation();
          openModal({ shortcut: "batch", batchPanel: "batch", preselectLeaves: entry.leaves, triggerLabel: cleanTitle });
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
      FULL_CONFIG_SCHEMA,
      fullConfigDefault,
      appendFullConfigListItem,
      removeFullConfigListItem,
      moveFullConfigListItem,
      LEAF_ITEMS,
      mergeSelectedKeys,
      resolveConfigTarget,
      mergeConfigChanges,
      buildFullConfigSaveCommands,
      detectChangedLeafIds,
      compareProfileName,
      resolveLegendLeaves,
      applyBulkLootAction,
      removeOffMapPickup,
      upsertMonsterRule,
      ensureSingleMapOverride,
      cleanupEmptyMapOverrides,
      getDropsForMaps,
      applyRotationRarePickup,
      compareVersions,
      normalizeRotationMinutes,
      ensureMapRotation,
      normalizeRotationMapEntry,
      getRotationMapIds,
      syncLockMapFromRotation,
      ROTATION_MAX_MAPS,
      getRotationSegments,
      applyRotationTargets,
      buildRotationChain,
      summarizeConfigForOverview,
      collectAccountProfileStats,
      buildMultiCharacterSyncPlan,
    };
    return;
  }

  if (document.body) mount();
  else window.addEventListener("DOMContentLoaded", mount, { once: true });
})();
