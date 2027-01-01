import {EXTRA_COMBO_ITEM_NAMES, ITEM_COMBOS} from "./combos-data.js?v=pq-76a5343c9-2";
import {createTowerController} from "./tower-ui.js?v=pq-664808f3e-1";
import {createEngineClient, buildDpsDiagnostics, readSupportOptions, applySupportOptions, syncSupportOptionVisibility, renderSupportResult, SITE_ASSET_VERSION} from "../shared/engine-client.js?v=pq-664808f3e-3";
import {initResourcePack, importPackFiles, removePack, clearAllPacks, getPackSummary, subscribeResourcePack, getItemIconUrl, getItemIconUrlSync} from "./resource-pack.js?v=pq-664808f3e-1";
import {createDpsStageController, createBuildAvatarController} from "./dps-stage.js?v=pq-664808f3e-1";
import {createStudioSkillColumnsController, formatSkillWeaponBadge} from "./skill-columns.js?v=pq-664808f3e-mobile2";
import {initStudioMobileShell} from "./mobile-shell.js?v=pq-664808f3e-mobile3";

const $ = id => document.getElementById(id);
const mobileShell = initStudioMobileShell();
const ASSET_VER = SITE_ASSET_VERSION;
const DUMMY_MONSTER_ID = 999999;
const DUMMY_PRESETS = {
  zero: {def: 0, vit: 0, mdef: 0, int: 0, lv: 99, agi: 1, luk: 0, element: "neutral", elementLv: 1, race: "formless", size: "medium", boss: false},
  midboss: {def: 40, vit: 60, mdef: 25, int: 50, lv: 99, agi: 60, luk: 30, element: "neutral", elementLv: 1, race: "demon", size: "large", boss: true},
  highboss: {def: 60, vit: 80, mdef: 35, int: 70, lv: 99, agi: 80, luk: 40, element: "neutral", elementLv: 1, race: "demon", size: "large", boss: true},
  mdef: {def: 20, vit: 40, mdef: 60, int: 120, lv: 99, agi: 50, luk: 20, element: "neutral", elementLv: 1, race: "demihuman", size: "medium", boss: true},
};
const MAX_REBIRTHS = 1;

const COMBO_BY_ID = new Map(ITEM_COMBOS.map(c => [c.id, c]));
const JOB_CARD_SETS = ITEM_COMBOS.filter(c => Boolean(c.jobSetName));
const ALL_CARD_COMBO_CARD_IDS = new Set(ITEM_COMBOS.filter(c => c.kind === "card").flatMap(c => c.items));
const COMBOS_BY_ITEM_ID = (() => {
  const map = new Map();
  for (const combo of ITEM_COMBOS) {
    for (const id of new Set(combo.items)) {
      let arr = map.get(id);
      if (!arr) {
        arr = [];
        map.set(id, arr);
      }
      arr.push(combo);
    }
  }
  return map;
})();
const CARD_SLOT_TYPE_LABEL = {
  weapon: "武器",
  shield: "盾牌",
  armor: "鎧甲",
  garment: "披肩",
  shoes: "鞋子",
  accessory: "飾品",
  headgear: "頭飾",
};
let slotCardSetFilter = "all";
let selectedJobCardSetId = "";
const EXTRA_STAT_PER_REBIRTH = 20;
const host = "https://playpq.com";
const gameTab = new URL(location.href).searchParams.get("gameTab");
const isExtension = Boolean(globalThis.chrome?.scripting && gameTab);
const SAVED_STORAGE_KEY = "ro-idle-dps-saved-characters-v1";
const STUDIO_DRAFT_STORAGE_KEY = "ro-idle-dps-studio-draft-v1";
const THEME_STORAGE_KEY = "ro-idle-dps-theme";
const SKILL_VIEW_STORAGE_KEY = "ro-idle-dps-skill-view";
const PINNED_SLOTS_KEY = "ro-idle-studio-pinned-slots-v1";
const DPS_SETTINGS_STORAGE_KEY = "ro-idle-studio-dps-settings-v1";
const DPS_COMPARE_STORAGE_KEY = "ro-idle-studio-dps-compare-v1";
const SLOT_MEMORY_STORAGE_KEY = "ro-idle-studio-slot-memory-v1";
const GEAR_LOADOUTS_STORAGE_KEY = "ro-idle-studio-gear-loadouts-v1";
const number = new Intl.NumberFormat("zh-TW", {maximumFractionDigits: 2});
const format = value => Number.isFinite(value) ? number.format(value) : "—";
const seconds = ms => `${format(ms / 1000)} 秒`;

const element = {
  neutral:"無", water:"水", earth:"地", fire:"火", wind:"風",
  poison:"毒", holy:"聖", dark:"暗", ghost:"念", undead:"不死",
};
const race = {
  formless:"無形", undead:"不死", brute:"動物", plant:"植物", insect:"昆蟲", fish:"魚貝",
  demon:"惡魔", demihuman:"人形", angel:"天使", dragon:"龍",
};
const size = {small:"小型", medium:"中型", large:"大型"};
const weaponTypeLabel = {
  "1hSword":"單手劍", "2hSword":"雙手劍", dagger:"短劍", katar:"拳刃",
  "1hAxe":"單手斧", "2hAxe":"雙手斧", "1hSpear":"單手矛", "2hSpear":"雙手矛",
  "2hStaff":"雙手杖", mace:"鈍器", book:"書本", staff:"單手杖",
  bow:"弓", knuckle:"拳套", instrument:"樂器", whip:"鞭子",
  revolver:"左輪手槍", rifle:"來福槍", shotgun:"霰彈槍",
  gatling:"格林機關槍", grenade:"榴彈發射器", huuma:"風魔飛鏢",
};
const STAT_KEYS = ["str", "agi", "vit", "int", "dex", "luk"];
const TWO_HANDED_TYPES = new Set([
  "2hSword", "2hSpear", "2hAxe", "2hMace", "2hStaff", "bow", "katar",
  "revolver", "rifle", "shotgun", "gatling", "grenade", "huuma",
]);
const LEFT_HAND_TYPES = new Set(["dagger", "1hSword", "1hAxe"]);
const HEAD_SLOTS = ["headTop", "headMid", "headLow"];
const RIDING_JOBS = new Set(["knight", "lord_knight", "crusader", "paladin"]);
const FALCON_JOBS = new Set(["hunter", "sniper"]);
const CART_JOBS = new Set(["merchant", "merchant_high", "blacksmith", "whitesmith", "alchemist", "creator"]);
const EXPANDED_JOB_ORDER = ["taekwon", "star_gladiator", "soul_linker", "gunslinger", "ninja", "supernovice"];
const EXPANDED_JOBS = new Set(EXPANDED_JOB_ORDER);

function cartMaxWeightFor(skills) {
  const lv = Math.max(1, Math.min(10, Math.floor(Number(skills?.MC_PUSHCART) || 10)));
  return lv * 800;
}

function readCartWeightFromSnapshot(snap) {
  if (!snap?.cart) return 0;
  if (snap.cart.overrideWeight && Number.isFinite(Number(snap.cart.weight))) {
    return Math.max(0, Math.min(8000, Math.round(Number(snap.cart.weight))));
  }
  if (Array.isArray(snap.cart.items) && snap.cart.items.length > 0 && itemMap.size > 0) {
    const sum = snap.cart.items.reduce((acc, it) => acc + (Number(itemMap.get(it.itemId)?.weight) || 0) * (Number(it.qty) || 0), 0);
    return Math.max(0, Math.min(8000, Math.round(sum)));
  }
  if (Number.isFinite(Number(snap.cart.weight))) {
    return Math.max(0, Math.min(8000, Math.round(Number(snap.cart.weight))));
  }
  return 8000;
}
const NORMAL_TO_UPPER = {
  novice:"novice_high", swordman:"swordman_high", mage:"mage_high", archer:"archer_high",
  acolyte:"acolyte_high", thief:"thief_high", merchant:"merchant_high",
  knight:"lord_knight", wizard:"high_wizard", hunter:"sniper", assassin:"assassin_cross",
  priest:"high_priest", blacksmith:"whitesmith", crusader:"paladin", monk:"champion",
  rogue:"stalker", sage:"professor", bard:"clown", dancer:"gypsy", alchemist:"creator",
};
const UPPER_TO_NORMAL = Object.fromEntries(Object.entries(NORMAL_TO_UPPER).map(([a, b]) => [b, a]));
const ELEMENT_BUFF_IDS = new Set([
  "PR_ASPERSIO", "AS_ENCHANTPOISON", "SA_FLAMELAUNCHER", "SA_FROSTWEAPON",
  "SA_LIGHTNINGLOADER", "SA_SEISMICWEAPON", "itemEndowFire", "itemEndowWater", "itemEndowEarth", "itemEndowWind",
]);
// Matches RO-idle-dps/engine.js spirit-link eligibility (ro(buffId, character)).
const SPIRIT_BUFF_BASE_JOB = {
  SL_SAGE: "sage",
  SL_WIZARD: "wizard",
  SL_MONK: "monk",
  SL_PRIEST: "priest",
  SL_ASSASIN: "assassin",
  SL_CRUSADER: "crusader",
  SL_KNIGHT: "knight",
  SL_HUNTER: "hunter",
  SL_BLACKSMITH: "blacksmith",
  SL_ALCHEMIST: "alchemist",
  SL_SUPERNOVICE: "supernovice",
  SL_STAR: "star_gladiator",
  SL_SOULLINKER: "soul_linker",
  SL_ROGUE: "rogue",
};
function isSpiritBuffId(buffId) {
  return buffId === "SL_HIGH" || buffId === "SL_BARDDANCER" || Object.hasOwn(SPIRIT_BUFF_BASE_JOB, buffId);
}
function isSpiritUsableByCharacter(buffId, character = snapshot?.character) {
  if (!isSpiritBuffId(buffId)) return true;
  if (!character?.job) return false;
  if (buffId === "SL_HIGH") {
    return Number(character.baseLv ?? 99) < 70 && character.job.endsWith("_high") && character.job !== "novice_high";
  }
  const baseJob = UPPER_TO_NORMAL[character.job] ?? character.job;
  if (buffId === "SL_BARDDANCER") return baseJob === "bard" || baseJob === "dancer";
  return SPIRIT_BUFF_BASE_JOB[buffId] === baseJob;
}
const ITEM_BUFF_PREFIXES = ["atkPotion", "matkPotion", "speedup", "aspdPotion", "poisonBottleAspd", "resist", "strFood", "agiFood", "vitFood", "intFood", "dexFood", "lukFood"];
// Matches official ro-idle.app consumable useJobs / useLevel restrictions (ITEMS 656, 657).
const ITEM_BUFF_RESTRICTIONS = {
  aspdPotion2: {
    useLevel: 40,
    useJobs: new Set([
      "alchemist", "archer", "assassin", "blacksmith", "crusader", "gunslinger", "hunter", "knight", "mage",
      "merchant", "monk", "ninja", "novice", "rogue", "sage", "soul_linker", "star_gladiator", "supernovice", "swordman", "taekwon", "thief", "wizard",
      "creator", "archer_high", "assassin_cross", "whitesmith", "paladin", "sniper", "lord_knight",
      "mage_high", "merchant_high", "champion", "novice_high", "stalker", "professor",
      "swordman_high", "thief_high", "high_wizard",
    ]),
    ruleSummary: "Lv.40 以上；服事／祭司／神官與詩人／舞孃系不可使用",
  },
  aspdPotion3: {
    useLevel: 85,
    useJobs: new Set([
      "alchemist", "blacksmith", "crusader", "gunslinger", "knight", "mage", "merchant", "rogue", "soul_linker", "star_gladiator", "swordman", "taekwon", "wizard",
      "creator", "whitesmith", "paladin", "lord_knight", "mage_high", "merchant_high", "stalker",
      "swordman_high", "high_wizard",
    ]),
    ruleSummary: "Lv.85 以上；限劍士／商人／法師／流氓／跆拳／拳聖／悟靈士／神槍手系使用",
  },
};

let worker, snapshot, originalImportedSnapshot = null;
let scenario, equipCatalog, builderInfo, targets = [], skills = [], supportSkillList = [], sequence = 0;
let equipOverrides = {};
let selectedSlot = null;
let cardPickerUi = {slot: null, index: null, term: ""};
let pinnedSlots = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem(PINNED_SLOTS_KEY) || "[]");
    return new Set(Array.isArray(raw) ? raw.filter(s => typeof s === "string") : []);
  } catch {
    return new Set();
  }
})();
const quickGearUiState = new Map();
let compareRecords = [];
let compareBaselineId = null;
let compareNextId = 1;
let lastSimContext = null;
let dpsSettingsHydrated = false;
let restoringDpsSettings = false;
let dpsSettingsSaveTimer = null;
let simRequestSeq = 0;
let autoSimTimer = null;
let simDirty = true;
let batchSimRunning = false;
let externalLoadStarted = false;
let snapshotLoadSeq = 0;
const slotMemoryCommitTimers = new Map();
let slotGearMemory = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem(SLOT_MEMORY_STORAGE_KEY) || "{}");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
})();
let savedGearLoadouts = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem(GEAR_LOADOUTS_STORAGE_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter(l => l && l.id && l.name && typeof l.overrides === "object") : [];
  } catch {
    return [];
  }
})();
const initialDpsSettings = (() => {
  try {
    const raw = JSON.parse(localStorage.getItem(DPS_SETTINGS_STORAGE_KEY) || "null");
    return raw && typeof raw === "object" ? raw : null;
  } catch {
    return null;
  }
})();
(() => {
  try {
    const raw = JSON.parse(localStorage.getItem(DPS_COMPARE_STORAGE_KEY) || "null");
    if (raw && Array.isArray(raw.records)) {
      compareRecords = raw.records.filter(r => r && typeof r.id === "number" && typeof r.dps === "number");
      compareBaselineId = typeof raw.baselineId === "number" ? raw.baselineId : (compareRecords[0]?.id ?? null);
      compareNextId = compareRecords.reduce((m, r) => Math.max(m, r.id), 0) + 1;
    }
  } catch {}
})();
let itemMap = new Map();
let cardMap = new Map();
let jobMap = new Map();
let petMap = new Map();
let savedCharacters = [];
let activeSavedKey = "";
let activeTab = "build";
let currentIsCustom = true;
let currentRebirths = 1;
let currentFirstJobLv = 50;
let skillFilterMode = "all";
let skillViewMode = (() => {
  try {
    const saved = localStorage.getItem(SKILL_VIEW_STORAGE_KEY);
    if (saved === "columns" || saved === "list" || saved === "tree") return saved;
    return "columns";
  } catch {
    return "columns";
  }
})();
let skillColumnsCtrl = null;
let dpsStageCtrl = null;
let buildAvatarCtrl = null;
let skillTreeZoom = 1;
let selectedSkillId = null;
let buffCategoryFilter = "all";
let buffSourceFilter = "all";
let buffViewFilter = "all";
let selectedBuffId = null;
let buffSaveFeedbackTimer = null;
const buffDetailMobileQuery = window.matchMedia("(max-width: 768px)");
const BUFF_CATEGORY_META = [
  {id: "skill", label: "技能", desc: "本職與輔助技能"},
  {id: "element", label: "屬性附加", desc: "武器屬性與附加效果"},
  {id: "item", label: "藥水・料理", desc: "消耗品與料理加成"},
  {id: "song", label: "歌舞", desc: "詩舞演奏與合奏"},
  {id: "gospel", label: "聖音", desc: "聖音與範圍靈氣"},
];
let lastPreview = null;
let towerCtrl = null;
let useDirectEngine = false;
let directEnginePromise = null;
let targetsPromise = null;
let builderPromise = null;
const requests = new Map();

// =========================================================================
// Shared Engine Worker Client (4-2: task-level isolation & version handshake)
// =========================================================================

const engineClient = createEngineClient({
  workerUrl: `worker.js?v=${ASSET_VER}`,
  engineUrl: `../RO-idle-dps/engine.js?v=${ASSET_VER}`,
  getSnapshot: () => snapshot,
  onVersionMismatch: (actual, expected) => {
    const st = $("status");
    if (st) st.textContent = `⚠ 偵測到引擎快取版本不一致（目前 ${actual}，預期 ${expected}），建議按 Ctrl+Shift+R 強制重新整理以確保結果準確。`;
  },
});

function resetWorker(message) {
  engineClient.cancelTower(message);
}

function engine(action, options, extra) {
  return engineClient.call(action, options, extra);
}

function ensureTargets() {
  if (targets.length) return Promise.resolve(targets);
  if (!targetsPromise) {
    targetsPromise = engine("targets")
      .then(list => { targets = list; return list; })
      .catch(error => { targetsPromise = null; throw error; });
  }
  return targetsPromise;
}

function ensureBuilder() {
  if (builderInfo) return Promise.resolve(builderInfo);
  if (!builderPromise) {
    builderPromise = engine("builder")
      .then(info => {
        builderInfo = info;
        jobMap = new Map(info.jobs.map(j => [j.id, j]));
        petMap = new Map((info.pets ?? []).map(p => [p.mob, p]));
        return info;
      })
      .catch(error => { builderPromise = null; throw error; });
  }
  return builderPromise;
}

// =========================================================================
// RO-idle Authentic Formulas for Stat & Skill Points
// =========================================================================

function statStepCost(currentVal) {
  return Math.floor((currentVal - 1) / 10) + 2;
}

function totalStatPointsFor(baseLv, rebirths) {
  const rb = Math.max(0, Math.min(MAX_REBIRTHS, Math.trunc(rebirths || 0)));
  let pts = rb === 0 ? 48 : 100 + (rb - 1) * EXTRA_STAT_PER_REBIRTH;
  const lv = Math.max(1, Math.min(99, Math.trunc(baseLv)));
  for (let i = 1; i < lv; i++) pts += Math.floor(i / 5) + 3;
  return pts;
}

function spentStatPoints(stats) {
  let spent = 0;
  for (const key of STAT_KEYS) {
    const val = Math.max(1, Math.min(99, Math.trunc(stats[key] ?? 1)));
    for (let v = 1; v < val; v++) spent += statStepCost(v);
  }
  return spent;
}

function inferRebirthsFromSnapshot(snap, jobDef) {
  const c = snap?.character;
  if (!c) return 0;
  // Official ro-idle.app schema: character.rebirth = { from, at, pointsOk?, count? }
  // 1st rebirth has count undefined/0 (= 1轉); re-rebirths have count = 1..10 (= 2轉..11轉).
  if (c.rebirth && typeof c.rebirth === "object") {
    const extra = Number.isFinite(Number(c.rebirth.count)) ? Math.max(0, Math.trunc(Number(c.rebirth.count))) : 0;
    return Math.max(1, Math.min(MAX_REBIRTHS, 1 + extra));
  }
  if (!jobDef?.upper) return 0;
  // Fallback: infer from actual stat points spent + unspent when character.rebirth is absent
  const base1 = totalStatPointsFor(c.baseLv ?? 99, 1);
  const actual = spentStatPoints(c.stats ?? {}) + Math.max(0, Math.trunc(Number(c.statPoints ?? 0) || 0));
  if (actual > base1) {
    const extra = Math.ceil((actual - base1) / EXTRA_STAT_PER_REBIRTH);
    return Math.max(1, Math.min(MAX_REBIRTHS, 1 + extra));
  }
  return 1;
}

function totalSkillPointsFor(jobDef, jobLv, firstJobLv) {
  if (!jobDef) return 0;
  const jlv = Math.max(1, Math.min(jobDef.maxJobLv, Math.trunc(jobLv)));
  if (jobDef.tier === 0) return jlv - 1;
  if (jobDef.tier === 1) return 9 + (jlv - 1);
  const fLv = Math.max(40, Math.min(50, Math.trunc(firstJobLv || 50)));
  return 9 + (fLv - 1) + (jlv - 1);
}

function spentSkillPoints(jobDef, skillMap) {
  if (!jobDef) return 0;
  let total = 0;
  for (const entry of jobDef.skillTree) {
    if (entry.questJobLv != null) continue;
    total += Math.max(0, Math.min(entry.maxLv, Math.trunc(skillMap[entry.id] ?? 0)));
  }
  return total;
}

function getSkillTierBreakdown(jobDef, skillMap, jobLv, firstJobLv) {
  const fromJob = jobDef?.tier === 2 && jobDef.from ? jobMap.get(jobDef.from) : null;
  const fromIds = fromJob ? new Set(fromJob.skillTree.map(s => s.id)) : null;
  const firstJobIds = new Set();
  const secondJobIds = new Set();
  let noviceSpent = 0;
  let firstSpent = 0;
  let secondSpent = 0;
  let hasNoviceBasic = false;

  for (const entry of jobDef?.skillTree ?? []) {
    if (entry.id === "NV_BASIC") {
      hasNoviceBasic = true;
      noviceSpent = Math.max(0, Math.min(entry.maxLv, Math.trunc(skillMap[entry.id] ?? 0)));
      continue;
    }
    if (entry.questJobLv != null) continue;
    const lv = Math.max(0, Math.min(entry.maxLv, Math.trunc(skillMap[entry.id] ?? 0)));
    if (jobDef.tier === 2 && fromIds) {
      if (fromIds.has(entry.id)) {
        firstJobIds.add(entry.id);
        firstSpent += lv;
      } else {
        secondJobIds.add(entry.id);
        secondSpent += lv;
      }
    } else if (jobDef.tier === 1) {
      firstJobIds.add(entry.id);
      firstSpent += lv;
    }
  }

  const isSecondJob = Boolean(jobDef?.tier === 2 && fromJob);
  const noviceReq = jobDef?.tier >= 1 && hasNoviceBasic ? 9 : 0;
  const fLv = Math.max(40, Math.min(50, Math.trunc(firstJobLv || 50)));
  const firstReq = isSecondJob ? (fLv - 1) : 0;
  const jlv = Math.max(1, Math.min(jobDef?.maxJobLv ?? 70, Math.trunc(jobLv || 1)));
  const secondCap = isSecondJob ? (jlv - 1) : 0;
  const firstMissing = Math.max(0, firstReq - firstSpent);
  const totalUsed = noviceSpent + firstSpent + secondSpent;
  const totalMax = totalSkillPointsFor(jobDef, jlv, fLv);

  return {
    isSecondJob,
    firstJobIds,
    secondJobIds,
    noviceReq,
    noviceSpent,
    firstReq,
    firstSpent,
    firstMissing,
    secondCap,
    secondSpent,
    secondLocked: isSecondJob && firstSpent < firstReq,
    totalUsed,
    totalMax,
    remain: totalMax - totalUsed,
  };
}

function getSkillTierTag(entry, breakdown) {
  if (!entry || entry.questJobLv != null) return null;
  if (entry.id === "NV_BASIC") return "初心";
  if (breakdown.firstJobIds.has(entry.id)) return "一轉";
  if (breakdown.secondJobIds.has(entry.id)) return "二轉";
  return null;
}

function getSkillTierLockReason(entry, breakdown, jobLv, freeSkills) {
  if (freeSkills || !entry || entry.questJobLv != null) return null;
  if (entry.minJobLv != null && jobLv < entry.minJobLv) {
    return `需要 Job Lv ${entry.minJobLv}（目前 ${jobLv}）`;
  }
  if (breakdown.secondJobIds.has(entry.id)) {
    if (breakdown.firstSpent < breakdown.firstReq) {
      return `需先於一轉技能投入 ${breakdown.firstReq} 點（目前 ${breakdown.firstSpent}，尚差 ${breakdown.firstMissing} 點）`;
    }
    if (breakdown.secondSpent >= breakdown.secondCap) {
      return `二轉技能點已達上限 ${breakdown.secondCap} 點（Job Lv ${jobLv}）`;
    }
  }
  return null;
}

function createCustomSnapshot({
  name = "自訂角色",
  job = "lord_knight",
  rebirths = 1,
  baseLv = 99,
  jobLv = 70,
  firstJobLv = 50,
} = {}) {
  const jobDef = jobMap.get(job) ?? builderInfo?.jobs.find(j => j.id === "lord_knight") ?? builderInfo?.jobs[0];
  const jId = jobDef?.id ?? "lord_knight";
  const maxJL = jobDef?.maxJobLv ?? 70;
  const clampedJL = Math.min(maxJL, Math.max(1, jobLv));
  const defaultSkills = {};
  if (jobDef) {
    if (jobDef.skillTree.some(s => s.id === "NV_BASIC")) defaultSkills.NV_BASIC = 9;
    for (const s of jobDef.skillTree) {
      if (s.questJobLv != null && clampedJL >= s.questJobLv) defaultSkills[s.id] = s.maxLv;
    }
  }
  const config = builderInfo?.defaultConfig
    ? structuredClone(builderInfo.defaultConfig)
    : {lockMap: "prt_fild08", skills: [], equipRules: []};
  config.skills = [];
  config.equipRules = [];
  return {
    character: {
      name,
      job: jId,
      baseLv: Math.max(1, Math.min(99, baseLv)),
      baseExp: 0,
      jobLv: clampedJL,
      jobExp: 0,
      statPoints: totalStatPointsFor(baseLv, rebirths),
      skillPoints: totalSkillPointsFor(jobDef, clampedJL, firstJobLv),
      stats: {str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1},
      hp: 999999,
      sp: 999999,
      zeny: 0,
      skills: defaultSkills,
      ...(RIDING_JOBS.has(jId) ? {riding: false} : {}),
      ...(FALCON_JOBS.has(jId) ? {falcon: false} : {}),
    },
    inventory: [],
    equipment: {},
    buffs: [],
    ailments: [],
    cart: CART_JOBS.has(jId) ? {items: [], weight: 8000, overrideWeight: true} : null,
    config,
    mapId: "prt_fild08",
    heldItems: [],
    pet: null,
  };
}

// =========================================================================
// Snapshot Storage & Cross-Tab Import
// =========================================================================

function normalizeSnapshot(raw) {
  const s = raw?.snapshot?.character ? raw.snapshot : raw;
  if (!s || typeof s !== "object" || !s.character?.name || !s.config || !Array.isArray(s.inventory) || !s.equipment) {
    throw new Error("角色快照格式不完整，請確認複製的是 /api/characters/ID?deferCatchup=1 的完整 JSON，或是本工具匯出的配點檔。");
  }
  const {character, inventory, equipment, buffs, ailments, cart, config, mapId, heldItems, pet, boostMs, towerSettings} = s;
  return {character, inventory, equipment, buffs, ailments, cart, config, mapId, heldItems, pet, boostMs, ...(towerSettings ? {towerSettings} : {})};
}

function charStorageKey(snap, isCustom) {
  return `${isCustom ? "custom" : "import"}::${snap.character.name}::${snap.character.job ?? ""}`;
}

function safeSetStorageWithBackup(key, valStr) {
  try {
    const prev = localStorage.getItem(key);
    if (prev !== null) {
      try { localStorage.setItem(`${key}-backup`, prev); } catch {}
    }
    localStorage.setItem(key, valStr);
    return true;
  } catch {
    return false;
  }
}

function loadSavedList() {
  const tryKey = key => {
    try {
      const raw = localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : null;
      return Array.isArray(parsed) ? parsed.filter(e => e?.key && e?.snapshot?.character?.name) : null;
    } catch {
      return null;
    }
  };
  return tryKey(SAVED_STORAGE_KEY) || tryKey(`${SAVED_STORAGE_KEY}-backup`) || [];
}

function persistSavedList() {
  const ok = safeSetStorageWithBackup(SAVED_STORAGE_KEY, JSON.stringify(savedCharacters));
  if (ok) clearStudioDraft();
  return ok;
}

function clearStudioDraft() {
  try { localStorage.removeItem(STUDIO_DRAFT_STORAGE_KEY); } catch {}
  const b = $("draft-restore-banner");
  if (b) b.hidden = true;
}

let savedBaselineFingerprint = "";
let studioUndoTimer = null;
let studioUndoAction = null;

function draftFingerprint(snap, ov, simPreset = null) {
  if (!snap?.character) return "";
  return JSON.stringify({
    n: snap.character.name,
    j: snap.character.job,
    bl: snap.character.baseLv,
    jl: snap.character.jobLv,
    firstJobLv: currentFirstJobLv,
    st: snap.character.stats,
    sk: snap.character.skills,
    ov: ov || {},
    sp: simPreset ? {
      m: simPreset.monsterId,
      md: simPreset.mode,
      s: simPreset.skill,
      sl: simPreset.skillLevel,
      eb: simPreset.extraBuffs,
      ms: simPreset.monsterStatuses,
      ab: simPreset.activeBuffIndices,
      ao: simPreset.ammoItemId,
      dm: simPreset.dummy,
    } : null,
  });
}

function buildCurrentPayload() {
  return {
    roDpsBuild: 2,
    isCustom: currentIsCustom,
    rebirths: currentRebirths,
    firstJobLv: currentFirstJobLv,
    equipOverrides: cleanEquipOverrides() ?? {},
    simPreset: dpsSettingsHydrated ? collectDpsSettings() : null,
    snapshot,
  };
}

function markBuildClean() {
  if (!snapshot?.character) {
    savedBaselineFingerprint = "";
    return;
  }
  savedBaselineFingerprint = draftFingerprint(
    snapshot,
    cleanEquipOverrides(equipOverrides),
    dpsSettingsHydrated ? collectDpsSettings() : null
  );
}

function isBuildDirty() {
  if (!snapshot?.character || !savedBaselineFingerprint) return false;
  const curFp = draftFingerprint(
    snapshot,
    cleanEquipOverrides(equipOverrides),
    dpsSettingsHydrated ? collectDpsSettings() : null
  );
  return Boolean(curFp && curFp !== savedBaselineFingerprint);
}

function confirmDiscardIfDirty(actionLabel = "切換角色") {
  if (!isBuildDirty()) return true;
  return window.confirm(`目前角色的配點、技能、裝備或 Buff 尚有未儲存的修改，${actionLabel}將會遺失未儲存變更。\n\n確定要繼續嗎？`);
}

function showStudioUndoBanner(label, undoFn, secondsLeft = 10) {
  const banner = $("studio-undo-banner");
  const labelEl = $("studio-undo-label");
  const btn = $("studio-undo-btn");
  const dismiss = $("studio-undo-dismiss");
  if (studioUndoTimer) {
    clearTimeout(studioUndoTimer);
    studioUndoTimer = null;
  }
  studioUndoAction = undoFn;
  if (!banner || !labelEl || !btn) return;
  labelEl.textContent = `${label}（${secondsLeft} 秒內可復原）`;
  banner.hidden = false;
  btn.onclick = () => {
    const fn = studioUndoAction;
    studioUndoAction = null;
    if (studioUndoTimer) { clearTimeout(studioUndoTimer); studioUndoTimer = null; }
    banner.hidden = true;
    if (typeof fn === "function") fn();
  };
  if (dismiss) {
    dismiss.onclick = () => {
      studioUndoAction = null;
      if (studioUndoTimer) { clearTimeout(studioUndoTimer); studioUndoTimer = null; }
      banner.hidden = true;
    };
  }
  studioUndoTimer = setTimeout(() => {
    studioUndoAction = null;
    studioUndoTimer = null;
    banner.hidden = true;
  }, secondsLeft * 1000);
}

function saveStudioDraftIfDirty() {
  if (!snapshot?.character) return;
  const cleanOv = cleanEquipOverrides(equipOverrides);
  const simPreset = dpsSettingsHydrated ? collectDpsSettings() : null;
  const curFp = draftFingerprint(snapshot, cleanOv, simPreset);
  const savedEntry = savedCharacters.find(e => e.key === activeSavedKey);
  if (savedEntry && draftFingerprint(savedEntry.snapshot, savedEntry.equipOverrides, savedEntry.simPreset) === curFp) {
    return;
  }
  if (savedBaselineFingerprint && curFp === savedBaselineFingerprint) return;
  try {
    localStorage.setItem(STUDIO_DRAFT_STORAGE_KEY, JSON.stringify({
      savedAt: Date.now(),
      activeSavedKey,
      isCustom: currentIsCustom,
      rebirths: currentRebirths,
      firstJobLv: currentFirstJobLv,
      snapshot,
      equipOverrides: cleanOv,
      simPreset,
    }));
  } catch {}
}

function checkAndOfferStudioDraft() {
  try {
    const raw = localStorage.getItem(STUDIO_DRAFT_STORAGE_KEY);
    if (!raw) return;
    const draft = JSON.parse(raw);
    if (!draft?.snapshot?.character || (Date.now() - (draft.savedAt || 0)) > 7 * 86400 * 1000) {
      clearStudioDraft();
      return;
    }
    const curFp = draftFingerprint(snapshot, cleanEquipOverrides(equipOverrides), dpsSettingsHydrated ? collectDpsSettings() : null);
    const draftFp = draftFingerprint(draft.snapshot, draft.equipOverrides, draft.simPreset || null);
    if (!draftFp || curFp === draftFp) {
      clearStudioDraft();
      return;
    }
    const banner = $("draft-restore-banner");
    const label = $("draft-restore-label");
    if (!banner || !label) return;
    const t = new Date(draft.savedAt).toLocaleString("zh-TW", { hour12: false, month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
    const jName = jobMap.get(draft.snapshot.character.job)?.name || draft.snapshot.character.job;
    label.textContent = `偵測到未儲存的配點暫存：「${draft.snapshot.character.name || "未命名"}」（${jName} · ${t} 自動暫存）`;
    banner.hidden = false;
    $("draft-restore-apply")?.addEventListener("click", async () => {
      banner.hidden = true;
      await applyLoadedSnapshot(draft.snapshot, {
        save: false,
        isCustom: Boolean(draft.isCustom),
        rebirths: draft.rebirths,
        firstJobLv: draft.firstJobLv ?? 50,
        overrides: draft.equipOverrides || {},
        simPreset: draft.simPreset || null,
        sourceLabel: "已從未存暫存還原",
      });
    }, { once: true });
    $("draft-restore-discard")?.addEventListener("click", () => {
      clearStudioDraft();
    }, { once: true });
  } catch {
    clearStudioDraft();
  }
}

function upsertSavedCharacter(snap, {isCustom = false, rebirths, firstJobLv, overrides, simPreset, preserveKey} = {}) {
  const key = preserveKey || charStorageKey(snap, isCustom);
  const jobDef = jobMap.get(snap.character.job);
  const inferredRebirths = rebirths ?? inferRebirthsFromSnapshot(snap, jobDef);
  const prevList = savedCharacters;
  const prevActiveKey = activeSavedKey;
  const isNewKey = !savedCharacters.some(item => item.key === key);
  const willHitCap = isNewKey && savedCharacters.length >= 30;
  const entry = {
    key,
    name: snap.character.name,
    baseLv: snap.character.baseLv,
    jobLv: snap.character.jobLv,
    job: snap.character.job ?? "",
    jobName: jobDef?.name ?? snap.character.job ?? "",
    rebirths: inferredRebirths,
    firstJobLv: firstJobLv ?? 50,
    isCustom: Boolean(isCustom),
    savedAt: Date.now(),
    snapshot: structuredClone(snap),
    equipOverrides: overrides ? structuredClone(overrides) : {},
    simPreset: simPreset !== undefined
      ? (simPreset ? structuredClone(simPreset) : null)
      : (dpsSettingsHydrated ? collectDpsSettings() : null),
  };
  savedCharacters = [entry, ...savedCharacters.filter(item => item.key !== key)].slice(0, 30);
  activeSavedKey = key;
  const ok = persistSavedList();
  if (!ok) {
    savedCharacters = prevList;
    activeSavedKey = prevActiveKey;
    renderSavedBar();
    $("status").textContent = "儲存失敗：瀏覽器本機儲存空間已滿，已回滾至前一次存檔狀態，請刪除部分舊紀錄或先匯出 JSON。";
    return null;
  }
  markBuildClean();
  renderSavedBar();
  towerCtrl?.onSavedCharactersChanged();
  if (willHitCap) {
    $("status").textContent = `已儲存「${entry.name}」（角色存檔上限為 30 筆，最舊的一筆紀錄已自動移除）。`;
  }
  return entry;
}

function formatTimeShort(ts) {
  const d = new Date(ts);
  const pad = n => String(n).padStart(2, "0");
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function renderSavedBar() {
  if (isExtension) return;
  const sel = $("saved-character");
  if (!sel) return;
  if (!savedCharacters.length) {
    sel.replaceChildren(new Option("（目前為暫存自訂角色，點右側「儲存配點」保留）", ""));
    $("delete-saved").disabled = true;
    return;
  }
  sel.replaceChildren(...savedCharacters.map(entry => {
    const tag = entry.isCustom ? "[自訂]" : "[匯入]";
    const jName = entry.jobName || jobMap.get(entry.job)?.name || entry.job;
    return new Option(
      `${tag} ${entry.name} · ${jName} · Lv ${entry.baseLv}/${entry.jobLv} · ${formatTimeShort(entry.savedAt)}`,
      entry.key
    );
  }));
  if (savedCharacters.some(entry => entry.key === activeSavedKey)) {
    sel.value = activeSavedKey;
    $("delete-saved").disabled = false;
  } else {
    sel.prepend(new Option(`（未儲存）${snapshot?.character?.name ?? "自訂角色"}`, ""));
    sel.value = "";
    $("delete-saved").disabled = true;
  }
}

function asciiEscape(str) {
  return str.replace(/[^\x20-\x7e]/g, ch => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

function isIosOrSafariBrowser() {
  const ua = navigator.userAgent || "";
  const isIos = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Edg|CriOS|FxiOS/i.test(ua);
  const isMobile = isIos || /Android|Mobile/i.test(ua);
  return {isIos, isSafari, isMobile};
}

async function copyTextToClipboard(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {}
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:-9999px;left:-9999px;opacity:0";
    document.body.append(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function buildBookmarklet(targetUrl) {
  const code = `(async()=>{const U=${JSON.stringify(targetUrl)},C="studio",W="ro_idle_dps_studio";if(location.origin!=="https://playpq.com"){alert("請先切換到 https://playpq.com 遊戲分頁再執行此書籤。");return;}const mob=/iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent)||(/Safari/i.test(navigator.userAgent)&&!/Chrome|Chromium|Edg/i.test(navigator.userAgent));const box=document.getElementById("__ro_dps_bmk")||document.body.appendChild(Object.assign(document.createElement("div"),{id:"__ro_dps_bmk"}));box.style.cssText="position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#111827;color:#f8fafc;padding:12px 16px;border-radius:12px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 10px 28px rgba(0,0,0,.38);max-width:92vw;text-align:center";const say=t=>{box.textContent=t;};say("正在讀取角色資料…");const w=!mob?window.open(U+"#waiting",W):null;try{const g=async p=>{const r=await fetch(p,{credentials:"same-origin"});if(!r.ok)throw new Error("HTTP "+r.status);return r.json();};const {characters}=await g("/api/characters");if(!characters?.length)throw new Error("找不到角色，請確認已登入遊戲。");const c=[...document.querySelectorAll(".xp-title .caption")].map(n=>n.textContent.trim().match(/^(?:RO放置仙境|北歐神話[:：]諾倫放置|P文字冒險Q) - \\[(.+)\\] .+ Lv\\.\\d+ \\/ Job \\d+$/)?.[1]).find(Boolean);const m=document.querySelector('.ui2-avatar + div > b:first-child, .ui2-mstatus button[aria-label="打開完整狀態"] > b:first-child');const mt=m&&[...m.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join("").trim();const cur=c||mt;const hit=cur?characters.filter(x=>x.name===cur):[];let t=hit.length===1?hit[0]:characters.length===1?characters[0]:null;if(!t){try{window.focus();}catch{}t=await new Promise(res=>{box.innerHTML="";const h=document.createElement("div");h.textContent="請點選要匯入的角色：";h.style.cssText="font-weight:700;margin-bottom:8px";box.append(h);for(const ch of characters){const b=document.createElement("button");b.textContent=ch.name+" (Lv."+(ch.baseLv??"?")+")";b.style.cssText="display:block;width:100%;margin:5px 0;padding:8px 12px;border:1px solid #334155;border-radius:8px;background:#1e293b;color:#fff;font:inherit;cursor:pointer";b.onclick=()=>res(ch);box.append(b);}const x=document.createElement("button");x.textContent="取消";x.style.cssText="margin-top:6px;padding:6px 12px;border:0;border-radius:6px;background:transparent;color:#94a3b8;font:inherit;cursor:pointer";x.onclick=()=>res(null);box.append(x);});if(!t){w?.close();box.remove();return;}}say("正在讀取「"+t.name+"」快照…");const v=await g("/api/characters/"+t.id+"?deferCatchup=1");const s=v.snapshot;if(!s?.character)throw new Error("角色快照不完整。");const tw=await g("/api/tower/settings/"+t.id).then(x=>x?.settings||null,()=>null);const snap={character:s.character,inventory:s.inventory,equipment:s.equipment,buffs:s.buffs,ailments:s.ailments,cart:s.cart,config:s.config,mapId:s.mapId,heldItems:s.heldItems,pet:s.pet,boostMs:s.boostMs,...(tw?{towerSettings:tw}:{})};const toB64=u8=>{let bin="";for(let i=0;i<u8.length;i+=4096)bin+=String.fromCharCode(...u8.subarray(i,i+4096));return btoa(bin).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"");};const enc=async obj=>{const u8=new TextEncoder().encode(JSON.stringify(obj));if(typeof CompressionStream==="function"&&typeof Blob==="function"){try{const gzP=new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();const b=new Uint8Array(await Promise.race([gzP,new Promise((_,rj)=>setTimeout(()=>rj(new Error("timeout")),2500))]));return "#gz="+toB64(b);}catch{}}return "#b64="+toB64(u8);};const trim=sp=>{const eq=new Set(Object.values(sp.equipment||{}).filter(Boolean));const cfgStr=JSON.stringify(sp.config||{});return {...sp,inventory:(sp.inventory||[]).filter(it=>eq.has(it.uid)||it.refine||it.cards?.length||cfgStr.includes(String(it.itemId)))};};const o=new URL(U).origin;let ok=false;if(!mob&&w&&!w.closed){const onM=e=>{if(e.origin!==o)return;if(e.data?.type==="ro-dps-ready"&&e.data?.channel===C)w?.postMessage({type:"ro-dps-snapshot",channel:C,snapshot:snap},o);if(e.data?.type==="ro-dps-ack"&&e.data?.channel===C){ok=true;removeEventListener("message",onM);}};addEventListener("message",onM);w.postMessage({type:"ro-dps-snapshot",channel:C,snapshot:snap},o);for(let i=0;i<25&&!ok;i++){await new Promise(r=>setTimeout(r,200));if(!ok&&!w.closed)w.postMessage({type:"ro-dps-snapshot",channel:C,snapshot:snap},o);}removeEventListener("message",onM);}if(ok){try{w.focus();}catch{}say("已傳送「"+t.name+"」到工作室！");setTimeout(()=>box.remove(),3000);return;}say("正在打包「"+t.name+"」快照…");let h=await enc(snap);if(h.length>24000)h=await enc(trim(snap));const dest=U+h;const showJump=msg=>{box.innerHTML="";const d=document.createElement("div");d.textContent=msg;d.style.cssText="font-weight:700;margin-bottom:8px";const a=document.createElement("a");a.href=dest;if(!mob){a.target=W;a.rel="noopener";}a.textContent="點此立即開啟工作室";a.style.cssText="display:inline-block;margin:4px;padding:9px 14px;border-radius:8px;background:#2563eb;color:#fff;text-decoration:none;font-weight:700";const cp=document.createElement("button");cp.textContent="複製連結";cp.style.cssText="margin:4px;padding:9px 12px;border:1px solid #475569;border-radius:8px;background:#1e293b;color:#fff;font:inherit;cursor:pointer";cp.onclick=async()=>{try{await navigator.clipboard.writeText(dest);cp.textContent="已複製";}catch{prompt("請複製連結：",dest);}};const cl=document.createElement("button");cl.textContent="關閉";cl.style.cssText="margin:4px;padding:9px 10px;border:0;border-radius:8px;background:transparent;color:#94a3b8;font:inherit;cursor:pointer";cl.onclick=()=>box.remove();box.append(d,a,cp,cl);};if(mob){showJump("已取得「"+t.name+"」（"+(h.length/1024).toFixed(1)+" KB），正在跳轉…");location.href=dest;return;}if(w&&!w.closed&&h.length<60000){w.location.href=dest;try{w.focus();}catch{}showJump("已傳送「"+t.name+"」，若未切換分頁請點下方：");setTimeout(()=>{if(document.body.contains(box))box.remove();},6000);return;}if(h.length<60000){showJump("已取得「"+t.name+"」，請點下方開啟：");return;}box.remove();await navigator.clipboard?.writeText(JSON.stringify(snap)).catch(()=>{});alert("角色資料過大，已嘗試複製 JSON，請切回工作室貼上載入。");}catch(e){box.remove();alert("讀取角色失敗："+(e?.message||e));}})();`;
  return `javascript:${asciiEscape(code)}`;
}

async function encodeBuildHash(payload) {
  const toB64 = u8 => {
    let bin = "";
    for (let i = 0; i < u8.length; i += 4096) bin += String.fromCharCode(...u8.subarray(i, i + 4096));
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };
  const encodeRaw = async obj => {
    const u8 = new TextEncoder().encode(JSON.stringify(obj));
    if (typeof CompressionStream === "function" && typeof Blob === "function") {
      try {
        const b = new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
        return "#gz=" + toB64(b);
      } catch {}
    }
    return "#b64=" + toB64(u8);
  };
  let h = await encodeRaw(payload);
  const snapTarget = payload?.roDpsBuild && payload?.snapshot ? payload.snapshot : payload;
  if (h.length > 24000 && Array.isArray(snapTarget?.inventory)) {
    const eq = new Set(Object.values(snapTarget.equipment || {}).filter(Boolean));
    const cfgStr = JSON.stringify(snapTarget.config || {});
    const trimmedSnap = {
      ...snapTarget,
      inventory: snapTarget.inventory.filter(it => eq.has(it.uid) || it.refine || it.cards?.length || cfgStr.includes(String(it.itemId))),
    };
    const trimmedPayload = payload?.roDpsBuild ? {...payload, snapshot: trimmedSnap} : trimmedSnap;
    h = await encodeRaw(trimmedPayload);
  }
  return h;
}

async function decodeHashPayload(rawInput) {
  const str = String(rawInput ?? "").trim();
  const idx = str.search(/#(gz|b64|snap)=/);
  if (idx < 0) return null;
  const hash = str.slice(idx);
  const isGz = hash.startsWith("#gz=");
  const prefixLen = isGz ? 4 : (hash.startsWith("#snap=") ? 6 : 5);
  const b64 = hash.slice(prefixLen).replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - b64.length % 4) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  let text;
  if (isGz) {
    if (typeof DecompressionStream !== "function") {
      throw new Error("此瀏覽器不支援解壓縮書籤資料，請改用「方式二：貼上 JSON」。");
    }
    text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  } else {
    text = new TextDecoder().decode(bytes);
  }
  return JSON.parse(text);
}

async function decodeHashSnapshot() {
  const hash = location.hash;
  if (!hash || hash === "#waiting") return null;
  const parsed = await decodeHashPayload(hash);
  if (!parsed) return null;
  history.replaceState(null, "", location.pathname + location.search);
  return parsed;
}

async function readCharacterFromExtension() {
  const id = Number(gameTab);
  if (!gameTab || !/^\d+$/.test(gameTab) || !Number.isSafeInteger(id)) {
    throw new Error("請從 Chrome 工具列開啟單怪 DPS 試算。");
  }
  let tab;
  try { tab = await chrome.tabs.get(id); }
  catch { throw new Error("原本的遊戲分頁已關閉，請到遊戲分頁重新開啟 DPS 試算。"); }
  if (!tab?.url || new URL(tab.url).origin !== host || new URL(tab.url).pathname.startsWith("/info")) {
    throw new Error("請先到 playpq.com 進入角色，再開啟擴充。");
  }
  const [reply] = await chrome.scripting.executeScript({
    target:{tabId:tab.id},
    func: async allowedOrigin => {
      try {
        if (location.origin !== allowedOrigin) throw new Error("請回到遊戲分頁。");
        function currentName() {
          const classic = [...document.querySelectorAll(".xp-title .caption")]
            .map(node => node.textContent.trim().match(/^(?:RO放置仙境|北歐神話[:：]諾倫放置|P文字冒險Q) - \[(.+)\] .+ Lv\.\d+ \/ Job \d+$/)?.[1])
            .find(Boolean);
          const modern = document.querySelector('.ui2-avatar + div > b:first-child, .ui2-mstatus button[aria-label="打開完整狀態"] > b:first-child');
          const text = modern && [...modern.childNodes].filter(node => node.nodeType === Node.TEXT_NODE)
            .map(node => node.textContent).join("").trim();
          return classic || text;
        }
        const name = currentName();
        if (!name) throw new Error("找不到目前角色，請先進入遊戲畫面。");
        async function get(path) {
          const response = await fetch(path, {credentials:"same-origin", signal:AbortSignal.timeout(10000)});
          if (!response.ok) throw new Error(`讀取角色失敗（HTTP ${response.status}）。`);
          return response.json();
        }
        const {characters} = await get("/api/characters");
        const matches = characters?.filter(entry => entry.name === name);
        if (matches?.length !== 1 || !Number.isSafeInteger(matches[0].id)) throw new Error("無法確認目前角色。");
        const charId = matches[0].id;
        const view = await get(`/api/characters/${charId}?deferCatchup=1`);
        if (currentName() !== name || view.characterId !== charId || view.snapshot?.character?.name !== name) {
          throw new Error("角色已切換，請更新角色後重試。");
        }
        const {character, inventory, equipment, buffs, ailments, cart, config, mapId, heldItems, pet, boostMs} = view.snapshot;
        return {snapshot:{character, inventory, equipment, buffs, ailments, cart, config, mapId, heldItems, pet, boostMs}};
      } catch (error) {
        return {error: error.name === "TimeoutError" ? "讀取角色逾時。" : error.message};
      }
    },
    args:[host],
  });
  const result = reply?.result;
  if (!result?.snapshot?.config || !Array.isArray(result.snapshot.inventory) || !result.snapshot.equipment) {
    throw new Error(result?.error ?? "角色快照不完整。");
  }
  return result.snapshot;
}

// =========================================================================
// Tabs & Theme Navigation
// =========================================================================

function switchTab(tabId) {
  const prevTab = activeTab;
  activeTab = tabId;
  for (const btn of document.querySelectorAll(".tab-btn")) {
    const active = btn.dataset.tab === tabId;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", String(active));
  }
  for (const panel of document.querySelectorAll(".tab-panel")) {
    panel.hidden = panel.id !== `tab-${tabId}`;
  }
  if (prevTab !== tabId && selectedSlot) {
    closeSlotEditor();
    if (equipCatalog) {
      renderGearGrid();
      renderDpsGearStrip();
    }
  }
  mountSlotEditorForTab(tabId);
  const goSimBtn = $("quick-go-sim");
  if (goSimBtn) {
    goSimBtn.textContent = tabId === "simulate" ? "完整 16 場重算 ↻" : "前往 DPS 試算 →";
  }
  if (tabId === "simulate" && simDirty && $("auto-sim-toggle")?.checked && snapshot && !batchSimRunning) {
    scheduleAutoSim(90);
  }
  if (tabId === "tower") {
    towerCtrl?.onTabOpen();
  }
  mobileShell?.onMainTabChanged();
  if (prevTab !== tabId && window.matchMedia?.("(max-width: 768px)").matches) {
    window.scrollTo({top: 0, behavior: "instant"});
  }
}

function updateHeaderRole() {
  if (!snapshot) return;
  const c = snapshot.character;
  const jobDef = jobMap.get(c.job);
  const jobName = jobDef?.name ?? c.job;
  const rebirthStr = currentRebirths > 0 ? `${currentRebirths}轉` : "0轉";
  const srcStr = currentIsCustom ? "自訂" : "匯入";
  $("role").textContent = `${c.name} · ${jobName}（${rebirthStr}）· Base ${c.baseLv}／Job ${c.jobLv} · ${srcStr}`;
  mobileShell?.syncRoleChip(c.name, `${jobName} · Lv${c.baseLv}/${c.jobLv}`);
}

// =========================================================================
// TAB 1: Character Builder & Stat Allocator
// =========================================================================

function populateJobSelect(rebirths, currentJobId) {
  if (!builderInfo) return;
  const wantUpper = rebirths >= 1;
  const sel = $("build-job");
  const expandedItems = EXPANDED_JOB_ORDER
    .map(id => builderInfo.jobs.find(j => j.id === id))
    .filter(Boolean);
  const groups = wantUpper
    ? [
      {label: "進階二轉（上限 Job 70）", items: builderInfo.jobs.filter(j => j.upper && j.tier === 2)},
      {label: "擴充職業（不轉生，選取自動切 0 轉）", items: expandedItems, keepOrder: true},
      {label: "進階一轉（上限 Job 50）", items: builderInfo.jobs.filter(j => j.upper && j.tier === 1)},
      {label: "進階初學者", items: builderInfo.jobs.filter(j => j.upper && j.tier === 0)},
    ]
    : [
      {label: "擴充職業（上限 Job 50／70／99）", items: expandedItems, keepOrder: true},
      {label: "二轉（上限 Job 50）", items: builderInfo.jobs.filter(j => !j.upper && j.tier === 2 && !EXPANDED_JOBS.has(j.id))},
      {label: "一轉（上限 Job 50）", items: builderInfo.jobs.filter(j => !j.upper && j.tier === 1 && !EXPANDED_JOBS.has(j.id))},
      {label: "初學者", items: builderInfo.jobs.filter(j => !j.upper && j.tier === 0)},
    ];
  sel.replaceChildren(...groups.filter(g => g.items.length).map(group => {
    const og = document.createElement("optgroup");
    og.label = group.label;
    const list = group.keepOrder ? group.items : group.items.slice().sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"));
    for (const j of list) {
      og.append(new Option(j.name, j.id));
    }
    return og;
  }));
  if ([...sel.options].some(o => o.value === currentJobId)) {
    sel.value = currentJobId;
  }
}

function renderBuildTab() {
  if (!snapshot || !builderInfo) return;
  const c = snapshot.character;
  const jobDef = jobMap.get(c.job);
  $("build-name").value = c.name;
  $("build-rebirths").value = String(currentRebirths);
  $("rebirth-0").classList.toggle("is-active", currentRebirths === 0);
  $("rebirth-1").classList.toggle("is-active", currentRebirths === 1);
  const totalLvPts = totalStatPointsFor(c.baseLv, currentRebirths);
  const maxJLHint = jobDef?.maxJobLv ?? 70;
  $("rebirth-hint").textContent = EXPANDED_JOBS.has(c.job)
    ? `擴充職業（不轉生）：Lv.1 起始 48 點（目前 Lv.${c.baseLv} 共 ${format(totalLvPts)} 點）、基礎 HP／SP 1.0×、Job 上限 ${maxJLHint}`
    : currentRebirths === 0
      ? `0 轉一般職業：Lv.1 起始 48 點（目前 Lv.${c.baseLv} 共 ${format(totalLvPts)} 點）、基礎 HP／SP 1.0×`
      : `1 轉進階職業：Lv.1 起始 100 點（目前 Lv.${c.baseLv} 共 ${format(totalLvPts)} 點）、基礎 HP／SP ×1.25、Job 上限 70`;

  populateJobSelect(currentRebirths, c.job);
  const maxJL = jobDef?.maxJobLv ?? 70;
  $("build-base-lv").value = String(c.baseLv);
  $("build-job-lv").max = String(maxJL);
  $("build-job-lv").value = String(Math.min(maxJL, c.jobLv));
  $("build-job-lv-max-label").textContent = String(maxJL);
  $("first-job-lv-wrap").hidden = !jobDef || jobDef.tier < 2;
  $("build-first-job-lv").value = String(currentFirstJobLv);

  const showRiding = RIDING_JOBS.has(c.job);
  const showFalcon = FALCON_JOBS.has(c.job);
  const showCart = CART_JOBS.has(c.job);
  $("build-riding-wrap").hidden = !showRiding;
  if (showRiding) $("build-riding").checked = Boolean(c.riding);
  $("build-falcon-wrap").hidden = !showFalcon;
  if (showFalcon) $("build-falcon").checked = Boolean(c.falcon);
  if ($("build-cart-wrap")) {
    $("build-cart-wrap").hidden = !showCart;
    if (showCart) {
      const hasCart = Boolean(snapshot.cart);
      const maxW = cartMaxWeightFor(c.skills);
      const curW = Math.min(maxW, readCartWeightFromSnapshot(snapshot));
      $("build-cart").checked = hasCart;
      $("build-cart-weight-row").hidden = !hasCart;
      $("build-cart-max-weight").textContent = String(maxW);
      $("build-cart-weight").max = String(maxW);
      $("build-cart-weight-range").max = String(maxW);
      if (hasCart) {
        $("build-cart-weight").value = String(curW);
        $("build-cart-weight-range").value = String(curW);
      }
    }
  }

  $("revert-imported-char").hidden = !originalImportedSnapshot;
  $("char-source-hint").textContent = originalImportedSnapshot
    ? "目前以匯入角色為基底，所有配點、技能與裝備修改僅在本機模擬，不會改動遊戲帳號。"
    : "自訂角色模式：可自由設定轉生次數、職業、等級、素質、技能與裝備，完全不需匯入遊戲。";

  renderPetSelector();
  renderBuildAvatar();
  renderStatAllocator();
  updateHeaderRole();
}

function renderBuildAvatar() {
  const host = $("build-avatar-box");
  if (!host || !snapshot) return;
  if (!buildAvatarCtrl) {
    buildAvatarCtrl = createBuildAvatarController(host, {
      onRequestImportPack: () => {
        const d = $("resource-pack-drawer");
        if (d) {
          d.hidden = false;
          d.scrollIntoView({behavior: "smooth", block: "nearest"});
        }
      },
      onChangeSex: sex => {
        if (!snapshot) return;
        snapshot.appearance = {...(snapshot.appearance || {}), sex};
        if (snapshot.character) snapshot.character.sex = sex;
        renderBuildAvatar();
        renderSavedBar();
      },
    });
  }
  const c = snapshot.character;
  const jobDef = jobMap.get(c.job);
  const weaponEntry = effectiveSlotEntry("weapon");
  const weaponDef = weaponEntry ? itemMap.get(weaponEntry.itemId) : null;
  const shieldEntry = effectiveSlotEntry("shield");
  buildAvatarCtrl?.update({
    charName: c.name || "冒險者",
    jobId: c.job || "novice",
    jobName: jobDef?.name || c.job || "初學者",
    baseLv: c.baseLv || 1,
    jobLv: c.jobLv || 1,
    sex: snapshot?.appearance?.sex || c.sex || "m",
    hair: snapshot?.appearance?.hair ?? c.hair ?? 1,
    hairColor: snapshot?.appearance?.hairColor ?? c.hairColor ?? 0,
    riding: Boolean(c.riding),
    cart: Boolean(snapshot?.cart),
    cartWeight: readCartWeightFromSnapshot(snapshot),
    falcon: Boolean(c.falcon),
    headgear: {
      top: effectiveSlotEntry("headTop")?.itemId,
      mid: effectiveSlotEntry("headMid")?.itemId,
      low: effectiveSlotEntry("headLow")?.itemId,
    },
    weaponId: weaponEntry?.itemId ?? null,
    weaponType: weaponDef?.weaponType || "",
    hasShield: Boolean(shieldEntry),
    mapId: snapshot?.config?.lockMap || "",
  });
}

function renderPetSelector() {
  if (!snapshot || !builderInfo) return;
  const sel = $("build-pet");
  const loyalCb = $("build-pet-loyal");
  const desc = $("build-pet-desc");
  if (!sel) return;
  const allPets = builderInfo.pets ?? [];
  const curMob = snapshot.pet?.mob ?? 0;
  const term = ($("build-pet-search")?.value ?? "").trim().normalize("NFKC").toLowerCase();
  const sorted = [...allPets].sort((a, b) => Number(b.hasBonus) - Number(a.hasBonus) || a.gen - b.gen || a.mob - b.mob);
  const filtered = sorted.filter(p => {
    if (p.mob === curMob) return true;
    if (!term) return true;
    return `${p.name} ${p.mob} ${p.loyalText.join(" ")} ${p.loyalUnsupported.join(" ")}`
      .normalize("NFKC").toLowerCase().includes(term);
  });
  sel.replaceChildren(
    new Option("（無寵物）", ""),
    ...filtered.map(p => new Option(
      `${p.name} · ${p.loyalText.length ? p.loyalText.join("、") : "無忠誠加成"}`,
      String(p.mob)
    ))
  );
  sel.value = curMob && petMap.has(curMob) ? String(curMob) : "";
  const chosen = curMob ? petMap.get(curMob) : null;
  loyalCb.disabled = !chosen;
  loyalCb.checked = chosen ? (snapshot.pet?.intimacy ?? 1000) >= 910 : true;
  if (!chosen) {
    desc.textContent = "目前未攜帶寵物；選擇寵物後預設親密度為忠誠（1000），即時套用忠誠加成。";
  } else {
    const loyalOn = loyalCb.checked;
    const bonusStr = chosen.loyalText.length ? chosen.loyalText.join("、") : "此寵物無戰鬥忠誠加成";
    const statusStr = chosen.loyalText.length
      ? (loyalOn ? `已生效（親密度 ${snapshot.pet?.intimacy ?? 1000}）` : `未達忠誠（親密度 ${snapshot.pet?.intimacy ?? 250}，加成未生效）`)
      : "";
    const extraNote = chosen.loyalUnsupported.length
      ? `；原版另有 ${chosen.loyalUnsupported.join("、")}（本引擎暫不支援）`
      : "";
    desc.textContent = `${chosen.name}：${bonusStr}${statusStr ? ` · ${statusStr}` : ""}${extraNote}`;
  }
}

function renderStatRadar(liveTotals = null) {
  const svg = $("stat-radar");
  if (!svg || !snapshot) return;
  const NS = "http://www.w3.org/2000/svg";
  const el = (tag, attrs = {}, text) => {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const c = snapshot.character;
  const panelTotals = lastPreview?.current ?? lastPreview?.base ?? null;
  const bases = STAT_KEYS.map(k => Math.max(1, Math.min(99, Math.trunc(c.stats[k] ?? 1))));
  const totals = STAT_KEYS.map((k, i) => {
    if (Array.isArray(liveTotals) && Number.isFinite(liveTotals[i])) {
      return Math.max(1, Math.trunc(liveTotals[i]));
    }
    return Math.max(1, panelTotals?.[k.toUpperCase()] ?? bases[i]);
  });
  const maxVal = Math.max(100, Math.ceil(Math.max(...totals, ...bases, 100) / 20) * 20);

  const cx = 180, cy = 150, R = 88;
  const point = (idx, ratio) => {
    const angle = (-90 + idx * 60) * Math.PI / 180;
    return [cx + Math.cos(angle) * R * ratio, cy + Math.sin(angle) * R * ratio];
  };
  const polyPoints = vals => vals.map((v, i) => point(i, Math.min(1, Math.max(0, v / maxVal))).map(n => n.toFixed(1)).join(",")).join(" ");

  const nodes = [];
  // Concentric hexagon grid rings
  for (const frac of [0.25, 0.5, 0.75, 1]) {
    const pts = STAT_KEYS.map((_, i) => point(i, frac).map(n => n.toFixed(1)).join(",")).join(" ");
    nodes.push(el("polygon", {points: pts, class: "radar-grid-ring"}));
    const [tx, ty] = point(0, frac);
    nodes.push(el("text", {x: tx + 12, y: ty + 3, class: "radar-tick"}, String(Math.round(maxVal * frac))));
  }
  // Axes
  for (let i = 0; i < 6; i++) {
    const [ax, ay] = point(i, 1);
    nodes.push(el("line", {x1: cx, y1: cy, x2: ax.toFixed(1), y2: ay.toFixed(1), class: "radar-axis"}));
  }
  // Outer polygon (total with bonuses)
  nodes.push(el("polygon", {points: polyPoints(totals), class: "radar-poly-total"}));
  // Inner polygon (base allocated stats)
  nodes.push(el("polygon", {points: polyPoints(bases), class: "radar-poly-base"}));

  // Vertex dots & axis labels
  for (let i = 0; i < 6; i++) {
    const [tx, ty] = point(i, Math.min(1, totals[i] / maxVal));
    const [bx, by] = point(i, Math.min(1, bases[i] / maxVal));
    nodes.push(el("circle", {cx: tx.toFixed(1), cy: ty.toFixed(1), r: 3.6, class: "radar-dot-total"}));
    nodes.push(el("circle", {cx: bx.toFixed(1), cy: by.toFixed(1), r: 3.2, class: "radar-dot-base"}));

    const [lx, ly] = point(i, 1.24);
    const anchor = i === 0 || i === 3 ? "middle" : i < 3 ? "start" : "end";
    const xAdj = i === 0 || i === 3 ? lx : i < 3 ? lx - 2 : lx + 2;
    const yAdj = i === 0 ? ly - 6 : i === 3 ? ly + 8 : ly;
    const bonus = totals[i] - bases[i];
    const bonusStr = bonus === 0 ? "" : bonus > 0 ? `+${bonus}` : `−${Math.abs(bonus)}`;
    nodes.push(el("text", {x: xAdj.toFixed(1), y: (yAdj - 3).toFixed(1), "text-anchor": anchor, class: "radar-label-stat"}, STAT_KEYS[i].toUpperCase()));
    nodes.push(el("text", {x: xAdj.toFixed(1), y: (yAdj + 11).toFixed(1), "text-anchor": anchor, class: "radar-label-val"}, `${bases[i]}${bonusStr}`));
  }
  svg.replaceChildren(...nodes);
}

function bindRepeatingStep(button, step) {
  let holdTimer = null;
  let repeatTimer = null;
  let suppressClick = false;
  const stop = () => {
    clearTimeout(holdTimer);
    clearInterval(repeatTimer);
    holdTimer = repeatTimer = null;
  };
  const stopFromDocument = () => {
    stop();
    document.removeEventListener("pointerup", stopFromDocument, true);
    document.removeEventListener("pointercancel", stopFromDocument, true);
  };
  button.addEventListener("pointerdown", event => {
    if (button.disabled || (event.pointerType === "mouse" && event.button !== 0)) return;
    suppressClick = false;
    stop();
    document.addEventListener("pointerup", stopFromDocument, true);
    document.addEventListener("pointercancel", stopFromDocument, true);
    holdTimer = setTimeout(() => {
      suppressClick = true;
      step();
      // The allocator re-renders on each step, so keep the interval detached
      // from the original button and stop it from the document-level pointerup.
      repeatTimer = setInterval(step, 95);
    }, 380);
  });
  button.addEventListener("click", () => {
    if (suppressClick) {
      suppressClick = false;
      return;
    }
    step();
  });
  window.addEventListener("blur", stopFromDocument);
}

const statRowRefs = new Map();

function ensureStatAllocatorRows() {
  const host = $("stat-allocator");
  if (!host) return false;
  if (statRowRefs.size === STAT_KEYS.length && host.children.length === STAT_KEYS.length && statRowRefs.get("str")?.row?.parentElement === host) {
    return true;
  }
  statRowRefs.clear();
  const statNames = {str: "力量", agi: "敏捷", vit: "體力", int: "智力", dex: "靈巧", luk: "幸運"};
  const frag = document.createDocumentFragment();

  for (const key of STAT_KEYS) {
    const upperKey = key.toUpperCase();
    const row = document.createElement("div");
    row.className = "stat-row";
    row.setAttribute("role", "group");
    row.dataset.stat = key;

    const top = document.createElement("div");
    top.className = "stat-top";
    const meta = document.createElement("div");
    meta.className = "stat-meta";
    const code = document.createElement("span");
    code.className = "stat-code";
    code.textContent = upperKey;
    const name = document.createElement("span");
    name.className = "stat-name";
    name.textContent = statNames[key] ?? "";
    meta.append(code, name);

    const cost = document.createElement("span");
    cost.className = "stat-cost";
    top.append(meta, cost);

    const breakdown = document.createElement("div");
    breakdown.className = "stat-breakdown";
    const mkCell = (label, kind) => {
      const cell = document.createElement("span");
      cell.className = `stat-cell stat-cell-${kind}`;
      const lab = document.createElement("span");
      lab.className = "stat-cell-label";
      lab.textContent = label;
      const num = document.createElement("span");
      num.className = "stat-cell-value";
      cell.append(lab, num);
      breakdown.append(cell);
      return {cell, num};
    };
    const baseCell = mkCell("基礎", "base");
    const equipCell = mkCell("裝備", "equip");
    const finalCell = mkCell("最終", "final");
    const finalMain = document.createElement("span");
    const finalBuff = document.createElement("span");
    finalBuff.className = "stat-buff-tag";
    finalBuff.hidden = true;
    finalCell.num.append(finalMain, finalBuff);

    const sliderWrap = document.createElement("div");
    sliderWrap.className = "stat-slider-wrap";
    const slider = document.createElement("input");
    slider.type = "range";
    slider.className = "stat-slider";
    slider.min = "1";
    slider.max = "99";
    slider.step = "1";
    slider.value = "1";
    slider.setAttribute("aria-label", `${upperKey} 滑桿調整（1～99）`);
    sliderWrap.append(slider);

    const controls = document.createElement("div");
    controls.className = "stat-controls";
    const btns = [];
    const mkBtn = (label, delta) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "stat-step-btn";
      b.textContent = label;
      b.title = `${upperKey} ${delta > 0 ? "增加" : "減少"} ${Math.abs(delta)} 點（按住可連續調整）`;
      b.setAttribute("aria-label", `${upperKey} ${delta > 0 ? "增加" : "減少"} ${Math.abs(delta)} 點`);
      bindRepeatingStep(b, () => adjustStat(key, delta));
      btns.push({btn: b, delta});
      return b;
    };

    const input = document.createElement("input");
    input.type = "number";
    input.className = "stat-input";
    input.min = "1";
    input.max = "99";
    input.inputMode = "numeric";
    input.value = "1";
    input.setAttribute("aria-label", `${upperKey} 基礎值（輸入後按 Enter 或移開焦點套用）`);
    input.onchange = () => {
      const target = Math.max(1, Math.min(99, Math.trunc(Number(input.value) || 1)));
      setStatExact(key, target);
    };
    input.onkeydown = event => {
      if (event.key === "Enter") {
        event.preventDefault();
        input.blur();
      }
    };

    slider.addEventListener("pointerdown", () => { slider.dataset.dragging = "1"; });
    const clearDrag = () => { delete slider.dataset.dragging; };
    slider.addEventListener("pointerup", clearDrag);
    slider.addEventListener("pointercancel", clearDrag);
    slider.addEventListener("input", () => {
      if (!snapshot) return;
      slider.dataset.dragging = "1";
      const clamped = clampStatForPoints(key, Number(slider.value));
      snapshot.character.stats[key] = clamped;
      slider.value = String(clamped);
      renderStatAllocator({activeSliderKey: key});
    });
    slider.addEventListener("change", () => {
      delete slider.dataset.dragging;
      renderStatAllocator();
      scheduleStats();
    });

    controls.append(mkBtn("−10", -10), mkBtn("−1", -1), input, mkBtn("+1", 1), mkBtn("+10", 10));
    row.append(top, breakdown, sliderWrap, controls);
    frag.append(row);
    statRowRefs.set(key, {
      row,
      cost,
      baseNum: baseCell.num,
      equipCell: equipCell.cell,
      equipNum: equipCell.num,
      finalNum: finalCell.num,
      finalMain,
      finalBuff,
      slider,
      input,
      btns,
    });
  }

  host.replaceChildren(frag);
  return true;
}

function renderStatAllocator({activeSliderKey = null} = {}) {
  if (!snapshot) return;
  const c = snapshot.character;
  const freeMode = $("build-free-stats").checked;
  const totalPts = totalStatPointsFor(c.baseLv, currentRebirths);
  const usedPts = spentStatPoints(c.stats);
  const remain = totalPts - usedPts;
  const pill = $("stat-points-summary");
  pill.textContent = remain >= 0
    ? `素質點數：已用 ${format(usedPts)} ／ 可用 ${format(totalPts)}（剩餘 ${format(remain)} 點）`
    : `超出素質點數 ${format(Math.abs(remain))} 點（已用 ${format(usedPts)} ／ 可用 ${format(totalPts)}）`;
  pill.classList.toggle("is-over", remain < 0);
  const meter = $("stat-points-meter");
  const meterFill = $("stat-points-meter-fill");
  if (meter && meterFill) {
    const ratio = totalPts > 0 ? usedPts / totalPts : 0;
    meterFill.style.width = `${Math.max(0, Math.min(100, ratio * 100))}%`;
    meter.classList.toggle("is-over", remain < 0);
    meter.title = `已用 ${format(usedPts)}／可用 ${format(totalPts)} 點`;
  }
  updateBuildValidationUi();
  renderBuildProgressBar();

  if (!ensureStatAllocatorRows()) {
    renderStatRadar();
    return;
  }

  const statNames = {str: "力量", agi: "敏捷", vit: "體力", int: "智力", dex: "靈巧", luk: "幸運"};
  const panelBase = lastPreview?.base ?? null;
  const panelFinal = lastPreview?.current ?? panelBase;
  const liveTotals = [];

  for (const key of STAT_KEYS) {
    const ref = statRowRefs.get(key);
    if (!ref) continue;
    const val = Math.max(1, Math.min(99, Math.trunc(c.stats[key] ?? 1)));
    const upperKey = key.toUpperCase();
    const baseShown = panelBase?.[upperKey] ?? val;
    const finalShown = panelFinal?.[upperKey] ?? baseShown;
    const equipBonus = activeSliderKey ? (Number(ref.row.dataset.equip) || 0) : (baseShown - val);
    const buffBonus = activeSliderKey ? (Number(ref.row.dataset.buff) || 0) : (finalShown - baseShown);
    const displayFinal = activeSliderKey ? (val + equipBonus + buffBonus) : finalShown;
    liveTotals.push(displayFinal);
    const cost1 = val >= 99 ? 0 : statStepCost(val);

    ref.row.dataset.base = String(val);
    ref.row.dataset.equip = String(equipBonus);
    ref.row.dataset.buff = String(buffBonus);
    ref.row.dataset.final = String(displayFinal);
    ref.row.setAttribute(
      "aria-label",
      `${statNames[key] ?? upperKey}：基礎 ${val}，裝備加成 ${equipBonus >= 0 ? "+" : ""}${equipBonus}，最終 ${displayFinal}`
    );
    ref.row.title = `基礎配點 ${val}；裝備／被動 ${equipBonus >= 0 ? "+" : ""}${equipBonus}` +
      (buffBonus !== 0 ? `；Buff ${buffBonus >= 0 ? "+" : ""}${buffBonus}` : "") +
      `；最終 ${displayFinal}`;

    ref.cost.textContent = val >= 99 ? "MAX" : `+1 耗 ${cost1}`;
    ref.baseNum.textContent = String(val);
    ref.equipCell.title = `裝備、套裝與被動技能合計 ${equipBonus >= 0 ? "+" : ""}${equipBonus}`;
    ref.equipNum.textContent = equipBonus === 0 ? "±0" : `${equipBonus > 0 ? "+" : "−"}${Math.abs(equipBonus)}`;
    ref.equipNum.classList.toggle("is-negative", equipBonus < 0);
    ref.equipNum.classList.toggle("is-zero", equipBonus === 0);
    ref.finalMain.textContent = String(displayFinal);
    if (buffBonus !== 0) {
      ref.finalBuff.textContent = `(${buffBonus > 0 ? "+" : "−"}${Math.abs(buffBonus)})`;
      ref.finalBuff.hidden = false;
    } else {
      ref.finalBuff.textContent = "";
      ref.finalBuff.hidden = true;
    }

    if (document.activeElement !== ref.input) {
      ref.input.value = String(val);
    }

    const maxCap = freeMode ? 99 : maxAffordableForStat(key);
    if (key !== activeSliderKey && !ref.slider.dataset.dragging) {
      ref.slider.value = String(val);
    }
    ref.slider.style.setProperty("--pct", `${((val - 1) / 98 * 100).toFixed(2)}%`);
    ref.slider.style.setProperty("--cap-pct", `${((maxCap - 1) / 98 * 100).toFixed(2)}%`);

    for (const {btn, delta} of ref.btns) {
      if (delta < 0) btn.disabled = val <= 1;
      else btn.disabled = val >= 99 || (!freeMode && remain < cost1);
    }
  }
  renderStatRadar(liveTotals);
}

function maxAffordableForStat(key) {
  if (!snapshot) return 99;
  const c = snapshot.character;
  const totalPts = totalStatPointsFor(c.baseLv, currentRebirths);
  const otherSpent = spentStatPoints({...c.stats, [key]: 1});
  let best = 1;
  let acc = otherSpent;
  while (best < 99) {
    const cost = statStepCost(best);
    if (acc + cost > totalPts) break;
    acc += cost;
    best++;
  }
  return Math.max(best, Math.min(99, Math.trunc(c.stats[key] ?? 1)));
}

function clampStatForPoints(key, desired) {
  if (!snapshot) return 1;
  const freeMode = $("build-free-stats").checked;
  const c = snapshot.character;
  let val = Math.max(1, Math.min(99, Math.trunc(desired)));
  if (!freeMode && val > c.stats[key]) {
    const totalPts = totalStatPointsFor(c.baseLv, currentRebirths);
    const otherSpent = spentStatPoints({...c.stats, [key]: 1});
    let best = 1;
    let acc = otherSpent;
    while (best < val && best < 99) {
      const cost = statStepCost(best);
      if (acc + cost > totalPts) break;
      acc += cost;
      best++;
    }
    val = best;
  }
  return val;
}

function setStatExact(key, desired) {
  if (!snapshot) return;
  snapshot.character.stats[key] = clampStatForPoints(key, desired);
  renderStatAllocator();
  scheduleStats();
}

function adjustStat(key, delta) {
  if (!snapshot) return;
  const current = snapshot.character.stats[key] ?? 1;
  setStatExact(key, current + delta);
}

function validateCharacter() {
  const errors = [];
  if (!snapshot?.character) return {ok: true, errors};
  const c = snapshot.character;
  const freeStats = Boolean($("build-free-stats")?.checked);
  const freeSkills = Boolean($("build-free-skills")?.checked);

  if (!freeStats) {
    const totalPts = totalStatPointsFor(c.baseLv, currentRebirths);
    const usedPts = spentStatPoints(c.stats);
    const remain = totalPts - usedPts;
    if (remain < 0) {
      errors.push(`素質點數超出 ${format(Math.abs(remain))} 點（已用 ${format(usedPts)}／可用 ${format(totalPts)}）`);
    }
  }

  const jobDef = jobMap.get(c.job);
  if (!freeSkills && jobDef) {
    const maxPts = totalSkillPointsFor(jobDef, c.jobLv, currentFirstJobLv);
    const bd = getSkillTierBreakdown(jobDef, c.skills ?? {}, c.jobLv, currentFirstJobLv);
    if (bd.totalUsed > maxPts) {
      errors.push(`技能點數超出 ${bd.totalUsed - maxPts} 點（已用 ${bd.totalUsed}／可用 ${maxPts}）`);
    }
    if (bd.isSecondJob && bd.secondSpent > bd.secondCap) {
      errors.push(`二轉技能超出上限 ${bd.secondSpent - bd.secondCap} 點（${bd.secondSpent}／${bd.secondCap}，Job Lv ${c.jobLv}）`);
    }
    if (bd.isSecondJob && bd.secondSpent > 0 && bd.firstSpent < bd.firstReq) {
      errors.push(`已點二轉技能但一轉技能不足（${bd.firstSpent}／需滿 ${bd.firstReq} 點）`);
    }
  }

  if (equipCatalog) {
    for (const {id: slot, name: slotName} of equipCatalog.slots) {
      const entry = effectiveSlotEntry(slot);
      if (!entry?.itemId) continue;
      const def = itemMap.get(entry.itemId);
      if (!def) continue;
      const check = canEquip(def, slot);
      if (!check.ok) {
        errors.push(`${slotName}「${def.name}」無法裝備（${check.reason}）`);
      }
    }
  }

  return {ok: errors.length === 0, errors};
}

function renderBuildProgressBar() {
  const bar = $("build-progress-bar");
  if (!bar || !snapshot?.character) return;
  const c = snapshot.character;
  const v = validateCharacter();
  const totalStatPts = totalStatPointsFor(c.baseLv, currentRebirths);
  const usedStatPts = spentStatPoints(c.stats);
  const remainStatPts = totalStatPts - usedStatPts;
  const freeStats = Boolean($("build-free-stats")?.checked);
  const jobDef = jobMap.get(c.job);
  const maxSkillPts = jobDef ? totalSkillPointsFor(jobDef, c.jobLv, currentFirstJobLv) : 0;
  const skillBd = jobDef ? getSkillTierBreakdown(jobDef, c.skills ?? {}, c.jobLv, currentFirstJobLv) : {totalUsed: 0};
  const freeSkills = Boolean($("build-free-skills")?.checked);

  let equippedCount = 0;
  let hasWeapon = false;
  if (equipCatalog) {
    for (const {id: slot} of equipCatalog.slots) {
      if (effectiveSlotEntry(slot)?.itemId) {
        equippedCount++;
        if (slot === "weapon") hasWeapon = true;
      }
    }
  }
  const buffCount =
    ($("active-buffs")?.querySelectorAll("input:checked").length ?? 0) +
    ($("extra-buffs")?.querySelectorAll(".effect-toggle:checked").length ?? 0);

  const states = {
    build: (!freeStats && remainStatPts < 0)
      ? {cls: "is-error", mark: "✕", hint: `超出 ${format(Math.abs(remainStatPts))} 點`}
      : usedStatPts === 0
        ? {cls: "is-warn", mark: "⚠", hint: "尚未配點"}
        : {cls: "is-ok", mark: "✔", hint: `已用 ${format(usedStatPts)}/${format(totalStatPts)}`},
    skills: (!freeSkills && skillBd.totalUsed > maxSkillPts)
      ? {cls: "is-error", mark: "✕", hint: `超出 ${skillBd.totalUsed - maxSkillPts} 點`}
      : skillBd.totalUsed <= 9 && maxSkillPts > 20
        ? {cls: "is-warn", mark: "⚠", hint: `僅用 ${skillBd.totalUsed}/${maxSkillPts}`}
        : {cls: "is-ok", mark: "✔", hint: `${skillBd.totalUsed}/${maxSkillPts} 點`},
    gear: equippedCount === 0
      ? {cls: "is-warn", mark: "⚠", hint: "未穿裝備"}
      : !hasWeapon
        ? {cls: "is-warn", mark: "⚠", hint: `已穿 ${equippedCount} 件（無武器）`}
        : {cls: "is-ok", mark: "✔", hint: `已穿 ${equippedCount} 件`},
    buffs: buffCount > 0
      ? {cls: "is-ok", mark: "✔", hint: `已啟用 ${buffCount} 項`}
      : {cls: "is-ok", mark: "○", hint: "無額外 Buff"},
    simulate: !v.ok
      ? {cls: "is-error", mark: "✕", hint: "配點有誤"}
      : lastSimContext
        ? {cls: "is-ok", mark: "✔", hint: `DPS ${format(lastSimContext.dps)}`}
        : {cls: "is-warn", mark: "⚠", hint: "待試算"},
  };

  for (const btn of bar.querySelectorAll("[data-progress-tab]")) {
    const key = btn.dataset.progressTab;
    const st = states[key];
    if (!st) continue;
    btn.classList.remove("is-ok", "is-warn", "is-error");
    btn.classList.add(st.cls);
    const mark = btn.querySelector(".progress-mark");
    const hint = btn.querySelector(".progress-hint");
    if (mark) mark.textContent = st.mark;
    if (hint) hint.textContent = st.hint;
  }
}

function updateBuildValidationUi() {
  const v = validateCharacter();
  const banner = $("build-validation-banner");
  const listEl = $("build-validation-list");
  if (banner && listEl) {
    banner.hidden = v.ok;
    listEl.textContent = v.errors.join("；");
  }
  const blockMsg = v.ok ? "" : `配點或裝備尚未合法：${v.errors.join("；")}`;
  for (const id of ["save-current-char", "export-json", "share-char-link"]) {
    const btn = $(id);
    if (!btn) continue;
    btn.disabled = !v.ok || !snapshot;
    if (!v.ok) btn.title = blockMsg;
    else btn.removeAttribute("title");
  }
  renderBuildProgressBar();
  return v;
}

function fixInvalidCharacterBuild() {
  if (!snapshot?.character) return;
  const c = snapshot.character;
  const fixedNotes = [];

  // 1. Trim over-budget stats proportionally from highest stats down
  const totalPts = totalStatPointsFor(c.baseLv, currentRebirths);
  if (!$("build-free-stats")?.checked && spentStatPoints(c.stats) > totalPts) {
    while (spentStatPoints(c.stats) > totalPts) {
      let highestKey = null;
      let highestVal = 1;
      for (const k of STAT_KEYS) {
        const v = c.stats[k] ?? 1;
        if (v > highestVal) {
          highestVal = v;
          highestKey = k;
        }
      }
      if (!highestKey) break;
      c.stats[highestKey] = highestVal - 1;
    }
    fixedNotes.push("已縮減超額素質至可用上限內");
  }

  // 2. Trim over-budget skills
  const jobDef = jobMap.get(c.job);
  if (!$("build-free-skills")?.checked && jobDef) {
    const maxPts = totalSkillPointsFor(jobDef, c.jobLv, currentFirstJobLv);
    let bd = getSkillTierBreakdown(jobDef, c.skills ?? {}, c.jobLv, currentFirstJobLv);
    if (bd.totalUsed > maxPts || (bd.isSecondJob && (bd.secondSpent > bd.secondCap || (bd.secondSpent > 0 && bd.firstSpent < bd.firstReq)))) {
      const nextSkills = {};
      if (jobDef.skillTree.some(s => s.id === "NV_BASIC")) nextSkills.NV_BASIC = 9;
      c.skills = nextSkills;
      if (snapshot.config?.skills) snapshot.config.skills = [];
      fixedNotes.push("已重置超額技能至合法基礎狀態");
    }
  }

  // 3. Unequip invalid items
  const removedGear = pruneInvalidEquipment();
  if (removedGear.length) fixedNotes.push(`已卸下不合規裝備：${removedGear.join("、")}`);

  renderBuildTab();
  renderSkillTree();
  renderGearGrid();
  if (selectedSlot) renderSlotEditor(selectedSlot, {preserveSearch: true});
  renderDpsQuickGear();
  updateBuildValidationUi();
  void refreshAttackSkillsAndStats();
  if (fixedNotes.length) $("status").textContent = `已完成修正：${fixedNotes.join("；")}。`;
}

async function handleJobOrLevelChange({jobChanged = false} = {}) {
  if (!snapshot || !builderInfo) return;
  const c = snapshot.character;
  const jobDef = jobMap.get(c.job);
  if (jobDef) {
    c.jobLv = Math.max(1, Math.min(jobDef.maxJobLv, Math.trunc(c.jobLv)));
    if (jobChanged) {
      // Keep only skills belonging to the new job's skill tree
      const allowed = new Map(jobDef.skillTree.map(s => [s.id, s]));
      const nextSkills = {};
      for (const [sid, lv] of Object.entries(c.skills ?? {})) {
        const entry = allowed.get(sid);
        if (entry && lv > 0) nextSkills[sid] = Math.min(entry.maxLv, lv);
      }
      if (allowed.has("NV_BASIC") && !nextSkills.NV_BASIC) nextSkills.NV_BASIC = 9;
      c.skills = nextSkills;
      if (!RIDING_JOBS.has(c.job)) delete c.riding;
      if (!FALCON_JOBS.has(c.job)) delete c.falcon;
      if (!CART_JOBS.has(c.job)) snapshot.cart = null;
      else if (!snapshot.cart) snapshot.cart = {items: [], weight: 8000, overrideWeight: true};
      // Clean auto-cast skills that no longer exist
      if (snapshot.config?.skills) {
        snapshot.config.skills = snapshot.config.skills.filter(s => (c.skills[s.skill] ?? 0) > 0);
      }
    }
  }
  c.hp = 999999;
  c.sp = 999999;
  renderBuildTab();
  renderSkillTree();
  await refreshDerivedCatalogs();
  const pruned = pruneInvalidEquipment();
  const prunedBuffs = refreshBuffEligibility();
  const notices = [];
  if (pruned.length) {
    renderGearGrid();
    if (selectedSlot) renderSlotEditor(selectedSlot, {preserveSearch: true});
    renderDpsQuickGear();
    notices.push(`不合規裝備：${pruned.join("、")}`);
  }
  if (prunedBuffs.length) {
    scheduleSaveDpsSettings();
    notices.push(`不合規藥水 Buff：${prunedBuffs.join("、")}`);
  }
  if (notices.length) {
    scheduleStats();
    $("status").textContent = `職業或等級變更，已自動移除${notices.join("；")}。`;
  }
  updateBuildValidationUi();
}

// =========================================================================
// TAB 2: Skill Tree Allocator
// =========================================================================

function getSkillTreeEntry(skillId) {
  return jobMap.get(snapshot?.character?.job)?.skillTree.find(s => s.id === skillId);
}

function collectMissingPrereqs(jobDef, skillMap, skillId, visited = new Set()) {
  if (visited.has(skillId)) return [];
  visited.add(skillId);
  const entry = jobDef.skillTree.find(s => s.id === skillId);
  if (!entry?.requires) return [];
  const steps = [];
  for (const [reqId, reqLv] of Object.entries(entry.requires)) {
    const cur = skillMap[reqId] ?? 0;
    if (cur < reqLv) {
      steps.push(...collectMissingPrereqs(jobDef, skillMap, reqId, visited));
      steps.push({id: reqId, targetLv: reqLv});
    }
  }
  return steps;
}

function setSkillLevel(skillId, targetLv) {
  if (!snapshot || !builderInfo) return;
  const c = snapshot.character;
  const jobDef = jobMap.get(c.job);
  if (!jobDef) return;
  const entry = jobDef.skillTree.find(s => s.id === skillId);
  if (!entry) return;

  const freeSkills = $("build-free-skills").checked;
  const maxPts = totalSkillPointsFor(jobDef, c.jobLv, currentFirstJobLv);
  const nextMap = {...(c.skills ?? {})};
  const clamped = Math.max(0, Math.min(entry.maxLv, Math.trunc(targetLv)));

  if (clamped > (nextMap[skillId] ?? 0)) {
    // Auto-satisfy prerequisites
    const prereqs = collectMissingPrereqs(jobDef, nextMap, skillId);
    for (const p of prereqs) {
      nextMap[p.id] = Math.max(nextMap[p.id] ?? 0, p.targetLv);
    }
    nextMap[skillId] = clamped;
    if (!freeSkills && entry.questJobLv == null) {
      if (entry.minJobLv != null && c.jobLv < entry.minJobLv) {
        $("status").textContent = `「${entry.name}」需要 Job Lv ${entry.minJobLv}（目前 ${c.jobLv}），可提高 Job Lv 或勾選「不限技能點」。`;
        return;
      }
      const nextBd = getSkillTierBreakdown(jobDef, nextMap, c.jobLv, currentFirstJobLv);
      const touchesSecondJob = nextBd.secondJobIds.has(skillId) || prereqs.some(p => nextBd.secondJobIds.has(p.id));
      if (nextBd.isSecondJob && touchesSecondJob && nextBd.secondSpent > nextBd.secondCap) {
        $("status").textContent = `二轉技能點數上限為 ${nextBd.secondCap} 點（目前需要 ${nextBd.secondSpent} 點，Job Lv ${c.jobLv}）。可提高 Job Lv 或勾選「不限技能點」。`;
        return;
      }
      if (nextBd.totalUsed > maxPts) {
        $("status").textContent = `技能點數不足（需要 ${nextBd.totalUsed} 點，目前可用 ${maxPts} 點）。可提高 Job Lv 或勾選「不限技能點」。`;
        return;
      }
    }
  } else {
    if (!freeSkills && skillId === "NV_BASIC" && jobDef.tier >= 1 && clamped < 9) {
      $("status").textContent = "已轉職角色的基本技能（NV_BASIC）須維持 Lv 9；若需自由調整請勾選「不限技能點」。";
      return;
    }
    nextMap[skillId] = clamped;
    if (clamped === 0) delete nextMap[skillId];
    // Cascade-lower skills that require this skill above its new level
    let changed = true;
    while (changed) {
      changed = false;
      for (const s of jobDef.skillTree) {
        if (!(nextMap[s.id] > 0) || !s.requires) continue;
        for (const [reqId, reqLv] of Object.entries(s.requires)) {
          if ((nextMap[reqId] ?? 0) < reqLv) {
            delete nextMap[s.id];
            changed = true;
            break;
          }
        }
      }
    }
    // Allow lowering 1st-job skills even when 2nd-job skills are drafted; 1st-job column header shows the remaining quota reminder.
  }

  c.skills = nextMap;
  // Sync auto-cast skills levels if configured
  if (snapshot.config?.skills) {
    const copied = c.plagiarized;
    const availableLevel = id => c.skills[id] ||
      (copied?.skill === id ? Math.min(copied.lv, c.skills.RG_PLAGIARISM ?? 0) : 0);
    snapshot.config.skills = snapshot.config.skills
      .filter(s => availableLevel(s.skill) > 0)
      .map(s => ({...s, lv: Math.min(s.lv, availableLevel(s.skill))}));
  }
  $("status").textContent = "";
  renderSkillTree();
  updateBuildValidationUi();
  void refreshAttackSkillsAndStats();
}

function toggleAutoCastSkill(skillId, enabled, copiedLevel = 0) {
  if (!snapshot) return;
  const lv = snapshot.character.skills?.[skillId] || copiedLevel;
  snapshot.config.skills = (snapshot.config.skills ?? []).filter(s => !(s.skill === skillId && s.use === "attack"));
  if (enabled && lv > 0) {
    snapshot.config.skills.push({skill: skillId, lv, use: "attack", percent: 0, enabled: true});
  }
  scheduleStats();
}

function skillIconTheme(entry) {
  const id = entry.id;
  if (/FIRE|MAGNUM|METEOR|PILLAR|DEMONSTRATION/.test(id)) return {bg: "linear-gradient(135deg,#ea580c,#dc2626)", glyph: "flame"};
  if (/COLD|FROST|STORM|ICE|WATER|SG_|FREEZE/.test(id)) return {bg: "linear-gradient(135deg,#0284c7,#2563eb)", glyph: "snow"};
  if (/LIGHTNING|JUPITEL|THUNDER|VERMILION/.test(id)) return {bg: "linear-gradient(135deg,#eab308,#ca8a04)", glyph: "bolt"};
  if (/HEAL|SANCTUARY|RESURRECT|RECOVERY|POTION|PITCHER|FIRSTAID/.test(id)) return {bg: "linear-gradient(135deg,#16a34a,#059669)", glyph: "cross"};
  if (/BLESS|ANGEL|HOLY|MAGNUS|TURNUNDEAD|ASPERSIO|GLORIA|ASSUMPTIO|KYRIE|SUFFRAGIUM|IMPOSITIO|CR_|PA_|PR_|HP_|AL_/.test(id)) {
    return {bg: "linear-gradient(135deg,#d97706,#b45309)", glyph: entry.attack ? "spark" : "halo"};
  }
  if (/POISON|VENOM|ENVENOM|CLOAK|HIDE|STEAL|SONIC|GRIMTOOTH|METEORASSAULT|AS_|ASC_|TF_|RG_|ST_/.test(id)) {
    return {bg: "linear-gradient(135deg,#7c3aed,#5b21b6)", glyph: "dagger"};
  }
  if (/BOW|ARROW|DOUBLE|SHOWER|STRAFE|FALCON|BLITZ|TRAP|SNARE|LANDMINE|BLAST|CLAYMORE|AC_|HT_|SN_/.test(id)) {
    return {bg: "linear-gradient(135deg,#0d9488,#0f766e)", glyph: /TRAP|SNARE|MINE|CLAYMORE/.test(id) ? "trap" : "bow"};
  }
  if (/BA_|DC_|BD_|CG_|SONG|WHISTLE|BRAGI|HUMMING|KISS|APPLE|ENCORE/.test(id)) {
    return {bg: "linear-gradient(135deg,#db2777,#9333ea)", glyph: "music"};
  }
  if (/SPEAR|PIERCE|BRANDISH|SPIRAL/.test(id)) return {bg: "linear-gradient(135deg,#b91c1c,#7f1d1d)", glyph: "spear"};
  if (/SHIELD|GUARD|DEFENDER|REFLECT|AUTOGUARD|ENDURE|SACRIFICE/.test(id)) return {bg: "linear-gradient(135deg,#475569,#1e293b)", glyph: "shield"};
  if (/MONK|MO_|CH_|FIST|COMBO|SPIRIT|FINGER|OCCULT|INVESTIGATE|ASURA/.test(id)) return {bg: "linear-gradient(135deg,#c2410c,#9a3412)", glyph: "fist"};
  if (/BS_|WS_|MC_|AM_|CART|MAMMONITE|OVERTHRUST|ADRENALINE|FORGE|PHARMACY|ACID|BOMB/.test(id)) {
    return {bg: "linear-gradient(135deg,#ca8a04,#854d0e)", glyph: "hammer"};
  }
  if (/WZ_|HW_|MG_|SA_|PF_|BOLT|SOUL|MAGIC|CAST|SPELL|EARTH|HEAVEN/.test(id)) {
    return {bg: "linear-gradient(135deg,#4f46e5,#3730a3)", glyph: "wand"};
  }
  if (entry.attack) return {bg: "linear-gradient(135deg,#dc2626,#991b1b)", glyph: "sword"};
  if (entry.questJobLv != null) return {bg: "linear-gradient(135deg,#d97706,#92400e)", glyph: "star"};
  return {bg: "linear-gradient(135deg,#475569,#334155)", glyph: "book"};
}

const SKILL_GLYPHS = {
  sword: '<path d="M14.5 3.5L20.5 3.5L20.5 9.5L10.5 19.5L4.5 13.5L14.5 3.5Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M3 21L7.5 16.5M6 12L12 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  spear: '<path d="M4 20L19 5M14 4L20 4L20 10" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
  bow: '<path d="M5 19C5 11 11 5 19 5M5 19L19 5M14 5H19V10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  dagger: '<path d="M18 4L20 6L11 15L9 13L18 4ZM4 20L9.5 14.5M8 11L13 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  flame: '<path d="M12 3C12 3 17 7.5 17 12.5A5 5 0 0 1 7 12.5C7 9.5 9 7.5 9 7.5C9 9.5 10.5 10 10.5 10C10.5 7 12 3 12 3Z" fill="currentColor"/>',
  snow: '<path d="M12 3V21M3 12H21M5.6 5.6L18.4 18.4M18.4 5.6L5.6 18.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  bolt: '<path d="M13 2L4 14H11L10 22L20 10H13L13 2Z" fill="currentColor"/>',
  cross: '<path d="M9 4H15V9H20V15H15V20H9V15H4V9H9V4Z" fill="currentColor"/>',
  halo: '<circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 2V5M12 19V22M2 12H5M19 12H22" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  spark: '<path d="M12 2L14.5 9.5L22 12L14.5 14.5L12 22L9.5 14.5L2 12L9.5 9.5L12 2Z" fill="currentColor"/>',
  shield: '<path d="M12 3L19 6V12C19 16.5 15.8 19.8 12 21C8.2 19.8 5 16.5 5 12V6L12 3Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  music: '<path d="M9 18V6L19 4V16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6.5" cy="18" r="2.5" fill="currentColor"/><circle cx="16.5" cy="16" r="2.5" fill="currentColor"/>',
  trap: '<path d="M4 17H20M6 17L9 8L12 13L15 8L18 17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  fist: '<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 11V8M12 11V7M15 11V8M8 14H16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  hammer: '<path d="M4 20L13 11M10 6L15 3L20 8L17 13L10 6Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  wand: '<path d="M4 20L15 9M15 4V7M20 9H17M18.5 5.5L16.5 7.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  star: '<path d="M12 3L14.8 8.7L21 9.6L16.5 14L17.6 20.2L12 17.2L6.4 20.2L7.5 14L3 9.6L9.2 8.7L12 3Z" fill="currentColor"/>',
  book: '<path d="M5 4H14C16 4 19 5 19 7V19C19 17.5 16 17 14 17H5V4Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9 8H15M9 12H14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
};

function createSkillIconEl(entry) {
  const {bg, glyph} = skillIconTheme(entry);
  const box = document.createElement("div");
  box.className = "skill-icon";
  box.style.background = bg;
  box.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${SKILL_GLYPHS[glyph] ?? SKILL_GLYPHS.book}</svg>`;
  return box;
}

function skillDescriptionAt(entry, level) {
  const shownLevel = Math.max(1, level);
  const text = entry.descs?.[shownLevel - 1];
  return text ? `Lv.${shownLevel} · ${text}` : entry.desc || "遊戲資料未提供技能描述。";
}

function renderSkillInspector(jobDef, autoCastSet, skillNameById, breakdown) {
  const box = $("skill-inspector");
  if (!box) return;
  const entry = selectedSkillId ? jobDef.skillTree.find(s => s.id === selectedSkillId) : null;
  if (!entry) {
    box.hidden = true;
    return;
  }
  const c = snapshot.character;
  const lv = c.skills?.[entry.id] ?? 0;
  const freeSkills = $("build-free-skills").checked;
  const tierTag = getSkillTierTag(entry, breakdown);
  const lockReason = lv < entry.maxLv ? getSkillTierLockReason(entry, breakdown, c.jobLv, freeSkills) : null;
  box.hidden = false;

  const main = document.createElement("div");
  main.className = "skill-inspector-main";
  const head = document.createElement("div");
  head.className = "skill-inspector-head";
  const title = document.createElement("strong");
  title.textContent = `${entry.name}（Lv ${lv} / ${entry.maxLv}）`;
  head.append(title);
  if (tierTag && breakdown.isSecondJob) {
    const b = document.createElement("span");
    b.className = `mini-tag ${tierTag === "二轉" ? "tag-tier2" : "tag-tier1"}`;
    b.textContent = `${tierTag}技能`;
    head.append(b);
  }
  if (entry.attack) {
    const b = document.createElement("span");
    b.className = "mini-tag tag-attack";
    b.textContent = "主動攻擊";
    head.append(b);
  }
  if (entry.questJobLv != null) {
    const b = document.createElement("span");
    b.className = "mini-tag tag-quest";
    b.textContent = "任務技能（免技能點）";
    head.append(b);
  }
  if (lockReason) {
    const b = document.createElement("span");
    b.className = "mini-tag tag-tier-lock";
    b.textContent = `🔒 ${lockReason}`;
    head.append(b);
  }
  if (entry.requires) {
    for (const [reqId, reqLv] of Object.entries(entry.requires)) {
      const met = (c.skills?.[reqId] ?? 0) >= reqLv;
      const b = document.createElement("span");
      b.className = `mini-tag ${met ? "tag-ok" : "tag-req"}`;
      b.textContent = `前置：${skillNameById.get(reqId) ?? reqId} Lv.${reqLv}`;
      head.append(b);
    }
  }
  const desc = document.createElement("p");
  desc.className = "skill-inspector-desc";
  desc.textContent = skillDescriptionAt(entry, lv);
  main.append(head, desc);

  const actions = document.createElement("div");
  actions.className = "skill-inspector-actions";
  const stepper = document.createElement("div");
  stepper.className = "skill-stepper";
  for (const [label, target, disabled] of [
    ["0", 0, lv <= 0],
    ["−", lv - 1, lv <= 0],
    ["+", lv + 1, lv >= entry.maxLv],
    ["滿", entry.maxLv, lv >= entry.maxLv],
  ]) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = label;
    btn.disabled = disabled;
    btn.onclick = () => setSkillLevel(entry.id, target);
    stepper.append(btn);
  }
  actions.append(stepper);

  if (entry.attack && lv > 0) {
    const autoLabel = document.createElement("label");
    autoLabel.className = "check inline-check";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = autoCastSet.has(entry.id);
    cb.onchange = () => toggleAutoCastSkill(entry.id, cb.checked);
    autoLabel.append(cb, "加入掛機施放");
    actions.append(autoLabel);
  }

  box.replaceChildren(main, actions);
}

function createSkillNodeElement(entry, {c, matchesFilter, isStatic = false, onHover, breakdown, freeSkills = false}) {
  const lv = c.skills?.[entry.id] ?? 0;
  const reqsMet = !entry.requires || Object.entries(entry.requires).every(([rid, rlv]) => (c.skills?.[rid] ?? 0) >= rlv);
  const tierTag = breakdown ? getSkillTierTag(entry, breakdown) : null;
  const tierLockReason = breakdown && lv < entry.maxLv
    ? getSkillTierLockReason(entry, breakdown, c.jobLv, freeSkills)
    : null;
  const node = document.createElement("div");
  node.className = `skill-node${isStatic ? " skill-node-static" : ""}`;
  node.dataset.skillId = entry.id;
  if (lv > 0) node.classList.add("is-learned");
  if (lv >= entry.maxLv) node.classList.add("is-maxed");
  if (!reqsMet && lv === 0) node.classList.add("is-locked");
  if (tierLockReason && lv === 0) node.classList.add("is-tier-locked");
  if (selectedSkillId === entry.id) node.classList.add("is-selected");
  if (!matchesFilter) node.classList.add("is-dimmed");
  const reqLines = entry.requires
    ? Object.entries(entry.requires).map(([rid, rlv]) => {
        const cur = c.skills?.[rid] ?? 0;
        const rName = jobMap.get(c.job)?.skillTree.find(s => s.id === rid)?.name ?? rid;
        return `${cur >= rlv ? "✔" : "✕"} ${rName} Lv.${rlv}（目前 ${cur}）`;
      })
    : [];
  const stateIcon = lv >= entry.maxLv ? "✓" : lv > 0 ? "●" : (!reqsMet || tierLockReason) ? "🔒" : "○";
  node.title = [
    `${stateIcon} ${entry.name}${tierTag ? ` [${tierTag}]` : ""} (Lv ${lv}/${entry.maxLv})`,
    ...(reqLines.length ? [`前置條件：${reqLines.join("、")}`] : []),
    ...(tierLockReason ? [`🔒 ${tierLockReason}`] : []),
    skillDescriptionAt(entry, lv),
    "左鍵升級、右鍵降級",
  ].join("\n");

  const top = document.createElement("div");
  top.className = "skill-node-top";
  const title = document.createElement("div");
  title.className = "skill-node-title";
  const stSpan = document.createElement("span");
  stSpan.className = "skill-state-icon";
  stSpan.setAttribute("aria-hidden", "true");
  stSpan.textContent = stateIcon;
  title.append(stSpan, entry.name);
  if (tierTag && breakdown?.isSecondJob) {
    const tBadge = document.createElement("span");
    tBadge.className = `skill-tier-pill ${tierTag === "二轉" ? "is-t2" : "is-t1"}`;
    tBadge.textContent = tierTag;
    title.append(" ", tBadge);
  }
  const info = document.createElement("button");
  info.type = "button";
  info.className = "skill-node-info";
  info.textContent = "ⓘ";
  info.setAttribute("aria-label", `查看${entry.name}描述`);
  info.title = "查看技能描述";
  info.onclick = event => {
    event.stopPropagation();
    selectedSkillId = entry.id;
    renderSkillTree();
    $("skill-inspector").scrollIntoView({block: "nearest"});
  };
  top.append(createSkillIconEl(entry), title, info);

  const bottom = document.createElement("div");
  bottom.className = "skill-node-bottom";
  const lvEl = document.createElement("span");
  lvEl.className = "skill-node-lv";
  lvEl.textContent = `Lv ${lv}/${entry.maxLv}`;

  const btns = document.createElement("div");
  btns.className = "skill-node-btns";
  const bMinus = document.createElement("button");
  bMinus.type = "button"; bMinus.textContent = "−"; bMinus.disabled = lv <= 0;
  bMinus.onclick = e => { e.stopPropagation(); selectedSkillId = entry.id; setSkillLevel(entry.id, lv - 1); };
  const bPlus = document.createElement("button");
  bPlus.type = "button"; bPlus.textContent = "+"; bPlus.disabled = lv >= entry.maxLv;
  bPlus.onclick = e => { e.stopPropagation(); selectedSkillId = entry.id; setSkillLevel(entry.id, lv + 1); };
  const bMax = document.createElement("button");
  bMax.type = "button"; bMax.textContent = "滿"; bMax.disabled = lv >= entry.maxLv;
  bMax.onclick = e => { e.stopPropagation(); selectedSkillId = entry.id; setSkillLevel(entry.id, entry.maxLv); };
  btns.append(bMinus, bPlus, bMax);
  bottom.append(lvEl, btns);

  const bar = document.createElement("div");
  bar.className = "skill-node-bar";
  const fill = document.createElement("div");
  fill.className = "skill-node-bar-fill";
  fill.style.width = `${Math.round(lv / Math.max(1, entry.maxLv) * 100)}%`;
  bar.append(fill);

  node.append(top, bottom, bar);
  node.onclick = () => {
    selectedSkillId = entry.id;
    if (lv < entry.maxLv) setSkillLevel(entry.id, lv + 1);
    else renderSkillTree();
  };
  node.oncontextmenu = e => {
    e.preventDefault();
    selectedSkillId = entry.id;
    if (lv > 0) setSkillLevel(entry.id, lv - 1);
    else renderSkillTree();
  };
  if (onHover) {
    node.onmouseenter = () => onHover(entry.id);
    node.onmouseleave = () => onHover(null);
  }
  return node;
}

function renderSkillTreeGraph(jobDef, matchSet, autoCastSet, skillNameById, breakdown, freeSkills) {
  const c = snapshot.character;
  const questSkills = jobDef.skillTree.filter(s => s.questJobLv != null);
  const regularSkills = jobDef.skillTree.filter(s => s.questJobLv == null);
  const regMap = new Map(regularSkills.map(s => [s.id, s]));

  // Build adjacency for regular skills
  const parentsOf = new Map();
  const childrenOf = new Map();
  for (const s of regularSkills) {
    parentsOf.set(s.id, []);
    childrenOf.set(s.id, []);
  }
  for (const s of regularSkills) {
    if (!s.requires) continue;
    for (const [reqId, reqLv] of Object.entries(s.requires)) {
      if (!regMap.has(reqId)) continue;
      parentsOf.get(s.id).push({id: reqId, lv: reqLv});
      childrenOf.get(reqId).push({id: s.id, lv: reqLv});
    }
  }

  const connected = regularSkills.filter(s => parentsOf.get(s.id).length > 0 || childrenOf.get(s.id).length > 0);
  const standalone = regularSkills.filter(s => parentsOf.get(s.id).length === 0 && childrenOf.get(s.id).length === 0);

  if (selectedSkillId && !jobDef.skillTree.some(s => s.id === selectedSkillId)) {
    selectedSkillId = null;
  }
  renderSkillInspector(jobDef, autoCastSet, skillNameById, breakdown);

  // Connected DAG Layout (longest-path depth + barycenter column order)
  const connSec = $("skill-graph-connected-sec");
  const canvas = $("skill-graph-canvas");
  connSec.hidden = connected.length === 0;
  if (connected.length) {
    const depth = new Map();
    const calcDepth = (id, stack = new Set()) => {
      if (depth.has(id)) return depth.get(id);
      if (stack.has(id)) return 0;
      stack.add(id);
      const ps = parentsOf.get(id) ?? [];
      const d = ps.length ? 1 + Math.max(...ps.map(p => calcDepth(p.id, stack))) : 0;
      depth.set(id, d);
      return d;
    };
    for (const s of connected) calcDepth(s.id);

    const maxDepth = Math.max(0, ...depth.values());
    const rows = Array.from({length: maxDepth + 1}, () => []);
    for (const s of connected) rows[depth.get(s.id)].push(s);

    // Order row 0 by subtree weight & original tree order so related roots stay together
    const subtreeSize = (id, seen = new Set()) => {
      if (seen.has(id)) return 0;
      seen.add(id);
      return 1 + (childrenOf.get(id) ?? []).reduce((sum, ch) => sum + subtreeSize(ch.id, seen), 0);
    };
    const origIdx = new Map(regularSkills.map((s, i) => [s.id, i]));
    rows[0].sort((a, b) => subtreeSize(b.id) - subtreeSize(a.id) || origIdx.get(a.id) - origIdx.get(b.id));

    const colOf = new Map();
    rows[0].forEach((s, idx) => colOf.set(s.id, idx));
    for (let r = 1; r < rows.length; r++) {
      rows[r].sort((a, b) => {
        const avg = s => {
          const ps = parentsOf.get(s.id);
          return ps.reduce((sum, p) => sum + (colOf.get(p.id) ?? 0), 0) / Math.max(1, ps.length);
        };
        return avg(a) - avg(b) || origIdx.get(a.id) - origIdx.get(b.id);
      });
      rows[r].forEach((s, idx) => colOf.set(s.id, idx));
    }

    const NODE_W = 142, NODE_H = 86, GAP_X = 28, GAP_Y = 48, PAD = 10;
    const maxCols = Math.max(...rows.map(r => r.length));
    const totalW = PAD * 2 + maxCols * NODE_W + Math.max(0, maxCols - 1) * GAP_X;
    const totalH = PAD * 2 + rows.length * NODE_H + Math.max(0, rows.length - 1) * GAP_Y;
    canvas.style.width = `${totalW}px`;
    canvas.style.height = `${totalH}px`;

    const pos = new Map();
    for (let r = 0; r < rows.length; r++) {
      const rowW = rows[r].length * NODE_W + Math.max(0, rows[r].length - 1) * GAP_X;
      const startX = (totalW - rowW) / 2;
      const y = PAD + r * (NODE_H + GAP_Y);
      rows[r].forEach((s, idx) => {
        pos.set(s.id, {x: startX + idx * (NODE_W + GAP_X), y, r});
      });
    }

    // Build SVG edges
    const NS = "http://www.w3.org/2000/svg";
    const svgEl = (tag, attrs = {}, text) => {
      const node = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
      if (text !== undefined) node.textContent = text;
      return node;
    };
    const svg = svgEl("svg", {class: "skill-graph-svg", width: totalW, height: totalH, viewBox: `0 0 ${totalW} ${totalH}`});
    const defs = svgEl("defs");
    const addMarker = (id, color) => {
      const m = svgEl("marker", {id, viewBox: "0 0 10 10", refX: "8.5", refY: "5", markerWidth: "6", markerHeight: "6", orient: "auto-start-reverse"});
      m.append(svgEl("path", {d: "M 0 1 L 10 5 L 0 9 z", fill: color}));
      defs.append(m);
    };
    addMarker("arrow-unmet", "var(--border-strong)");
    addMarker("arrow-met", "var(--green)");
    addMarker("arrow-hi", "var(--accent)");
    svg.append(defs);

    const edgeEls = [];
    for (const s of connected) {
      const childPos = pos.get(s.id);
      const ps = parentsOf.get(s.id);
      ps.forEach((p, pIdx) => {
        const parentPos = pos.get(p.id);
        if (!parentPos || !childPos) return;
        const met = (c.skills?.[p.id] ?? 0) >= p.lv;
        const x1 = parentPos.x + NODE_W / 2;
        const y1 = parentPos.y + NODE_H;
        const offsetX = ps.length > 1 ? (pIdx - (ps.length - 1) / 2) * 24 : 0;
        const x2 = childPos.x + NODE_W / 2 + offsetX;
        const y2 = childPos.y - 2;
        const rowSpan = childPos.r - parentPos.r;
        let d, lx, ly;
        if (rowSpan <= 1) {
          const midY = (y1 + y2) / 2;
          d = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
          lx = (x1 + x2) / 2;
          ly = midY;
        } else {
          // Route smoothly around intermediate rows
          const bendX = x1 <= x2 ? Math.max(x1, x2) + 34 : Math.min(x1, x2) - 34;
          const midY1 = y1 + 22;
          const midY2 = y2 - 22;
          d = `M ${x1} ${y1} C ${x1} ${midY1}, ${bendX} ${midY1}, ${bendX} ${(y1 + y2) / 2} S ${x2} ${midY2}, ${x2} ${y2}`;
          lx = x2;
          ly = y2 - 14;
        }
        const path = svgEl("path", {
          d,
          class: `skill-edge${met ? " is-met" : ""}`,
          "marker-end": met ? "url(#arrow-met)" : "url(#arrow-unmet)",
        });
        path.dataset.from = p.id;
        path.dataset.to = s.id;
        path.dataset.met = met ? "1" : "0";
        svg.append(path);
        edgeEls.push(path);

        // Required level pill on the arrow
        const pillW = 28, pillH = 14;
        svg.append(
          svgEl("rect", {
            x: (lx - pillW / 2).toFixed(1),
            y: (ly - pillH / 2).toFixed(1),
            width: pillW,
            height: pillH,
            rx: 7,
            class: `skill-edge-pill-bg${met ? " is-met" : ""}`,
          }),
          svgEl("text", {
            x: lx.toFixed(1),
            y: ly.toFixed(1),
            class: `skill-edge-pill-text${met ? " is-met" : ""}`,
          }, `Lv.${p.lv}`)
        );
      });
    }

    const highlightEdges = hoveredId => {
      const focusId = hoveredId || selectedSkillId;
      for (const path of edgeEls) {
        const hi = Boolean(focusId && (path.dataset.from === focusId || path.dataset.to === focusId));
        path.classList.toggle("is-highlight", hi);
        path.setAttribute("marker-end", hi ? "url(#arrow-hi)" : path.dataset.met === "1" ? "url(#arrow-met)" : "url(#arrow-unmet)");
      }
    };

    const nodeEls = connected.map(entry => {
      const node = createSkillNodeElement(entry, {
        c,
        matchesFilter: matchSet.has(entry.id),
        isStatic: false,
        onHover: highlightEdges,
        breakdown,
        freeSkills,
      });
      const p = pos.get(entry.id);
      node.style.left = `${p.x}px`;
      node.style.top = `${p.y}px`;
      return node;
    });
    highlightEdges(null);
    canvas.replaceChildren(svg, ...nodeEls);
  }

  // Standalone skills section
  $("skill-graph-standalone-sec").hidden = standalone.length === 0;
  $("skill-graph-standalone").replaceChildren(...standalone.map(entry =>
    createSkillNodeElement(entry, {c, matchesFilter: matchSet.has(entry.id), isStatic: true, breakdown, freeSkills})
  ));

  // Quest skills section
  $("skill-graph-quests-sec").hidden = questSkills.length === 0;
  $("skill-graph-quests").replaceChildren(...questSkills.map(entry =>
    createSkillNodeElement(entry, {c, matchesFilter: matchSet.has(entry.id), isStatic: true, breakdown, freeSkills})
  ));
}

function renderPlagiarismSettings(character) {
  const copyLevel = character.skills?.RG_PLAGIARISM ?? 0;
  const box = $("plagiarism-settings");
  box.hidden = copyLevel < 1;
  if (box.hidden) return;
  const available = (builderInfo.copyableSkills ?? []).filter(skill => !character.skills?.[skill.id]);
  const selection = $("plagiarism-skill");
  selection.replaceChildren(new Option("不指定抄襲技能", ""), ...available.map(skill => new Option(skill.name, skill.id)));
  const copied = available.find(skill => skill.id === character.plagiarized?.skill);
  selection.value = copied?.id ?? "";
  const max = copied ? Math.min(copyLevel, copied.maxLv) : 0;
  const level = $("plagiarism-level");
  level.replaceChildren(...Array.from({length:max}, (_, index) => new Option(`Lv.${index + 1}`, index + 1)));
  level.disabled = !max;
  const effective = Math.min(character.plagiarized?.lv ?? 0, max);
  level.value = effective ? String(effective) : "";
  $("plagiarism-desc").textContent = copied ? skillDescriptionAt(copied, effective) : "";
  $("plagiarism-auto-wrap").hidden = !copied?.attack;
  const auto = $("plagiarism-auto");
  auto.checked = Boolean(copied && snapshot.config.skills?.some(rule => rule.skill === copied.id && rule.use === "attack" && rule.enabled !== false));
  auto.onchange = () => toggleAutoCastSkill(copied.id, auto.checked, effective);
  function save(skill, lv) {
    const previous = character.plagiarized;
    if (previous && previous.skill !== skill?.id && !character.skills?.[previous.skill]) {
      snapshot.config.skills = (snapshot.config.skills ?? []).filter(rule => rule.skill !== previous.skill);
    }
    if (skill) {
      character.plagiarized = {skill: skill.id, lv};
      for (const rule of snapshot.config.skills ?? []) if (rule.skill === skill.id) rule.lv = Math.min(rule.lv, lv);
    } else delete character.plagiarized;
    renderPlagiarismSettings(character);
    void refreshAttackSkillsAndStats();
  }
  selection.onchange = () => {
    const skill = available.find(entry => entry.id === selection.value);
    save(skill, skill ? Math.min(copyLevel, skill.maxLv) : 0);
  };
  level.onchange = () => { if (copied) save(copied, Number(level.value)); };
}

function renderSkillTree() {
  if (!snapshot || !builderInfo) return;
  const c = snapshot.character;
  const jobDef = jobMap.get(c.job);
  if (!jobDef) return;
  renderPlagiarismSettings(c);
  const freeSkills = $("build-free-skills").checked;
  const breakdown = getSkillTierBreakdown(jobDef, c.skills ?? {}, c.jobLv, currentFirstJobLv);
  const used = breakdown.totalUsed;
  const maxPts = breakdown.totalMax;
  const remain = breakdown.remain;

  const pill = $("skill-points-summary");
  if (breakdown.isSecondJob) {
    const t1Text = breakdown.firstMissing > 0
      ? `一轉 ${breakdown.firstSpent}／${breakdown.firstReq}（尚差 ${breakdown.firstMissing} 點解鎖二轉）`
      : `一轉 ${breakdown.firstSpent}／${breakdown.firstReq} ✓`;
    const t2Text = `二轉 ${breakdown.secondSpent}／${breakdown.secondCap}`;
    pill.textContent = remain >= 0
      ? `已配 ${used}／${maxPts}（${t1Text} · ${t2Text} · 剩 ${remain} 點）`
      : `超出 ${Math.abs(remain)} 點（已配 ${used}／${maxPts} · ${t1Text} · ${t2Text}）`;
  } else {
    pill.textContent = remain >= 0
      ? `已配技能點：${used} ／ ${maxPts}（剩餘 ${remain} 點）`
      : `超出技能點：${Math.abs(remain)} 點（已配 ${used} ／ ${maxPts}）`;
  }
  pill.classList.toggle("is-over", remain < 0 || (!freeSkills && breakdown.secondSpent > breakdown.secondCap));
  $("tab-badge-skills").textContent = `${used}/${maxPts}`;

  const term = $("skill-tree-search").value.trim().normalize("NFKC").toLowerCase();
  const autoCastSet = new Set(
    (snapshot.config?.skills ?? [])
      .filter(s => s.use === "attack" && s.enabled !== false)
      .map(s => s.skill)
  );
  const skillNameById = new Map(jobDef.skillTree.map(s => [s.id, s.name]));

  const filtered = jobDef.skillTree.filter(entry => {
    const lv = c.skills?.[entry.id] ?? 0;
    if (skillFilterMode === "tier1" && !breakdown.firstJobIds.has(entry.id) && entry.id !== "NV_BASIC") return false;
    if (skillFilterMode === "tier2" && !breakdown.secondJobIds.has(entry.id)) return false;
    if (skillFilterMode === "attack" && !entry.attack) return false;
    if (skillFilterMode === "learned" && lv <= 0) return false;
    if (!term) return true;
    return `${entry.name} ${entry.id} ${entry.desc}`.normalize("NFKC").toLowerCase().includes(term);
  });
  const matchSet = new Set(filtered.map(s => s.id));

  const isColumns = skillViewMode === "columns";
  const isTree = skillViewMode === "tree";
  for (const b of document.querySelectorAll("[data-skill-view]")) {
    b.classList.toggle("is-active", b.dataset.skillView === skillViewMode);
  }
  for (const zid of ["skill-tree-zoom", "skill-tree-fit", "skill-tree-focus"]) {
    if ($(zid)) $(zid).hidden = !isTree;
  }
  if ($("skill-view-hint")) {
    $("skill-view-hint").textContent = isColumns
      ? "並排模式：固定四格 [退回/最小] [−] [＋] [滿] 按鈕，點 ＋／滿 自動補足前置；二轉預設隱藏初學欄（可勾選「顯示初學」），一轉可點「預覽二轉」試算轉職等級。"
      : isTree
        ? "舊版樹狀模式：點擊技能或「＋」會自動補足前置等級；右鍵或「−」降級。"
        : "清單模式：點擊「＋／滿」會自動補足前置技能等級；已學的主動攻擊技能可勾選「掛機施放」。";
  }
  if ($("skill-columns-wrap")) $("skill-columns-wrap").hidden = !isColumns;
  $("skill-tree-graph-wrap").hidden = !isTree;
  $("skill-tree-list").hidden = isColumns || isTree;
  if (isColumns) {
    if (!skillColumnsCtrl && $("skill-columns-wrap")) {
      skillColumnsCtrl = createStudioSkillColumnsController({
        mountEl: $("skill-columns-wrap"),
        createFallbackIconEl: createSkillIconEl,
        getDescriptionAt: skillDescriptionAt,
        onSetRealSkillLevel: (sid, lv) => setSkillLevel(sid, lv),
        onToggleAutoCast: (sid, checked) => {
          toggleAutoCastSkill(sid, checked);
          renderSkillTree();
        },
        onRequestRerender: () => renderSkillTree(),
      });
    }
    skillColumnsCtrl?.render({
      jobMap,
      character: c,
      matchSet,
      autoCastSet,
      breakdown,
      freeSkills,
    });
    return;
  }
  skillColumnsCtrl?.hideTooltip();
  if (isTree) {
    renderSkillTreeGraph(jobDef, matchSet, autoCastSet, skillNameById, breakdown, freeSkills);
    return;
  }

  if (!filtered.length) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = "沒有符合篩選條件的技能。";
    $("skill-tree-list").replaceChildren(empty);
    return;
  }

  $("skill-tree-list").replaceChildren(...filtered.map(entry => {
    const lv = c.skills?.[entry.id] ?? 0;
    const tierTag = getSkillTierTag(entry, breakdown);
    const tierLockReason = lv < entry.maxLv ? getSkillTierLockReason(entry, breakdown, c.jobLv, freeSkills) : null;
    const card = document.createElement("div");
    card.className = "skill-card";
    if (lv > 0) card.classList.add("is-learned");
    if (tierLockReason && lv === 0) card.classList.add("is-tier-locked");

    const head = document.createElement("div");
    head.className = "skill-card-head";

    const titleWrap = document.createElement("div");
    titleWrap.className = "skill-title-wrap";
    const nameEl = document.createElement("div");
    nameEl.className = "skill-name";
    nameEl.textContent = entry.name;

    const badges = document.createElement("div");
    badges.className = "skill-badges";
    if (tierTag && breakdown.isSecondJob) {
      const b = document.createElement("span");
      b.className = `mini-tag ${tierTag === "二轉" ? "tag-tier2" : "tag-tier1"}`;
      b.textContent = `${tierTag}技能`;
      badges.append(b);
    }
    if (tierLockReason) {
      const b = document.createElement("span");
      b.className = "mini-tag tag-tier-lock";
      b.textContent = `🔒 ${tierLockReason}`;
      badges.append(b);
    }
    if (entry.attack) {
      const b = document.createElement("span");
      b.className = "mini-tag tag-attack";
      b.textContent = "主動攻擊";
      badges.append(b);
    }
    if (entry.questJobLv != null) {
      const b = document.createElement("span");
      b.className = "mini-tag tag-quest";
      b.textContent = `任務技能（免點數）`;
      badges.append(b);
    }
    if (entry.requires) {
      for (const [reqId, reqLv] of Object.entries(entry.requires)) {
        const met = (c.skills?.[reqId] ?? 0) >= reqLv;
        const b = document.createElement("span");
        b.className = `mini-tag ${met ? "tag-ok" : "tag-req"}`;
        b.textContent = `前置 ${skillNameById.get(reqId) ?? reqId} Lv${reqLv}`;
        badges.append(b);
      }
    }
    titleWrap.append(nameEl, badges);

    const left = document.createElement("div");
    left.className = "skill-card-left";
    left.append(createSkillIconEl(entry), titleWrap);

    const lvBadge = document.createElement("span");
    lvBadge.className = "skill-lv-badge";
    lvBadge.textContent = `Lv ${lv}/${entry.maxLv}`;
    head.append(left, lvBadge);

    const desc = document.createElement("p");
    desc.className = "skill-desc";
    desc.textContent = skillDescriptionAt(entry, lv);

    const foot = document.createElement("div");
    foot.className = "skill-card-foot";

    const stepper = document.createElement("div");
    stepper.className = "skill-stepper";
    const b0 = document.createElement("button");
    b0.type = "button"; b0.textContent = "0"; b0.disabled = lv <= 0;
    b0.onclick = () => setSkillLevel(entry.id, 0);
    const bm = document.createElement("button");
    bm.type = "button"; bm.textContent = "−"; bm.disabled = lv <= 0;
    bm.onclick = () => setSkillLevel(entry.id, lv - 1);
    const bp = document.createElement("button");
    bp.type = "button"; bp.textContent = "+"; bp.disabled = lv >= entry.maxLv;
    bp.onclick = () => setSkillLevel(entry.id, lv + 1);
    const bmax = document.createElement("button");
    bmax.type = "button"; bmax.textContent = "滿"; bmax.disabled = lv >= entry.maxLv;
    bmax.onclick = () => setSkillLevel(entry.id, entry.maxLv);
    stepper.append(b0, bm, bp, bmax);

    foot.append(stepper);

    if (entry.attack && lv > 0) {
      const autoLabel = document.createElement("label");
      autoLabel.className = "check inline-check";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = autoCastSet.has(entry.id);
      cb.onchange = () => toggleAutoCastSkill(entry.id, cb.checked);
      autoLabel.append(cb, "掛機施放");
      foot.append(autoLabel);
    }

    card.append(head, desc, foot);
    return card;
  }));
}

// =========================================================================
// TAB 3: Equipment / Refine / Card Editor
// =========================================================================

function effectiveSlotEntry(slot) {
  if (Object.hasOwn(equipOverrides, slot)) {
    const ov = equipOverrides[slot];
    if (!ov || ov.itemId === null) return null;
    return {itemId: ov.itemId, refine: ov.refine ?? 0, cards: [...(ov.cards ?? [])], broken: false};
  }
  const orig = equipCatalog?.equipped?.[slot];
  return orig ? {itemId: orig.itemId, refine: orig.refine ?? 0, cards: [...(orig.cards ?? [])], broken: !!orig.broken} : null;
}

function computeBlockedSlots() {
  const blocked = new Map();
  if (!equipCatalog) return blocked;
  const weapon = effectiveSlotEntry("weapon");
  const weaponDef = weapon ? itemMap.get(weapon.itemId) : null;
  if (weaponDef?.weaponType && TWO_HANDED_TYPES.has(weaponDef.weaponType)) {
    blocked.set("shield", `雙手武器（${weaponDef.name}）佔用`);
  }
  for (const head of HEAD_SLOTS) {
    const entry = effectiveSlotEntry(head);
    const def = entry ? itemMap.get(entry.itemId) : null;
    if (!def) continue;
    for (const s of def.slots) {
      if (s !== head && HEAD_SLOTS.includes(s)) blocked.set(s, `由 ${def.name} 佔用`);
    }
  }
  return blocked;
}

function cardSlotTypeFor(slot, itemDef) {
  if (HEAD_SLOTS.includes(slot)) return "headgear";
  if (slot === "accessory1" || slot === "accessory2") return "accessory";
  if (slot === "shield" && itemDef?.weaponType) return "weapon";
  return slot;
}

function canEquipLeftHandNow() {
  if (!equipCatalog?.canDualWield) return false;
  const weapon = effectiveSlotEntry("weapon");
  const weaponDef = weapon ? itemMap.get(weapon.itemId) : null;
  return Boolean(weaponDef?.weaponType && !TWO_HANDED_TYPES.has(weaponDef.weaponType));
}

function itemMatchesSlot(item, slot, allowAnyDualWield = false) {
  if (slot === "accessory1" || slot === "accessory2") {
    return item.slots.includes("accessory1") || item.slots.includes("accessory2");
  }
  if (slot === "shield") {
    if (item.slots.includes("shield")) return true;
    const allowLeft = allowAnyDualWield ? Boolean(equipCatalog?.canDualWield) : canEquipLeftHandNow();
    return allowLeft && Boolean(item.weaponType && LEFT_HAND_TYPES.has(item.weaponType));
  }
  return item.slots[0] === slot;
}

function canEquip(item, slot) {
  if (!item) return {ok: false, reason: "找不到此裝備資料"};
  if (!itemMatchesSlot(item, slot, false)) {
    if (slot === "shield" && item.weaponType && LEFT_HAND_TYPES.has(item.weaponType)) {
      return {ok: false, reason: "目前職業或右手武器無法雙持副手武器"};
    }
    return {ok: false, reason: "裝備部位不符"};
  }
  if (item.jobMatch === false) {
    return {ok: false, reason: "目前職業無法裝備"};
  }
  const baseLv = snapshot?.character?.baseLv ?? 1;
  if ((item.equipLevel ?? 0) > baseLv) {
    return {ok: false, reason: `需要 Base Lv.${item.equipLevel}（目前 Lv.${baseLv}）`};
  }
  if (item.equippable === false) {
    return {ok: false, reason: "不符合職業或等級條件"};
  }
  return {ok: true, reason: ""};
}

function pruneInvalidEquipment() {
  if (!equipCatalog) return [];
  const removed = [];
  for (const {id: slot, name: slotName} of equipCatalog.slots) {
    const entry = effectiveSlotEntry(slot);
    if (!entry?.itemId) continue;
    const def = itemMap.get(entry.itemId);
    if (!def) continue;
    const check = canEquip(def, slot);
    if (!check.ok) {
      if (equipCatalog.equipped?.[slot]) equipOverrides[slot] = {itemId: null};
      else delete equipOverrides[slot];
      removed.push(`${slotName}「${def.name}」(${check.reason})`);
    }
  }
  return removed;
}

function isSameAsOriginal(slot, patch) {
  const orig = equipCatalog?.equipped?.[slot] ?? null;
  if (!orig && (!patch || patch.itemId === null)) return true;
  if (!orig || !patch || patch.itemId === null) return false;
  if (orig.itemId !== patch.itemId) return false;
  if ((orig.refine ?? 0) !== (patch.refine ?? 0)) return false;
  const a = normalizedSocketCards(orig.cards);
  const b = normalizedSocketCards(patch.cards);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function normalizedSocketCards(cards) {
  const result = (cards ?? []).map(card => Number(card) || 0);
  while (result.length && !result.at(-1)) result.pop();
  return result;
}

function gearPatchKey(entry) {
  if (!entry || !entry.itemId) return "empty";
  const cards = normalizedSocketCards(entry.cards);
  return `${entry.itemId}:${Math.max(0, Math.min(10, entry.refine ?? 0))}:${cards.join(",")}`;
}

function saveSlotGearMemory() {
  safeSetStorageWithBackup(SLOT_MEMORY_STORAGE_KEY, JSON.stringify(slotGearMemory));
}

function commitSlotMemory(slot, entry, {pin = false, togglePin = false} = {}) {
  if (!slot || !entry || !entry.itemId || !itemMap.has(entry.itemId)) return false;
  const clean = {
    itemId: Number(entry.itemId),
    refine: Math.max(0, Math.min(10, Number(entry.refine ?? 0))),
    cards: normalizedSocketCards(entry.cards),
  };
  const key = gearPatchKey(clean);
  const origKey = gearPatchKey(equipCatalog?.equipped?.[slot] ?? null);
  const list = Array.isArray(slotGearMemory[slot]) ? [...slotGearMemory[slot]] : [];
  const existingIdx = list.findIndex(m => m.key === key);
  if (key === origKey && !pin && !togglePin && existingIdx < 0) return false;
  if (existingIdx >= 0) {
    const prev = list[existingIdx];
    const nextPinned = togglePin ? !prev.pinned : (pin ? true : Boolean(prev.pinned));
    list[existingIdx] = {...clean, key, pinned: nextPinned, updatedAt: Date.now()};
  } else {
    list.unshift({...clean, key, pinned: Boolean(pin || togglePin), updatedAt: Date.now()});
  }
  list.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  const pinnedList = list.filter(m => m.pinned);
  const recentList = list.filter(m => !m.pinned).slice(0, Math.max(4, 12 - pinnedList.length));
  slotGearMemory[slot] = [...pinnedList, ...recentList];
  saveSlotGearMemory();
  return true;
}

function scheduleSlotMemoryCommit(slot, entry) {
  if (!slot || !entry || !entry.itemId) return;
  const prevTimer = slotMemoryCommitTimers.get(slot);
  if (prevTimer) clearTimeout(prevTimer);
  const copy = {itemId: entry.itemId, refine: entry.refine ?? 0, cards: [...(entry.cards ?? [])]};
  slotMemoryCommitTimers.set(slot, setTimeout(() => {
    slotMemoryCommitTimers.delete(slot);
    if (commitSlotMemory(slot, copy)) {
      if (selectedSlot === slot) renderSlotMemoryRow(slot);
      if (pinnedSlots.has(slot)) renderDpsQuickGear();
    }
  }, 850));
}

function getSlotMemoryEntries(slot) {
  const out = [];
  const seen = new Set();
  const orig = equipCatalog?.equipped?.[slot] ?? null;
  if (orig && orig.itemId && itemMap.has(orig.itemId)) {
    const k = gearPatchKey(orig);
    const savedOrig = (slotGearMemory[slot] ?? []).find(m => m.key === k);
    seen.add(k);
    out.push({
      itemId: orig.itemId,
      refine: orig.refine ?? 0,
      cards: [...(orig.cards ?? [])].filter(Boolean),
      key: k,
      isOriginal: true,
      pinned: Boolean(savedOrig?.pinned),
    });
  }
  const stored = Array.isArray(slotGearMemory[slot]) ? slotGearMemory[slot] : [];
  for (const m of stored) {
    if (!m || !m.itemId || !itemMap.has(m.itemId)) continue;
    const k = m.key || gearPatchKey(m);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({...m, key: k, isOriginal: false});
  }
  return out;
}

function removeSlotMemoryEntry(slot, key) {
  const list = Array.isArray(slotGearMemory[slot]) ? slotGearMemory[slot] : [];
  slotGearMemory[slot] = list.filter(m => m.key !== key);
  saveSlotGearMemory();
  if (selectedSlot === slot) renderSlotMemoryRow(slot);
  if (pinnedSlots.has(slot)) renderDpsQuickGear();
}

function clearUnpinnedSlotMemory(slot) {
  const list = Array.isArray(slotGearMemory[slot]) ? slotGearMemory[slot] : [];
  slotGearMemory[slot] = list.filter(m => m.pinned);
  saveSlotGearMemory();
  if (selectedSlot === slot) renderSlotMemoryRow(slot);
  if (pinnedSlots.has(slot)) renderDpsQuickGear();
}

function saveGearLoadouts() {
  safeSetStorageWithBackup(GEAR_LOADOUTS_STORAGE_KEY, JSON.stringify(savedGearLoadouts.slice(0, 20)));
}

function overridesSignature(ov) {
  const keys = Object.keys(ov ?? {}).sort();
  return JSON.stringify(keys.map(k => [k, gearPatchKey(ov[k])]));
}

function buildLoadoutAutoName(ov = equipOverrides) {
  const keys = Object.keys(ov ?? {});
  if (!keys.length) return "角色原裝備";
  const slotMap = new Map((equipCatalog?.slots ?? []).map(s => [s.id, s.name]));
  const parts = keys.slice(0, 2).map(sId => {
    const p = ov[sId];
    const sName = slotMap.get(sId) ?? sId;
    return `${sName}：${p?.itemId ? formatGearEntryShort(p) : "卸下"}`;
  });
  if (keys.length > 2) parts.push(`等${keys.length}部位`);
  return parts.join(" / ");
}

function renderGearLoadoutsBars() {
  const curSig = overridesSignature(equipOverrides);
  const targetsList = [$("gear-loadouts-list"), $("dps-loadouts-list")].filter(Boolean);
  for (const container of targetsList) {
    if (!savedGearLoadouts.length) {
      const empty = document.createElement("span");
      empty.className = "loadouts-empty";
      empty.textContent = "尚未儲存整套配裝，配好後點右側「記住目前整套」即可一鍵切換與批次比較";
      container.replaceChildren(empty);
      continue;
    }
    container.replaceChildren(...savedGearLoadouts.map(loadout => {
      const active = overridesSignature(loadout.overrides) === curSig;
      const chip = document.createElement("div");
      chip.className = `loadout-chip${active ? " is-active" : ""}`;
      const applyBtn = document.createElement("button");
      applyBtn.type = "button";
      applyBtn.className = "loadout-chip-apply";
      applyBtn.textContent = loadout.name;
      applyBtn.title = `${loadout.summary || loadout.name}（點擊套用整套配裝）`;
      applyBtn.onclick = () => applyGearLoadout(loadout);
      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "loadout-chip-del";
      delBtn.textContent = "×";
      delBtn.title = `刪除配裝「${loadout.name}」`;
      delBtn.onclick = e => {
        e.stopPropagation();
        savedGearLoadouts = savedGearLoadouts.filter(l => l.id !== loadout.id);
        saveGearLoadouts();
        renderGearLoadoutsBars();
      };
      chip.append(applyBtn, delBtn);
      return chip;
    }));
  }
  const batchBtn = $("batch-compare-loadouts");
  if (batchBtn) batchBtn.hidden = savedGearLoadouts.length < 2;
}

function saveCurrentGearLoadout() {
  if (!equipCatalog) return;
  const autoName = buildLoadoutAutoName(equipOverrides);
  const entered = window.prompt("替這套配裝命名（留空使用建議名稱）：", autoName);
  if (entered === null) return;
  const name = entered.trim() || autoName;
  const overridesCopy = structuredClone(equipOverrides);
  const summary = buildLoadoutAutoName(overridesCopy);
  const existing = savedGearLoadouts.find(l => l.name === name);
  if (existing) {
    existing.overrides = overridesCopy;
    existing.summary = summary;
    existing.createdAt = Date.now();
  } else {
    savedGearLoadouts.unshift({
      id: `ld_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name,
      overrides: overridesCopy,
      summary,
      createdAt: Date.now(),
    });
  }
  saveGearLoadouts();
  renderGearLoadoutsBars();
  $("status").textContent = `已記住整套配裝「${name}」，可隨時一鍵切換。`;
}

function applyGearLoadout(loadout) {
  if (!loadout) return;
  equipOverrides = structuredClone(loadout.overrides ?? {});
  renderGearGrid();
  if (selectedSlot) renderSlotEditor(selectedSlot, {preserveSearch: true});
  renderDpsQuickGear();
  renderGearLoadoutsBars();
  scheduleStats();
  if (activeTab === "simulate" && $("auto-sim-toggle")?.checked) {
    scheduleAutoSim(80);
  }
  $("status").textContent = `已套用整套配裝「${loadout.name}」。`;
}

function buildSlotMemoryChip(slot, mem, currentKey) {
  const isCurrent = mem.key === currentKey;
  const wrap = document.createElement("div");
  wrap.className = `slot-mem-chip${isCurrent ? " is-active" : ""}${mem.pinned ? " is-pinned" : ""}`;

  const mainBtn = document.createElement("button");
  mainBtn.type = "button";
  mainBtn.className = "slot-mem-apply";
  const labelText = formatGearEntryShort(mem);
  if (mem.isOriginal) {
    const tag = document.createElement("span");
    tag.className = "slot-mem-origin";
    tag.textContent = "原裝";
    mainBtn.append(tag);
  }
  mainBtn.append(labelText);
  mainBtn.title = `點擊秒換：${labelText}`;
  mainBtn.onclick = () => {
    if (mem.isOriginal) {
      delete equipOverrides[slot];
      renderGearGrid();
      if (selectedSlot) renderSlotEditor(selectedSlot, {preserveSearch: true});
      renderDpsQuickGear();
      renderGearLoadoutsBars();
      scheduleStats();
      scheduleAutoSim(120);
    } else {
      setSlotOverride(slot, {itemId: mem.itemId, refine: mem.refine ?? 0, cards: [...(mem.cards ?? [])]}, {immediateMemory: true});
    }
  };
  wrap.append(mainBtn);

  if (!mem.isOriginal) {
    const starBtn = document.createElement("button");
    starBtn.type = "button";
    starBtn.className = `slot-mem-icon${mem.pinned ? " is-starred" : ""}`;
    starBtn.textContent = mem.pinned ? "★" : "☆";
    starBtn.title = mem.pinned ? "取消收藏" : "星號收藏（不會被洗掉）";
    starBtn.onclick = e => {
      e.stopPropagation();
      commitSlotMemory(slot, mem, {togglePin: true});
      if (selectedSlot === slot) renderSlotMemoryRow(slot);
      if (pinnedSlots.has(slot)) renderDpsQuickGear();
    };
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "slot-mem-icon";
    delBtn.textContent = "×";
    delBtn.title = "從記憶移除";
    delBtn.onclick = e => {
      e.stopPropagation();
      removeSlotMemoryEntry(slot, mem.key);
    };
    wrap.append(starBtn, delBtn);
  }
  return wrap;
}

function renderSlotMemoryRow(slot) {
  const row = $("slot-memory-row");
  const listEl = $("slot-memory-list");
  const pinBtn = $("slot-memory-pin");
  const clearBtn = $("slot-memory-clear");
  if (!row || !listEl) return;
  const entry = effectiveSlotEntry(slot);
  const currentKey = gearPatchKey(entry);
  const memories = getSlotMemoryEntries(slot);
  const stored = Array.isArray(slotGearMemory[slot]) ? slotGearMemory[slot] : [];
  const isPinnedCur = Boolean(entry?.itemId && stored.some(m => m.key === currentKey && m.pinned));
  if (pinBtn) {
    pinBtn.disabled = !entry?.itemId;
    pinBtn.textContent = isPinnedCur ? "★ 已收藏此配置" : "★ 收藏此配置";
    pinBtn.classList.toggle("btn-pinned", isPinnedCur);
  }
  const unpinnedCount = stored.filter(m => !m.pinned).length;
  if (clearBtn) clearBtn.hidden = unpinnedCount === 0;
  row.hidden = memories.length === 0;
  if (memories.length) {
    listEl.replaceChildren(...memories.map(m => buildSlotMemoryChip(slot, m, currentKey)));
  } else {
    listEl.replaceChildren();
  }
}

function setSlotOverride(slot, patch, {immediateMemory = false} = {}) {
  if (patch && patch.itemId !== null && patch.itemId !== undefined) {
    const def = itemMap.get(patch.itemId);
    const check = canEquip(def, slot);
    if (!check.ok) {
      $("status").textContent = `無法裝備「${def?.name ?? `#${patch.itemId}`}」：${check.reason}。`;
      if (selectedSlot === slot) renderSlotEditor(slot, {preserveSearch: true});
      return;
    }
  }
  const prevEntry = effectiveSlotEntry(slot);
  if (prevEntry && prevEntry.itemId && prevEntry.itemId !== patch?.itemId) {
    commitSlotMemory(slot, prevEntry);
  }
  if (isSameAsOriginal(slot, patch)) delete equipOverrides[slot];
  else equipOverrides[slot] = patch;

  if (patch && patch.itemId !== null) {
    if (immediateMemory) commitSlotMemory(slot, patch);
    else scheduleSlotMemoryCommit(slot, patch);
    const def = itemMap.get(patch.itemId);
    const itemChanged = !prevEntry || prevEntry.itemId !== patch.itemId;
    if (itemChanged && slot === "weapon" && def?.weaponType && TWO_HANDED_TYPES.has(def.weaponType)) {
      if (effectiveSlotEntry("shield")) {
        if (equipCatalog.equipped.shield) equipOverrides.shield = {itemId: null};
        else delete equipOverrides.shield;
      }
    }
    if (itemChanged && slot === "shield") {
      const w = effectiveSlotEntry("weapon");
      const wDef = w ? itemMap.get(w.itemId) : null;
      if (wDef?.weaponType && TWO_HANDED_TYPES.has(wDef.weaponType)) {
        if (equipCatalog.equipped.weapon) equipOverrides.weapon = {itemId: null};
        else delete equipOverrides.weapon;
      }
    }
    if (itemChanged && HEAD_SLOTS.includes(slot) && def) {
      for (const other of HEAD_SLOTS) {
        if (other === slot) continue;
        const otherEntry = effectiveSlotEntry(other);
        const otherDef = otherEntry ? itemMap.get(otherEntry.itemId) : null;
        if (otherDef && otherDef.slots.some(s => def.slots.includes(s))) {
          if (equipCatalog.equipped[other]) equipOverrides[other] = {itemId: null};
          else delete equipOverrides[other];
        }
      }
    }
  }
  renderGearGrid();
  if (selectedSlot) renderSlotEditor(selectedSlot, {preserveSearch: true});
  renderDpsQuickGear();
  renderGearLoadoutsBars();
  updateBuildValidationUi();
  scheduleStats();
  scheduleAutoSim(immediateMemory ? 120 : 280);
}

function savePinnedSlots() {
  try { localStorage.setItem(PINNED_SLOTS_KEY, JSON.stringify([...pinnedSlots])); } catch {}
}

function togglePinSlot(slot) {
  if (!slot) return;
  if (pinnedSlots.has(slot)) pinnedSlots.delete(slot);
  else pinnedSlots.add(slot);
  savePinnedSlots();
  renderGearGrid();
  if (selectedSlot) renderSlotEditor(selectedSlot, {preserveSearch: true});
  renderDpsQuickGear();
}

function formatCardNamesCompact(cards) {
  const counts = new Map();
  for (const cid of (cards ?? []).filter(Boolean)) {
    const cname = (cardMap.get(cid)?.name ?? `#${cid}`).replace(/卡片$/, "");
    counts.set(cname, (counts.get(cname) ?? 0) + 1);
  }
  return [...counts.entries()].map(([name, n]) => n > 1 ? `${name}×${n}` : name).join("、");
}

function formatGearEntryShort(entry) {
  if (!entry) return "（無裝備）";
  const def = itemMap.get(entry.itemId);
  if (!def) return `#${entry.itemId}`;
  const refStr = entry.refine > 0 ? `+${entry.refine} ` : "";
  const cardsText = formatCardNamesCompact(entry.cards);
  return `${refStr}${def.name}${cardsText ? ` [${cardsText}]` : ""}`;
}

function formatItemStatsBrief(item) {
  const parts = [];
  if (item.weaponType) parts.push(weaponTypeLabel[item.weaponType] ?? item.weaponType);
  if (item.atk) parts.push(`ATK ${item.atk}`);
  if (item.def) parts.push(`DEF ${item.def}`);
  if (item.cardSlots) parts.push(`${item.cardSlots}洞`);
  if (item.equipLevel > 1) parts.push(`Lv.${item.equipLevel}`);
  if (!item.equippable) parts.push(item.jobMatch ? "等級不足" : "跨職業");
  return parts.join(" · ");
}

// Original RO-inspired line icons. No classic-client artwork is bundled: the
// official ro-idle.app data pack has no icon URL, so every item uses a
// deterministic slot/category glyph (or the "unknown" fallback).
const GEAR_SLOT_ORDER = ["weapon", "shield", "armor", "garment", "shoes", "headTop", "headMid", "headLow", "accessory1", "accessory2"];
const GEAR_ICON_PATHS = {
  sword: ["M14 3h7v7L10 21H3v-7L14 3Z", "M7 14l3 3", "M3 21l3-3"],
  dagger: ["M13 4l6 6-7 7H7v-5l6-8Z", "M9 14l3 3", "M6 17l4 4"],
  axe: ["M14 4l6 3-3 6-5-3 2-6Z", "M12 8 3 21", "M5 15l4 4"],
  spear: ["M12 21V3", "M9 6l3-4 3 4-3 3-3-3Z", "M8 12h8"],
  mace: ["M12 21V10", "M12 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z", "M12 1v2M12 9v2M9 6H7M17 6h-2", "M9.8 3.8 8.4 2.4M15.6 8.2l1.4 1.4"],
  bow: ["M6 3c8 3 8 15 0 18", "M6 3 3 21", "M5 12h13", "M15 9l3 3-3 3"],
  staff: ["M12 21V7", "M12 7a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z", "M8 13h8"],
  book: ["M5 4h6a3 3 0 0 1 3 3v13a3 3 0 0 0-3-3H5V4Z", "M19 4h-2a3 3 0 0 0-3 3v13a3 3 0 0 1 3-3h2V4Z", "M12 7v13"],
  knuckle: ["M7 9V6a2 2 0 0 1 4 0v3M11 9V5a2 2 0 0 1 4 0v4M15 9V6a2 2 0 0 1 4 0v7a7 7 0 0 1-7 7h-1a6 6 0 0 1-6-6v-3a2 2 0 0 1 4 0"],
  instrument: ["M9 13a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z", "M11 14 19 3", "M19 3h2v4h-2z"],
  whip: ["M4 20c6 0 6-8 12-8 3 0 3 4 0 4", "M4 20l-1 1"],
  katar: ["M12 3l6 6-6 6-6-6 6-6Z", "M6 9H3v6h3", "M12 9v6"],
  gun: ["M3 10h14l3-2v4l-3 1h-7l-2 6H5l2-6H3v-3Z", "M14 10V8h4"],
  huuma: ["M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z", "M12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z"],
  shield: ["M12 3 20 6v6c0 5-4 8-8 9-4-1-8-4-8-9V6l8-3Z", "M12 7v9"],
  helmet: ["M4 13a8 8 0 0 1 16 0v3H4v-3Z", "M4 16h16", "M9 16v4M15 16v4", "M8 10h8"],
  mid: ["M3 12h3M18 12h3", "M6 10h4a2 2 0 0 1 0 4H6a2 2 0 0 1 0-4ZM14 10h4a2 2 0 0 1 0 4h-4a2 2 0 0 1 0-4Z", "M10 12h4"],
  low: ["M5 8h14v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V8Z", "M8 12h8M9 8V6M15 8V6"],
  armor: ["M8 4l4 3 4-3 5 4-3 3v9H6v-9L3 8l5-4Z", "M12 7v13"],
  garment: ["M9 4c2 2 4 2 6 0l4 5-3 2v9H8v-9L5 9l4-5Z"],
  shoes: ["M7 4v8l-4 5v3h9v-4l4-3V4H7Z", "M7 12h10"],
  accessory: ["M12 4a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z", "M12 10l-4 5 4 5 4-5-4-5Z"],
  ammo: ["M4 20 20 4", "M14 3h7v7", "M6 14l4 4", "M3 21l3-3"],
  unknown: ["M12 3l9 9-9 9-9-9 9-9Z", "M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.8.4-1 1-1 1.7v.5", "M12 17h.01"],
};

function gearIconKeyFor(slotId, def) {
  if (slotId === "weapon") {
    const type = def?.weaponType ?? "";
    if (/dagger/.test(type)) return "dagger";
    if (/axe/i.test(type)) return "axe";
    if (/spear/i.test(type)) return "spear";
    if (/mace/i.test(type)) return "mace";
    if (/bow/i.test(type)) return "bow";
    if (/staff/i.test(type)) return "staff";
    if (/book/i.test(type)) return "book";
    if (/knuckle/i.test(type)) return "knuckle";
    if (/instrument/i.test(type)) return "instrument";
    if (/whip/i.test(type)) return "whip";
    if (/katar/i.test(type)) return "katar";
    if (/revolver|rifle|shotgun|gatling|grenade/i.test(type)) return "gun";
    if (/huuma/i.test(type)) return "huuma";
    return "sword";
  }
  if (slotId === "shield") return "shield";
  if (slotId === "headTop") return "helmet";
  if (slotId === "headMid") return "mid";
  if (slotId === "headLow") return "low";
  if (slotId === "armor") return "armor";
  if (slotId === "garment") return "garment";
  if (slotId === "shoes") return "shoes";
  if (slotId === "accessory1" || slotId === "accessory2") return "accessory";
  if (slotId === "ammo") return "ammo";
  return "unknown";
}

function createGearSlotIcon(slotId, def, slotName = slotId) {
  const NS = "http://www.w3.org/2000/svg";
  const key = gearIconKeyFor(slotId, def);
  const wrap = document.createElement("span");
  wrap.className = `gear-slot-icon${def ? "" : " is-empty"}`;
  wrap.dataset.icon = key;
  wrap.setAttribute("role", "img");
  wrap.setAttribute("aria-label", def ? `${def.name}，${slotName}` : `${slotName} 圖示（預覽占位）`);

  const renderSvgFallback = () => {
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("focusable", "false");
    svg.classList.add("gear-slot-icon-svg");
    for (const d of GEAR_ICON_PATHS[key] ?? GEAR_ICON_PATHS.unknown) {
      const path = document.createElementNS(NS, "path");
      path.setAttribute("d", d);
      svg.append(path);
    }
    wrap.replaceChildren(svg);
    wrap.classList.remove("has-item-img");
  };

  const renderPackImg = url => {
    const img = document.createElement("img");
    img.className = "gear-slot-icon-img";
    img.src = url;
    img.alt = "";
    img.width = 28;
    img.height = 28;
    wrap.replaceChildren(img);
    wrap.classList.add("has-item-img");
  };

  if (def?.id) {
    const syncUrl = getItemIconUrlSync(def.id);
    if (syncUrl) {
      renderPackImg(syncUrl);
      return wrap;
    }
    renderSvgFallback();
    getItemIconUrl(def.id).then(url => {
      if (url && wrap.isConnected) renderPackImg(url);
    });
    return wrap;
  }

  renderSvgFallback();
  return wrap;
}

const slotEditorOverlayQuery = window.matchMedia("(width < 1220px)");

function mountSlotEditorForTab(tabId = activeTab) {
  const editor = $("slot-editor");
  const dpsHost = $("dps-inline-slot-editor-host");
  const gearHost = document.querySelector(".gear-workspace-grid");
  if (!editor) return;
  if (tabId === "simulate" && dpsHost) {
    if (editor.parentElement !== dpsHost) dpsHost.append(editor);
    dpsHost.hidden = !selectedSlot || editor.hidden;
  } else if (gearHost) {
    if (editor.parentElement !== gearHost) gearHost.append(editor);
    if (dpsHost) dpsHost.hidden = true;
  }
}

function setSlotEditorOverlay(open) {
  const backdrop = $("slot-editor-backdrop");
  if (!backdrop) return;
  const isMobileSim = activeTab === "simulate" && window.matchMedia?.("(max-width: 768px)").matches;
  const show = Boolean(open && ((activeTab === "gear" && slotEditorOverlayQuery.matches) || isMobileSim));
  backdrop.hidden = !show;
  document.body.classList.toggle("slot-editor-open", show);
}

function closeSlotEditor({clearSelection = true} = {}) {
  if (clearSelection) selectedSlot = null;
  const editor = $("slot-editor");
  if (editor) editor.hidden = true;
  const dpsHost = $("dps-inline-slot-editor-host");
  if (dpsHost) dpsHost.hidden = true;
  setSlotEditorOverlay(false);
}

const GEAR_DISPLAY_ORDER = [
  "headTop", "headMid",
  "headLow", "armor",
  "weapon", "shield",
  "garment", "shoes",
  "accessory1", "accessory2",
];
const GEAR_VIEW_MODE_KEY = "ro-idle-studio-gear-view-v1";
const GEAR_HOVER_TIP_KEY = "ro-idle-studio-hover-tip-v1";
let gearViewMode = (() => {
  try {
    const saved = localStorage.getItem(GEAR_VIEW_MODE_KEY);
    return saved === "compact" ? "compact" : "detail";
  } catch {
    return "detail";
  }
})();
let hoverTooltipsEnabled = (() => {
  try {
    return localStorage.getItem(GEAR_HOVER_TIP_KEY) !== "0";
  } catch {
    return true;
  }
})();
let slotItemQuickFilter = "all";
let cardBrowserCategory = "all";
let cardPickerViewMode = (() => {
  try { return localStorage.getItem("ro-idle-studio-card-picker-mode-v1") === "list" ? "list" : "grid"; }
  catch { return "grid"; }
})();
let cardFilterDrawerOpen = false;

function createCardIconEl(card) {
  const NS = "http://www.w3.org/2000/svg";
  const wrap = document.createElement("span");
  wrap.className = "gear-slot-icon card-tile-icon";
  wrap.setAttribute("role", "img");
  wrap.setAttribute("aria-label", card?.name || "卡片");

  const renderFallback = () => {
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("focusable", "false");
    svg.classList.add("gear-slot-icon-svg");
    const frame = document.createElementNS(NS, "rect");
    frame.setAttribute("x", "4.5");
    frame.setAttribute("y", "2.5");
    frame.setAttribute("width", "15");
    frame.setAttribute("height", "19");
    frame.setAttribute("rx", "2.2");
    frame.setAttribute("fill", "none");
    frame.setAttribute("stroke", "currentColor");
    frame.setAttribute("stroke-width", "1.7");
    const art = document.createElementNS(NS, "rect");
    art.setAttribute("x", "7.5");
    art.setAttribute("y", "5.5");
    art.setAttribute("width", "9");
    art.setAttribute("height", "8");
    art.setAttribute("rx", "1");
    art.setAttribute("fill", "currentColor");
    art.setAttribute("opacity", "0.28");
    const line1 = document.createElementNS(NS, "path");
    line1.setAttribute("d", "M7.5 16.2h9M7.5 18.8h6");
    line1.setAttribute("stroke", "currentColor");
    line1.setAttribute("stroke-width", "1.6");
    line1.setAttribute("stroke-linecap", "round");
    svg.append(frame, art, line1);
    wrap.replaceChildren(svg);
    wrap.classList.remove("has-item-img");
  };

  const renderImg = url => {
    const img = document.createElement("img");
    img.className = "gear-slot-icon-img";
    img.src = url;
    img.alt = "";
    img.width = 28;
    img.height = 28;
    wrap.replaceChildren(img);
    wrap.classList.add("has-item-img");
  };

  if (card?.id) {
    const syncUrl = getItemIconUrlSync(card.id);
    if (syncUrl) {
      renderImg(syncUrl);
      return wrap;
    }
    renderFallback();
    getItemIconUrl(card.id).then(url => {
      if (url && wrap.isConnected) renderImg(url);
    });
    return wrap;
  }
  renderFallback();
  return wrap;
}

function summarizeCardBrief(desc) {
  let raw = String(desc || "").replace(/\s+/g, " ").trim();
  if (!raw) return "—";
  raw = raw.replace(/^插在[^上\s]{1,12}上[：:\s]*/, "").trim();
  const first = raw.split(/[。\n；;]/)[0].trim();
  return first.length > 15 ? `${first.slice(0, 14)}…` : first;
}
let lastGearStats = null;

// ── Shared RO Equipment & Card Floating Hover Tooltip ───────────────────────
// Element-anchored (never cursor-chasing) with hover-intent delay and instant
// dismissal on scroll/click/button hover so it never obstructs adjacent rows.
let roItemTooltipEl = null;
let roItemTooltipTimer = null;
let roItemTooltipGlobalBound = false;

function ensureRoItemTooltip() {
  if (!roItemTooltipGlobalBound) {
    roItemTooltipGlobalBound = true;
    const dismiss = () => hideItemHoverTooltip();
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("wheel", dismiss, {passive: true});
    window.addEventListener("pointerdown", dismiss, true);
    window.addEventListener("keydown", e => {
      if (e.key === "Escape") dismiss();
    });
  }
  if (roItemTooltipEl && roItemTooltipEl.isConnected) return roItemTooltipEl;
  roItemTooltipEl = document.createElement("div");
  roItemTooltipEl.className = "ro-item-tooltip";
  roItemTooltipEl.hidden = true;
  document.body.append(roItemTooltipEl);
  return roItemTooltipEl;
}

function hideItemHoverTooltip() {
  if (roItemTooltipTimer) {
    clearTimeout(roItemTooltipTimer);
    roItemTooltipTimer = null;
  }
  if (roItemTooltipEl) {
    roItemTooltipEl.classList.remove("is-visible");
    roItemTooltipEl.hidden = true;
  }
}

function positionRoItemTooltip(tip, anchorEl, options = {}) {
  const pad = 10;
  const gap = 10;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  tip.style.left = "-9999px";
  tip.style.top = "-9999px";
  tip.hidden = false;
  const tipRect = tip.getBoundingClientRect();
  const tw = tipRect.width || 264;
  const th = tipRect.height || 160;
  const aRect = anchorEl?.getBoundingClientRect?.();
  if (!aRect || (aRect.width === 0 && aRect.height === 0)) {
    hideItemHoverTooltip();
    return;
  }

  const clampX = v => Math.max(pad, Math.min(vw - tw - pad, v));
  const clampY = v => Math.max(pad, Math.min(vh - th - pad, v));
  const placement = options.placement || "side";
  let x = pad;
  let y = pad;

  if (placement === "outside-editor") {
    const editor = options.avoidEl || $("slot-editor");
    const eRect = editor && !editor.hidden ? editor.getBoundingClientRect() : null;
    if (eRect && eRect.left - pad >= tw + gap) {
      // Desktop split view: anchor cleanly outside the left edge of #slot-editor
      x = eRect.left - tw - gap;
      y = clampY(aRect.top);
    } else if (eRect && vw - eRect.right - pad >= tw + gap) {
      x = eRect.right + gap;
      y = clampY(aRect.top);
    } else if (aRect.top - pad >= th + 8) {
      // Narrow/overlay fallback: above the hovered row, never covering it
      x = clampX(aRect.left);
      y = aRect.top - th - 8;
    } else {
      x = clampX(aRect.left);
      y = clampY(aRect.bottom + 8);
    }
  } else if (placement === "below") {
    x = clampX(aRect.left);
    if (vh - aRect.bottom - pad >= th + 8) {
      y = aRect.bottom + 8;
    } else if (aRect.top - pad >= th + 8) {
      y = aRect.top - th - 8;
    } else if (vw - aRect.right - pad >= tw + gap) {
      x = aRect.right + gap;
      y = clampY(aRect.top);
    } else {
      y = clampY(aRect.bottom + 8);
    }
  } else {
    // "side": prefer outside right, then outside left, then above, then below
    if (vw - aRect.right - pad >= tw + gap) {
      x = aRect.right + gap;
      y = clampY(aRect.top);
    } else if (aRect.left - pad >= tw + gap) {
      x = aRect.left - tw - gap;
      y = clampY(aRect.top);
    } else if (aRect.top - pad >= th + 8) {
      x = clampX(aRect.left);
      y = aRect.top - th - 8;
    } else {
      x = clampX(aRect.left);
      y = clampY(aRect.bottom + 8);
    }
  }

  tip.style.left = `${Math.round(x)}px`;
  tip.style.top = `${Math.round(y)}px`;
  requestAnimationFrame(() => {
    if (tip && !tip.hidden) tip.classList.add("is-visible");
  });
}

function showItemHoverTooltip(payload, anchorEl, options = {}) {
  if (!payload || (!payload.def && !payload.card)) return;
  if (!anchorEl || !anchorEl.isConnected) return;
  const tip = ensureRoItemTooltip();
  tip.classList.remove("is-visible");
  const frag = document.createDocumentFragment();

  if (payload.card) {
    const c = payload.card;
    const head = document.createElement("div");
    head.className = "ro-tt-head";
    const title = document.createElement("strong");
    title.textContent = c.name;
    const tag = document.createElement("span");
    tag.className = "ro-tt-id";
    tag.textContent = `${CARD_SLOT_TYPE_LABEL[c.slotType] ?? c.slotType}卡片 #${c.id}`;
    head.append(title, tag);
    frag.append(head);

    const desc = document.createElement("div");
    desc.className = "ro-tt-desc";
    desc.textContent = c.desc?.trim() || "無額外效果說明";
    frag.append(desc);

    const combos = (COMBOS_BY_ITEM_ID.get(c.id) ?? []).filter(isComboOpenInPq);
    if (combos.length) {
      const cbox = document.createElement("div");
      cbox.className = "ro-tt-combos";
      for (const cb of combos.slice(0, 2)) {
        const line = document.createElement("div");
        line.className = "ro-tt-combo-line";
        const st = document.createElement("strong");
        st.textContent = `套卡【${getComboTitle(cb)}】：`;
        line.append(st, cb.desc);
        cbox.append(line);
      }
      frag.append(cbox);
    }
    tip.replaceChildren(frag);
    positionRoItemTooltip(tip, anchorEl, options);
    return;
  }

  const def = payload.def;
  const entry = payload.entry || null;
  const slotId = payload.slotId || def.slots?.[0] || "weapon";
  const slotName = payload.slotName || "";

  const head = document.createElement("div");
  head.className = "ro-tt-head";
  const headLeft = document.createElement("div");
  headLeft.className = "ro-tt-head-left";
  headLeft.append(createGearSlotIcon(slotId, def, slotName || def.name));
  const titleWrap = document.createElement("div");
  const title = document.createElement("strong");
  const refStr = entry?.refine > 0 ? `+${entry.refine} ` : "";
  const sockStr = def.cardSlots > 0 ? ` [${def.cardSlots}]` : "";
  title.textContent = `${refStr}${def.name}${sockStr}${entry?.broken ? "（損壞）" : ""}`;
  const sub = document.createElement("div");
  sub.className = "ro-tt-id";
  sub.textContent = [slotName, `#${def.id}`].filter(Boolean).join(" · ");
  titleWrap.append(title, sub);
  headLeft.append(titleWrap);
  head.append(headLeft);
  frag.append(head);

  const pills = document.createElement("div");
  pills.className = "ro-tt-pills";
  const addPill = (text, tone = "") => {
    const sp = document.createElement("span");
    sp.className = `ro-tt-pill${tone ? ` is-${tone}` : ""}`;
    sp.textContent = text;
    pills.append(sp);
  };
  if (def.weaponType) addPill(weaponTypeLabel[def.weaponType] ?? def.weaponType, "accent");
  if (def.weaponLevel) addPill(`Lv.${def.weaponLevel} 武器`);
  if (def.atk) addPill(`ATK ${def.atk}`, "atk");
  if (def.def) addPill(`DEF ${def.def}`, "def");
  if (def.cardSlots > 0) addPill(`${def.cardSlots} 洞`);
  if (def.equipLevel > 1) addPill(`需求 Lv.${def.equipLevel}`);
  if (entry?.refine > 0) addPill(`精煉 +${entry.refine}`, "gold");
  if (!def.refineable) addPill("不可精煉");
  if (pills.childNodes.length) frag.append(pills);

  if (def.desc) {
    const desc = document.createElement("div");
    desc.className = "ro-tt-desc";
    desc.textContent = def.desc.trim();
    frag.append(desc);
  }

  const maxSlots = def.cardSlots ?? 0;
  const socketed = (entry?.cards ?? []).filter(Boolean);
  if (entry && maxSlots > 0) {
    const cardSec = document.createElement("div");
    cardSec.className = "ro-tt-cards";
    const cHead = document.createElement("div");
    cHead.className = "ro-tt-sec-title";
    cHead.textContent = `插卡狀態（${socketed.length}/${maxSlots}）`;
    cardSec.append(cHead);

    // Group identical cards so 4x identical cards take 1 compact line instead of 4
    const grouped = new Map();
    let emptyCount = 0;
    for (let i = 0; i < maxSlots; i++) {
      const cid = entry.cards?.[i] ?? 0;
      if (cid) grouped.set(cid, (grouped.get(cid) ?? 0) + 1);
      else emptyCount++;
    }
    for (const [cid, count] of grouped.entries()) {
      const cDef = cardMap.get(cid);
      const row = document.createElement("div");
      row.className = "ro-tt-card-row";
      const cn = document.createElement("strong");
      cn.textContent = `◆ ${cDef?.name ?? `#${cid}`}${count > 1 ? ` ×${count}` : ""}`;
      const cd = document.createElement("span");
      cd.textContent = cDef?.desc?.replace(/\s+/g, " ").trim() || "";
      row.append(cn, cd);
      cardSec.append(row);
    }
    if (emptyCount > 0) {
      const row = document.createElement("div");
      row.className = "ro-tt-card-row is-empty";
      row.textContent = emptyCount > 1 ? `○ 空插槽 ×${emptyCount}` : "○ 空插槽";
      cardSec.append(row);
    }
    frag.append(cardSec);
  }

  const combos = (COMBOS_BY_ITEM_ID.get(def.id) ?? []).filter(isComboOpenInPq);
  if (combos.length) {
    const cbox = document.createElement("div");
    cbox.className = "ro-tt-combos";
    for (const cb of combos.slice(0, 2)) {
      const line = document.createElement("div");
      line.className = "ro-tt-combo-line";
      const st = document.createElement("strong");
      st.textContent = `套裝【${getComboTitle(cb)}】：`;
      line.append(st, cb.desc);
      cbox.append(line);
    }
    frag.append(cbox);
  }

  tip.replaceChildren(frag);
  positionRoItemTooltip(tip, anchorEl, options);
}

function attachItemHoverTooltip(el, getPayload, options = {}) {
  if (!el) return;
  const delay = options.delay ?? 320;
  const always = Boolean(options.always);
  const anchorEl = options.anchorEl || el;
  const isBlockedInteractiveChild = target => {
    if (!target || target === el) return false;
    const hit = target.closest?.("button, input, select, a, label");
    return Boolean(hit && hit !== el && el.contains(hit));
  };

  const scheduleShow = e => {
    if (e.pointerType === "touch") return;
    if (!always && !hoverTooltipsEnabled) return;
    if (isBlockedInteractiveChild(e.target)) {
      hideItemHoverTooltip();
      return;
    }
    if (roItemTooltipTimer) clearTimeout(roItemTooltipTimer);
    roItemTooltipTimer = setTimeout(() => {
      roItemTooltipTimer = null;
      if (!el.isConnected || !el.matches(":hover")) return;
      const p = typeof getPayload === "function" ? getPayload() : getPayload;
      if (p) showItemHoverTooltip(p, anchorEl, options);
    }, delay);
  };

  el.addEventListener("pointerenter", scheduleShow);
  el.addEventListener("pointerover", e => {
    if (e.pointerType === "touch") return;
    if (isBlockedInteractiveChild(e.target)) hideItemHoverTooltip();
  });
  el.addEventListener("pointerleave", hideItemHoverTooltip);
  el.addEventListener("blur", hideItemHoverTooltip);
}

function buildGearSlotCard(id, name, blocked) {
  const entry = effectiveSlotEntry(id);
  const def = entry ? itemMap.get(entry.itemId) : null;
  const isModified = Object.hasOwn(equipOverrides, id);
  const isPinned = pinnedSlots.has(id);
  const blockedBy = blocked.get(id);
  const isDetail = gearViewMode === "detail";
  const card = document.createElement("div");
  card.className = `gear-slot-card${isDetail ? " is-detail" : ""}`;
  card.setAttribute("role", "listitem");
  card.tabIndex = 0;
  if (selectedSlot === id) card.classList.add("is-selected");
  if (isModified) card.classList.add("is-modified");
  if (isPinned) card.classList.add("is-pinned");
  if (blockedBy && !def) card.classList.add("is-blocked");

  const top = document.createElement("div");
  top.className = "gear-slot-top";
  const slotLabel = document.createElement("span");
  slotLabel.textContent = name;
  const badges = document.createElement("span");
  badges.className = "gear-slot-badges";
  if (isModified) {
    const tag = document.createElement("span");
    tag.className = "gear-slot-tag";
    tag.textContent = "已改";
    badges.append(tag);
  }
  if (blockedBy && !def) {
    const tag = document.createElement("span");
    tag.className = "gear-slot-tag is-blocked";
    tag.textContent = "封鎖";
    badges.append(tag);
  }
  if (def || isPinned) {
    const pinBtn = document.createElement("button");
    pinBtn.type = "button";
    pinBtn.className = `gear-pin-btn${isPinned ? " is-pinned" : ""}`;
    pinBtn.textContent = isPinned ? "已釘選" : "釘選";
    pinBtn.title = isPinned ? "取消釘選此部位（從 DPS 頁移除）" : "釘選此部位到 DPS 頁直接修改";
    pinBtn.setAttribute("aria-pressed", String(isPinned));
    pinBtn.onclick = e => {
      e.stopPropagation();
      togglePinSlot(id);
    };
    badges.append(pinBtn);
  }
  top.append(slotLabel, badges);

  const title = document.createElement("div");
  title.className = "gear-slot-name";
  if (def) {
    const refStr = entry.refine > 0 ? `+${entry.refine} ` : "";
    const slotStr = def.cardSlots > 0 ? ` [${def.cardSlots}]` : "";
    title.textContent = `${refStr}${def.name}${slotStr}${entry.broken ? "（損壞）" : ""}`;
  } else if (blockedBy) {
    title.textContent = `（${blockedBy}）`;
  } else {
    title.textContent = "（無裝備）";
  }

  const body = document.createElement("div");
  body.className = "gear-slot-body";
  const info = document.createElement("div");
  info.className = "gear-slot-info";
  info.append(title);

  if (isDetail && def) {
    // Inline stat chips + readable equipment effect + socketed card effects
    const statChips = document.createElement("div");
    statChips.className = "gear-slot-stat-chips";
    const addChip = (txt, cls = "") => {
      const s = document.createElement("span");
      s.className = `gear-mini-chip${cls ? ` is-${cls}` : ""}`;
      s.textContent = txt;
      statChips.append(s);
    };
    if (def.weaponType) addChip(weaponTypeLabel[def.weaponType] ?? def.weaponType);
    if (def.weaponLevel) addChip(`Lv.${def.weaponLevel}武`);
    if (def.atk) addChip(`ATK ${def.atk}`, "atk");
    if (def.def) addChip(`DEF ${def.def}`, "def");
    if (def.equipLevel > 1) addChip(`Lv.${def.equipLevel}`);
    if (statChips.childNodes.length) info.append(statChips);

    if (def.desc) {
      const eff = document.createElement("div");
      eff.className = "gear-slot-effect-desc";
      eff.textContent = def.desc.replace(/\s+/g, " ").trim();
      info.append(eff);
    }

    const maxS = def.cardSlots ?? 0;
    if (maxS > 0) {
      const cardPills = document.createElement("div");
      cardPills.className = "gear-slot-card-pills";
      for (let i = 0; i < maxS; i++) {
        const cid = entry.cards?.[i] ?? 0;
        const cDef = cid ? cardMap.get(cid) : null;
        const pill = document.createElement("span");
        pill.className = `gear-card-pill${cDef ? " is-filled" : " is-empty"}`;
        if (cDef) {
          const shortDesc = cDef.desc?.replace(/\s+/g, " ").trim() || "";
          pill.textContent = shortDesc ? `◆ ${cDef.name.replace(/卡片$/, "")}：${shortDesc}` : `◆ ${cDef.name}`;
          attachItemHoverTooltip(pill, () => ({card: cDef}), {placement: "side", anchorEl: card, delay: 320});
        } else {
          pill.textContent = "○ 空插槽";
        }
        cardPills.append(pill);
      }
      info.append(cardPills);
    }
  } else {
    const sub = document.createElement("div");
    sub.className = "gear-slot-cards";
    if (def) {
      const cardNames = (entry.cards ?? []).filter(Boolean).map(cid => cardMap.get(cid)?.name ?? `#${cid}`);
      const statsBrief = formatItemStatsBrief(def);
      if (cardNames.length) sub.textContent = cardNames.join("、");
      else if (def.cardSlots > 0) sub.textContent = `${def.cardSlots} 空插槽`;
      else sub.textContent = statsBrief || "可更換";
    } else {
      sub.textContent = blockedBy ? "此部位目前無法使用" : "點擊選擇裝備";
    }
    info.append(sub);
  }
  const slotIconEl = createGearSlotIcon(id, def, name);
  body.append(slotIconEl, info);

  const cta = document.createElement("span");
  cta.className = "gear-slot-cta";
  cta.textContent = def ? "更換／插卡 →" : "選擇裝備 →";
  const foot = document.createElement("div");
  foot.className = "gear-slot-foot";
  if (def) {
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "gear-slot-remove";
    remove.textContent = "卸下";
    remove.title = `卸下 ${name}`;
    remove.setAttribute("aria-label", `卸下 ${name}`);
    remove.onclick = e => {
      e.stopPropagation();
      hideItemHoverTooltip();
      setSlotOverride(id, {itemId: null}, {immediateMemory: true});
    };
    foot.append(remove);
    if ((def.cardSlots ?? 0) > 0) {
      const cardQuickBtn = document.createElement("button");
      cardQuickBtn.type = "button";
      cardQuickBtn.className = "gear-slot-card-jump";
      cardQuickBtn.textContent = "插卡";
      cardQuickBtn.title = `直接開啟 ${name} 的卡片插槽`;
      cardQuickBtn.onclick = e => {
        e.stopPropagation();
        hideItemHoverTooltip();
        selectedSlot = id;
        renderGearGrid();
        renderSlotEditor(id, {preserveSearch: false});
        setSlotView("cards");
        if (!slotEditorOverlayQuery.matches) {
          $("slot-editor").scrollIntoView({behavior: "smooth", block: "nearest"});
        }
      };
      foot.append(cardQuickBtn);
    }
  }
  foot.append(cta);
  card.dataset.slot = id;
  card.setAttribute("aria-label", `${name}：${def ? "已裝備" : blockedBy || "未裝備"}，點擊更換`);

  if (def) {
    if (isDetail) {
      // Detail mode already shows stats/effects inline — only trigger full tooltip when pausing on icon or item name
      attachItemHoverTooltip(slotIconEl, () => ({def, entry, slotId: id, slotName: name}), {placement: "side", anchorEl: card, delay: 320});
      attachItemHoverTooltip(title, () => ({def, entry, slotId: id, slotName: name}), {placement: "side", anchorEl: card, delay: 320});
    } else {
      attachItemHoverTooltip(card, () => ({def, entry, slotId: id, slotName: name}), {placement: "side", delay: 240});
    }
  }

  const openSlot = () => {
    hideItemHoverTooltip();
    selectedSlot = selectedSlot === id ? null : id;
    renderGearGrid();
    if (selectedSlot) {
      renderSlotEditor(selectedSlot, {preserveSearch: false});
      if (!slotEditorOverlayQuery.matches) {
        $("slot-editor").scrollIntoView({behavior: "smooth", block: "nearest"});
      }
    } else {
      closeSlotEditor();
    }
  };
  card.append(top, body, foot);
  card.onclick = openSlot;
  card.onkeydown = e => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openSlot();
    }
  };
  return card;
}

function gearStatValue(key, base, current) {
  const active = current?.[key] ?? base?.[key] ?? 0;
  return {active, original: base?.[key] ?? active};
}

function renderGearStatTable(data = lastGearStats) {
  const host = $("gear-stat-panel");
  if (!host) return;
  if (!data) {
    host.replaceChildren(Object.assign(document.createElement("p"), {
      className: "gear-stat-loading",
      textContent: "能力計算中…",
    }));
    return;
  }
  const {base, current} = data;
  const groups = [
    {title: "基礎素質", stats: ["STR", "AGI", "VIT", "INT", "DEX", "LUK"]},
    {title: "戰鬥數值", stats: ["ATK", "MATK", "HIT", "CRIT", "DEF", "MDEF", "FLEE", "ASPD"]},
  ];
  const sections = groups.map(group => {
    const section = document.createElement("section");
    section.className = "gear-stat-group";
    const heading = document.createElement("h3");
    heading.textContent = group.title;
    const grid = document.createElement("div");
    grid.className = "gear-stat-grid";
    for (const key of group.stats) {
      const cell = document.createElement("div");
      cell.className = "gear-stat-cell";
      const label = document.createElement("span");
      label.className = "gear-stat-label";
      label.textContent = key;
      const value = document.createElement("strong");
      value.className = "gear-stat-value";
      if (key === "ATK") {
        const front = gearStatValue("前 ATK", base, current);
        const back = gearStatValue("後 ATK", base, current);
        value.textContent = `${format(front.active)} + ${format(back.active)}`;
        cell.title = `前 ATK ${format(front.active)} ＋ 後 ATK ${format(back.active)}`;
      } else if (key === "MATK") {
        const low = gearStatValue("MATK 下限", base, current);
        const high = gearStatValue("MATK 上限", base, current);
        value.textContent = `${format(low.active)}–${format(high.active)}`;
        cell.title = `MATK ${format(low.active)}–${format(high.active)}`;
      } else {
        const {active, original} = gearStatValue(key, base, current);
        value.textContent = format(active);
        if (active !== original) {
          const delta = document.createElement("span");
          delta.className = "gear-stat-delta";
          delta.dataset.direction = active > original ? "up" : "down";
          delta.textContent = `${active > original ? "+" : "−"}${format(Math.abs(active - original))}`;
          value.append(delta);
        }
      }
      cell.append(label, value);
      grid.append(cell);
    }
    section.append(heading, grid);
    return section;
  });
  host.replaceChildren(...sections);
}

function renderGearGrid() {
  if (!equipCatalog) return;
  const blocked = computeBlockedSlots();
  const modifiedCount = Object.keys(equipOverrides).length;
  const badge = $("gear-override-badge");
  badge.hidden = modifiedCount === 0;
  badge.textContent = `已自訂 ${modifiedCount} 個部位`;
  $("gear-reset-all").disabled = modifiedCount === 0;
  const tabBadge = $("tab-badge-gear");
  tabBadge.hidden = modifiedCount === 0;
  tabBadge.textContent = String(modifiedCount);

  const slotById = new Map(equipCatalog.slots.map(slot => [slot.id, slot]));
  const ordered = GEAR_DISPLAY_ORDER.map(id => slotById.get(id)).filter(Boolean);
  const used = new Set(ordered.map(slot => slot.id));
  for (const slot of equipCatalog.slots) {
    if (!used.has(slot.id)) ordered.push(slot);
  }
  const gearGridEl = $("gear-grid");
  gearGridEl.classList.toggle("is-detail-mode", gearViewMode === "detail");
  gearGridEl.replaceChildren(...ordered.map(slot => buildGearSlotCard(slot.id, slot.name, blocked)));
  if ($("gear-hover-tip-toggle")) {
  $("gear-hover-tip-toggle").checked = hoverTooltipsEnabled;
  $("gear-hover-tip-toggle").onchange = e => {
    hoverTooltipsEnabled = Boolean(e.target.checked);
    try { localStorage.setItem(GEAR_HOVER_TIP_KEY, hoverTooltipsEnabled ? "1" : "0"); } catch {}
    if (!hoverTooltipsEnabled) hideItemHoverTooltip();
  };
}
for (const modeBtn of document.querySelectorAll(".gear-mode-btn")) {
    const active = modeBtn.dataset.gearMode === gearViewMode;
    modeBtn.classList.toggle("is-active", active);
    modeBtn.setAttribute("aria-pressed", String(active));
  }
  const filled = equipCatalog.slots.filter(({id}) => effectiveSlotEntry(id)).length;
  const sub = $("gear-window-sub");
  if (sub) {
    const pq = equipCatalog.pqStage;
    const stageStr = pq?.stage != null
      ? ` · 依 PQ 第 ${pq.stage} 階段${pq.ep ? `（${pq.ep}）` : ""}開放（裝備 ${pq.openEquipCount}／卡片 ${pq.openCardCount}）`
      : "";
    sub.textContent = `已裝備 ${filled}／${equipCatalog.slots.length} 部位${stageStr}`;
  }
  renderGearStatTable();
  renderGearSetsPanel();
  renderJobCardSetsPanel();
  renderBuildAvatar();
}

// =========================================================================
// Equipment Sets & Job Card Sets (Descriptions + Quick Filter)
// =========================================================================

function getComboItemName(id) {
  return cardMap.get(id)?.name ?? itemMap.get(id)?.name ?? EXTRA_COMBO_ITEM_NAMES[id] ?? `#${id}`;
}

function getComboTitle(combo) {
  if (combo.jobSetName) return combo.jobSetName;
  const seen = new Set();
  const names = [];
  for (const id of combo.items) {
    if (seen.has(id)) continue;
    seen.add(id);
    names.push(getComboItemName(id));
  }
  return names.join(" ＋ ");
}

function isComboOpenInPq(combo) {
  if (!combo || !Array.isArray(combo.items) || !combo.items.length) return false;
  return combo.items.every(id => {
    const card = cardMap.get(id);
    if (card) return card.pqOpen !== false;
    const item = itemMap.get(id);
    if (item) return item.pqOpen !== false;
    return Object.hasOwn(EXTRA_COMBO_ITEM_NAMES, id);
  });
}

function getMatchingJobCardSets(jobId = snapshot?.character?.job) {
  if (!jobId) return [];
  return JOB_CARD_SETS.filter(c => c.jobs?.includes(jobId) && isComboOpenInPq(c));
}

function getEquippedItemCounts() {
  const counts = new Map();
  if (!equipCatalog) return counts;
  const inc = id => { if (id) counts.set(id, (counts.get(id) ?? 0) + 1); };
  for (const {id: slot} of equipCatalog.slots) {
    const entry = effectiveSlotEntry(slot);
    if (!entry) continue;
    inc(entry.itemId);
    for (const cid of (entry.cards ?? []).filter(Boolean)) inc(cid);
  }
  const weapon = effectiveSlotEntry("weapon");
  const wDef = weapon ? itemMap.get(weapon.itemId) : null;
  if (wDef?.weaponType === "bow") {
    const ammoId = Number($("ammo-choice")?.value || lastPreview?.ammo?.id || 0);
    if (ammoId) inc(ammoId);
  }
  return counts;
}

function evaluateCombo(combo, counts) {
  const used = new Map();
  let ownedCount = 0;
  const pieces = combo.items.map(id => {
    const prev = used.get(id) ?? 0;
    const have = (counts.get(id) ?? 0) > prev;
    used.set(id, prev + 1);
    if (have) ownedCount++;
    const cardDef = cardMap.get(id);
    return {
      id,
      name: getComboItemName(id),
      isCard: Boolean(cardDef),
      slotType: cardDef?.slotType ?? null,
      owned: have,
    };
  });
  return {
    ownedCount,
    totalCount: combo.items.length,
    active: ownedCount === combo.items.length,
    pieces,
  };
}

function slotsForCardType(slotType) {
  if (slotType === "weapon") return ["weapon", "shield"];
  return GEAR_SLOT_ORDER.filter(slot => cardSlotTypeFor(slot, null) === slotType);
}

function preferredSlotForCardType(slotType) {
  const candidates = slotsForCardType(slotType);
  for (const slot of candidates) {
    const entry = effectiveSlotEntry(slot);
    const def = entry ? itemMap.get(entry.itemId) : null;
    if (def && cardSlotTypeFor(slot, def) === slotType && (def.cardSlots ?? 0) > 0) return slot;
  }
  return candidates[0] ?? null;
}

function jumpToCardSlotWithFilter(cardId, comboId) {
  const cardDef = cardMap.get(cardId);
  if (!cardDef) return;
  const targetSlot = preferredSlotForCardType(cardDef.slotType);
  if (!targetSlot) return;
  slotCardSetFilter = comboId || "all";
  selectedSlot = targetSlot;
  renderGearGrid();
  renderSlotEditor(targetSlot, {preserveSearch: false});
  setSlotView("cards");
  const targetEl = $("slot-view-cards");
  targetEl.scrollIntoView({behavior: "smooth", block: "nearest"});
}

function applyJobCardSet(combo) {
  if (!equipCatalog || !combo) return;
  const nextBySlot = new Map();
  const getWorking = slot => {
    if (nextBySlot.has(slot)) return nextBySlot.get(slot);
    const entry = effectiveSlotEntry(slot);
    if (!entry) return null;
    const def = itemMap.get(entry.itemId);
    if (!def || !def.cardSlots) return null;
    const copy = {
      slot,
      itemId: entry.itemId,
      refine: entry.refine ?? 0,
      maxSlots: def.cardSlots,
      slotType: cardSlotTypeFor(slot, def),
      cards: Array.from({length: def.cardSlots}, (_, i) => entry.cards?.[i] ?? 0),
    };
    nextBySlot.set(slot, copy);
    return copy;
  };

  const comboCardSet = new Set(combo.items);
  const usedSlotIndices = new Set();
  const applied = [];
  const missing = [];

  for (const cardId of combo.items) {
    const cardDef = cardMap.get(cardId);
    if (!cardDef) continue;
    const slots = slotsForCardType(cardDef.slotType)
      .map(getWorking)
      .filter(w => w && w.slotType === cardDef.slotType);
    let placed = false;

    for (const w of slots) {
      const idx = w.cards.findIndex((cid, i) => cid === cardId && !usedSlotIndices.has(`${w.slot}:${i}`));
      if (idx >= 0) {
        usedSlotIndices.add(`${w.slot}:${idx}`);
        applied.push(cardDef.name);
        placed = true;
        break;
      }
    }
    if (placed) continue;

    for (const w of slots) {
      const idx = w.cards.findIndex((cid, i) => !cid && !usedSlotIndices.has(`${w.slot}:${i}`));
      if (idx >= 0) {
        w.cards[idx] = cardId;
        usedSlotIndices.add(`${w.slot}:${idx}`);
        applied.push(cardDef.name);
        placed = true;
        break;
      }
    }
    if (placed) continue;

    for (const w of slots) {
      const idx = w.cards.findIndex((cid, i) => !comboCardSet.has(cid) && !usedSlotIndices.has(`${w.slot}:${i}`));
      if (idx >= 0) {
        w.cards[idx] = cardId;
        usedSlotIndices.add(`${w.slot}:${idx}`);
        applied.push(cardDef.name);
        placed = true;
        break;
      }
    }
    if (!placed) {
      missing.push(`${CARD_SLOT_TYPE_LABEL[cardDef.slotType] ?? cardDef.slotType}（${cardDef.name}）`);
    }
  }

  for (const w of nextBySlot.values()) {
    const patch = {itemId: w.itemId, refine: w.refine, cards: normalizedSocketCards(w.cards)};
    if (isSameAsOriginal(w.slot, patch)) delete equipOverrides[w.slot];
    else equipOverrides[w.slot] = patch;
  }

  renderGearGrid();
  if (selectedSlot) renderSlotEditor(selectedSlot, {preserveSearch: true});
  renderDpsQuickGear();
  renderGearLoadoutsBars();
  scheduleStats();
  scheduleAutoSim(200);

  const title = getComboTitle(combo);
  if (!missing.length) {
    $("status").textContent = `已套用「${title}」全部 ${applied.length} 張卡片。`;
  } else {
    $("status").textContent = `已套用「${title}」${applied.length}/${combo.items.length} 張；尚缺開洞裝備：${missing.join("、")}。`;
  }
}

function buildComboCardElement(combo, evalInfo, {showApplyButton = false, clickableCards = true} = {}) {
  const box = document.createElement("div");
  box.className = `gear-set-card${evalInfo.active ? " is-active" : ""}`;

  const top = document.createElement("div");
  top.className = "gear-set-top";
  const titleWrap = document.createElement("div");
  titleWrap.className = "gear-set-title-wrap";
  const title = document.createElement("span");
  title.className = "gear-set-title";
  title.textContent = getComboTitle(combo);

  const status = document.createElement("span");
  status.className = `set-status-pill ${evalInfo.active ? "is-active" : evalInfo.ownedCount > 0 ? "is-partial" : ""}`;
  status.textContent = evalInfo.active
    ? `已發動 ${evalInfo.ownedCount}/${evalInfo.totalCount}`
    : `已備 ${evalInfo.ownedCount}/${evalInfo.totalCount}`;
  titleWrap.append(title, status);
  top.append(titleWrap);

  if (showApplyButton && combo.kind === "card") {
    const applyBtn = document.createElement("button");
    applyBtn.type = "button";
    applyBtn.className = "btn btn-outline btn-sm";
    applyBtn.textContent = "套用至目前裝備";
    applyBtn.title = "將此套卡自動插入目前身上對應部位的有洞裝備";
    applyBtn.onclick = () => applyJobCardSet(combo);
    top.append(applyBtn);
  }

  const piecesRow = document.createElement("div");
  piecesRow.className = "gear-set-pieces";
  for (const piece of evalInfo.pieces) {
    const equipDef = !piece.isCard ? itemMap.get(piece.id) : null;
    const canQuickEquip = Boolean(equipDef && equipCatalog?.slots?.some(s => itemMatchesSlot(equipDef, s.id, true)));
    const isClickable = (clickableCards && piece.isCard) || canQuickEquip;
    const el = isClickable ? document.createElement("button") : document.createElement("span");
    if (el.tagName === "BUTTON") {
      el.type = "button";
      if (piece.isCard) {
        el.title = `點擊前往編輯「${CARD_SLOT_TYPE_LABEL[piece.slotType] ?? ""}」並篩選此套卡`;
        el.onclick = () => jumpToCardSlotWithFilter(piece.id, combo.id);
      } else {
        el.title = piece.owned ? `已裝備「${piece.name}」（點擊跳至該部位）` : `點擊立即穿戴此套裝套件「${piece.name}」`;
        el.onclick = () => quickEquipComboPiece(piece.id, combo);
      }
    }
    el.className = `set-piece-chip${piece.owned ? " is-owned" : ""}${canQuickEquip && !piece.owned ? " is-equip-pick" : ""}`;
    const prefix = piece.slotType ? `${CARD_SLOT_TYPE_LABEL[piece.slotType] ?? piece.slotType}：` : "";
    el.textContent = `${prefix}${piece.name}${piece.owned ? " ✓" : ""}`;
    piecesRow.append(el);
  }

  const desc = document.createElement("p");
  desc.className = "gear-set-desc";
  desc.textContent = combo.desc;

  box.append(top, piecesRow, desc);
  return box;
}

function renderGearSetsPanel() {
  const panel = $("gear-sets-panel");
  const sidebarBox = $("sidebar-active-sets");
  if (!equipCatalog || !panel) return;

  const counts = getEquippedItemCounts();
  const active = [];
  const partial = [];
  for (const combo of ITEM_COMBOS) {
    const ev = evaluateCombo(combo, counts);
    if (ev.active) active.push({combo, ev});
    else if (ev.ownedCount > 0 && isComboOpenInPq(combo)) partial.push({combo, ev});
  }
  partial.sort((a, b) => (b.ev.ownedCount / b.ev.totalCount) - (a.ev.ownedCount / a.ev.totalCount));

  if (sidebarBox) {
    if (active.length) {
      sidebarBox.hidden = false;
      const head = document.createElement("div");
      head.className = "sidebar-active-sets-title";
      head.textContent = `已發動套裝／套卡（${active.length}）`;
      const items = active.map(({combo}) => {
        const div = document.createElement("div");
        div.className = "sidebar-active-set-item";
        const st = document.createElement("strong");
        st.textContent = `${getComboTitle(combo)}：`;
        div.append(st, combo.desc);
        return div;
      });
      sidebarBox.replaceChildren(head, ...items);
    } else {
      sidebarBox.hidden = true;
      sidebarBox.replaceChildren();
    }
  }

  if (!active.length && !partial.length) {
    panel.hidden = true;
    panel.replaceChildren();
    return;
  }

  panel.hidden = false;
  const frag = document.createDocumentFragment();
  const head = document.createElement("div");
  head.className = "gear-sets-head";
  const h3 = document.createElement("h3");
  h3.textContent = active.length
    ? `目前套裝／套卡效果（已發動 ${active.length} 組）`
    : "目前裝備關聯套裝／套卡（尚未湊齊）";
  head.append(h3);
  frag.append(head);

  if (active.length) {
    const list = document.createElement("div");
    list.className = "gear-sets-list";
    for (const {combo, ev} of active) list.append(buildComboCardElement(combo, ev));
    frag.append(list);
  }

  if (partial.length) {
    const details = document.createElement("details");
    details.className = "gear-sets-partial-details";
    if (!active.length) details.open = true;
    const summary = document.createElement("summary");
    summary.textContent = `未湊齊套裝／套卡（${partial.length} 組，點擊展開查看套裝說明與缺件）`;
    const list = document.createElement("div");
    list.className = "gear-sets-list";
    for (const {combo, ev} of partial) list.append(buildComboCardElement(combo, ev));
    details.append(summary, list);
    frag.append(details);
  }

  panel.replaceChildren(frag);
}

function renderJobCardSetsPanel() {
  const panel = $("job-card-sets-panel");
  if (!equipCatalog || !panel) return;
  panel.hidden = false;

  const jobId = snapshot?.character?.job ?? "";
  const openJobCardSets = JOB_CARD_SETS.filter(isComboOpenInPq);
  if (selectedJobCardSetId && !openJobCardSets.some(c => c.id === selectedJobCardSetId)) {
    selectedJobCardSetId = "";
  }
  const matching = getMatchingJobCardSets(jobId);
  const counts = getEquippedItemCounts();

  const head = document.createElement("div");
  head.className = "gear-sets-head";
  const h3 = document.createElement("h3");
  h3.textContent = "職業套卡快速檢視與篩選";

  const toolbar = document.createElement("div");
  toolbar.className = "job-card-sets-toolbar";
  const sel = document.createElement("select");
  sel.setAttribute("aria-label", "選擇要檢視的職業套卡");
  const defaultLabel = matching.length
    ? `目前職業適用（${matching.map(c => c.jobSetName).join("、")}）`
    : "選擇職業套卡…";
  sel.append(new Option(defaultLabel, ""));
  for (const combo of openJobCardSets) {
    const isMatch = matching.some(m => m.id === combo.id);
    sel.append(new Option(`${combo.jobSetName}${isMatch ? "（目前職業適用）" : ""}`, combo.id));
  }
  sel.value = selectedJobCardSetId;
  sel.onchange = () => {
    selectedJobCardSetId = sel.value;
    renderJobCardSetsPanel();
  };
  toolbar.append(sel);
  head.append(h3, toolbar);

  const toDisplay = selectedJobCardSetId
    ? openJobCardSets.filter(c => c.id === selectedJobCardSetId)
    : matching;

  const list = document.createElement("div");
  list.className = "gear-sets-list";
  if (toDisplay.length) {
    for (const combo of toDisplay) {
      const ev = evaluateCombo(combo, counts);
      list.append(buildComboCardElement(combo, ev, {showApplyButton: true, clickableCards: true}));
    }
  } else {
    const hint = document.createElement("p");
    hint.className = "hint";
    hint.style.margin = "0";
    hint.textContent = `目前職業暫無已開放專屬職業套卡，可從右側下拉選單檢視其他 ${openJobCardSets.length} 組 PQ 已開放職業套卡。`;
    list.append(hint);
  }

  panel.replaceChildren(head, list);
}

function renderSlotItemCombos(itemId) {
  const box = $("slot-item-combos");
  if (!box) return;
  const combos = itemId ? (COMBOS_BY_ITEM_ID.get(itemId) ?? []).filter(isComboOpenInPq) : [];
  if (!combos.length) {
    box.hidden = true;
    box.replaceChildren();
    return;
  }
  const counts = getEquippedItemCounts();
  box.hidden = false;
  const head = document.createElement("div");
  head.className = "slot-combos-head";
  head.textContent = `套裝效果說明（此裝備共有 ${combos.length} 組搭配）`;
  box.replaceChildren(head, ...combos.map(c => buildComboCardElement(c, evaluateCombo(c, counts))));
}

function cardMatchesSetFilter(card, filterVal) {
  if (!filterVal || filterVal === "all") return true;
  if (filterVal === "any_card_set") return ALL_CARD_COMBO_CARD_IDS.has(card.id);
  const combo = COMBO_BY_ID.get(filterVal);
  if (!combo) return true;
  return combo.items.includes(card.id);
}

function renderSlotCardSetFilter(slot, def) {
  const bar = $("slot-card-set-filter");
  const infoBox = $("slot-card-set-info");
  if (!infoBox) return;

  const slotType = cardSlotTypeFor(slot, def);
  const matchingJobSets = getMatchingJobCardSets();
  const matchingIds = new Set(matchingJobSets.map(c => c.id));

  if (bar) {
    const mkPill = (label, value) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `pill${slotCardSetFilter === value ? " is-active" : ""}`;
      btn.setAttribute("aria-pressed", String(slotCardSetFilter === value));
      btn.textContent = label;
      btn.onclick = () => {
        slotCardSetFilter = value;
        renderSlotCardSetFilter(slot, def);
        renderSlotCardPickers(slot, effectiveSlotEntry(slot), def);
      };
      return btn;
    };

    const pills = [mkPill("全部卡片", "all")];
    for (const combo of matchingJobSets) {
      const slotCount = combo.items.filter(cid => cardMap.get(cid)?.slotType === slotType).length;
      pills.push(mkPill(`${combo.jobSetName}${slotCount ? ` (${slotCount})` : ""}`, combo.id));
    }
    pills.push(mkPill("所有套卡", "any_card_set"));

    const otherSelect = document.createElement("select");
    otherSelect.setAttribute("aria-label", "選擇其他職業套卡篩選");
    otherSelect.append(new Option("其他職業套卡…", ""));
    for (const combo of JOB_CARD_SETS) {
      if (matchingIds.has(combo.id)) continue;
      const slotCount = combo.items.filter(cid => cardMap.get(cid)?.slotType === slotType).length;
      otherSelect.append(new Option(
        `${combo.jobSetName}${slotCount ? `（此部位 ${slotCount} 張）` : "（此部位無）"}`,
        combo.id
      ));
    }
    otherSelect.value = (!matchingIds.has(slotCardSetFilter) && COMBO_BY_ID.has(slotCardSetFilter))
      ? slotCardSetFilter
      : "";
    otherSelect.onchange = () => {
      slotCardSetFilter = otherSelect.value || "all";
      renderSlotCardSetFilter(slot, def);
      renderSlotCardPickers(slot, effectiveSlotEntry(slot), def);
    };

    bar.replaceChildren(...pills, otherSelect);
  }

  const selectedCombo = COMBO_BY_ID.get(slotCardSetFilter);
  if (selectedCombo) {
    const counts = getEquippedItemCounts();
    const ev = evaluateCombo(selectedCombo, counts);
    const hasSlotCard = selectedCombo.items.some(cid => cardMap.get(cid)?.slotType === slotType);
    infoBox.hidden = false;
    const head = document.createElement("div");
    head.className = "slot-combos-head";
    head.textContent = hasSlotCard
      ? `已篩選「${getComboTitle(selectedCombo)}」此部位卡片（點擊下方卡片標籤可快速跳至其他部位）`
      : `「${getComboTitle(selectedCombo)}」未包含「${CARD_SLOT_TYPE_LABEL[slotType] ?? slotType}」部位卡片（點擊下方標籤可跳至對應部位）`;
    infoBox.replaceChildren(head, buildComboCardElement(selectedCombo, ev, {showApplyButton: true, clickableCards: true}));
  } else {
    infoBox.hidden = true;
    infoBox.replaceChildren();
  }
}

function renderSlotEditor(slot, {preserveSearch = false} = {}) {
  if (!equipCatalog || !slot) {
    closeSlotEditor({clearSelection: false});
    return;
  }
  const slotInfo = equipCatalog.slots.find(s => s.id === slot);
  const entry = effectiveSlotEntry(slot);
  const currentDef = entry ? itemMap.get(entry.itemId) : null;
  const isModified = Object.hasOwn(equipOverrides, slot);
  const isPinned = pinnedSlots.has(slot);

  $("slot-editor").hidden = false;
  mountSlotEditorForTab(activeTab);
  setSlotEditorOverlay(true);
  $("slot-editor-title").textContent = `編輯部位：${slotInfo?.name ?? slot}`;
  const currentLabel = currentDef
    ? `${entry.refine > 0 ? `+${entry.refine} ` : ""}${currentDef.name}` +
      `${(entry.cards ?? []).filter(Boolean).length ? ` · ${(entry.cards ?? []).filter(Boolean).map(cid => cardMap.get(cid)?.name ?? `#${cid}`).join("、")}` : ""}` +
      `${isModified ? "（自訂）" : ""}`
    : "未裝備";
  const currentEl = $("slot-editor-current");
  if (currentEl) currentEl.textContent = `目前：${currentLabel}`;
  const pinBtn = $("slot-pin-dps");
  pinBtn.textContent = isPinned ? "已釘選於 DPS 頁" : "釘選到 DPS 頁";
  pinBtn.classList.toggle("btn-pinned", isPinned);
  pinBtn.setAttribute("aria-pressed", String(isPinned));
  $("slot-reset").disabled = !isModified;
  $("slot-unequip").disabled = !entry;

  if (cardPickerUi.slot && (!preserveSearch || cardPickerUi.slot !== slot)) {
    cardPickerUi = {slot: null, index: null, term: ""};
  }
  if (!preserveSearch) {
    $("slot-item-search").value = "";
    $("slot-item-category").value = "";
    $("slot-item-sockets").value = "";
    $("slot-item-source").value = "catalog";
    slotItemPage = 0;
    setSlotView("equipment");
  }

  renderSlotMemoryRow(slot);
  renderSlotItemOptions(slot, entry);
  renderSlotRefineAndCards(slot, entry, currentDef);
}

function applySlotEquipmentChoice(slot, itemId, {preferOwned = false} = {}) {
  if (!slot || !itemId) return;
  if (preferOwned && equipCatalog?.owned?.length) {
    const ownedCopies = equipCatalog.owned
      .filter(st => st.itemId === itemId)
      .sort((a, b) => (b.refine ?? 0) - (a.refine ?? 0) || (b.cards?.length ?? 0) - (a.cards?.length ?? 0));
    if (ownedCopies.length) {
      const st = ownedCopies[0];
      setSlotOverride(slot, {itemId: st.itemId, refine: st.refine ?? 0, cards: [...(st.cards ?? [])]}, {immediateMemory: true});
      return;
    }
  }
  const def = itemMap.get(itemId);
  const prev = effectiveSlotEntry(slot);
  const prevDef = prev ? itemMap.get(prev.itemId) : null;
  const sameCardType = prevDef && def && cardSlotTypeFor(slot, prevDef) === cardSlotTypeFor(slot, def);
  const refine = def?.refineable ? Math.min(10, prev?.refine ?? 0) : 0;
  const cards = sameCardType ? (prev?.cards ?? []).slice(0, def?.cardSlots ?? 0) : [];
  setSlotOverride(slot, {itemId, refine, cards}, {immediateMemory: true});
}

function chooseSlotForEquipItem(itemId, combo) {
  const def = itemMap.get(itemId);
  if (!def || !equipCatalog) return null;
  const validSlots = equipCatalog.slots.map(s => s.id).filter(s => itemMatchesSlot(def, s, true));
  if (!validSlots.length) return null;
  // Already wearing this exact item? Focus that slot.
  const already = validSlots.find(s => effectiveSlotEntry(s)?.itemId === itemId);
  if (already) return already;
  // Prefer an empty slot or a slot not already occupied by another piece of the same combo.
  const comboSet = new Set(combo?.items ?? []);
  const empty = validSlots.find(s => !effectiveSlotEntry(s));
  if (empty) return empty;
  const nonCombo = validSlots.find(s => !comboSet.has(effectiveSlotEntry(s)?.itemId));
  return nonCombo ?? validSlots[0];
}

function quickEquipComboPiece(itemId, combo) {
  const targetSlot = chooseSlotForEquipItem(itemId, combo);
  if (!targetSlot) return;
  const alreadyEquipped = effectiveSlotEntry(targetSlot)?.itemId === itemId;
  selectedSlot = targetSlot;
  if (!alreadyEquipped) {
    applySlotEquipmentChoice(targetSlot, itemId, {preferOwned: true});
  } else {
    renderGearGrid();
    renderSlotEditor(targetSlot, {preserveSearch: false});
  }
  $("slot-editor")?.scrollIntoView({behavior: "smooth", block: "nearest"});
}

function getEquippedItemCountsExcluding(excludeSlot) {
  const counts = new Map();
  if (!equipCatalog) return counts;
  const inc = id => { if (id) counts.set(id, (counts.get(id) ?? 0) + 1); };
  for (const {id: slot} of equipCatalog.slots) {
    if (slot === excludeSlot) continue;
    const entry = effectiveSlotEntry(slot);
    if (!entry) continue;
    inc(entry.itemId);
    for (const cid of (entry.cards ?? []).filter(Boolean)) inc(cid);
  }
  if (excludeSlot !== "weapon") {
    const weapon = effectiveSlotEntry("weapon");
    const wDef = weapon ? itemMap.get(weapon.itemId) : null;
    if (wDef?.weaponType === "bow") {
      const ammoId = Number($("ammo-choice")?.value || lastPreview?.ammo?.id || 0);
      if (ammoId) inc(ammoId);
    }
  }
  return counts;
}

function getSlotSetMatches(slot, items) {
  const otherCounts = getEquippedItemCountsExcluding(slot);
  const matches = new Map();
  for (const item of items) {
    const combos = (COMBOS_BY_ITEM_ID.get(item.id) ?? []).filter(c => c.kind === "equip" || c.kind === "mixed");
    if (!combos.length) continue;
    // Evaluate each combo assuming we put `item` into `slot`
    let bestMatch = null;
    for (const combo of combos) {
      let otherMatched = 0;
      const used = new Map();
      let selfSkipped = false;
      for (const cid of combo.items) {
        if (!selfSkipped && cid === item.id) {
          selfSkipped = true;
          continue;
        }
        const prev = used.get(cid) ?? 0;
        if ((otherCounts.get(cid) ?? 0) > prev) {
          otherMatched++;
          used.set(cid, prev + 1);
        }
      }
      const total = combo.items.length;
      const afterCount = otherMatched + 1;
      const completes = otherMatched > 0 && afterCount >= total;
      const rank = (completes ? 1000 : 0) + (otherMatched > 0 ? 100 + (afterCount / total) * 50 + otherMatched * 10 : 0);
      if (!bestMatch || rank > bestMatch.rank) {
        bestMatch = {combo, otherMatched, afterCount, total, completes, rank};
      }
    }
    matches.set(item.id, bestMatch);
  }
  return matches;
}

let slotItemPage = 0;
const SLOT_ITEM_PAGE_SIZE = 48;
let slotPickerViewMode = (() => {
  try {
    return localStorage.getItem("ro-idle-studio-slot-picker-mode") === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
})();

function syncSlotFilterToggleBadge() {
  const btn = $("slot-filter-toggle");
  if (!btn) return;
  let activeCount = 0;
  if ($("slot-equippable-only") && !$("slot-equippable-only").checked) activeCount++;
  if ($("slot-item-category")?.value) activeCount++;
  if ($("slot-item-sockets")?.value !== "" && $("slot-item-sockets")?.value != null) activeCount++;
  if (($("slot-item-source")?.value || "catalog") !== "catalog") activeCount++;
  if (($("slot-item-sort")?.value || "default") !== "default") activeCount++;
  if (slotItemQuickFilter !== "all") activeCount++;
  const expanded = !$("slot-filter-drawer")?.hidden;
  btn.textContent = activeCount > 0
    ? `篩選(${activeCount}) ${expanded ? "▴" : "▾"}`
    : `篩選 ${expanded ? "▴" : "▾"}`;
  btn.classList.toggle("is-has-filter", activeCount > 0);
  btn.setAttribute("aria-expanded", String(expanded));
}

function syncSlotPickerModeBtn() {
  const btn = $("slot-picker-mode-btn");
  if (!btn) return;
  btn.textContent = slotPickerViewMode === "grid" ? "☰" : "⊞";
  btn.title = slotPickerViewMode === "grid" ? "切換為詳細清單" : "切換為背包圖格";
}

function setSlotView(view) {
  $("slot-editor").scrollTop = 0;
  for (const name of ["equipment", "cards"]) {
    const active = name === view;
    const button = $(`slot-view-${name}`);
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
    $(`slot-${name}-view`).hidden = !active;
  }
}

function renderSlotItemOptions(slot, entry, {resetScroll = false} = {}) {
  const search = $("slot-item-search").value.trim().normalize("NFKC").toLowerCase();
  const equippableOnly = $("slot-equippable-only").checked;
  const source = $("slot-item-source").value;
  const items = equipCatalog.items.filter(item => itemMatchesSlot(item, slot, true));
  const slotName = equipCatalog.slots.find(option => option.id === slot)?.name ?? slot;
  const categoryOf = item => item.weaponType ?? slot;
  const categories = [...new Set(items.map(categoryOf))]
    .map(value => new Option(weaponTypeLabel[value] ?? (value === slot ? slotName : value), value))
    .sort((a, b) => a.text.localeCompare(b.text, "zh-TW"));
  const socketCounts = [...new Set(items.map(item => item.cardSlots ?? 0))].sort((a, b) => a - b);

  for (const [select, label, options] of [
    [$("slot-item-category"), "全部類別", categories],
    [$("slot-item-sockets"), "不限洞數", socketCounts.map(count => new Option(`${count} 洞`, count))],
  ]) {
    const previous = select.value;
    select.replaceChildren(new Option(label, ""), ...options);
    select.value = options.some(option => option.value === previous) ? previous : "";
  }

  const category = $("slot-item-category").value;
  const sockets = $("slot-item-sockets").value;
  const sortMode = $("slot-item-sort")?.value || "default";
  const needSetMatches = source === "sets" || slotItemQuickFilter === "set";
  const setMatches = needSetMatches ? getSlotSetMatches(slot, items) : null;
  const owned = equipCatalog.owned ?? [];
  const ownedIds = new Set(owned.map(stack => stack.itemId));
  const candidates = items.filter(item => {
    if (equippableOnly && item.id !== entry?.itemId && !canEquip(item, slot).ok) return false;
    if (category && categoryOf(item) !== category) return false;
    if (sockets !== "" && (item.cardSlots ?? 0) !== Number(sockets)) return false;
    if (source === "sets" && !setMatches.has(item.id)) return false;
    if (slotItemQuickFilter === "slotted" && !(item.cardSlots > 0)) return false;
    if (slotItemQuickFilter === "effect" && !(item.desc && item.desc.trim().length > 0)) return false;
    if (slotItemQuickFilter === "set" && !setMatches?.has(item.id)) return false;
    if (!search) return true;
    const comboText = (COMBOS_BY_ITEM_ID.get(item.id) ?? []).filter(isComboOpenInPq).map(combo => combo.desc).join(" ");
    return `${item.name} ${item.id} ${item.desc ?? ""} ${comboText}`.normalize("NFKC").toLowerCase().includes(search);
  });
  if (sortMode === "atk") {
    candidates.sort((a, b) => (b.atk ?? 0) - (a.atk ?? 0) || (b.cardSlots ?? 0) - (a.cardSlots ?? 0) || a.id - b.id);
  } else if (sortMode === "def") {
    candidates.sort((a, b) => (b.def ?? 0) - (a.def ?? 0) || (b.cardSlots ?? 0) - (a.cardSlots ?? 0) || a.id - b.id);
  } else if (sortMode === "sockets") {
    candidates.sort((a, b) => (b.cardSlots ?? 0) - (a.cardSlots ?? 0) || (b.atk ?? 0) - (a.atk ?? 0) || (b.def ?? 0) - (a.def ?? 0));
  } else if (sortMode === "level") {
    candidates.sort((a, b) => (b.equipLevel ?? 0) - (a.equipLevel ?? 0) || (b.atk ?? 0) - (a.atk ?? 0));
  } else if (sortMode === "name") {
    candidates.sort((a, b) => a.name.localeCompare(b.name, "zh-TW") || (b.cardSlots ?? 0) - (a.cardSlots ?? 0));
  } else if (setMatches) {
    candidates.sort((a, b) => (setMatches.get(b.id)?.rank ?? 0) - (setMatches.get(a.id)?.rank ?? 0) ||
      Number(ownedIds.has(b.id)) - Number(ownedIds.has(a.id)) || a.name.localeCompare(b.name, "zh-TW"));
  } else {
    // Smart default: equipped first, then owned, then higher ATK/DEF + sockets
    candidates.sort((a, b) =>
      Number(b.id === entry?.itemId) - Number(a.id === entry?.itemId) ||
      Number(ownedIds.has(b.id)) - Number(ownedIds.has(a.id)) ||
      Number(b.equippable) - Number(a.equippable) ||
      ((b.atk ?? 0) + (b.def ?? 0) * 6 + (b.cardSlots ?? 0) * 18) - ((a.atk ?? 0) + (a.def ?? 0) * 6 + (a.cardSlots ?? 0) * 18) ||
      a.id - b.id
    );
  }
  const candidateIds = new Set(candidates.map(item => item.id));
  const results = source === "owned"
    ? owned.filter(stack => candidateIds.has(stack.itemId)).map(stack => ({item: itemMap.get(stack.itemId), stack}))
    : candidates.map(item => ({item}));

  const pageCount = Math.max(1, Math.ceil(results.length / SLOT_ITEM_PAGE_SIZE));
  slotItemPage = Math.min(slotItemPage, pageCount - 1);
  const start = slotItemPage * SLOT_ITEM_PAGE_SIZE;
  syncSlotFilterToggleBadge();
  syncSlotPickerModeBtn();
  $("slot-item-count").textContent = `共 ${results.length} 件`;
  $("slot-item-pages").hidden = pageCount <= 1;
  $("slot-item-prev").disabled = slotItemPage === 0;
  $("slot-item-next").disabled = slotItemPage === pageCount - 1;
  $("slot-item-page").textContent = `${slotItemPage + 1}/${pageCount}`;

  const def = entry ? itemMap.get(entry.itemId) : null;
  $("slot-item-desc").textContent = def
    ? [formatItemStatsBrief(def), def.desc].filter(Boolean).join("\n")
    : "目前未裝備任何物品。";
  renderSlotItemCombos(def?.id ?? null);

  const panel = $("slot-item-panel");
  const isBagGrid = slotPickerViewMode === "grid";
  panel.classList.toggle("is-bag-grid", isBagGrid);

  const buttons = results.slice(start, start + SLOT_ITEM_PAGE_SIZE).map(({item, stack}) => {
    const check = canEquip(item, slot);
    const isCurrent = stack
      ? gearPatchKey(stack) === gearPatchKey(entry)
      : entry?.itemId === item.id;
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-pressed", String(isCurrent));
    button.disabled = !check.ok;

    const iconEl = createGearSlotIcon(slot, item, slotName);
    const match = setMatches?.get(item.id);
    const isOwned = ownedIds.has(item.id);

    if (isBagGrid) {
      // Backpack-style compact icon tile!
      button.className = `slot-bag-tile${isCurrent ? " is-current" : ""}${match?.completes ? " is-set-ready" : ""}`;
      button.title = `${item.name}${item.cardSlots ? ` [${item.cardSlots}]` : ""}${item.desc ? ` — ${item.desc}` : ""}`;

      if (stack?.refine > 0 || isOwned || isCurrent) {
        const tl = document.createElement("span");
        tl.className = `slot-bag-badge is-tl${isCurrent ? " is-cur" : isOwned ? " is-own" : ""}`;
        tl.textContent = isCurrent ? "✓" : stack?.refine > 0 ? `+${stack.refine}` : "包";
        button.append(tl);
      }
      if (item.cardSlots > 0) {
        const tr = document.createElement("span");
        tr.className = "slot-bag-badge is-tr";
        tr.textContent = `[${item.cardSlots}]`;
        button.append(tr);
      }

      const icoWrap = document.createElement("span");
      icoWrap.className = "slot-bag-ico";
      icoWrap.append(iconEl);

      const nm = document.createElement("span");
      nm.className = "slot-bag-name";
      nm.textContent = `${stack?.refine ? `+${stack.refine} ` : ""}${item.name}`;

      const statTxt = item.atk
        ? `ATK ${item.atk}`
        : item.def
          ? `DEF ${item.def}`
          : match?.completes
            ? "湊套裝"
            : item.weaponType
              ? (weaponTypeLabel[item.weaponType] ?? "")
              : (item.equipLevel > 1 ? `Lv.${item.equipLevel}` : "");
      const sub = document.createElement("span");
      sub.className = `slot-bag-stat${item.atk ? " is-atk" : item.def ? " is-def" : match?.completes ? " is-ok" : ""}`;
      sub.textContent = check.reason || statTxt || "—";

      button.append(icoWrap, nm, sub);
    } else {
      button.className = `slot-item-card${isCurrent ? " is-current" : ""}`;
      const main = document.createElement("div");
      main.className = "slot-item-card-main";

      const headRow = document.createElement("div");
      headRow.className = "slot-item-card-head";
      const name = document.createElement("span");
      name.className = "slot-item-card-name";
      name.textContent = `${stack?.refine ? `+${stack.refine} ` : ""}${item.name}${item.cardSlots ? ` [${item.cardSlots}]` : ""}`;
      headRow.append(name);
      if (isCurrent) {
        const curTag = document.createElement("span");
        curTag.className = "slot-item-cur-pill";
        curTag.textContent = "✓ 裝備中";
        headRow.append(curTag);
      }

      const stats = document.createElement("div");
      stats.className = "slot-item-card-chips";
      const addChip = (txt, cls = "") => {
        const sp = document.createElement("span");
        sp.className = `gear-mini-chip${cls ? ` is-${cls}` : ""}`;
        sp.textContent = txt;
        stats.append(sp);
      };
      if (item.weaponType) addChip(weaponTypeLabel[item.weaponType] ?? item.weaponType);
      if (item.weaponLevel) addChip(`Lv.${item.weaponLevel}武`);
      if (item.atk) addChip(`ATK ${item.atk}`, "atk");
      if (item.def) addChip(`DEF ${item.def}`, "def");
      if (item.cardSlots > 0) addChip(`${item.cardSlots}洞`);
      if (item.equipLevel > 1) addChip(`Lv.${item.equipLevel}`);
      if (match?.completes) addChip("可湊齊套裝", "ok");
      else if (match?.otherMatched) addChip(`套裝 ${match.afterCount}/${match.total}`, "ok");
      if (isOwned) addChip("背包", "accent");
      if (stack?.broken) addChip("損壞", "warn");
      if (check.reason) addChip(check.reason, "warn");

      main.append(headRow, stats);

      const detail = stack?.cards?.length ? `已插卡：${formatCardNamesCompact(stack.cards)}${item.desc ? ` · ${item.desc}` : ""}` : item.desc;
      if (detail) {
        const description = document.createElement("span");
        description.className = "slot-item-card-desc";
        description.textContent = detail.replace(/\s+/g, " ").trim();
        main.append(description);
      }
      button.append(iconEl, main);
    }

    attachItemHoverTooltip(button, () => ({
      def: item,
      entry: stack || (isCurrent ? entry : null),
      slotId: slot,
      slotName,
    }), {placement: "outside-editor", delay: 360});
    button.onclick = () => {
      hideItemHoverTooltip();
      if (stack) {
        setSlotOverride(slot, {itemId: stack.itemId, refine: stack.refine ?? 0, cards: [...(stack.cards ?? [])]}, {immediateMemory: true});
      } else if (!isCurrent) {
        applySlotEquipmentChoice(slot, item.id, {preferOwned: true});
      }
      panel.querySelector(".is-current:not(:disabled)")?.focus({preventScroll: true});
    };
    return button;
  });
  if (!buttons.length) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = "沒有符合篩選條件的裝備。";
    buttons.push(empty);
  }
  panel.replaceChildren(...buttons);
  if (resetScroll) panel.scrollTop = 0;
}

function scoreAutoEquipCandidate(item, slot, goal, jobId) {
  const isMagicJob = /wizard|sage|professor|priest|acolyte|soul|biochemist/.test(jobId || "");
  const isBowJob = /archer|hunter|sniper|bard|clown|dancer|gypsy/.test(jobId || "");
  const desc = item.desc || "";
  let score = 0;
  if (goal === "survival") {
    score += (item.def || 0) * 6 + (item.cardSlots || 0) * 14 + (item.refineable ? 10 : 0);
    if (/HP|VIT|減傷|抗性|MDEF|迴避|完全迴避/.test(desc)) score += 28;
    if (slot === "weapon") score += (item.atk || 0) * 0.5;
  } else {
    if (slot === "weapon") {
      if (isBowJob && item.weaponType === "bow") score += 90;
      if (isMagicJob && /MATK|魔攻|INT/.test(desc)) score += 120;
      score += (item.atk || 0) * (isMagicJob ? 0.4 : 1.5) + (item.cardSlots || 0) * 28 + (item.refineable ? 14 : 0);
      if (/ATK|暴擊|CRIT|攻速|ASPD|傷害|無視防禦/.test(desc)) score += 30;
    } else {
      score += (item.def || 0) * 2 + (item.cardSlots || 0) * 18 + (item.refineable ? 8 : 0);
      if (isMagicJob && /MATK|INT|詠唱|DEX/.test(desc)) score += 45;
      else if (/ATK|STR|AGI|DEX|LUK|CRIT|ASPD|遠距離|暴擊|傷害/.test(desc)) score += 45;
    }
  }
  if (COMBOS_BY_ITEM_ID.has(item.id)) score += 12;
  return score;
}

async function autoFillRecommendedGear() {
  if (!snapshot || !equipCatalog) return;
  const btn = $("gear-autofill-btn");
  const resultBox = $("gear-autofill-result");
  const goal = $("gear-autofill-goal")?.value || "dps";
  const jobId = snapshot.character.job;
  const monsterId = Number($("monster")?.value) || DUMMY_MONSTER_ID;
  const prevOverrides = structuredClone(equipOverrides);

  if (btn) {
    btn.disabled = true;
    btn.textContent = "配裝試算中…";
  }
  try {
    const simBaseOpts = {
      monsterId,
      mode: $("mode")?.value || "auto",
      skill: $("skill")?.value || undefined,
      level: Number($("skill-level")?.value || 1),
      seconds: 30,
      trials: 1,
      seed: 12345,
      mobDefense: Boolean($("mob-defense")?.checked),
      counterattack: false,
      noSummons: true,
      invincible: true,
    };
    const beforeSim = await engine("simulate", {...simBaseOpts, scenario: readScenario()}).catch(() => null);

    // Choose legal top-scoring piece for each slot (weapon first so 2H vs shield is respected)
    const slotOrder = ["weapon", "shield", "armor", "garment", "shoes", "headTop", "headMid", "headLow", "accessory1", "accessory2"];
    const validSlotIds = new Set(equipCatalog.slots.map(s => s.id));
    const orderedSlots = slotOrder.filter(s => validSlotIds.has(s));
    const chosenSummary = [];
    const occupiedHeadSlots = new Set();

    for (const slot of orderedSlots) {
      if (HEAD_SLOTS.includes(slot) && occupiedHeadSlots.has(slot)) continue;
      if (slot === "shield") {
        const w = effectiveSlotEntry("weapon");
        const wDef = w ? itemMap.get(w.itemId) : null;
        if (wDef?.weaponType && TWO_HANDED_TYPES.has(wDef.weaponType)) continue;
      }
      const legal = equipCatalog.items.filter(item => canEquip(item, slot).ok);
      if (!legal.length) continue;
      legal.sort((a, b) => scoreAutoEquipCandidate(b, slot, goal, jobId) - scoreAutoEquipCandidate(a, slot, goal, jobId));
      const best = legal[0];
      const refine = best.refineable ? 4 : 0;
      equipOverrides[slot] = {itemId: best.id, refine, cards: []};
      if (HEAD_SLOTS.includes(slot)) {
        for (const hs of best.slots) if (HEAD_SLOTS.includes(hs)) occupiedHeadSlots.add(hs);
      }
      const sName = equipCatalog.slots.find(s => s.id === slot)?.name || slot;
      chosenSummary.push(`${sName}：${refine ? `+${refine} ` : ""}${best.name}`);
    }

    renderGearGrid();
    if (selectedSlot) renderSlotEditor(selectedSlot, {preserveSearch: true});
    renderDpsQuickGear();
    renderGearLoadoutsBars();
    updateBuildValidationUi();
    renderBuildProgressBar();

    const afterSim = await engine("simulate", {...simBaseOpts, scenario: readScenario()}).catch(() => null);
    await showStats();
    const dpsLine = beforeSim && afterSim
      ? `DPS ${format(beforeSim.dps)} → ${format(afterSim.dps)}（${afterSim.dps >= beforeSim.dps ? "+" : ""}${format(afterSim.dps - beforeSim.dps)}）`
      : `已完成 ${chosenSummary.length} 個部位推薦配裝`;
    if (resultBox) {
      resultBox.hidden = false;
      resultBox.textContent = `✨ ${dpsLine} ｜ ${chosenSummary.join("、")}`;
    }
    showStudioUndoBanner(`已一鍵配滿 ${chosenSummary.length} 個部位（${dpsLine}）`, () => {
      equipOverrides = prevOverrides;
      renderGearGrid();
      if (selectedSlot) renderSlotEditor(selectedSlot, {preserveSearch: true});
      renderDpsQuickGear();
      renderGearLoadoutsBars();
      updateBuildValidationUi();
      renderBuildProgressBar();
      scheduleStats();
      if (resultBox) resultBox.hidden = true;
      $("status").textContent = "已復原一鍵配裝前的裝備設定。";
    });
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = "一鍵配滿裝備";
    }
  }
}

function renderSlotRefineAndCards(slot, entry, def) {
  const refineBlock = $("slot-refine-block");
  if (def && def.refineable) {
    refineBlock.hidden = false;
    const refSel = $("slot-refine-select");
    if (!refSel.options.length) {
      refSel.replaceChildren(...Array.from({length: 11}, (_, i) => new Option(`+${i}`, String(i))));
    }
    const refine = Math.max(0, Math.min(10, entry?.refine ?? 0));
    refSel.value = String(refine);
    $("slot-refine-minus").disabled = refine <= 0;
    $("slot-refine-plus").disabled = refine >= 10;
  } else {
    refineBlock.hidden = true;
  }

  const cardsBlock = $("slot-cards-block");
  const maxSlots = def?.cardSlots ?? 0;
  $("slot-cards-empty").hidden = maxSlots > 0;
  if (!def || maxSlots <= 0) {
    cardsBlock.hidden = true;
    return;
  }
  cardsBlock.hidden = false;
  $("slot-cards-fill-all").hidden = maxSlots < 2;
  renderSlotCardSetFilter(slot, def);
  renderSlotCardPickers(slot, entry, def);
}

function cardComboNotes(cardId, counts) {
  const notes = [];
  for (const combo of cardId ? (COMBOS_BY_ITEM_ID.get(cardId) ?? []) : []) {
    const ev = evaluateCombo(combo, counts);
    const note = document.createElement("div");
    note.className = `card-combo-note${ev.active ? " is-active" : ""}`;
    const statusText = ev.active ? "已發動" : `已備 ${ev.ownedCount}/${ev.totalCount}`;
    const strong = document.createElement("strong");
    strong.textContent = `套卡【${getComboTitle(combo)} · ${statusText}】：`;
    note.append(strong, combo.desc);
    notes.push(note);
  }
  return notes;
}

function cardMatchesCategory(card, cat) {
  if (!cat || cat === "all") return true;
  if (cat === "combo") return (COMBOS_BY_ITEM_ID.get(card.id) ?? []).some(isComboOpenInPq);
  const d = card.desc || "";
  if (cat === "race_ele") return /種族|屬性|體型|Boss|一般怪物|人形|不死|惡魔|動物|昆蟲|植物|魚貝|天使|龍族|無形|小型|中型|大型/.test(d) && /傷害|物理/.test(d);
  if (cat === "atk_crit") return /\bATK\b|暴擊|爆擊|CRIT|必中|無視|遠距離物理/.test(d);
  if (cat === "matk") return /MATK|魔攻|詠唱|延遲|SP|INT|魔法傷害/.test(d);
  if (cat === "stat_aspd") return /ASPD|攻速|STR|AGI|VIT|INT|DEX|LUK|移動速度/.test(d);
  if (cat === "def_hp") return /HP|DEF|MDEF|減傷|抗性|迴避|完全迴避|不死|石化|冰凍|暈眩/.test(d);
  return true;
}

function compatibleCardsFor(slot, def, term = "", cat = "all") {
  const slotType = cardSlotTypeFor(slot, def);
  const needle = term.trim().normalize("NFKC").toLowerCase();
  return equipCatalog.cards.filter(card => {
    if (card.slotType !== slotType) return false;
    if (!cardMatchesSetFilter(card, slotCardSetFilter)) return false;
    if (!cardMatchesCategory(card, cat)) return false;
    if (!needle) return true;
    const combos = (COMBOS_BY_ITEM_ID.get(card.id) ?? []).filter(isComboOpenInPq);
    const comboText = combos.length ? ` 套卡 ${combos.map(c => `${c.jobSetName ?? ""} ${c.desc}`).join(" ")}` : "";
    return `${card.name} ${card.id} ${card.desc}${comboText}`.normalize("NFKC").toLowerCase().includes(needle);
  });
}

function applyCardToSocket(slot, index, cardId, {fillAll = false} = {}) {
  const latest = effectiveSlotEntry(slot);
  const maxSlots = itemMap.get(latest?.itemId)?.cardSlots ?? 0;
  if (!latest || index < 0 || index >= maxSlots) return;
  const nextCards = fillAll && cardId
    ? Array(maxSlots).fill(cardId)
    : Array.from({length: maxSlots}, (_, idx) => (idx === index ? cardId : (latest.cards?.[idx] ?? 0)));
  // Keep browser open and advance active socket to next empty socket when inserting
  let nextIdx = index;
  if (cardId && !fillAll) {
    const emptyIdx = nextCards.findIndex((c, i) => i > index && !c);
    const anyEmpty = emptyIdx >= 0 ? emptyIdx : nextCards.findIndex(c => !c);
    if (anyEmpty >= 0) nextIdx = anyEmpty;
  }
  cardPickerUi = {slot, index: nextIdx, term: cardPickerUi.slot === slot ? cardPickerUi.term : ""};
  setSlotOverride(slot, {
    itemId: latest.itemId,
    refine: latest.refine,
    cards: normalizedSocketCards(nextCards),
  }, {immediateMemory: true});
}

function renderCardPickerOptions(host, slot, def, activeIndex, maxSlots) {
  const term = cardPickerUi.slot === slot ? cardPickerUi.term : "";
  const matching = compatibleCardsFor(slot, def, term, cardBrowserCategory);
  const curCards = effectiveSlotEntry(slot)?.cards ?? [];
  const socketCounts = new Map();
  for (const cid of curCards) {
    if (cid) socketCounts.set(cid, (socketCounts.get(cid) ?? 0) + 1);
  }
  const isBagGrid = cardPickerViewMode === "grid";
  const list = document.createElement("div");
  list.className = `card-picker-options${isBagGrid ? " is-bag-grid" : ""}`;
  list.setAttribute("role", "group");
  list.setAttribute("aria-label", `插槽 ${activeIndex + 1} 相容卡片`);
  if (!matching.length) {
    const empty = document.createElement("p");
    empty.className = "card-picker-empty";
    empty.textContent = "沒有符合條件的相容卡片，請調整搜尋關鍵字或篩選。";
    list.append(empty);
  } else {
    for (const card of matching) {
      const isSelectedHere = curCards[activeIndex] === card.id;
      const insertedCount = socketCounts.get(card.id) ?? 0;
      const openCombos = (COMBOS_BY_ITEM_ID.get(card.id) ?? []).filter(isComboOpenInPq);

      if (isBagGrid) {
        const tile = document.createElement("div");
        tile.className = `slot-bag-tile card-bag-tile${isSelectedHere ? " is-current" : insertedCount > 0 ? " is-in-other" : ""}${openCombos.length ? " is-set-ready" : ""}`;
        tile.dataset.cardId = String(card.id);
        tile.setAttribute("role", "button");
        tile.tabIndex = 0;
        tile.setAttribute("aria-pressed", String(isSelectedHere));
        tile.title = `${card.name}${card.desc ? ` — ${card.desc.replace(/\s+/g, " ").trim()}` : ""}`;
        tile.onclick = () => {
          hideItemHoverTooltip();
          applyCardToSocket(slot, activeIndex, card.id);
        };
        tile.onkeydown = e => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            hideItemHoverTooltip();
            applyCardToSocket(slot, activeIndex, card.id);
          }
        };

        if (isSelectedHere || insertedCount > 0) {
          const tl = document.createElement("span");
          tl.className = `slot-bag-badge is-tl${isSelectedHere ? " is-cur" : " is-own"}`;
          tl.textContent = isSelectedHere ? (insertedCount > 1 ? `✓×${insertedCount}` : "✓") : `×${insertedCount}`;
          tile.append(tl);
        }

        if (maxSlots >= 2) {
          const allBtn = document.createElement("button");
          allBtn.type = "button";
          allBtn.className = "slot-bag-badge is-tr card-bag-fill-all";
          allBtn.textContent = "全插";
          allBtn.title = `全部 ${maxSlots} 個插槽都插入 ${card.name}`;
          allBtn.onclick = e => {
            e.stopPropagation();
            hideItemHoverTooltip();
            applyCardToSocket(slot, activeIndex, card.id, {fillAll: true});
          };
          tile.append(allBtn);
        } else if (openCombos.length) {
          const tr = document.createElement("span");
          tr.className = "slot-bag-badge is-tr is-own";
          tr.textContent = "套";
          tile.append(tr);
        }

        const icoWrap = document.createElement("span");
        icoWrap.className = "slot-bag-ico";
        icoWrap.append(createCardIconEl(card));

        const nm = document.createElement("span");
        nm.className = "slot-bag-name";
        nm.textContent = card.name;

        const sub = document.createElement("span");
        sub.className = `slot-bag-stat${openCombos.length ? " is-ok" : ""}`;
        sub.textContent = summarizeCardBrief(card.desc);

        tile.append(icoWrap, nm, sub);
        attachItemHoverTooltip(tile, () => ({card}), {placement: "outside-editor", anchorEl: tile, delay: 320});
        list.append(tile);
      } else {
        const row = document.createElement("div");
        row.className = `card-browser-row${isSelectedHere ? " is-active" : ""}`;
        row.dataset.cardId = String(card.id);

        const ico = createCardIconEl(card);
        const info = document.createElement("div");
        info.className = "card-browser-info";
        const headLine = document.createElement("div");
        headLine.className = "card-browser-name-line";
        const name = document.createElement("strong");
        name.className = "card-option-name";
        name.textContent = card.name;
        headLine.append(name);
        if (openCombos.length) {
          const tag = document.createElement("span");
          tag.className = "gear-mini-chip is-ok";
          tag.textContent = openCombos[0].jobSetName || "套卡";
          headLine.append(tag);
        }
        const desc = document.createElement("span");
        desc.className = "card-option-desc";
        desc.textContent = card.desc?.replace(/\s+/g, " ").trim() || "無額外效果說明";
        info.append(headLine, desc);

        const btns = document.createElement("div");
        btns.className = "card-browser-btns";
        const insertBtn = document.createElement("button");
        insertBtn.type = "button";
        insertBtn.className = `btn btn-sm ${isSelectedHere ? "btn-primary" : "btn-outline"}`;
        insertBtn.textContent = isSelectedHere ? `✓ 槽${activeIndex + 1}` : `插槽${activeIndex + 1}`;
        insertBtn.title = `將 ${card.name} 插入插槽 ${activeIndex + 1}`;
        insertBtn.onclick = () => {
          hideItemHoverTooltip();
          applyCardToSocket(slot, activeIndex, card.id);
        };
        btns.append(insertBtn);
        if (maxSlots >= 2) {
          const allBtn = document.createElement("button");
          allBtn.type = "button";
          allBtn.className = "btn btn-ghost btn-sm";
          allBtn.textContent = "全插";
          allBtn.title = `將全部 ${maxSlots} 個插槽都插入 ${card.name}`;
          allBtn.onclick = () => {
            hideItemHoverTooltip();
            applyCardToSocket(slot, activeIndex, card.id, {fillAll: true});
          };
          btns.append(allBtn);
        }
        row.append(ico, info, btns);
        attachItemHoverTooltip(info, () => ({card}), {placement: "outside-editor", anchorEl: row, delay: 360});
        list.append(row);
      }
    }
  }
  host.replaceChildren(list);
  return matching.length;
}

function renderSlotCardPickers(slot, entry, def) {
  const maxSlots = def.cardSlots;
  const currentCards = Array.from({length: maxSlots}, (_, idx) => entry?.cards?.[idx] ?? 0);
  const counts = getEquippedItemCounts();
  const filledCount = currentCards.filter(Boolean).length;
  const countEl = $("slot-card-count");
  if (countEl) countEl.textContent = `${maxSlots} 個插槽 · ${filledCount} 已插卡`;

  // Auto-select first empty socket when switching slots
  if (cardPickerUi.slot !== slot || cardPickerUi.index == null || cardPickerUi.index >= maxSlots) {
    const firstEmpty = currentCards.findIndex(c => !c);
    cardPickerUi = {slot, index: firstEmpty >= 0 ? firstEmpty : 0, term: ""};
  }
  const activeIdx = cardPickerUi.index;

  const frag = document.createDocumentFragment();

  // 1. Horizontal interactive socket strip (click socket to target, click × to clear)
  const strip = document.createElement("div");
  strip.className = "card-socket-strip";
  currentCards.forEach((selectedCardId, idx) => {
    const chosenCard = selectedCardId ? cardMap.get(selectedCardId) : null;
    const isActive = idx === activeIdx;
    const pill = document.createElement("div");
    pill.className = `card-socket-pill${isActive ? " is-active" : ""}${chosenCard ? " is-filled" : ""}`;
    pill.dataset.cardIndex = String(idx);

    const pickArea = document.createElement("button");
    pickArea.type = "button";
    pickArea.className = "card-socket-pick";
    pickArea.setAttribute("aria-pressed", String(isActive));
    const idxTag = document.createElement("span");
    idxTag.className = "card-socket-idx";
    idxTag.textContent = `槽${idx + 1}`;
    const nameTxt = document.createElement("span");
    nameTxt.className = "card-socket-name";
    nameTxt.textContent = chosenCard ? chosenCard.name.replace(/卡片$/, "") : "＋ 空插槽";
    pickArea.append(idxTag, nameTxt);
    pickArea.onclick = () => {
      cardPickerUi = {slot, index: idx, term: cardPickerUi.term || ""};
      renderSlotCardPickers(slot, entry, def);
    };
    pill.append(pickArea);

    if (chosenCard) {
      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "card-socket-rm";
      rm.textContent = "×";
      rm.title = `移除插槽 ${idx + 1} 的 ${chosenCard.name}`;
      rm.setAttribute("aria-label", `移除插槽 ${idx + 1} 的 ${chosenCard.name}`);
      rm.onclick = e => {
        e.stopPropagation();
        hideItemHoverTooltip();
        applyCardToSocket(slot, idx, 0);
      };
      pill.append(rm);
      attachItemHoverTooltip(pickArea, () => ({card: chosenCard}), {placement: "below", anchorEl: pill, delay: 240});
    }
    strip.append(pill);
  });

  if (filledCount > 0) {
    const clearAll = document.createElement("button");
    clearAll.type = "button";
    clearAll.className = "btn btn-ghost btn-sm card-socket-clear-all";
    clearAll.textContent = "清空插槽";
    clearAll.onclick = () => {
      setSlotOverride(slot, {itemId: entry.itemId, refine: entry.refine, cards: []}, {immediateMemory: true});
    };
    strip.append(clearAll);
  }
  frag.append(strip);

  // Active socket detail preview & combo notes
  const activeCardId = currentCards[activeIdx];
  const activeCard = activeCardId ? cardMap.get(activeCardId) : null;
  if (activeCard) {
    const curDetail = document.createElement("div");
    curDetail.className = "card-active-detail";
    const strong = document.createElement("strong");
    strong.textContent = `插槽 ${activeIdx + 1} 目前：${activeCard.name} — `;
    curDetail.append(strong, activeCard.desc?.replace(/\s+/g, " ").trim() || "無額外效果");
    frag.append(curDetail);
    const notes = cardComboNotes(activeCardId, counts);
    if (notes.length) frag.append(...notes);
  }

  // 2. Backpack-style compact Card Picker (single-row search + collapsible filter drawer + tile/list toggle)
  const pickerBar = document.createElement("div");
  pickerBar.className = "slot-picker-bar";

  const search = document.createElement("input");
  search.type = "search";
  search.placeholder = `搜尋插入「槽${activeIdx + 1}」的卡片或效果…`;
  search.value = cardPickerUi.term || "";
  search.setAttribute("aria-label", `搜尋插槽 ${activeIdx + 1} 的相容卡片`);

  const filterToggle = document.createElement("button");
  filterToggle.type = "button";
  filterToggle.className = "btn btn-outline btn-sm slot-filter-toggle";
  filterToggle.setAttribute("aria-expanded", String(cardFilterDrawerOpen));

  const modeBtn = document.createElement("button");
  modeBtn.type = "button";
  modeBtn.className = "btn btn-outline btn-sm slot-picker-mode-btn";

  pickerBar.append(search, filterToggle, modeBtn);

  // Collapsible filter drawer (category + card set filters live inside here!)
  const drawer = document.createElement("div");
  drawer.id = "slot-card-filter-drawer";
  drawer.className = "slot-filter-drawer";
  drawer.hidden = !cardFilterDrawerOpen;

  const drawerTop = document.createElement("div");
  drawerTop.className = "slot-filter-drawer-top";
  const drawerLbl = document.createElement("span");
  drawerLbl.className = "muted";
  drawerLbl.style.fontSize = "11.5px";
  drawerLbl.textContent = "卡片效果與套卡篩選";
  const resetFilterBtn = document.createElement("button");
  resetFilterBtn.type = "button";
  resetFilterBtn.className = "btn btn-ghost btn-sm";
  resetFilterBtn.textContent = "重設篩選";
  drawerTop.append(drawerLbl, resetFilterBtn);

  const catPills = document.createElement("div");
  catPills.className = "slot-quick-pills card-cat-pills";
  const CARD_CATS = [
    ["all", "全部"],
    ["race_ele", "增傷・種族屬性"],
    ["atk_crit", "ATK・暴擊"],
    ["matk", "MATK・詠唱"],
    ["stat_aspd", "攻速・素質"],
    ["def_hp", "減傷・HP"],
    ["combo", "套卡"],
  ];

  const setFilterBar = document.createElement("div");
  setFilterBar.id = "slot-card-set-filter";
  setFilterBar.className = "card-set-filter";

  drawer.append(drawerTop, catPills, setFilterBar);

  const metaRow = document.createElement("div");
  metaRow.className = "slot-picker-meta";
  const countBadge = document.createElement("span");
  countBadge.className = "muted";
  const targetBadge = document.createElement("span");
  targetBadge.className = "muted";
  targetBadge.innerHTML = `點擊卡片插入 <strong>槽 ${activeIdx + 1}</strong>`;
  metaRow.append(countBadge, targetBadge);

  const optionsHost = document.createElement("div");
  optionsHost.className = "card-picker-options-host";

  const syncCardFilterToggle = () => {
    const activeCount = (cardBrowserCategory !== "all" ? 1 : 0) + (slotCardSetFilter !== "all" ? 1 : 0);
    filterToggle.textContent = activeCount > 0 ? `篩選 (${activeCount}) ▾` : "篩選 ▾";
    filterToggle.classList.toggle("is-has-filter", activeCount > 0);
    filterToggle.setAttribute("aria-expanded", String(!drawer.hidden));
  };

  const syncCardModeBtn = () => {
    const isGrid = cardPickerViewMode === "grid";
    modeBtn.textContent = isGrid ? "☰" : "▦";
    modeBtn.title = isGrid ? "切換為詳細清單檢視" : "切換為背包圖格檢視";
    modeBtn.setAttribute("aria-label", modeBtn.title);
  };

  const updateOptions = () => {
    const count = renderCardPickerOptions(optionsHost, slot, def, activeIdx, maxSlots);
    countBadge.textContent = `共 ${count} 張相容卡片`;
    syncCardFilterToggle();
    syncCardModeBtn();
  };

  for (const [catId, catLabel] of CARD_CATS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `pill${cardBrowserCategory === catId ? " is-active" : ""}`;
    b.textContent = catLabel;
    b.onclick = () => {
      cardBrowserCategory = catId;
      catPills.querySelectorAll(".pill").forEach((el, i) => el.classList.toggle("is-active", CARD_CATS[i][0] === catId));
      updateOptions();
    };
    catPills.append(b);
  }

  filterToggle.onclick = () => {
    cardFilterDrawerOpen = drawer.hidden;
    drawer.hidden = !cardFilterDrawerOpen;
    syncCardFilterToggle();
  };

  modeBtn.onclick = () => {
    cardPickerViewMode = cardPickerViewMode === "grid" ? "list" : "grid";
    try { localStorage.setItem("ro-idle-studio-card-picker-mode-v1", cardPickerViewMode); } catch {}
    updateOptions();
  };

  resetFilterBtn.onclick = () => {
    cardBrowserCategory = "all";
    slotCardSetFilter = "all";
    cardPickerUi.term = "";
    search.value = "";
    catPills.querySelectorAll(".pill").forEach((el, i) => el.classList.toggle("is-active", i === 0));
    renderSlotCardSetFilter(slot, def);
    updateOptions();
  };

  search.oninput = () => {
    cardPickerUi.term = search.value;
    updateOptions();
  };

  frag.append(pickerBar, drawer, metaRow, optionsHost);
  $("slot-cards-list").replaceChildren(frag);
  // Populate the set filter bar inside the newly mounted drawer
  renderSlotCardSetFilter(slot, def);
  updateOptions();
}

function initEquipmentEditor(catalog, keepOverrides = false) {
  equipCatalog = catalog;
  if (!keepOverrides) {
    equipOverrides = {};
    selectedSlot = null;
  }
  itemMap = new Map(catalog.items.map(item => [item.id, item]));
  cardMap = new Map(catalog.cards.map(card => [card.id, card]));
  const validSlotIds = new Set(catalog.slots.map(s => s.id));
  let pruned = false;
  for (const s of [...pinnedSlots]) {
    if (!validSlotIds.has(s)) {
      pinnedSlots.delete(s);
      pruned = true;
    }
  }
  if (pruned) savePinnedSlots();
  renderGearGrid();
  if (selectedSlot) renderSlotEditor(selectedSlot, {preserveSearch: true});
  else $("slot-editor").hidden = true;
  renderDpsQuickGear();
  renderGearLoadoutsBars();
}

function getQuickGearSlotState(slot) {
  let state = quickGearUiState.get(slot);
  if (!state) {
    state = {itemSearch: "", equippableOnly: true, cardSearch: "", cardSetFilter: "all", expanded: false};
    quickGearUiState.set(slot, state);
  }
  return state;
}

function openDpsSlotEditor(slotId, view = "equipment") {
  if (!equipCatalog || !slotId) return;
  hideItemHoverTooltip();
  if (selectedSlot === slotId && !$("slot-editor").hidden && view === "equipment") {
    closeSlotEditor();
    renderDpsGearStrip();
    return;
  }
  selectedSlot = slotId;
  mountSlotEditorForTab("simulate");
  renderSlotEditor(slotId, {preserveSearch: false});
  if (view === "cards") setSlotView("cards");
  renderDpsGearStrip();
  $("dps-inline-slot-editor-host")?.scrollIntoView({behavior: "smooth", block: "nearest"});
}

function renderDpsGearStrip() {
  const strip = $("dps-gear-strip");
  if (!strip || !equipCatalog) return;
  const blocked = computeBlockedSlots();
  const slotById = new Map(equipCatalog.slots.map(s => [s.id, s]));
  const ordered = GEAR_DISPLAY_ORDER.map(id => slotById.get(id)).filter(Boolean);
  for (const s of equipCatalog.slots) {
    if (!ordered.some(x => x.id === s.id)) ordered.push(s);
  }
  const frag = document.createDocumentFragment();
  for (const slot of ordered) {
    const entry = effectiveSlotEntry(slot.id);
    const def = entry ? itemMap.get(entry.itemId) : null;
    const isSelected = activeTab === "simulate" && selectedSlot === slot.id && !$("slot-editor")?.hidden;
    const isModified = Object.hasOwn(equipOverrides, slot.id);
    const blockedBy = blocked.get(slot.id);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `dps-gear-slot-btn${def ? "" : " is-empty"}${isSelected ? " is-selected" : ""}${isModified ? " is-modified" : ""}${blockedBy && !def ? " is-blocked" : ""}`;
    btn.dataset.dpsSlot = slot.id;
    btn.setAttribute("aria-pressed", String(isSelected));
    btn.append(createGearSlotIcon(slot.id, def, slot.name));

    const text = document.createElement("div");
    text.className = "dps-gear-slot-text";
    const top = document.createElement("div");
    top.className = "dps-gear-slot-top";
    const labelSpan = document.createElement("span");
    labelSpan.textContent = slot.name;
    top.append(labelSpan);

    const maxS = def?.cardSlots ?? 0;
    if (maxS > 0) {
      const filled = (entry?.cards ?? []).filter(Boolean).length;
      const dot = document.createElement("span");
      dot.className = `dps-gear-slot-card-dot${filled ? "" : " is-empty-slot"}`;
      dot.textContent = `${filled}/${maxS}卡`;
      top.append(dot);
    }

    const nameEl = document.createElement("div");
    nameEl.className = "dps-gear-slot-name";
    if (def) {
      const refStr = entry.refine > 0 ? `+${entry.refine} ` : "";
      nameEl.textContent = `${refStr}${def.name}`;
    } else if (blockedBy) {
      nameEl.textContent = "已封鎖";
    } else {
      nameEl.textContent = "未裝備";
    }
    text.append(top, nameEl);
    btn.append(text);

    if (def) {
      attachItemHoverTooltip(btn, () => ({def, entry, slotId: slot.id, slotName: slot.name}), {placement: "below", delay: 280});
    }
    btn.onclick = () => openDpsSlotEditor(slot.id, "equipment");
    frag.append(btn);
  }
  strip.replaceChildren(frag);
}

function renderDpsWeaponBar() {
  const bar = $("dps-weapon-bar");
  if (!bar || !equipCatalog) return;
  const wEntry = effectiveSlotEntry("weapon");
  const wDef = wEntry ? itemMap.get(wEntry.itemId) : null;
  const sEntry = effectiveSlotEntry("shield");
  const sDef = sEntry ? itemMap.get(sEntry.itemId) : null;

  const makeEquipBadge = (slotId, label, entry, def) => {
    const chip = document.createElement("div");
    chip.className = `dps-weapon-chip is-clickable${def ? "" : " is-empty"}`;
    chip.tabIndex = 0;
    chip.setAttribute("role", "button");
    chip.append(createGearSlotIcon(slotId, def, label));
    const body = document.createElement("div");
    body.className = "dps-weapon-chip-body";
    const line1 = document.createElement("div");
    line1.className = "dps-weapon-chip-title";
    const slotTag = document.createElement("span");
    slotTag.className = "dps-weapon-slot-tag";
    slotTag.textContent = label;
    const name = document.createElement("strong");
    if (def) {
      const refStr = entry.refine > 0 ? `+${entry.refine} ` : "";
      const sockStr = def.cardSlots > 0 ? ` [${def.cardSlots}]` : "";
      name.textContent = `${refStr}${def.name}${sockStr}`;
    } else {
      name.textContent = "未裝備（空手）";
    }
    line1.append(slotTag, name);

    const line2 = document.createElement("div");
    line2.className = "dps-weapon-chip-meta";
    if (def) {
      const parts = [];
      if (def.weaponType) parts.push(weaponTypeLabel[def.weaponType] ?? def.weaponType);
      if (def.weaponLevel) parts.push(`Lv.${def.weaponLevel}武`);
      if (def.atk) parts.push(`ATK ${def.atk}`);
      if (def.def) parts.push(`DEF ${def.def}`);
      const cText = formatCardNamesCompact(entry.cards);
      if (cText) parts.push(`卡：${cText}`);
      else if (def.cardSlots > 0) parts.push(`${def.cardSlots} 空洞`);
      line2.textContent = `${parts.join(" · ")}（移上檢視 · 點擊調整）`;
      attachItemHoverTooltip(chip, () => ({def, entry, slotId, slotName: label}), {placement: "below", delay: 150, always: true});
    } else {
      line2.textContent = "點擊直接在此頁選擇武器";
    }
    body.append(line1, line2);
    chip.append(body);
    chip.onclick = () => openDpsSlotEditor(slotId, "equipment");
    chip.onkeydown = e => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openDpsSlotEditor(slotId, "equipment");
      }
    };
    return chip;
  };

  const frag = document.createDocumentFragment();
  frag.append(makeEquipBadge("weapon", "武器", wEntry, wDef));
  if (sDef) {
    const sLabel = sDef.weaponType ? "左手武器" : "盾牌";
    frag.append(makeEquipBadge("shield", sLabel, sEntry, sDef));
  }

  const actions = document.createElement("div");
  actions.className = "dps-weapon-actions";
  const editWBtn = document.createElement("button");
  editWBtn.type = "button";
  editWBtn.className = "btn btn-outline btn-sm";
  editWBtn.textContent = "換武器";
  editWBtn.onclick = () => openDpsSlotEditor("weapon", "equipment");
  actions.append(editWBtn);
  if ((wDef?.cardSlots ?? 0) > 0) {
    const cardWBtn = document.createElement("button");
    cardWBtn.type = "button";
    cardWBtn.className = "btn btn-outline btn-sm";
    cardWBtn.textContent = "武器插卡";
    cardWBtn.onclick = () => openDpsSlotEditor("weapon", "cards");
    actions.append(cardWBtn);
  }
  const pinWBtn = document.createElement("button");
  pinWBtn.type = "button";
  pinWBtn.className = `btn btn-ghost btn-sm${pinnedSlots.has("weapon") ? " is-active" : ""}`;
  pinWBtn.textContent = pinnedSlots.has("weapon") ? "✓ 已釘選" : "＋ 釘選";
  pinWBtn.onclick = () => togglePinSlot("weapon");
  actions.append(pinWBtn);
  frag.append(actions);

  bar.replaceChildren(frag);
}

function renderDpsQuickGear() {
  renderDpsWeaponBar();
  renderDpsGearStrip();
  const grid = $("quick-gear-grid");
  const addSelect = $("quick-gear-add-slot");
  const clearBtn = $("quick-gear-clear");
  const simNowBtn = $("quick-gear-sim-now");
  const head = $("dps-quick-gear")?.querySelector(".quick-gear-head");
  if (!equipCatalog || !grid || !addSelect) return;

  const orderedPinned = equipCatalog.slots.filter(s => pinnedSlots.has(s.id));
  const unpinned = equipCatalog.slots.filter(s => !pinnedSlots.has(s.id));

  addSelect.replaceChildren(
    new Option(unpinned.length ? "＋ 釘選部位…" : "已全部釘選", ""),
    ...unpinned.map(s => new Option(`＋ ${s.name}`, s.id))
  );
  addSelect.value = "";
  addSelect.disabled = unpinned.length === 0;

  const hasPinned = orderedPinned.length > 0;
  clearBtn.hidden = !hasPinned;
  simNowBtn.hidden = !hasPinned;
  grid.hidden = !hasPinned;
  if (head) head.classList.toggle("has-items", hasPinned);
  $("quick-gear-hint").textContent = hasPinned
    ? `點選上方任一部位即可直接換裝／精煉／插卡；下方已釘選 ${orderedPinned.length} 個部位可快速切換記憶配裝。`
    : "點選下方任一部位即可直接在 DPS 頁更換裝備、調整精煉與插拔卡片，並即時重算 DPS。";

  if (!hasPinned) {
    grid.replaceChildren();
    return;
  }

  const blocked = computeBlockedSlots();
  grid.replaceChildren(...orderedPinned.map(({id: slot, name}) => {
    const entry = effectiveSlotEntry(slot);
    const def = entry ? itemMap.get(entry.itemId) : null;
    const isModified = Object.hasOwn(equipOverrides, slot);
    const blockedBy = blocked.get(slot);
    const uiState = getQuickGearSlotState(slot);

    const card = document.createElement("div");
    card.className = `quick-gear-card${isModified ? " is-modified" : ""}`;

    // Header
    const cardHead = document.createElement("div");
    cardHead.className = "quick-gear-card-head";
    const titleWrap = document.createElement("div");
    titleWrap.className = "quick-gear-slot-title";
    titleWrap.textContent = name;
    if (isModified) {
      const tag = document.createElement("span");
      tag.className = "gear-slot-tag";
      tag.textContent = "已改";
      titleWrap.append(tag);
    }

    const actions = document.createElement("div");
    actions.className = "quick-gear-card-actions";
    const toggleEditBtn = document.createElement("button");
    toggleEditBtn.type = "button";
    toggleEditBtn.className = `btn btn-outline btn-sm${uiState.expanded ? " btn-pinned" : ""}`;
    toggleEditBtn.textContent = uiState.expanded ? "收合細調" : "細調換裝";
    toggleEditBtn.onclick = () => {
      uiState.expanded = !uiState.expanded;
      renderDpsQuickGear();
    };

    const unequipBtn = document.createElement("button");
    unequipBtn.type = "button";
    unequipBtn.className = "btn btn-outline btn-sm";
    unequipBtn.textContent = "卸下";
    unequipBtn.disabled = !entry;
    unequipBtn.onclick = () => setSlotOverride(slot, {itemId: null});

    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "btn btn-outline btn-sm";
    resetBtn.textContent = "還原";
    resetBtn.disabled = !isModified;
    resetBtn.onclick = () => {
      delete equipOverrides[slot];
      renderGearGrid();
      if (selectedSlot) renderSlotEditor(selectedSlot, {preserveSearch: true});
      renderDpsQuickGear();
      renderGearLoadoutsBars();
      scheduleStats();
      scheduleAutoSim(120);
    };

    const unpinBtn = document.createElement("button");
    unpinBtn.type = "button";
    unpinBtn.className = "btn btn-ghost btn-sm";
    unpinBtn.textContent = "✕";
    unpinBtn.title = "取消釘選此部位";
    unpinBtn.setAttribute("aria-label", `取消釘選${name}`);
    unpinBtn.onclick = () => togglePinSlot(slot);

    actions.append(toggleEditBtn, unequipBtn, resetBtn, unpinBtn);
    cardHead.append(titleWrap, actions);

    // Current summary (with RO hover tooltip showing full item stats & card effects)
    const curLine = document.createElement("div");
    curLine.className = `quick-gear-current${def ? "" : " is-empty"}`;
    if (def) {
      curLine.textContent = formatGearEntryShort(entry) + (entry.broken ? "（損壞）" : "");
      attachItemHoverTooltip(curLine, () => ({def, entry, slotId: slot, slotName: name}), {placement: "below", delay: 220});
    } else if (blockedBy) {
      curLine.textContent = `（${blockedBy}）`;
    } else {
      curLine.textContent = "（無裝備）";
    }
    card.append(cardHead, curLine);

    // Always-visible one-click slot memory strip
    const memWrap = document.createElement("div");
    memWrap.className = "quick-gear-memory";
    const memories = getSlotMemoryEntries(slot);
    const curKey = gearPatchKey(entry);
    if (memories.length) {
      const memList = document.createElement("div");
      memList.className = "slot-memory-list";
      memList.append(...memories.map(m => buildSlotMemoryChip(slot, m, curKey)));
      memWrap.append(memList);
    }
    if (memories.filter(m => !m.isOriginal).length === 0) {
      const tip = document.createElement("span");
      tip.className = "quick-gear-mem-tip";
      tip.textContent = "點「細調換裝」更換裝備或插卡後會自動記憶於此供秒切";
      memWrap.append(tip);
    }
    card.append(memWrap);

    if (!uiState.expanded) {
      return card;
    }

    const editorBody = document.createElement("div");
    editorBody.className = "quick-gear-editor-body";

    // Owned bag quick apply
    const ownedMatches = equipCatalog.owned.filter(stack => {
      const sDef = itemMap.get(stack.itemId);
      return sDef && itemMatchesSlot(sDef, slot, true);
    });
    if (ownedMatches.length) {
      const ownedSel = document.createElement("select");
      ownedSel.setAttribute("aria-label", `${name}從背包套用`);
      ownedSel.replaceChildren(
        new Option("從背包快速套用（含精煉與卡片）…", ""),
        ...ownedMatches.map(stack => {
          const sDef = itemMap.get(stack.itemId);
          const ref = stack.refine ? `+${stack.refine} ` : "";
          const cNames = formatCardNamesCompact(stack.cards);
          return new Option(
            `${ref}${sDef.name}${sDef.cardSlots ? ` [${sDef.cardSlots}]` : ""}${cNames ? ` · ${cNames}` : ""}${stack.broken ? "（損壞）" : ""}`,
            String(stack.uid)
          );
        })
      );
      ownedSel.onchange = () => {
        if (!ownedSel.value) return;
        const uid = Number(ownedSel.value);
        const stack = equipCatalog.owned.find(it => it.uid === uid);
        ownedSel.value = "";
        if (!stack) return;
        setSlotOverride(slot, {itemId: stack.itemId, refine: stack.refine ?? 0, cards: [...(stack.cards ?? [])]}, {immediateMemory: true});
      };
      editorBody.append(ownedSel);
    }

    // Item search + equippable toggle + select
    const filterRow = document.createElement("div");
    filterRow.className = "quick-gear-row";
    const itemSearch = document.createElement("input");
    itemSearch.type = "search";
    itemSearch.placeholder = `搜尋${name}裝備名稱或 ID`;
    itemSearch.autocomplete = "off";
    itemSearch.value = uiState.itemSearch;

    const eqLabel = document.createElement("label");
    eqLabel.className = "check inline-check";
    const eqCheck = document.createElement("input");
    eqCheck.type = "checkbox";
    eqCheck.checked = uiState.equippableOnly;
    eqLabel.append(eqCheck, "可裝備");
    filterRow.append(itemSearch, eqLabel);

    const itemSelect = document.createElement("select");
    itemSelect.setAttribute("aria-label", `選擇${name}裝備`);

    const populateItemSelect = () => {
      const term = uiState.itemSearch.trim().normalize("NFKC").toLowerCase();
      const equippableOnly = uiState.equippableOnly;
      const latest = effectiveSlotEntry(slot);
      const candidates = equipCatalog.items.filter(item => {
        if (!itemMatchesSlot(item, slot, !equippableOnly)) return false;
        if (equippableOnly && !item.equippable && item.id !== latest?.itemId) return false;
        if (!term) return true;
        return `${item.name} ${item.id} ${item.desc}`.normalize("NFKC").toLowerCase().includes(term);
      });
      itemSelect.replaceChildren(
        new Option(`（無裝備／卸下 · 符合 ${candidates.length} 件）`, ""),
        ...candidates.map(item => {
          const brief = formatItemStatsBrief(item);
          return new Option(`${item.name}${brief ? ` · ${brief}` : ""}`, String(item.id));
        })
      );
      itemSelect.value = latest ? String(latest.itemId) : "";
    };
    populateItemSelect();

    itemSearch.oninput = () => {
      uiState.itemSearch = itemSearch.value;
      populateItemSelect();
    };
    eqCheck.onchange = () => {
      uiState.equippableOnly = eqCheck.checked;
      populateItemSelect();
    };
    itemSelect.onchange = () => {
      const val = itemSelect.value;
      if (!val) {
        setSlotOverride(slot, {itemId: null});
        return;
      }
      const itemId = Number(val);
      const nextDef = itemMap.get(itemId);
      const prev = effectiveSlotEntry(slot);
      const prevDef = prev ? itemMap.get(prev.itemId) : null;
      const sameCardType = prevDef && cardSlotTypeFor(slot, prevDef) === cardSlotTypeFor(slot, nextDef);
      const refine = nextDef?.refineable ? Math.min(10, prev?.refine ?? 0) : 0;
      const cards = sameCardType ? (prev?.cards ?? []).slice(0, nextDef?.cardSlots ?? 0) : [];
      setSlotOverride(slot, {itemId, refine, cards});
    };

    editorBody.append(filterRow, itemSelect);

    // Refine controls
    if (def && def.refineable) {
      const refRow = document.createElement("div");
      refRow.className = "quick-gear-refine";
      const refLbl = document.createElement("span");
      refLbl.className = "quick-gear-refine-label";
      refLbl.textContent = "精煉";
      const controls = document.createElement("div");
      controls.className = "refine-controls";
      const refine = Math.max(0, Math.min(10, entry?.refine ?? 0));
      const setQuickRefine = nextRef => {
        const latest = effectiveSlotEntry(slot);
        if (!latest) return;
        setSlotOverride(slot, {
          itemId: latest.itemId,
          refine: Math.max(0, Math.min(10, nextRef)),
          cards: [...(latest.cards ?? [])],
        });
      };
      const minusBtn = document.createElement("button");
      minusBtn.type = "button";
      minusBtn.className = "btn btn-outline";
      minusBtn.textContent = "−";
      minusBtn.disabled = refine <= 0;
      minusBtn.onclick = () => setQuickRefine(refine - 1);

      const refSel = document.createElement("select");
      refSel.replaceChildren(...Array.from({length: 11}, (_, i) => new Option(`+${i}`, String(i))));
      refSel.value = String(refine);
      refSel.onchange = () => setQuickRefine(Number(refSel.value));

      const plusBtn = document.createElement("button");
      plusBtn.type = "button";
      plusBtn.className = "btn btn-outline";
      plusBtn.textContent = "＋";
      plusBtn.disabled = refine >= 10;
      plusBtn.onclick = () => setQuickRefine(refine + 1);

      controls.append(minusBtn, refSel, plusBtn);
      refRow.append(refLbl, controls);
      editorBody.append(refRow);
    }

    // Card pickers
    const maxSlots = def?.cardSlots ?? 0;
    if (def && maxSlots > 0) {
      const cardsWrap = document.createElement("div");
      cardsWrap.className = "quick-gear-cards";
      const cardTools = document.createElement("div");
      cardTools.className = "quick-gear-row";
      const cardSearch = document.createElement("input");
      cardSearch.type = "search";
      cardSearch.placeholder = "篩選卡片（如：海葵、深淵、ATK）";
      cardSearch.autocomplete = "off";
      cardSearch.value = uiState.cardSearch;

      const setSel = document.createElement("select");
      setSel.className = "quick-gear-set-filter";
      setSel.setAttribute("aria-label", `${name}職業套卡篩選`);
      const qSlotType = cardSlotTypeFor(slot, def);
      const matchingJobSets = getMatchingJobCardSets();
      setSel.append(new Option("全部卡片", "all"));
      for (const c of matchingJobSets) {
        const cnt = c.items.filter(cid => cardMap.get(cid)?.slotType === qSlotType).length;
        setSel.append(new Option(`適用：${c.jobSetName}${cnt ? ` (${cnt})` : ""}`, c.id));
      }
      setSel.append(new Option("所有套卡", "any_card_set"));
      const grp = document.createElement("optgroup");
      grp.label = "各職業套卡";
      for (const c of JOB_CARD_SETS) {
        const cnt = c.items.filter(cid => cardMap.get(cid)?.slotType === qSlotType).length;
        grp.append(new Option(`${c.jobSetName}${cnt ? ` (${cnt})` : ""}`, c.id));
      }
      setSel.append(grp);
      setSel.value = uiState.cardSetFilter || "all";

      cardTools.append(cardSearch, setSel);

      if (maxSlots >= 2) {
        const fillBtn = document.createElement("button");
        fillBtn.type = "button";
        fillBtn.className = "btn btn-outline btn-sm";
        fillBtn.textContent = "全套槽 1";
        fillBtn.title = "將插槽 1 的卡片套用到所有插槽";
        fillBtn.onclick = () => {
          const latest = effectiveSlotEntry(slot);
          if (!latest) return;
          const firstCard = latest.cards?.[0] ?? 0;
          setSlotOverride(slot, {
            itemId: latest.itemId,
            refine: latest.refine,
            cards: firstCard ? Array(maxSlots).fill(firstCard) : [],
          });
        };
        cardTools.append(fillBtn);
      }

      const cardsGrid = document.createElement("div");
      cardsGrid.className = "quick-gear-cards-grid";

      const populateCardSelects = () => {
        const latest = effectiveSlotEntry(slot);
        const latestDef = latest ? itemMap.get(latest.itemId) : null;
        if (!latest || !latestDef || !latestDef.cardSlots) return;
        const slotType = cardSlotTypeFor(slot, latestDef);
        const term = uiState.cardSearch.trim().normalize("NFKC").toLowerCase();
        const currentCards = Array.from({length: latestDef.cardSlots}, (_, idx) => latest.cards?.[idx] ?? 0);
        const matchingCards = equipCatalog.cards.filter(c => {
          if (c.slotType !== slotType) return false;
          if (!cardMatchesSetFilter(c, uiState.cardSetFilter)) return false;
          if (!term) return true;
          return `${c.name} ${c.id} ${c.desc}`.normalize("NFKC").toLowerCase().includes(term);
        });

        cardsGrid.replaceChildren(...currentCards.map((selectedCardId, idx) => {
          const box = document.createElement("div");
          box.className = "quick-gear-card-slot";
          const lbl = document.createElement("label");
          lbl.textContent = `插槽 ${idx + 1}`;
          const sel = document.createElement("select");
          const opts = [new Option("（空插槽）", "")];
          if (selectedCardId && !matchingCards.some(c => c.id === selectedCardId)) {
            const curC = cardMap.get(selectedCardId);
            if (curC) opts.push(new Option(`${curC.name} · #${curC.id}`, String(curC.id)));
          }
          for (const c of matchingCards) {
            const brief = c.desc ? ` — ${c.desc.replace(/\s+/g, " ").slice(0, 28)}` : "";
            opts.push(new Option(`${c.name}${brief}`, String(c.id)));
          }
          sel.replaceChildren(...opts);
          sel.value = selectedCardId ? String(selectedCardId) : "";
          sel.onchange = () => {
            const nextCards = [...currentCards];
            nextCards[idx] = sel.value ? Number(sel.value) : 0;
            const cur = effectiveSlotEntry(slot);
            if (!cur) return;
            setSlotOverride(slot, {
              itemId: cur.itemId,
              refine: cur.refine,
              cards: nextCards.filter(Boolean),
            });
          };
          box.append(lbl, sel);
          return box;
        }));
      };
      populateCardSelects();

      cardSearch.oninput = () => {
        uiState.cardSearch = cardSearch.value;
        populateCardSelects();
      };
      setSel.onchange = () => {
        uiState.cardSetFilter = setSel.value || "all";
        populateCardSelects();
      };

      cardsWrap.append(cardTools, cardsGrid);
      editorBody.append(cardsWrap);
    }

    // Inline set bonus descriptions for this slot's item & socketed cards
    const slotItemIds = new Set();
    if (entry?.itemId) slotItemIds.add(entry.itemId);
    for (const cid of (entry?.cards ?? []).filter(Boolean)) slotItemIds.add(cid);
    const relatedCombos = [];
    const seenComboIds = new Set();
    for (const id of slotItemIds) {
      for (const c of (COMBOS_BY_ITEM_ID.get(id) ?? [])) {
        if (!seenComboIds.has(c.id)) {
          seenComboIds.add(c.id);
          relatedCombos.push(c);
        }
      }
    }
    if (relatedCombos.length) {
      const counts = getEquippedItemCounts();
      const hasAnyActive = relatedCombos.some(c => evaluateCombo(c, counts).active);
      const comboBox = document.createElement("div");
      comboBox.className = `quick-gear-combo-box${hasAnyActive ? " is-active" : ""}`;
      for (const c of relatedCombos) {
        const ev = evaluateCombo(c, counts);
        const line = document.createElement("div");
        const st = document.createElement("strong");
        st.textContent = `${getComboTitle(c)}（${ev.active ? "已發動" : `${ev.ownedCount}/${ev.totalCount}`}）：`;
        line.append(st, c.desc);
        comboBox.append(line);
      }
      editorBody.append(comboBox);
    }

    card.append(editorBody);
    return card;
  }));
}

// =========================================================================
// TAB 4: Buffs & Monster Statuses
// =========================================================================

function buffCategoryOf(def) {
  if (def.id === "PA_GOSPEL" || def.id.startsWith("nativeInc") || def.id === "nativeScResist") return "gospel";
  if (def.stats) return "song";
  if (ELEMENT_BUFF_IDS.has(def.id)) return "element";
  if (ITEM_BUFF_PREFIXES.some(p => def.id.startsWith(p))) return "item";
  return "skill";
}

function clampEffectParamInput(input, {commit = false} = {}) {
  if (!input) return {value: 0, clampedMax: false, clampedMin: false, max: NaN, min: NaN};
  if (input.tagName === "SELECT") {
    return {value: String(input.value ?? ""), clampedMax: false, clampedMin: false, max: NaN, min: NaN};
  }
  const min = input.min !== "" ? Number(input.min) : -Infinity;
  const max = input.max !== "" ? Number(input.max) : Infinity;
  const fallback = Number.isFinite(Number(input.dataset.default)) ? Number(input.dataset.default) : (Number.isFinite(min) ? min : 0);
  const raw = String(input.value ?? "").trim();
  if (raw === "") {
    if (commit) input.value = String(fallback);
    return {value: fallback, clampedMax: false, clampedMin: false, max, min};
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    if (commit) input.value = String(fallback);
    return {value: fallback, clampedMax: false, clampedMin: false, max, min};
  }
  const allowDecimal = Boolean(input.step && input.step !== "any" && Number(input.step) > 0 && !Number.isInteger(Number(input.step)));
  let val = allowDecimal ? Math.round(num * 10) / 10 : Math.trunc(num);
  let clampedMax = false;
  let clampedMin = false;
  if (Number.isFinite(max) && val > max) {
    val = max;
    clampedMax = true;
  }
  if (Number.isFinite(min) && val < min) {
    val = min;
    clampedMin = true;
  }
  if (clampedMax || (commit && (clampedMin || (!allowDecimal && String(val) !== raw)))) {
    input.value = String(val);
  }
  return {value: val, clampedMax, clampedMin, max, min};
}

function numberField(text, name, initial, min, max) {
  const label = document.createElement("label");
  label.textContent = text;
  const input = document.createElement("input");
  input.type = "number";
  input.dataset.parameter = name;
  input.dataset.default = String(initial);
  input.min = String(min);
  input.max = String(max);
  input.value = String(initial);
  input.required = true;
  label.append(input);
  return label;
}

function buffSourceGroupOf(def) {
  const cat = buffCategoryOf(def);
  if (cat === "item") return "self";
  if (cat === "song" || cat === "gospel" || isSpiritBuffId(def.id)) return "party";
  const jobDef = jobMap.get(snapshot?.character?.job);
  if (jobDef?.skillTree?.some(s => s.id === def.id)) return "self";
  return "party";
}

function getBuffRestriction(buffId, character = snapshot?.character) {
  if (character && !isSpiritUsableByCharacter(buffId, character)) {
    const jobName = jobMap.get(character.job)?.name ?? character.job ?? "目前職業";
    return {
      restricted: true,
      reason: `目前職業（${jobName}）無法套用此靈魂技能`,
      shortReason: "職業靈魂不符",
      ruleSummary: "僅對應職業可使用此靈魂效果",
    };
  }
  const rule = ITEM_BUFF_RESTRICTIONS[buffId];
  if (!rule || !character) {
    return {restricted: false, reason: "", shortReason: "", ruleSummary: rule?.ruleSummary ?? ""};
  }
  const jobId = character.job;
  const baseLv = Number(character.baseLv ?? 99);
  const jobAllowed = !rule.useJobs || rule.useJobs.has(jobId);
  const levelAllowed = !rule.useLevel || baseLv >= rule.useLevel;
  if (jobAllowed && levelAllowed) {
    return {restricted: false, reason: "", shortReason: "", ruleSummary: rule.ruleSummary};
  }
  const jobName = jobMap.get(jobId)?.name ?? jobId ?? "目前職業";
  let reason = "";
  let shortReason = "";
  if (!jobAllowed && !levelAllowed) {
    reason = `目前職業（${jobName}）無法使用，且需 Base Lv.${rule.useLevel} 以上（目前 Lv.${baseLv}）`;
    shortReason = `職業／Lv.${rule.useLevel} 限制`;
  } else if (!jobAllowed) {
    reason = `目前職業（${jobName}）無法使用`;
    shortReason = "職業限制";
  } else {
    reason = `需要 Base Lv.${rule.useLevel} 以上（目前 Lv.${baseLv}）`;
    shortReason = `需 Lv.${rule.useLevel}`;
  }
  return {restricted: true, reason, shortReason, ruleSummary: rule.ruleSummary};
}

function refreshBuffEligibility() {
  const host = $("extra-buffs");
  if (!host) return [];
  const pruned = [];
  for (const row of host.querySelectorAll(".effect-row")) {
    const info = getBuffRestriction(row.dataset.effect);
    const cb = row.querySelector(".effect-toggle");
    if (cb) {
      if (info.restricted && cb.checked) {
        cb.checked = false;
        pruned.push(row.dataset.name || row.dataset.effect);
      }
      cb.disabled = info.restricted;
      cb.title = info.restricted ? `${info.reason}（${info.ruleSummary}）` : "";
    }
    updateBuffCard(row);
  }
  if (selectedBuffId && getBuffRow()) {
    updateBuffDetailSummary();
    updateBuffDetailState();
  }
  updateBuffSelectionUi();
  updateBuffTabBadge();
  return pruned;
}

function refreshBuffSourceGroups() {
  const host = $("extra-buffs");
  if (!host || !scenario?.buffs) return;
  const defById = new Map(scenario.buffs.map(d => [d.id, d]));
  for (const row of host.querySelectorAll(".effect-row")) {
    const def = defById.get(row.dataset.effect);
    if (def) {
      const grp = buffSourceGroupOf(def);
      row.dataset.sourceGroup = grp;
      if (row._buffCardSource) row._buffCardSource.textContent = grp === "self" ? "自放" : "隊友放";
    }
  }
  refreshBuffEligibility();
  filterEffects("buff");
}

function effectRow(definition, isBuff = false) {
  const row = document.createElement("div");
  row.className = isBuff ? "effect-row buff-card" : "effect-row";
  row.dataset.effect = definition.id;
  row.dataset.name = definition.name;
  if (definition.group) row.dataset.group = definition.group;
  if (isBuff) {
    row.dataset.category = buffCategoryOf(definition);
    row.dataset.sourceGroup = buffSourceGroupOf(definition);
  }

  const label = document.createElement("label");
  label.className = "check";
  const select = document.createElement("input");
  select.type = "checkbox";
  select.className = "effect-toggle";
  if (isBuff) {
    select.setAttribute("aria-label", `啟用 ${definition.name}`);
    label.classList.add("buff-card-toggle");
  }
  const activeTag = document.createElement("span");
  activeTag.className = "effect-active-tag";
  activeTag.hidden = true;
  if (isBuff) {
    label.append(select);
    const open = document.createElement("button");
    open.type = "button";
    open.className = "buff-card-select";
    open.setAttribute("aria-label", `設定 ${definition.name}`);
    open.setAttribute("aria-pressed", "false");

    const copy = document.createElement("span");
    copy.className = "buff-card-copy";
    const title = document.createElement("span");
    title.className = "buff-card-name";
    title.textContent = definition.name;
    const meta = document.createElement("span");
    meta.className = "buff-card-meta";
    const source = document.createElement("span");
    source.className = "buff-card-source";
    source.textContent = buffSourceGroupOf(definition) === "self" ? "自放" : "隊友放";
    const state = document.createElement("span");
    state.className = "buff-card-state";
    const duration = document.createElement("span");
    duration.className = "buff-card-duration";
    meta.append(source, state, duration, activeTag);
    copy.append(title, meta);
    const arrow = document.createElement("span");
    arrow.className = "buff-card-arrow";
    arrow.setAttribute("aria-hidden", "true");
    arrow.textContent = "設定 ›";
    open.append(copy, arrow);
    open.onclick = () => selectBuffRow(row, {focusMobile: true});
    row._buffCardSource = source;
    row._buffCardState = state;
    row._buffCardDuration = duration;
    row._buffCardButton = open;
    row.append(label, open);
  } else {
    label.append(select, definition.name, activeTag);
  }

  const settings = document.createElement("fieldset");
  settings.className = "effect-parameters";
  settings.hidden = settings.disabled = true;
  if (isBuff) settings.dataset.buffId = definition.id;
  settings.append(
    numberField("等級", "level", definition.max, 1, definition.max),
    numberField("持續（秒）", "seconds", definition.defaultSeconds ?? 0, 0, 120)
  );
  if (definition.maxCasters) {
    settings.append(numberField("施法者人數", "casterCount", 1, 1, definition.maxCasters));
  }
  if (definition.stats?.length) {
    const prefix = definition.statLabelPrefix ?? "演奏者";
    const initial = definition.statDefault ?? 90;
    const minStat = definition.statMin ?? 0;
    const maxStat = definition.statMax ?? 999;
    for (const stat of definition.stats) {
      settings.append(numberField(`${prefix} ${stat.toUpperCase()}`, stat, initial, minStat, maxStat));
    }
    if (definition.lessonName) {
      settings.append(numberField(definition.lessonName, "lesson", 10, 0, 10));
    }
  }
  if (definition.aeternaModes?.length) {
    const modeLabel = document.createElement("label");
    modeLabel.textContent = "天怒模式";
    const modeSel = document.createElement("select");
    modeSel.dataset.parameter = "aeternaMode";
    for (const opt of definition.aeternaModes) {
      modeSel.append(new Option(opt.label, opt.value));
    }
    modeSel.value = definition.aeternaDefaultMode ?? "every";
    modeLabel.append(modeSel);

    const intervalLabel = numberField("補放間隔（秒）", "aeternaInterval", definition.aeternaDefaultInterval ?? 3, 0.5, 60);
    const intervalInput = intervalLabel.querySelector("input");
    intervalInput.step = "0.5";
    const syncAeternaFields = () => {
      const isInterval = modeSel.value === "interval";
      intervalLabel.hidden = !isInterval;
      intervalInput.disabled = settings.disabled || !isInterval;
    };
    modeSel.addEventListener("change", () => {
      syncAeternaFields();
      updateMonsterStatusSummary();
    });
    settings.append(modeLabel, intervalLabel);
    row._syncAeternaFields = syncAeternaFields;
    syncAeternaFields();
  }
  if (definition.hint) {
    const hint = document.createElement("p");
    hint.className = "effect-hint";
    hint.textContent = definition.hint;
    settings.append(hint);
  }
  row._effectSettings = settings;
  row._buffDefinition = definition;
  if (!isBuff) row.append(label, settings);
  select.onchange = () => {
    if (isBuff) {
      const restriction = getBuffRestriction(definition.id);
      if (restriction.restricted && select.checked) {
        select.checked = false;
        updateBuffCard(row);
        if (row.dataset.effect === selectedBuffId) updateBuffDetailState();
        return;
      }
      if (select.checked) {
        // An explicit manual selection can replace a snapshot effect.
        for (const box of $("active-buffs").querySelectorAll("input:checked")) {
          const active = scenario.active[Number(box.value)];
          if (active && (active.id === definition.id || (definition.group && definition.group === active.group))) {
            box.checked = false;
          }
        }
        syncActiveBuffControls();
      }
      updateBuffCard(row);
      if (row.dataset.effect === selectedBuffId) updateBuffDetailState();
      filterEffects("buff");
      scheduleStats();
      scheduleSaveDpsSettings();
      scheduleAutoSim(160);
    } else {
      settings.hidden = settings.disabled = !select.checked;
      row._syncAeternaFields?.();
      filterEffects("status");
    }
    updateBuffTabBadge();
  };
  if (isBuff) updateBuffCard(row);
  return row;
}

const effectLists = {buff: "extra-buffs", status: "monster-statuses"};

function getVisibleScenarioBuffs() {
  if (!scenario?.buffs) return [];
  return scenario.buffs.filter(def => isSpiritUsableByCharacter(def.id, snapshot?.character));
}

function renderBuffGroups() {
  const host = $("extra-buffs");
  if (!host || !scenario?.buffs) return;
  const visibleDefs = getVisibleScenarioBuffs();
  const grouped = new Map(BUFF_CATEGORY_META.map(meta => [meta.id, []]));
  for (const def of visibleDefs) {
    const cat = buffCategoryOf(def);
    if (!grouped.has(cat)) grouped.set(cat, []);
    grouped.get(cat).push(def);
  }
  const sections = [];
  for (const meta of BUFF_CATEGORY_META) {
    const defs = grouped.get(meta.id) ?? [];
    if (!defs.length) continue;
    const section = document.createElement("details");
    section.className = "buff-group";
    section.dataset.category = meta.id;
    // Desktop shows every category; mobile starts with the first open so the
    // page stays scannable and each category is one tap away.
    section.open = window.matchMedia("(min-width: 960px)").matches || sections.length === 0;
    const summary = document.createElement("summary");
    const chevron = document.createElement("span");
    chevron.className = "buff-group-chevron";
    chevron.setAttribute("aria-hidden", "true");
    chevron.textContent = "▶";
    const title = document.createElement("span");
    title.className = "buff-group-title";
    title.textContent = meta.label;
    const desc = document.createElement("span");
    desc.className = "buff-group-desc";
    desc.textContent = meta.desc;
    const stats = document.createElement("span");
    stats.className = "buff-group-stats";
    const count = document.createElement("span");
    count.className = "buff-group-count";
    count.textContent = `共 ${defs.length} 項`;
    const picked = document.createElement("span");
    picked.className = "buff-group-picked";
    picked.textContent = "已選 0";
    picked.hidden = true;
    stats.append(count, picked);
    summary.append(chevron, title, desc, stats);
    const body = document.createElement("div");
    body.className = "buff-group-body";
    body.append(...defs.map(def => {
      const row = effectRow(def, true);
      // Grouping is visual only; keep the engine's original buff order when
      // reading the selection back for simulation.
      row.dataset.buffOrder = String(scenario.buffs.indexOf(def));
      return row;
    }));
    section.append(summary, body);
    sections.push(section);
  }
  host.replaceChildren(...sections);
}

function buffSettingsFor(row) {
  return row?._effectSettings ?? row?.querySelector(".effect-parameters") ?? null;
}

function updateBuffCard(row) {
  if (!row) return;
  const restriction = getBuffRestriction(row.dataset.effect);
  const checkbox = row.querySelector(".effect-toggle");
  if (checkbox) {
    if (restriction.restricted && checkbox.checked) checkbox.checked = false;
    checkbox.disabled = restriction.restricted;
    checkbox.title = restriction.restricted ? `${restriction.reason}（${restriction.ruleSummary}）` : "";
  }
  const enabled = Boolean(checkbox?.checked) && !restriction.restricted;
  const button = row._buffCardButton;
  row.classList.toggle("is-selected", row.dataset.effect === selectedBuffId);
  row.classList.toggle("is-restricted", restriction.restricted);
  if (button) button.setAttribute("aria-pressed", String(row.dataset.effect === selectedBuffId));
  if (row._buffCardState) {
    row._buffCardState.textContent = restriction.restricted ? "不可用" : (enabled ? "已啟用" : "停用");
  }
  const secondsInput = buffSettingsFor(row)?.querySelector('[data-parameter="seconds"]');
  if (row._buffCardDuration) {
    if (restriction.restricted) {
      row._buffCardDuration.textContent = restriction.shortReason;
    } else {
      const secondsValue = Number(secondsInput?.value ?? 0);
      row._buffCardDuration.textContent = secondsValue > 0 ? `${secondsValue} 秒` : "常駐";
    }
  }
}

function getBuffRow(id = selectedBuffId) {
  return [...$("extra-buffs").querySelectorAll(".effect-row")].find(row => row.dataset.effect === id) ?? null;
}

function updateBuffDetailState() {
  const row = getBuffRow();
  const checkbox = row?.querySelector(".effect-toggle");
  if (!checkbox) return;
  const restriction = getBuffRestriction(row.dataset.effect);
  if (restriction.restricted && checkbox.checked) checkbox.checked = false;
  const enabled = checkbox.checked && !restriction.restricted;
  const state = $("buff-detail-state");
  state.textContent = restriction.restricted ? "不符限制" : (enabled ? "已啟用" : "停用");
  state.classList.toggle("is-enabled", enabled);
  state.classList.toggle("is-restricted", restriction.restricted);
  const settings = buffSettingsFor(row);
  if (settings) settings.disabled = !enabled;
  const disableBtn = $("buff-detail-disable");
  disableBtn.hidden = !enabled;
  disableBtn.textContent = "停用此 Buff";
  const applyBtn = $("buff-detail-apply");
  applyBtn.disabled = restriction.restricted;
  applyBtn.textContent = restriction.restricted ? "目前角色不可使用" : (enabled ? "套用參數" : "啟用並套用");
  const statusEl = $("buff-detail-save-status");
  statusEl.classList.toggle("is-restricted", restriction.restricted);
  statusEl.textContent = restriction.restricted
    ? `無法啟用：${restriction.reason}（${restriction.ruleSummary}）。`
    : enabled
      ? "參數修改會即時儲存。"
      : "啟用後即可調整參數；變更會即時儲存。";
}

function showBuffSaveFeedback(row, message = "已即時儲存。") {
  if (!row) return;
  const status = $("buff-detail-save-status");
  const buffId = row.dataset.effect;
  status.dataset.buffId = buffId;
  status.textContent = message;
  clearTimeout(buffSaveFeedbackTimer);
  buffSaveFeedbackTimer = setTimeout(() => {
    if (selectedBuffId !== buffId || status.dataset.buffId !== buffId) return;
    const currentRow = getBuffRow(buffId);
    status.textContent = currentRow?.querySelector(".effect-toggle")?.checked
      ? "參數修改會即時儲存。"
      : "先啟用 Buff，再調整參數；變更會即時儲存。";
  }, 1500);
}

function updateBuffDetailSummary(row = getBuffRow()) {
  if (!row) return;
  const definition = row._buffDefinition;
  const source = buffSourceGroupOf(definition) === "self" ? "自放" : "隊友放";
  const category = BUFF_CATEGORY_META.find(meta => meta.id === row.dataset.category)?.label ?? "Buff";
  const settings = buffSettingsFor(row);
  const value = name => settings?.querySelector(`[data-parameter="${name}"]`)?.value ?? "";
  const secondsValue = Number(value("seconds") || 0);
  const summary = [`來源：${source}`, `分類：${category}`, `等級 ${value("level") || 1}`, `持續 ${secondsValue || 0} 秒`];
  if (value("casterCount")) summary.push(`施法者 ${value("casterCount")} 人`);
  const performerStats = [...(settings?.querySelectorAll("[data-parameter]") ?? [])]
    .filter(input => !["level", "seconds", "casterCount", "lesson"].includes(input.dataset.parameter))
    .map(input => `${input.dataset.parameter.toUpperCase()} ${input.value}`)
    .filter(Boolean);
  if (performerStats.length) summary.push(performerStats.join("／"));
  if (value("lesson")) summary.push(`課程 ${value("lesson")}`);
  const restriction = getBuffRestriction(definition.id);
  if (restriction.ruleSummary) summary.push(`限制：${restriction.ruleSummary}`);
  $("buff-detail-source").textContent = `${source} · ${category}`;
  $("buff-detail-title").textContent = definition.name;
  $("buff-detail-summary").textContent = summary.join("；");
}

function renderBuffDetail({focusMobile = false} = {}) {
  const detail = $("buff-detail");
  if (!detail) return;
  const mobile = buffDetailMobileQuery.matches;
  const row = getBuffRow();
  const close = $("buff-detail-close");
  const backdrop = $("buff-detail-backdrop");
  const fields = $("buff-detail-fields");

  if (!row) {
    $("buff-detail-source").textContent = "Buff 設定";
    $("buff-detail-title").textContent = "請從左側選擇一個 Buff";
    $("buff-detail-summary").textContent = "選擇後可查看來源、狀態與參數。";
    $("buff-detail-state").textContent = "尚未設定任何 Buff";
    $("buff-detail-state").classList.remove("is-enabled");
    $("buff-detail-apply").disabled = true;
    $("buff-detail-disable").hidden = true;
    $("buff-detail-actions").hidden = true;
    fields.replaceChildren();
    delete fields.dataset.buff;
    detail.hidden = mobile;
    detail.setAttribute("aria-modal", "false");
    detail.removeAttribute("role");
    close.hidden = true;
    backdrop.hidden = true;
    document.body.classList.remove("buff-detail-open");
    return;
  }

  const settings = buffSettingsFor(row);
  updateBuffDetailSummary(row);
  fields.dataset.buff = row.dataset.effect;
  $("buff-detail-actions").hidden = false;
  $("buff-detail-apply").disabled = false;
  if (settings) {
    settings.hidden = false;
    settings.disabled = !row.querySelector(".effect-toggle")?.checked;
    fields.replaceChildren(settings);
  }
  detail.hidden = false;
  if (mobile) {
    detail.setAttribute("role", "dialog");
    detail.setAttribute("aria-modal", "true");
    document.body.classList.add("buff-detail-open");
  } else {
    detail.removeAttribute("role");
    detail.setAttribute("aria-modal", "false");
    document.body.classList.remove("buff-detail-open");
  }
  close.hidden = !mobile;
  backdrop.hidden = !mobile;
  updateBuffDetailState();
  if (focusMobile && mobile) close.focus();
}

function selectBuffRow(row, {focusMobile = false} = {}) {
  if (!row) return;
  selectedBuffId = row.dataset.effect;
  updateBuffSelectionUi();
  renderBuffDetail({focusMobile});
}

function closeBuffDetail({restoreFocus = true} = {}) {
  if (!buffDetailMobileQuery.matches) return;
  $("buff-detail").hidden = true;
  $("buff-detail-backdrop").hidden = true;
  $("buff-detail-close").hidden = true;
  $("buff-detail").setAttribute("aria-modal", "false");
  $("buff-detail").removeAttribute("role");
  document.body.classList.remove("buff-detail-open");
  if (!restoreFocus) return;
  const row = getBuffRow();
  if (row && !row.hidden) row._buffCardButton?.focus();
  else $("buff-filter").focus();
}

function updateBuffSelectionUi() {
  const host = $("extra-buffs");
  if (!host) return;
  const rows = [...host.querySelectorAll(".effect-row")];
  const selectedRows = rows.filter(row => row.querySelector(".effect-toggle")?.checked);
  const countEl = $("buff-selected-count");
  if (countEl) countEl.textContent = String(selectedRows.length);
  const namesEl = $("buff-selected-names");
  if (namesEl) {
    const names = selectedRows.map(row => row.dataset.name).filter(Boolean);
    namesEl.textContent = names.length
      ? `${names.slice(0, 4).join("、")}${names.length > 4 ? ` 等 ${names.length} 項` : ""}`
      : "尚未設定任何 Buff";
  }
  for (const row of rows) updateBuffCard(row);
  for (const group of host.querySelectorAll(".buff-group")) {
    const picked = group.querySelectorAll(".effect-toggle:checked").length;
    const badge = group.querySelector(".buff-group-picked");
    if (!badge) continue;
    badge.hidden = picked === 0;
    badge.textContent = `已選 ${picked}`;
  }
  if (selectedBuffId && getBuffRow()) updateBuffDetailState();
}

function filterEffects(type) {
  const activeTerm = $(`${type}-filter`).value.trim().normalize("NFKC").toLowerCase().replace(/魁儡/g, "傀儡");
  const container = $(effectLists[type]);
  const rows = [...container.querySelectorAll(".effect-row")];
  const term = activeTerm;
  let visible = 0, selected = 0, hiddenSelected = 0;
  for (const row of rows) {
    const textMatch = `${row.dataset.name} ${row.dataset.effect}`.normalize("NFKC").toLowerCase().includes(term);
    const catMatch = type !== "buff" || buffCategoryFilter === "all" || row.dataset.category === buffCategoryFilter;
    const srcMatch = type !== "buff" || buffSourceFilter === "all" || row.dataset.sourceGroup === buffSourceFilter;
    const viewMatch = type !== "buff" || buffViewFilter !== "selected" || row.querySelector(".effect-toggle")?.checked;
    const match = textMatch && catMatch && srcMatch && viewMatch;
    row.hidden = !match;
    if (match) visible++;
    if (row.querySelector(".effect-toggle").checked) {
      selected++;
      if (!match) hiddenSelected++;
    }
  }
  if (type === "buff") {
    for (const group of container.querySelectorAll(".buff-group")) {
      const groupRows = [...group.querySelectorAll(".effect-row")];
      const groupVisible = groupRows.filter(row => !row.hidden).length;
      group.hidden = groupVisible === 0;
      if (groupVisible > 0 && (activeTerm || buffCategoryFilter !== "all" || buffSourceFilter !== "all" || buffViewFilter !== "all")) {
        group.open = true;
      }
      const count = group.querySelector(".buff-group-count");
      if (count) {
        count.textContent = activeTerm || buffCategoryFilter !== "all" || buffSourceFilter !== "all" || buffViewFilter !== "all"
          ? `顯示 ${groupVisible} 項`
          : `共 ${groupRows.length} 項`;
      }
    }
    updateBuffSelectionUi();
    $("buff-no-results").hidden = visible > 0;
  }
  $(`${type}-count`).textContent = `顯示 ${visible} 項 · 已勾選 ${selected} 項` +
    (hiddenSelected ? `（${hiddenSelected} 項被篩選隱藏）` : "");
}

function readEffects(container) {
  const isBuff = container === "extra-buffs";
  return [...$(container).querySelectorAll(".effect-row")]
    .filter(row => row.querySelector(".effect-toggle").checked && (!isBuff || !getBuffRestriction(row.dataset.effect).restricted))
    .sort((a, b) => Number(a.dataset.buffOrder ?? 0) - Number(b.dataset.buffOrder ?? 0))
    .map(row => {
      const settings = buffSettingsFor(row);
      const {level, seconds: duration, casterCount, aeternaMode, aeternaInterval, ...performer} = Object.fromEntries(
        [...(settings?.querySelectorAll("[data-parameter]") ?? [])].map(input => [
          input.dataset.parameter,
          clampEffectParamInput(input).value,
        ])
      );
      return {
        id: row.dataset.effect,
        level,
        seconds: duration,
        casterCount,
        ...(aeternaMode ? {aeternaMode} : {}),
        ...(aeternaMode === "interval" && aeternaInterval != null ? {aeternaInterval} : {}),
        performer,
      };
    });
}

function updateBuffTabBadge() {
  const activeCount = $("active-buffs").querySelectorAll("input:checked").length;
  const manualCount = $("extra-buffs").querySelectorAll(".effect-toggle:checked").length;
  const total = activeCount + manualCount;
  const badge = $("tab-badge-buffs");
  badge.hidden = total === 0;
  badge.textContent = String(total);
  updateMonsterStatusSummary();
}

function isDummySelected() {
  return Number($("monster")?.value) === DUMMY_MONSTER_ID;
}

function readDummyConfig() {
  return {
    def: Number($("dummy-def")?.value ?? 0),
    vit: Number($("dummy-vit")?.value ?? 0),
    mdef: Number($("dummy-mdef")?.value ?? 0),
    int: Number($("dummy-int")?.value ?? 0),
    lv: Number($("dummy-lv")?.value ?? 99),
    agi: Number($("dummy-agi")?.value ?? 1),
    luk: Number($("dummy-luk")?.value ?? 0),
    boss: $("dummy-boss")?.value === "1",
    element: $("dummy-element")?.value || "neutral",
    elementLv: Number($("dummy-element-lv")?.value ?? 1),
    race: $("dummy-race")?.value || "formless",
    size: $("dummy-size")?.value || "medium",
  };
}

function applyDummyForm(cfg) {
  if (!cfg || typeof cfg !== "object") return;
  if (cfg.def !== undefined) $("dummy-def").value = String(cfg.def);
  if (cfg.vit !== undefined) $("dummy-vit").value = String(cfg.vit);
  if (cfg.mdef !== undefined) $("dummy-mdef").value = String(cfg.mdef);
  if (cfg.int !== undefined) $("dummy-int").value = String(cfg.int);
  if (cfg.lv !== undefined) $("dummy-lv").value = String(cfg.lv);
  if (cfg.agi !== undefined) $("dummy-agi").value = String(cfg.agi);
  if (cfg.luk !== undefined) $("dummy-luk").value = String(cfg.luk);
  if (cfg.boss !== undefined) $("dummy-boss").value = cfg.boss ? "1" : "0";
  if (cfg.element) $("dummy-element").value = cfg.element;
  if (cfg.elementLv !== undefined) $("dummy-element-lv").value = String(cfg.elementLv);
  if (cfg.race) $("dummy-race").value = cfg.race;
  if (cfg.size) $("dummy-size").value = cfg.size;
}

function syncDummyQuickStatuses() {
  const wrap = $("dummy-quick-statuses");
  if (!wrap) return;
  const checkedIds = new Set(
    [...($("monster-statuses")?.children ?? [])]
      .filter(row => row.querySelector(".effect-toggle")?.checked)
      .map(row => row.dataset.effect)
  );
  for (const btn of wrap.querySelectorAll("[data-dummy-status]")) {
    const active = checkedIds.has(btn.dataset.dummyStatus);
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-pressed", String(active));
  }
}

function updateMonsterStatusSummary() {
  const summary = $("monster-status-summary");
  if (!summary) return;
  const checkedRows = [...$("monster-statuses").children].filter(row => row.querySelector(".effect-toggle").checked);
  const label = isDummySelected() ? "木樁身上 Buff／狀態" : "怪物起始狀態";
  if (!checkedRows.length) {
    summary.textContent = `${label}（未設定）`;
  } else {
    const names = checkedRows.map(row => {
      if (row.dataset.effect === "aeterna") {
        const settings = buffSettingsFor(row);
        const mode = settings?.querySelector('[data-parameter="aeternaMode"]')?.value ?? "every";
        const interval = settings?.querySelector('[data-parameter="aeternaInterval"]')?.value ?? "3";
        if (mode === "every") return `${row.dataset.name}（每下×2）`;
        if (mode === "interval") return `${row.dataset.name}（每 ${interval} 秒）`;
        return `${row.dataset.name}（僅首下）`;
      }
      return row.dataset.name;
    });
    summary.textContent = `${label}（已套用 ${checkedRows.length} 項：${names.slice(0, 3).join("、")}${names.length > 3 ? "…" : ""}）`;
  }
  syncDummyQuickStatuses();
}

function syncActiveBuffControls() {
  const boxes = [...$("active-buffs").querySelectorAll('input[type="checkbox"]')];
  const total = boxes.length;
  const checkedBoxes = boxes.filter(box => box.checked);
  const checked = checkedBoxes.length;

  const foods = ["str", "agi", "vit", "int", "dex", "luk"].filter(key => snapshot?.boostMs?.[key] > 0);
  $("boost-summary").hidden = !foods.length;
  $("boost-summary").textContent = foods.length
    ? `轉蛋料理已帶入 · ${foods.map(k => k.toUpperCase() + " +5").join("、")}（同屬性料理取高值）`
    : "";
  $("snapshot-buff-card").hidden = total === 0;
  $("quick-active-buffs-wrap").hidden = total === 0;
  $("active-buffs-all").disabled = total === 0 || checked === total;
  $("active-buffs-none").disabled = checked === 0;

  const quick = $("quick-active-buffs");
  quick.checked = total > 0 && checked === total;
  quick.indeterminate = checked > 0 && checked < total;
  $("quick-active-buffs-label").textContent = `套用角色身上 Buff（已選 ${checked}／${total} 項）`;
  $("snapshot-buff-summary").textContent = `匯入遊戲身上的 Buff（已選 ${checked}／${total} 項）`;

  const activeIds = new Set();
  const activeGroups = new Set();
  for (const box of checkedBoxes) {
    const entry = scenario?.active?.[Number(box.value)];
    if (!entry) continue;
    if (entry.id) activeIds.add(entry.id);
    if (entry.group) activeGroups.add(entry.group);
  }
  for (const row of $("extra-buffs").querySelectorAll(".effect-row")) {
    const tag = row.querySelector(".effect-active-tag");
    if (!tag) continue;
    const sameId = activeIds.has(row.dataset.effect);
    const sameGroup = !sameId && Boolean(row.dataset.group && activeGroups.has(row.dataset.group));
    const active = sameId || sameGroup;
    const toggle = row.querySelector(".effect-toggle");
    if (active && toggle.checked) {
      toggle.checked = false;
      updateBuffCard(row);
      if (row.dataset.effect === selectedBuffId) updateBuffDetailState();
    }
    row.classList.toggle("is-active-from-snapshot", active);
    tag.hidden = !active;
    if (sameId) tag.textContent = "身上已有";
    else if (sameGroup) tag.textContent = "同類已套用";
  }
  updateBuffSelectionUi();
  updateBuffTabBadge();
}

function setAllActiveBuffs(checked) {
  for (const box of $("active-buffs").querySelectorAll('input[type="checkbox"]')) {
    box.checked = checked;
  }
  syncActiveBuffControls();
  scheduleStats();
  saveStudioDraftIfDirty();
}

const BULLET_GUN_TYPES = new Set(["revolver", "rifle", "gatling", "shotgun"]);
const ALL_GUN_TYPES = new Set(["revolver", "rifle", "gatling", "shotgun", "grenade"]);
const AMMO_TYPE_LABEL = {
  arrow: "箭矢",
  bullet: "子彈",
  grenade: "榴彈",
  dagger: "投擲短劍",
  shuriken: "飛鏢",
  kunai: "苦無",
};

function getCurrentWeaponType() {
  const entry = effectiveSlotEntry("weapon");
  const def = entry ? itemMap.get(entry.itemId) : null;
  return def?.weaponType || lastPreview?.weaponType || "";
}

function requiredAmmoInfoForWeapon(weaponType) {
  if (weaponType === "bow") {
    return {kind: "arrow", label: "箭矢", weaponLabel: "弓", defaultId: 1750, optional: false};
  }
  if (BULLET_GUN_TYPES.has(weaponType)) {
    return {kind: "bullet", label: "子彈", weaponLabel: weaponTypeLabel[weaponType] ?? "槍械", defaultId: 13200, optional: false};
  }
  if (weaponType === "grenade") {
    return {kind: "grenade", label: "榴彈", weaponLabel: "榴彈發射器", defaultId: 13203, optional: false};
  }
  if (weaponType === "instrument" || weaponType === "whip") {
    return {kind: "arrow", label: "箭矢", weaponLabel: weaponTypeLabel[weaponType] ?? weaponType, defaultId: 1750, optional: true};
  }
  return null;
}

function isAmmoCompatibleWithWeapon(ammoDef, weaponType) {
  if (!ammoDef) return false;
  const kind = ammoDef.ammoType || "arrow";
  if (weaponType === "bow" || weaponType === "instrument" || weaponType === "whip") return kind === "arrow";
  if (BULLET_GUN_TYPES.has(weaponType)) return kind === "bullet";
  if (weaponType === "grenade") return kind === "grenade";
  return true;
}

function formatAmmoOptionLabel(a) {
  const typeTag = AMMO_TYPE_LABEL[a.ammoType || "arrow"] ?? "彈藥";
  return `[${typeTag}] ${a.name} · ${element[a.element] ?? a.element} · ${a.quantity ? `背包 ${format(a.quantity)}` : "模擬 1,000"}${a.configured ? " · 換裝規則" : ""}`;
}

function syncAmmoChoiceForWeapon() {
  const ammoSel = $("ammo-choice");
  if (!ammoSel || !scenario?.ammo) return;
  const weaponType = getCurrentWeaponType();
  const req = requiredAmmoInfoForWeapon(weaponType);
  const jobId = snapshot?.character?.job || "";
  const labelEl = $("ammo-choice-label");
  if (labelEl) {
    if (req?.kind === "arrow") labelEl.textContent = "起始箭矢";
    else if (req?.kind === "bullet") labelEl.textContent = "起始子彈";
    else if (req?.kind === "grenade") labelEl.textContent = "起始榴彈";
    else if (jobId === "ninja") labelEl.textContent = "起始飛鏢／苦無";
    else labelEl.textContent = "起始箭矢／彈藥";
  }

  const sig = `${weaponType}|${jobId}|${scenario.ammo.map(a => `${a.id}:${a.quantity}:${a.configured ? 1 : 0}`).join(",")}`;
  if (ammoSel.dataset.ammoSig !== sig) {
    const selected = ammoSel.value;
    const autoText = req?.kind === "bullet"
      ? "依換裝／目前裝備／自動補子彈"
      : req?.kind === "grenade"
        ? "依換裝／目前裝備／自動補榴彈"
        : req?.kind === "arrow"
          ? "依換裝／目前裝備／自動補箭"
          : "依換裝／目前裝備／自動補彈";
    const nodes = [new Option(autoText, "")];
    if (req) {
      const compat = scenario.ammo.filter(a => isAmmoCompatibleWithWeapon(a, weaponType));
      const others = scenario.ammo.filter(a => !isAmmoCompatibleWithWeapon(a, weaponType));
      if (compat.length) {
        const og = document.createElement("optgroup");
        og.label = `目前武器適用（${req.label}）`;
        for (const a of compat) og.append(new Option(formatAmmoOptionLabel(a), a.id));
        nodes.push(og);
      }
      if (others.length) {
        const og = document.createElement("optgroup");
        og.label = "其他武器彈藥（目前武器不適用）";
        for (const a of others) og.append(new Option(formatAmmoOptionLabel(a), a.id));
        nodes.push(og);
      }
    } else {
      for (const a of scenario.ammo) nodes.push(new Option(formatAmmoOptionLabel(a), a.id));
    }
    ammoSel.replaceChildren(...nodes);
    if (scenario.ammo.some(a => String(a.id) === selected)) ammoSel.value = selected;
    ammoSel.disabled = !scenario.ammo.length;
    ammoSel.dataset.ammoSig = sig;
  }
  updateAmmoCompatHint();
}

function getEffectiveAmmoDef() {
  const manualId = Number($("ammo-choice")?.value || 0);
  if (manualId && scenario?.ammo) {
    return scenario.ammo.find(a => a.id === manualId) ?? null;
  }
  const previewAmmoId = Number(lastPreview?.ammo?.id || 0);
  if (previewAmmoId && scenario?.ammo) {
    return scenario.ammo.find(a => a.id === previewAmmoId) ?? null;
  }
  return null;
}

function diagnoseAmmoOrWeaponIssue() {
  if (!snapshot) return null;
  const weaponType = getCurrentWeaponType();
  const req = requiredAmmoInfoForWeapon(weaponType);
  const manualId = Number($("ammo-choice")?.value || 0);
  const selAmmo = manualId ? (scenario?.ammo?.find(a => a.id === manualId) ?? null) : null;
  const effAmmo = getEffectiveAmmoDef();

  // 1. Check weapon-required ammo (bow -> arrow, revolver/rifle/gatling/shotgun -> bullet, grenade -> grenade)
  if (req && !req.optional) {
    if (selAmmo && !isAmmoCompatibleWithWeapon(selAmmo, weaponType)) {
      const selTypeLbl = AMMO_TYPE_LABEL[selAmmo.ammoType || "arrow"] ?? "彈藥";
      const extraNote = selAmmo.ammoType === "grenade"
        ? "（「火焰／雷擊／毒物／暗盲／冰凍子彈」實際為榴彈發射器專用，一般槍械請改選「子彈／銀色子彈／紅色子彈」）"
        : "";
      return {
        kind: "ammo-mismatch",
        req,
        message: `目前裝備「${req.weaponLabel}」需使用「${req.label}」；目前選取的「${selAmmo.name}」為「${selTypeLbl}」，無法射擊！${extraNote}`,
      };
    }
    if (!effAmmo || !isAmmoCompatibleWithWeapon(effAmmo, weaponType)) {
      return {
        kind: "ammo-missing",
        req,
        message: `目前裝備「${req.weaponLabel}」，尚未選擇或裝備${req.label}（未裝${req.label}將無法普攻或施放武器技能）。`,
      };
    }
  }

  // 2. Check attack skill weapon / ammo restriction in skill mode
  if ($("mode")?.value === "skill") {
    const skill = skills.find(entry => entry.id === $("skill")?.value);
    if (skill) {
      if (skill.weapons?.length && !skill.weapons.includes(weaponType)) {
        const want = skill.weapons.map(w => weaponTypeLabel[w] ?? w).join("／");
        const cur = weaponType ? (weaponTypeLabel[weaponType] ?? weaponType) : "空手";
        return {
          kind: "skill-weapon",
          message: `「${skill.name}」限定裝備「${want}」（目前裝備：${cur}），將無法施放。`,
        };
      }
      if (skill.id.startsWith("GS_") && !["GS_GLITTERING", "GS_INCREASING"].includes(skill.id) && !ALL_GUN_TYPES.has(weaponType)) {
        return {
          kind: "skill-weapon",
          message: `「${skill.name}」需要裝備槍械才能施放。`,
        };
      }
      if (skill.ammoType && skill.ammoType !== "dagger") {
        const needLbl = AMMO_TYPE_LABEL[skill.ammoType] ?? skill.ammoType;
        if (!effAmmo || (effAmmo.ammoType || "arrow") !== skill.ammoType) {
          return {
            kind: "skill-ammo",
            req: {kind: skill.ammoType, label: needLbl, defaultId: skill.ammoType === "bullet" ? 13200 : skill.ammoType === "grenade" ? 13203 : 1750},
            message: `「${skill.name}」需要消耗「${needLbl}」，目前未裝備相容的${needLbl}。`,
          };
        }
      }
    }
  }
  return null;
}

function updateAmmoCompatHint() {
  const box = $("ammo-compat-hint");
  if (!box) return;
  const issue = diagnoseAmmoOrWeaponIssue();
  if (!issue || (issue.kind !== "ammo-mismatch" && issue.kind !== "ammo-missing")) {
    box.hidden = true;
    box.replaceChildren();
    return;
  }
  const msg = document.createElement("span");
  msg.textContent = `⚠ ${issue.message}`;
  box.replaceChildren(msg);
  const compat = (scenario?.ammo ?? []).filter(a => (a.ammoType || "arrow") === issue.req.kind);
  const pick = compat.find(a => a.id === issue.req.defaultId) ?? compat[0];
  if (pick) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-outline btn-sm ammo-quick-fix-btn";
    btn.textContent = `一鍵選「${pick.name}」`;
    btn.onclick = () => {
      const ammoSel = $("ammo-choice");
      if (!ammoSel) return;
      ammoSel.value = String(pick.id);
      ammoSel.dispatchEvent(new Event("change", {bubbles: true}));
    };
    box.append(btn);
  }
  box.hidden = false;
}

function renderScenario() {
  syncAmmoChoiceForWeapon();

  $("active-buffs").replaceChildren(...scenario.active.map(({index, name, level, remainingMs}) => {
    const label = document.createElement("label");
    label.className = "check";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = false;
    input.value = String(index);
    const rem = Number.isFinite(remainingMs) && remainingMs > 0 && remainingMs < 1e12
      ? ` · 剩 ${seconds(remainingMs)}`
      : "";
    label.append(input, `${level ? `${name} Lv ${level}` : name}${rem}`);
    return label;
  }));

  const extraHost = $("extra-buffs");
  const visibleBuffs = getVisibleScenarioBuffs();
  const nextBuffSig = visibleBuffs.map(d => d.id).join(",");
  if (extraHost.dataset.buffSig !== nextBuffSig || !extraHost.querySelector(".effect-row")) {
    const prevSelected = extraHost.querySelector(".effect-row") ? readEffectsRaw("extra-buffs") : null;
    renderBuffGroups();
    extraHost.dataset.buffSig = nextBuffSig;
    if (selectedBuffId && !getBuffRow(selectedBuffId)) selectedBuffId = null;
    if (prevSelected?.length) applyEffectsRaw("extra-buffs", prevSelected);
  }
  if (!$("monster-statuses").querySelector(".effect-row")) {
    $("monster-statuses").replaceChildren(...scenario.statuses.map(d => effectRow(d, false)));
  }
  syncActiveBuffControls();
  refreshBuffEligibility();
  filterEffects("buff");
  filterEffects("status");
  renderBuffDetail();
}

function cleanEquipOverrides(source = equipOverrides) {
  const obj = source && typeof source === "object" ? source : {};
  const keys = Object.keys(obj);
  return keys.length ? structuredClone(obj) : undefined;
}

function readSimOverrides() {
  const parseVal = (id, min, max) => {
    const raw = $(id)?.value?.trim() ?? "";
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : null;
  };
  const critRate = parseVal("override-crit", 0, 100);
  const aspd = parseVal("override-aspd", 100, 193);
  const hitRate = parseVal("override-hit", 0, 100);
  const allSkillsCanCrit = Boolean($("override-all-skills-crit")?.checked);
  return critRate === null && aspd === null && hitRate === null && !allSkillsCanCrit
    ? undefined
    : {critRate, aspd, hitRate, ...(allSkillsCanCrit ? {allSkillsCanCrit: true} : {})};
}

function readScenario(overrideEquip) {
  return {
    includeActive: [...$("active-buffs").querySelectorAll("input:checked")].map(input => Number(input.value)),
    keepActiveBuffs: $("keep-active-buffs").checked,
    keepAllBuffs: Boolean($("keep-all-buffs")?.checked),
    infiniteSp: Boolean($("infinite-sp")?.checked),
    simOverrides: readSimOverrides(),
    buffs: readEffects("extra-buffs"),
    statuses: readEffects("monster-statuses"),
    autoBuffs: $("auto-buffs").checked,
    ammoItemId: $("ammo-choice").value ? Number($("ammo-choice").value) : undefined,
    equipOverrides: cleanEquipOverrides(overrideEquip === undefined ? equipOverrides : overrideEquip),
    dummy: isDummySelected() ? readDummyConfig() : undefined,
  };
}

function updateAdvancedSimBadge() {
  const badge = $("advanced-sim-badge");
  if (!badge) return;
  const tags = [];
  if ($("mob-defense") && !$("mob-defense").checked) tags.push("關怪防");
  if ($("counterattack")?.checked) tags.push("含反擊");
  if ($("invincible")?.checked) tags.push("不死");
  if ($("soul-change")?.checked) tags.push("心神互換");
  const ov = readSimOverrides();
  if (ov?.critRate != null) tags.push(`爆擊 ${ov.critRate}%`);
  if (ov?.aspd != null) tags.push(`ASPD ${ov.aspd}`);
  if (ov?.hitRate != null) tags.push(`命中 ${ov.hitRate}%`);
  if (ov?.allSkillsCanCrit) tags.push("全技能可爆擊");
  badge.textContent = tags.length ? tags.join(" · ") : "預設";
  badge.classList.toggle("is-active", tags.length > 0);
}

// =========================================================================
// TAB 5: Monsters, Live Stats Sidebar & DPS Results
// =========================================================================

let mobSkillListVersion = 0;
let mobSkillTestVersion = 0;
let activeMobSkillKey = null;

async function loadMobSkills(monsterId) {
  const tester = $("mob-skill-tester");
  const btnWrap = $("mob-skill-buttons");
  const resultBox = $("mob-skill-result");
  const ver = ++mobSkillListVersion;
  activeMobSkillKey = null;
  resultBox.hidden = true;
  if (!monsterId) {
    tester.hidden = true;
    return;
  }
  try {
    const list = await engine("mobSkills", {monsterId});
    if (ver !== mobSkillListVersion) return;
    if (!list?.length) {
      tester.hidden = true;
      return;
    }
    tester.hidden = false;
    btnWrap.replaceChildren(...list.map(entry => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mob-skill-btn";
      btn.dataset.key = entry.key;
      const label = entry.skill === "__normal__" ? entry.name : `${entry.name} Lv.${entry.lv}`;
      btn.append(label);
      if (entry.element && entry.element !== "neutral") {
        const elTag = document.createElement("span");
        elTag.className = "mob-skill-el";
        elTag.textContent = element[entry.element] ?? entry.element;
        btn.append(elTag);
      }
      btn.onclick = () => { void runMobSkillTest(monsterId, entry, btn); };
      return btn;
    }));
  } catch {
    if (ver === mobSkillListVersion) tester.hidden = true;
  }
}

async function runMobSkillTest(monsterId, entry, clickedBtn) {
  if (!snapshot) return;
  const ver = ++mobSkillTestVersion;
  activeMobSkillKey = entry.key;
  for (const b of $("mob-skill-buttons").children) {
    b.classList.toggle("is-active", b === clickedBtn);
  }
  const resultBox = $("mob-skill-result");
  resultBox.hidden = false;
  resultBox.textContent = `正在測試「${entry.name}」的承傷（抽樣 200 次）…`;
  try {
    const res = await engine("testMobSkill", {
      monsterId,
      skill: entry.skill,
      lv: entry.lv,
      mode: $("mode").value,
      scenario: readScenario(),
    });
    if (ver !== mobSkillTestVersion) return;

    const head = document.createElement("div");
    head.className = "mob-skill-result-head";
    const title = document.createElement("strong");
    title.textContent = `${res.monsterName} · ${res.skillName}${res.skill === "__normal__" ? "" : ` Lv.${res.lv}`}`;
    const badge = document.createElement("span");
    const maxPct = res.maxHp > 0 ? (res.max / res.maxHp) * 100 : 0;
    const avgPct = res.maxHp > 0 ? (res.avgHit / res.maxHp) * 100 : 0;
    if (res.lethalCount > 0) {
      badge.className = "mob-skill-badge is-lethal";
      badge.textContent = `⚠ 一擊致死率 ${format(res.lethalRate)}%（最高為最大 HP 的 ${format(maxPct)}%）`;
    } else if (res.hits > 0) {
      badge.className = "mob-skill-badge is-safe";
      badge.textContent = `可承受（最高佔最大 HP ${format(maxPct)}%）`;
    } else {
      badge.className = "mob-skill-badge is-miss";
      badge.textContent = res.blocked > 0 ? "完全格擋／免疫" : "完全迴避／未命中";
    }
    head.append(title, badge);

    const metrics = document.createElement("div");
    metrics.className = "mob-skill-metrics";
    const mkMetric = (label, val) => {
      const box = document.createElement("div");
      box.className = "mob-skill-metric";
      const sp = document.createElement("span");
      sp.textContent = label;
      const st = document.createElement("strong");
      st.textContent = val;
      box.append(sp, st);
      return box;
    };
    const rangeStr = res.hits === 0
      ? "0（未命中）"
      : res.min === res.max ? format(res.min) : `${format(res.min)} ～ ${format(res.max)}`;
    const avgStr = res.hits === 0 ? "0" : `${format(res.avgHit)}（${format(avgPct)}% HP）`;
    const rateLabel = res.blocked > 0 ? "命中／迴避／格擋" : "命中／迴避";
    const rateStr = res.blocked > 0
      ? `${format(res.hitRate)}% ／ ${format(res.missRate)}% ／ ${format(res.blockRate)}%`
      : `${format(res.hitRate)}% ／ ${format(res.missRate)}%`;
    metrics.append(
      mkMetric("命中單次傷害", rangeStr),
      mkMetric("命中平均傷害", avgStr),
      mkMetric(rateLabel, rateStr),
      mkMetric("角色最大 HP", format(res.maxHp))
    );

    const meta = document.createElement("div");
    meta.className = "mob-skill-meta";
    const metaLines = [];
    if (res.ailments?.length) {
      metaLines.push(`可能附加狀態：${res.ailments.map(a => `${a.name} ${format(a.rate)}%`).join("、")}`);
    }
    if (res.sampleRolls?.length) {
      metaLines.push(`前 ${res.sampleRolls.length} 次實測：${res.sampleRolls.map(v => v > 0 ? format(v) : "未命中").join("、")}`);
    }
    meta.textContent = metaLines.join(" ｜ ");
    resultBox.replaceChildren(head, metrics, meta);
  } catch (error) {
    if (ver === mobSkillTestVersion) resultBox.textContent = `測試失敗：${error.message}`;
  }
}

function updateMonsterPreview() {
  const id = Number($("monster").value);
  const mob = targets.find(m => m.id === id);
  const box = $("selected-monster-preview");
  const dummyPanel = $("dummy-config");
  const isDummy = id === DUMMY_MONSTER_ID;
  if (dummyPanel) dummyPanel.hidden = !isDummy;
  if (!mob) {
    box.hidden = true;
    $("mob-skill-tester").hidden = true;
    updateMonsterStatusSummary();
    return;
  }
  box.hidden = false;
  box.replaceChildren();
  const title = document.createElement("strong");
  const detail = document.createElement("span");
  detail.className = "muted";
  if (isDummy) {
    const d = readDummyConfig();
    const row = document.createElement("div");
    row.style.cssText = "display:flex;align-items:center;gap:10px;";
    const thumb = document.createElement("img");
    thumb.src = "./training-dummy.png?v=pq-664808f3e-1";
    thumb.alt = "測試用木樁";
    thumb.width = 34;
    thumb.height = 44;
    thumb.style.cssText = "image-rendering:pixelated;flex:0 0 auto;filter:drop-shadow(0 2px 4px rgba(0,0,0,0.35));";
    const infoCol = document.createElement("div");
    infoCol.style.cssText = "display:flex;flex-direction:column;gap:2px;min-width:0;";
    title.textContent = `${mob.name}（Lv ${d.lv} · #${mob.id}）${d.boss ? " [BOSS]" : ""} · 不會攻擊`;
    detail.textContent = `硬防 DEF ${d.def}／軟防 VIT ${d.vit} · 硬魔防 MDEF ${d.mdef}／軟魔防 INT ${d.int} · AGI ${d.agi}／LUK ${d.luk} · ${element[d.element] ?? d.element} ${d.elementLv} · ${race[d.race] ?? d.race} · ${size[d.size] ?? d.size}`;
    infoCol.append(title, detail);
    row.append(thumb, infoCol);
    box.append(row);
    const pill = $("dummy-summary-pill");
    if (pill) {
      const checkedCount = [...($("monster-statuses")?.children ?? [])].filter(r => r.querySelector(".effect-toggle")?.checked).length;
      pill.textContent = `DEF ${d.def} · VIT ${d.vit} · MDEF ${d.mdef} · ${element[d.element] ?? d.element}${d.elementLv} · ${race[d.race] ?? d.race} · ${size[d.size] ?? d.size}${checkedCount ? ` · ${checkedCount}狀態` : ""}`;
    }
    $("mob-skill-tester").hidden = true;
    updateMonsterStatusSummary();
    return;
  }
  title.textContent = `${mob.name}（Lv ${mob.lv} · #${mob.id}）${mob.boss ? " [BOSS]" : ""}`;
  detail.textContent = `HP ${format(mob.hp)} · ${element[mob.element] ?? mob.element} ${mob.elementLv} · ${race[mob.race] ?? mob.race} · ${size[mob.size] ?? mob.size} · DEF ${mob.def}／MDEF ${mob.mdef}`;
  box.append(title, detail);
  if (mob.defenseSkills?.length) {
    const defRow = document.createElement("div");
    defRow.className = "monster-def-tags";
    const lbl = document.createElement("span");
    lbl.textContent = "防禦／自體技：";
    defRow.append(lbl);
    for (const sk of mob.defenseSkills) {
      const pill = document.createElement("span");
      pill.className = "monster-def-pill";
      pill.textContent = `${sk.name} Lv.${sk.lv}${sk.opening ? "（開場即放）" : ""}`;
      defRow.append(pill);
    }
    box.append(defRow);
  }
  updateMonsterStatusSummary();
  void loadMobSkills(mob.id);
}

function fillMonsters() {
  const term = $("search").value.trim().normalize("NFKC").toLowerCase();
  const current = $("monster").value;
  const found = targets.filter(({id, name, dummy}) => String(id).includes(term) || name.toLowerCase().includes(term) || (dummy && "dummy".includes(term)));
  $("monster").replaceChildren(
    new Option(found.length ? "請選擇怪物" : "沒有符合的怪物", ""),
    ...found.map(({name, lv, id, boss, dummy}) => new Option(
      dummy ? `${name}（預設・自訂防禦／不攻擊）` : `${name}${boss ? " [BOSS]" : ""} · Lv ${lv} · #${id}`,
      id
    ))
  );
  if (found.some(({id}) => String(id) === current)) $("monster").value = current;
  else if (term && found.length === 1) $("monster").value = String(found[0].id);
  else if (!current && found.length) {
    const defaultMob = found.find(m => m.id === DUMMY_MONSTER_ID) ?? found[0];
    if (defaultMob) $("monster").value = String(defaultMob.id);
  }
  updateMonsterPreview();
  scheduleStats();
}

for (const id of ["dummy-def", "dummy-vit", "dummy-mdef", "dummy-int", "dummy-lv", "dummy-agi", "dummy-luk", "dummy-boss", "dummy-element", "dummy-element-lv", "dummy-race", "dummy-size"]) {
  const el = $(id);
  if (!el) continue;
  el.addEventListener("input", () => { updateMonsterPreview(); scheduleStats(); scheduleSaveDpsSettings(); scheduleAutoSim(360); });
  el.addEventListener("change", () => { updateMonsterPreview(); scheduleStats(); scheduleSaveDpsSettings(); scheduleAutoSim(220); });
}
for (const btn of document.querySelectorAll("[data-dummy-preset]")) {
  btn.onclick = event => {
    event.preventDefault();
    event.stopPropagation();
    const preset = DUMMY_PRESETS[btn.dataset.dummyPreset];
    if (!preset) return;
    applyDummyForm(preset);
    updateMonsterPreview();
    scheduleStats();
    scheduleSaveDpsSettings();
    scheduleAutoSim(100);
  };
}
for (const btn of document.querySelectorAll("[data-dummy-status]")) {
  btn.onclick = () => {
    const row = [...($("monster-statuses")?.children ?? [])].find(r => r.dataset.effect === btn.dataset.dummyStatus);
    if (!row) return;
    const toggle = row.querySelector(".effect-toggle");
    if (!toggle) return;
    toggle.checked = !toggle.checked;
    toggle.onchange?.();
    updateMonsterPreview();
    scheduleStats();
    scheduleSaveDpsSettings();
    scheduleAutoSim(150);
  };
}
if ($("dummy-open-statuses")) {
  $("dummy-open-statuses").onclick = () => {
    const details = $("monster-status-details");
    if (details) {
      details.open = true;
      details.scrollIntoView({behavior: "smooth", block: "nearest"});
    }
  };
}

const MONK_COMBO_CHAIN = ["MO_CHAINCOMBO", "MO_COMBOFINISH", "CH_TIGERFIST", "CH_CHAINCRUSH"];
const SPHERE_ATTACK_SKILLS = new Set([
  "MO_FINGEROFFENSIVE", "MO_INVESTIGATE", "MO_COMBOFINISH",
  "CH_TIGERFIST", "CH_CHAINCRUSH", "MO_EXTREMITYFIST", "CH_PALMSTRIKE",
]);
const EXPLOSION_ATTACK_SKILLS = new Set(["MO_EXTREMITYFIST", "CH_PALMSTRIKE"]);
const HIDING_ATTACK_SKILLS = new Set(["AS_GRIMTOOTH", "RG_RAID"]);
const PREREQ_LABEL = {
  CH_SOULCOLLECT: "狂蓄氣",
  MO_CALLSPIRITS: "蓄氣",
  MO_EXPLOSIONSPIRITS: "爆氣",
  MO_TRIPLEATTACK: "六合拳",
  MO_CHAINCOMBO: "連環全身掌",
  MO_COMBOFINISH: "猛龍誇強",
  CH_TIGERFIST: "伏虎拳",
  WS_CARTBOOST: "手推車加速",
  TF_HIDING: "隱匿",
};

function updateSkillPrereqHint() {
  const box = $("skill-prereq-hint");
  const description = $("skill-description");
  const skill = $("mode").value === "skill" ? skills.find(entry => entry.id === $("skill").value) : undefined;
  const level = Number($("skill-level").value) || 1;
  const text = skill?.descs?.[level - 1] ?? skill?.descs?.[0] ?? "";
  description.textContent = text;
  description.hidden = !text;
  if (!box || !snapshot || $("mode").value !== "skill") {
    if (box) box.hidden = true;
    return;
  }
  const sid = $("skill").value;
  if (!sid) {
    box.hidden = true;
    return;
  }
  const learned = snapshot.character.skills ?? {};
  const autoList = [];
  const warnList = [];
  const comboIdx = MONK_COMBO_CHAIN.indexOf(sid);
  const needsCombo = comboIdx >= 0;
  const needsExplosion = EXPLOSION_ATTACK_SKILLS.has(sid);
  const needsSpheres = needsExplosion || SPHERE_ATTACK_SKILLS.has(sid) || comboIdx >= 1;

  if (needsSpheres) {
    if ((learned.CH_SOULCOLLECT ?? 0) > 0) autoList.push(`狂蓄氣 Lv.${learned.CH_SOULCOLLECT}`);
    else if ((learned.MO_CALLSPIRITS ?? 0) > 0) autoList.push(`蓄氣 Lv.${learned.MO_CALLSPIRITS}`);
    else warnList.push("尚未學習「蓄氣」或「狂蓄氣」，將無法補充氣彈");
  }
  if (needsExplosion) {
    if ((learned.MO_EXPLOSIONSPIRITS ?? 0) > 0) autoList.push(`爆氣 Lv.${learned.MO_EXPLOSIONSPIRITS}`);
    else warnList.push("尚未學習「爆氣」，無法發動此技能");
  }
  if (needsCombo) {
    if ((learned.MO_TRIPLEATTACK ?? 0) > 0) autoList.push(`六合拳 Lv.${learned.MO_TRIPLEATTACK}（普攻觸發）`);
    else warnList.push("尚未學習「六合拳」，無法起手接續連技");
    for (let i = 0; i < comboIdx; i++) {
      const pid = MONK_COMBO_CHAIN[i];
      if ((learned[pid] ?? 0) > 0) autoList.push(`${PREREQ_LABEL[pid]} Lv.${learned[pid]}`);
      else warnList.push(`尚未學習前置連技「${PREREQ_LABEL[pid]}」`);
    }
  }
  if (sid === "WS_CARTTERMINATION") {
    if ((learned.WS_CARTBOOST ?? 0) > 0) autoList.push(`手推車加速 Lv.${learned.WS_CARTBOOST}`);
    else warnList.push("尚未學習「手推車加速」，無法施放手推車終結技");
  }
  if (HIDING_ATTACK_SKILLS.has(sid)) {
    if ((learned.TF_HIDING ?? 0) > 0) autoList.push(`隱匿 Lv.${learned.TF_HIDING}`);
    else warnList.push("尚未學習「隱匿」，無法施放此技能");
  }
  const curWeaponType = getCurrentWeaponType();
  if (skill?.weapons?.length && !skill.weapons.includes(curWeaponType)) {
    const want = skill.weapons.map(w => weaponTypeLabel[w] ?? w).join("／");
    const cur = curWeaponType ? (weaponTypeLabel[curWeaponType] ?? curWeaponType) : "空手";
    warnList.push(`「${skill.name}」限定裝備「${want}」（目前：${cur}），無法施放`);
  } else if (sid.startsWith("GS_") && !["GS_GLITTERING", "GS_INCREASING"].includes(sid) && !ALL_GUN_TYPES.has(curWeaponType)) {
    warnList.push(`「${skill?.name ?? sid}」需要裝備槍械才能施放`);
  }
  if (skill?.ammoType && skill.ammoType !== "dagger") {
    const effAmmo = getEffectiveAmmoDef();
    const needLbl = AMMO_TYPE_LABEL[skill.ammoType] ?? skill.ammoType;
    if (!effAmmo || (effAmmo.ammoType || "arrow") !== skill.ammoType) {
      warnList.push(`需要搭配「${needLbl}」（目前${effAmmo ? `選取「${effAmmo.name}」為${AMMO_TYPE_LABEL[effAmmo.ammoType || "arrow"] ?? "其他彈藥"}` : "未裝備彈藥"}）`);
    }
  }

  if (!autoList.length && !warnList.length) {
    box.hidden = true;
    return;
  }
  const parts = [];
  if (autoList.length) parts.push(`已自動搭配前置／連技：${autoList.join(" → ")}`);
  if (warnList.length) parts.push(`提醒：${warnList.join("；")}`);
  box.textContent = parts.join(" ｜ ");
  box.classList.toggle("is-warn", warnList.length > 0);
  box.hidden = false;
}

function fillLevels() {
  const skill = skills.find(entry => entry.id === $("skill").value);
  $("skill-level").replaceChildren(...Array.from({length: skill?.lv ?? 0}, (_, index) =>
    new Option(`Lv ${index + 1}`, index + 1)));
  if (skill) $("skill-level").value = String(skill.lv);
  updateSkillPrereqHint();
}

function fillSingleHitLevels() {
  const skillId = $("single-hit-skill")?.value;
  $("bowling-help").hidden = skillId !== "KN_BOWLINGBASH";
  const lvEl = $("single-hit-level");
  if (!lvEl) return;
  if (!skillId || skillId === "__normal__") {
    lvEl.replaceChildren(new Option("—", "1"));
    lvEl.disabled = true;
    return;
  }
  const skill = skills.find(s => s.id === skillId);
  const maxLv = skill?.lv ?? 1;
  lvEl.replaceChildren(...Array.from({length: maxLv}, (_, i) => new Option(`Lv ${i + 1}`, i + 1)));
  lvEl.value = String(maxLv);
  lvEl.disabled = false;
}

function fillSupportLevels() {
  const skillEl = $("support-skill");
  const lvEl = $("support-skill-level");
  if (!skillEl || !lvEl) return;
  const selected = supportSkillList.find(s => s.id === skillEl.value);
  const maxLv = selected?.lv ?? 0;
  lvEl.replaceChildren(...Array.from({length: maxLv}, (_, i) => new Option(`Lv ${i + 1}`, i + 1)));
  if (maxLv > 0) lvEl.value = String(maxLv);
  const convLvEl = $("support-hpconv-lv");
  if (convLvEl) {
    const convMax = selected?.hpConversionMaxLv ?? 0;
    const prevConv = convLvEl.value;
    convLvEl.replaceChildren(...Array.from({length: convMax}, (_, i) => new Option(`Lv ${i + 1}`, i + 1)));
    if (convMax > 0) {
      convLvEl.value = prevConv && Number(prevConv) <= convMax ? prevConv : String(convMax);
    }
  }
  syncSupportOptionVisibility($, supportSkillList);
}

function syncModeFields() {
  const modeVal = $("mode")?.value || "auto";
  if ($("skill-fields")) $("skill-fields").hidden = modeVal !== "skill";
  if ($("support-fields")) $("support-fields").hidden = modeVal !== "support";
  if (modeVal === "support") syncSupportOptionVisibility($, supportSkillList);
  else if ($("support-description")) $("support-description").hidden = true;
}

function renderSupportSkillSelector() {
  const skillEl = $("support-skill");
  const lvEl = $("support-skill-level");
  if (!skillEl || !lvEl) return;
  const prevSkill = skillEl.value;
  const prevLevel = lvEl.value;
  const kindTag = s => s.spAtLv5 ? "[補血／Lv.5回SP]" : s.kind === "sp" ? "[回SP]" : s.kind === "heal" ? "[補血]" : "[Buff]";
  skillEl.replaceChildren(...supportSkillList.map(s => new Option(`${kindTag(s)} ${s.name}（最高 Lv.${s.lv}）`, s.id)));
  const keptSame = supportSkillList.some(s => s.id === prevSkill);
  if (keptSame) skillEl.value = prevSkill;
  const opt = $("mode")?.querySelector('option[value="support"]');
  if (opt) opt.disabled = !supportSkillList.length;
  if (!supportSkillList.length && $("mode")?.value === "support") $("mode").value = "auto";
  fillSupportLevels();
  if (keptSame && prevLevel && [...lvEl.options].some(o => o.value === prevLevel)) {
    lvEl.value = prevLevel;
  }
  syncModeFields();
}

function renderAttackSkillSelector() {
  const prevSkill = $("skill").value;
  const prevLevel = $("skill-level").value;
  const fmtSkillOption = entry => {
    const wBadge = formatSkillWeaponBadge(entry);
    return wBadge ? `${entry.name}（限${wBadge}）` : entry.name;
  };
  $("skill").replaceChildren(...skills.map(entry => new Option(fmtSkillOption(entry), entry.id)));
  const keptSame = skills.some(s => s.id === prevSkill);
  if (keptSame) $("skill").value = prevSkill;
  $("mode").querySelector('option[value="skill"]').disabled = !skills.length;
  if (!skills.length && $("mode").value === "skill") $("mode").value = "auto";
  syncModeFields();
  fillLevels();
  if (keptSame && prevLevel && [...$("skill-level").options].some(o => o.value === prevLevel)) {
    $("skill-level").value = prevLevel;
    updateSkillPrereqHint();
  }
  const shEl = $("single-hit-skill");
  if (shEl) {
    const prevSh = shEl.value;
    shEl.replaceChildren(
      new Option("角色普攻", "__normal__"),
      ...skills.map(entry => {
        const wBadge = formatSkillWeaponBadge(entry);
        return new Option(`${entry.name}${wBadge ? ` · 限${wBadge}` : ""}（最高 Lv ${entry.lv}）`, entry.id);
      })
    );
    if (prevSh && (prevSh === "__normal__" || skills.some(s => s.id === prevSh))) shEl.value = prevSh;
    fillSingleHitLevels();
  }
}

let singleHitTestVersion = 0;
async function runSingleHitTest() {
  if (!snapshot) return;
  const monsterId = Number($("monster").value);
  const resultBox = $("single-hit-result");
  if (!monsterId) {
    resultBox.hidden = false;
    resultBox.textContent = "請先選擇目標怪物。";
    return;
  }
  const skillId = $("single-hit-skill")?.value || "__normal__";
  const level = Number($("single-hit-level")?.value || 1);
  const ver = ++singleHitTestVersion;
  const runBtn = $("single-hit-run");
  if (runBtn) runBtn.disabled = true;
  resultBox.hidden = false;
  resultBox.textContent = "單次傷害抽樣計算中…";
  try {
    const res = await engine("testSkill", {
      monsterId,
      skill: skillId,
      level,
      samples: 200,
      scenario: readScenario(),
    });
    if (ver !== singleHitTestVersion) return;
    if (!res.attempts) {
      resultBox.textContent = `「${res.skillName}」無法施放：請確認武器類型、箭矢／消耗品，或勾選「永遠滿 SP」。`;
      return;
    }
    const fmtRange = r => r ? (r.min === r.max ? format(r.min) : `${format(r.min)} ～ ${format(r.max)}`) : "—";
    const hitPct = format((res.hits / res.attempts) * 100);
    const critPct = res.critical ? format((res.critical.count / res.attempts) * 100) : "0";
    const metrics = document.createElement("div");
    metrics.className = "single-hit-metrics";
    const mk = (lbl, val) => {
      const box = document.createElement("div");
      box.className = "single-hit-metric";
      const s = document.createElement("span");
      s.textContent = lbl;
      const st = document.createElement("strong");
      st.textContent = val;
      box.append(s, st);
      return box;
    };
    metrics.append(
      mk(res.skill === "KN_BOWLINGBASH" ? "兩段合計均傷（含落空期望）" : "命中均傷（含 Miss 期望）", `${format(res.avgHitDamage)}（${format(res.avgDamage)}）`),
      mk("一般命中區間", res.normal ? `${fmtRange(res.normal)}（${res.normal.count} 次）` : "—"),
      mk(`爆擊傷害區間（${critPct}%）`, res.critical ? `${fmtRange(res.critical)}（${res.critical.count} 次）` : "—"),
      mk(
        res.skill === "__normal__" ? "命中率／二刀率" : "命中率／詠唱延遲",
        res.skill === "__normal__"
          ? `${hitPct}% ／ ${format((res.doubleProcs / res.attempts) * 100)}%`
          : `${hitPct}% ／ ${seconds(res.castMs)}・${seconds(res.delayMs)}`
      )
    );
    const meta = document.createElement("div");
    meta.className = "single-hit-meta";
    const p = res.panel;
    const headInfo = `${res.skill === "__normal__" ? res.skillName : `${res.skillName} Lv.${res.level}`} → ${res.monsterName}` +
      (p ? `（DEF ${format(p.def)}／MDEF ${format(p.mdef)} · 屬性 ×${format(p.modifier / 100)} · 卡片 ×${format(p.cardRate)}）` : "") +
      ` · 抽樣 ${res.attempts} 次（命中 ${res.hits}／未命中 ${res.misses}${res.blocked ? `／格擋 ${res.blocked}` : ""}）`;
    const rollsText = res.skill !== "KN_BOWLINGBASH" && res.sampleRolls?.length
      ? `前 ${res.sampleRolls.length} 次實測：` + res.sampleRolls.map(r => {
          if (r.miss) return "Miss";
          return `${r.crit ? "[爆]" : r.doubleAttack ? "[二刀]" : ""}${format(r.damage)}`;
        }).join("、")
      : "";
    meta.textContent = [headInfo, rollsText].filter(Boolean).join(" ｜ ");
    if (res.skill === "KN_BOWLINGBASH") {
      const details = document.createElement("details");
      details.className = "bowling-rolls";
      const summary = document.createElement("summary");
      summary.textContent = "查看前 10 次傷害明細 · 第一段 ＋ 第二段 ＝ 合計";
      const rows = document.createElement("ol");
      for (const roll of res.sampleRolls) {
        const row = document.createElement("li");
        row.textContent = (roll.parts || [roll.damage]).map(v => v ? format(v) : "Miss").join(" ＋ ") + " ＝ " + format(roll.damage);
        rows.append(row);
      }
      details.append(summary, rows);
      meta.textContent = headInfo;
      resultBox.replaceChildren(metrics, meta, details);
    } else {
      resultBox.replaceChildren(metrics, meta);
    }
  } catch (error) {
    if (ver === singleHitTestVersion) resultBox.textContent = `單次傷害測試失敗：${error.message}`;
  } finally {
    if (runBtn) runBtn.disabled = false;
  }
}

function resetHitResult() {
  singleHitTestVersion++;
  $("single-hit-result").hidden = true;
}
$("single-hit-skill").addEventListener("change", () => {
  fillSingleHitLevels();
  resetHitResult();
});
for (const id of ["single-hit-level", "monster"]) {
  $(id).addEventListener("change", resetHitResult);
}
if ($("single-hit-run")) $("single-hit-run").onclick = () => { void runSingleHitTest(); };
for (const id of ["infinite-sp", "keep-all-buffs", "override-crit", "override-aspd", "override-hit", "override-all-skills-crit"]) {
  const el = $(id);
  if (!el) continue;
  el.addEventListener("input", () => { updateAdvancedSimBadge(); scheduleStats(); scheduleSaveDpsSettings(); scheduleAutoSim(360); });
  el.addEventListener("change", () => { updateAdvancedSimBadge(); scheduleStats(); scheduleSaveDpsSettings(); scheduleAutoSim(180); });
}
if ($("clear-sim-overrides")) {
  $("clear-sim-overrides").onclick = () => {
    for (const id of ["override-crit", "override-aspd", "override-hit"]) {
      if ($(id)) $(id).value = "";
    }
    if ($("override-all-skills-crit")) $("override-all-skills-crit").checked = false;
    updateAdvancedSimBadge();
    scheduleStats();
    scheduleSaveDpsSettings();
    scheduleAutoSim(120);
  };
}

let statsVersion = 0;
let statsTimeout;
function scheduleStats() {
  simDirty = true;
  clearTimeout(statsTimeout);
  statsTimeout = setTimeout(() => { void showStats(); }, 130);
  // Keep left-rail live DPS preview & delta synced on Build/Skills/Gear/Buffs tabs
  if (activeTab !== "simulate" || !$("auto-sim-toggle")?.checked) {
    scheduleRailDps(280);
  }
}

// ── Left Sidebar Live DPS Preview & Delta Engine ───────────────────────────
let railDpsBaseline = null;
let railDpsLast = null;
let railDpsTimer = null;
let railDpsSeq = 0;

function railContextKey(options) {
  const charId = activeSavedKey || snapshot?.character?.name || "custom";
  const job = snapshot?.character?.job || "";
  const isSupport = options?.mode === "support";
  return `${charId}|${job}|${isSupport ? `sup:${options?.supportSkill || ""}` : `mob:${options?.monsterId || DUMMY_MONSTER_ID}`}`;
}

function buildSafeRailSimOptions() {
  const opts = buildCurrentSimOptions({reroll: false});
  if (opts.mode === "skill") {
    const sk = skills.find(s => s.id === opts.skill);
    if (!sk || sk.lv < 1) {
      if (skills.length > 0 && skills[0].lv > 0) {
        opts.skill = skills[0].id;
        opts.level = skills[0].lv;
      } else {
        opts.mode = "auto";
        opts.skill = undefined;
        opts.level = undefined;
      }
    } else if (!Number.isInteger(opts.level) || opts.level < 1 || opts.level > sk.lv) {
      opts.level = sk.lv;
    }
  } else if (opts.mode === "support") {
    const sup = supportSkillList.find(s => s.id === opts.supportSkill);
    if (!sup || sup.lv < 1) {
      opts.mode = "auto";
      opts.supportSkill = undefined;
      opts.supportLevel = undefined;
    } else if (!Number.isInteger(opts.supportLevel) || opts.supportLevel < 1 || opts.supportLevel > sup.lv) {
      opts.supportLevel = sup.lv;
    }
  }
  opts.trials = 6;
  return opts;
}

function updateRailDpsCard(result, options, {busy = false} = {}) {
  const card = $("rail-dps-card");
  if (!card) return;
  const busyEl = $("rail-dps-busy");
  if (busyEl) busyEl.hidden = !busy;
  if (!result) return;

  const ctxKey = railContextKey(options);
  const isSupport = Boolean(result.supportReport);
  const val = isSupport ? result.supportReport.primaryPerSecond : result.dps;
  const unit = isSupport ? ` ${result.supportReport.primaryRateUnit}` : "";
  const zenyPerKill = !isSupport ? (result.zeny?.cartTermination?.perKill ?? result.zeny?.perKill ?? null) : null;
  const zenyIsCart = Boolean(result.zeny?.cartTermination);
  const zenyEst = Boolean(result.zeny?.perKillEstimated);

  const cur = {dps: val, unit, zenyPerKill, zenyIsCart, zenyEst, contextKey: ctxKey, result, options};
  railDpsLast = cur;
  if (!railDpsBaseline || railDpsBaseline.contextKey !== ctxKey) {
    railDpsBaseline = {dps: val, unit, zenyPerKill, contextKey: ctxKey};
  }

  $("rail-dps-label").textContent = isSupport
    ? `即時 ${result.supportReport.skillName}`
    : `即時試算 DPS（${result.monster.name}）`;
  $("rail-dps-val").textContent = `${format(val)}${unit}`;

  const mobileHudDps = $("mobile-hud-dps");
  const railDiff = val - railDpsBaseline.dps;
  const railArrow = Math.abs(railDiff) < 0.5 ? "" : railDiff > 0 ? " ▲" : " ▼";
  const shortDpsText = `${isSupport ? "輔助" : "DPS"} ${format(val)}${railArrow}`;
  if (mobileHudDps) {
    mobileHudDps.textContent = shortDpsText;
    mobileHudDps.classList.toggle("is-up", railDiff >= 0.5);
    mobileHudDps.classList.toggle("is-down", railDiff <= -0.5);
  }
  mobileShell?.syncLiveDps(shortDpsText, {up: railDiff >= 0.5, down: railDiff <= -0.5});

  const deltaEl = $("rail-dps-delta");
  if (deltaEl) {
    const baseVal = railDpsBaseline.dps;
    const diff = val - baseVal;
    const pct = baseVal > 0 ? (diff / baseVal) * 100 : (diff > 0 ? 100 : 0);
    deltaEl.hidden = false;
    if (Math.abs(diff) < 0.5) {
      deltaEl.className = "compare-delta is-flat";
      deltaEl.textContent = "= 基準";
    } else {
      const sign = diff > 0 ? "+" : "";
      deltaEl.className = `compare-delta ${diff > 0 ? "is-up" : "is-down"}`;
      deltaEl.textContent = `${sign}${format(diff)} (${sign}${pct.toFixed(1)}%)`;
    }
  }

  const subParts = [];
  if (isSupport) {
    subParts.push(`Lv.${result.supportReport.level}`);
    subParts.push(`基準 ${format(railDpsBaseline.dps)}`);
  } else {
    const modeDesc = options?.mode === "skill" && options?.skill
      ? `${skills.find(s => s.id === options.skill)?.name ?? options.skill} Lv.${options.level}`
      : "掛機設定";
    subParts.push(modeDesc);
    if (result.averageKill != null) subParts.push(`首殺 ${seconds(result.averageKill)}`);
    subParts.push(`基準 ${format(railDpsBaseline.dps)}`);
  }
  $("rail-dps-sub").textContent = subParts.join(" · ");

  const zenyEl = $("rail-dps-zeny");
  if (zenyEl) {
    if (zenyPerKill != null) {
      zenyEl.hidden = false;
      const prefix = zenyIsCart ? "推車單殺 " : "單殺 ";
      zenyEl.replaceChildren(`${prefix}${zenyEst ? "約 " : ""}${Math.round(zenyPerKill).toLocaleString("zh-TW")} Z`);
      if (railDpsBaseline.zenyPerKill != null) {
        const zDiff = zenyPerKill - railDpsBaseline.zenyPerKill;
        if (Math.abs(zDiff) >= 1) {
          const zs = document.createElement("span");
          zs.className = `compare-delta ${zDiff < 0 ? "is-up" : "is-down"}`;
          zs.style.marginLeft = "0";
          zs.textContent = `${zDiff > 0 ? "+" : ""}${Math.round(zDiff).toLocaleString("zh-TW")} Z`;
          zenyEl.append(zs);
        }
      }
    } else {
      zenyEl.hidden = true;
    }
  }
}

function scheduleRailDps(delay = 280) {
  if (!snapshot || restoringDpsSettings || batchSimRunning) return;
  clearTimeout(railDpsTimer);
  railDpsTimer = setTimeout(() => {
    railDpsTimer = null;
    void runRailDpsPreview();
  }, delay);
}

async function runRailDpsPreview() {
  if (!snapshot || batchSimRunning) return;
  if (activeTab === "simulate" && $("auto-sim-toggle")?.checked) return;
  const seq = ++railDpsSeq;
  let opts;
  try {
    opts = buildSafeRailSimOptions();
  } catch {
    return;
  }
  updateRailDpsCard(null, opts, {busy: true});
  try {
    const res = await engine("simulate", opts);
    if (seq !== railDpsSeq) return;
    updateRailDpsCard(res, opts, {busy: false});
  } catch {
    if (seq === railDpsSeq) updateRailDpsCard(null, opts, {busy: false});
  }
}

function showEquipment({equipment, ammo, weaponType, attackElement, missingRuleAmmo}) {
  const req = requiredAmmoInfoForWeapon(weaponType);
  const ammoLabel = ammo ? (AMMO_TYPE_LABEL[ammo.ammoType || (req?.kind ?? "arrow")] ?? "彈藥") : (req?.label ?? "箭矢");
  const arrow = ammo
    ? `${ammo.name} ×${format(ammo.quantity)} · ${ammoLabel} ATK ${format(ammo.atk)} · ${element[ammo.element] ?? ammo.element}屬性${ammo.simulated ? "（模擬）" : ammo.manual ? "（手動）" : ammo.fromRule ? "（自動換裝）" : ammo.fromBag ? "（背包補）" : ""}`
    : req && !req.optional
      ? `⚠ 目前使用${req.weaponLabel}，尚未選擇或裝備${req.label}。`
      : "箭矢／彈藥欄為空。";
  $("ammo-summary").textContent = `${arrow} ｜ 普攻屬性：${element[attackElement] ?? attackElement}` +
    (missingRuleAmmo ? `。換裝規則指定的 ${missingRuleAmmo} 無庫存。` : "");
  $("equipment-list").replaceChildren(...(equipment.length ? equipment.map(({slot, name, refine, broken, cards}) => {
    const row = document.createElement("li");
    row.textContent = `${slot} · ${refine ? `+${refine} ` : ""}${name}${broken ? "（損壞）" : ""}` +
      (cards.length ? ` · ${cards.join("、")}` : "");
    return row;
  }) : [Object.assign(document.createElement("li"), {textContent: "目前尚未穿戴任何裝備"})]));
  syncAmmoChoiceForWeapon();
  updateSkillPrereqHint();
}

async function showStats() {
  if (!snapshot) return;
  const version = ++statsVersion;
  try {
    const preview = await engine("character", {
      scenario: readScenario(), mode: $("mode").value, monsterId: Number($("monster").value) || 0,
    });
    if (version !== statsVersion) return;
    lastPreview = preview;
    if (window.__studioQa) {
      window.__studioQa.lastPreviewAt = performance.now();
      window.__studioQa.lastPreviewCount = (window.__studioQa.lastPreviewCount ?? 0) + 1;
    }
    const {base, current, names, allocated, hasEquipOverrides, atkDetail, pet} = preview;
    lastGearStats = {base, current, allocated};
    renderGearStatTable(lastGearStats);
    const parts = [];
    if (hasEquipOverrides) parts.push("自訂裝備");
    if (pet) {
      parts.push(`寵物：${pet.name}${pet.loyal && pet.loyalText.length ? `（${pet.loyalText.join("、")}）` : pet.loyal ? "（忠誠）" : "（未忠誠）"}`);
    }
    parts.push(names.length ? names.join("、") : "無起始 Buff");
    $("stats-caption").textContent = parts.join(" · ");

    const atkFrontOrig = base["前 ATK"] ?? 0;
    const atkBackOrig = base["後 ATK"] ?? 0;
    const atkFrontAct = current?.["前 ATK"] ?? atkFrontOrig;
    const atkBackAct = current?.["後 ATK"] ?? atkBackOrig;
    const atkTotalDiff = (atkFrontAct + atkBackAct) - (atkFrontOrig + atkBackOrig);
    const atkTooltip = atkDetail
      ? `前 ATK（素質，不受體型修正）：${format(atkDetail.statusAtk)}\n後 ATK（武器 ${format(atkDetail.weaponAtk)} ＋ 裝備/Buff ${format(atkDetail.atkBonus)} ＋ 精煉 ${format(atkDetail.refineAtk)}）` +
        (atkDetail.overrefine > 0 ? `\n過精煉隨機加傷：+1～${format(atkDetail.overrefine)}` : "") +
        (atkDetail.arrowAtk > 0 ? `\n箭矢 ATK：${format(atkDetail.arrowAtk)}` : "") +
        (atkDetail.masteryAtk > 0 ? `\n武器修練固定傷害：+${format(atkDetail.masteryAtk)}` : "")
      : "";

    const kpiTiles = [];
    {
      const tile = document.createElement("div");
      tile.className = "stats-kpi-tile";
      tile.title = atkTooltip;
      const dt = document.createElement("dt");
      dt.textContent = "ATK（前 + 後）";
      const dd = document.createElement("dd");
      dd.textContent = `${format(atkFrontAct)} + ${format(atkBackAct)}`;
      if (atkTotalDiff !== 0) {
        const small = document.createElement("span");
        small.className = "delta-tag";
        small.dataset.direction = atkTotalDiff > 0 ? "up" : "down";
        small.textContent = `${atkTotalDiff > 0 ? "+" : "−"}${format(Math.abs(atkTotalDiff))}`;
        dd.append(small);
      }
      tile.append(dt, dd);
      kpiTiles.push(tile);
    }
    for (const {key, label} of [
      {key: "ASPD", label: "ASPD"},
      {key: "最大 HP", label: "HP"},
      {key: "CRIT", label: "CRIT"},
    ]) {
      const tile = document.createElement("div");
      tile.className = "stats-kpi-tile";
      const dt = document.createElement("dt");
      dt.textContent = label;
      const dd = document.createElement("dd");
      const orig = base[key];
      const active = current?.[key] ?? orig;
      dd.textContent = format(active);
      if (active !== orig) {
        const diff = active - orig;
        const small = document.createElement("span");
        small.className = "delta-tag";
        small.dataset.direction = diff > 0 ? "up" : "down";
        small.textContent = `${diff > 0 ? "+" : "−"}${format(Math.abs(diff))}`;
        dd.append(small);
      }
      tile.append(dt, dd);
      kpiTiles.push(tile);
    }
    $("stats-kpi").replaceChildren(...kpiTiles);

    $("character-stats").replaceChildren(...Object.entries(base).map(([key, original]) => {
      const cell = document.createElement("div");
      const label = document.createElement("dt");
      label.textContent = key;
      const value = document.createElement("dd");
      const active = current?.[key] ?? original;
      if (Object.hasOwn(allocated, key)) {
        const split = total => {
          const extra = total - allocated[key];
          return `${format(allocated[key])} ${extra < 0 ? "−" : "+"} ${format(Math.abs(extra))}`;
        };
        value.textContent = split(active);
        value.title = `原始：${split(original)} ＝ ${format(original)}${active !== original ? `；變更後合計：${format(active)}` : ""}`;
        if (active !== original) {
          const diff = active - original;
          const badge = document.createElement("span");
          badge.className = "delta-tag";
          badge.textContent = `${diff > 0 ? "+" : "−"}${format(Math.abs(diff))}`;
          badge.dataset.direction = diff > 0 ? "up" : "down";
          value.append(badge);
        }
      } else {
        value.textContent = format(original);
        if (key === "前 ATK" || key === "後 ATK" || key === "精煉 ATK") {
          cell.title = atkTooltip;
        }
        if (key === "精煉 ATK" && atkDetail?.overrefine > 0 && active === original) {
          value.textContent = `${format(original)} (+${format(atkDetail.overrefine)})`;
        }
        if (active !== original) {
          const updated = document.createElement("span");
          updated.className = "delta-tag";
          updated.textContent = `→ ${format(active)}`;
          updated.dataset.direction = active > original ? "up" : "down";
          value.append(updated);
        }
      }
      cell.append(label, value);
      return cell;
    }));

    showEquipment(preview);
    renderStatRadar();
    if (activeTab === "build") renderStatAllocator();
  } catch (error) {
    if (version === statsVersion) $("stats-caption").textContent = error.message;
  }
}

async function refreshAttackSkillsAndStats() {
  if (!snapshot) return;
  const [nextSkills, nextSupport] = await Promise.all([engine("skills"), engine("supportSkills")]);
  skills = nextSkills;
  supportSkillList = nextSupport;
  renderAttackSkillSelector();
  renderSupportSkillSelector();
  await showStats();
}

async function refreshDerivedCatalogs() {
  if (!snapshot) return;
  const [nextSkills, nextSupport, nextScenario, nextCatalog] = await Promise.all([
    engine("skills"),
    engine("supportSkills"),
    engine("scenario"),
    engine("equipment"),
  ]);
  skills = nextSkills;
  supportSkillList = nextSupport;
  scenario = nextScenario;
  renderScenario();
  refreshBuffSourceGroups();
  renderAttackSkillSelector();
  renderSupportSkillSelector();
  initEquipmentEditor(nextCatalog, true);
  await showStats();
}

function resolveFirstJobLv(c, jobDef, savedLv) {
  for (const value of [savedLv, c.firstJobLv]) {
    const lv = Number(value);
    if (Number.isInteger(lv) && lv >= 40 && lv <= 50) return lv;
  }
  if (jobDef?.tier !== 2 || !c.skills) return 50;
  const bd = getSkillTierBreakdown(jobDef, c.skills, c.jobLv, 50);
  if (!bd.isSecondJob) return 50;
  // Second-job points can also be spent on first-job skills.
  const left = Number(c.skillPoints);
  if (c.skillPoints != null && c.skillPoints !== "" && Number.isInteger(left) && left >= 0) {
    const lv = bd.firstSpent + bd.secondSpent + left - bd.secondCap + 1;
    if (lv >= 40 && lv <= 50 && (!bd.secondSpent || lv <= bd.firstSpent + 1)) return lv;
  }
  // Without a balance, use the highest level compatible with unlocked second skills.
  if (bd.secondSpent > 0 && bd.firstSpent >= 39) return Math.min(50, bd.firstSpent + 1);
  return 50;
}

async function applyLoadedSnapshot(nextSnapshot, {
  save = true,
  isCustom = false,
  rebirths,
  firstJobLv,
  overrides = {},
  simPreset = null,
  sourceLabel = "",
} = {}) {
  const loadId = ++snapshotLoadSeq;
  $("fields").disabled = true;
  if ($("refresh")) $("refresh").disabled = true;
  statsVersion++;
  lastSimContext = null;
  $("result").hidden = true;
  if ($("rec-results")) { $("rec-results").hidden = true; $("rec-results").replaceChildren(); }
  if ($("rec-clear-btn")) $("rec-clear-btn").hidden = true;
  if ($("rec-status")) $("rec-status").textContent = "";
  if ($("compare-record-feedback")) $("compare-record-feedback").textContent = "";
  $("status").textContent = "正在載入角色與配點資料…";
  try {
    await Promise.all([ensureTargets(), ensureBuilder()]);
    if (loadId !== snapshotLoadSeq) return;
    snapshot = normalizeSnapshot(nextSnapshot);
    currentIsCustom = Boolean(isCustom);
    originalImportedSnapshot = isCustom ? null : structuredClone(snapshot);
    const jobDef = jobMap.get(snapshot.character.job);
    const inferredRebirths = inferRebirthsFromSnapshot(snapshot, jobDef);
    const resolvedRebirths = rebirths == null
      ? inferredRebirths
      : (!isCustom && snapshot.character?.rebirth && inferredRebirths > rebirths ? inferredRebirths : rebirths);
    currentRebirths = Math.max(0, Math.min(MAX_REBIRTHS, Math.trunc(resolvedRebirths)));
    currentFirstJobLv = resolveFirstJobLv(snapshot.character, jobDef, firstJobLv ?? nextSnapshot.firstJobLv);
    selectedSkillId = null;

    const [nextSkills, nextSupport, nextScenario, nextCatalog] = await Promise.all([
      engine("skills"),
      engine("supportSkills"),
      engine("scenario"),
      engine("equipment"),
    ]);
    if (loadId !== snapshotLoadSeq) return;
    skills = nextSkills;
    supportSkillList = nextSupport;
    scenario = nextScenario;
    renderScenario();
    equipOverrides = overrides ? structuredClone(overrides) : {};
    selectedSlot = null;
    initEquipmentEditor(nextCatalog, true);
    renderAttackSkillSelector();
    renderSupportSkillSelector();
    fillMonsters();
    if (simPreset && typeof simPreset === "object") {
      restoreDpsSettings(simPreset);
      dpsSettingsHydrated = true;
      renderComparePanel();
    } else if (!dpsSettingsHydrated) {
      restoreDpsSettings(initialDpsSettings);
      dpsSettingsHydrated = true;
      renderComparePanel();
    }
    // A new game snapshot has its own buff order. Never reuse indices from
    // a different character. Explicit saved builds retain their selection.
    if (!isCustom && !simPreset) {
      for (const box of $("active-buffs").querySelectorAll("input")) box.checked = true;
    }
    syncActiveBuffControls();
    filterEffects("buff");
    renderBuildTab();
    renderSkillTree();
    refreshBuffSourceGroups();
    updateBuildValidationUi();
    renderBuildProgressBar();

    if (save && !isExtension) {
      upsertSavedCharacter(snapshot, {
        isCustom: currentIsCustom,
        rebirths: currentRebirths,
        firstJobLv: currentFirstJobLv,
        overrides: equipOverrides,
        simPreset: dpsSettingsHydrated ? collectDpsSettings() : simPreset,
      });
    } else if (!isExtension) {
      markBuildClean();
      renderSavedBar();
    }
    if (!isExtension) $("import-drawer").hidden = true;
    $("fields").disabled = false;
    $("status").textContent = sourceLabel ? `已載入「${snapshot.character.name}」（${sourceLabel}）。` : "";
    updateAdvancedSimBadge();
    updateLiveDpsBar();
    await showStats();
    if (loadId !== snapshotLoadSeq) return;
    if (activeTab === "simulate" && $("auto-sim-toggle")?.checked) {
      scheduleAutoSim(160);
    }
  } catch (error) {
    if (loadId === snapshotLoadSeq) $("status").textContent = error.message;
  } finally {
    if (loadId === snapshotLoadSeq && $("refresh")) $("refresh").disabled = false;
  }
}

async function loadFromExtension() {
  $("fields").disabled = $("refresh").disabled = true;
  statsVersion++;
  lastSimContext = null;
  $("result").hidden = true;
  if ($("rec-results")) { $("rec-results").hidden = true; $("rec-results").replaceChildren(); }
  if ($("rec-clear-btn")) $("rec-clear-btn").hidden = true;
  if ($("rec-status")) $("rec-status").textContent = "";
  if ($("compare-record-feedback")) $("compare-record-feedback").textContent = "";
  $("status").textContent = "正在讀取遊戲分頁角色資料…";
  try {
    const [loadedSnap] = await Promise.all([readCharacterFromExtension(), ensureTargets(), ensureBuilder()]);
    await applyLoadedSnapshot(loadedSnap, {save: false, isCustom: false});
  } catch (error) {
    $("role").textContent = "尚未讀取角色";
    $("status").textContent = error.message;
    $("refresh").disabled = false;
  }
}

function showDefense(defense, trials, invincible = false) {
  $("defense").hidden = !defense;
  if (!defense) return;
  $("taken").textContent = format(defense.averageDamage);
  $("incoming-dps").textContent = format(defense.damagePerSecond);
  $("survival").textContent = invincible
    ? `角色不死模式（HP 最低維持 1）· 期末平均 HP ${format(defense.endingHp)}`
    : `存活 ${trials - defense.deaths}／${trials} 次 · 期末平均 HP ${format(defense.endingHp)}` +
      (defense.averageDeath === null ? "" : ` · 倒下樣本平均撐 ${seconds(defense.averageDeath)}`);
  $("incoming-sources").textContent = defense.received.length
    ? `平均承傷來源：${defense.received.map(({name, average}) => `${name} ${format(average)}`).join(" · ")}`
    : "這些樣本中沒有受到怪物傷害。";
}

function showTimeline(timeline, total) {
  $("timeline-title").textContent = total > timeline.length
    ? `對戰紀錄 · 第 1 次模擬（前 ${timeline.length} 筆）`
    : "對戰紀錄 · 第 1 次模擬";
  $("timeline").replaceChildren(...timeline.map(({at, text, hp, sp, kind}) => {
    const row = document.createElement("li");
    row.dataset.kind = kind;
    const time = document.createElement("time");
    time.textContent = (at / 1000).toFixed(2).padStart(6, "0");
    const content = document.createElement("span");
    content.textContent = text;
    const health = document.createElement("span");
    health.className = "log-hp";
    health.textContent = `HP ${format(hp)} · SP ${format(sp)}`;
    row.append(time, content, health);
    return row;
  }));
}

function renderSongEffects(songs) {
  const block = $("song-effects");
  block.hidden = !songs.length;
  const labels = {flee:"迴避", perfectDodge:"完全迴避", songHaste:"攻速加成", castRate:"詠唱時間",
    delayRate:"施放延遲", maxHpRate:"最大 HP", hit:"命中", crit:"暴擊", maxSpRate:"最大 SP", useSpRate:"SP 消耗"};
  const percent = new Set(["perfectDodge", "songHaste", "castRate", "delayRate", "maxHpRate", "maxSpRate", "useSpRate"]);
  $("song-breakdown").replaceChildren(...songs.map(song => {
    const row = document.createElement("li");
    const effects = Object.entries(song.bonuses).map(([key, value]) =>
      `${labels[key] ?? key} ${value >= 0 ? "+" : ""}${format(value)}${percent.has(key) ? "%" : ""}`);
    if (song.heal > 0) effects.push(`每 ${seconds(song.interval)}回復 ${format(song.heal)} HP`);
    row.textContent = `${song.name} · ${effects.join("、")}`;
    return row;
  }));
}

function updateLiveDpsBar({busy = false} = {}) {
  const bar = $("live-dps-bar");
  const valEl = $("live-dps-val");
  const deltaEl = $("live-dps-delta");
  const busyEl = $("live-dps-busy");
  const metaEl = $("live-dps-meta");
  const resDeltaEl = $("result-dps-delta");
  if (busyEl) busyEl.hidden = !busy;
  if (bar) bar.classList.toggle("is-updating", busy);
  if ($("result")) $("result").classList.toggle("is-updating", busy);
  if (!valEl || !metaEl) return;

  const lblEl = $("live-dps-label");
  if (!lastSimContext) {
    if (lblEl) lblEl.textContent = $("mode")?.value === "support" ? "輔助效率" : "對王 DPS";
    valEl.textContent = "—";
    if (deltaEl) deltaEl.hidden = true;
    if (resDeltaEl) resDeltaEl.hidden = true;
    metaEl.textContent = "切換裝備或條件將自動試算，或點右側「立即試算」";
    return;
  }

  const sr = lastSimContext.supportReport;
  if (sr) {
    if (lblEl) lblEl.textContent = sr.primaryLabel;
    valEl.textContent = `${format(Math.round(sr.primaryTotal))} ${sr.primaryUnit}`;
    const partyTxt = sr.partyTotal != null ? ` · ${sr.allyCount}人共 ${format(Math.round(sr.partyTotal))} ${sr.primaryUnit}` : "";
    metaEl.textContent = `${sr.skillName} Lv.${sr.level} · 平均 ${format(sr.primaryPerSecond)} ${sr.primaryRateUnit}${partyTxt} · 施放 ${format(sr.primaryCasts)} 次`;
  } else {
    if (lblEl) lblEl.textContent = "對王 DPS";
    valEl.textContent = format(lastSimContext.dps);
    const ttkStr = lastSimContext.averageKill == null ? "未擊殺" : seconds(lastSimContext.averageKill);
    metaEl.textContent = `${lastSimContext.monsterName} · ${lastSimContext.modeLabel} · 首殺 ${ttkStr} · 命 ${format(lastSimContext.hit)}% 爆 ${format(lastSimContext.crit)}% 速 ${format(lastSimContext.aspd)}`;
  }

  const baseline = compareRecords.find(r => r.id === compareBaselineId) ?? compareRecords[0] ?? null;
  const applyDelta = el => {
    if (!el) return;
    if (!baseline) {
      el.hidden = true;
      return;
    }
    const diff = lastSimContext.dps - baseline.dps;
    const pct = baseline.dps > 0 ? (diff / baseline.dps) * 100 : null;
    const dir = Math.abs(diff) < 0.01 ? "is-flat" : (diff > 0 ? "is-up" : "is-down");
    el.hidden = false;
    el.className = `compare-delta ${dir}`;
    if (Math.abs(diff) < 0.01) {
      el.textContent = `＝ 基準`;
    } else {
      const sign = diff > 0 ? "+" : "";
      el.textContent = pct == null
        ? `${sign}${format(diff)}`
        : `${sign}${format(diff)} (${sign}${format(pct)}%)`;
    }
    el.title = `與比較基準「${baseline.label}」（${format(baseline.dps)}）相比`;
  };
  applyDelta(deltaEl);
  applyDelta(sr ? $("support-result-delta") : resDeltaEl);
}

function show(result, {scroll = false} = {}) {
  const {monster, panel, lines, supportReport} = result;
  if (supportReport) {
    $("target").textContent = `${supportReport.skillName} Lv.${supportReport.level}（輔助模擬）`;
    $("monster-stats").textContent = `${supportReport.seconds} 秒實測 · 自身 MaxHP ${format(supportReport.casterMaxHp)}／MaxSP ${format(supportReport.casterMaxSp)} · INT ${supportReport.casterInt}／DEX ${supportReport.casterDex}`;
    if ($("combat-result-body")) $("combat-result-body").hidden = true;
    if ($("support-result")) {
      $("support-result").hidden = false;
      renderSupportResult($("support-result"), supportReport, {format, seconds});
    }
    renderSongEffects(result.songs);
    showDefense(null, result.trials, false);
    showTimeline(result.timeline, result.timelineCount);
    dpsStageCtrl?.stop();
    if ($("dps-combat-stage")) $("dps-combat-stage").hidden = true;
    $("result").hidden = false;
    renderBuildProgressBar();
    if (scroll) $("result").scrollIntoView({behavior: "smooth", block: "nearest"});
    return;
  }
  if ($("support-result")) $("support-result").hidden = true;
  if ($("combat-result-body")) $("combat-result-body").hidden = false;
  $("target").textContent = `${monster.name} · Lv ${monster.lv}`;
  $("monster-stats").textContent = `HP ${format(monster.hp)} · ${element[panel.elementTarget] ?? panel.elementTarget} ${panel.elementLvTarget} · ${race[monster.race] ?? monster.race} · ${size[monster.size]} · DEF ${format(panel.def)}／MDEF ${format(panel.mdef)}`;
  $("dps").textContent = format(result.dps);
  $("ttk").textContent = result.averageKill == null ? "未擊殺" : seconds(result.averageKill);
  $("kpi-cardrate").textContent = `×${format(panel.cardRate)}`;
  $("kpi-combat").textContent = `${format(panel.hit)}% ／ ${format(panel.crit)}% ／ ${format(panel.aspd)}`;
  $("summon-dps-grid").hidden = result.summons.count === 0;
  $("summon-dps").textContent = format(result.summons.dps);
  $("combined-dps").textContent = format(result.summons.totalDps);
  $("summon-summary").hidden = result.summons.count === 0;
  $("summon-summary").textContent = `${result.trials} 次合計召喚 ${format(result.summons.count)} 隻、擊倒 ${format(result.summons.kills)} 隻`;

  // Zeny consumption summary (Cart Termination / Mammonite / Maximize Overthrust)
  const zenyInfo = result.zeny;
  const zenyGrid = $("zeny-cost-grid");
  const zenySummaryEl = $("zeny-cost-summary");
  if (zenyGrid && zenySummaryEl) {
    if (zenyInfo && zenyInfo.total > 0) {
      zenyGrid.hidden = false;
      const fmtZ = v => `${Math.round(v).toLocaleString("zh-TW")} Z`;
      const cart = zenyInfo.cartTermination;
      const focus = cart || zenyInfo;
      $("zeny-kill-label").textContent = cart ? "單次擊殺手推車消耗" : "單次擊殺技能消耗";
      if (focus.perKill != null) {
        $("zeny-per-kill").textContent = `${focus.perKillEstimated ? "約 " : ""}${fmtZ(focus.perKill)}`;
        const parts = [];
        if (cart?.castsPerKill != null) {
          parts.push(`平均 ${format(cart.castsPerKill)} 次 × ${fmtZ(cart.unitZeny)}`);
        } else if (zenyInfo.bySkill?.length === 1 && zenyInfo.bySkill[0].castsPerKill != null) {
          parts.push(`平均 ${format(zenyInfo.bySkill[0].castsPerKill)} 次 × ${fmtZ(zenyInfo.bySkill[0].unitZeny)}`);
        }
        if (focus.perKillMin != null && focus.perKillMax != null) {
          parts.push(focus.perKillMin === focus.perKillMax
            ? `每次固定 ${fmtZ(focus.perKillMin)}`
            : `區間 ${fmtZ(focus.perKillMin)}～${fmtZ(focus.perKillMax)}`);
        } else if (focus.perKillEstimated) {
          parts.push(`${result.seconds} 秒未擊殺，依王血量與 DPS 推估`);
        }
        $("zeny-kill-sub").textContent = parts.join(" · ");
      } else {
        $("zeny-per-kill").textContent = "—（測試木樁）";
        $("zeny-kill-sub").textContent = zenyInfo.perMillionDamage != null
          ? `每 100 萬傷害消耗 ${fmtZ(zenyInfo.perMillionDamage)}`
          : "請切換至一般魔物或 MVP 以試算單殺消耗";
      }

      $("zeny-rate-label").textContent = cart && zenyInfo.bySkill.length === 1
        ? "手推車每秒消耗"
        : "技能總 Zeny／秒";
      $("zeny-per-sec").textContent = `${fmtZ(zenyInfo.perSecond)}/秒`;
      const rateParts = [`${result.seconds} 秒平均 ${fmtZ(zenyInfo.total)}`];
      if (zenyInfo.kills > 0) rateParts.push(`平均擊殺 ${format(zenyInfo.kills / result.trials)} 隻`);
      else if (zenyInfo.perMillionDamage != null) rateParts.push(`每百萬傷 ${fmtZ(zenyInfo.perMillionDamage)}`);
      $("zeny-rate-sub").textContent = rateParts.join(" · ");

      if (zenyInfo.bySkill.length > 1) {
        zenySummaryEl.hidden = false;
        const skillBreakdown = zenyInfo.bySkill.map(s => {
          const pk = s.perKill != null ? `（單殺 ${zenyInfo.perKillEstimated ? "約 " : ""}${fmtZ(s.perKill)}）` : "";
          return `${s.name} ${fmtZ(s.unitZeny)}/次 × ${format(s.castsPerTrial)} 次${pk}`;
        }).join("；");
        const totalPerKillNote = zenyInfo.perKill != null
          ? `全部技能合計單殺 ${zenyInfo.perKillEstimated ? "約 " : ""}${fmtZ(zenyInfo.perKill)} · `
          : "";
        zenySummaryEl.textContent = `Zeny 消耗明細：${totalPerKillNote}${skillBreakdown}`;
      } else {
        zenySummaryEl.hidden = true;
      }
    } else {
      zenyGrid.hidden = true;
      zenySummaryEl.hidden = true;
    }
  }

  $("summary").textContent = `${result.trials} 次 × ${result.seconds} 秒 · ${result.killedTrials} 次完成首殺 · 期末平均 SP ${format(result.endingSp)}${result.mobDefense ? " · 含怪物防禦技" : " · 關閉怪物防禦技"}${result.noSummons ? " · 不含召喚小怪" : ""}${result.invincible ? " · 角色不死" : ""}${result.infiniteSp ? " · 永遠滿 SP" : ""}${result.keepAllBuffs ? " · Buff 不掉" : ""}`;
  const diag = buildDpsDiagnostics(result, {elementMap: element, raceMap: race, sizeMap: size, fmt: format});
  const combatEl = $("combat-stats");
  combatEl.replaceChildren();
  if (diag.zeroReason) {
    const specificIssue = diagnoseAmmoOrWeaponIssue();
    const alertDiv = document.createElement("div");
    alertDiv.className = "alert-error";
    alertDiv.style.marginBottom = "8px";
    alertDiv.textContent = specificIssue
      ? `⚠ 有效傷害為 0：${specificIssue.message}`
      : `⚠ ${diag.zeroReason}`;
    combatEl.append(alertDiv);
  }
  combatEl.append(`起始普攻：${diag.breakdown} · 攻擊間隔 ${seconds(panel.interval)}`);
  const normalAttacks = result.normalAttacks;
  if (normalAttacks?.doubleProcs) {
    $("combat-stats").append(document.createElement("br"),
      `二刀連擊：觸發 ${format(normalAttacks.doubleProcs)} 次，命中 ${format(normalAttacks.doubleLanded)} 次（${result.trials} 次試算合計）`);
  }
  if (normalAttacks?.right && normalAttacks.left) {
    const handRange = ({min, max}) => min === max ? format(min) : `${format(min)}～${format(max)}`;
    $("combat-stats").append(document.createElement("br"),
      `雙持單次傷害（防禦技能結算前）：右手 ${handRange(normalAttacks.right)} ／ 左手 ${handRange(normalAttacks.left)}`);
  }

  const zenyByName = new Map((result.zeny?.bySkill ?? []).map(s => [s.name, s]));
  const share = lines.reduce((sum, entry) => sum + entry.share, 0);
  const displayed = result.dps > 0 && share < 0.999 ? [...lines, {name: "其他傷害", share: 1 - share, casts: 0}] : lines;
  $("damage").replaceChildren(...displayed.map(entry => {
    const row = document.createElement("tr");
    const timing = entry.casts ? [entry.castMs, entry.delayMs, entry.cooldownMs]
      .map(value => seconds(value / entry.casts)).join("／") : "—";
    const range = hit => hit.min === hit.max ? format(hit.min) : `${format(hit.min)}～${format(hit.max)}`;
    const damage = [entry.normal && `一般 ${range(entry.normal)}`, entry.critical && `爆擊 ${range(entry.critical)}`]
      .filter(Boolean).join("\n") || "—";

    const c1 = document.createElement("td");
    c1.textContent = entry.name;
    const zSkill = zenyByName.get(entry.name);
    if (zSkill?.unitZeny > 0) {
      const zTag = document.createElement("span");
      zTag.className = "damage-zeny-tag";
      zTag.textContent = `${Math.round(zSkill.unitZeny).toLocaleString("zh-TW")} Z/次`;
      c1.append(zTag);
    }

    const c2 = document.createElement("td");
    const wrap = document.createElement("div");
    wrap.className = "share-bar-wrap";
    const pct = Math.max(0, Math.min(100, entry.share * 100));
    const bar = document.createElement("div");
    bar.className = "share-bar";
    const fill = document.createElement("div");
    fill.className = "share-bar-fill";
    fill.style.width = `${pct.toFixed(1)}%`;
    bar.append(fill);
    const pctText = document.createElement("span");
    pctText.textContent = `${format(pct)}%`;
    wrap.append(bar, pctText);
    c2.append(wrap);

    const c3 = document.createElement("td");
    c3.textContent = damage;

    const c4 = document.createElement("td");
    c4.textContent = timing;

    row.append(c1, c2, c3, c4);
    return row;
  }));
  renderSongEffects(result.songs);
  showDefense(result.defense, result.trials, result.invincible);
  showTimeline(result.timeline, result.timelineCount);
  if ($("dps-combat-stage")) {
    if (!dpsStageCtrl) {
      dpsStageCtrl = createDpsStageController($("dps-combat-stage"), {
        onRequestImportPack: () => {
          const d = $("resource-pack-drawer");
          if (d) {
            d.hidden = false;
            d.scrollIntoView({behavior: "smooth", block: "nearest"});
          }
        },
      });
    }
    const maxHpStat = lastPreview?.stats?.find?.(s => s.label === "MaxHP")?.value;
    const maxSpStat = lastPreview?.stats?.find?.(s => s.label === "MaxSP")?.value;
    const firstHp = result.timeline?.find?.(e => Number.isFinite(Number(e.hp)) && Number(e.hp) > 0)?.hp;
    const firstSp = result.timeline?.find?.(e => Number.isFinite(Number(e.sp)) && Number(e.sp) > 0)?.sp;
    const weaponEntry = effectiveSlotEntry("weapon");
    const weaponDef = weaponEntry ? itemMap.get(weaponEntry.itemId) : null;
    const shieldEntry = effectiveSlotEntry("shield");
    const skillNameToId = new Map();
    for (const j of (builderInfo?.jobs || [])) {
      for (const st of (j.skillTree || [])) {
        if (st?.name && st?.id && !skillNameToId.has(st.name)) skillNameToId.set(st.name, st.id);
      }
    }
    for (const sk of [...(skills || []), ...(supportSkillList || [])]) {
      if (sk?.name && sk?.id) skillNameToId.set(sk.name, sk.id);
    }
    const curJobTree = jobMap.get(snapshot?.character?.job)?.skillTree || [];
    for (const st of curJobTree) {
      if (st?.name && st?.id) skillNameToId.set(st.name, st.id);
    }
    dpsStageCtrl?.loadSimulation(result, {
      charName: snapshot?.character?.name || "冒險者",
      jobId: snapshot?.character?.job || "novice",
      sex: snapshot?.appearance?.sex || snapshot?.character?.sex || "m",
      hair: snapshot?.appearance?.hair ?? snapshot?.character?.hair ?? 1,
      hairColor: snapshot?.appearance?.hairColor ?? snapshot?.character?.hairColor ?? 0,
      riding: Boolean(snapshot?.character?.riding),
      cart: Boolean(snapshot?.cart),
      falcon: Boolean(snapshot?.character?.falcon),
      headgear: {
        top: effectiveSlotEntry("headTop")?.itemId,
        mid: effectiveSlotEntry("headMid")?.itemId,
        low: effectiveSlotEntry("headLow")?.itemId,
      },
      weaponId: weaponEntry?.itemId ?? null,
      weaponType: weaponDef?.weaponType || "",
      hasShield: Boolean(shieldEntry),
      monsterId: Number($("monster")?.value) || 0,
      mapId: snapshot?.config?.lockMap || "",
      maxHp: Number(maxHpStat) || Number(firstHp) || 10000,
      maxSp: Number(maxSpStat) || Number(firstSp) || 1000,
      skillNameToId,
      skillLevels: snapshot?.character?.skills || {},
    });
  }
  $("result").hidden = false;
  renderBuildProgressBar();
  if (scroll) $("result").scrollIntoView({behavior: "smooth", block: "nearest"});
}

// =========================================================================
// Equipment DPS Comparison (Tab 5)
// =========================================================================

function snapshotAllGearSlots() {
  const out = {};
  if (!equipCatalog) return out;
  for (const {id, name} of equipCatalog.slots) {
    const entry = effectiveSlotEntry(id);
    if (!entry) {
      out[id] = {slotId: id, slotName: name, itemId: null, refine: 0, cards: [], text: "（無裝備）"};
    } else {
      out[id] = {
        slotId: id,
        slotName: name,
        itemId: entry.itemId,
        refine: entry.refine ?? 0,
        cards: [...(entry.cards ?? [])].filter(Boolean),
        text: formatGearEntryShort(entry),
      };
    }
  }
  return out;
}

function gearSlotSnapEqual(a, b) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  if ((a.itemId ?? null) !== (b.itemId ?? null)) return false;
  if ((a.refine ?? 0) !== (b.refine ?? 0)) return false;
  const ac = a.cards ?? [];
  const bc = b.cards ?? [];
  return ac.length === bc.length && ac.every((v, i) => v === bc[i]);
}

function describeSimMode(options) {
  if (options.mode === "normal") return "純普攻";
  if (options.mode === "skill") {
    const sk = skills.find(s => s.id === options.skill);
    return `${sk?.name ?? options.skill} Lv.${options.level}`;
  }
  if (options.mode === "support") {
    const sk = supportSkillList.find(s => s.id === options.skill);
    return `${sk?.name ?? options.skill} Lv.${options.level}（輔助）`;
  }
  return "依掛機設定";
}

function captureSimContext(result, options) {
  const jobDef = jobMap.get(snapshot?.character?.job);
  const stats = lastPreview?.current ?? lastPreview?.base ?? null;
  const gearSnapshot = snapshotAllGearSlots();
  const slotOrder = equipCatalog ? equipCatalog.slots.map(s => s.id) : [];
  const orderedPinned = slotOrder.filter(id => pinnedSlots.has(id));
  const def = result.defense;
  const incomingDps = def && def.engagedMs > 0 ? (def.totalDamage / (def.engagedMs / 1000)) : null;
  return {
    characterName: snapshot?.character?.name ?? "角色",
    jobId: snapshot?.character?.job ?? "",
    jobName: jobDef?.name ?? snapshot?.character?.job ?? "",
    characterKey: `${snapshot?.character?.name ?? ""}#${snapshot?.character?.job ?? ""}`,
    monsterId: options.monsterId,
    monsterName: result.monster.name,
    monsterLv: result.monster.lv,
    mode: options.mode,
    skill: options.skill,
    level: options.level,
    modeLabel: describeSimMode(options),
    seconds: result.seconds,
    seed: result.seed,
    mobDefense: Boolean(result.mobDefense),
    counterattack: Boolean(options.counterattack),
    noSummons: Boolean(result.noSummons),
    invincible: Boolean(result.invincible),
    infiniteSp: Boolean(result.infiniteSp),
    keepAllBuffs: Boolean(result.keepAllBuffs),
    simOverridesSig: JSON.stringify(options.scenario?.simOverrides ?? null),
    dummySig: options.monsterId === DUMMY_MONSTER_ID ? JSON.stringify(options.scenario?.dummy ?? null) : "",
    dps: result.dps,
    supportReport: result.supportReport ? structuredClone(result.supportReport) : null,
    summonDps: result.summons?.count ? result.summons.dps : 0,
    combinedDps: result.summons?.count ? result.summons.totalDps : result.dps,
    averageKill: result.averageKill,
    killedTrials: result.killedTrials,
    trials: result.trials,
    zenyPerKill: result.zeny?.cartTermination?.perKill ?? result.zeny?.perKill ?? null,
    zenyPerKillEstimated: Boolean(result.zeny?.perKillEstimated),
    zenyPerSecond: result.zeny?.perSecond ?? null,
    zenyIsCart: Boolean(result.zeny?.cartTermination),
    cardRate: result.panel.cardRate,
    hit: result.panel.hit,
    crit: result.panel.crit,
    aspd: result.panel.aspd,
    atkFront: stats?.["前 ATK"] ?? null,
    atkBack: stats?.["後 ATK"] ?? null,
    matk: stats?.["MATK"] ?? null,
    incomingDps,
    gearSnapshot,
    slotOrder,
    overrides: structuredClone(equipOverrides),
    pinnedSlotsAtRecord: orderedPinned,
  };
}

function buildAutoCompareLabel(ctx) {
  const focusSlots = ctx.pinnedSlotsAtRecord.length
    ? ctx.pinnedSlotsAtRecord
    : Object.keys(ctx.overrides).length
      ? ctx.slotOrder.filter(id => Object.hasOwn(ctx.overrides, id))
      : ["weapon"];
  const parts = focusSlots.slice(0, 3).map(slotId => {
    const g = ctx.gearSnapshot[slotId];
    return g ? `${g.slotName}：${g.text}` : "";
  }).filter(Boolean);
  if (focusSlots.length > 3) parts.push(`等 ${focusSlots.length} 部位`);
  return parts.length ? parts.join(" ／ ") : `配裝方案 #${compareNextId}`;
}

function saveCompareRecords() {
  try {
    const trimmed = compareRecords.slice(-50);
    if (trimmed.length !== compareRecords.length) compareRecords = trimmed;
    localStorage.setItem(DPS_COMPARE_STORAGE_KEY, JSON.stringify({
      baselineId: compareBaselineId,
      records: compareRecords,
    }));
  } catch {}
}

function readEffectsRaw(containerId) {
  const el = $(containerId);
  if (!el) return [];
  return [...el.querySelectorAll(".effect-row")]
    .filter(row => row.querySelector(".effect-toggle")?.checked)
    .sort((a, b) => Number(a.dataset.buffOrder ?? 0) - Number(b.dataset.buffOrder ?? 0))
    .map(row => {
      const settings = buffSettingsFor(row);
      return {
        id: row.dataset.effect,
        params: Object.fromEntries(
          [...(settings?.querySelectorAll("[data-parameter]") ?? [])].map(input => [input.dataset.parameter, input.value])
        ),
      };
    });
}

function applyEffectsRaw(containerId, savedList) {
  const el = $(containerId);
  if (!el || !Array.isArray(savedList)) return;
  const map = new Map(savedList.filter(x => x && typeof x.id === "string").map(x => [x.id, x.params ?? {}]));
  const isBuff = containerId === "extra-buffs";
  for (const row of el.querySelectorAll(".effect-row")) {
    const cb = row.querySelector(".effect-toggle");
    const fs = buffSettingsFor(row);
    if (!cb || !fs) continue;
    const savedParams = map.get(row.dataset.effect);
    const blocked = isBuff && getBuffRestriction(row.dataset.effect).restricted;
    if (savedParams && !blocked) {
      cb.checked = true;
      fs.hidden = isBuff;
      fs.disabled = isBuff;
      for (const input of fs.querySelectorAll("[data-parameter]")) {
        const val = savedParams[input.dataset.parameter];
        if (val !== undefined && val !== null && val !== "") {
          input.value = String(val);
          clampEffectParamInput(input, {commit: true});
        }
      }
      row._syncAeternaFields?.();
    } else {
      cb.checked = false;
      fs.hidden = fs.disabled = true;
      row._syncAeternaFields?.();
    }
    if (isBuff) updateBuffCard(row);
  }
}

function collectDpsSettings() {
  return {
    monsterId: $("monster")?.value ?? "",
    mode: $("mode")?.value ?? "auto",
    skill: $("skill")?.value ?? "",
    skillLevel: $("skill-level")?.value ?? "",
    supportSkill: $("support-skill")?.value ?? "",
    supportSkillLevel: $("support-skill-level")?.value ?? "",
    supportOptions: readSupportOptions($),
    seconds: $("seconds")?.value ?? "60",
    ammoItemId: $("ammo-choice")?.value ?? "",
    mobDefense: Boolean($("mob-defense")?.checked),
    counterattack: Boolean($("counterattack")?.checked),
    noSummons: Boolean($("no-summons")?.checked),
    invincible: Boolean($("invincible")?.checked),
    infiniteSp: Boolean($("infinite-sp")?.checked),
    keepAllBuffs: Boolean($("keep-all-buffs")?.checked),
    overrideCrit: $("override-crit")?.value ?? "",
    overrideAspd: $("override-aspd")?.value ?? "",
    overrideHit: $("override-hit")?.value ?? "",
    overrideAllSkillsCrit: Boolean($("override-all-skills-crit")?.checked),
    keepActiveBuffs: Boolean($("keep-active-buffs")?.checked),
    autoBuffs: Boolean($("auto-buffs")?.checked),
    quickActiveBuffs: Boolean($("quick-active-buffs")?.checked),
    activeBuffIndices: [...($("active-buffs")?.querySelectorAll("input:checked") ?? [])].map(i => Number(i.value)),
    soulChange: {
      enabled: Boolean($("soul-change")?.checked),
      trigger: $("soul-change-trigger")?.value ?? "interval",
      interval: $("soul-change-interval")?.value ?? "10",
      threshold: $("soul-change-threshold")?.value ?? "30",
      dex: $("soul-change-dex")?.value ?? "80",
      hp: $("soul-change-hp")?.value ?? "5000",
      sp: $("soul-change-sp")?.value ?? "1000",
      minSp: $("soul-change-min-sp")?.value ?? "500",
      healAmount: $("soul-change-heal-amount")?.value ?? "1000",
      healInterval: $("soul-change-heal-interval")?.value ?? "5",
    },
    extraBuffs: readEffectsRaw("extra-buffs"),
    monsterStatuses: readEffectsRaw("monster-statuses"),
    dummy: readDummyConfig(),
    compareAutoRecord: Boolean($("compare-auto-record")?.checked),
    autoSim: Boolean($("auto-sim-toggle")?.checked ?? true),
  };
}

function saveDpsSettings() {
  if (!dpsSettingsHydrated || restoringDpsSettings) return;
  try {
    localStorage.setItem(DPS_SETTINGS_STORAGE_KEY, JSON.stringify(collectDpsSettings()));
  } catch {}
}

function scheduleSaveDpsSettings() {
  if (!dpsSettingsHydrated || restoringDpsSettings) return;
  clearTimeout(dpsSettingsSaveTimer);
  dpsSettingsSaveTimer = setTimeout(saveDpsSettings, 120);
}

function restoreDpsSettings(saved) {
  if (!saved || typeof saved !== "object") return;
  restoringDpsSettings = true;
  try {
    if (saved.dummy && typeof saved.dummy === "object") {
      applyDummyForm(saved.dummy);
    }
    if (saved.monsterId && [...$("monster").options].some(o => o.value === String(saved.monsterId))) {
      $("monster").value = String(saved.monsterId);
      updateMonsterPreview();
    }
    if (saved.seconds && [...$("seconds").options].some(o => o.value === String(saved.seconds))) {
      $("seconds").value = String(saved.seconds);
    }
    if (saved.ammoItemId && [...$("ammo-choice").options].some(o => o.value === String(saved.ammoItemId))) {
      $("ammo-choice").value = String(saved.ammoItemId);
    }
    if (saved.mode && [...$("mode").options].some(o => o.value === saved.mode && !o.disabled)) {
      $("mode").value = saved.mode;
    }
    if (saved.skill && skills.some(s => s.id === saved.skill)) {
      $("skill").value = saved.skill;
      fillLevels();
      if (saved.skillLevel && [...$("skill-level").options].some(o => o.value === String(saved.skillLevel))) {
        $("skill-level").value = String(saved.skillLevel);
      }
    }
    if (saved.supportSkill && supportSkillList.some(s => s.id === saved.supportSkill)) {
      $("support-skill").value = saved.supportSkill;
      fillSupportLevels();
      if (saved.supportSkillLevel && [...$("support-skill-level").options].some(o => o.value === String(saved.supportSkillLevel))) {
        $("support-skill-level").value = String(saved.supportSkillLevel);
      }
    }
    if (saved.supportOptions) applySupportOptions($, saved.supportOptions);
    syncModeFields();
    updateSkillPrereqHint();

    if (typeof saved.mobDefense === "boolean") $("mob-defense").checked = saved.mobDefense;
    if (typeof saved.counterattack === "boolean") $("counterattack").checked = saved.counterattack;
    if (typeof saved.noSummons === "boolean") $("no-summons").checked = saved.noSummons;
    if (typeof saved.infiniteSp === "boolean" && $("infinite-sp")) $("infinite-sp").checked = saved.infiniteSp;
    if (typeof saved.keepAllBuffs === "boolean" && $("keep-all-buffs")) $("keep-all-buffs").checked = saved.keepAllBuffs;
    if (saved.overrideCrit !== undefined && $("override-crit")) $("override-crit").value = String(saved.overrideCrit);
    if (saved.overrideAspd !== undefined && $("override-aspd")) $("override-aspd").value = String(saved.overrideAspd);
    if (saved.overrideHit !== undefined && $("override-hit")) $("override-hit").value = String(saved.overrideHit);
    if (typeof saved.overrideAllSkillsCrit === "boolean" && $("override-all-skills-crit")) $("override-all-skills-crit").checked = saved.overrideAllSkillsCrit;
    if (typeof saved.invincible === "boolean") {
      $("invincible").checked = saved.invincible;
      if (saved.invincible) $("counterattack").checked = true;
    }
    if (typeof saved.keepActiveBuffs === "boolean") $("keep-active-buffs").checked = saved.keepActiveBuffs;
    if (typeof saved.autoBuffs === "boolean") $("auto-buffs").checked = saved.autoBuffs;
    if (typeof saved.compareAutoRecord === "boolean") $("compare-auto-record").checked = saved.compareAutoRecord;
    if (typeof saved.autoSim === "boolean" && $("auto-sim-toggle")) $("auto-sim-toggle").checked = saved.autoSim;
    updateAdvancedSimBadge();

    if (saved.soulChange && typeof saved.soulChange === "object") {
      const sc = saved.soulChange;
      if (typeof sc.enabled === "boolean") $("soul-change").checked = sc.enabled;
      if (sc.trigger === "interval" || sc.trigger === "threshold") $("soul-change-trigger").value = sc.trigger;
      const scMap = [
        ["soul-change-interval", sc.interval],
        ["soul-change-threshold", sc.threshold],
        ["soul-change-dex", sc.dex],
        ["soul-change-hp", sc.hp],
        ["soul-change-sp", sc.sp],
        ["soul-change-min-sp", sc.minSp],
        ["soul-change-heal-amount", sc.healAmount],
        ["soul-change-heal-interval", sc.healInterval],
      ];
      for (const [id, val] of scMap) {
        if (val !== undefined && val !== null && val !== "") $(id).value = String(val);
      }
      syncSoulChangeFields();
    }

    const activeBoxes = [...$("active-buffs").querySelectorAll('input[type="checkbox"]')];
    if (activeBoxes.length) {
      if (saved.quickActiveBuffs) {
        for (const box of activeBoxes) box.checked = true;
      } else if (Array.isArray(saved.activeBuffIndices)) {
        const idxSet = new Set(saved.activeBuffIndices.map(Number));
        for (const box of activeBoxes) box.checked = idxSet.has(Number(box.value));
      }
      syncActiveBuffControls();
    }

    if (Array.isArray(saved.extraBuffs)) {
      applyEffectsRaw("extra-buffs", saved.extraBuffs);
      filterEffects("buff");
    }
    if (Array.isArray(saved.monsterStatuses)) {
      applyEffectsRaw("monster-statuses", saved.monsterStatuses);
      filterEffects("status");
    }
    updateBuffTabBadge();
  } finally {
    restoringDpsSettings = false;
  }
}

function compareContextSig(ctx) {
  if (!ctx) return "";
  return JSON.stringify([
    ctx.characterKey, ctx.monsterId, ctx.dummySig, ctx.mode, ctx.skill, ctx.level,
    ctx.seconds, ctx.noSummons, ctx.infiniteSp, ctx.keepAllBuffs, ctx.simOverridesSig,
    overridesSignature(ctx.overrides),
  ]);
}

function recordCurrentComparison({auto = false} = {}) {
  if (!lastSimContext) {
    $("compare-record-feedback").textContent = "請先執行一次模擬計算。";
    return;
  }
  if (auto && compareRecords.length) {
    const lastRec = compareRecords[compareRecords.length - 1];
    if (compareContextSig(lastRec) === compareContextSig(lastSimContext) && lastRec.seed === lastSimContext.seed) {
      return;
    }
  }
  const input = $("compare-label-input");
  const custom = auto ? "" : input.value.trim();
  const label = custom || buildAutoCompareLabel(lastSimContext);
  const record = {
    id: compareNextId++,
    label,
    ...structuredClone(lastSimContext),
  };
  compareRecords.push(record);
  if (compareBaselineId == null) compareBaselineId = record.id;
  if (!auto && custom) input.value = "";
  saveCompareRecords();
  $("compare-record-feedback").textContent = `已加入比較（共 ${compareRecords.length} 組）`;
  renderComparePanel();
  updateLiveDpsBar();
}

function applyCompareRecord(rec, {autoRun = true} = {}) {
  if (!rec) return;
  const curKey = `${snapshot?.character?.name ?? ""}#${snapshot?.character?.job ?? ""}`;
  equipOverrides = structuredClone(rec.overrides ?? {});
  renderGearGrid();
  if (selectedSlot) renderSlotEditor(selectedSlot, {preserveSearch: true});
  renderDpsQuickGear();
  renderGearLoadoutsBars();
  scheduleStats();
  const note = curKey !== rec.characterKey
    ? `（注意：紀錄原屬「${rec.characterName}」，已套用裝備自訂）`
    : "";
  if (autoRun && snapshot && $("monster").value) {
    $("status").textContent = `已套用配裝方案「${rec.label}」${note}，正在重算 DPS…`;
    void runSimulation({scrollToResult: false, silent: false});
  } else {
    $("status").textContent = `已套用配裝方案「${rec.label}」${note}。`;
  }
}

function renderComparePanel() {
  const panel = $("dps-compare-panel");
  const tbody = $("compare-tbody");
  if (!panel || !tbody) return;
  if (!compareRecords.length) {
    panel.hidden = true;
    tbody.replaceChildren();
    return;
  }
  panel.hidden = false;

  let baseline = compareRecords.find(r => r.id === compareBaselineId);
  if (!baseline) {
    baseline = compareRecords[0];
    compareBaselineId = baseline.id;
  }

  const maxDps = Math.max(...compareRecords.map(r => r.dps), 1);
  const bestRec = compareRecords.length >= 2
    ? compareRecords.reduce((best, r) => (r.dps > best.dps ? r : best), compareRecords[0])
    : null;

  $("compare-title").textContent = `裝備 DPS 比較（共 ${compareRecords.length} 組）`;

  const mismatches = new Set();
  for (const r of compareRecords) {
    if (r.id === baseline.id) continue;
    if (r.monsterId !== baseline.monsterId) mismatches.add("目標怪物");
    if (r.monsterId === DUMMY_MONSTER_ID && (r.dummySig ?? "") !== (baseline.dummySig ?? "")) mismatches.add("木樁參數");
    if (r.mode !== baseline.mode || ((r.mode === "skill" || r.mode === "support") && (r.skill !== baseline.skill || r.level !== baseline.level))) {
      mismatches.add("測試模式／技能");
    }
    if (r.seconds !== baseline.seconds) mismatches.add("模擬時間");
    if (Boolean(r.noSummons) !== Boolean(baseline.noSummons)) mismatches.add("召喚小怪設定");
    if (Boolean(r.infiniteSp) !== Boolean(baseline.infiniteSp) || Boolean(r.keepAllBuffs) !== Boolean(baseline.keepAllBuffs) || (r.simOverridesSig ?? "null") !== (baseline.simOverridesSig ?? "null")) mismatches.add("模擬覆寫／滿SP／Buff不掉");
    if (r.characterKey !== baseline.characterKey) mismatches.add("角色／職業");
  }
  const warnEl = $("compare-warn");
  if (mismatches.size) {
    warnEl.hidden = false;
    warnEl.textContent = `注意：部分紀錄的「${[...mismatches].join("、")}」與基準方案不同，DPS 差距僅供參考。`;
  } else {
    warnEl.hidden = true;
  }

  tbody.replaceChildren(...compareRecords.map(rec => {
    const isBase = rec.id === baseline.id;
    const isBest = Boolean(bestRec && rec.id === bestRec.id && bestRec.dps > 0);
    const tr = document.createElement("tr");
    if (isBase) tr.classList.add("is-baseline");
    if (isBest) tr.classList.add("is-best");

    // Col 1: Name, badges, meta, gear diff chips
    const tdInfo = document.createElement("td");
    const nameRow = document.createElement("div");
    nameRow.className = "compare-name-row";
    const nameEl = document.createElement("span");
    nameEl.className = "compare-name";
    nameEl.textContent = rec.label;
    nameRow.append(nameEl);
    if (isBase) {
      const p = document.createElement("span");
      p.className = "compare-pill is-base";
      p.textContent = "基準";
      nameRow.append(p);
    }
    if (isBest) {
      const p = document.createElement("span");
      p.className = "compare-pill is-best";
      p.textContent = "最高 DPS";
      nameRow.append(p);
    }

    const meta = document.createElement("div");
    meta.className = "compare-meta";
    meta.textContent = `${rec.monsterName} · ${rec.modeLabel} · ${rec.seconds}秒 · 種子 ${rec.seed}`;

    const diffList = document.createElement("div");
    diffList.className = "compare-diff-list";
    const allSlots = rec.slotOrder.length ? rec.slotOrder : Object.keys(rec.gearSnapshot);
    if (isBase) {
      const showSlots = rec.pinnedSlotsAtRecord.length
        ? rec.pinnedSlotsAtRecord
        : Object.keys(rec.overrides).length
          ? allSlots.filter(id => Object.hasOwn(rec.overrides, id))
          : ["weapon", "shield", "armor"].filter(id => rec.gearSnapshot[id]);
      for (const sId of showSlots) {
        const g = rec.gearSnapshot[sId];
        if (!g) continue;
        const chip = document.createElement("span");
        chip.className = "compare-diff-chip";
        chip.textContent = `${g.slotName}：${g.text}`;
        diffList.append(chip);
      }
    } else {
      const changedSlots = allSlots.filter(sId => !gearSlotSnapEqual(rec.gearSnapshot[sId], baseline.gearSnapshot[sId]));
      if (changedSlots.length) {
        for (const sId of changedSlots) {
          const g = rec.gearSnapshot[sId];
          if (!g) continue;
          const chip = document.createElement("span");
          chip.className = "compare-diff-chip is-changed";
          chip.textContent = `${g.slotName}：${g.text}`;
          const baseG = baseline.gearSnapshot[sId];
          if (baseG) chip.title = `基準為：${baseG.text}`;
          diffList.append(chip);
        }
      } else {
        const chip = document.createElement("span");
        chip.className = "compare-diff-chip";
        chip.textContent = "與基準裝備相同";
        diffList.append(chip);
      }
    }
    tdInfo.append(nameRow, meta, diffList);

    // Col 2: DPS + delta + bar
    const tdDps = document.createElement("td");
    const dpsLine = document.createElement("div");
    const dpsStrong = document.createElement("span");
    dpsStrong.className = "compare-dps-val";
    dpsStrong.textContent = rec.supportReport
      ? `${format(rec.dps)} ${rec.supportReport.primaryRateUnit}`
      : format(rec.dps);
    dpsLine.append(dpsStrong);

    const deltaSpan = document.createElement("span");
    if (isBase) {
      deltaSpan.className = "compare-delta is-flat";
      deltaSpan.textContent = "基準";
    } else {
      const diff = rec.dps - baseline.dps;
      const pct = baseline.dps > 0 ? (diff / baseline.dps) * 100 : null;
      const dir = Math.abs(diff) < 0.01 ? "is-flat" : (diff > 0 ? "is-up" : "is-down");
      deltaSpan.className = `compare-delta ${dir}`;
      const sign = diff > 0 ? "+" : "";
      deltaSpan.textContent = pct == null
        ? `${sign}${format(diff)}`
        : `${sign}${format(diff)} (${sign}${format(pct)}%)`;
    }
    dpsLine.append(deltaSpan);

    const barTrack = document.createElement("div");
    barTrack.className = "compare-bar-track";
    const barFill = document.createElement("div");
    barFill.className = "compare-bar-fill";
    barFill.style.width = `${Math.max(2, Math.min(100, (rec.dps / maxDps) * 100)).toFixed(1)}%`;
    barTrack.append(barFill);
    tdDps.append(dpsLine, barTrack);

    if (rec.supportReport) {
      const sub = document.createElement("div");
      sub.className = "compare-sub-metric";
      sub.textContent = `${rec.seconds}秒合計：${format(Math.round(rec.supportReport.primaryTotal))} ${rec.supportReport.primaryUnit}（${format(rec.supportReport.primaryCasts)} 次）`;
      tdDps.append(sub);
    } else if (rec.summonDps > 0) {
      const sub = document.createElement("div");
      sub.className = "compare-sub-metric";
      sub.textContent = `含召喚總計：${format(rec.combinedDps)}`;
      tdDps.append(sub);
    }

    // Col 3: TTK + delta
    const tdTtk = document.createElement("td");
    const ttkVal = document.createElement("div");
    ttkVal.style.fontWeight = "700";
    ttkVal.style.fontVariantNumeric = "tabular-nums";
    ttkVal.textContent = rec.averageKill == null ? "未擊殺" : seconds(rec.averageKill);
    tdTtk.append(ttkVal);
    if (!isBase && rec.averageKill != null && baseline.averageKill != null) {
      const tDiff = rec.averageKill - baseline.averageKill;
      const tSpan = document.createElement("div");
      const dir = Math.abs(tDiff) < 10 ? "is-flat" : (tDiff < 0 ? "is-up" : "is-down");
      tSpan.className = `compare-delta ${dir}`;
      tSpan.style.marginLeft = "0";
      tSpan.textContent = `${tDiff > 0 ? "+" : ""}${format(tDiff / 1000)} 秒`;
      tdTtk.append(tSpan);
    }
    if (rec.zenyPerKill != null) {
      const zLine = document.createElement("div");
      zLine.className = "compare-sub-metric";
      const zPrefix = rec.zenyIsCart ? "推車單殺 " : "單殺 ";
      zLine.textContent = `${zPrefix}${rec.zenyPerKillEstimated ? "約 " : ""}${Math.round(rec.zenyPerKill).toLocaleString("zh-TW")} Z`;
      tdTtk.append(zLine);
      if (!isBase && baseline.zenyPerKill != null) {
        const zDiff = rec.zenyPerKill - baseline.zenyPerKill;
        const zSpan = document.createElement("div");
        const zDir = Math.abs(zDiff) < 1 ? "is-flat" : (zDiff < 0 ? "is-up" : "is-down");
        zSpan.className = `compare-delta ${zDir}`;
        zSpan.style.marginLeft = "0";
        zSpan.textContent = `${zDiff > 0 ? "+" : ""}${Math.round(zDiff).toLocaleString("zh-TW")} Z`;
        tdTtk.append(zSpan);
      }
    }

    // Col 4: Key panel stats
    const tdStats = document.createElement("td");
    tdStats.className = "compare-stats-cell";
    const statLines = [];
    if (rec.atkFront != null && rec.atkBack != null) {
      statLines.push(`ATK ${format(rec.atkFront)}+${format(rec.atkBack)}`);
    } else if (rec.matk != null) {
      statLines.push(`MATK ${format(rec.matk)}`);
    }
    statLines.push(`卡倍 ×${format(rec.cardRate)}`);
    statLines.push(`命${format(rec.hit)}% 爆${format(rec.crit)}% 速${format(rec.aspd)}`);
    if (rec.incomingDps != null) {
      statLines.push(`承傷 ${format(rec.incomingDps)}/秒`);
    }
    tdStats.textContent = statLines.join("\n");
    tdStats.style.whiteSpace = "pre-line";

    // Col 5: Actions
    const tdAct = document.createElement("td");
    const actWrap = document.createElement("div");
    actWrap.className = "compare-actions";

    const baseBtn = document.createElement("button");
    baseBtn.type = "button";
    baseBtn.className = "btn btn-outline btn-sm";
    baseBtn.textContent = "設為基準";
    baseBtn.disabled = isBase;
    baseBtn.onclick = () => {
      compareBaselineId = rec.id;
      saveCompareRecords();
      renderComparePanel();
      updateLiveDpsBar();
    };

    const applyBtn = document.createElement("button");
    applyBtn.type = "button";
    applyBtn.className = "btn btn-primary btn-sm";
    applyBtn.textContent = "套用並重算";
    applyBtn.onclick = () => applyCompareRecord(rec, {autoRun: true});

    const renameBtn = document.createElement("button");
    renameBtn.type = "button";
    renameBtn.className = "btn btn-ghost btn-sm";
    renameBtn.textContent = "改名";
    renameBtn.onclick = () => {
      const next = window.prompt("修改方案名稱：", rec.label);
      if (next === null) return;
      const trimmed = next.trim();
      if (!trimmed) return;
      rec.label = trimmed;
      saveCompareRecords();
      renderComparePanel();
      updateLiveDpsBar();
    };

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-ghost btn-sm";
    delBtn.textContent = "刪除";
    delBtn.onclick = () => {
      compareRecords = compareRecords.filter(r => r.id !== rec.id);
      if (compareBaselineId === rec.id) compareBaselineId = compareRecords[0]?.id ?? null;
      saveCompareRecords();
      renderComparePanel();
      updateLiveDpsBar();
    };

    actWrap.append(baseBtn, applyBtn, renameBtn, delBtn);
    tdAct.append(actWrap);

    tr.append(tdInfo, tdDps, tdTtk, tdStats, tdAct);
    return tr;
  }));
}

function snapshotAllGearSlotsFor(customOverrides) {
  const prev = equipOverrides;
  equipOverrides = customOverrides ? structuredClone(customOverrides) : {};
  try {
    return snapshotAllGearSlots();
  } finally {
    equipOverrides = prev;
  }
}

async function rerunAllCompareRecords() {
  if (!snapshot || !compareRecords.length || batchSimRunning) return;
  if (!$("monster").value) {
    $("status").textContent = "請先選擇目標怪物。";
    return;
  }
  batchSimRunning = true;
  const btn = $("compare-rerun-all");
  if (btn) btn.disabled = true;
  updateLiveDpsBar({busy: true});
  const seedToUse = simulationSeed;
  try {
    for (let i = 0; i < compareRecords.length; i++) {
      const rec = compareRecords[i];
      $("status").textContent = `正在以目前條件重算比較方案（${i + 1}／${compareRecords.length}）：${rec.label}…`;
      const options = buildCurrentSimOptions({overrideSeed: seedToUse, overrideEquip: rec.overrides ?? {}});
      const [result, preview] = await Promise.all([
        engine("simulate", options),
        engine("character", {scenario: options.scenario, mode: options.mode, monsterId: options.monsterId}),
      ]);
      const prevPreview = lastPreview;
      const prevOv = equipOverrides;
      lastPreview = preview;
      equipOverrides = structuredClone(rec.overrides ?? {});
      let freshCtx;
      try {
        freshCtx = captureSimContext(result, options);
      } finally {
        lastPreview = prevPreview;
        equipOverrides = prevOv;
      }
      compareRecords[i] = {id: rec.id, label: rec.label, ...freshCtx};
      if (simulationSeed === undefined) simulationSeed = result.seed;
    }
    saveCompareRecords();
    renderComparePanel();
    updateLiveDpsBar({busy: false});
    $("status").textContent = `已使用目前怪物與條件重新試算全部 ${compareRecords.length} 組比較方案。`;
  } catch (error) {
    $("status").textContent = `批次重算失敗：${error.message}`;
  } finally {
    batchSimRunning = false;
    if (btn) btn.disabled = false;
    updateLiveDpsBar({busy: false});
  }
}

async function batchCompareSavedLoadouts() {
  if (!snapshot || savedGearLoadouts.length < 2 || batchSimRunning) return;
  if (!$("monster").value) {
    $("status").textContent = "請先選擇目標怪物。";
    return;
  }
  batchSimRunning = true;
  const btn = $("batch-compare-loadouts");
  if (btn) btn.disabled = true;
  updateLiveDpsBar({busy: true});
  const seedToUse = simulationSeed;
  let added = 0;
  try {
    for (let i = 0; i < savedGearLoadouts.length; i++) {
      const ld = savedGearLoadouts[i];
      $("status").textContent = `正在批次比較整套配裝（${i + 1}／${savedGearLoadouts.length}）：${ld.name}…`;
      const options = buildCurrentSimOptions({overrideSeed: seedToUse, overrideEquip: ld.overrides ?? {}});
      const [result, preview] = await Promise.all([
        engine("simulate", options),
        engine("character", {scenario: options.scenario, mode: options.mode, monsterId: options.monsterId}),
      ]);
      const prevPreview = lastPreview;
      const prevOv = equipOverrides;
      lastPreview = preview;
      equipOverrides = structuredClone(ld.overrides ?? {});
      let ctx;
      try {
        ctx = captureSimContext(result, options);
      } finally {
        lastPreview = prevPreview;
        equipOverrides = prevOv;
      }
      const existingIdx = compareRecords.findIndex(r => r.label === ld.name && compareContextSig(r) === compareContextSig(ctx));
      if (existingIdx >= 0) {
        compareRecords[existingIdx] = {id: compareRecords[existingIdx].id, label: ld.name, ...ctx};
      } else {
        const rec = {id: compareNextId++, label: ld.name, ...ctx};
        compareRecords.push(rec);
        if (compareBaselineId == null) compareBaselineId = rec.id;
      }
      if (simulationSeed === undefined) simulationSeed = result.seed;
      added++;
    }
    saveCompareRecords();
    renderComparePanel();
    updateLiveDpsBar({busy: false});
    $("status").textContent = `已完成 ${added} 組整套配裝的批次比較！`;
    $("dps-compare-panel")?.scrollIntoView({behavior: "smooth", block: "nearest"});
  } catch (error) {
    $("status").textContent = `批次比較失敗：${error.message}`;
  } finally {
    batchSimRunning = false;
    if (btn) btn.disabled = false;
    updateLiveDpsBar({busy: false});
  }
}

async function copyCompareSummary() {
  if (!compareRecords.length) return;
  const baseline = compareRecords.find(r => r.id === compareBaselineId) ?? compareRecords[0];
  const lines = [
    `【P文字冒險Q · 裝備 DPS 比較】（基準：${baseline.label}）`,
    ...compareRecords.map((rec, i) => {
      const diff = rec.dps - baseline.dps;
      const pct = baseline.dps > 0 ? (diff / baseline.dps) * 100 : 0;
      const deltaStr = rec.id === baseline.id
        ? "基準"
        : `${diff >= 0 ? "+" : ""}${format(diff)} (${diff >= 0 ? "+" : ""}${format(pct)}%)`;
      const ttkStr = rec.averageKill == null ? "未擊殺" : seconds(rec.averageKill);
      return `${i + 1}. ${rec.label}｜對 ${rec.monsterName} DPS ${format(rec.dps)} [${deltaStr}]｜首殺 ${ttkStr}｜卡倍 ×${format(rec.cardRate)}`;
    }),
  ];
  const text = lines.join("\n");
  try {
    await navigator.clipboard.writeText(text);
    $("status").textContent = "已複製裝備 DPS 比較摘要到剪貼簿。";
  } catch {
    prompt("請手動複製比較摘要：", text);
  }
}

// =========================================================================
// Event Wiring
// =========================================================================

// Theme toggle with explicit current-mode label (P2)
function syncThemeToggleLabel() {
  const btn = $("theme-toggle");
  if (!btn) return;
  const forced = document.documentElement.dataset.theme;
  const isDark = forced === "dark" || (!forced && typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches);
  btn.textContent = isDark ? "🌙 深色" : "☀ 淺色";
  btn.title = isDark ? "目前為深色模式，點擊切換為淺色" : "目前為淺色模式，點擊切換為深色";
  btn.setAttribute("aria-pressed", String(isDark));
}
syncThemeToggleLabel();
$("theme-toggle").onclick = () => {
  const isDark = document.documentElement.dataset.theme === "dark" ||
    (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);
  const next = isDark ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(THEME_STORAGE_KEY, next); } catch {}
  syncThemeToggleLabel();
};

// Skill tree zoom / fit / focus controls (2-8)
function applySkillTreeZoom(nextZoom) {
  skillTreeZoom = Math.max(0.45, Math.min(1, Number(nextZoom) || 1));
  if ($("skill-tree-zoom")) {
    $("skill-tree-zoom").textContent = `縮放：${Math.round(skillTreeZoom * 100)}%`;
  }
  const canvas = $("skill-graph-canvas");
  if (canvas) {
    canvas.style.transform = skillTreeZoom >= 0.99 ? "" : `scale(${skillTreeZoom})`;
    canvas.style.transformOrigin = "top left";
  }
}
if ($("skill-tree-zoom")) {
  $("skill-tree-zoom").onclick = () => applySkillTreeZoom(skillTreeZoom >= 0.99 ? 0.75 : 1);
}
if ($("skill-tree-fit")) {
  $("skill-tree-fit").onclick = () => {
    const canvas = $("skill-graph-canvas");
    const scroller = canvas?.parentElement;
    if (!canvas || !scroller) return;
    const cw = canvas.scrollWidth || canvas.offsetWidth || 1180;
    const vw = scroller.clientWidth || 340;
    applySkillTreeZoom(Math.min(1, Math.max(0.45, (vw - 16) / cw)));
    scroller.scrollLeft = 0;
  };
}
if ($("skill-tree-focus")) {
  $("skill-tree-focus").onclick = () => {
    const target =
      (selectedSkillId && document.querySelector(`.skill-node[data-skill-id="${selectedSkillId}"]`)) ||
      document.querySelector(".skill-node.is-learned") ||
      document.querySelector(".skill-node");
    target?.scrollIntoView?.({behavior: "smooth", block: "center", inline: "center"});
  };
}

// Mobile stats expand/collapse & character manager toggle
$("mobile-stats-toggle").onclick = () => {
  const sidebar = $("character-panel");
  const expanded = sidebar.classList.toggle("is-expanded");
  $("mobile-stats-toggle").setAttribute("aria-expanded", String(expanded));
  $("mobile-stats-toggle").textContent = expanded ? "收合能力 ▴" : "展開能力 ▾";
};
if ($("mobile-hud-dps")) {
  $("mobile-hud-dps").onclick = () => switchTab("simulate");
}
if ($("mobile-char-toggle")) {
  $("mobile-char-toggle").onclick = () => {
    const open = document.body.classList.toggle("mobile-char-open");
    $("mobile-char-toggle").setAttribute("aria-expanded", String(open));
    $("mobile-char-toggle").classList.toggle("is-active", open);
    if (open) $("char-bar")?.scrollIntoView?.({behavior: "smooth", block: "nearest"});
  };
}

// Tabs & 5-step progress bar click-to-jump (3-11)
for (const btn of document.querySelectorAll(".tab-btn")) {
  btn.onclick = () => switchTab(btn.dataset.tab);
}
for (const stepBtn of document.querySelectorAll("[data-progress-tab]")) {
  stepBtn.onclick = () => switchTab(stepBtn.dataset.progressTab);
}
if ($("slot-filter-toggle")) {
  $("slot-filter-toggle").onclick = () => {
    const drawer = $("slot-filter-drawer");
    if (!drawer) return;
    drawer.hidden = !drawer.hidden;
    syncSlotFilterToggleBadge();
  };
}
if ($("slot-filter-reset")) {
  $("slot-filter-reset").onclick = () => {
    if ($("slot-equippable-only")) $("slot-equippable-only").checked = true;
    if ($("slot-item-category")) $("slot-item-category").value = "";
    if ($("slot-item-sockets")) $("slot-item-sockets").value = "";
    if ($("slot-item-source")) $("slot-item-source").value = "catalog";
    if ($("slot-item-sort")) $("slot-item-sort").value = "default";
    slotItemQuickFilter = "all";
    for (const pill of document.querySelectorAll("#slot-item-quick-filters [data-slot-qf]")) {
      pill.classList.toggle("is-active", pill.dataset.slotQf === "all");
    }
    slotItemPage = 0;
    if (selectedSlot) renderSlotItemOptions(selectedSlot, effectiveSlotEntry(selectedSlot), {resetScroll: true});
  };
}
if ($("slot-picker-mode-btn")) {
  $("slot-picker-mode-btn").onclick = () => {
    slotPickerViewMode = slotPickerViewMode === "grid" ? "list" : "grid";
    try { localStorage.setItem("ro-idle-studio-slot-picker-mode", slotPickerViewMode); } catch {}
    syncSlotPickerModeBtn();
    if (selectedSlot) renderSlotItemOptions(selectedSlot, effectiveSlotEntry(selectedSlot), {resetScroll: true});
  };
}
$("quick-go-sim").onclick = () => {
  if (activeTab === "simulate") {
    void runSimulation({reroll: false, scrollToResult: true, silent: false});
  } else {
    switchTab("simulate");
  }
};
$("rail-dps-set-base")?.addEventListener("click", () => {
  if (!railDpsLast) {
    void runRailDpsPreview();
    return;
  }
  railDpsBaseline = {
    dps: railDpsLast.dps,
    unit: railDpsLast.unit,
    zenyPerKill: railDpsLast.zenyPerKill,
    contextKey: railDpsLast.contextKey,
  };
  updateRailDpsCard(railDpsLast.result, railDpsLast.options, {busy: false});
});

// Build tab events
$("build-name").oninput = () => {
  if (!snapshot) return;
  snapshot.character.name = $("build-name").value.trim() || "自訂角色";
  updateHeaderRole();
  renderBuildAvatar();
};

function setRebirthCount(nextCount) {
  if (!snapshot || !builderInfo) return;
  const clamped = Math.max(0, Math.min(MAX_REBIRTHS, Math.trunc(nextCount) || 0));
  const wasUpper = currentRebirths >= 1;
  const nowUpper = clamped >= 1;
  currentRebirths = clamped;
  if (clamped === 0) {
    delete snapshot.character.rebirth;
  } else {
    const prevRb = snapshot.character.rebirth && typeof snapshot.character.rebirth === "object"
      ? snapshot.character.rebirth
      : {from: UPPER_TO_NORMAL[snapshot.character.job] ?? snapshot.character.job, at: 0};
    snapshot.character.rebirth = clamped > 1
      ? {...prevRb, count: clamped - 1}
      : (({count: _c, ...rest}) => rest)(prevRb);
  }
  let jobChanged = false;
  if (wasUpper !== nowUpper) {
    const curJob = snapshot.character.job;
    const mapped = nowUpper ? (NORMAL_TO_UPPER[curJob] ?? "lord_knight") : (UPPER_TO_NORMAL[curJob] ?? "knight");
    if (jobMap.has(mapped)) {
      snapshot.character.job = mapped;
      jobChanged = true;
    }
  }
  void handleJobOrLevelChange({jobChanged});
}

$("rebirth-0").onclick = () => setRebirthCount(0);
$("rebirth-1").onclick = () => setRebirthCount(1);
$("build-rebirths").onchange = () => setRebirthCount(Number($("build-rebirths").value));

$("build-job").onchange = () => {
  if (!snapshot) return;
  const nextJob = $("build-job").value;
  snapshot.character.job = nextJob;
  if (EXPANDED_JOBS.has(nextJob) && currentRebirths > 0) {
    currentRebirths = 0;
    delete snapshot.character.rebirth;
  }
  const jobDef = jobMap.get(snapshot.character.job);
  if (jobDef) snapshot.character.jobLv = jobDef.maxJobLv;
  void handleJobOrLevelChange({jobChanged: true});
};

$("build-base-lv").onchange = () => {
  if (!snapshot) return;
  const raw = Number($("build-base-lv").value);
  const errEl = $("build-lv-error");
  if (!Number.isFinite(raw) || Math.trunc(raw) !== raw || raw < 1 || raw > 99) {
    if (errEl) {
      errEl.textContent = `Base Lv 必須為 1～99 的整數（你輸入了「${$("build-base-lv").value}」），已保留原值 Lv.${snapshot.character.baseLv}。`;
      errEl.hidden = false;
    }
    $("build-base-lv").value = String(snapshot.character.baseLv);
    return;
  }
  if (errEl) errEl.hidden = true;
  snapshot.character.baseLv = raw;
  void handleJobOrLevelChange();
};
$("build-base-max").onclick = () => {
  if (!snapshot) return;
  if ($("build-lv-error")) $("build-lv-error").hidden = true;
  snapshot.character.baseLv = 99;
  void handleJobOrLevelChange();
};

$("build-job-lv").onchange = () => {
  if (!snapshot) return;
  const maxJL = jobMap.get(snapshot.character.job)?.maxJobLv ?? 70;
  const raw = Number($("build-job-lv").value);
  const errEl = $("build-lv-error");
  if (!Number.isFinite(raw) || Math.trunc(raw) !== raw || raw < 1 || raw > maxJL) {
    if (errEl) {
      errEl.textContent = `Job Lv 必須為 1～${maxJL} 的整數（你輸入了「${$("build-job-lv").value}」），已保留原值 Job Lv.${snapshot.character.jobLv}。`;
      errEl.hidden = false;
    }
    $("build-job-lv").value = String(snapshot.character.jobLv);
    return;
  }
  if (errEl) errEl.hidden = true;
  snapshot.character.jobLv = raw;
  void handleJobOrLevelChange();
};
$("build-job-max").onclick = () => {
  if (!snapshot) return;
  if ($("build-lv-error")) $("build-lv-error").hidden = true;
  const maxJL = jobMap.get(snapshot.character.job)?.maxJobLv ?? 70;
  snapshot.character.jobLv = maxJL;
  void handleJobOrLevelChange();
};

$("build-first-job-lv").onchange = () => {
  currentFirstJobLv = Math.max(40, Math.min(50, Math.trunc(Number($("build-first-job-lv").value) || 50)));
  $("build-first-job-lv").value = String(currentFirstJobLv);
  renderSkillTree();
  updateBuildValidationUi();
  renderBuildProgressBar();
  renderSavedBar();
};

$("build-riding").onchange = () => {
  if (!snapshot) return;
  snapshot.character.riding = $("build-riding").checked;
  renderBuildAvatar();
  scheduleStats();
};
$("build-falcon").onchange = () => {
  if (!snapshot) return;
  snapshot.character.falcon = $("build-falcon").checked;
  renderBuildAvatar();
  scheduleStats();
};
if ($("build-cart")) {
  const applyCartWeight = rawVal => {
    if (!snapshot) return;
    const maxW = cartMaxWeightFor(snapshot.character.skills);
    const w = Math.max(0, Math.min(maxW, Math.round(Number(rawVal) || 0)));
    $("build-cart-weight").value = String(w);
    $("build-cart-weight-range").value = String(w);
    if ($("build-cart").checked) {
      snapshot.cart = {items: [], weight: w, overrideWeight: true};
    }
    renderBuildAvatar();
    scheduleStats();
  };
  $("build-cart").onchange = () => {
    if (!snapshot) return;
    const on = $("build-cart").checked;
    $("build-cart-weight-row").hidden = !on;
    if (on) {
      const maxW = cartMaxWeightFor(snapshot.character.skills);
      const curW = Math.min(maxW, Math.max(0, Math.round(Number($("build-cart-weight").value) || maxW)));
      snapshot.cart = {items: [], weight: curW, overrideWeight: true};
      $("build-cart-weight").value = String(curW);
      $("build-cart-weight-range").value = String(curW);
    } else {
      snapshot.cart = null;
    }
    renderBuildAvatar();
    scheduleStats();
  };
  $("build-cart-weight").oninput = () => applyCartWeight($("build-cart-weight").value);
  $("build-cart-weight-range").oninput = () => applyCartWeight($("build-cart-weight-range").value);
  $("build-cart-weight-full").onclick = () => {
    if (!snapshot) return;
    applyCartWeight(cartMaxWeightFor(snapshot.character.skills));
  };
}
$("build-pet-search").oninput = renderPetSelector;
$("build-pet").onchange = () => {
  if (!snapshot) return;
  const val = $("build-pet").value;
  if (!val) {
    snapshot.pet = null;
  } else {
    const mob = Number(val);
    const def = petMap.get(mob);
    const keepLoyal = snapshot.pet ? $("build-pet-loyal").checked : true;
    snapshot.pet = {
      mob,
      egg: def?.egg ?? 0,
      intimacy: keepLoyal ? 1000 : 250,
      hunger: 100,
    };
  }
  renderPetSelector();
  scheduleStats();
};
$("build-pet-loyal").onchange = () => {
  if (!snapshot?.pet) return;
  snapshot.pet.intimacy = $("build-pet-loyal").checked ? 1000 : 250;
  renderPetSelector();
  scheduleStats();
};

$("build-free-stats").onchange = () => { renderStatAllocator(); updateBuildValidationUi(); };
$("build-stats-reset").onclick = () => {
  if (!snapshot) return;
  const spent = spentStatPoints(snapshot.character.stats);
  if (spent > 0 && !window.confirm(`確定要將六圍素質全部重置回 1（將清除已投入的 ${format(spent)} 點）？`)) return;
  const prevStats = structuredClone(snapshot.character.stats);
  for (const k of STAT_KEYS) snapshot.character.stats[k] = 1;
  renderStatAllocator();
  updateBuildValidationUi();
  scheduleStats();
  showStudioUndoBanner("已將六圍素質全部重置為 1", () => {
    if (!snapshot) return;
    snapshot.character.stats = prevStats;
    renderStatAllocator();
    updateBuildValidationUi();
    scheduleStats();
    $("status").textContent = "已復原重置前的六圍素質配點。";
  });
};

$("build-validation-fix")?.addEventListener("click", () => fixInvalidCharacterBuild());

$("revert-imported-char").onclick = () => {
  if (!originalImportedSnapshot) return;
  if (!confirmDiscardIfDirty("還原原快照數值")) return;
  void applyLoadedSnapshot(structuredClone(originalImportedSnapshot), {
    save: false, isCustom: false, sourceLabel: "已還原原遊戲快照",
  });
};

// Skill tab events
for (const viewBtn of document.querySelectorAll("[data-skill-view]")) {
  viewBtn.onclick = () => {
    skillViewMode = viewBtn.dataset.skillView;
    try { localStorage.setItem(SKILL_VIEW_STORAGE_KEY, skillViewMode); } catch {}
    renderSkillTree();
  };
}
$("build-free-skills").onchange = () => { renderSkillTree(); updateBuildValidationUi(); };
$("skill-tree-search").oninput = renderSkillTree;
for (const pill of document.querySelectorAll("[data-skill-filter]")) {
  pill.onclick = () => {
    skillFilterMode = pill.dataset.skillFilter;
    for (const p of document.querySelectorAll("[data-skill-filter]")) p.classList.toggle("is-active", p === pill);
    renderSkillTree();
  };
}
$("skills-learn-quests").onclick = () => {
  if (!snapshot || !builderInfo) return;
  const jobDef = jobMap.get(snapshot.character.job);
  if (!jobDef) return;
  for (const entry of jobDef.skillTree) {
    if (entry.questJobLv != null) snapshot.character.skills[entry.id] = entry.maxLv;
  }
  renderSkillTree();
  void refreshAttackSkillsAndStats();
};
$("skills-reset").onclick = () => {
  if (!snapshot || !builderInfo) return;
  if (!window.confirm("確定要重置目前所有已配技能點嗎？")) return;
  const prevSkills = structuredClone(snapshot.character.skills ?? {});
  const prevConfigSkills = structuredClone(snapshot.config?.skills ?? []);
  const jobDef = jobMap.get(snapshot.character.job);
  snapshot.character.skills = jobDef?.skillTree.some(s => s.id === "NV_BASIC") ? {NV_BASIC: 9} : {};
  if (snapshot.config?.skills) snapshot.config.skills = [];
  renderSkillTree();
  updateBuildValidationUi();
  void refreshAttackSkillsAndStats();
  showStudioUndoBanner("已重置技能配點", () => {
    if (!snapshot) return;
    snapshot.character.skills = prevSkills;
    if (snapshot.config) snapshot.config.skills = prevConfigSkills;
    renderSkillTree();
    updateBuildValidationUi();
    void refreshAttackSkillsAndStats();
    $("status").textContent = "已復原重置前的技能配點。";
  });
};

// Gear tab events
slotEditorOverlayQuery.addEventListener("change", () => setSlotEditorOverlay(!$("slot-editor").hidden));
$("slot-editor-close")?.addEventListener("click", () => {
  closeSlotEditor();
  renderGearGrid();
  renderDpsGearStrip();
});
$("slot-editor-backdrop")?.addEventListener("click", () => {
  closeSlotEditor();
  renderGearGrid();
  renderDpsGearStrip();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !$("slot-editor")?.hidden) {
    closeSlotEditor();
    renderGearGrid();
    renderDpsGearStrip();
  }
});
$("gear-reset-all").onclick = () => {
  if (!Object.keys(equipOverrides).length) return;
  if (!window.confirm(`確定要還原全部 ${Object.keys(equipOverrides).length} 個自訂裝備部位嗎？`)) return;
  const prevOverrides = structuredClone(equipOverrides);
  equipOverrides = {};
  renderGearGrid();
  if (selectedSlot) renderSlotEditor(selectedSlot, {preserveSearch: true});
  renderDpsQuickGear();
  renderGearLoadoutsBars();
  updateBuildValidationUi();
  scheduleStats();
  scheduleAutoSim(150);
  showStudioUndoBanner("已還原全部裝備覆寫", () => {
    equipOverrides = prevOverrides;
    renderGearGrid();
    if (selectedSlot) renderSlotEditor(selectedSlot, {preserveSearch: true});
    renderDpsQuickGear();
    renderGearLoadoutsBars();
    updateBuildValidationUi();
    scheduleStats();
    scheduleAutoSim(150);
    $("status").textContent = "已復原重置前的自訂裝備。";
  });
};
$("slot-memory-pin").onclick = () => {
  if (!selectedSlot) return;
  const entry = effectiveSlotEntry(selectedSlot);
  if (!entry?.itemId) return;
  commitSlotMemory(selectedSlot, entry, {togglePin: true});
  renderSlotMemoryRow(selectedSlot);
  renderDpsQuickGear();
};
$("slot-memory-clear").onclick = () => {
  if (!selectedSlot) return;
  clearUnpinnedSlotMemory(selectedSlot);
};
$("save-loadout-gear").onclick = () => saveCurrentGearLoadout();
$("save-loadout-dps").onclick = () => saveCurrentGearLoadout();
$("batch-compare-loadouts").onclick = () => { void batchCompareSavedLoadouts(); };
$("slot-pin-dps").onclick = () => {
  if (selectedSlot) togglePinSlot(selectedSlot);
};
$("slot-reset").onclick = () => {
  if (!selectedSlot) return;
  delete equipOverrides[selectedSlot];
  renderGearGrid();
  renderSlotEditor(selectedSlot, {preserveSearch: true});
  renderDpsQuickGear();
  renderGearLoadoutsBars();
  scheduleStats();
  scheduleAutoSim(150);
};
$("slot-unequip").onclick = () => {
  if (!selectedSlot) return;
  setSlotOverride(selectedSlot, {itemId: null});
};
$("slot-view-equipment").onclick = () => setSlotView("equipment");
$("slot-view-cards").onclick = () => setSlotView("cards");

function refreshSlotItemResults() {
  if (selectedSlot) renderSlotItemOptions(selectedSlot, effectiveSlotEntry(selectedSlot), {resetScroll: true});
}
function resetSlotItemPage() {
  slotItemPage = 0;
  refreshSlotItemResults();
}
$("slot-item-search").oninput = resetSlotItemPage;
for (const id of ["slot-equippable-only", "slot-item-category", "slot-item-sockets", "slot-item-source", "slot-item-sort"]) {
  if ($(id)) $(id).onchange = resetSlotItemPage;
}
if ($("slot-item-quick-filters")) {
  $("slot-item-quick-filters").addEventListener("click", e => {
    const btn = e.target.closest("button[data-slot-qf]");
    if (!btn) return;
    slotItemQuickFilter = btn.dataset.slotQf || "all";
    $("slot-item-quick-filters").querySelectorAll(".pill").forEach(p => p.classList.toggle("is-active", p === btn));
    resetSlotItemPage();
  });
}
if ($("gear-hover-tip-toggle")) {
  $("gear-hover-tip-toggle").checked = hoverTooltipsEnabled;
  $("gear-hover-tip-toggle").onchange = e => {
    hoverTooltipsEnabled = Boolean(e.target.checked);
    try { localStorage.setItem(GEAR_HOVER_TIP_KEY, hoverTooltipsEnabled ? "1" : "0"); } catch {}
    if (!hoverTooltipsEnabled) hideItemHoverTooltip();
  };
}
for (const modeBtn of document.querySelectorAll(".gear-mode-btn")) {
  modeBtn.onclick = () => {
    const next = modeBtn.dataset.gearMode === "compact" ? "compact" : "detail";
    if (gearViewMode === next) return;
    gearViewMode = next;
    try { localStorage.setItem(GEAR_VIEW_MODE_KEY, gearViewMode); } catch {}
    renderGearGrid();
  };
}
$("slot-item-prev").onclick = () => {
  slotItemPage--;
  refreshSlotItemResults();
  if ($("slot-item-prev").disabled) $("slot-item-next").focus();
};
$("slot-item-next").onclick = () => {
  slotItemPage++;
  refreshSlotItemResults();
  if ($("slot-item-next").disabled) $("slot-item-prev").focus();
};

function updateRefine(nextRefine) {
  if (!selectedSlot) return;
  const entry = effectiveSlotEntry(selectedSlot);
  if (!entry) return;
  setSlotOverride(selectedSlot, {
    itemId: entry.itemId,
    refine: Math.max(0, Math.min(10, nextRefine)),
    cards: [...(entry.cards ?? [])],
  });
}
$("slot-refine-select").onchange = () => updateRefine(Number($("slot-refine-select").value));
$("slot-refine-minus").onclick = () => updateRefine(Number($("slot-refine-select").value) - 1);
$("slot-refine-plus").onclick = () => updateRefine(Number($("slot-refine-select").value) + 1);
$("slot-cards-fill-all").onclick = () => {
  if (!selectedSlot) return;
  const entry = effectiveSlotEntry(selectedSlot);
  const def = entry ? itemMap.get(entry.itemId) : null;
  if (!entry || !def || def.cardSlots < 2) return;
  const firstCard = entry.cards?.[0] ?? 0;
  setSlotOverride(selectedSlot, {itemId: entry.itemId, refine: entry.refine, cards: firstCard ? Array(def.cardSlots).fill(firstCard) : []});
};

// Buff tab events
$("scenario").addEventListener("input", event => {
  if (event.target.closest("#active-buffs")) syncActiveBuffControls();
  const detailFields = event.target.closest("#buff-detail-fields");
  const buffRow = event.target.closest("#extra-buffs .effect-row") ??
    (detailFields ? getBuffRow(detailFields.dataset.buff) : null);
  if (buffRow && event.target.matches("[data-parameter]")) {
    const clampRes = clampEffectParamInput(event.target, {commit: false});
    updateBuffCard(buffRow);
    if (buffRow.dataset.effect === selectedBuffId) updateBuffDetailSummary(buffRow);
    showBuffSaveFeedback(
      buffRow,
      clampRes.clampedMax
        ? `數值上限為 ${clampRes.max}，已自動限制為 ${clampRes.max}。`
        : "已即時儲存。"
    );
    saveDpsSettings();
    scheduleAutoSim(260);
  }
  if (event.target.type !== "search") {
    scheduleStats();
    scheduleSaveDpsSettings();
    saveStudioDraftIfDirty();
  }
});
$("scenario").addEventListener("change", event => {
  const detailFields = event.target.closest("#buff-detail-fields");
  const buffRow = event.target.closest("#extra-buffs .effect-row") ??
    (detailFields ? getBuffRow(detailFields.dataset.buff) : null);
  if (buffRow && event.target.matches("[data-parameter]")) {
    const clampRes = clampEffectParamInput(event.target, {commit: true});
    updateBuffCard(buffRow);
    if (buffRow.dataset.effect === selectedBuffId) updateBuffDetailSummary(buffRow);
    if (clampRes.clampedMax || clampRes.clampedMin) {
      showBuffSaveFeedback(
        buffRow,
        clampRes.clampedMax
          ? `數值上限為 ${clampRes.max}，已自動限制為 ${clampRes.max}。`
          : `數值下限為 ${clampRes.min}，已自動調整為 ${clampRes.min}。`
      );
    }
    scheduleStats();
    scheduleAutoSim(160);
  }
  if (event.target.type !== "search") {
    scheduleSaveDpsSettings();
    saveStudioDraftIfDirty();
  }
});
$("monster-statuses").addEventListener("input", event => {
  if (event.target.matches("[data-parameter]")) clampEffectParamInput(event.target, {commit: false});
  if (event.target.type !== "search") {
    scheduleStats();
    scheduleSaveDpsSettings();
    scheduleAutoSim(360);
  }
  updateMonsterStatusSummary();
  updateMonsterPreview();
});
$("monster-statuses").addEventListener("change", event => {
  if (event.target.matches("[data-parameter]")) clampEffectParamInput(event.target, {commit: true});
  if (event.target.type !== "search") {
    updateMonsterStatusSummary();
    updateMonsterPreview();
    scheduleStats();
    scheduleSaveDpsSettings();
    scheduleAutoSim(160);
  }
});
$("quick-active-buffs").onchange = () => { setAllActiveBuffs($("quick-active-buffs").checked); scheduleSaveDpsSettings(); scheduleAutoSim(160); };
$("keep-active-buffs").onchange = () => { scheduleStats(); scheduleSaveDpsSettings(); };
$("active-buffs-all").onclick = () => { setAllActiveBuffs(true); scheduleSaveDpsSettings(); };
$("active-buffs-none").onclick = () => { setAllActiveBuffs(false); scheduleSaveDpsSettings(); };
$("buff-filter").oninput = () => {
  $("buff-filter-clear").hidden = !$("buff-filter").value;
  filterEffects("buff");
};
$("buff-filter-clear").onclick = () => {
  $("buff-filter").value = "";
  $("buff-filter-clear").hidden = true;
  filterEffects("buff");
  $("buff-filter").focus();
};
$("status-filter").oninput = () => filterEffects("status");

for (const pill of document.querySelectorAll("[data-buff-src]")) {
  pill.onclick = () => {
    buffSourceFilter = pill.dataset.buffSrc;
    for (const p of document.querySelectorAll("[data-buff-src]")) {
      p.classList.toggle("is-active", p === pill);
      p.setAttribute("aria-pressed", String(p === pill));
    }
    filterEffects("buff");
  };
}
for (const pill of document.querySelectorAll("[data-buff-cat]")) {
  pill.onclick = () => {
    buffCategoryFilter = pill.dataset.buffCat;
    for (const p of document.querySelectorAll("[data-buff-cat]")) {
      p.classList.toggle("is-active", p === pill);
      p.setAttribute("aria-pressed", String(p === pill));
    }
    filterEffects("buff");
  };
}
for (const pill of document.querySelectorAll("[data-buff-view]")) {
  pill.onclick = () => {
    buffViewFilter = pill.dataset.buffView;
    for (const p of document.querySelectorAll("[data-buff-view]")) {
      p.classList.toggle("is-active", p === pill);
      p.setAttribute("aria-pressed", String(p === pill));
    }
    filterEffects("buff");
  };
}
$("buff-select-all").onclick = () => {
  for (const row of $("extra-buffs").querySelectorAll(".effect-row")) {
    row.querySelector(".effect-toggle").checked = !row.classList.contains("is-active-from-snapshot");
    updateBuffCard(row);
  }
  updateBuffSelectionUi();
  updateBuffDetailState();
  filterEffects("buff");
  updateBuffTabBadge();
  scheduleStats();
  scheduleSaveDpsSettings();
  saveStudioDraftIfDirty();
  scheduleAutoSim(160);
};
$("buff-groups-expand").onclick = () => {
  for (const group of $("extra-buffs").querySelectorAll(".buff-group")) group.open = true;
};
$("buff-groups-collapse").onclick = () => {
  for (const group of $("extra-buffs").querySelectorAll(".buff-group")) group.open = false;
};
const clearManualBuffs = () => {
  for (const row of $("extra-buffs").querySelectorAll(".effect-row")) {
    const cb = row.querySelector(".effect-toggle");
    cb.checked = false;
    updateBuffCard(row);
  }
  filterEffects("buff");
  updateBuffDetailState();
  updateBuffTabBadge();
  scheduleStats();
  scheduleSaveDpsSettings();
  saveStudioDraftIfDirty();
  scheduleAutoSim(160);
};
$("clear-manual-buffs").onclick = clearManualBuffs;
$("buff-selected-clear").onclick = clearManualBuffs;
$("buff-detail-disable").onclick = () => {
  const row = getBuffRow();
  const checkbox = row?.querySelector(".effect-toggle");
  if (!checkbox || !checkbox.checked) return;
  checkbox.checked = false;
  checkbox.dispatchEvent(new Event("change", {bubbles: true}));
  updateBuffDetailState();
  updateBuffCard(row);
  updateBuffDetailSummary(row);
  updateBuffSelectionUi();
  showBuffSaveFeedback(row, "Buff 已停用。");
  scheduleStats();
  scheduleSaveDpsSettings();
  saveDpsSettings();
  saveStudioDraftIfDirty();
  scheduleAutoSim(160);
};
$("buff-detail-apply").onclick = () => {
  const row = getBuffRow();
  const checkbox = row?.querySelector(".effect-toggle");
  if (!checkbox) return;
  if (getBuffRestriction(row.dataset.effect).restricted) {
    updateBuffDetailState();
    return;
  }
  if (!checkbox.checked) {
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event("change", {bubbles: true}));
  }
  const settings = buffSettingsFor(row);
  let clampedMsg = "";
  for (const input of settings?.querySelectorAll("[data-parameter]") ?? []) {
    const res = clampEffectParamInput(input, {commit: true});
    if (res.clampedMax) clampedMsg = `數值上限為 ${res.max}，已自動限制為 ${res.max} 並套用。`;
  }
  updateBuffDetailState();
  updateBuffCard(row);
  updateBuffDetailSummary(row);
  updateBuffSelectionUi();
  showBuffSaveFeedback(row, clampedMsg || "參數已即時儲存並套用。");
  scheduleStats();
  scheduleSaveDpsSettings();
  saveDpsSettings();
  saveStudioDraftIfDirty();
  scheduleAutoSim(160);
};
$("buff-detail-close").onclick = () => closeBuffDetail();
$("buff-detail-backdrop").onclick = () => closeBuffDetail();
$("buff-detail").addEventListener("keydown", event => {
  if (event.key === "Escape") {
    event.preventDefault();
    closeBuffDetail();
    return;
  }
  if (event.key !== "Tab" || !buffDetailMobileQuery.matches) return;
  const focusable = [...$("buff-detail").querySelectorAll("button:not(:disabled):not([hidden]), input:not(:disabled):not([hidden])")]
    .filter(element => element.getClientRects().length);
  if (!focusable.length) {
    event.preventDefault();
    $("buff-detail").focus();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
});
if (typeof buffDetailMobileQuery.addEventListener === "function") {
  buffDetailMobileQuery.addEventListener("change", () => renderBuffDetail());
} else {
  buffDetailMobileQuery.addListener(() => renderBuffDetail());
}
$("clear-monster-statuses").onclick = () => {
  for (const row of $("monster-statuses").children) {
    const cb = row.querySelector(".effect-toggle");
    if (cb.checked) {
      cb.checked = false;
      const fs = row.querySelector(".effect-parameters");
      fs.hidden = fs.disabled = true;
    }
  }
  filterEffects("status");
  updateBuffTabBadge();
  updateMonsterPreview();
  scheduleStats();
  scheduleSaveDpsSettings();
  scheduleAutoSim(160);
};

// Simulate tab events
$("calculator").addEventListener("input", event => {
  if (event.target.type !== "search") {
    scheduleSaveDpsSettings();
    updateAdvancedSimBadge();
    if (!event.target.closest(".single-hit-box")) scheduleAutoSim(380);
  }
});
$("calculator").addEventListener("change", event => {
  if (event.target.type !== "search") {
    scheduleSaveDpsSettings();
    updateAdvancedSimBadge();
    if (!event.target.closest(".single-hit-box")) scheduleAutoSim(180);
  }
});
$("ammo-choice").onchange = () => { updateAmmoCompatHint(); updateSkillPrereqHint(); renderGearSetsPanel(); renderDpsQuickGear(); scheduleStats(); scheduleSaveDpsSettings(); scheduleAutoSim(150); };
$("search").oninput = fillMonsters;
$("monster").onchange = () => { updateMonsterPreview(); scheduleStats(); scheduleSaveDpsSettings(); scheduleAutoSim(140); };
$("skill").onchange = () => { fillLevels(); scheduleSaveDpsSettings(); scheduleAutoSim(160); };
$("skill-level").addEventListener("change", () => { updateSkillPrereqHint(); scheduleSaveDpsSettings(); scheduleAutoSim(160); });
$("support-skill")?.addEventListener("change", () => { fillSupportLevels(); scheduleSaveDpsSettings(); scheduleAutoSim(160); });
$("support-skill-level")?.addEventListener("change", () => { syncSupportOptionVisibility($, supportSkillList); scheduleSaveDpsSettings(); scheduleAutoSim(160); });
$("support-auto-hpconv")?.addEventListener("change", () => { syncSupportOptionVisibility($, supportSkillList); scheduleSaveDpsSettings(); scheduleAutoSim(160); });
$("support-self-heal-mode")?.addEventListener("change", () => { syncSupportOptionVisibility($, supportSkillList); scheduleSaveDpsSettings(); scheduleAutoSim(160); });
$("mode").onchange = () => {
  syncModeFields();
  updateSkillPrereqHint();
  scheduleStats();
  scheduleSaveDpsSettings();
  scheduleAutoSim(140);
};
$("invincible").onchange = () => { if ($("invincible").checked) $("counterattack").checked = true; updateAdvancedSimBadge(); };
function syncSoulChangeFields() {
  const disabled = !$("soul-change").checked;
  $("soul-change-options").hidden = disabled;
  const trigger = $("soul-change-trigger");
  trigger.disabled = disabled;
  const threshold = trigger.value === "threshold";
  for (const [id, show] of [["soul-change-interval", !threshold], ["soul-change-threshold", threshold]]) {
    const input = $(id);
    input.parentElement.hidden = !show;
    input.disabled = disabled || !show;
  }
  for (const id of ["soul-change-dex", "soul-change-hp", "soul-change-sp", "soul-change-min-sp", "soul-change-heal-amount"]) {
    $(id).disabled = disabled;
  }
  $("soul-change-heal-interval").disabled = disabled || Number($("soul-change-heal-amount").value) === 0;
  $("soul-change-min-sp").max = $("soul-change-sp").value;
}
$("soul-change").addEventListener("change", syncSoulChangeFields);
$("soul-change-trigger").addEventListener("change", syncSoulChangeFields);
$("soul-change-sp").addEventListener("input", syncSoulChangeFields);
$("soul-change-heal-amount").addEventListener("input", syncSoulChangeFields);
syncSoulChangeFields();

$("counterattack").onchange = () => { if (!$("counterattack").checked) $("invincible").checked = false; };

$("calculator").addEventListener("invalid", event => {
  const row = event.target.closest(".effect-row");
  if (!row) return;
  const isStatus = row.parentElement.id === "monster-statuses";
  if (isStatus) {
    switchTab("simulate");
    $("monster-status-details").open = true;
  } else {
    switchTab("buffs");
  }
  if (!row.hidden) return;
  const type = isStatus ? "status" : "buff";
  $(`${type}-filter`).value = "";
  if (type === "buff") buffCategoryFilter = "all";
  filterEffects(type);
}, true);

let simulationSeed;

function buildCurrentSimOptions({reroll = false, overrideSeed, overrideEquip} = {}) {
  let seed = overrideSeed !== undefined ? overrideSeed : simulationSeed;
  if (reroll) {
    const nextSeed = crypto.getRandomValues(new Uint32Array(1))[0];
    seed = nextSeed === (simulationSeed ?? 91237) ? (nextSeed + 1) >>> 0 : nextSeed;
  }
  const modeVal = $("mode").value;
  const isSupport = modeVal === "support";
  return {
    monsterId: Number($("monster").value) || DUMMY_MONSTER_ID,
    seed,
    mode: modeVal,
    skill: isSupport ? $("support-skill")?.value : $("skill").value,
    level: isSupport ? Number($("support-skill-level")?.value || 1) : Number($("skill-level").value),
    supportOptions: isSupport ? readSupportOptions($) : undefined,
    seconds: Number($("seconds").value),
    mobDefense: $("mob-defense").checked,
    counterattack: $("counterattack").checked,
    noSummons: $("no-summons").checked,
    invincible: $("invincible").checked,
    soulChange: $("soul-change").checked ? {
      ...($("soul-change-trigger").value === "threshold"
        ? {spBelow: Number($("soul-change-threshold").value)}
        : {interval: Number($("soul-change-interval").value)}),
      casterDex: Number($("soul-change-dex").value),
      casterMaxHp: Number($("soul-change-hp").value),
      casterMaxSp: Number($("soul-change-sp").value),
      casterMinSp: Number($("soul-change-min-sp").value),
      healAmount: Number($("soul-change-heal-amount").value),
      healInterval: Number($("soul-change-heal-interval").value),
    } : undefined,
    scenario: readScenario(overrideEquip),
  };
}

function scheduleAutoSim(delay = 280) {
  simDirty = true;
  if (!snapshot || restoringDpsSettings || batchSimRunning) return;
  if (!$("auto-sim-toggle")?.checked) return;
  if (activeTab !== "simulate") return;
  if ($("mode")?.value !== "support" && !$("monster")?.value) return;
  clearTimeout(autoSimTimer);
  autoSimTimer = setTimeout(() => {
    autoSimTimer = null;
    if (activeTab === "simulate" && $("auto-sim-toggle")?.checked && !batchSimRunning) {
      void runSimulation({scrollToResult: false, silent: true});
    }
  }, delay);
}

async function runSimulation({reroll = false, scrollToResult = false, silent = false} = {}) {
  if (!snapshot || batchSimRunning) return;
  const isSupport = $("mode")?.value === "support";
  if (!isSupport && !$("monster").value) {
    if (!silent) $("status").textContent = "請先選擇目標怪物。";
    return;
  }
  clearTimeout(autoSimTimer);
  saveDpsSettings();
  const reqId = ++simRequestSeq;
  const options = buildCurrentSimOptions({reroll});
  if ($("quick-gear-sim-now")) $("quick-gear-sim-now").disabled = true;
  if ($("live-sim-run")) $("live-sim-run").disabled = true;
  if ($("live-sim-reroll")) $("live-sim-reroll").disabled = true;
  updateLiveDpsBar({busy: true});
  updateRailDpsCard(null, options, {busy: true});
  if (!silent) {
    $("compare-record-feedback").textContent = "";
    $("status").textContent = isSupport ? "正在本機模擬輔助技能循環…" : "正在本機模擬 16 場戰鬥…";
  }
  try {
    const result = await engine("simulate", options);
    if (reqId !== simRequestSeq) return;
    simulationSeed = result.seed;
    simDirty = false;
    show(result, {scroll: scrollToResult});
    if (!result.supportReport) $("summary").append(` · 亂數種子 ${result.seed}`);
    lastSimContext = captureSimContext(result, options);
    updateLiveDpsBar({busy: false});
    updateRailDpsCard(result, options, {busy: false});
    if ($("compare-auto-record")?.checked) {
      recordCurrentComparison({auto: true});
    }
    if (!silent) $("status").textContent = "";
  } catch (error) {
    if (reqId === simRequestSeq) $("status").textContent = error.message;
  } finally {
    if (reqId === simRequestSeq) {
      if ($("quick-gear-sim-now")) $("quick-gear-sim-now").disabled = false;
      if ($("live-sim-run")) $("live-sim-run").disabled = false;
      if ($("live-sim-reroll")) $("live-sim-reroll").disabled = false;
      updateLiveDpsBar({busy: false});
      updateRailDpsCard(null, options, {busy: false});
    }
  }
}

$("calculator").onsubmit = async event => {
  event.preventDefault();
  const isReroll = event.submitter?.id === "reroll";
  await runSimulation({reroll: isReroll, scrollToResult: !isReroll, silent: false});
};

// Live sticky bar & keyboard shortcuts
$("auto-sim-toggle").onchange = () => {
  scheduleSaveDpsSettings();
  if ($("auto-sim-toggle").checked && simDirty && activeTab === "simulate") {
    scheduleAutoSim(100);
  }
};
$("live-sim-run").onclick = () => { void runSimulation({reroll: false, scrollToResult: false, silent: false}); };
$("live-sim-reroll").onclick = () => { void runSimulation({reroll: true, scrollToResult: false, silent: false}); };
$("live-compare-record").onclick = async () => {
  if (!lastSimContext || simDirty) {
    await runSimulation({reroll: false, scrollToResult: false, silent: false});
  }
  recordCurrentComparison({auto: false});
};
$("compare-rerun-all").onclick = () => { void rerunAllCompareRecords(); };
document.addEventListener("keydown", event => {
  if ((event.ctrlKey || event.metaKey) && event.key === "Enter" && activeTab === "simulate") {
    event.preventDefault();
    void runSimulation({reroll: false, scrollToResult: false, silent: false});
  }
});

// Quick gear & DPS comparison events
$("quick-gear-add-slot").onchange = () => {
  const slot = $("quick-gear-add-slot").value;
  if (!slot) return;
  $("quick-gear-add-slot").value = "";
  if (!pinnedSlots.has(slot)) togglePinSlot(slot);
};
$("quick-gear-sim-now").onclick = () => {
  void runSimulation({reroll: false, scrollToResult: false, silent: false});
};
$("quick-gear-goto-tab").onclick = () => switchTab("gear");
$("quick-gear-clear").onclick = () => {
  pinnedSlots.clear();
  savePinnedSlots();
  renderGearGrid();
  if (selectedSlot) renderSlotEditor(selectedSlot, {preserveSearch: true});
  renderDpsQuickGear();
};
$("compare-record-btn").onclick = async () => {
  if (!lastSimContext || simDirty) {
    await runSimulation({reroll: false, scrollToResult: false, silent: false});
  }
  recordCurrentComparison({auto: false});
};
$("compare-label-input").addEventListener("keydown", async e => {
  if (e.key === "Enter") {
    e.preventDefault();
    if (!lastSimContext || simDirty) {
      await runSimulation({reroll: false, scrollToResult: false, silent: false});
    }
    recordCurrentComparison({auto: false});
  }
});
$("compare-auto-record").onchange = () => scheduleSaveDpsSettings();
window.addEventListener("pagehide", () => {
  saveDpsSettings();
  saveStudioDraftIfDirty();
});
window.addEventListener("beforeunload", event => {
  if (isBuildDirty()) {
    saveStudioDraftIfDirty();
    event.preventDefault();
    event.returnValue = "";
  }
});
$("compare-copy-btn").onclick = () => { void copyCompareSummary(); };
$("compare-clear-btn").onclick = () => {
  compareRecords = [];
  compareBaselineId = null;
  saveCompareRecords();
  $("compare-record-feedback").textContent = "";
  renderComparePanel();
  updateLiveDpsBar();
};

// =========================================================================
// Single-Step Gear / Card / Ammo Recommender (against target monster)
// =========================================================================

let recRequestSeq = 0;

function syncRecControls() {
  const scope = $("rec-scope")?.value || "all";
  const source = $("rec-source")?.value || "catalog";
  if ($("rec-slot")) $("rec-slot").disabled = scope === "ammo";
  if ($("rec-source")) $("rec-source").disabled = scope === "cards" || scope === "ammo";
  if ($("rec-refine")) $("rec-refine").disabled = scope === "cards" || scope === "ammo" || source === "owned";
  if ($("rec-include-mvp")) $("rec-include-mvp").disabled = scope === "gear" || scope === "ammo";
}

function applyOneStepRecommendation(rec, btn, {silent = false} = {}) {
  if (!rec?.applyPatch) return;
  if ("ammoItemId" in rec.applyPatch) {
    const ammoSel = $("ammo-choice");
    if (ammoSel) {
      const val = String(rec.applyPatch.ammoItemId);
      if (![...ammoSel.options].some(o => o.value === val)) {
        ammoSel.append(new Option(rec.title.replace(/^換箭矢：/, ""), val));
      }
      ammoSel.value = val;
      ammoSel.disabled = false;
      if (!silent) {
        renderGearSetsPanel();
        renderDpsQuickGear();
        scheduleStats();
        scheduleSaveDpsSettings();
        scheduleAutoSim(120);
      }
    }
  } else if (rec.applyPatch.slot && rec.applyPatch.override) {
    if (silent) {
      equipOverrides[rec.applyPatch.slot] = structuredClone(rec.applyPatch.override);
      if (!pinnedSlots.has(rec.applyPatch.slot)) pinnedSlots.add(rec.applyPatch.slot);
    } else {
      setSlotOverride(rec.applyPatch.slot, structuredClone(rec.applyPatch.override), {immediateMemory: true});
      if (!pinnedSlots.has(rec.applyPatch.slot)) {
        pinnedSlots.add(rec.applyPatch.slot);
        savePinnedSlots();
        renderDpsQuickGear();
      }
    }
  }
  if (btn) {
    btn.textContent = "已試穿 ✓";
    btn.classList.remove("btn-outline");
    btn.classList.add("btn-primary");
  }
  if (!silent && $("rec-status")) {
    $("rec-status").textContent = `已試穿「${rec.title}」（已更新配裝並自動重算 DPS），點「開始推薦計算」可續算下一步。`;
  }
}

function applyMultiStepPlan(stepsList, btn) {
  if (!Array.isArray(stepsList) || !stepsList.length) return;
  for (const st of stepsList) {
    applyOneStepRecommendation(st, null, {silent: true});
  }
  savePinnedSlots();
  renderGearGrid();
  if (selectedSlot) renderSlotEditor(selectedSlot, {preserveSearch: true});
  renderDpsQuickGear();
  renderGearLoadoutsBars();
  updateBuildValidationUi();
  scheduleStats();
  scheduleSaveDpsSettings();
  scheduleAutoSim(120);
  if (btn) {
    btn.textContent = `已全部套用（${stepsList.length} 步）✓`;
  }
  if ($("rec-status")) {
    $("rec-status").textContent = `已一鍵套用 ${stepsList.length} 步連裝方案並自動重算 DPS！`;
  }
}

function attachRecRowTooltip(el, rec) {
  if (!rec) return;
  const trigger = el.querySelector(".rec-main") || el;
  if (rec.kind === "card") {
    const cDef = cardMap.get(rec.itemId);
    if (cDef) attachItemHoverTooltip(trigger, () => ({card: cDef}), {placement: "side", anchorEl: el, delay: 340});
  } else if (rec.kind === "gear") {
    const iDef = itemMap.get(rec.itemId);
    if (iDef) {
      const ov = rec.applyPatch && "override" in rec.applyPatch ? rec.applyPatch.override : null;
      attachItemHoverTooltip(trigger, () => ({def: iDef, entry: ov, slotId: rec.slot, slotName: rec.slotName}), {placement: "side", anchorEl: el, delay: 340});
    }
  }
}

function buildMultiStepPlanSection(plan, baselineDps) {
  const wrap = document.createElement("div");
  wrap.className = "rec-group rec-multistep-box";
  const last = plan[plan.length - 1];
  const head = document.createElement("div");
  head.className = "rec-multistep-head";
  const headInfo = document.createElement("div");
  const hTitle = document.createElement("strong");
  hTitle.textContent = `✨ 最佳 ${plan.length} 步連裝規劃（累積 +${last.deltaPct.toFixed(1)}% · +${format(Math.round(last.deltaDps))} DPS）`;
  const hSub = document.createElement("div");
  hSub.className = "hint";
  hSub.textContent = `基準 ${format(Math.round(baselineDps))} → 完成後 ${format(Math.round(last.dps))} DPS`;
  headInfo.append(hTitle, hSub);

  const applyAllBtn = document.createElement("button");
  applyAllBtn.type = "button";
  applyAllBtn.className = "btn btn-primary btn-sm";
  applyAllBtn.textContent = `✨ 一鍵套用全部 ${plan.length} 步`;
  applyAllBtn.onclick = () => applyMultiStepPlan(plan, applyAllBtn);
  head.append(headInfo, applyAllBtn);
  wrap.append(head);

  const list = document.createElement("div");
  list.className = "rec-list";
  plan.forEach((stepRec, idx) => {
    const row = document.createElement("div");
    row.className = "rec-row";
    const info = document.createElement("div");
    info.className = "rec-row-info";
    const titleLine = document.createElement("div");
    titleLine.className = "rec-row-title";
    const badge = document.createElement("span");
    badge.className = "pill pill-accent";
    badge.textContent = `第 ${stepRec.step} 步`;
    const name = document.createElement("strong");
    name.textContent = stepRec.title;
    titleLine.append(badge, name);
    const sub = document.createElement("div");
    sub.className = "rec-row-sub";
    sub.textContent = stepRec.subtitle || "";
    info.append(titleLine, sub);
    if (stepRec.detail) {
      const desc = document.createElement("div");
      desc.className = "rec-row-desc";
      desc.textContent = stepRec.detail.replace(/\n+/g, " · ");
      info.append(desc);
    }

    const metrics = document.createElement("div");
    metrics.className = "rec-row-metrics";
    const pct = document.createElement("span");
    pct.className = "pill pill-ok rec-pct";
    pct.textContent = `累積 +${stepRec.deltaPct.toFixed(1)}%`;
    const delta = document.createElement("span");
    delta.className = "rec-dps-sub";
    delta.textContent = `本步 +${format(Math.round(stepRec.stepDeltaDps))} → ${format(Math.round(stepRec.dps))} DPS`;
    metrics.append(pct, delta);

    const uptoBtn = document.createElement("button");
    uptoBtn.type = "button";
    uptoBtn.className = "btn btn-outline btn-sm rec-apply-btn";
    uptoBtn.textContent = `套用至第${stepRec.step}步`;
    uptoBtn.onclick = () => applyMultiStepPlan(plan.slice(0, idx + 1), uptoBtn);

    row.append(info, metrics, uptoBtn);
    attachRecRowTooltip(row, stepRec);
    list.append(row);
  });
  wrap.append(list);
  return wrap;
}

function buildRecGroupSection(title, items) {
  const wrap = document.createElement("div");
  wrap.className = "rec-group";
  const head = document.createElement("div");
  head.className = "rec-group-head";
  head.textContent = `${title}（前 ${items.length} 名）`;
  wrap.append(head);

  const list = document.createElement("div");
  list.className = "rec-list";
  items.forEach((rec, idx) => {
    const row = document.createElement("div");
    row.className = "rec-row";

    const info = document.createElement("div");
    info.className = "rec-row-info";

    const titleLine = document.createElement("div");
    titleLine.className = "rec-row-title";
    const rank = document.createElement("span");
    rank.className = "rec-rank";
    rank.textContent = `#${idx + 1}`;
    const name = document.createElement("strong");
    name.textContent = rec.title;
    titleLine.append(rank, name);
    if (rec.mvp) {
      const mvpBadge = document.createElement("span");
      mvpBadge.className = "pill pill-warn";
      mvpBadge.textContent = "MVP";
      titleLine.append(mvpBadge);
    }

    const sub = document.createElement("div");
    sub.className = "rec-row-sub";
    sub.textContent = rec.subtitle || "";
    info.append(titleLine, sub);

    if (rec.detail) {
      const desc = document.createElement("div");
      desc.className = "rec-row-desc";
      desc.textContent = rec.detail.replace(/\n+/g, " · ");
      info.append(desc);
    }

    const metrics = document.createElement("div");
    metrics.className = "rec-row-metrics";
    const pct = document.createElement("span");
    pct.className = "pill pill-ok rec-pct";
    pct.textContent = `+${rec.deltaPct.toFixed(1)}%`;
    const delta = document.createElement("span");
    delta.className = "rec-dps-sub";
    delta.textContent = `+${format(Math.round(rec.deltaDps))} DPS（${format(Math.round(rec.dps))}）`;
    metrics.append(pct, delta);

    const applyBtn = document.createElement("button");
    applyBtn.type = "button";
    applyBtn.className = "btn btn-outline btn-sm rec-apply-btn";
    applyBtn.textContent = "試穿";
    applyBtn.onclick = () => applyOneStepRecommendation(rec, applyBtn);

    row.append(info, metrics, applyBtn);
    attachRecRowTooltip(row, rec);
    list.append(row);
  });
  wrap.append(list);
  return wrap;
}

function renderOneStepRecommendations(result) {
  const box = $("rec-results");
  if (!box) return;
  const groups = [];
  if (result.multiStepPlan?.length >= 2) {
    groups.push(buildMultiStepPlanSection(result.multiStepPlan, result.baselineDps));
  }
  if (result.ammoRecommendations?.length) {
    groups.push(buildRecGroupSection("第 1 步 · 箭矢推薦", result.ammoRecommendations));
  }
  if (result.cardRecommendations?.length) {
    groups.push(buildRecGroupSection("第 1 步 · 換卡推薦", result.cardRecommendations));
  }
  if (result.gearRecommendations?.length) {
    groups.push(buildRecGroupSection("第 1 步 · 換裝推薦", result.gearRecommendations));
  }
  const m = result.monster;
  const mTag = m
    ? `${m.name} Lv.${m.lv}（${element[m.element] ?? m.element}${m.elementLv ?? ""}／${race[m.race] ?? m.race}／${size[m.size] ?? m.size}${m.boss ? "／Boss" : ""}）`
    : "目前目標";
  const summary = document.createElement("div");
  summary.className = "rec-summary-bar";
  summary.textContent = `目標：${mTag} · 基準 DPS ${format(Math.round(result.baselineDps))} · 步數 ${result.stepsRequested ?? 1} · 評估 ${result.evaluatedCount} 次（精度 ${result.trialsUsed ?? 10} 場，${result.elapsedMs} ms）`;

  if (!groups.length) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = "在目前篩選條件下，沒有找到能提升對目標怪 DPS 的更換項目（可調高「計算次數」、切換裝備來源、開啟「含 MVP 卡片」或改看其他部位）。";
    box.replaceChildren(summary, empty);
  } else {
    box.replaceChildren(summary, ...groups);
  }
  box.hidden = false;
  if ($("rec-clear-btn")) $("rec-clear-btn").hidden = false;
}

async function runOneStepRecommender() {
  if (!snapshot) return;
  const monsterId = Number($("monster")?.value);
  if (!monsterId) {
    if ($("rec-status")) $("rec-status").textContent = "請先在左側選擇目標怪物。";
    return;
  }
  const reqId = ++recRequestSeq;
  const btn = $("rec-run-btn");
  const statusEl = $("rec-status");
  const steps = Math.max(1, Math.min(5, Math.trunc(Number($("rec-steps")?.value) || 1)));
  const maxEvaluations = Math.max(20, Math.min(500, Math.trunc(Number($("rec-budget")?.value) || 80)));
  const trials = Math.max(2, Math.min(30, Math.trunc(Number($("rec-trials")?.value) || 10)));
  if ($("rec-steps")) $("rec-steps").value = String(steps);
  if ($("rec-budget")) $("rec-budget").value = String(maxEvaluations);
  if (btn) btn.disabled = true;
  if (statusEl) statusEl.textContent = `正在試算 ${steps} 步推薦（評估上限 ${maxEvaluations} 次 · 驗證 ${trials} 場）…`;
  try {
    const simBase = buildCurrentSimOptions({reroll: false});
    const options = {
      ...simBase,
      monsterId,
      scope: $("rec-scope")?.value || "all",
      slotFilter: $("rec-slot")?.value || "all",
      source: $("rec-source")?.value || "catalog",
      refineForNewGear: Number($("rec-refine")?.value ?? -1),
      includeMvpCards: Boolean($("rec-include-mvp")?.checked),
      steps,
      maxEvaluations,
      trials,
      topN: 10,
      seed: simBase.seed ?? 91237,
    };
    const result = await engine("recommendOneStep", options, {
      timeoutMs: 90000,
      onProgress: p => {
        if (reqId !== recRequestSeq || !statusEl) return;
        statusEl.textContent = `第 ${p.step}/${p.totalSteps} 步 · ${p.phase}（已算 ${p.evaluated}/${p.budget} 次）…`;
      },
    });
    if (reqId !== recRequestSeq) return;
    renderOneStepRecommendations(result);
    if (statusEl) statusEl.textContent = "";
  } catch (error) {
    if (reqId === recRequestSeq && statusEl) {
      statusEl.textContent = `推薦計算失敗：${error.message}`;
    }
  } finally {
    if (reqId === recRequestSeq && btn) btn.disabled = false;
  }
}

$("rec-scope")?.addEventListener("change", syncRecControls);
$("rec-source")?.addEventListener("change", syncRecControls);
$("rec-run-btn")?.addEventListener("click", () => { void runOneStepRecommender(); });
$("rec-clear-btn")?.addEventListener("click", () => {
  if ($("rec-results")) {
    $("rec-results").hidden = true;
    $("rec-results").replaceChildren();
  }
  if ($("rec-clear-btn")) $("rec-clear-btn").hidden = true;
  if ($("rec-status")) $("rec-status").textContent = "";
});
syncRecControls();

// =========================================================================
// Web Mode Setup & Character Management
// =========================================================================

function setupWebMode() {
  $("back-route").hidden = false;
  $("toggle-import").hidden = false;
  $("char-bar").hidden = false;

  $("toggle-import").onclick = () => {
    const drawer = $("import-drawer");
    drawer.hidden = !drawer.hidden;
    if (!drawer.hidden) drawer.scrollIntoView({behavior: "smooth", block: "nearest"});
  };
  $("close-import").onclick = () => { $("import-drawer").hidden = true; };

  const isHttp = location.protocol === "http:" || location.protocol === "https:";
  const pageUrl = `${location.origin}${location.pathname}`;
  const bookmarkletHref = buildBookmarklet(pageUrl);
  const {isIos, isSafari, isMobile} = isIosOrSafariBrowser();

  $("bookmarklet-link").href = bookmarkletHref;
  $("bookmarklet-link").hidden = isMobile;
  $("bookmarklet-link").onclick = event => {
    event.preventDefault();
    $("copy-status").textContent = "請把此按鈕拖曳到書籤列，或點左邊「複製書籤程式碼」。";
  };
  if (isIos || (isSafari && isMobile)) {
    if ($("safari-guide-box")) $("safari-guide-box").hidden = false;
    if ($("bookmarklet-steps")) $("bookmarklet-steps").hidden = true;
  }
  if ($("bookmarklet-code-input")) {
    $("bookmarklet-code-input").value = bookmarkletHref;
    $("bookmarklet-code-input").onclick = () => {
      $("bookmarklet-code-input").select();
      $("bookmarklet-code-input").setSelectionRange(0, bookmarkletHref.length);
    };
  }
  if (!isHttp) {
    $("bookmarklet-origin-hint").textContent = "目前是以本機檔案開啟，書籤跨分頁傳送需要透過 https://（如 GitHub Pages）或 localhost 網址開啟。";
  }

  $("copy-bookmarklet").onclick = async () => {
    const ok = await copyTextToClipboard(bookmarkletHref);
    if (ok) {
      $("copy-status").textContent = isIos
        ? "已複製！請點 Safari 底部「分享」→「加入書籤」，再到書籤點「編輯」清空網址貼上。"
        : "已複製書籤程式碼！請貼到新書籤的網址欄。";
    } else {
      if ($("bookmarklet-fallback-wrap")) $("bookmarklet-fallback-wrap").hidden = false;
      $("bookmarklet-code-input")?.focus();
      $("bookmarklet-code-input")?.select();
      $("copy-status").textContent = "系統阻擋自動複製，請直接長按下方欄位複製。";
    }
  };

  if ($("copy-char-list-url")) {
    $("copy-char-list-url").onclick = async () => {
      const ok = await copyTextToClipboard(`${host}/api/characters`);
      $("status").textContent = ok
        ? "已複製 https://playpq.com/api/characters！請直接貼到已登入遊戲的分頁網址列開啟，即可避開跨站未登入錯誤。"
        : "無法自動複製，請手動於遊戲分頁網址列輸入 https://playpq.com/api/characters";
    };
  }

  $("open-char-api").onclick = () => {
    const id = $("char-id-input").value.trim();
    if (!/^\d+$/.test(id)) {
      $("status").textContent = "請先輸入正確的角色 ID（數字）。";
      return;
    }
    window.open(`${host}/api/characters/${id}?deferCatchup=1`, "_blank", "noopener");
  };

  const applyDecodedPayload = async (parsed, sourceLabel = "手動匯入") => {
    if (parsed?.error && !parsed?.character && !parsed?.snapshot && !Array.isArray(parsed?.characters)) {
      const code = parsed.error?.code || "";
      const msg = parsed.error?.message || String(parsed.error);
      $("status").textContent = code === "UNAUTHENTICATED"
        ? `貼上的是「${msg}」錯誤：Safari 跨站點開 API 首次會被視為未登入，請在剛開的 playpq.com 分頁按一次重新整理（或更新新版書籤小工具），再複製一次！`
        : `API 回傳錯誤：${msg}`;
      return false;
    }
    if (Array.isArray(parsed?.characters) && !parsed?.character && !parsed?.snapshot) {
      const picker = $("api-char-picker");
      if (picker) {
        picker.hidden = false;
        const head = document.createElement("div");
        head.className = "api-char-picker-head";
        head.textContent = `已解析到 ${parsed.characters.length} 隻角色，點選直接開啟快照頁（再全選複製貼回即可）：`;
        const btns = document.createElement("div");
        btns.className = "api-char-picker-btns";
        for (const ch of parsed.characters) {
          const a = document.createElement("a");
          a.className = "btn btn-outline btn-sm";
          a.href = `${host}/api/characters/${ch.id}?deferCatchup=1`;
          a.target = "_blank";
          a.rel = "noopener";
          a.textContent = `${ch.name} (Lv.${ch.baseLv ?? "?"} · #${ch.id}) → 開啟快照`;
          a.onclick = () => {
            if ($("char-id-input")) $("char-id-input").value = String(ch.id);
          };
          btns.append(a);
        }
        picker.replaceChildren(head, btns);
      }
      $("status").textContent = `已解析角色清單（共 ${parsed.characters.length} 隻），請點上方按鈕直接開啟目標角色快照。`;
      return true;
    }
    const isBuildExport = Boolean(parsed?.roDpsBuild && parsed?.snapshot);
    if (!confirmDiscardIfDirty("匯入角色資料")) return false;
    await applyLoadedSnapshot(isBuildExport ? parsed.snapshot : parsed, {
      save: true,
      isCustom: isBuildExport ? Boolean(parsed.isCustom) : false,
      rebirths: isBuildExport ? parsed.rebirths : undefined,
      firstJobLv: parsed.firstJobLv,
      overrides: isBuildExport ? parsed.equipOverrides : {},
      simPreset: isBuildExport ? (parsed.simPreset ?? null) : null,
      sourceLabel,
    });
    if ($("api-char-picker")) $("api-char-picker").hidden = true;
    return true;
  };

  const importRawString = async (rawText, sourceLabel = "手動匯入") => {
    const raw = String(rawText ?? "").trim();
    if (!raw) {
      $("status").textContent = "請先貼上分享連結、角色清單或快照 JSON。";
      return;
    }
    try {
      if (/#(gz|b64|snap)=/.test(raw)) {
        const decoded = await decodeHashPayload(raw);
        if (decoded) {
          await applyDecodedPayload(decoded, "從傳送連結載入");
          $("json-input").value = "";
          return;
        }
      }
      const parsed = JSON.parse(raw);
      await applyDecodedPayload(parsed, sourceLabel);
      $("json-input").value = "";
    } catch (error) {
      $("status").textContent = error instanceof SyntaxError
        ? "內容格式不正確：請貼上完整的角色快照 JSON、角色清單 JSON 或「傳到手機」連結。"
        : error.message;
    }
  };

  if ($("paste-clipboard-import")) {
    $("paste-clipboard-import").onclick = async () => {
      if (!navigator.clipboard?.readText) {
        $("status").textContent = "Safari 請直接點下方輸入框長按「貼上」，貼上後將自動載入。";
        $("json-input")?.focus();
        return;
      }
      try {
        const text = await navigator.clipboard.readText();
        await importRawString(text, "從剪貼簿載入");
      } catch {
        $("status").textContent = "Safari 請直接點下方輸入框長按「貼上」，貼上後將自動載入。";
        $("json-input")?.focus();
      }
    };
  }
  $("json-input").addEventListener("paste", () => {
    setTimeout(() => {
      const val = $("json-input").value.trim();
      if (val && (val.startsWith("{") || /#(gz|b64|snap)=/.test(val))) {
        void importRawString(val, "貼上自動載入");
      }
    }, 30);
  });

  $("import-json").onclick = async () => {
    await importRawString($("json-input").value, "手動匯入");
  };

  if ($("share-char-link")) {
    $("share-char-link").onclick = async () => {
      if (!snapshot) return;
      const v = updateBuildValidationUi();
      if (!v.ok) {
        $("status").textContent = `無法傳送到手機：${v.errors.join("；")}`;
        return;
      }
      try {
        $("status").textContent = "正在產生手機傳送連結…";
        const payload = buildCurrentPayload();
        const hash = await encodeBuildHash(payload);
        const shareUrl = `${pageUrl}${hash}`;
        if (navigator.share && isMobile) {
          try {
            await navigator.share({title: `RO DPS 工作室 · ${snapshot.character.name}`, url: shareUrl});
            $("status").textContent = `已開啟系統分享「${snapshot.character.name}」傳送連結。`;
            return;
          } catch {}
        }
        const ok = await copyTextToClipboard(shareUrl);
        $("status").textContent = ok
          ? `已複製「${snapshot.character.name}」完整配裝傳送連結（含裝備／Buff／DPS 設定）！透過 LINE／AirDrop 傳到手機點擊即可免書籤秒開。`
          : "無法自動複製，請確認瀏覽器剪貼簿權限。";
      } catch (error) {
        $("status").textContent = `產生連結失敗：${error.message}`;
      }
    };
  }

  $("import-file").onchange = async () => {
    const file = $("import-file").files?.[0];
    $("import-file").value = "";
    if (!file) return;
    if (!confirmDiscardIfDirty("匯入角色檔案")) return;
    try {
      const parsed = JSON.parse(await file.text());
      const isBuildExport = Boolean(parsed?.roDpsBuild && parsed?.snapshot);
      await applyLoadedSnapshot(isBuildExport ? parsed.snapshot : parsed, {
        save: true,
        isCustom: isBuildExport ? Boolean(parsed.isCustom) : false,
        rebirths: isBuildExport ? parsed.rebirths : undefined,
        firstJobLv: parsed.firstJobLv,
        overrides: isBuildExport ? parsed.equipOverrides : {},
        simPreset: isBuildExport ? (parsed.simPreset ?? null) : null,
        sourceLabel: file.name,
      });
    } catch (error) {
      $("status").textContent = error instanceof SyntaxError
        ? "檔案不是有效的 JSON 格式。"
        : error.message;
    }
  };

  $("new-custom-char").onclick = async () => {
    if (!confirmDiscardIfDirty("建立新自訂角色")) return;
    await ensureBuilder();
    const count = savedCharacters.filter(c => c.isCustom).length + 1;
    const fresh = createCustomSnapshot({name: `自訂角色 ${count}`, job: "lord_knight", rebirths: 1, baseLv: 99, jobLv: 70});
    activeSavedKey = "";
    await applyLoadedSnapshot(fresh, {
      save: false, isCustom: true, rebirths: 1, firstJobLv: 50, overrides: {},
      sourceLabel: "已建立新自訂角色",
    });
    switchTab("build");
  };

  $("save-current-char").onclick = () => {
    if (!snapshot) return;
    const v = updateBuildValidationUi();
    if (!v.ok) {
      $("status").textContent = `無法儲存：${v.errors.join("；")}`;
      return;
    }
    const entry = upsertSavedCharacter(snapshot, {
      isCustom: currentIsCustom,
      rebirths: currentRebirths,
      firstJobLv: currentFirstJobLv,
      overrides: equipOverrides,
      simPreset: dpsSettingsHydrated ? collectDpsSettings() : null,
    });
    if (entry) {
      $("status").textContent = `已儲存「${entry.name}」配點、裝備、Buff 與 DPS 設定到瀏覽器。`;
    }
  };

  $("saved-character").onchange = async () => {
    const key = $("saved-character").value;
    if (!key) return;
    const found = savedCharacters.find(entry => entry.key === key);
    if (!found) return;
    if (!confirmDiscardIfDirty(`切換到「${found.name}」`)) {
      $("saved-character").value = savedCharacters.some(e => e.key === activeSavedKey) ? activeSavedKey : "";
      return;
    }
    activeSavedKey = found.key;
    await applyLoadedSnapshot(found.snapshot, {
      save: false,
      isCustom: Boolean(found.isCustom),
      rebirths: found.rebirths,
      firstJobLv: found.firstJobLv ?? 50,
      overrides: found.equipOverrides ?? {},
      simPreset: found.simPreset ?? null,
      sourceLabel: found.isCustom ? "已存自訂配點" : "已存匯入角色",
    });
  };

  $("export-json").onclick = () => {
    if (!snapshot) return;
    const v = updateBuildValidationUi();
    if (!v.ok) {
      $("status").textContent = `無法匯出：${v.errors.join("；")}`;
      return;
    }
    const payload = buildCurrentPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {type: "application/json"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ro-idle-build-${snapshot.character.name}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  $("delete-saved").onclick = async () => {
    if (!activeSavedKey) return;
    if (!window.confirm(`確定要刪除已存角色紀錄「${snapshot?.character?.name ?? ""}」嗎？`)) return;
    const prevList = savedCharacters;
    savedCharacters = savedCharacters.filter(entry => entry.key !== activeSavedKey);
    if (!persistSavedList()) {
      savedCharacters = prevList;
      $("status").textContent = "刪除失敗：無法寫入瀏覽器儲存空間，已回復原清單。";
      return;
    }
    if (savedCharacters.length) {
      const next = savedCharacters[0];
      activeSavedKey = next.key;
      renderSavedBar();
      await applyLoadedSnapshot(next.snapshot, {
        save: false,
        isCustom: Boolean(next.isCustom),
        rebirths: next.rebirths,
        firstJobLv: next.firstJobLv ?? 50,
        overrides: next.equipOverrides ?? {},
        simPreset: next.simPreset ?? null,
        sourceLabel: "已切換角色",
      });
    } else {
      activeSavedKey = "";
      renderSavedBar();
      const fresh = createCustomSnapshot({name: "自訂角色", job: "lord_knight", rebirths: 1, baseLv: 99, jobLv: 70});
      await applyLoadedSnapshot(fresh, {
        save: false, isCustom: true, rebirths: 1, firstJobLv: 50, overrides: {},
        sourceLabel: "已刪除紀錄並建立預設自訂角色",
      });
    }
  };

  window.addEventListener("message", event => {
    if (event.origin !== host) return;
    if (event.data?.type !== "ro-dps-snapshot" || !event.data.snapshot) return;
    if (event.data.channel && event.data.channel !== "studio") return;
    externalLoadStarted = true;
    try { event.source?.postMessage({type: "ro-dps-ack", channel: "studio"}, event.origin); } catch {}
    if (location.hash === "#waiting") history.replaceState(null, "", location.pathname + location.search);
    void applyLoadedSnapshot(event.data.snapshot, {save: true, isCustom: false, sourceLabel: "從遊戲分頁傳送"}).then(() => {
      switchTab("simulate");
    });
  });

  window.addEventListener("hashchange", async () => {
    try {
      const fromHash = await decodeHashSnapshot();
      if (fromHash) {
        externalLoadStarted = true;
        const isBuildExport = Boolean(fromHash?.roDpsBuild && fromHash?.snapshot);
        await applyLoadedSnapshot(isBuildExport ? fromHash.snapshot : fromHash, {
          save: true,
          isCustom: isBuildExport ? Boolean(fromHash.isCustom) : false,
          rebirths: isBuildExport ? fromHash.rebirths : undefined,
          firstJobLv: fromHash.firstJobLv,
          overrides: isBuildExport ? fromHash.equipOverrides : {},
          simPreset: isBuildExport ? (fromHash.simPreset ?? null) : null,
          sourceLabel: isBuildExport ? "從傳送連結載入" : "從遊戲分頁傳送",
        });
        switchTab("simulate");
      }
    } catch (error) {
      $("status").textContent = error.message;
    }
  });

  const pingOpenerReady = () => {
    if (window.opener && !externalLoadStarted) {
      try { window.opener.postMessage({type: "ro-dps-ready", channel: "studio"}, host); } catch {}
    }
  };
  pingOpenerReady();
  if (location.hash === "#waiting" && window.opener) {
    let pings = 0;
    const timer = setInterval(() => {
      if (externalLoadStarted || !window.opener || ++pings > 16) { clearInterval(timer); return; }
      pingOpenerReady();
    }, 350);
  }
}

function setupResourcePackUi() {
  const toggleBtn = $("toggle-resource-pack");
  const drawer = $("resource-pack-drawer");
  const closeBtn = $("close-resource-pack");
  const fileInput = $("rpack-file-input");
  const clearBtn = $("rpack-clear-all");
  const statusEl = $("rpack-status");
  const listEl = $("rpack-list");
  if (!toggleBtn || !drawer) return;

  const fmtSize = bytes => {
    const mb = (Number(bytes) || 0) / (1024 * 1024);
    return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round((Number(bytes) || 0) / 1024))} KB`;
  };

  const renderPackUi = summary => {
    const sum = summary || getPackSummary();
    toggleBtn.textContent = sum.loaded ? `📦 資源包 (${sum.packs.length})` : "📦 資源包";
    toggleBtn.classList.toggle("is-loaded", sum.loaded);
    if (clearBtn) clearBtn.hidden = !sum.loaded;
    if (statusEl) {
      if (!sum.loaded) {
        statusEl.textContent = "尚未匯入資源包（目前使用內建代用圖示與舞台）";
      } else {
        const caps = [
          sum.hasSkills && "技能圖示",
          sum.hasItems && "裝備圖示",
          sum.hasStandingAvatar && "角色形象",
          (sum.hasMobAnim || sum.hasMobPortrait) && "魔物圖",
          sum.hasBattleAvatar && "戰鬥動作",
          sum.hasSkillEffects && "技能特效",
        ].filter(Boolean);
        statusEl.textContent = `已載入 ${sum.packs.length} 個資源包（共 ${sum.totalFiles.toLocaleString("en-US")} 檔${caps.length ? ` · ${caps.join("／")}` : ""}）`;
      }
    }
    if (listEl) {
      listEl.hidden = !sum.loaded;
      listEl.replaceChildren(...sum.packs.map(pk => {
        const li = document.createElement("li");
        li.className = "rpack-item";
        const info = document.createElement("span");
        info.textContent = `${pk.label} · ${pk.fileName}（${pk.count.toLocaleString("en-US")} 檔，${fmtSize(pk.size)}）`;
        const rm = document.createElement("button");
        rm.type = "button";
        rm.className = "btn btn-ghost btn-sm";
        rm.textContent = "移除";
        rm.onclick = async () => {
          await removePack(pk.key);
        };
        li.append(info, rm);
        return li;
      }));
    }
  };

  toggleBtn.onclick = () => { drawer.hidden = !drawer.hidden; };
  if (closeBtn) closeBtn.onclick = () => { drawer.hidden = true; };
  if (fileInput) {
    fileInput.onchange = async () => {
      const files = fileInput.files;
      if (!files || !files.length) return;
      try {
        await importPackFiles(files, msg => {
          if (statusEl) statusEl.textContent = msg;
        });
      } catch (err) {
        if (statusEl) statusEl.textContent = `匯入失敗：${err?.message || String(err)}`;
      } finally {
        fileInput.value = "";
      }
    };
  }
  if (clearBtn) {
    clearBtn.onclick = async () => {
      if (!window.confirm("確定要清除 Studio 本機快取的全部資源包嗎？")) return;
      await clearAllPacks();
    };
  }

  subscribeResourcePack(sum => {
    renderPackUi(sum);
    renderSkillTree();
    renderGearGrid();
  });
  void initResourcePack().then(renderPackUi);
}

async function init() {
  setupResourcePackUi();
  try {
    if (isExtension) {
      $("refresh").hidden = false;
      $("refresh").onclick = loadFromExtension;
      switchTab("simulate");
      await loadFromExtension();
      return;
    }

    setupWebMode();
    savedCharacters = loadSavedList();
    renderSavedBar();
    towerCtrl = createTowerController({
      $,
      callEngine: engine,
      cancelWorker: resetWorker,
      switchTab,
      getBuilderInfo: () => builderInfo,
      getJobName: id => jobMap.get(id)?.name || id,
      ensureEquipmentCatalog: async snap => {
        if (itemMap.size > 0) return;
        const targetSnap = snap || snapshot;
        if (!targetSnap?.character) return;
        try {
          const cat = await engine("equipment", {snapshot: targetSnap});
          if (Array.isArray(cat?.items)) itemMap = new Map(cat.items.map(i => [i.id, i]));
          if (Array.isArray(cat?.cards)) cardMap = new Map(cat.cards.map(c => [c.id, c]));
        } catch {}
      },
      getItemName: id => itemMap.get(id)?.name || cardMap.get(id)?.name || null,
      getItemDef: id => itemMap.get(id) || null,
      getCardName: id => cardMap.get(id)?.name || null,
      getSlotGearMemory: () => structuredClone(slotGearMemory),
      getSavedGearLoadouts: () => structuredClone(savedGearLoadouts),
      recordSlotGear: (slot, entry, opts = {}) => {
        const ok = commitSlotMemory(slot, entry, {pin: true, ...opts});
        if (ok) {
          if (selectedSlot === slot) renderSlotMemoryRow(slot);
          if (pinnedSlots.has(slot)) renderDpsQuickGear();
        }
        return ok;
      },
      getSavedCharacters: () => savedCharacters.map(entry => ({
        key: entry.key,
        label: entry.name,
        snapshot: entry.snapshot,
        scenario: {equipOverrides: entry.equipOverrides || {}},
      })),
      captureStudioMember: () => ({
        snapshot: snapshot ? structuredClone(snapshot) : null,
        scenario: {
          ammoItemId: $("ammo-choice")?.value ? Number($("ammo-choice").value) : undefined,
          equipOverrides: cleanEquipOverrides(equipOverrides),
          simOverrides: readSimOverrides(),
        },
      }),
      loadMemberIntoStudio: async (snap, scen) => {
        await applyLoadedSnapshot(snap, {
          save: false,
          isCustom: true,
          overrides: scen?.equipOverrides || {},
        });
        if (scen?.ammoItemId && $("ammo-choice")) {
          $("ammo-choice").value = String(scen.ammoItemId);
          schedulePreview();
        }
      },
    });
    towerCtrl.init();
    $("role").textContent = "正在載入職業與戰鬥引擎…";

    await Promise.all([ensureTargets(), ensureBuilder()]);
    if (externalLoadStarted) return;

    try {
      const fromHash = await decodeHashSnapshot();
      if (fromHash) {
        externalLoadStarted = true;
        const isBuildExport = Boolean(fromHash?.roDpsBuild && fromHash?.snapshot);
        await applyLoadedSnapshot(isBuildExport ? fromHash.snapshot : fromHash, {
          save: true,
          isCustom: isBuildExport ? Boolean(fromHash.isCustom) : false,
          rebirths: isBuildExport ? fromHash.rebirths : undefined,
          firstJobLv: fromHash.firstJobLv,
          overrides: isBuildExport ? fromHash.equipOverrides : {},
          simPreset: isBuildExport ? (fromHash.simPreset ?? null) : null,
          sourceLabel: isBuildExport ? "從傳送連結載入" : "從遊戲分頁傳送",
        });
        switchTab("simulate");
        return;
      }
    } catch (error) {
      $("status").textContent = error.message;
    }

    if (externalLoadStarted) return;

    if (location.hash === "#waiting") {
      $("role").textContent = "正在等待遊戲分頁傳送角色…";
      $("status").textContent = "正在接收來自 playpq.com 的角色快照…";
      setTimeout(() => {
        if (!externalLoadStarted && !snapshot && location.hash === "#waiting") {
          history.replaceState(null, "", location.pathname + location.search);
          $("role").textContent = "傳送逾時（請更新新版書籤）";
          $("import-drawer").hidden = false;
          $("status").textContent = "等待逾時：請確認已回到遊戲分頁點選角色，或重新複製最新版書籤程式碼。";
        }
      }, 8000);
      return;
    }

    if (savedCharacters.length) {
      const first = savedCharacters[0];
      activeSavedKey = first.key;
      renderSavedBar();
      await applyLoadedSnapshot(first.snapshot, {
        save: false,
        isCustom: Boolean(first.isCustom),
        rebirths: first.rebirths,
        firstJobLv: first.firstJobLv ?? 50,
        overrides: first.equipOverrides ?? {},
        simPreset: first.simPreset ?? null,
        sourceLabel: first.isCustom ? "已存自訂配點" : "已存匯入角色",
      });
    } else {
      // Immediately ready to use with a standalone custom character!
      const fresh = createCustomSnapshot({name: "自訂騎士領主", job: "lord_knight", rebirths: 1, baseLv: 99, jobLv: 70});
      await applyLoadedSnapshot(fresh, {
        save: false,
        isCustom: true,
        rebirths: 1,
        firstJobLv: 50,
        overrides: {},
        sourceLabel: "可直接開始自訂配點，或點右上「匯入遊戲角色」",
      });
    }
    checkAndOfferStudioDraft();
    setInterval(saveStudioDraftIfDirty, 30000);
    window.addEventListener("beforeunload", saveStudioDraftIfDirty);
  } catch (error) {
    $("role").textContent = "初始化失敗";
    $("status").textContent = error?.message ?? String(error);
  }
}

// Read-only hooks for the reproducible QA suite. Only present with ?qa=1.
if (new URLSearchParams(location.search).has("qa")) {
  window.__studioQa = {
    gearIconKeyFor,
    createGearSlotIcon,
    gearIconKeys: () => Object.keys(GEAR_ICON_PATHS),
    slotIds: () => (equipCatalog?.slots ?? []).map(slot => slot.id),
    statBreakdown: () => [...document.querySelectorAll("#stat-allocator .stat-row")].map(row => ({
      stat: row.dataset.stat,
      base: Number(row.dataset.base),
      equip: Number(row.dataset.equip),
      final: Number(row.dataset.final),
    })),
    compatibleCardIds: slot => {
      const entry = effectiveSlotEntry(slot);
      const def = entry ? itemMap.get(entry.itemId) : null;
      return def?.cardSlots ? compatibleCardsFor(slot, def).map(card => card.id) : [];
    },
    cardSlotType: slot => {
      const entry = effectiveSlotEntry(slot);
      const def = entry ? itemMap.get(entry.itemId) : null;
      return def ? cardSlotTypeFor(slot, def) : null;
    },
    equipOverrides: () => structuredClone(equipOverrides),
    gearStats: () => structuredClone(lastGearStats),
  };
}

void init();
