import { createTowerConfigEditor, normalizeTowerSettingsSchema } from "./tower-config-editor.js?v=20261210-rec35";
import { buildTowerAiMarkdown, buildTowerFloorAiMarkdown, buildTowerAiJson } from "./tower-ai-report.js?v=20261210-rec35";
import { listTowerRunHistory, saveTowerRunHistory, clearTowerRunHistory, compareTowerRuns } from "./tower-history.js?v=20261210-rec35";

const TOWER_PARTY_STORAGE_KEY = "ro-idle-dps-tower-party-v1";
const TOWER_OPTS_STORAGE_KEY = "ro-idle-dps-tower-opts-v1";
const MAX_PARTY_SIZE = 12;

const STANDARD_12P_LINEUP = [
  "paladin",
  "high_priest", "high_priest",
  "clown", "gypsy",
  "sniper", "sniper", "sniper", "sniper",
  "high_wizard",
  "whitesmith",
  "assassin_cross",
];

function safeSetStorage(key, valueStr) {
  try {
    const prev = localStorage.getItem(key);
    if (prev !== null) {
      try { localStorage.setItem(`${key}-backup`, prev); } catch {}
    }
    localStorage.setItem(key, valueStr);
    return true;
  } catch {
    return false;
  }
}

const ELEMENT_ZH = {
  neutral: "無", water: "水", earth: "地", fire: "火", wind: "風",
  poison: "毒", holy: "聖", dark: "暗", ghost: "念", undead: "不死",
};
const RACE_ZH = {
  formless: "無形", undead: "不死", brute: "動物", plant: "植物", insect: "昆蟲",
  fish: "魚貝", demon: "惡魔", demihuman: "人形", angel: "天使", dragon: "龍族",
};
const SIZE_ZH = { small: "小", medium: "中", large: "大" };

const PURE_SUPPORT_JOBS = new Set([
  "acolyte", "priest", "high_priest", "bard", "clown", "dancer", "gypsy",
]);

const RANGED_AMMO_JOBS = new Set([
  "archer", "archer_high", "hunter", "sniper", "bard", "clown", "dancer", "gypsy",
]);

const REVIVE_METHOD_ZH = {
  "combat-resurrection": "戰鬥復活術",
  "door-resurrection": "門後復活術",
  "door-leaf": "門後天地樹葉子",
  "segment-reset": "分段檢查點回歸",
  "unrevived": "未能復活",
};

const TOWER_PRESET_TEMPLATES = [
  {
    key: "high_priest",
    label: "神官（補血／復活／天賜加速霸邪）",
    name: "神官隊友",
    job: "high_priest",
    stats: { str: 20, agi: 1, vit: 90, int: 99, dex: 75, luk: 1 },
    skills: {
      AL_HEAL: 10, AL_BLESSING: 10, AL_INCAGI: 10, AL_ANGELUS: 10,
      PR_MAGNIFICAT: 5, PR_IMPOSITIO: 5, PR_KYRIE: 10, PR_GLORIA: 5,
      PR_SUFFRAGIUM: 3, PR_SANCTUARY: 7, ALL_RESURRECTION: 4,
      HP_ASSUMPTIO: 5, HP_MEDITATIO: 10,
    },
    equip: [
      { slot: "weapon", id: 1617, refine: 7 },
      { slot: "shield", id: 2115, refine: 7 },
      { slot: "armor", id: 2357, refine: 7 },
      { slot: "garment", id: 2524, refine: 7 },
      { slot: "shoes", id: 2421, refine: 7 },
    ],
    supplies: {
      hpPotionId: 547, hpPotionQty: 60, hpBelow: 55,
      spPotionId: 505, spPotionQty: 40, spBelow: 25,
      blueGemQty: 60, yggLeafQty: 5, autoResurrect: true,
      partyAssist: false, partySupport: true, bossFirst: true, skillOnly: false,
    },
  },
  {
    key: "paladin",
    label: "聖殿十字軍（坦／犧牲／防禦）",
    name: "十字軍坦",
    job: "paladin",
    stats: { str: 60, agi: 1, vit: 99, int: 40, dex: 75, luk: 1 },
    skills: {
      SM_RECOVERY: 10, SM_PROVOKE: 10, SM_ENDURE: 10,
      CR_AUTOGUARD: 10, CR_DEFENDER: 5, CR_REFLECTSHIELD: 10,
      CR_DEVOTION: 5, CR_HOLYCROSS: 10, CR_TRUST: 10,
      PA_SHIELDCHAIN: 5,
    },
    equip: [
      { slot: "weapon", id: 1405, refine: 7 },
      { slot: "shield", id: 2115, refine: 7 },
      { slot: "armor", id: 2357, refine: 7 },
      { slot: "garment", id: 2524, refine: 7 },
      { slot: "shoes", id: 2421, refine: 7 },
    ],
    supplies: {
      hpPotionId: 547, hpPotionQty: 120, hpBelow: 65,
      spPotionId: 505, spPotionQty: 40, spBelow: 20,
      blueGemQty: 0, yggLeafQty: 5, autoResurrect: false,
      partyAssist: true, partySupport: true, bossFirst: true, skillOnly: false,
    },
  },
  {
    key: "clown",
    label: "搞笑藝人（布萊奇之詩）",
    name: "布萊奇詩人",
    job: "clown",
    stats: { str: 10, agi: 50, vit: 70, int: 99, dex: 90, luk: 1 },
    skills: {
      AC_OWL: 10, AC_VULTURE: 10, AC_CONCENTRATION: 10,
      BA_MUSICALLESSON: 10, BA_POEMBRAGI: 10, BA_APPLEIDUN: 10,
      CG_ARROWVULCAN: 10,
    },
    equip: [
      { slot: "weapon", id: 1905, refine: 7 },
      { slot: "armor", id: 2357, refine: 7 },
      { slot: "garment", id: 2524, refine: 7 },
      { slot: "shoes", id: 2421, refine: 7 },
    ],
    ammoItemId: 1751,
    supplies: {
      hpPotionId: 547, hpPotionQty: 50, hpBelow: 55,
      spPotionId: 505, spPotionQty: 40, spBelow: 25,
      blueGemQty: 0, yggLeafQty: 5, ammoQty: 3000, autoResurrect: false,
      partyAssist: false, partySupport: true, bossFirst: true, skillOnly: false,
    },
  },
  {
    key: "gypsy",
    label: "冷豔舞姬（為您服務 SP 歌）",
    name: "服務舞姬",
    job: "gypsy",
    stats: { str: 10, agi: 50, vit: 70, int: 99, dex: 90, luk: 1 },
    skills: {
      AC_OWL: 10, AC_VULTURE: 10, AC_CONCENTRATION: 10,
      DC_DANCINGLESSON: 10, DC_SERVICEFORYOU: 10, DC_FORTUNEKISS: 10,
      CG_ARROWVULCAN: 10,
    },
    equip: [
      { slot: "weapon", id: 1962, refine: 7 },
      { slot: "armor", id: 2357, refine: 7 },
      { slot: "garment", id: 2524, refine: 7 },
      { slot: "shoes", id: 2421, refine: 7 },
    ],
    ammoItemId: 1751,
    supplies: {
      hpPotionId: 547, hpPotionQty: 50, hpBelow: 55,
      spPotionId: 505, spPotionQty: 40, spBelow: 25,
      blueGemQty: 0, yggLeafQty: 5, ammoQty: 3000, autoResurrect: false,
      partyAssist: false, partySupport: true, bossFirst: true, skillOnly: false,
    },
  },
  {
    key: "sniper",
    label: "神射手（二連矢遠程輸出）",
    name: "神射手輸出",
    job: "sniper",
    stats: { str: 10, agi: 99, vit: 40, int: 20, dex: 99, luk: 1 },
    skills: {
      AC_OWL: 10, AC_VULTURE: 10, AC_CONCENTRATION: 10, AC_DOUBLE: 10,
      HT_BLITZBEAT: 5, HT_STEELCROW: 10,
      SN_SIGHT: 10, SN_WINDWALK: 10, SN_SHARPSHOOTING: 5,
    },
    equip: [
      { slot: "weapon", id: 1720, refine: 7 },
      { slot: "armor", id: 2357, refine: 7 },
      { slot: "garment", id: 2524, refine: 7 },
      { slot: "shoes", id: 2421, refine: 7 },
    ],
    ammoItemId: 1751,
    supplies: {
      hpPotionId: 547, hpPotionQty: 60, hpBelow: 55,
      spPotionId: 505, spPotionQty: 40, spBelow: 20,
      blueGemQty: 0, yggLeafQty: 3, ammoQty: 5000, autoResurrect: false,
      partyAssist: true, partySupport: true, bossFirst: true, skillOnly: false,
    },
  },
  {
    key: "whitesmith",
    label: "神工匠（手推車終結技＋工匠Buff）",
    name: "神工匠輸出",
    job: "whitesmith",
    stats: { str: 99, agi: 75, vit: 65, int: 10, dex: 55, luk: 1 },
    skills: {
      MC_PUSHCART: 10, MC_MAMMONITE: 10,
      BS_HILT: 1, BS_WEAPONRESEARCH: 10, BS_ADRENALINE: 5,
      BS_WEAPONPERFECT: 5, BS_OVERTHRUST: 5, BS_MAXIMIZE: 5,
      WS_OVERTHRUSTMAX: 5, WS_CARTBOOST: 1, WS_CARTTERMINATION: 10, WS_MELTDOWN: 10,
    },
    equip: [
      { slot: "weapon", id: 1304, refine: 7 },
      { slot: "shield", id: 2115, refine: 7 },
      { slot: "armor", id: 2357, refine: 7 },
      { slot: "garment", id: 2524, refine: 7 },
      { slot: "shoes", id: 2421, refine: 7 },
    ],
    supplies: {
      hpPotionId: 547, hpPotionQty: 100, hpBelow: 60,
      spPotionId: 505, spPotionQty: 40, spBelow: 20,
      blueGemQty: 0, yggLeafQty: 5, autoResurrect: false,
      partyAssist: true, partySupport: true, bossFirst: true, skillOnly: false,
    },
  },
  {
    key: "high_wizard",
    label: "超魔導師（暴風雪控場／魔增輸出）",
    name: "超魔導師",
    job: "high_wizard",
    stats: { str: 1, agi: 1, vit: 65, int: 99, dex: 99, luk: 1 },
    skills: {
      MG_SRECOVERY: 10, MG_COLDBOLT: 10, MG_FIREBOLT: 10, MG_LIGHTNINGBOLT: 10,
      MG_ENERGYCOAT: 1, WZ_STORMGUST: 10, WZ_VERMILION: 10, WZ_JUPITEL: 10,
      WZ_METEOR: 10, HW_MAGICPOWER: 10, HW_NAPALMVULCAN: 5,
    },
    equip: [
      { slot: "weapon", id: 1617, refine: 7 },
      { slot: "shield", id: 2115, refine: 7 },
      { slot: "armor", id: 2357, refine: 7 },
      { slot: "garment", id: 2524, refine: 7 },
      { slot: "shoes", id: 2421, refine: 7 },
    ],
    supplies: {
      hpPotionId: 547, hpPotionQty: 50, hpBelow: 55,
      spPotionId: 505, spPotionQty: 40, spBelow: 25,
      blueGemQty: 0, yggLeafQty: 3, autoResurrect: false,
      partyAssist: true, partySupport: true, bossFirst: true, skillOnly: false,
    },
  },
  {
    key: "assassin_cross",
    label: "十字刺客（致命塗毒＋音速投擲）",
    name: "十字刺客",
    job: "assassin_cross",
    stats: { str: 99, agi: 85, vit: 50, int: 1, dex: 60, luk: 1 },
    skills: {
      TF_DOUBLE: 10, TF_MISS: 10,
      AS_KATAR: 10, AS_SONICBLOW: 10, AS_SONICACCEL: 1,
      ASC_KATAR: 5, ASC_EDP: 5, ASC_BREAKER: 10, ASC_METEORASSAULT: 10,
    },
    equip: [
      { slot: "weapon", id: 1253, refine: 7 },
      { slot: "armor", id: 2357, refine: 7 },
      { slot: "garment", id: 2524, refine: 7 },
      { slot: "shoes", id: 2421, refine: 7 },
    ],
    supplies: {
      hpPotionId: 547, hpPotionQty: 90, hpBelow: 60,
      spPotionId: 505, spPotionQty: 40, spBelow: 20,
      blueGemQty: 0, yggLeafQty: 3, autoResurrect: false,
      partyAssist: true, partySupport: true, bossFirst: true, skillOnly: false,
    },
  },
];

function uid() {
  return `tm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function fmtNum(n) {
  return Math.round(Number(n) || 0).toLocaleString("zh-TW");
}

function fmtTime(ms) {
  const sec = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m >= 60
    ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) node.setAttribute(k, "");
    else node.setAttribute(k, String(v));
  }
  for (const child of Array.isArray(children) ? children : [children]) {
    if (child == null || child === false) continue;
    node.append(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

function defaultSuppliesForJob(job, snapshot) {
  const isSupport = PURE_SUPPORT_JOBS.has(job);
  const hasRes = (snapshot?.character?.skills?.ALL_RESURRECTION ?? 0) > 0;
  const isRanged = RANGED_AMMO_JOBS.has(job);
  const equippedUids = new Set(Object.values(snapshot?.equipment || {}).filter(v => v != null));
  const hasOwnBagItems = (snapshot?.inventory || []).some(it => !equippedUids.has(it.uid) && it.qty > 0);
  if (hasOwnBagItems) {
    // Imported character already carries their own real backpack: do not dump extra weight by default
    return {
      hpPotionId: 0,
      hpPotionQty: 0,
      hpBelow: 55,
      spPotionId: 0,
      spPotionQty: 0,
      spBelow: 20,
      blueGemQty: 0,
      yggLeafQty: 0,
      ammoQty: 0,
      autoResurrect: hasRes,
      partyAssist: !isSupport,
      partySupport: true,
      bossFirst: true,
      skillOnly: false,
    };
  }
  return {
    hpPotionId: 547,
    hpPotionQty: isSupport ? 40 : 50,
    hpBelow: 55,
    spPotionId: 505,
    spPotionQty: 25,
    spBelow: 20,
    blueGemQty: hasRes ? 40 : 0,
    yggLeafQty: 3,
    ammoQty: isRanged ? 1500 : 0,
    autoResurrect: hasRes,
    partyAssist: !isSupport,
    partySupport: true,
    bossFirst: true,
    skillOnly: false,
  };
}

export function createTowerController(ctx) {
  let towerInfo = null;
  let towerCatalogPromise = null;
  let party = loadParty();
  let editingMemberId = null;
  let running = false;
  let lastResult = null;
  let selectedTrialIdx = 0;
  let floorFilter = "all"; // all | boss | issues
  let selectedLogFloor = null;
  let logKindFilter = "all"; // all | key | player | incoming | support | equip
  let logActorFilter = "";
  let logSearchText = "";
  let logPage = 0;
  let logShowAll = false;
  const LOG_PAGE_SIZE = 150;
  let expandedMembers = new Set();
  let aiPreviewOpen = false;
  let runHistory = [];
  let compareRunAId = "";
  let compareRunBId = "";

  const configEditor = createTowerConfigEditor({
    $: ctx.$,
    getBuilderInfo: ctx.getBuilderInfo,
    getJobName: jobName,
    ensureEquipmentCatalog: ctx.ensureEquipmentCatalog,
    getItemName: ctx.getItemName,
    getItemDef: ctx.getItemDef,
    getCardName: ctx.getCardName,
    getSlotGearMemory: ctx.getSlotGearMemory,
    getSavedGearLoadouts: ctx.getSavedGearLoadouts,
    recordSlotGear: ctx.recordSlotGear,
    getTowerInfo: () => towerInfo,
    getParty: () => party,
    getMember: id => party.find(m => m.id === id) || null,
    suggestSettings: snap => ctx.callEngine("suggestTowerSettings", { snapshot: snap, partySize: Math.max(1, party.length) }),
    copyFromIdle: snap => ctx.callEngine("copyTowerFromIdle", { snapshot: snap }),
    setStatus: setTowerStatus,
    saveMemberTowerSettings: (memberId, nextSettings, nextSupplies) => {
      const m = party.find(x => x.id === memberId);
      if (!m) return;
      m.towerSettings = nextSettings;
      m.mode = "tower";
      if (nextSupplies) m.supplies = { ...(m.supplies || {}), ...nextSupplies };
      saveParty();
      renderParty();
      setTowerStatus(
        `已儲存「${m.name}」的專屬終結塔掛機設定（${nextSettings.skills?.length ?? 0} 條技能、${nextSettings.equipRules?.length ?? 0} 條換裝／換箭）。`,
        "ok",
      );
    },
  });

  function normalizeMemberTowerProfile(m) {
    if (!m || !m.towerSettings) return m;
    const { settings } = normalizeTowerSettingsSchema(m.towerSettings, towerInfo?.defaultLootItems || []);
    m.towerSettings = settings;
    return m;
  }

  function loadParty() {
    const tryParse = key => {
      try {
        const raw = JSON.parse(localStorage.getItem(key) || "[]");
        if (Array.isArray(raw)) {
          return raw
            .filter(m => m && m.id && m.snapshot?.character)
            .slice(0, MAX_PARTY_SIZE)
            .map(m => normalizeMemberTowerProfile(m));
        }
      } catch {}
      return null;
    };
    return tryParse(TOWER_PARTY_STORAGE_KEY) || tryParse(`${TOWER_PARTY_STORAGE_KEY}-backup`) || [];
  }

  function saveParty() {
    safeSetStorage(TOWER_PARTY_STORAGE_KEY, JSON.stringify(party.slice(0, MAX_PARTY_SIZE)));
  }

  function importPartyDocuments(documents, rawBackupText = null) {
    if (running) throw new Error("請等模擬結束再匯入隊伍。");
    const entries = documents.flatMap(doc => {
      if (Array.isArray(doc)) return doc;
      if (Array.isArray(doc?.party)) return doc.party;
      return [doc];
    });
    if (entries.length < 1 || entries.length > MAX_PARTY_SIZE) {
      throw new Error(`匯入隊伍須包含 1～${MAX_PARTY_SIZE} 名角色，目前有 ${entries.length} 名。`);
    }

    const ids = new Set();
    const filledSummary = [];
    const imported = entries.map((entry, index) => {
      if (!entry || typeof entry !== "object") {
        throw new Error(`第 ${index + 1} 名角色資料格式錯誤（必須是 JSON 物件）。`);
      }
      const snapshot = entry?.snapshot ?? entry;
      const ch = snapshot?.character;
      const missingFields = [];
      if (!ch || typeof ch !== "object") missingFields.push("character");
      else {
        if (typeof ch.job !== "string" || !ch.job) missingFields.push("character.job");
        if (!ch.stats || typeof ch.stats !== "object") missingFields.push("character.stats");
      }
      if (snapshot?.inventory != null && !Array.isArray(snapshot.inventory)) {
        missingFields.push("inventory（須為陣列）");
      }
      if (missingFields.length) {
        throw new Error(`第 ${index + 1} 名角色欄位錯誤或缺少：${missingFields.join("、")}。現有隊伍未被覆蓋。`);
      }
      let id = typeof entry.id === "string" && entry.id.trim() ? entry.id : uid();
      while (ids.has(id)) id = uid();
      ids.add(id);
      const rawTs = entry.towerSettings ?? snapshot.towerSettings ?? null;
      let towerSettings = null;
      if (rawTs) {
        const { settings: norm, filledFields, errors } = normalizeTowerSettingsSchema(rawTs, towerInfo?.defaultLootItems || []);
        if (errors.length) {
          throw new Error(`第 ${index + 1} 名角色的 towerSettings 欄位錯誤：${errors.slice(0, 3).join("；")}。現有隊伍未被覆蓋。`);
        }
        towerSettings = norm;
        if (filledFields.length) filledSummary.push(`#${index + 1} 補齊 ${filledFields.join("/")}`);
      }
      const scenario = { ...(entry.scenario ?? {}) };
      if (entry.equipOverrides && !scenario.equipOverrides) scenario.equipOverrides = entry.equipOverrides;
      const mode = ["tower", "idle", "auto"].includes(entry.mode) ? entry.mode
        : towerSettings ? "tower" : snapshot.config?.skills?.length ? "idle" : "auto";
      const name = [entry.name, entry.label, ch.name].find(value => typeof value === "string" && value.trim());
      const sup = { ...defaultSuppliesForJob(ch.job, snapshot), ...(entry.supplies || {}) };
      if (mode === "tower" && towerSettings) {
        sup.hpPotionId = towerSettings.hpPotion?.enabled ? (towerSettings.hpPotion.items?.[0] ?? 0) : 0;
        sup.hpBelow = towerSettings.hpPotion?.belowPercent ?? sup.hpBelow;
        sup.spPotionId = towerSettings.spPotion?.enabled ? (towerSettings.spPotion.items?.[0] ?? 0) : 0;
        sup.spBelow = towerSettings.spPotion?.belowPercent ?? sup.spBelow;
        sup.bossFirst = towerSettings.bossFirst !== false;
        sup.partyAssist = towerSettings.partyAssist !== false;
        sup.partySupport = towerSettings.partySupport !== false;
        sup.skillOnly = Boolean(towerSettings.skillOnly);
      }
      return {
        id,
        name: name ?? `隊員 ${index + 1}`,
        snapshot,
        scenario,
        towerSettings,
        mode,
        mainSkill: entry.mainSkill ?? null,
        supplies: sup,
      };
    });

    if (party.length && !confirm(`要用匯入的 ${imported.length} 人取代目前的 ${party.length} 人隊伍嗎？`)) return false;
    if (rawBackupText) {
      try { localStorage.setItem(`${TOWER_PARTY_STORAGE_KEY}.bak`, rawBackupText); } catch {}
    }
    if (!safeSetStorage(TOWER_PARTY_STORAGE_KEY, JSON.stringify(imported))) {
      throw new Error("無法儲存匯入的隊伍，請確認瀏覽器儲存空間。現有隊伍未被覆蓋。");
    }
    party = imported;
    editingMemberId = null;
    configEditor.close();
    expandedMembers.clear();
    lastResult = null;
    selectedTrialIdx = 0;
    selectedLogFloor = null;
    logActorFilter = "";
    aiPreviewOpen = false;
    renderEditingBanner();
    renderParty();
    renderResults();
    const fillNote = filledSummary.length ? `（已自動補齊預設欄位：${filledSummary.slice(0, 3).join("；")}${filledSummary.length > 3 ? "…" : ""}）` : "";
    setTowerStatus(`已匯入 ${party.length} 名角色的終結塔配置${fillNote}。`, "ok");
    return true;
  }

  function parsePartyJson(text, label) {
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`${label}不是有效的 JSON。`);
    }
  }

  function loadOpts() {
    try {
      return JSON.parse(localStorage.getItem(TOWER_OPTS_STORAGE_KEY) || "{}") || {};
    } catch { return {}; }
  }

  function validateSimOpts() {
    const startRaw = ctx.$("tower-start-floor")?.value?.trim() ?? "";
    const endRaw = ctx.$("tower-end-floor")?.value?.trim() ?? "";
    const minAliveRaw = ctx.$("tower-min-alive")?.value?.trim() ?? "";
    const trialsRaw = ctx.$("tower-trials")?.value?.trim() ?? "1";
    const startFloor = Number(startRaw);
    const endFloor = Number(endRaw);
    const minAlive = Number(minAliveRaw);
    const trials = Number(trialsRaw);

    const errs = [];
    if (!startRaw || !Number.isInteger(startFloor) || startFloor < 1 || startFloor > 101) {
      errs.push("起點樓層須為 1～101 的整數");
    }
    if (!endRaw || !Number.isInteger(endFloor) || endFloor < 1 || endFloor > 101) {
      errs.push("終點樓層須為 1～101 的整數");
    }
    if (Number.isInteger(startFloor) && Number.isInteger(endFloor) && startFloor >= 1 && endFloor <= 101 && startFloor > endFloor) {
      errs.push(`起點樓層（${startFloor}F）不可大於終點樓層（${endFloor}F）`);
    }
    if (!minAliveRaw || !Number.isInteger(minAlive) || minAlive < 1 || minAlive > MAX_PARTY_SIZE) {
      errs.push(`撤退人數門檻須為 1～${MAX_PARTY_SIZE} 的整數`);
    } else if (party.length > 0 && minAlive > party.length) {
      errs.push(`撤退人數門檻（${minAlive} 人）不可超過目前隊伍人數（${party.length} 人）`);
    }
    if (!Number.isInteger(trials) || trials < 1 || trials > 20) {
      errs.push("模擬輪數須為 1～20 的整數");
    }

    const errBox = ctx.$("tower-opts-error");
    if (errBox) {
      errBox.textContent = errs.join("；");
      errBox.hidden = errs.length === 0;
    }
    const runBtn = ctx.$("tower-run");
    if (runBtn && !running) {
      runBtn.disabled = errs.length > 0;
    }
    const startEl = ctx.$("tower-start-floor");
    const endEl = ctx.$("tower-end-floor");
    const minEl = ctx.$("tower-min-alive");
    startEl?.setAttribute("aria-invalid", errs.some(e => e.includes("起點")) ? "true" : "false");
    endEl?.setAttribute("aria-invalid", errs.some(e => e.includes("終點")) ? "true" : "false");
    minEl?.setAttribute("aria-invalid", errs.some(e => e.includes("撤退")) ? "true" : "false");

    const infiniteSupplies = Boolean(ctx.$("tower-infinite-supplies")?.checked);
    const refillSel = ctx.$("tower-refill-floors");
    if (refillSel) refillSel.disabled = infiniteSupplies;
    const refillEveryNFloors = infiniteSupplies ? 0 : Math.max(0, Math.min(50, Number(refillSel?.value) || 0));
    const floor100Thorns = Boolean(ctx.$("tower-f100-thorns")?.checked);
    const logMode = ctx.$("tower-log-mode")?.value || "standard";
    const opts = { startFloor, endFloor, trials, minAlive, infiniteSupplies, refillEveryNFloors, floor100Thorns, logMode };
    renderPreflightChecks(opts, errs.length === 0);
    return {
      ok: errs.length === 0,
      errors: errs,
      opts,
    };
  }

  function openMemberSettingsById(memberId, expandCardOnly = false) {
    const m = party.find(x => x.id === memberId);
    if (!m) return;
    if (expandCardOnly) {
      expandedMembers.add(m.id);
      renderParty();
      ctx.$("tower-party-list")?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
    } else {
      configEditor.open(m).then(() => renderParty());
    }
  }

  function renderPreflightChecks(opts, optsValid) {
    const host = ctx.$("tower-preflight");
    if (!host) return;
    if (!party.length || !optsValid) {
      host.hidden = true;
      host.replaceChildren();
      return;
    }
    const items = [];
    const { startFloor, endFloor, infiniteSupplies, refillEveryNFloors } = opts;
    const inRange = fl => startFloor <= fl && endFloor >= fl;

    const GROUND_SKILLS = new Set([
      "WZ_STORMGUST", "WZ_METEOR", "WZ_VERMILION", "WZ_QUAGMIRE",
      "PR_SANCTUARY", "MG_SAFETYWALL", "AL_PNEUMA", "AM_DEMONSTRATION", "HW_GANBANTEIN",
    ]);

    const memberAmmoId = m => {
      if (m.scenario?.ammoItemId) return Number(m.scenario.ammoItemId);
      const ammoUid = m.snapshot?.equipment?.ammo;
      if (ammoUid != null) {
        const st = (m.snapshot?.inventory || []).find(i => i.uid === ammoUid);
        if (st?.itemId) return Number(st.itemId);
      }
      return 0;
    };
    const activeSkillsOf = m => {
      if (m.mode === "tower" && Array.isArray(m.towerSettings?.skills)) {
        return m.towerSettings.skills.filter(s => s.enabled !== false).map(s => s.skill);
      }
      return Object.entries(m.snapshot?.character?.skills || {}).filter(([, lv]) => lv > 0).map(([id]) => id);
    };
    const equipRulesOf = m => (m.mode === "tower" && Array.isArray(m.towerSettings?.equipRules)
      ? m.towerSettings.equipRules.filter(r => r.enabled !== false)
      : []);

    // 1. 96F Holy 4 + Silver Arrow (1751)
    if (inRange(96)) {
      for (const m of party) {
        const job = m.snapshot?.character?.job || "";
        if (!RANGED_AMMO_JOBS.has(job)) continue;
        const ammoId = memberAmmoId(m);
        const rules = equipRulesOf(m);
        const switchesAwayHolyOr96 = rules.some(r => {
          const newAmmo = Number(r.ammoId || 0);
          if (!newAmmo || newAmmo === 1751) return false;
          const hasHoly = (r.elements || []).includes("holy") || (r.cond?.elements || []).includes("holy");
          const has96 = (r.cond?.floors || []).some(([a, b]) => a <= 96 && b >= 96);
          return hasHoly || has96;
        });
        if (ammoId === 1751 && !switchesAwayHolyOr96) {
          items.push({
            tone: "danger",
            text: `96F 含聖 4 怪，「${m.name}」使用銀箭矢（聖屬性）將造成 0 傷害，建議加 96F／聖屬性換箭規則改用鋼鐵箭或無形箭。`,
            memberId: m.id,
          });
        }
      }
    }

    // 2. 85F Ifrit Land Protector vs ground/place skills
    if (inRange(85)) {
      const groundUsers = [];
      for (const m of party) {
        const used = activeSkillsOf(m).filter(id => GROUND_SKILLS.has(id));
        if (used.length) groundUsers.push(`${m.name}`);
      }
      if (groundUsers.length) {
        items.push({
          tone: "warn",
          text: `85F 伊夫利特會施放「地元素領域」，地面型技能（暴風雪／隕石／光耀／暗壁／光壁等）可能失效（涉及：${groundUsers.slice(0, 4).join("、")}${groundUsers.length > 4 ? "…" : ""}）。`,
        });
      }
    }

    // 3. Non-ranged jobs carrying arrows / ammoId equipRules
    for (const m of party) {
      const job = m.snapshot?.character?.job || "";
      if (RANGED_AMMO_JOBS.has(job)) continue;
      const hasAmmoQty = (m.supplies?.ammoQty ?? 0) > 0;
      const hasAmmoRule = equipRulesOf(m).some(r => r.ammoId != null || r.ammo != null);
      if (hasAmmoQty || hasAmmoRule) {
        items.push({
          tone: "warn",
          text: `「${m.name}」（${jobName(job)}）為非遠程箭矢職業，但設定了箭矢攜帶或換箭規則，實戰不會用到且白佔負重。`,
          memberId: m.id,
          expandOnly: !hasAmmoRule,
        });
      }
    }

    // 4. 80F Fallen Bishop Pneuma advisory
    if (inRange(80)) {
      const rangedDps = party.filter(m => ["sniper", "hunter"].includes(m.snapshot?.character?.job || "")).length;
      const hasCounter = party.some(m => ["high_wizard", "wizard", "professor", "sage", "whitesmith", "assassin_cross", "lord_knight", "champion", "creator", "star_gladiator", "soul_linker", "gunslinger", "ninja"].includes(m.snapshot?.character?.job || ""));
      if (rangedDps > 0 && !hasCounter) {
        items.push({
          tone: "info",
          text: "80F 墮落大神官受遠程物理攻擊會開「光之障壁」，目前隊伍缺乏近戰／魔法輸出或咖般塔音，容易卡關。",
        });
      }
    }

    // 5. Explicit supply model reminder for multi-floor runs
    if (!infiniteSupplies && refillEveryNFloors === 0 && (endFloor - startFloor) >= 10) {
      items.push({
        tone: "info",
        text: "目前為「全程單趟帶量」（本模式不模擬每 5 樓中途補貨）；若要貼近實戰分段補給，請把上方「分段補給」改為「每 5 樓補滿」。",
      });
    }

    if (!items.length) {
      host.hidden = true;
      host.replaceChildren();
      return;
    }
    host.hidden = false;
    host.replaceChildren(
      el("div", { class: "tower-preflight-head" }, [
        el("strong", {}, [`開打前預檢（${items.length} 項提醒）`]),
      ]),
      el("ul", { class: "tower-preflight-list" }, items.map(it => el("li", { class: `is-${it.tone}` }, [
        el("span", {}, [it.text]),
        it.memberId ? el("button", {
          type: "button", class: "btn btn-sm btn-outline",
          onClick: () => openMemberSettingsById(it.memberId, Boolean(it.expandOnly)),
        }, [it.expandOnly ? "查看補給" : "開塔設定"]) : null,
      ]))),
    );
  }

  function saveOpts() {
    const check = validateSimOpts();
    if (!check.ok) return null;
    safeSetStorage(TOWER_OPTS_STORAGE_KEY, JSON.stringify(check.opts));
    return check.opts;
  }

  async function ensureTowerCatalog() {
    if (towerInfo) return towerInfo;
    if (!towerCatalogPromise) {
      towerCatalogPromise = ctx.callEngine("towerCatalog")
        .then(info => {
          towerInfo = info;
          const verEl = ctx.$("tower-engine-ver");
          if (verEl && info?.engineVersion) {
            verEl.textContent = `引擎 ${info.engineVersion}`;
            verEl.hidden = false;
          }
          return info;
        })
        .catch(err => { towerCatalogPromise = null; throw err; });
    }
    return towerCatalogPromise;
  }

  function jobName(jobId) {
    return ctx.getJobName(jobId) || jobId;
  }

  function memberAttackSkills(snap) {
    const bInfo = ctx.getBuilderInfo();
    const learned = { ...(snap?.character?.skills ?? {}) };
    const copy = snap?.character?.plagiarized;
    if (copy?.skill && copy.lv > 0) {
      learned[copy.skill] = Math.max(learned[copy.skill] ?? 0, Math.min(copy.lv, learned.RG_PLAGIARISM ?? 0));
    }
    const skillMeta = new Map();
    for (const j of bInfo?.jobs ?? []) {
      for (const s of j.skillTree ?? []) {
        if (s.attack && !skillMeta.has(s.id)) skillMeta.set(s.id, s.name);
      }
    }
    for (const s of bInfo?.copyableSkills ?? []) {
      if (s.attack && !skillMeta.has(s.id)) skillMeta.set(s.id, s.name);
    }
    const out = [];
    for (const [id, lv] of Object.entries(learned)) {
      if (lv > 0 && skillMeta.has(id)) {
        out.push({ id, name: skillMeta.get(id), lv });
      }
    }
    return out;
  }

  function makePresetSnapshot(tpl) {
    const bInfo = ctx.getBuilderInfo();
    const inv = tpl.equip.map((it, idx) => ({
      uid: idx + 1, itemId: it.id, qty: 1, ...(it.refine ? { refine: it.refine } : {}),
    }));
    const equipment = {};
    tpl.equip.forEach((it, idx) => { equipment[it.slot] = idx + 1; });
    return {
      character: {
        name: tpl.name,
        job: tpl.job,
        baseLv: 99,
        jobLv: 70,
        baseExp: 0,
        jobExp: 0,
        hp: 15000,
        sp: 2000,
        statPoints: 0,
        skillPoints: 0,
        zeny: 2000000,
        stats: { ...tpl.stats },
        skills: { ...tpl.skills },
        rebirth: 1,
      },
      inventory: inv,
      equipment,
      buffs: [],
      ailments: [],
      config: structuredClone(bInfo?.defaultConfig ?? {}),
      mapId: "prt_fild08",
    };
  }

  function buildMemberFromStudioState(labelOverride) {
    const current = ctx.captureStudioMember();
    if (!current?.snapshot?.character) throw new Error("目前 Studio 尚未載入角色。");
    const snap = structuredClone(current.snapshot);
    const towerSettings = snap.towerSettings ? structuredClone(snap.towerSettings) : null;
    const hasTower = Boolean(towerSettings);
    const hasIdleSkills = Boolean(snap.config?.skills?.length);
    return {
      id: uid(),
      name: labelOverride || snap.character.name || "自訂隊員",
      snapshot: snap,
      scenario: current.scenario ? structuredClone(current.scenario) : {},
      towerSettings,
      mode: hasTower ? "tower" : (hasIdleSkills ? "idle" : "auto"),
      mainSkill: null,
      supplies: defaultSuppliesForJob(snap.character.job, snap),
    };
  }

  function setTowerStatus(msg, tone = "") {
    const box = ctx.$("tower-status");
    if (!box) return;
    box.textContent = msg || "";
    box.dataset.tone = tone;
    box.hidden = !msg;
  }

  function updateTabBadge() {
    const badge = ctx.$("tab-badge-tower");
    if (!badge) return;
    if (party.length > 0) {
      badge.textContent = `${party.length}人`;
      badge.hidden = false;
    } else {
      badge.hidden = true;
    }
  }

  function renderEditingBanner() {
    const banner = ctx.$("tower-editing-banner");
    if (!banner) return;
    const member = editingMemberId ? party.find(m => m.id === editingMemberId) : null;
    if (!member) {
      banner.hidden = true;
      return;
    }
    banner.hidden = false;
    const label = ctx.$("tower-editing-label");
    if (label) label.textContent = `正在 Studio 編輯終結塔隊友「${member.name}」（調整配點、技能或裝備卡片後，按右側按鈕套用回隊伍）`;
  }

  function syncSavedSelect() {
    const sel = ctx.$("tower-saved-select");
    if (!sel) return;
    const list = ctx.getSavedCharacters() || [];
    const prev = sel.value;
    sel.replaceChildren(
      el("option", { value: "" }, [list.length ? "從已存配點／匯入角色選擇…" : "尚無已存角色（可先在配點頁按儲存）"]),
      ...list.map(entry => {
        const ch = entry.snapshot?.character;
        const cap = ch ? `${entry.label || ch.name}（${jobName(ch.job)} Lv.${ch.baseLv}）` : entry.label;
        return el("option", { value: entry.key }, [cap]);
      }),
    );
    if (prev && list.some(e => e.key === prev)) sel.value = prev;
  }

  function renderPresetSelect() {
    const sel = ctx.$("tower-preset-select");
    if (!sel || sel.options.length > 1) return;
    sel.replaceChildren(
      el("option", { value: "" }, ["＋ 快速新增 99 轉生隊友範本…"]),
      ...TOWER_PRESET_TEMPLATES.map(tpl => el("option", { value: tpl.key }, [tpl.label])),
    );
  }

  function renderFloorPreview() {
    const host = ctx.$("tower-floor-preview-body");
    const floorInput = ctx.$("tower-preview-floor");
    if (!host || !floorInput || !towerInfo) return;
    const f = Math.max(1, Math.min(101, Number(floorInput.value) || 85));
    floorInput.value = String(f);
    const info = towerInfo.floors[f - 1];
    if (!info) return;

    const head = el("div", { class: "tower-preview-meta" }, [
      el("strong", {}, [`第 ${info.floor} 樓`]),
      el("span", { class: "pill" }, [`分段 ${info.segment.from}–${info.segment.to}F`]),
      info.isBossFloor ? el("span", { class: "pill pill-warn" }, [info.bossNames.join("、")]) : el("span", { class: "pill" }, ["普通樓層"]),
      el("span", { class: "hint" }, [info.randomDraws ? `每次進場從以下池中隨機抽 ${info.randomDraws} 隻` : `共 ${info.totalCount} 隻必打怪`]),
    ]);

    const rows = [];
    if (info.waves) {
      for (const w of info.waves) {
        rows.push(el("tr", { class: "tower-wave-sep" }, [
          el("td", { colspan: "5" }, [`第 ${w.wave} 波（間隔 ${(w.delayMs / 1000).toFixed(1)} 秒）`]),
        ]));
        for (const m of w.mobs) {
          rows.push(renderMobPreviewRow(m));
        }
      }
    } else {
      for (const m of info.mobs) rows.push(renderMobPreviewRow(m));
    }

    const table = el("div", { class: "table-scroll tower-preview-table" }, [
      el("table", {}, [
        el("thead", {}, [el("tr", {}, [
          el("th", {}, ["怪物"]),
          el("th", {}, ["數量"]),
          el("th", {}, ["等級 / HP"]),
          el("th", {}, ["屬性"]),
          el("th", {}, ["種族 / 體型"]),
        ])]),
        el("tbody", {}, rows),
      ]),
    ]);
    host.replaceChildren(head, table);
  }

  function renderMobPreviewRow(m) {
    const tag = m.mvp ? " [MVP]" : m.boss ? " [BOSS]" : "";
    return el("tr", { class: (m.mvp || m.boss) ? "is-boss-row" : "" }, [
      el("td", {}, [el("strong", {}, [m.name]), tag ? el("span", { class: "tower-boss-tag" }, [tag]) : ""]),
      el("td", {}, [`×${m.count}`]),
      el("td", {}, [`Lv.${m.lv} / ${fmtNum(m.hp)}`]),
      el("td", {}, [`${ELEMENT_ZH[m.element] || m.element} ${m.elementLv}`]),
      el("td", {}, [`${RACE_ZH[m.race] || m.race} · ${SIZE_ZH[m.size] || m.size}`]),
    ]);
  }

  function renderParty() {
    const listEl = ctx.$("tower-party-list");
    const countEl = ctx.$("tower-party-count");
    if (!listEl) return;
    if (countEl) countEl.textContent = `目前 ${party.length} / ${MAX_PARTY_SIZE} 人`;
    updateTabBadge();
    validateSimOpts();

    const toggleAllBtn = ctx.$("tower-toggle-all-cards");
    if (toggleAllBtn) {
      const allOpen = party.length > 0 && party.every(m => expandedMembers.has(m.id));
      toggleAllBtn.textContent = allOpen ? "全部收合" : "展開全部";
      toggleAllBtn.disabled = party.length === 0;
    }

    if (!party.length) {
      listEl.replaceChildren(el("div", { class: "tower-empty-box" }, [
        el("p", {}, ["尚未加入隊伍成員。"]),
        el("p", { class: "hint" }, [
          "你可以點上方「⚡ 套用標準 12 人隊」一鍵開打，或點「＋ 加入目前 Studio 角色」／範本選單逐一組隊（最多 12 人）。",
        ]),
      ]));
      return;
    }

    const hpPots = towerInfo?.hpPotions ?? [{ id: 547, name: "白色纖細藥水" }, { id: 504, name: "白色藥水" }, { id: 607, name: "天地樹果實" }];
    const spPots = towerInfo?.spPotions ?? [{ id: 505, name: "藍色藥水" }, { id: 526, name: "蜂王乳" }, { id: 607, name: "天地樹果實" }];
    const potNameOf = (list, id) => list.find(p => p.id === id)?.name || (id ? `#${id}` : "無");

    listEl.replaceChildren(...party.map((member, idx) => {
      const ch = member.snapshot.character;
      const sup = member.supplies || (member.supplies = defaultSuppliesForJob(ch.job, member.snapshot));
      const isExpanded = expandedMembers.has(member.id);
      const isEditing = editingMemberId === member.id;
      const atkSkills = memberAttackSkills(member.snapshot);
      const hasTowerSettings = Boolean(member.towerSettings);
      const hasIdleSkills = Boolean(member.snapshot.config?.skills?.length);
      const isTowerMode = member.mode === "tower" && hasTowerSettings;
      const ts = isTowerMode ? member.towerSettings : null;
      const isRanged = RANGED_AMMO_JOBS.has(ch.job) || Boolean(member.scenario?.ammoItemId);

      // Single Source of Truth effective values:
      // In tower mode, ALWAYS read directly from towerSettings so card UI & engine never diverge.
      const effHpPotId = isTowerMode ? (ts.hpPotion?.enabled ? (ts.hpPotion.items?.[0] ?? 0) : 0) : (sup.hpPotionId ?? 0);
      const effHpBelow = isTowerMode ? (ts.hpPotion?.belowPercent ?? 55) : (sup.hpBelow ?? 55);
      const effSpPotId = isTowerMode ? (ts.spPotion?.enabled ? (ts.spPotion.items?.[0] ?? 0) : 0) : (sup.spPotionId ?? 0);
      const effSpBelow = isTowerMode ? (ts.spPotion?.belowPercent ?? 20) : (sup.spBelow ?? 20);
      const effPartyAssist = isTowerMode ? (ts.partyAssist !== false) : (sup.partyAssist !== false);
      const effBossFirst = isTowerMode ? (ts.bossFirst !== false) : (sup.bossFirst !== false);
      const effPartySupport = isTowerMode ? (ts.partySupport !== false) : (sup.partySupport !== false);
      const effHasAtkRule = isTowerMode
        ? (ts.skills || []).some(s => s.use === "attack" && s.enabled !== false)
        : (atkSkills.length > 0 && member.mainSkill?.skill !== "__normal__");
      const effSkillOnly = isTowerMode ? Boolean(ts.skillOnly) : Boolean(sup.skillOnly);
      const effAutoRes = isTowerMode
        ? (ts.skills || []).some(s => s.skill === "ALL_RESURRECTION" && s.use === "heal" && s.enabled !== false)
        : (sup.autoResurrect !== false);

      // Build concise 1-line summary metadata (P0 #4)
      let primarySkillText = "自動";
      if (isTowerMode) {
        const firstAtk = (ts.skills || []).find(s => s.use === "attack" && s.enabled !== false);
        const firstSupp = (ts.skills || []).find(s => (s.use === "heal" || s.use === "buff") && s.enabled !== false);
        const chosen = firstAtk || firstSupp;
        if (chosen) {
          const skName = atkSkills.find(a => a.id === chosen.skill)?.name
            || towerInfo?.statusOptions?.statusLabels?.[chosen.skill]
            || chosen.skill;
          primarySkillText = `${skName} Lv.${chosen.lv ?? ""}`.trim();
        } else {
          primarySkillText = "普攻";
        }
      } else if (member.mainSkill?.skill === "__normal__") {
        primarySkillText = "純普攻";
      } else if (member.mainSkill?.skill) {
        const found = atkSkills.find(s => s.id === member.mainSkill.skill);
        primarySkillText = found ? `${found.name} Lv.${member.mainSkill.lv}` : member.mainSkill.skill;
      } else if (atkSkills[0]) {
        primarySkillText = `自動(${atkSkills[0].name})`;
      }
      const modeShort = isTowerMode ? "塔設定" : member.mode === "idle" ? "掛機轉塔" : "自動";
      const supplyShort = [
        effHpPotId ? `${potNameOf(hpPots, effHpPotId).replace(/藥水$/, "")}${sup.hpPotionQty ? `×${sup.hpPotionQty}` : ""}` : null,
        effSpPotId ? `${potNameOf(spPots, effSpPotId).replace(/藥水$/, "")}${sup.spPotionQty ? `×${sup.spPotionQty}` : ""}` : null,
      ].filter(Boolean).join("/") || "不喝水";

      const moreMenu = el("details", {
        class: "tower-more-menu",
        onClick: e => e.stopPropagation(),
      }, [
        el("summary", { class: "btn btn-sm btn-ghost tower-more-btn", "aria-label": `${member.name} 更多操作` }, ["⋯"]),
        el("div", { class: "tower-more-popover" }, [
          el("button", {
            type: "button", class: "tower-more-item",
            onClick: () => {
              if (expandedMembers.has(member.id)) expandedMembers.delete(member.id);
              else expandedMembers.add(member.id);
              renderParty();
            },
          }, [isExpanded ? "收合快速編輯" : "展開快速編輯／補給"]),
          el("button", {
            type: "button", class: "tower-more-item",
            onClick: () => startEditingMember(member.id),
          }, ["在 Studio 編輯能力／裝備"]),
          el("button", {
            type: "button", class: "tower-more-item",
            disabled: idx === 0,
            onClick: () => {
              if (idx <= 0) return;
              [party[idx - 1], party[idx]] = [party[idx], party[idx - 1]];
              saveParty();
              renderParty();
            },
          }, ["▲ 上移順序"]),
          el("button", {
            type: "button", class: "tower-more-item",
            disabled: idx >= party.length - 1,
            onClick: () => {
              if (idx >= party.length - 1) return;
              [party[idx + 1], party[idx]] = [party[idx], party[idx + 1]];
              saveParty();
              renderParty();
            },
          }, ["▼ 下移順序"]),
          el("button", {
            type: "button", class: "tower-more-item",
            disabled: party.length >= MAX_PARTY_SIZE,
            onClick: () => {
              if (party.length >= MAX_PARTY_SIZE) return;
              const clone = structuredClone(member);
              clone.id = uid();
              clone.name = `${member.name} (2)`;
              clone.snapshot.character.name = clone.name;
              party.splice(idx + 1, 0, clone);
              saveParty();
              renderParty();
            },
          }, ["複製成新隊友"]),
          el("button", {
            type: "button", class: "tower-more-item is-danger",
            onClick: () => {
              party = party.filter(m => m.id !== member.id);
              if (editingMemberId === member.id) editingMemberId = null;
              if (configEditor.isOpenFor(member.id)) configEditor.close();
              expandedMembers.delete(member.id);
              saveParty();
              renderEditingBanner();
              renderParty();
            },
          }, ["✕ 移出隊伍"]),
        ]),
      ]);

      const header = el("div", {
        class: `tower-member-summary${isExpanded ? " is-open" : ""}`,
        role: "button",
        tabindex: "0",
        "aria-expanded": isExpanded ? "true" : "false",
        onClick: () => {
          if (expandedMembers.has(member.id)) expandedMembers.delete(member.id);
          else expandedMembers.add(member.id);
          renderParty();
        },
        onKeydown: e => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (expandedMembers.has(member.id)) expandedMembers.delete(member.id);
            else expandedMembers.add(member.id);
            renderParty();
          }
        },
      }, [
        el("div", { class: "tower-member-ident" }, [
          el("span", { class: "tower-member-caret", "aria-hidden": "true" }, [isExpanded ? "▾" : "▸"]),
          el("span", { class: "tower-member-idx" }, [`#${idx + 1}`]),
          el("strong", { class: "tower-member-name-text" }, [member.name]),
          el("span", { class: "pill" }, [`${jobName(ch.job)} Lv.${ch.baseLv}`]),
          el("span", { class: "tower-member-meta" }, [
            `${primarySkillText} · 打王${effBossFirst ? "✓" : "✕"} · ${supplyShort}`,
          ]),
          el("span", { class: `pill ${isTowerMode ? "pill-accent" : "pill-soft"}` }, [modeShort]),
          isEditing ? el("span", { class: "pill pill-warn" }, ["編輯中"]) : null,
        ]),
        el("div", { class: "tower-member-actions", onClick: e => e.stopPropagation() }, [
          el("button", {
            class: `btn btn-sm ${configEditor.isOpenFor(member.id) ? "btn-primary" : "btn-outline"}`,
            type: "button",
            title: "視覺化編輯此角色專屬的終結塔技能規則、換裝、藥水與輪唱設定",
            onClick: () => {
              if (configEditor.isOpenFor(member.id)) {
                configEditor.close();
                renderParty();
              } else {
                configEditor.open(member).then(() => renderParty());
              }
            },
          }, [hasTowerSettings ? "⚙ 塔設定 ✓" : "⚙ 塔設定"]),
          moreMenu,
        ]),
      ]);

      const cardChildren = [header];

      if (isExpanded) {
        // Helpers to write to BOTH towerSettings (when in tower mode) AND supplies (Single Source of Truth)
        const setHpPotionId = pid => {
          sup.hpPotionId = pid;
          if (isTowerMode) {
            ts.hpPotion = {
              ...(ts.hpPotion || { enabled: false, belowPercent: effHpBelow, items: [] }),
              enabled: pid > 0,
              items: pid > 0 ? [pid, ...(ts.hpPotion?.items || []).filter(id => id !== pid)] : [],
            };
          }
          saveParty();
          renderParty();
        };
        const setHpBelow = pct => {
          sup.hpBelow = pct;
          if (isTowerMode) {
            ts.hpPotion = { ...(ts.hpPotion || { enabled: effHpPotId > 0, belowPercent: pct, items: effHpPotId ? [effHpPotId] : [] }), belowPercent: pct };
          }
          saveParty();
        };
        const setSpPotionId = pid => {
          sup.spPotionId = pid;
          if (isTowerMode) {
            ts.spPotion = {
              ...(ts.spPotion || { enabled: false, belowPercent: effSpBelow, items: [] }),
              enabled: pid > 0,
              items: pid > 0 ? [pid, ...(ts.spPotion?.items || []).filter(id => id !== pid)] : [],
            };
          }
          saveParty();
          renderParty();
        };
        const setSpBelow = pct => {
          sup.spBelow = pct;
          if (isTowerMode) {
            ts.spPotion = { ...(ts.spPotion || { enabled: effSpPotId > 0, belowPercent: pct, items: effSpPotId ? [effSpPotId] : [] }), belowPercent: pct };
          }
          saveParty();
        };
        const setToggle = (field, val) => {
          sup[field] = val;
          if (isTowerMode) {
            if (field === "autoResurrect") {
              const resRule = (ts.skills || []).find(s => s.skill === "ALL_RESURRECTION" && s.use === "heal");
              if (resRule) {
                resRule.enabled = val;
              } else if (val && (ch.skills?.ALL_RESURRECTION ?? 0) > 0) {
                ts.skills = [{ skill: "ALL_RESURRECTION", lv: ch.skills.ALL_RESURRECTION, use: "heal", percent: 0, enabled: true }, ...(ts.skills || [])];
              }
            } else {
              ts[field] = val;
            }
          }
          saveParty();
          renderParty();
        };

        const modeSel = el("select", {
          class: "tower-mini-select",
          "aria-label": "戰鬥規則模式",
          onChange: e => {
            member.mode = e.target.value;
            saveParty();
            renderParty();
          },
        }, [
          el("option", { value: "auto", selected: member.mode === "auto" }, ["自動依職業／技能產生"]),
          el("option", { value: "tower", selected: member.mode === "tower", disabled: !hasTowerSettings }, [
            hasTowerSettings ? "使用終結塔掛機設定" : "終結塔設定（未建立）",
          ]),
          el("option", { value: "idle", selected: member.mode === "idle", disabled: !hasIdleSkills }, [
            hasIdleSkills ? "使用掛機設定轉塔" : "掛機設定轉塔（無技能規則）",
          ]),
        ]);

        const skillSel = el("select", {
          class: "tower-mini-select",
          "aria-label": "主力攻擊技能",
          disabled: member.mode !== "auto",
          onChange: e => {
            const val = e.target.value;
            if (!val) member.mainSkill = null;
            else if (val === "__normal__") member.mainSkill = { skill: "__normal__", lv: 1 };
            else {
              const found = atkSkills.find(s => s.id === val);
              member.mainSkill = found ? { skill: found.id, lv: found.lv } : null;
            }
            saveParty();
            renderParty();
          },
        }, [
          el("option", { value: "", selected: !member.mainSkill }, ["自動挑選主力技"]),
          el("option", { value: "__normal__", selected: member.mainSkill?.skill === "__normal__" }, ["純普攻（不放攻擊技）"]),
          ...atkSkills.map(s => el("option", {
            value: s.id,
            selected: member.mainSkill?.skill === s.id,
          }, [`${s.name} Lv.${s.lv}`])),
        ]);

        const nameInput = el("input", {
          class: "tower-member-name-input",
          type: "text",
          value: member.name,
          "aria-label": "隊友名稱",
          onChange: e => {
            member.name = e.target.value.trim() || ch.name || `隊員${idx + 1}`;
            member.snapshot.character.name = member.name;
            saveParty();
            renderEditingBanner();
            renderParty();
          },
        });

        const hpExtraNote = isTowerMode && ((ts.hpPotion?.items?.length ?? 0) > 1 || ts.hpPotion?.cond)
          ? `（另有 ${(ts.hpPotion?.items?.length ?? 1) - 1} 種備用${ts.hpPotion?.cond ? "／有條件" : ""}）`
          : "";
        const spExtraNote = isTowerMode && ((ts.spPotion?.items?.length ?? 0) > 1 || ts.spPotion?.cond)
          ? `（另有 ${(ts.spPotion?.items?.length ?? 1) - 1} 種備用${ts.spPotion?.cond ? "／有條件" : ""}）`
          : "";

        const hpSel = el("select", {
          onChange: e => setHpPotionId(Number(e.target.value) || 0),
        }, [
          el("option", { value: "0", selected: !effHpPotId }, ["不喝 HP 水"]),
          ...hpPots.map(p => el("option", { value: String(p.id), selected: effHpPotId === p.id }, [p.name])),
        ]);
        const spSel = el("select", {
          onChange: e => setSpPotionId(Number(e.target.value) || 0),
        }, [
          el("option", { value: "0", selected: !effSpPotId }, ["不喝 SP 水"]),
          ...spPots.map(p => el("option", { value: String(p.id), selected: effSpPotId === p.id }, [p.name])),
        ]);

        const jsonInput = el("textarea", {
          rows: "2",
          placeholder: "選填：貼上遊戲 /api/tower/settings/ID 的 JSON（或 .ro-idle.json），缺少的 sit/recovery/targetFirst 會自動補齊",
        });

        const detailGrid = el("div", { class: "tower-member-details" }, [
          isTowerMode
            ? el("div", { class: "tower-sync-note" }, [
                "✓ 單一真相模式：下方藥水與開關已與「⚙ 塔設定」雙向同步，改動立即寫入 towerSettings。",
              ])
            : null,
          el("div", { class: "tower-member-quick" }, [
            el("label", { class: "tower-inline-field" }, [el("span", {}, ["名稱"]), nameInput]),
            el("label", { class: "tower-inline-field" }, [el("span", {}, ["規則"]), modeSel]),
            member.mode === "auto"
              ? el("label", { class: "tower-inline-field" }, [el("span", {}, ["主攻"]), skillSel])
              : el("span", { class: "pill pill-soft" }, ["主攻由 ⚙ 塔掛機設定 控制"]),
          ]),
          el("div", { class: "tower-member-toggles" }, [
            el("label", { class: "check-chip", title: "勾選時會協助攻擊隊友正在打的怪物（與官方 partyAssist 一致）" }, [
              el("input", {
                type: "checkbox",
                checked: effPartyAssist,
                onChange: e => setToggle("partyAssist", e.target.checked),
              }),
              "協助隊友打怪",
            ]),
            el("label", { class: "check-chip" }, [
              el("input", {
                type: "checkbox",
                checked: effBossFirst,
                onChange: e => setToggle("bossFirst", e.target.checked),
              }),
              "優先打王",
            ]),
            (ch.skills?.ALL_RESURRECTION ?? 0) > 0 ? el("label", { class: "check-chip" }, [
              el("input", {
                type: "checkbox",
                checked: effAutoRes,
                onChange: e => setToggle("autoResurrect", e.target.checked),
              }),
              "自動復活",
            ]) : null,
            el("label", { class: "check-chip" }, [
              el("input", {
                type: "checkbox",
                checked: effPartySupport,
                onChange: e => setToggle("partySupport", e.target.checked),
              }),
              "對隊友施放輔助／補血",
            ]),
            el("label", {
              class: `check-chip${!effHasAtkRule ? " is-disabled-chip" : ""}`,
              title: effHasAtkRule ? "只用攻擊技能、不普攻" : "尚未啟用任何攻擊技能（引擎不允許空攻技開只用技能）",
            }, [
              el("input", {
                type: "checkbox",
                checked: effSkillOnly && effHasAtkRule,
                disabled: !effHasAtkRule,
                onChange: e => setToggle("skillOnly", e.target.checked),
              }),
              "只用技能（不普攻）",
            ]),
          ]),
          el("div", { class: "tower-supply-grid" }, [
            el("label", {}, [`HP 藥水${hpExtraNote}`, hpSel]),
            el("label", {}, ["HP 低於 % 喝", el("input", {
              type: "number", min: "0", max: "99", value: String(effHpBelow),
              onChange: e => setHpBelow(Math.max(0, Math.min(99, Number(e.target.value) || 0))),
            })]),
            el("label", {}, ["HP 水攜帶量", el("input", {
              type: "number", min: "0", max: "5000", value: String(sup.hpPotionQty ?? 80),
              onChange: e => { sup.hpPotionQty = Math.max(0, Number(e.target.value) || 0); saveParty(); renderParty(); },
            })]),
            el("label", {}, [`SP 藥水${spExtraNote}`, spSel]),
            el("label", {}, ["SP 低於 % 喝", el("input", {
              type: "number", min: "0", max: "99", value: String(effSpBelow),
              onChange: e => setSpBelow(Math.max(0, Math.min(99, Number(e.target.value) || 0))),
            })]),
            el("label", {}, ["SP 水攜帶量", el("input", {
              type: "number", min: "0", max: "5000", value: String(sup.spPotionQty ?? 40),
              onChange: e => { sup.spPotionQty = Math.max(0, Number(e.target.value) || 0); saveParty(); renderParty(); },
            })]),
            el("label", {}, ["藍色魔力礦石", el("input", {
              type: "number", min: "0", max: "2000", value: String(sup.blueGemQty ?? 0),
              onChange: e => { sup.blueGemQty = Math.max(0, Number(e.target.value) || 0); saveParty(); },
            })]),
            el("label", {}, ["天地樹葉子", el("input", {
              type: "number", min: "0", max: "500", value: String(sup.yggLeafQty ?? 5),
              onChange: e => { sup.yggLeafQty = Math.max(0, Number(e.target.value) || 0); saveParty(); },
            })]),
            isRanged ? el("label", {}, ["箭矢攜帶量", el("input", {
              type: "number", min: "0", max: "30000", value: String(sup.ammoQty ?? 5000),
              onChange: e => { sup.ammoQty = Math.max(0, Number(e.target.value) || 0); saveParty(); },
            })]) : null,
          ]),
          el("div", { class: "tower-settings-import" }, [
            jsonInput,
            el("div", { class: "btn-row" }, [
              el("button", {
                class: "btn btn-sm btn-outline",
                type: "button",
                onClick: () => {
                  try {
                    const rawText = jsonInput.value.trim();
                    if (!rawText) throw new Error("請先貼上設定 JSON。");
                    const parsed = JSON.parse(rawText);
                    const rawTs = parsed.settings ?? parsed.towerSettings ?? (parsed.format === "ro-idle-autoconfig" ? null : parsed);
                    if (rawTs && typeof rawTs === "object" && Array.isArray(rawTs.skills)) {
                      const { settings: norm, filledFields, errors } = normalizeTowerSettingsSchema(rawTs, towerInfo?.defaultLootItems || []);
                      if (errors.length) {
                        throw new Error(`終結塔設定欄位錯誤：${errors.slice(0, 3).join("；")}`);
                      }
                      try { localStorage.setItem(`ro-idle-tower-cfg-${member.id}.bak`, rawText); } catch {}
                      member.towerSettings = norm;
                      member.mode = "tower";
                      sup.hpPotionId = norm.hpPotion?.enabled ? (norm.hpPotion.items?.[0] ?? 0) : 0;
                      sup.hpBelow = norm.hpPotion?.belowPercent ?? sup.hpBelow;
                      sup.spPotionId = norm.spPotion?.enabled ? (norm.spPotion.items?.[0] ?? 0) : 0;
                      sup.spBelow = norm.spPotion?.belowPercent ?? sup.spBelow;
                      sup.bossFirst = norm.bossFirst !== false;
                      sup.partyAssist = norm.partyAssist !== false;
                      sup.partySupport = norm.partySupport !== false;
                      sup.skillOnly = Boolean(norm.skillOnly);
                      saveParty();
                      renderParty();
                      const fillNote = filledFields.length ? `（已補齊預設欄位：${filledFields.join("、")}）` : "";
                      setTowerStatus(`已套用「${member.name}」的終結塔設定（${norm.skills.length} 條技能、${norm.equipRules?.length ?? 0} 條換裝）${fillNote}。`, "ok");
                    } else if (parsed.format === "ro-idle-autoconfig" && parsed.config) {
                      member.snapshot.config = { ...(member.snapshot.config ?? {}), ...parsed.config };
                      member.mode = "idle";
                      saveParty();
                      renderParty();
                      setTowerStatus(`已套用「${member.name}」的掛機設定檔（轉為終結塔規則）。`, "ok");
                    } else {
                      throw new Error("無法識別終結塔設定格式（缺少 skills 陣列），請貼上 /api/tower/settings/ID 或 .ro-idle.json 內容。");
                    }
                  } catch (err) {
                    setTowerStatus(err.message || "JSON 解析失敗。", "error");
                  }
                },
              }, ["套用貼上的塔設定"]),
              hasTowerSettings ? el("button", {
                class: "btn btn-sm btn-ghost",
                type: "button",
                onClick: () => {
                  member.towerSettings = null;
                  if (member.mode === "tower") member.mode = "auto";
                  saveParty();
                  renderParty();
                },
              }, ["清除終結塔設定"]) : null,
            ]),
          ]),
        ]);
        cardChildren.push(detailGrid);
      }

      return el("article", { class: `tower-member-card${isEditing ? " is-editing" : ""}${isExpanded ? " is-expanded" : ""}` }, cardChildren);
    }));
  }

  async function startEditingMember(memberId) {
    const member = party.find(m => m.id === memberId);
    if (!member) return;
    editingMemberId = member.id;
    renderEditingBanner();
    renderParty();
    await ctx.loadMemberIntoStudio(structuredClone(member.snapshot), structuredClone(member.scenario || {}));
    ctx.switchTab("build");
  }

  function applyEditedMemberBack() {
    if (!editingMemberId) return;
    const member = party.find(m => m.id === editingMemberId);
    if (!member) {
      editingMemberId = null;
      renderEditingBanner();
      return;
    }
    const captured = ctx.captureStudioMember();
    if (!captured?.snapshot?.character) return;
    member.snapshot = structuredClone(captured.snapshot);
    member.scenario = captured.scenario ? structuredClone(captured.scenario) : {};
    member.name = member.snapshot.character.name || member.name;
    if (member.snapshot.towerSettings) {
      member.towerSettings = structuredClone(member.snapshot.towerSettings);
    }
    editingMemberId = null;
    saveParty();
    renderEditingBanner();
    renderParty();
    ctx.switchTab("tower");
    setTowerStatus(`已將 Studio 的配點與裝備更新回隊友「${member.name}」。`, "ok");
  }

  function cancelEditingMember() {
    editingMemberId = null;
    renderEditingBanner();
    renderParty();
  }

  function renderResults() {
    const host = ctx.$("tower-result");
    if (!host) return;
    if (!lastResult) {
      host.hidden = true;
      return;
    }
    host.hidden = false;
    const { summary, runs, startFloor, endFloor, trials, infiniteSupplies } = lastResult;
    selectedTrialIdx = Math.max(0, Math.min(runs.length - 1, selectedTrialIdx));
    const run = runs[selectedTrialIdx];

    const outcomeLabel = trials > 1
      ? `通關率 ${Math.round(summary.clearRate * 100)}%（${summary.clearedCount}/${trials}）`
      : (run.outcome === "cleared" ? `✓ 通關 ${startFloor}–${endFloor}F` : `止步第 ${run.stoppedAtFloor} 樓`);

    const highestLabel = trials > 1
      ? `均 ${summary.avgHighestFloor.toFixed(1)}F（${summary.minHighestFloor}～${summary.maxHighestFloor}F）`
      : (run.highestClearedFloor >= startFloor ? `第 ${run.highestClearedFloor} 樓` : "尚未通關");

    const kpiGrid = el("div", { class: "kpi-grid" }, [
      el("div", { class: `kpi-card ${run.outcome === "cleared" ? "kpi-primary" : ""}` }, [
        el("span", { class: "kpi-label" }, [trials > 1 ? "多輪通關率" : "本輪結果"]),
        el("strong", { class: "kpi-val kpi-val-sm" }, [outcomeLabel]),
      ]),
      el("div", { class: "kpi-card" }, [
        el("span", { class: "kpi-label" }, ["最高通關樓層"]),
        el("strong", { class: "kpi-val kpi-val-sm" }, [highestLabel]),
      ]),
      el("div", { class: "kpi-card" }, [
        el("span", { class: "kpi-label" }, [trials > 1 ? "平均模擬耗時" : "模擬耗時"]),
        el("strong", { class: "kpi-val" }, [fmtTime(trials > 1 ? summary.avgElapsedMs : run.totalElapsedMs)]),
      ]),
      el("div", { class: "kpi-card" }, [
        el("span", { class: "kpi-label" }, [trials > 1 ? "平均陣亡次數" : "累計陣亡次數"]),
        el("strong", { class: "kpi-val" }, [trials > 1 ? `${summary.avgDeaths.toFixed(1)} 次` : `${run.totalDeaths} 次`]),
      ]),
    ]);

    const downloadTextFile = (content, filename, mime) => {
      const blob = new Blob([content], { type: mime });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    };

    const getAiMarkdown = () => buildTowerAiMarkdown(lastResult, {
      trialIndex: selectedTrialIdx,
      towerInfo,
      getJobName: jobName,
      focusFloor: selectedLogFloor,
    });

    const aiCopyBtn = el("button", {
      class: "btn btn-sm btn-primary",
      type: "button",
      title: "產生含止步原因、陣亡時間軸、怪物屬性、裝備面板、補給耗盡與掛機規則的 Markdown 報告，直接貼給 ChatGPT／Claude／Gemini 分析",
      onClick: async () => {
        const md = getAiMarkdown();
        try {
          await navigator.clipboard.writeText(md);
          aiCopyBtn.textContent = "已複製 AI 報告 ✓";
          setTimeout(() => { aiCopyBtn.textContent = "複製 AI 診斷報告"; }, 2000);
        } catch {
          aiPreviewOpen = true;
          renderResults();
          const ta = ctx.$("tower-ai-preview-text");
          if (ta) { ta.focus(); ta.select(); }
          setTowerStatus("瀏覽器不允許自動複製，已展開報告預覽框，請按 Ctrl/Cmd+C 複製。", "ok");
        }
      },
    }, ["複製 AI 診斷報告"]);

    const aiPreviewBtn = el("button", {
      class: `btn btn-sm ${aiPreviewOpen ? "btn-primary" : "btn-outline"}`,
      type: "button",
      onClick: () => { aiPreviewOpen = !aiPreviewOpen; renderResults(); },
    }, [aiPreviewOpen ? "收合預覽" : "預覽報告"]);

    const aiDownloadMdBtn = el("button", {
      class: "btn btn-sm btn-outline",
      type: "button",
      title: "下載 Markdown 診斷報告，可直接上傳檔案給 AI 分析",
      onClick: () => {
        const md = getAiMarkdown();
        const tag = run.outcome === "cleared" ? `clear_${startFloor}-${endFloor}F` : `stop_${run.stoppedAtFloor}F`;
        downloadTextFile(md, `RO-idle_tower_AI_${tag}.md`, "text/markdown;charset=utf-8");
      },
    }, ["下載 .md"]);

    const aiDownloadJsonBtn = el("button", {
      class: "btn btn-sm btn-outline",
      type: "button",
      title: "下載完整結構化 JSON（含各層完整戰鬥步驟與設定），適合進階 AI 解析",
      onClick: () => {
        const data = buildTowerAiJson(lastResult, { trialIndex: selectedTrialIdx, towerInfo });
        const tag = run.outcome === "cleared" ? `clear_${startFloor}-${endFloor}F` : `stop_${run.stoppedAtFloor}F`;
        downloadTextFile(JSON.stringify(data, null, 2), `RO-idle_tower_AI_${tag}.json`, "application/json;charset=utf-8");
      },
    }, ["下載完整 .json"]);

    const parts = [
      el("div", { class: "panel-head" }, [
        el("div", {}, [
          el("h2", {}, [`終結塔模擬結果（${startFloor}～${endFloor}F · ${lastResult.partySize} 人隊伍）`]),
          el("p", { class: "hint" }, [
            infiniteSupplies ? "已開啟「無限補給試算」模式。" : "依各隊員實際背包與設定的藥水／藍礦／葉子／箭矢數量計算。",
          ]),
        ]),
        el("div", { class: "panel-head-actions tower-ai-export-bar" }, [
          aiCopyBtn,
          aiPreviewBtn,
          aiDownloadMdBtn,
          aiDownloadJsonBtn,
        ]),
      ]),
    ];

    if (aiPreviewOpen) {
      const md = getAiMarkdown();
      const lineCount = md.split("\n").length;
      parts.push(el("div", { class: "tower-ai-preview" }, [
        el("div", { class: "tower-ai-preview-head" }, [
          el("span", { class: "hint" }, [
            `AI 診斷報告（Markdown · ${fmtNum(md.length)} 字元 / ${fmtNum(lineCount)} 行）— 可直接全選貼給 ChatGPT／Claude／Gemini 解析卡關或陣亡原因`,
          ]),
          el("button", {
            class: "btn btn-xs btn-outline",
            type: "button",
            onClick: () => {
              const ta = ctx.$("tower-ai-preview-text");
              if (ta) { ta.focus(); ta.select(); }
            },
          }, ["全選文字"]),
        ]),
        el("textarea", {
          id: "tower-ai-preview-text",
          class: "tower-ai-preview-text",
          readonly: true,
          rows: "14",
        }, [md]),
      ]));
    }

    // P1 #7: Actionable rule-based top diagnostics (max 4 high-signal recommendations with jump + rerun CTAs)
    const diagItems = [];
    const findPartyMemberByReport = rep => party.find(p => p.id === rep?.id) || party.find(p => rep?.rawName && p.name === rep.rawName);
    const stopFloor = run.floors.find(f => f.status !== "cleared");

    if (stopFloor) {
      const hotCount = trials > 1
        ? (summary.stopDistribution.find(x => x.floor === stopFloor.floor)?.count ?? 1)
        : 1;
      const freqTag = trials > 1 ? ` ${hotCount}/${trials} 輪` : "";
      const firstDeath = stopFloor.deaths?.[0];
      if (stopFloor.status === "wipe" || stopFloor.status === "retreat") {
        const victim = firstDeath ? run.members.find(m => m.id === firstDeath.memberId || m.name === firstDeath.memberName) : null;
        const protNote = firstDeath?.protectionNote ? `（${firstDeath.protectionNote}）` : "";
        const targetMem = findPartyMemberByReport(victim);
        diagItems.push({
          tone: "danger",
          title: `${stopFloor.floor}F ${stopFloor.status === "wipe" ? "團滅" : "撤退"}${freqTag}`,
          detail: firstDeath
            ? `首位倒下：${firstDeath.memberName} 遭 ${firstDeath.monsterName}${firstDeath.skill ? `「${firstDeath.skill}」` : ""}擊倒${protNote}`
            : run.stopReasonText,
          actionLabel: targetMem ? `開 ${targetMem.name} 塔設定` : null,
          onAction: targetMem ? () => openMemberSettingsById(targetMem.id) : null,
        });
      } else {
        const hs = stopFloor.hitStats;
        const why = stopFloor.stallReasons?.join("、") || "輸出不足或被擋下";
        const extra = hs ? `（命中 ${hs.hits} / 落空 ${hs.misses} / 格擋 ${hs.guards} / 免疫 ${hs.immunes}）` : "";
        diagItems.push({
          tone: "danger",
          title: `${stopFloor.floor}F ${stopFloor.status === "stuck" ? "卡關" : "超時"}${freqTag}`,
          detail: `${why}${extra} → 請檢查換箭／屬性與破防手段`,
        });
      }
    }

    // Check first supply depletion across party members
    const depletedList = [];
    for (const m of run.members) {
      for (const u of m.supplyLedger || []) {
        if (u.firstDepletedFloor != null) {
          depletedList.push({ member: m, entry: u });
        }
      }
    }
    depletedList.sort((a, b) => (a.entry.firstDepletedFloor ?? 999) - (b.entry.firstDepletedFloor ?? 999));
    if (depletedList.length) {
      const top = depletedList[0];
      const targetMem = findPartyMemberByReport(top.member);
      diagItems.push({
        tone: "warn",
        title: `${top.member.name} 的「${top.entry.name}」於 ${top.entry.firstDepletedFloor}F 耗盡`,
        detail: `出發 ${fmtNum(top.entry.startQty)} ＋ 補 ${fmtNum(top.entry.autoRefillQty)} − 用 ${fmtNum(top.entry.usedQty)} = 0（全隊共 ${depletedList.length} 項缺貨）→ 提高攜帶量或開每 5 樓分段補給`,
        actionLabel: targetMem ? `調 ${targetMem.name} 補給` : null,
        onAction: targetMem ? () => openMemberSettingsById(targetMem.id, true) : null,
      });
    }

    // Check Sniper Sharp Shooting SP-starved ratio
    const spStarved = run.members.find(m => (m.sharpShootingSpStarvedRatio ?? 0) >= 0.15);
    if (spStarved) {
      const targetMem = findPartyMemberByReport(spStarved);
      diagItems.push({
        tone: "warn",
        title: `${spStarved.name} 銳利射擊交戰中 SP 不足達 ${(spStarved.sharpShootingSpStarvedRatio * 100).toFixed(0)}%`,
        detail: "建議提高補 SP 藥水門檻或確認舞孃「為您服務」／教授「心神互換」覆蓋率",
        actionLabel: targetMem ? `開 ${targetMem.name} 塔設定` : null,
        onAction: targetMem ? () => openMemberSettingsById(targetMem.id) : null,
      });
    }

    // Check heavy immune / miss / guard floors ("打不到 vs 打不動")
    const badHitFloor = run.floors.find(f => f.hitStats && (f.hitStats.immunes >= 20 || f.hitStats.guards >= 25 || (f.hitStats.hits + f.hitStats.misses >= 30 && f.hitStats.misses / (f.hitStats.hits + f.hitStats.misses) >= 0.25)));
    if (badHitFloor && diagItems.length < 4) {
      const hs = badHitFloor.hitStats;
      const reason = hs.immunes >= 20 ? `屬性無效 ${hs.immunes} 次（打不動：請換屬性箭／武器）`
        : hs.guards >= 25 ? `被格擋 ${hs.guards} 次（光之障壁／暗壁：改近戰或魔法）`
        : `落空 ${hs.misses} 次（打不到：提高 HIT／必中技）`;
      diagItems.push({
        tone: "warn",
        title: `${badHitFloor.floor}F 輸出受阻`,
        detail: `${reason}（命中 ${hs.hits} / 有效傷害 ${fmtNum(hs.effectiveDamage)}）`,
        actionLabel: `看 ${badHitFloor.floor}F 紀錄`,
        onAction: () => {
          selectedLogFloor = badHitFloor.floor;
          logPage = 0;
          renderResults();
          ctx.$("tower-log-panel")?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
        },
      });
    }

    // Check overweight >= 90% or unplayed Bard/Dancer songs
    const overweightMem = run.members.find(m => (m.startWeightPercent ?? 0) >= 90);
    if (overweightMem && diagItems.length < 4) {
      const targetMem = findPartyMemberByReport(overweightMem);
      diagItems.push({
        tone: "danger",
        title: `${overweightMem.name} 進場負重 ${overweightMem.startWeightPercent}%（無法攻擊施法）`,
        detail: "請減少藥水或箭矢攜帶量至負重 89% 以下",
        actionLabel: targetMem ? `減 ${targetMem.name} 攜帶量` : null,
        onAction: targetMem ? () => openMemberSettingsById(targetMem.id, true) : null,
      });
    }

    if (diagItems.length) {
      parts.push(el("section", { class: "tower-diag-box", "aria-label": "規則式快速診斷" }, [
        el("div", { class: "tower-diag-head" }, [
          el("strong", {}, ["⚡ 關鍵診斷與建議調整"]),
          el("button", {
            type: "button", class: "btn btn-sm btn-primary",
            onClick: () => runSimulation(),
          }, ["↻ 改完再跑一次"]),
        ]),
        el("div", { class: "tower-diag-list" }, diagItems.slice(0, 4).map(d => el("div", { class: `tower-diag-card is-${d.tone}` }, [
          el("div", { class: "tower-diag-body" }, [
            el("strong", {}, [d.title]),
            el("span", { class: "hint" }, [d.detail]),
          ]),
          d.actionLabel && d.onAction ? el("button", {
            type: "button", class: "btn btn-sm btn-outline",
            onClick: d.onAction,
          }, [d.actionLabel]) : null,
        ]))),
      ]));
    }

    const supplyBadgeText = infiniteSupplies
      ? "補給模式：無限補給"
      : (lastResult.refillEveryNFloors > 0
        ? (lastResult.refillEveryNFloors === 25 ? "補給模式：分段檢查點回補至出發帶量" : `補給模式：每 ${lastResult.refillEveryNFloors} 樓回補至出發帶量`)
        : "補給模式：全程單趟帶量（不含中途補貨）");
    parts.push(el("div", { class: "tower-supply-mode-bar" }, [
      el("span", { class: "pill pill-soft" }, [supplyBadgeText]),
    ]));

    parts.push(kpiGrid);

    // Multi-trial stop hotspot distribution
    if (trials > 1 && summary.stopDistribution.length) {
      parts.push(el("div", { class: "tower-hotspot-box" }, [
        el("strong", {}, ["多輪止步熱點樓層："]),
        ...summary.stopDistribution.map(item => el("span", { class: "pill pill-warn" }, [
          `第 ${item.floor} 樓 ×${item.count}`,
        ])),
      ]));
    }

    // Trial switcher
    if (trials > 1) {
      parts.push(el("div", { class: "tower-trial-tabs" }, runs.map((r, i) => el("button", {
        class: `btn btn-sm ${i === selectedTrialIdx ? "btn-primary" : "btn-outline"}`,
        type: "button",
        onClick: () => { selectedTrialIdx = i; renderResults(); },
      }, [`第 ${i + 1} 輪（${r.outcome === "cleared" ? "通關" : `止步 ${r.stoppedAtFloor}F`}）`]))));
    }

    // Stop reason / official stall diagnosis banner
    const bannerClass = run.outcome === "cleared" ? "tower-outcome-banner is-ok" : "tower-outcome-banner is-fail";
    const bannerNodes = [el("strong", {}, [run.stopReasonText])];
    if (stopFloor?.stallCounts) {
      const sc = stopFloor.stallCounts;
      bannerNodes.push(el("div", { class: "hint" }, [
        `卡關期間統計：命中 ${sc.hits}、落空 ${sc.miss}、格擋 ${sc.guard}、屬性無效 ${sc.immune}、對必打怪傷害 ${fmtNum(sc.dmg)}、怪物補血 ${fmtNum(sc.heal)}`,
      ]));
    }
    if (stopFloor?.remainingMobs?.length) {
      bannerNodes.push(el("div", { class: "hint" }, [
        "剩餘必打怪：",
        stopFloor.remainingMobs.map(m => `${m.name} ×${m.count}${m.hpPct != null && m.hpPct < 100 ? `（剩 ${m.hpPct}%）` : ""}`).join("、"),
      ]));
    }
    parts.push(el("div", { class: bannerClass }, bannerNodes));

    // Party member stats table (desktop table / mobile 1-card-per-member)
    parts.push(el("h3", { class: "tower-subhead" }, ["隊伍成員統計"]));
    parts.push(el("div", { class: "table-scroll tower-members-table" }, [
      el("table", {}, [
        el("thead", {}, [el("tr", {}, [
          el("th", {}, ["隊員"]),
          el("th", {}, ["總輸出 / DPS（佔比）"]),
          el("th", {}, ["承受傷害"]),
          el("th", {}, ["治療量"]),
          el("th", {}, ["擊殺 / 陣亡 / 復活"]),
          el("th", {}, ["消耗品"]),
        ])]),
        el("tbody", {}, run.members.map(m => el("tr", {}, [
          el("td", { "data-label": "隊員" }, [
            el("strong", {}, [m.name]),
            el("div", { class: "hint" }, [
              `${jobName(m.job)} Lv.${m.baseLv} · ${m.aliveAtEnd ? "存活" : "陣亡"}`,
              m.startWeightPercent != null ? ` · 負重 ${m.startWeightPercent}%` : "",
            ]),
            m.startWeightPercent >= 90 ? el("span", { class: "pill pill-danger" }, ["⚠ 負重 ≥90% 無法攻擊"]) : null,
          ]),
          el("td", { "data-label": "輸出 / DPS" }, [
            el("div", {}, [`${fmtNum(m.damageDealt)} (${fmtNum(m.dps)}/s)`]),
            el("div", { class: "share-bar-wrap" }, [
              el("div", { class: "share-bar" }, [el("div", { class: "share-bar-fill", style: `width:${(m.damageShare * 100).toFixed(1)}%` })]),
              el("span", {}, [`${(m.damageShare * 100).toFixed(1)}%`]),
            ]),
          ]),
          el("td", { "data-label": "承受傷害" }, [fmtNum(m.damageTaken)]),
          el("td", { "data-label": "治療量" }, [fmtNum(m.healingDone)]),
          el("td", { "data-label": "擊殺 / 陣亡 / 復活" }, [`${m.kills} 殺 / ${m.deaths} 死 / ${m.revivesGiven} 救`]),
          el("td", { class: "tower-used-cell", "data-label": "補給對帳" }, [
            m.supplyLedger?.length
              ? el("div", { class: "tower-ledger-mini" }, m.supplyLedger.slice(0, 4).map(u => el("div", { class: u.depleted ? "is-depleted" : "" }, [
                  `${u.name}：${fmtNum(u.startQty)}${u.autoRefillQty ? `+補${fmtNum(u.autoRefillQty)}` : ""}−用${fmtNum(u.usedQty)}=剩${fmtNum(u.endQty)}`,
                  u.firstDepletedFloor != null ? ` ⚠${u.firstDepletedFloor}F缺貨` : "",
                ])))
              : (m.consumablesUsed.length
                ? m.consumablesUsed.slice(0, 5).map(u => `${u.name}×${fmtNum(u.qty)}`).join("、")
                : "—"),
          ]),
        ]))),
      ]),
    ]));

    // Collapsible full supply ledger table across all members (P1 #8)
    const ledgerRows = run.members.flatMap(m => (m.supplyLedger || []).map(u => ({ memberName: m.name, ...u })));
    if (ledgerRows.length) {
      parts.push(el("details", { class: "mini-details tower-ledger-details" }, [
        el("summary", {}, [`完整逐人補給對帳表（共 ${ledgerRows.length} 筆${ledgerRows.some(r => r.firstDepletedFloor != null) ? " · ⚠ 有缺貨" : ""}）`]),
        el("div", { class: "table-scroll" }, [
          el("table", {}, [
            el("thead", {}, [el("tr", {}, [
              el("th", {}, ["隊員"]),
              el("th", {}, ["品項"]),
              el("th", {}, ["出發"]),
              el("th", {}, ["分段／自補"]),
              el("th", {}, ["消耗"]),
              el("th", {}, ["期末"]),
              el("th", {}, ["首次缺貨"]),
            ])]),
            el("tbody", {}, ledgerRows.map(r => el("tr", { class: r.depleted ? "is-boss-row" : "" }, [
              el("td", {}, [r.memberName]),
              el("td", {}, [r.name]),
              el("td", {}, [fmtNum(r.startQty)]),
              el("td", {}, [fmtNum(r.autoRefillQty)]),
              el("td", {}, [fmtNum(r.usedQty)]),
              el("td", {}, [fmtNum(r.endQty)]),
              el("td", {}, [r.firstDepletedFloor != null ? el("span", { class: "pill pill-danger" }, [`${r.firstDepletedFloor}F`]) : "—"]),
            ]))),
          ]),
        ]),
      ]));
    }

    // Floor-by-floor report
    const filteredFloors = run.floors.filter(f => {
      if (floorFilter === "boss") return f.isBossFloor || f.status !== "cleared";
      if (floorFilter === "issues") return f.deaths.length > 0 || f.status !== "cleared";
      return true;
    });

    parts.push(el("div", { class: "tower-floors-head" }, [
      el("h3", { class: "tower-subhead" }, [`逐層戰報（顯示 ${filteredFloors.length} / ${run.floors.length} 層）`]),
      el("div", { class: "btn-row" }, [
        ["all", "全部樓層"],
        ["boss", "Boss 層"],
        ["issues", "陣亡／卡關層"],
      ].map(([key, label]) => el("button", {
        class: `btn btn-sm ${floorFilter === key ? "btn-primary" : "btn-outline"}`,
        type: "button",
        onClick: () => { floorFilter = key; renderResults(); },
      }, [label]))),
    ]));

    parts.push(el("div", { class: "table-scroll tower-floors-table" }, [
      el("table", {}, [
        el("thead", {}, [el("tr", {}, [
          el("th", {}, ["樓層"]),
          el("th", { class: "tower-col-desktop" }, ["Boss / 怪數"]),
          el("th", {}, ["狀態"]),
          el("th", {}, ["耗時"]),
          el("th", { class: "tower-col-desktop" }, ["有效輸出 / 承傷 / 治療"]),
          el("th", { class: "tower-col-desktop" }, ["命中 / 落空 / 格擋 / 免疫"]),
          el("th", { class: "tower-col-desktop" }, ["陣亡與復活紀錄"]),
          el("th", {}, ["詳情"]),
        ])]),
        el("tbody", {}, filteredFloors.length ? filteredFloors.map(f => {
          const statusMap = {
            cleared: f.deaths.length ? ["通關（有陣亡）", "pill-warn"] : ["通關", "pill-ok"],
            wipe: ["團滅", "pill-danger"],
            stuck: ["卡關", "pill-danger"],
            floorCap: ["超時", "pill-danger"],
            retreat: ["撤退", "pill-warn"],
          };
          const [stLabel, stCls] = statusMap[f.status] || [f.status, ""];
          const eventNotes = [];
          for (const d of f.deaths) {
            const detail = d.skill ? `${d.monsterName}（${d.skill}${d.damage ? ` ${fmtNum(d.damage)}` : ""}）` : `${d.monsterName}${d.damage ? `（${fmtNum(d.damage)}）` : ""}`;
            eventNotes.push(`☠ ${d.memberName} 遭 ${detail} 擊倒`);
          }
          for (const r of f.revives) {
            const how = REVIVE_METHOD_ZH[r.method] || r.method;
            eventNotes.push(`✚ ${r.memberName} ${how}${r.byName ? `（${r.byName}）` : ""}`);
          }
          if (f.stallReasons?.length) {
            eventNotes.push(`⚠ ${f.stallReasons.join("；")}`);
          }
          const isPickedLog = selectedLogFloor === f.floor;
          return el("tr", { class: `${f.isBossFloor ? "is-boss-row" : ""}${isPickedLog ? " is-selected-floor" : ""}` }, [
            el("td", {}, [
              el("strong", {}, [`${f.floor}F`]),
              f.bossNames.length ? el("div", { class: "tower-boss-name tower-only-mobile" }, [f.bossNames.join("、")]) : null,
            ]),
            el("td", { class: "tower-col-desktop" }, [
              f.bossNames.length ? el("div", { class: "tower-boss-name" }, [f.bossNames.join("、")]) : null,
              el("span", { class: "hint" }, [`${f.mobTotal} 隻`]),
            ]),
            el("td", {}, [el("span", { class: `pill tower-status-pill ${stCls}` }, [stLabel])]),
            el("td", {}, [fmtTime(f.elapsedMs)]),
            el("td", { class: "tower-num-cell tower-col-desktop" }, [`${fmtNum(f.damageDealt)} / ${fmtNum(f.damageTaken)} / ${fmtNum(f.healingDone)}`]),
            el("td", { class: "tower-num-cell tower-col-desktop" }, [
              f.hitStats
                ? el("span", { class: (f.hitStats.immunes > 0 || f.hitStats.guards >= 10) ? "tower-hit-warn" : "" }, [
                    `中${f.hitStats.hits} / 空${f.hitStats.misses} / 擋${f.hitStats.guards} / 免${f.hitStats.immunes}`,
                  ])
                : "—",
            ]),
            el("td", { class: "tower-events-cell tower-col-desktop" }, [eventNotes.length ? eventNotes.join("；") : "—"]),
            el("td", { class: "tower-num-cell" }, [
              el("button", {
                class: `btn btn-sm ${isPickedLog ? "btn-primary" : "btn-outline"}`,
                type: "button",
                onClick: () => {
                  selectedLogFloor = f.floor;
                  logPage = 0;
                  logShowAll = false;
                  renderResults();
                  ctx.$("tower-log-panel")?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
                },
              }, [`${fmtNum(f.steps ?? 0)} 步 · 查看`]),
            ]),
          ]);
        }) : [el("tr", {}, [el("td", { colspan: "8", class: "hint" }, ["此篩選條件下沒有符合的樓層。"])])]),
      ]),
    ]));

    // Interactive Step-by-Step Battle Log Viewer
    if (run.floors.length) {
      if (!run.floors.some(f => f.floor === selectedLogFloor)) {
        selectedLogFloor = run.floors[run.floors.length - 1].floor;
      }
      const activeFloor = run.floors.find(f => f.floor === selectedLogFloor) || run.floors[run.floors.length - 1];
      const allLogs = activeFloor.logs || [];
      const q = logSearchText.trim().toLowerCase();
      const visibleLogs = allLogs.filter(entry => {
        if (logKindFilter === "key" && !entry.key) return false;
        if (logKindFilter === "player" && entry.kind !== "player") return false;
        if (logKindFilter === "incoming" && entry.kind !== "incoming" && entry.kind !== "monster" && entry.kind !== "death") return false;
        if (logKindFilter === "support" && entry.kind !== "heal" && entry.kind !== "buff") return false;
        if (logKindFilter === "equip" && entry.kind !== "equip") return false;
        if (logActorFilter && entry.actor !== logActorFilter) return false;
        if (q && !entry.text.toLowerCase().includes(q) && !(entry.actor || "").toLowerCase().includes(q)) return false;
        return true;
      });

      const floorSel = el("select", {
        class: "tower-mini-select",
        "aria-label": "選擇要檢視步驟紀錄的樓層",
        onChange: e => { selectedLogFloor = Number(e.target.value); logPage = 0; logShowAll = false; renderResults(); },
      }, run.floors.map(f => el("option", {
        value: String(f.floor),
        selected: f.floor === activeFloor.floor,
      }, [
        `第 ${f.floor} 樓${f.bossNames.length ? `（${f.bossNames.join("、")}）` : ""} · ${fmtNum(f.steps ?? 0)} 步${f.status !== "cleared" ? " [未通關]" : ""}`,
      ])));

      const actorSel = el("select", {
        class: "tower-mini-select",
        "aria-label": "依隊員篩選步驟",
        onChange: e => { logActorFilter = e.target.value; logPage = 0; renderResults(); },
      }, [
        el("option", { value: "", selected: !logActorFilter }, ["全部隊員"]),
        ...run.members.map(m => el("option", { value: m.name, selected: logActorFilter === m.name }, [m.name])),
      ]);

      const searchInput = el("input", {
        type: "search",
        class: "tower-log-search",
        placeholder: "搜尋技能／怪物／關鍵字…",
        value: logSearchText,
        onInput: e => { logSearchText = e.target.value; logPage = 0; renderLogListOnly(activeFloor); },
      });

      const fmtStepTime = ms => {
        const totalSec = (Number(ms) || 0) / 1000;
        const m = Math.floor(totalSec / 60);
        const s = (totalSec % 60).toFixed(1).padStart(4, "0");
        return `${m}:${s}`;
      };

      const renderLogLines = entries => entries.length
        ? entries.map(entry => el("li", { "data-kind": entry.kind, ...(entry.key ? { "data-key": "1" } : {}) }, [
          el("span", { class: "tower-log-step" }, [`#${entry.step}`]),
          el("time", {}, [fmtStepTime(entry.atMs)]),
          el("span", { class: "tower-log-text" }, [entry.text]),
          el("span", { class: "tower-log-vitals" }, [
            entry.hp != null ? `HP ${fmtNum(entry.hp)} / SP ${fmtNum(entry.sp ?? 0)}` : "",
          ]),
        ]))
        : [el("li", { "data-kind": "system" }, ["", "", "沒有符合篩選條件的步驟紀錄。", ""])];

      const sliceLogWindow = list => {
        if (logShowAll || list.length <= LOG_PAGE_SIZE) {
          return { slice: list, totalPages: 1, page: 0, startIdx: list.length ? 1 : 0, endIdx: list.length };
        }
        const totalPages = Math.max(1, Math.ceil(list.length / LOG_PAGE_SIZE));
        const page = Math.max(0, Math.min(totalPages - 1, logPage));
        logPage = page;
        const from = page * LOG_PAGE_SIZE;
        const to = Math.min(list.length, from + LOG_PAGE_SIZE);
        return { slice: list.slice(from, to), totalPages, page, startIdx: from + 1, endIdx: to };
      };

      const buildLogPager = (floorObj, totalCount, win) => {
        if (totalCount <= LOG_PAGE_SIZE) return null;
        return el("div", { id: "tower-log-pager", class: "tower-log-pager" }, [
          el("button", {
            type: "button", class: "btn btn-sm btn-outline",
            disabled: logShowAll || win.page <= 0,
            onClick: () => { logPage = Math.max(0, win.page - 1); renderLogListOnly(floorObj); },
          }, ["◀ 上一頁"]),
          el("span", { class: "hint" }, [
            logShowAll
              ? `全部顯示（共 ${fmtNum(totalCount)} 筆）`
              : `第 ${win.page + 1} / ${win.totalPages} 頁（第 ${fmtNum(win.startIdx)}–${fmtNum(win.endIdx)} / 共 ${fmtNum(totalCount)} 筆）`,
          ]),
          el("button", {
            type: "button", class: "btn btn-sm btn-outline",
            disabled: logShowAll || win.page >= win.totalPages - 1,
            onClick: () => { logPage = Math.min(win.totalPages - 1, win.page + 1); renderLogListOnly(floorObj); },
          }, ["下一頁 ▶"]),
          el("button", {
            type: "button", class: "btn btn-sm btn-ghost",
            disabled: logShowAll || win.page >= win.totalPages - 1,
            onClick: () => { logPage = win.totalPages - 1; renderLogListOnly(floorObj); },
          }, ["跳到最後"]),
          el("button", {
            type: "button", class: "btn btn-sm btn-ghost",
            onClick: () => { logShowAll = !logShowAll; renderLogListOnly(floorObj); },
          }, [logShowAll ? `改回分頁（每頁 ${LOG_PAGE_SIZE} 筆）` : "一次顯示全部"]),
        ]);
      };

      function renderLogListOnly(floorObj) {
        const ol = ctx.$("tower-log-list");
        const meta = ctx.$("tower-log-count");
        const pagerHost = ctx.$("tower-log-pager-host");
        if (!ol) return;
        const ql = logSearchText.trim().toLowerCase();
        const filtered = (floorObj.logs || []).filter(entry => {
          if (logKindFilter === "key" && !entry.key) return false;
          if (logKindFilter === "player" && entry.kind !== "player") return false;
          if (logKindFilter === "incoming" && entry.kind !== "incoming" && entry.kind !== "monster" && entry.kind !== "death") return false;
          if (logKindFilter === "support" && entry.kind !== "heal" && entry.kind !== "buff") return false;
          if (logKindFilter === "equip" && entry.kind !== "equip") return false;
          if (logActorFilter && entry.actor !== logActorFilter) return false;
          if (ql && !entry.text.toLowerCase().includes(ql) && !(entry.actor || "").toLowerCase().includes(ql)) return false;
          return true;
        });
        const win = sliceLogWindow(filtered);
        ol.replaceChildren(...renderLogLines(win.slice));
        if (pagerHost) {
          const pager = buildLogPager(floorObj, filtered.length, win);
          pagerHost.replaceChildren(...(pager ? [pager] : []));
        }
        if (meta) {
          const trunc = (floorObj.logTotal ?? 0) > (floorObj.logs?.length ?? 0)
            ? `（本層共 ${fmtNum(floorObj.logTotal)} 筆，受上限保留 ${fmtNum(floorObj.logs.length)} 筆）`
            : "";
          meta.textContent = `引擎共 ${fmtNum(floorObj.steps ?? 0)} 步 · 符合 ${fmtNum(filtered.length)} 筆（本頁顯示 ${fmtNum(win.slice.length)} 筆）${trunc}`;
        }
      }

      const initWin = sliceLogWindow(visibleLogs);
      const truncNote = (activeFloor.logTotal ?? 0) > allLogs.length
        ? `（本層共 ${fmtNum(activeFloor.logTotal)} 筆，受上限保留 ${fmtNum(allLogs.length)} 筆）`
        : "";

      const copyBtn = el("button", {
        class: "btn btn-sm btn-outline",
        type: "button",
        onClick: async () => {
          const lines = visibleLogs.map(e =>
            `[步#${e.step} ${fmtStepTime(e.atMs)}] ${e.text}${e.hp != null ? ` (HP ${e.hp} / SP ${e.sp ?? 0})` : ""}`
          ).join("\n");
          try {
            await navigator.clipboard.writeText(`=== 魔物終結塔 第 ${activeFloor.floor} 樓戰鬥紀錄（${visibleLogs.length} 筆）===\n${lines}`);
            copyBtn.textContent = "已複製 ✓";
            setTimeout(() => { copyBtn.textContent = "複製本層紀錄"; }, 1800);
          } catch {
            setTowerStatus("瀏覽器不允許自動複製，請手動選取複製。", "error");
          }
        },
      }, ["複製本層紀錄"]);

      const copyAiFloorBtn = el("button", {
        class: "btn btn-sm btn-outline",
        type: "button",
        title: "複製本層怪物資訊、陣亡紀錄、戰鬥步驟與隊伍設定，直接貼給 AI 分析單層問題",
        onClick: async () => {
          const md = buildTowerFloorAiMarkdown(lastResult, {
            trialIndex: selectedTrialIdx,
            floorNumber: activeFloor.floor,
            towerInfo,
            getJobName: jobName,
          });
          try {
            await navigator.clipboard.writeText(md);
            copyAiFloorBtn.textContent = "已複製本層 AI 報告 ✓";
            setTimeout(() => { copyAiFloorBtn.textContent = "複製本層給 AI"; }, 1800);
          } catch {
            setTowerStatus("瀏覽器不允許自動複製，請改用上方「預覽報告」或「下載 .md」。", "error");
          }
        },
      }, ["複製本層給 AI"]);

      parts.push(el("section", { id: "tower-log-panel", class: "tower-log-panel" }, [
        el("div", { class: "tower-log-head" }, [
          el("div", { class: "tower-log-title-row" }, [
            el("h3", { class: "tower-subhead" }, ["逐層模擬步驟紀錄"]),
            floorSel,
            copyBtn,
            copyAiFloorBtn,
          ]),
          el("p", { id: "tower-log-count", class: "hint" }, [
            `引擎共 ${fmtNum(activeFloor.steps ?? 0)} 步 · 符合 ${fmtNum(visibleLogs.length)} 筆（本頁顯示 ${fmtNum(initWin.slice.length)} 筆）${truncNote}`,
          ]),
        ]),
        el("div", { class: "tower-log-filters" }, [
          el("div", { class: "btn-row" }, [
            ["all", "全部"],
            ["key", "關鍵事件"],
            ["player", "輸出"],
            ["incoming", "承傷／怪物技"],
            ["support", "補血／Buff／喝水"],
            ["equip", "換裝"],
          ].map(([k, label]) => el("button", {
            class: `btn btn-sm ${logKindFilter === k ? "btn-primary" : "btn-outline"}`,
            type: "button",
            onClick: () => { logKindFilter = k; logPage = 0; renderResults(); },
          }, [label]))),
          actorSel,
          searchInput,
        ]),
        el("div", { id: "tower-log-pager-host" }, [buildLogPager(activeFloor, visibleLogs.length, initWin)]),
        el("ol", { id: "tower-log-list", class: "tower-log-list" }, renderLogLines(initWin.slice)),
      ]));
    }

    host.replaceChildren(...parts);
  }

  async function refreshRunHistory() {
    runHistory = await listTowerRunHistory();
    if (runHistory.length >= 2) {
      if (!runHistory.some(r => r.id === compareRunBId)) compareRunBId = runHistory[0].id;
      if (!runHistory.some(r => r.id === compareRunAId) || compareRunAId === compareRunBId) {
        compareRunAId = runHistory.find(r => r.id !== compareRunBId)?.id || "";
      }
    } else {
      compareRunAId = "";
      compareRunBId = "";
    }
    renderHistoryPanel();
  }

  function renderHistoryPanel() {
    const host = ctx.$("tower-history");
    if (!host) return;
    if (!runHistory.length) {
      host.hidden = true;
      host.replaceChildren();
      return;
    }
    host.hidden = false;

    const fmtSavedAt = ts => new Date(ts).toLocaleString("zh-TW", {
      hour12: false, month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit",
    });
    const fmtDelta = (val, unit = "", invertGood = false) => {
      if (!val) return `0${unit}`;
      const sign = val > 0 ? "+" : "";
      const cls = (invertGood ? val < 0 : val > 0) ? "tower-delta-good" : "tower-delta-bad";
      return el("span", { class: cls }, [`${sign}${fmtNum(val)}${unit}`]);
    };

    const head = el("div", { class: "panel-head" }, [
      el("div", {}, [
        el("h3", {}, [`歷史模擬紀錄（保留最近 ${runHistory.length} / 10 場）`]),
        el("p", { class: "hint" }, ["重整頁面不遺失；可載入任一場檢視，或選兩場比較改動前後的通關樓層、耗時與陣亡變化。"]),
      ]),
      el("button", {
        type: "button", class: "btn btn-sm btn-danger-ghost",
        onClick: async () => {
          if (!confirm("確定清除全部終結塔歷史模擬紀錄？")) return;
          await clearTowerRunHistory();
          await refreshRunHistory();
        },
      }, ["清除歷史"]),
    ]);

    const listRows = runHistory.map(rec => {
      const outcomeText = rec.outcome === "cleared" ? `通關 ${rec.highestClearedFloor}F` : `止步 ${rec.stoppedAtFloor ?? "?"}F`;
      const isA = compareRunAId === rec.id;
      const isB = compareRunBId === rec.id;
      return el("div", { class: "tower-history-row" }, [
        el("div", { class: "tower-history-meta" }, [
          el("strong", {}, [rec.label]),
          el("span", { class: `pill tower-status-pill ${rec.outcome === "cleared" ? "pill-ok" : "pill-danger"}` }, [outcomeText]),
          el("span", { class: "hint" }, [
            `${fmtSavedAt(rec.savedAt)} · 耗時 ${fmtTime(rec.avgElapsedMs)} · 陣亡 ${Number(rec.avgDeaths || 0).toFixed(1)} 次`,
          ]),
        ]),
        el("div", { class: "btn-row" }, [
          el("button", {
            type: "button", class: "btn btn-sm btn-outline",
            onClick: () => {
              lastResult = rec.result;
              selectedTrialIdx = 0;
              const fls = rec.result.runs?.[0]?.floors ?? [];
              selectedLogFloor = fls.length ? fls[fls.length - 1].floor : null;
              logPage = 0;
              renderResults();
              ctx.$("tower-result")?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
            },
          }, ["載入檢視"]),
          runHistory.length >= 2 ? el("button", {
            type: "button", class: `btn btn-sm ${isA ? "btn-primary" : "btn-ghost"}`,
            onClick: () => { compareRunAId = rec.id; renderHistoryPanel(); },
          }, [isA ? "基準 A ✓" : "設為 A"]) : null,
          runHistory.length >= 2 ? el("button", {
            type: "button", class: `btn btn-sm ${isB ? "btn-primary" : "btn-ghost"}`,
            onClick: () => { compareRunBId = rec.id; renderHistoryPanel(); },
          }, [isB ? "比較 B ✓" : "設為 B"]) : null,
        ]),
      ]);
    });

    const nodes = [head, el("div", { class: "tower-history-list" }, listRows)];

    if (runHistory.length >= 2 && compareRunAId && compareRunBId && compareRunAId !== compareRunBId) {
      const recA = runHistory.find(r => r.id === compareRunAId);
      const recB = runHistory.find(r => r.id === compareRunBId);
      const diff = compareTowerRuns(recA, recB);
      if (diff) {
        const secDiff = Math.round(diff.deltas.elapsedMs / 1000);
        nodes.push(el("div", { class: "tower-compare-box" }, [
          el("strong", {}, [`兩場比較：A（${diff.a.label}）vs B（${diff.b.label}）`]),
          el("div", { class: "kpi-grid" }, [
            el("div", { class: "kpi-card" }, [
              el("span", { class: "kpi-label" }, ["最高樓層變化 (B−A)"]),
              el("strong", { class: "kpi-val kpi-val-sm" }, [`${diff.a.highestFloor}F → ${diff.b.highestFloor}F (`, fmtDelta(diff.deltas.highestFloor, "F"), ")"]),
            ]),
            el("div", { class: "kpi-card" }, [
              el("span", { class: "kpi-label" }, ["總耗時變化 (B−A)"]),
              el("strong", { class: "kpi-val kpi-val-sm" }, [`${fmtTime(diff.a.elapsedMs)} → ${fmtTime(diff.b.elapsedMs)} (`, fmtDelta(secDiff, "s", true), ")"]),
            ]),
            el("div", { class: "kpi-card" }, [
              el("span", { class: "kpi-label" }, ["總陣亡變化 (B−A)"]),
              el("strong", { class: "kpi-val kpi-val-sm" }, [`${diff.a.deaths} → ${diff.b.deaths} (`, fmtDelta(diff.deltas.deaths, "次", true), ")"]),
            ]),
          ]),
          diff.memberDiffs.length ? el("details", { class: "mini-details" }, [
            el("summary", {}, [`查看逐隊員輸出／承傷／陣亡差異（${diff.memberDiffs.length} 人）`]),
            el("div", { class: "table-scroll" }, [
              el("table", {}, [
                el("thead", {}, [el("tr", {}, [
                  el("th", {}, ["隊員"]),
                  el("th", {}, ["DPS 變化"]),
                  el("th", {}, ["承傷變化"]),
                  el("th", {}, ["陣亡變化"]),
                ])]),
                el("tbody", {}, diff.memberDiffs.map(md => el("tr", {}, [
                  el("td", {}, [md.name]),
                  el("td", {}, [`${fmtNum(md.dpsA)} → ${fmtNum(md.dpsB)} (`, fmtDelta(md.dpsDelta), ")"]),
                  el("td", {}, [`${fmtNum(md.takenA)} → ${fmtNum(md.takenB)} (`, fmtDelta(md.takenDelta, "", true), ")"]),
                  el("td", {}, [`${md.deathsA} → ${md.deathsB} (`, fmtDelta(md.deathsDelta, "", true), ")"]),
                ]))),
              ]),
            ]),
          ]) : null,
        ]));
      }
    }

    host.replaceChildren(...nodes);
  }

  async function runSimulation() {
    if (running) return;
    if (!party.length) {
      setTowerStatus("請先加入至少 1 位隊伍成員再開始模擬（或點「⚡ 套用標準 12 人隊」）。", "error");
      return;
    }
    const opts = saveOpts();
    if (!opts) {
      setTowerStatus("樓層或撤退門檻設定有誤，請先修正紅字提示再開始模擬。", "error");
      return;
    }
    running = true;
    const runBtn = ctx.$("tower-run");
    const stopBtn = ctx.$("tower-stop");
    const progWrap = ctx.$("tower-progress-wrap");
    const progBar = ctx.$("tower-progress-bar");
    const progText = ctx.$("tower-progress-text");
    if (runBtn) runBtn.disabled = true;
    if (stopBtn) stopBtn.hidden = false;
    if (progWrap) progWrap.hidden = false;
    if (progBar) progBar.style.width = "2%";
    if (progText) progText.textContent = "正在啟動魔物終結塔模擬引擎…";
    setTowerStatus("");

    try {
      const membersPayload = party.map(m => ({
        id: m.id,
        name: m.name,
        snapshot: m.snapshot,
        scenario: m.scenario || {},
        towerSettings: m.towerSettings || null,
        mode: m.mode || "auto",
        mainSkill: m.mainSkill || null,
        supplies: m.supplies || {},
      }));
      const totalSpan = Math.max(1, (opts.endFloor - opts.startFloor + 1) * opts.trials);
      const result = await ctx.callEngine(
        "simulateTower",
        { members: membersPayload, simOptions: opts },
        {
          timeoutMs: 180000,
          onProgress: p => {
            const done = (p.trial - 1) * (opts.endFloor - opts.startFloor + 1) + (p.floor - opts.startFloor);
            const pct = Math.max(3, Math.min(99, Math.round((done * 100) / totalSpan)));
            if (progBar) progBar.style.width = `${pct}%`;
            if (progText) progText.textContent = `第 ${p.trial}/${p.trials} 輪 · 正在模擬${p.stageLabel}…`;
          },
        },
      );
      lastResult = result;
      selectedTrialIdx = 0;
      logPage = 0;
      logShowAll = false;
      const firstRunFloors = result.runs?.[0]?.floors ?? [];
      selectedLogFloor = firstRunFloors.length ? firstRunFloors[firstRunFloors.length - 1].floor : null;
      if (progBar) progBar.style.width = "100%";
      if (progText) progText.textContent = "模擬完成！";
      renderResults();
      saveTowerRunHistory(result, party.map(m => m.name)).then(() => refreshRunHistory()).catch(() => {});
      ctx.$("tower-result")?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
    } catch (err) {
      setTowerStatus(`模擬中止：${err?.message || err}`, "error");
    } finally {
      running = false;
      if (runBtn) runBtn.disabled = false;
      if (stopBtn) stopBtn.hidden = true;
      if (progWrap) setTimeout(() => { if (!running) progWrap.hidden = true; }, 800);
    }
  }

  function bindEvents() {
    const savedOpts = loadOpts();
    if (ctx.$("tower-start-floor") && savedOpts.startFloor) ctx.$("tower-start-floor").value = String(savedOpts.startFloor);
    if (ctx.$("tower-end-floor") && savedOpts.endFloor) ctx.$("tower-end-floor").value = String(savedOpts.endFloor);
    if (ctx.$("tower-trials") && savedOpts.trials) ctx.$("tower-trials").value = String(savedOpts.trials);
    if (ctx.$("tower-min-alive") && savedOpts.minAlive) ctx.$("tower-min-alive").value = String(savedOpts.minAlive);
    if (ctx.$("tower-infinite-supplies")) ctx.$("tower-infinite-supplies").checked = Boolean(savedOpts.infiniteSupplies);
    if (ctx.$("tower-refill-floors") && savedOpts.refillEveryNFloors != null) ctx.$("tower-refill-floors").value = String(savedOpts.refillEveryNFloors);
    if (ctx.$("tower-f100-thorns")) ctx.$("tower-f100-thorns").checked = Boolean(savedOpts.floor100Thorns);
    if (ctx.$("tower-log-mode") && savedOpts.logMode) ctx.$("tower-log-mode").value = savedOpts.logMode;

    ctx.$("tower-add-current")?.addEventListener("click", () => {
      if (party.length >= MAX_PARTY_SIZE) {
        setTowerStatus(`隊伍已達 ${MAX_PARTY_SIZE} 人上限。`, "error");
        return;
      }
      try {
        const next = buildMemberFromStudioState();
        const existingIdx = party.findIndex(m => m.name === next.name);
        if (existingIdx >= 0 && confirm(`隊伍裡已經有「${next.name}」，要更新這位隊友的快照與配裝嗎？（按「取消」會另增一個新欄位）`)) {
          party[existingIdx] = {
            ...party[existingIdx],
            snapshot: next.snapshot,
            scenario: next.scenario,
            towerSettings: next.towerSettings ?? party[existingIdx].towerSettings,
          };
          setTowerStatus(`已更新隊友「${next.name}」的快照與配裝。`, "ok");
        } else {
          party.push(next);
          setTowerStatus(`已加入「${next.name}」至終結塔隊伍。`, "ok");
        }
        saveParty();
        renderParty();
      } catch (err) {
        setTowerStatus(err.message || String(err), "error");
      }
    });

    ctx.$("tower-add-saved")?.addEventListener("click", () => {
      const sel = ctx.$("tower-saved-select");
      const key = sel?.value;
      if (!key) return;
      if (party.length >= MAX_PARTY_SIZE) {
        setTowerStatus(`隊伍已達 ${MAX_PARTY_SIZE} 人上限。`, "error");
        return;
      }
      const entry = (ctx.getSavedCharacters() || []).find(e => e.key === key);
      if (!entry?.snapshot?.character) return;
      const snap = structuredClone(entry.snapshot);
      const towerSettings = snap.towerSettings ? structuredClone(snap.towerSettings) : null;
      party.push({
        id: uid(),
        name: entry.label || snap.character.name || "隊員",
        snapshot: snap,
        scenario: entry.scenario ? structuredClone(entry.scenario) : {},
        towerSettings,
        mode: towerSettings ? "tower" : (snap.config?.skills?.length ? "idle" : "auto"),
        mainSkill: null,
        supplies: defaultSuppliesForJob(snap.character.job, snap),
      });
      saveParty();
      renderParty();
      setTowerStatus(`已加入「${entry.label || snap.character.name}」。`, "ok");
    });

    ctx.$("tower-preset-select")?.addEventListener("change", e => {
      const key = e.target.value;
      e.target.value = "";
      if (!key) return;
      if (party.length >= MAX_PARTY_SIZE) {
        setTowerStatus(`隊伍已達 ${MAX_PARTY_SIZE} 人上限。`, "error");
        return;
      }
      const tpl = TOWER_PRESET_TEMPLATES.find(t => t.key === key);
      if (!tpl) return;
      const snap = makePresetSnapshot(tpl);
      const countSame = party.filter(m => m.name.startsWith(tpl.name)).length;
      const name = countSame ? `${tpl.name} ${countSame + 1}` : tpl.name;
      snap.character.name = name;
      party.push({
        id: uid(),
        name,
        snapshot: snap,
        scenario: tpl.ammoItemId ? { ammoItemId: tpl.ammoItemId } : {},
        towerSettings: null,
        mode: "auto",
        mainSkill: null,
        supplies: structuredClone(tpl.supplies),
      });
      saveParty();
      renderParty();
      setTowerStatus(`已新增 99 轉生範本「${name}」，可按「在 Studio 編輯」自由調整配點、技能與神裝卡片！`, "ok");
    });

    ctx.$("tower-preset-12p")?.addEventListener("click", () => {
      if (party.length && !confirm(`要用標準 12 人隊（1 坦 2 神官 1 詩 1 舞 4 神射 1 超魔 1 神工 1 刺客）取代目前的 ${party.length} 人隊伍嗎？`)) return;
      const counts = new Map();
      const nextParty = [];
      for (const key of STANDARD_12P_LINEUP) {
        const tpl = TOWER_PRESET_TEMPLATES.find(t => t.key === key);
        if (!tpl) continue;
        const n = (counts.get(key) || 0) + 1;
        counts.set(key, n);
        const name = n > 1 ? `${tpl.name} ${n}` : tpl.name;
        const snap = makePresetSnapshot(tpl);
        snap.character.name = name;
        nextParty.push({
          id: uid(),
          name,
          snapshot: snap,
          scenario: tpl.ammoItemId ? { ammoItemId: tpl.ammoItemId } : {},
          towerSettings: null,
          mode: "auto",
          mainSkill: null,
          supplies: structuredClone(tpl.supplies),
        });
      }
      party = nextParty;
      editingMemberId = null;
      configEditor.close();
      expandedMembers.clear();
      saveParty();
      renderEditingBanner();
      renderParty();
      setTowerStatus(`已套用標準 ${party.length} 人終結塔隊伍，可直接按「▶ 開始魔物終結塔模擬」！`, "ok");
    });

    ctx.$("tower-toggle-all-cards")?.addEventListener("click", () => {
      if (!party.length) return;
      const allOpen = party.every(m => expandedMembers.has(m.id));
      if (allOpen) expandedMembers.clear();
      else party.forEach(m => expandedMembers.add(m.id));
      renderParty();
    });

    for (const id of ["tower-start-floor", "tower-end-floor", "tower-min-alive", "tower-trials", "tower-infinite-supplies", "tower-refill-floors", "tower-f100-thorns", "tower-log-mode"]) {
      const node = ctx.$(id);
      if (!node) continue;
      node.addEventListener("input", () => validateSimOpts());
      node.addEventListener("change", () => saveOpts());
    }

    ctx.$("tower-clear-party")?.addEventListener("click", () => {
      if (!party.length) return;
      if (!confirm("確定清空整個終結塔模擬隊伍？")) return;
      party = [];
      editingMemberId = null;
      configEditor.close();
      expandedMembers.clear();
      saveParty();
      renderEditingBanner();
      renderParty();
    });

    ctx.$("tower-export-party")?.addEventListener("click", () => {
      if (!party.length) {
        setTowerStatus("隊伍是空的，無法匯出。", "error");
        return;
      }
      const blob = new Blob([JSON.stringify({ format: "ro-idle-tower-party", version: 1, party }, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `RO-idle_tower_party_${party.length}p.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    });

    ctx.$("tower-import-party")?.addEventListener("change", async e => {
      const files = Array.from(e.target.files ?? []);
      e.target.value = "";
      if (!files.length) return;
      try {
        const texts = await Promise.all(files.map(file => file.text()));
        const documents = texts.map((txt, i) => parsePartyJson(txt, `「${files[i].name}」`));
        importPartyDocuments(documents, texts.length === 1 ? texts[0] : JSON.stringify(documents));
      } catch (err) {
        setTowerStatus(err.message || "匯入失敗。", "error");
      }
    });

    ctx.$("tower-import-party-paste")?.addEventListener("click", () => {
      const input = ctx.$("tower-import-party-json");
      if (!input) return;
      try {
        const rawText = input.value;
        if (importPartyDocuments([parsePartyJson(rawText, "貼上的內容")], rawText)) {
          input.value = "";
          const panel = ctx.$("tower-import-party-panel");
          if (panel) panel.open = false;
        }
      } catch (err) {
        setTowerStatus(err.message || "匯入失敗。", "error");
      }
    });

    ctx.$("tower-editing-save")?.addEventListener("click", applyEditedMemberBack);
    ctx.$("tower-editing-cancel")?.addEventListener("click", cancelEditingMember);

    for (const btn of document.querySelectorAll("[data-tower-range]")) {
      btn.addEventListener("click", () => {
        const [a, b] = btn.dataset.towerRange.split("-").map(Number);
        if (ctx.$("tower-start-floor")) ctx.$("tower-start-floor").value = String(a);
        if (ctx.$("tower-end-floor")) ctx.$("tower-end-floor").value = String(b);
        if (ctx.$("tower-preview-floor")) {
          ctx.$("tower-preview-floor").value = String(b === a ? a : b);
          renderFloorPreview();
        }
        saveOpts();
      });
    }

    ctx.$("tower-preview-floor")?.addEventListener("change", renderFloorPreview);
    ctx.$("tower-preview-floor")?.addEventListener("input", renderFloorPreview);

    ctx.$("tower-run")?.addEventListener("click", runSimulation);
    ctx.$("tower-stop")?.addEventListener("click", () => {
      ctx.cancelWorker("使用者手動中止終結塔模擬。");
    });
  }

  return {
    init() {
      bindEvents();
      renderPresetSelect();
      syncSavedSelect();
      renderEditingBanner();
      renderParty();
      void refreshRunHistory();
    },
    async onTabOpen() {
      syncSavedSelect();
      renderPresetSelect();
      try {
        await ensureTowerCatalog();
        renderParty();
        renderFloorPreview();
      } catch (err) {
        renderParty();
        setTowerStatus(`載入終結塔資料失敗：${err?.message || err}`, "error");
      }
    },
    onSavedCharactersChanged() {
      syncSavedSelect();
    },
  };
}
