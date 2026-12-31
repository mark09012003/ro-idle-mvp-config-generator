import { beforeMorphHp } from "./src/game/sim/instantMetamorph";
// SPDX-License-Identifier: GPL-3.0-only
import { createGameState, type GameState, type ActiveMonster, type ActiveBuff } from "./src/game/sim/state";
import { attachPartyHooks, autoEquipFor, derived, monsterAttack, moveTime, nextEventTime, observeDamage, performMobSkill, plagiarizable, processAt, receiveHealing, refillAmmo, setDamageImmunity, skillItemsAt, type Ally } from "./src/game/sim/engine";
import { SONGS, type PerformerCtx } from "./src/game/combat/songs";
import { defaultAutoConfig } from "./src/game/ai/config";
import { MONSTERS, type MonsterDef } from "./src/game/data/monsters";
import { INSTANCE_MONSTER_LIST } from "./src/game/data/instance";
import { MAPS } from "./src/game/data/maps";
import { JOBS } from "./src/game/data/jobs";
import { baseJobOf, isUpper } from "./src/game/data/jobFamily";
import { SKILLS, atLv } from "./src/game/data/skills";
import { canAttackWithSkill, kyrieShield, POTION_PITCHER_POTIONS, safetywallHits, SAGE_FIELDS, sanctuaryHeal, SKILL_BUFFS, SKILL_EFFECTS, slimPotionAt, SUPPORT_SCOPE } from "./src/game/combat/skillEffects";
import { attackerElementMod, cardfixPermille, monsterDefender, playerHitRate, playerCritRate } from "./src/game/combat/damage";
import { effectiveMonster, POISON_INTERVAL_MS, STATUS_NAMES, type MobStatusId, type MobStatuses } from "./src/game/combat/monsterStatus";
import { buffDisplayName, getBuff, isKnownBuff } from "./src/game/data/buffs";
import { elementModifier } from "./src/game/data/elements";
import { getItem, ITEMS, registerItemDefs } from "./src/game/data/items";
import { lists as PUBLIC_CATALOG_LISTS } from "./src/game/data/publicCatalog";
import { WORLD_STAGE } from "./src/game/config/contentSwitches";
import { CONTENT_STAGES } from "./src/game/data/contentStages";
import { ITEM_COMBOS } from "./src/game/data/itemCombos";

// Studio-only IDs for timed items omitted from the public pack. Innate card
// bonuses belong to the weapon itself, leaving all four sockets available.
const timedWeapons = [
  { id: 990001, name: "趙陽之劍", baseId: 1101, kind: "單手劍" },
  { id: 990002, name: "趙陽之拳刃", baseId: 1250, kind: "雙手拳刃" },
];
for (const {id, name, baseId, kind} of timedWeapons) {
  const base = getItem(baseId);
  if (base.category !== "equipment" || ITEMS.has(id)) throw new Error("限時武器資料衝突：" + name);
  const bonuses = Object.assign({}, ...[4147, 4142, 4305].map(cardId => {
    const card = getItem(cardId);
    if (card.category !== "card" || !card.bonuses) throw new Error("缺少內建卡片：" + cardId);
    return card.bonuses;
  }));
  registerItemDefs([{
    id, key: "StudioTimed_" + id, name, category: "equipment", slots: ["weapon"],
    weaponType: base.weaponType, jobs: base.jobs, weight: base.weight,
    equipLevel: 1, cardSlots: 4, refineable: false, weaponLevel: 4, atk: 300,
    buy: 0, sell: 0, bonuses,
    desc: kind + "，武器等級 4，攻擊力 300，首次裝備後限時 24 小時。\n" +
      "內建巴風特、死靈、烏龜將軍卡片效果，另可插 4 張卡片。\n" +
      "命中 -10，普攻波及附近怪物，攻速 +10%，對所有怪物物理傷害 +20%，物理攻擊時 3% 自動施放怒爆 Lv10。\n" +
      "模擬假設：職業與重量比照" + base.name + "，等級 1 可用，不可精煉，不計到期時間。",
  }]);
}

const PQ_OPEN_ITEM_IDS = new Set<number>([
  ...timedWeapons.map(w => w.id),
  ...PUBLIC_CATALOG_LISTS.equipment.map(i => i.id),
  ...PUBLIC_CATALOG_LISTS.items.map(i => i.id),
]);
const isPqOpenItem = (id: number) => PQ_OPEN_ITEM_IDS.has(id);
import { getAmmo, getEquipped, SLOT_NAMES } from "./src/game/items/equipment";
import { PETS, PET_INTIMATE, petOf } from "./src/game/data/pets";
import { AILMENT_NAMES, BLEEDING_TICK_MS } from "./src/game/combat/ailments";
import { randInt } from "./src/game/core/rng";
import { HP_REGEN_INTERVAL_MS, SP_REGEN_INTERVAL_MS } from "./src/game/character/stats";
import { NEVER } from "./src/game/config/gameplay";
import type { GameSnapshot } from "./src/game/view";
export { towerCatalog, simulateTower, suggestTowerSettings, copyTowerFromIdle } from "./tower-sim";

const PURE_MOB_DEFENSE_SKILLS = new Set([
  "NPC_STONESKIN", "HP_ASSUMPTIO", "CR_AUTOGUARD", "NPC_DEFENDER",
  "MG_SAFETYWALL", "AL_PNEUMA", "NPC_KEEPING", "NPC_BARRIER",
  "NPC_AGIUP", "AL_INCAGI", "SM_ENDURE",
  "NPC_ATTRICHANGE", "NPC_CHANGEFIRE", "NPC_CHANGEWATER",
  "NPC_CHANGEWIND", "NPC_CHANGEGROUND", "NPC_CHANGEHOLY", "NPC_CHANGETELEKINESIS",
]);
const REFLECT_MOB_DEFENSE_SKILLS = new Set([
  "CR_REFLECTSHIELD", "NPC_MAGICMIRROR", "KN_AUTOCOUNTER",
]);

function summarizeMobDefense(mob: MonsterDef) {
  const out: {skill: string; name: string; lv: number; opening: boolean}[] = [];
  const seen = new Map<string, {skill: string; name: string; lv: number; opening: boolean}>();
  for (const e of mob.skills ?? []) {
    if (!PURE_MOB_DEFENSE_SKILLS.has(e.skill) && !REFLECT_MOB_DEFENSE_SKILLS.has(e.skill)) continue;
    const isOpening = (e.state === "idle" || e.state === "chase" || e.state === "any" || e.cond === "onspawn") &&
      (e.cond === "always" || e.cond === "onspawn") && e.rate >= 5000;
    const prev = seen.get(e.skill);
    if (prev) {
      if (e.lv > prev.lv) prev.lv = e.lv;
      if (isOpening) prev.opening = true;
    } else {
      const entry = {
        skill: e.skill,
        name: e.name || SKILLS.get(e.skill)?.name || e.skill,
        lv: e.lv,
        opening: isOpening,
      };
      seen.set(e.skill, entry);
      out.push(entry);
    }
  }
  return out;
}

const DUMMY_MONSTER_ID = 999999;
const DUMMY_VALID_ELEMENTS = new Set(["neutral", "water", "earth", "fire", "wind", "poison", "holy", "dark", "ghost", "undead"]);
const DUMMY_VALID_RACES = new Set(["formless", "undead", "brute", "plant", "insect", "fish", "demon", "demihuman", "angel", "dragon"]);
const DUMMY_VALID_SIZES = new Set(["small", "medium", "large"]);

type DummyConfig = {
  lv?: number;
  def?: number;
  vit?: number;
  mdef?: number;
  int?: number;
  agi?: number;
  luk?: number;
  element?: string;
  elementLv?: number;
  race?: string;
  size?: "small" | "medium" | "large";
  boss?: boolean;
};

function buildDummyMonster(cfg?: DummyConfig): MonsterDef {
  const clamp = (v: unknown, fallback: number, min: number, max: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.trunc(n))) : fallback;
  };
  const lv = clamp(cfg?.lv, 99, 1, 200);
  const def = clamp(cfg?.def, 0, 0, 99);
  const mdef = clamp(cfg?.mdef, 0, 0, 99);
  const vit = clamp(cfg?.vit, 0, 0, 999);
  const intel = clamp(cfg?.int, 0, 0, 999);
  const agi = clamp(cfg?.agi, 1, 0, 999);
  const luk = clamp(cfg?.luk, 0, 0, 999);
  const element = typeof cfg?.element === "string" && DUMMY_VALID_ELEMENTS.has(cfg.element) ? cfg.element : "neutral";
  const elementLv = clamp(cfg?.elementLv, 1, 1, 4);
  const race = typeof cfg?.race === "string" && DUMMY_VALID_RACES.has(cfg.race) ? cfg.race : "formless";
  const size = typeof cfg?.size === "string" && DUMMY_VALID_SIZES.has(cfg.size) ? cfg.size : "medium";
  const boss = Boolean(cfg?.boss);
  return {
    id: DUMMY_MONSTER_ID,
    key: "TEST_DUMMY",
    name: "測試用木樁",
    lv,
    hp: 99999999,
    atk: [0, 0],
    def,
    mdef,
    stats: {str: 1, agi, vit, int: intel, dex: 1, luk},
    range: 1,
    size,
    race,
    element,
    elementLv,
    boss,
    behavior: "passive",
    looter: false,
    walkSpeed: 400,
    attackDelay: 999999999,
    attackMotion: 500,
    damageMotion: 0,
    baseExp: 0,
    jobExp: 0,
    skills: [],
    drops: [],
  } as unknown as MonsterDef;
}

function applyDummyConfig(cfg?: DummyConfig) {
  (MONSTERS as Map<number, MonsterDef>).set(DUMMY_MONSTER_ID, buildDummyMonster(cfg));
}

applyDummyConfig();
for (const mob of INSTANCE_MONSTER_LIST) {
  if (!MONSTERS.has(mob.id)) (MONSTERS as Map<number, MonsterDef>).set(mob.id, mob);
}

export const targets = [
  {
    id: DUMMY_MONSTER_ID, name: "測試用木樁", lv: 99, hp: 99999999,
    element: "neutral", elementLv: 1, race: "formless",
    size: "medium", def: 0, mdef: 0, boss: false, dummy: true,
    defenseSkills: [],
  },
  ...[...MONSTERS.values()].filter(monster => monster.hp > 0 && monster.id !== DUMMY_MONSTER_ID)
    .map(monster => ({
      id: monster.id, name: monster.name, lv: monster.lv, hp: monster.hp,
      element: monster.element, elementLv: monster.elementLv, race: monster.race,
      size: monster.size, def: monster.def, mdef: monster.mdef, boss: !!monster.boss,
      defenseSkills: summarizeMobDefense(monster),
    })),
];

const MONSTER_SKILL_NAMES = new Map<string, string>();
for (const mob of MONSTERS.values()) {
  for (const entry of mob.skills ?? []) {
    if (entry.skill && entry.name && !MONSTER_SKILL_NAMES.has(entry.skill)) {
      MONSTER_SKILL_NAMES.set(entry.skill, entry.name);
    }
  }
}

function skillDisplayName(id: string, monsterId?: number) {
  if (monsterId !== undefined) {
    const mobSkill = MONSTERS.get(monsterId)?.skills?.find(entry => entry.skill === id && entry.name);
    if (mobSkill?.name) return mobSkill.name;
  }
  return SKILLS.get(id)?.name ?? MONSTER_SKILL_NAMES.get(id) ?? id;
}

export function builderCatalog() {
  const jobs = Object.values(JOBS).map(job => {
    const from = job.jobChange?.from ?? null;
    const tier = !from ? 0 : job.id === "supernovice" ? 1 : (from === "novice" || from === "novice_high") ? 1 : 2;
    return {
      id: job.id,
      name: job.name,
      upper: isUpper(job.id),
      tier,
      maxJobLv: job.maxJobLv,
      from,
      rebirthOf: job.jobChange?.rebirthOf ? [...job.jobChange.rebirthOf] : null,
      skillTree: job.skillTree.map(entry => {
        const sk = SKILLS.get(entry.id);
        return {
          id: entry.id,
          name: sk?.name ?? entry.id,
          maxLv: entry.maxLv,
          requires: entry.requires ? {...entry.requires} : null,
          questJobLv: entry.questJobLv ?? null,
          minJobLv: entry.minJobLv ?? null,
          attack: canAttackWithSkill(entry.id),
          kind: sk?.kind ?? "passive",
          desc: sk?.descs?.[0] ?? "",
          descs: sk?.descs ?? [],
        };
      }),
    };
  });
  const pets = PETS.map(p => ({
    mob: p.mob,
    egg: p.egg,
    name: p.name,
    gen: p.gen,
    loyalText: [...p.loyalText],
    loyalUnsupported: p.loyalUnsupported ? [...p.loyalUnsupported] : [],
    hasBonus: Object.keys(p.loyal).length > 0,
  }));
  return {
    jobs,
    pets,
    copyableSkills: [...SKILLS.values()].filter(skill => plagiarizable(skill.id)).map(skill => ({
      id: skill.id, name: skill.name, maxLv: skill.maxLv, attack: canAttackWithSkill(skill.id), descs: skill.descs ?? [],
    })),
    defaultConfig: defaultAutoConfig(),
  };
}

export function attackSkills(snapshot: GameSnapshot) {
  const learned = {...snapshot.character.skills};
  const copy = snapshot.character.plagiarized;
  if (copy && plagiarizable(copy.skill)) {
    learned[copy.skill] = Math.max(learned[copy.skill] ?? 0, Math.min(copy.lv, learned.RG_PLAGIARISM ?? 0));
  }
  return Object.entries(learned).flatMap(([id, lv]) => {
    const skill = SKILLS.get(id);
    return skill && lv > 0 && canAttackWithSkill(id) ? [{id, name: skill.name, lv, descs: skill.descs ?? []}] : [];
  });
}

export type SupportSkillKind = "sp" | "heal" | "buff";
export type SupportSelfHealMode = "autoFull" | "periodic" | "potion" | "none";
export type SupportOptions = {
  autoHpConversion?: boolean;
  hpConversionLv?: number;
  soulChangeThresholdPct?: number;
  selfHealMode?: SupportSelfHealMode;
  selfHealAmount?: number;
  selfHealInterval?: number;
  allyMaxHp?: number;
  allyMaxSp?: number;
  allySpRemain?: number;
  allyVit?: number;
  allyInt?: number;
  allyCount?: number;
};

const SUPPORT_SP_SKILLS = new Set(["PF_SOULCHANGE", "PF_HPCONVERSION", "MO_ABSORBSPIRITS"]);
const SUPPORT_HEAL_SKILLS = new Set(["AL_HEAL", "PR_SANCTUARY", "AM_POTIONPITCHER", "CR_SLIMPITCHER", "NV_FIRSTAID"]);
const SUPPORT_EXCLUDED_SKILLS = new Set([
  "LK_TENSIONRELAX", "TF_HIDING", "AS_CLOAKING", "ST_CHASEWALK",
  "MO_BLADESTOP", "CG_MARIONETTE", "CR_DEVOTION", "HP_BASILICA",
  "AL_TELEPORT", "AL_WARP", "AL_RUWACH", "MG_SIGHT", "HT_DETECTING",
  "TF_PICKSTONE", "MC_IDENTIFY", "MC_VENDING", "MC_CHANGECART",
  "AM_PHARMACY", "AM_CALLHOMUN", "AM_REST", "AM_RESURRECTHOMUN",
  "AM_CANNIBALIZE", "AM_SPHEREMINE", "SA_ABRACADABRA", "SA_AUTOSPELL",
  "ALL_BUYING_STORE", "SA_CREATECON",
  "MO_CALLSPIRITS", "CH_SOULCOLLECT",
]);
const SUPPORT_PRIORITY_ORDER: Record<string, number> = {
  PF_SOULCHANGE: 1,
  PF_HPCONVERSION: 2,
  AM_POTIONPITCHER: 3,
  MO_ABSORBSPIRITS: 4,
  AL_HEAL: 10,
  PR_SANCTUARY: 11,
  CR_SLIMPITCHER: 12,
  NV_FIRSTAID: 13,
};

export function supportSkills(snapshot: GameSnapshot) {
  const learned = {...snapshot.character.skills};
  const copy = snapshot.character.plagiarized;
  if (copy && plagiarizable(copy.skill)) {
    learned[copy.skill] = Math.max(learned[copy.skill] ?? 0, Math.min(copy.lv, learned.RG_PLAGIARISM ?? 0));
  }
  const list: {
    id: string;
    name: string;
    lv: number;
    kind: SupportSkillKind;
    spAtLv5?: boolean;
    targetType: "ally" | "party" | "self";
    hpConversionMaxLv?: number;
    hasSoulCollect?: boolean;
    descs: string[];
  }[] = [];
  for (const [id, lv] of Object.entries(learned)) {
    if (!(lv > 0) || SUPPORT_EXCLUDED_SKILLS.has(id)) continue;
    const skill = SKILLS.get(id);
    if (!skill || skill.kind === "passive") continue;
    const eff = SKILL_EFFECTS[id];
    if (!eff) continue;
    let kind: SupportSkillKind | null = null;
    if (SUPPORT_SP_SKILLS.has(id)) kind = "sp";
    else if (SUPPORT_HEAL_SKILLS.has(id)) kind = "heal";
    else if (eff.type === "buff" && !Object.hasOwn(SONGS, id)) kind = "buff";
    else if (eff.type === "cure") kind = "buff";
    if (!kind) continue;
    const scope = SUPPORT_SCOPE[id];
    const targetType: "ally" | "party" | "self" =
      scope === "party" || id === "PR_SANCTUARY" || id === "CR_SLIMPITCHER" ? "party"
      : (scope === "others" || scope === "single" || id === "AL_HEAL" || id === "AM_POTIONPITCHER") ? "ally"
      : "self";
    list.push({
      id,
      name: skill.name,
      lv,
      kind,
      ...(id === "AM_POTIONPITCHER" ? {spAtLv5: true} : {}),
      targetType,
      ...(id === "PF_SOULCHANGE" ? {hpConversionMaxLv: learned.PF_HPCONVERSION ?? 0} : {}),
      ...(id === "MO_ABSORBSPIRITS" ? {hasSoulCollect: (learned.CH_SOULCOLLECT ?? 0) > 0} : {}),
      descs: skill.descs ?? [],
    });
  }
  const kindOrder: Record<SupportSkillKind, number> = {sp: 0, heal: 1, buff: 2};
  list.sort((a, b) => {
    const pa = SUPPORT_PRIORITY_ORDER[a.id] ?? (100 + kindOrder[a.kind] * 10 + (a.targetType === "self" ? 2 : 0));
    const pb = SUPPORT_PRIORITY_ORDER[b.id] ?? (100 + kindOrder[b.kind] * 10 + (b.targetType === "self" ? 2 : 0));
    return pa - pb || a.name.localeCompare(b.name, "zh-Hant");
  });
  return list;
}

const GOSPEL_PULSE_ID = "PA_GOSPEL";
const MAX_GOSPEL_CASTERS = 11;
const GOSPEL_FIXED_BUFFS: Record<string, {name: string; bonuses: Record<string, unknown>}> = {
  nativeIncAtkRate: {name: "聖音：ATK +100%", bonuses: {atkRate: 100}},
  nativeIncAllStatus: {name: "聖音：全素質 +20", bonuses: {stats: {str: 20, agi: 20, vit: 20, int: 20, dex: 20, luk: 20}}},
  nativeIncMhpRate: {name: "聖音：最大 HP +100%", bonuses: {maxHpRate: 100}},
  nativeIncMspRate: {name: "聖音：最大 SP +100%", bonuses: {maxSpRate: 100}},
  nativeIncHit: {name: "聖音：命中 HIT +50", bonuses: {hit: 50}},
  nativeIncFlee: {name: "聖音：迴避 FLEE +50", bonuses: {flee: 50}},
  nativeIncDefRate: {name: "聖音：DEF +25%", bonuses: {defRate: 25}},
  nativeScResist: {name: "聖音：全異常免疫", bonuses: {resEff: Object.fromEntries(Object.keys(AILMENT_NAMES).map(k => [k, 10000]))}},
};
const gospelBuffIds = [GOSPEL_PULSE_ID, ...Object.keys(GOSPEL_FIXED_BUFFS)];

const manualItemBuffIds = [
  "itemEndowFire", "itemEndowWater", "itemEndowEarth", "itemEndowWind",
  "atkPotion20", "matkPotion20", "speedup25",
  "aspdPotion1", "aspdPotion2", "aspdPotion3", "resistFire", "resistWater", "resistWind", "resistEarth",
  "strFood5", "agiFood5", "vitFood5", "intFood5", "dexFood5", "lukFood5",
].filter(isKnownBuff);
// These effects depend on a live caster link, a placed field, or a preceding attack.
const contextualBuffs = new Set([
  "CG_MARIONETTE", "CR_DEVOTION", "HP_BASILICA", "HW_GRAVITATION", "MO_BLADESTOP", "MO_EXTREMITYFIST", "SA_LANDPROTECTOR",
]);
const jobBuffSkills = new Map(Object.values(JOBS).map(job => [job.id, new Set(job.skillTree.map(skill => skill.id))]));
const manualSkillBuffIds = Object.keys(SKILL_BUFFS).filter(id =>
  SKILLS.has(id) && !Object.hasOwn(SONGS, id) && !contextualBuffs.has(id) &&
  (Object.hasOwn(SUPPORT_SCOPE, id) || [...jobBuffSkills.values()].some(skills => skills.has(id))));

function manualBuffIdsFor(job: GameSnapshot["character"]["job"]) {
  const own = jobBuffSkills.get(job);
  return [
    ...manualSkillBuffIds.filter(id => id === "CR_PROVIDENCE" ? baseJobOf(job) !== "crusader" :
      Object.hasOwn(SUPPORT_SCOPE, id) || own?.has(id)),
    ...manualItemBuffIds,
    ...(job === "assassin_cross" && isKnownBuff("poisonBottleAspd") ? ["poisonBottleAspd"] : []),
  ];
}
const songStats: Record<string, readonly (keyof PerformerCtx["stats"])[]> = {
  BA_WHISTLE:["agi", "luk"],
  BA_ASSASSINCROSS:["agi"],
  BA_POEMBRAGI:["dex", "int"],
  BA_APPLEIDUN:["vit"],
  DC_HUMMING:["dex"],
  DC_FORTUNEKISS:["luk"],
  DC_SERVICEFORYOU:["int"],
  BD_DRUMBATTLEFIELD:[],
  BD_RINGNIBELUNGEN:[],
  BD_SIEGFRIED:[],
};
const songIds = Object.keys(songStats).filter(id => SONGS[id]?.party && SKILLS.has(id));
const MARIONETTE_BUFF_ID = "CG_MARIONETTE2";
const MARIONETTE_STATS = ["str", "agi", "vit", "int", "dex", "luk"] as const;
const manualStatuses: Partial<Record<MobStatusId, number>> = {
  aeterna:1, provoke:10, quagmire:5, crucis:10, decagi:10, mindBreaker:5,
  freeze:1, stone:1, stun:1, sleep:1, silence:1, blind:1, poison:1, deadlyPoison:1, bleeding:1,
  spiderweb:1, fogwall:1,
  gospelDef:1, gospelAtk:1, gospelFlee:1, gospelSlow:1,
  armorChange:5, keeping:1, safetywall:10, pneuma:1, magicMirror:5, barrier:1,
  agiup:1, incagi:10, autoguard:10, defender:5, assumptio:5, reflectShield:10, powerup:1,
};
const maximumBuffLevel = (id: string) => id === GOSPEL_PULSE_ID ? 10 : id === MARIONETTE_BUFF_ID || Object.hasOwn(GOSPEL_FIXED_BUFFS, id) ? 1 : (SKILLS.get(id)?.maxLv ?? 1);
const manualBuffLabel = (id: string) => id === GOSPEL_PULSE_ID
  ? "聖音（隊友每 10 秒隨機祝福／減益）"
  : id === "poisonBottleAspd" ? "毒藥瓶攻速 +25%" : GOSPEL_FIXED_BUFFS[id]?.name ?? buffDisplayName(id);
const previewBuffs = (snapshot: GameSnapshot) => snapshot.buffs ?? [];

function ammoChoices(snapshot: GameSnapshot) {
  const quantities = new Map<number, number>();
  const stacks = new Map(snapshot.inventory.map(item => [item.uid, item]));
  const configured = new Set<number>();
  for (const rule of snapshot.config.equipRules ?? []) {
    if (rule.enabled === false) continue;
    const id = (rule.ammo != null ? stacks.get(rule.ammo)?.itemId : undefined) ?? rule.ammoId;
    if (id) configured.add(id);
  }
  for (const item of snapshot.inventory) {
    if (item.qty > 0) quantities.set(item.itemId, (quantities.get(item.itemId) ?? 0) + item.qty);
  }
  return [...ITEMS.values()].flatMap(def => def.category === "ammo" ? [{
    id:def.id, name:def.name, element:def.element,
    quantity:quantities.get(def.id) ?? 0, configured:configured.has(def.id),
  }] : []).sort((a,b) => Number(b.quantity > 0) - Number(a.quantity > 0) ||
    Number(b.configured) - Number(a.configured) || a.id - b.id);
}

export function scenarioCatalog(snapshot: GameSnapshot) {
  registerItemDefs(snapshot.heldItems ?? []);
  return {
    ammo: ammoChoices(snapshot),
    active: previewBuffs(snapshot).map((buff, index) => ({
      index, id: buff.id, name: buffDisplayName(buff.id), level: "lv" in buff ? buff.lv : undefined,
      remainingMs: "remainingMs" in buff ? Number(buff.remainingMs) : undefined,
      group: buffGroup({...buff, until: NEVER} as ActiveBuff),
    })),
    buffs: [...manualBuffIdsFor(snapshot.character.job), ...songIds, MARIONETTE_BUFF_ID, ...gospelBuffIds].map(id => ({
      id, name: manualBuffLabel(id), max: maximumBuffLevel(id),
      group: id === GOSPEL_PULSE_ID || id === MARIONETTE_BUFF_ID || Object.hasOwn(GOSPEL_FIXED_BUFFS, id) ? undefined : buffGroup({id, lv: maximumBuffLevel(id), until: NEVER} as ActiveBuff),
      ...(id === "poisonBottleAspd" && {defaultSeconds: 60}),
      ...(id === GOSPEL_PULSE_ID && {maxCasters: MAX_GOSPEL_CASTERS}),
      ...(songIds.includes(id) && {stats:songStats[id], lessonName:id.startsWith("DC_") ? "練習舞蹈等級" : "操控樂器等級"}),
      ...(id === MARIONETTE_BUFF_ID && {
        stats: MARIONETTE_STATS,
        statLabelPrefix: "詩舞配點",
        statDefault: 1,
        statMin: 1,
        statMax: 99,
        hint: "轉移 floor(詩舞基礎配點 / 2)，目標各項總素質上限補至 99",
      }),
    })),
    statuses: Object.entries(manualStatuses).map(([id, max]) => ({
      id,
      name: id === "armorChange" ? "石膚（鋼筋鐵骨）"
        : id === "gospelDef" ? "聖音降防（DEF 歸 0）"
        : id === "gospelAtk" ? "聖音降攻（ATK 歸 0）"
        : id === "gospelFlee" ? "聖音降迴避（FLEE 歸 0）"
        : STATUS_NAMES[id as MobStatusId],
      max,
      ...(id === "aeterna" && {
        aeternaModes: [
          {value: "every", label: "每一下都有（常駐 ×2）"},
          {value: "interval", label: "每隔指定秒數補放"},
          {value: "once", label: "僅第一下（單次消耗）"},
        ],
        aeternaDefaultMode: "every",
        aeternaDefaultInterval: 3,
      }),
    })),
  };
}

const EDITABLE_SLOTS = [
  "headTop", "headMid", "headLow", "weapon", "shield",
  "armor", "garment", "shoes", "accessory1", "accessory2",
] as const;
type EditableSlot = typeof EDITABLE_SLOTS[number];
const HEAD_SLOTS: readonly EditableSlot[] = ["headTop", "headMid", "headLow"];
const TWO_HANDED_WEAPON_TYPES = new Set([
  "2hSword", "2hSpear", "2hAxe", "2hMace", "2hStaff", "bow", "katar",
  "revolver", "rifle", "shotgun", "gatling", "grenade", "huuma",
]);
const AMMO_REQUIRED_WEAPONS = new Set([
  "bow", "instrument", "whip", "revolver", "rifle", "shotgun", "gatling", "grenade",
]);

type EquipOverride = {itemId: number | null; refine?: number; cards?: number[]};
type EquipOverrides = Partial<Record<EditableSlot, EquipOverride>>;

export function equipmentCatalog(snapshot: GameSnapshot) {
  registerItemDefs(snapshot.heldItems ?? []);
  const job = snapshot.character.job;
  const baseLv = snapshot.character.baseLv;
  const canDualWield = job === "assassin" || job === "assassin_cross" || (snapshot.character.skills?.AS_LEFT ?? 0) > 0;
  const stackByUid = new Map(snapshot.inventory.map(item => [item.uid, item]));
  const equipped = Object.fromEntries(EDITABLE_SLOTS.map(slot => {
    const uid = snapshot.equipment[slot];
    const stack = uid !== undefined ? stackByUid.get(uid) : undefined;
    const def = stack ? ITEMS.get(stack.itemId) : undefined;
    if (!stack || def?.category !== "equipment") return [slot, null];
    return [slot, {
      itemId: stack.itemId,
      refine: stack.refine ?? 0,
      cards: (stack.cards ?? []).filter((id): id is number => typeof id === "number" && id > 0),
      broken: !!stack.broken,
    }];
  })) as Record<EditableSlot, {itemId: number; refine: number; cards: number[]; broken: boolean} | null>;
  const owned = snapshot.inventory.flatMap(stack => {
    const def = ITEMS.get(stack.itemId);
    if (def?.category !== "equipment") return [];
    return [{
      uid: stack.uid,
      itemId: stack.itemId,
      refine: stack.refine ?? 0,
      cards: (stack.cards ?? []).filter((id): id is number => typeof id === "number" && id > 0),
      broken: !!stack.broken,
    }];
  });
  const ownedOrEquippedIds = new Set<number>();
  for (const stack of snapshot.inventory) {
    ownedOrEquippedIds.add(stack.itemId);
    for (const cid of stack.cards ?? []) {
      if (typeof cid === "number" && cid > 0) ownedOrEquippedIds.add(cid);
    }
  }
  let openEquipCount = 0;
  let openCardCount = 0;
  const items = [...ITEMS.values()].flatMap(def => {
    if (def.category !== "equipment") return [];
    const pqOpen = isPqOpenItem(def.id);
    if (pqOpen) openEquipCount++;
    if (!pqOpen && !ownedOrEquippedIds.has(def.id)) return [];
    const jobMatch = def.jobs === "all" || def.jobs.includes(job);
    const equippable = baseLv >= def.equipLevel && jobMatch;
    return [{
      id: def.id,
      name: def.name,
      slots: [...def.slots],
      weaponType: def.weaponType ?? null,
      weaponLevel: def.weaponLevel ?? null,
      atk: def.atk ?? 0,
      def: def.def ?? 0,
      equipLevel: def.equipLevel ?? 0,
      equippable,
      jobMatch,
      cardSlots: def.cardSlots ?? 0,
      refineable: !!def.refineable,
      desc: def.desc ?? "",
      pqOpen,
    }];
  }).sort((a, b) => Number(b.equippable) - Number(a.equippable) || a.id - b.id);
  const cards = [...ITEMS.values()].flatMap(def => {
    if (def.category !== "card") return [];
    const pqOpen = isPqOpenItem(def.id);
    if (pqOpen) openCardCount++;
    if (!pqOpen && !ownedOrEquippedIds.has(def.id)) return [];
    return [{
      id: def.id,
      name: def.name,
      slotType: def.slotType,
      desc: def.desc ?? "",
      pqOpen,
    }];
  }).sort((a, b) => a.id - b.id);
  const stageDef = WORLD_STAGE !== null ? CONTENT_STAGES.find(s => s.stage === WORLD_STAGE) : null;
  return {
    slots: EDITABLE_SLOTS.map(id => ({id, name: SLOT_NAMES[id]})),
    job,
    baseLv,
    canDualWield,
    equipped,
    owned,
    items,
    cards,
    pqStage: {
      stage: WORLD_STAGE,
      ep: stageDef?.ep ?? null,
      title: stageDef?.title ?? null,
      openEquipCount,
      openCardCount,
    },
  };
}

type AeternaMode = "once" | "every" | "interval";
type SimOverrides = {critRate?: number | null; aspd?: number | null; hitRate?: number | null; allSkillsCanCrit?: boolean};
type Effect = {id: string; level: number; seconds: number; casterCount?: number; aeternaMode?: AeternaMode; aeternaInterval?: number; performer?: Partial<PerformerCtx["stats"]> & {lesson?: number}};
type Scenario = {includeActive?: number[]; keepActiveBuffs?: boolean; keepAllBuffs?: boolean; infiniteSp?: boolean; simOverrides?: SimOverrides; buffs?: Effect[]; statuses?: Effect[]; autoBuffs?: boolean; ammoItemId?: number; equipOverrides?: EquipOverrides; dummy?: DummyConfig};

function normalizeSimOverrides(raw?: SimOverrides): SimOverrides | null {
  if (!raw || typeof raw !== "object") return null;
  const parse = (v: unknown, min: number, max: number) => {
    if (v === null || v === undefined || v === "") return null;
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : null;
  };
  const critRate = parse(raw.critRate, 0, 100);
  const aspd = parse(raw.aspd, 100, 193);
  const hitRate = parse(raw.hitRate, 0, 100);
  const allSkillsCanCrit = Boolean(raw.allSkillsCanCrit);
  return critRate === null && aspd === null && hitRate === null && !allSkillsCanCrit
    ? null
    : {critRate, aspd, hitRate, ...(allSkillsCanCrit ? {allSkillsCanCrit: true} : {})};
}

function effectTime(effect: Effect, max: number) {
  if (!Number.isInteger(effect.level) || effect.level < 1 || effect.level > max ||
      !Number.isInteger(effect.seconds) || effect.seconds < 0 || effect.seconds > 120) {
    throw new Error("請確認效果等級及持續秒數。");
  }
  return effect.seconds * 1000;
}

function songParameters(effect: Effect) {
  const entry = SONGS[effect.id];
  const stats = {str:1, agi:1, vit:1, int:1, dex:1, luk:1};
  const lesson = effect.performer?.lesson ?? 10;
  if (!Number.isInteger(lesson) || lesson < 0 || lesson > 10) throw new Error("操控樂器或練習舞蹈等級須為 0～10。");
  for (const key of songStats[effect.id]) {
    const value = effect.performer?.[key] ?? 90;
    if (!Number.isInteger(value) || value < 0 || value > 999) throw new Error(`演奏者 ${key.toUpperCase()} 須為 0～999。`);
    stats[key] = value;
  }
  const ctx = {stats, lesson};
  return {bonuses:entry.party!(effect.level, ctx), heal:entry.heal?.(effect.level, ctx) ?? 0, interval:entry.drainSec * 1000};
}

function marionetteParameters(effect: Effect) {
  const until = effectTime(effect, 1) || NEVER;
  const stats = {str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1};
  for (const key of MARIONETTE_STATS) {
    const value = effect.performer?.[key] ?? 1;
    if (!Number.isInteger(value) || value < 0 || value > 99) {
      throw new Error(`詩舞配點 ${key.toUpperCase()} 須為 0～99。`);
    }
    stats[key] = value;
  }
  return {until, stats};
}

function buffGroup(active: ActiveBuff) {
  if (active.id === "BS_OVERTHRUST" || active.id === "WS_OVERTHRUSTMAX") return "overthrust";
  if (active.id === "PR_KYRIE" || active.id === "HP_ASSUMPTIO") return "kyrie-assumptio";
  if (SAGE_FIELDS.includes(active.id)) return "sage-field";
  const definition = getBuff(active.id, active.lv, active.party);
  if ((active.bonuses ?? definition.bonuses).attackElement) return "attack-element";
  return definition.group;
}

function initialBuffs(snapshot: GameSnapshot, scenario?: Scenario): ActiveBuff[] {
  const buffs: ActiveBuff[] = [];
  const job = snapshot.character.job;
  const manualIds = new Set(manualBuffIdsFor(job));
  function add(buff: ActiveBuff) {
    const group = buffGroup(buff);
    for (let index = buffs.length - 1; index >= 0; index--) {
      if (buffs[index].id === buff.id || (group && buffGroup(buffs[index]) === group)) buffs.splice(index, 1);
    }
    buffs.push(buff);
  }
  const keepAll = Boolean(scenario?.keepAllBuffs);
  for (const [index, buff] of previewBuffs(snapshot).entries()) {
    if (!scenario?.includeActive?.includes(index) || !isKnownBuff(buff.id)) continue;
    const remaining = "remainingMs" in buff ? Number(buff.remainingMs) : NEVER;
    if (Number.isFinite(remaining) && remaining > 0) {
      const copy = {...structuredClone(buff), until: (keepAll || scenario.keepActiveBuffs) ? NEVER : remaining};
      if (copy.id === "CG_MARIONETTE" || copy.id === "CG_MARIONETTE2") delete copy.nextTick;
      add(copy);
    }
  }
  for (const effect of scenario?.buffs ?? []) {
    if (effect.id === GOSPEL_PULSE_ID) {
      effectTime(effect, 10);
      continue;
    }
    if (effect.id === MARIONETTE_BUFF_ID) {
      marionetteParameters(effect);
      continue;
    }
    if (Object.hasOwn(GOSPEL_FIXED_BUFFS, effect.id)) {
      const until = keepAll ? NEVER : (effectTime(effect, 1) || NEVER);
      add({id: effect.id, lv: 10, until, bonuses: structuredClone(GOSPEL_FIXED_BUFFS[effect.id].bonuses) as ActiveBuff["bonuses"]});
      continue;
    }
    if (!manualIds.has(effect.id) && !songIds.includes(effect.id)) throw new Error("所選 Buff 不適用於目前職業或不支援手動加入。");
    const until = keepAll ? NEVER : (effectTime(effect, maximumBuffLevel(effect.id)) || NEVER);
    const song = songIds.includes(effect.id) ? songParameters(effect) : null;
    const id = effect.id;
    const lv = effect.level;
    const buff: ActiveBuff = {id, lv, until};
    if (song) Object.assign(buff, {party:true, bonuses:song.bonuses});
    if ((id === "BS_ADRENALINE" || id === "BS_OVERTHRUST") && !jobBuffSkills.get(job)?.has(id)) buff.party = true;
    if (id === "MO_CALLSPIRITS") buff.sphereUntil = Array(lv).fill(until);
    if (id === "PF_MEMORIZE" || id === "PA_SACRIFICE") buff.count = 5;
    if (id === "ST_REJECTSWORD") buff.count = 3;
    if (id === "AS_POISONREACT") buff.count = Math.max(1, Math.floor(lv / 2));
    if (id === "MG_SAFETYWALL") buff.count = safetywallHits(lv);
    if (id === "PR_SANCTUARY") buff.nextTick = 1000;
    if (id === "LK_BERSERK" || id === "LK_TENSIONRELAX") buff.nextTick = 10000;
    add(buff);
  }
  return buffs;
}

function parseAeternaConfig(effects?: Effect[], startTime = 0) {
  const eff = (effects ?? []).find(e => e.id === "aeterna");
  if (!eff) return null;
  const duration = effectTime(eff, 1);
  const mode: AeternaMode = eff.aeternaMode === "every" || eff.aeternaMode === "interval" || eff.aeternaMode === "once"
    ? eff.aeternaMode
    : "once";
  const rawInterval = eff.aeternaInterval ?? 3;
  if (mode === "interval" && (!Number.isFinite(rawInterval) || rawInterval < 0.5 || rawInterval > 60)) {
    throw new Error("天使之怒補放間隔須為 0.5～60 秒。");
  }
  const intervalSec = Math.round(rawInterval * 10) / 10;
  return {
    mode,
    intervalSec,
    intervalMs: Math.max(500, Math.round(intervalSec * 1000)),
    until: duration ? startTime + duration : NEVER,
  };
}

function initialStatuses(effects: Effect[], time: number): MobStatuses {
  const status: MobStatuses = {};
  for (const effect of effects) {
    const id = effect.id as MobStatusId;
    const max = manualStatuses[id];
    if (!max) throw new Error("所選怪物狀態不支援手動加入。");
    const duration = effectTime(effect, max);
    if ((id === "stone" && status.freeze) || (id === "freeze" && status.stone)) {
      throw new Error("冰凍與石化請擇一設定。");
    }
    if (id === "aeterna") {
      const cfg = parseAeternaConfig([effect], time)!;
      status.aeterna = {
        lv: effect.level,
        until: cfg.until,
        ...(cfg.mode === "every" ? {persistent: true} : {}),
      } as MobStatuses["aeterna"];
      continue;
    }
    const nextTick = id === "poison" || id === "deadlyPoison" ? POISON_INTERVAL_MS
      : id === "bleeding" ? BLEEDING_TICK_MS : 0;
    status[id] = {lv:effect.level, until:duration ? time + duration : NEVER,
      ...(nextTick && {nextTick:time + nextTick})};
  }
  return status;
}

type Options = {monsterId: number; mode: "normal" | "skill" | "auto" | "support"; skill?: string; level?: number; seconds: number; trials?: number; seed?: number; counterattack?: boolean; invincible?: boolean; mobDefense?: boolean; noSummons?: boolean; soulChange?: ({interval: number; spBelow?: never} | {spBelow: number; interval?: never}) & {casterDex: number; casterMaxHp: number; casterMaxSp: number; casterMinSp: number; healAmount?: number; healInterval?: number}; scenario?: Scenario; supportOptions?: SupportOptions};
type HitRange = {min: number; max: number; count: number};
type AttackDetails = {doubleAttack?: true; dualBeforeDefense?: {right: number; left: number}};
type BreakerDetails = {breaker?: {physical: number; intelligence: number; missed: boolean}};
type DamageLine = {normal?: HitRange; critical?: HitRange; name: string; damage: number; hits: number; casts: number; castMs: number; delayMs: number; cooldownMs: number};

function applyEquipOverrides(state: GameState, snapshot: GameSnapshot, overrides?: EquipOverrides): Set<EditableSlot> {
  const lockedSlots = new Set<EditableSlot>();
  if (!overrides) return lockedSlots;
  const entries = EDITABLE_SLOTS.filter(slot => Object.prototype.hasOwnProperty.call(overrides, slot));
  if (!entries.length) return lockedSlots;
  const stackByUid = new Map(snapshot.inventory.map(item => [item.uid, item]));
  for (const slot of entries) {
    const patch = overrides[slot];
    if (!patch) continue;
    lockedSlots.add(slot);
    if (patch.itemId === null) {
      delete state.equipment[slot];
      continue;
    }
    const def = ITEMS.get(patch.itemId);
    if (!def || def.category !== "equipment") {
      throw new Error(`指定的裝備 #${patch.itemId} 不存在或無法裝備。`);
    }
    if (HEAD_SLOTS.includes(slot)) {
      for (const other of HEAD_SLOTS) {
        if (other === slot) continue;
        const otherUid = state.equipment[other];
        if (otherUid === undefined) continue;
        const otherStack = state.inventory.items.find(item => item.uid === otherUid);
        const otherDef = otherStack ? ITEMS.get(otherStack.itemId) : undefined;
        if (otherDef?.category === "equipment" && otherDef.slots.some(s => def.slots.includes(s))) {
          delete state.equipment[other];
          lockedSlots.add(other);
        }
      }
    }
    if (slot === "weapon" && def.weaponType && TWO_HANDED_WEAPON_TYPES.has(def.weaponType)) {
      delete state.equipment.shield;
      lockedSlots.add("shield");
    }
    if (slot === "shield" && state.equipment.weapon !== undefined) {
      const wStack = state.inventory.items.find(item => item.uid === state.equipment.weapon);
      const wDef = wStack ? ITEMS.get(wStack.itemId) : undefined;
      if (wDef?.category === "equipment" && wDef.weaponType && TWO_HANDED_WEAPON_TYPES.has(wDef.weaponType)) {
        delete state.equipment.weapon;
        lockedSlots.add("weapon");
      }
    }
    const maxCards = def.cardSlots ?? 0;
    const refine = def.refineable ? Math.max(0, Math.min(10, Math.trunc(patch.refine ?? 0))) : 0;
    const cards = (patch.cards ?? [])
      .filter((id): id is number => Number.isInteger(id) && id > 0 && ITEMS.get(id)?.category === "card")
      .slice(0, maxCards);
    const originalUid = snapshot.equipment[slot];
    const originalStack = originalUid !== undefined ? stackByUid.get(originalUid) : undefined;
    const forged = originalStack && originalStack.itemId === patch.itemId && originalStack.forged
      ? structuredClone(originalStack.forged)
      : undefined;
    const uid = state.inventory.nextUid++;
    state.inventory.items.push({
      uid,
      itemId: patch.itemId,
      qty: 1,
      ...(refine > 0 ? {refine} : {}),
      ...(cards.length > 0 ? {cards} : {}),
      ...(forged ? {forged} : {}),
    });
    state.equipment[slot] = uid;
  }
  return lockedSlots;
}

function skillZenyCost(state: GameState, skillId: string, lv: number): number {
  const raw = atLv(SKILLS.get(skillId)?.zeny ?? [], lv) ?? 0;
  if (raw <= 0) return 0;
  if (skillId === "MC_MAMMONITE" && (state.character.skills?.BS_UNFAIRLYTRICK ?? 0) > 0) {
    return raw - Math.floor((raw * 10) / 100);
  }
  return raw;
}

function setup(snapshot: GameSnapshot, options: Options, seed: number) {
  const state = createGameState(snapshot.character.name, seed, {exp:0, drop:0});
  const simOverrides = normalizeSimOverrides(options.scenario?.simOverrides);
  if (simOverrides) (state as Record<string, unknown>).__simOverrides = simOverrides;
  state.character = structuredClone(snapshot.character);
  if (((state.character.skills?.WS_CARTTERMINATION ?? 0) > 0
      || (state.character.skills?.MC_MAMMONITE ?? 0) > 0
      || (state.character.skills?.WS_OVERTHRUSTMAX ?? 0) > 0)
      && (state.character.zeny ?? 0) < 5_000_000) {
    state.character.zeny = 50_000_000;
  }
  state.inventory = {items: structuredClone(snapshot.inventory),
    nextUid: Math.max(0, ...snapshot.inventory.map(item => item.uid)) + 1};
  state.equipment = {...snapshot.equipment};
  const lockedSlots = applyEquipOverrides(state, snapshot, options.scenario?.equipOverrides);
  // Account food timers are separate from ordinary buffs. The engine applies
  // the stronger food per stat and decrements these timers during combat.
  if (snapshot.boostMs) state.boosts = structuredClone(snapshot.boostMs);
  state.buffs = initialBuffs(snapshot, options.scenario);
  state.ailments = Object.fromEntries((snapshot.ailments ?? []).map(ailment =>
    [ailment.id, {until: ailment.remainingMs, lv: ailment.lv ?? 1}]));
  if (snapshot.cart) {
    const rawCart = snapshot.cart as { items?: { uid?: number; itemId: number; qty: number }[]; weight?: number; overrideWeight?: boolean };
    const w = Math.max(0, Math.min(8000, Math.round(Number(rawCart.weight) || 0)));
    if (rawCart.overrideWeight && w > 0) {
      state.cart = { items: [{ uid: 1, itemId: 520, qty: w }], nextUid: 2 };
    } else if (rawCart.overrideWeight) {
      state.cart = { items: [], nextUid: 1 };
    } else if (Array.isArray(rawCart.items) && rawCart.items.length > 0) {
      const items = rawCart.items.map((it, idx) => ({ uid: it.uid ?? (idx + 1), itemId: it.itemId, qty: it.qty }));
      state.cart = { items, nextUid: Math.max(0, ...items.map((i) => i.uid)) + 1 };
    } else if (w > 0) {
      state.cart = { items: [{ uid: 1, itemId: 520, qty: w }], nextUid: 2 };
    } else {
      state.cart = { items: [], nextUid: 1 };
    }
  }
  if (snapshot.pet?.mob) {
    const petDef = petOf(snapshot.pet.mob);
    if (petDef) {
      state.pet = {
        mob: snapshot.pet.mob,
        egg: snapshot.pet.egg ?? petDef.egg,
        intimacy: snapshot.pet.intimacy ?? PET_INTIMATE.max,
        hunger: snapshot.pet.hunger ?? 100,
        nextHungerAt: NEVER,
        ...(snapshot.pet.name ? {name: snapshot.pet.name} : {}),
        ...(snapshot.pet.equip ? {equip: snapshot.pet.equip} : {}),
      };
    }
  }
  const marionetteSpec = (options.scenario?.buffs ?? []).find(effect => effect.id === MARIONETTE_BUFF_ID);
  if (marionetteSpec) {
    const {until, stats: casterStats} = marionetteParameters(marionetteSpec);
    state.buffs = state.buffs.filter(buff => buff.id !== "CG_MARIONETTE" && buff.id !== MARIONETTE_BUFF_ID);
    const totalBefore = derived(state).total;
    const bonusStats = Object.fromEntries(MARIONETTE_STATS.map(stat => [
      stat,
      Math.max(0, Math.min(Math.floor(casterStats[stat] / 2), 99 - totalBefore[stat])),
    ]));
    state.buffs.push({id: MARIONETTE_BUFF_ID, lv: 1, until: options.scenario?.keepAllBuffs ? NEVER : until, bonuses: {stats: bonusStats}});
  } else {
    const activeMarionette = state.buffs.find(buff => buff.id === MARIONETTE_BUFF_ID);
    if (activeMarionette?.bonuses?.stats) {
      const rawStats = activeMarionette.bonuses.stats;
      const prevBuffs = state.buffs;
      state.buffs = prevBuffs.filter(buff => buff !== activeMarionette);
      const totalBefore = derived(state).total;
      const bonusStats = Object.fromEntries(MARIONETTE_STATS.map(stat => [
        stat,
        Math.max(0, Math.min(Math.min(49, Math.max(0, Math.trunc(rawStats[stat] ?? 0))), 99 - totalBefore[stat])),
      ]));
      state.buffs = prevBuffs.map(buff => buff === activeMarionette
        ? {...activeMarionette, bonuses: {...activeMarionette.bonuses, stats: bonusStats}}
        : buff);
    }
  }
  const shield = state.buffs.find(buff => buff.id === "PR_KYRIE" && buff.shield === undefined);
  if (shield) {
    const barrier = kyrieShield(shield.lv ?? 1, derived(state).maxHp);
    shield.shield = barrier.hp;
    shield.count = barrier.hits;
  }
  const config = defaultAutoConfig();
  const loaded = snapshot.config;
  const chosenAmmo = options.scenario?.ammoItemId;
  if (chosenAmmo !== undefined) {
    const stack = state.inventory.items.filter(item => item.itemId === chosenAmmo && item.qty > 0)
      .sort((a, b) => b.qty - a.qty || a.uid - b.uid)[0];
    if (ITEMS.get(chosenAmmo)?.category !== "ammo") throw new Error("指定的道具不是箭矢。");
    if (stack) state.equipment.ammo = stack.uid;
    else {
      const uid = state.inventory.nextUid++;
      state.inventory.items.push({uid, itemId:chosenAmmo, qty:1000});
      state.equipment.ammo = uid;
    }
  }
  const map = [snapshot.mapId, loaded.lockMap, config.lockMap].find(id => MAPS.get(id)?.type !== "town" && MAPS.has(id))!;
  state.mapId = map;
  state.saveMap = map;
  state.entitlement.noIncome = true;
  state.config = {
    ...config,
    lockMap: map,
    autoLoot: false,
    stopOnOverweight: false,
    autoBuy: {
      ...config.autoBuy, enabled:false,
      arrows: {...config.autoBuy.arrows, itemId:chosenAmmo ?? loaded.autoBuy?.arrows?.itemId ?? config.autoBuy.arrows.itemId},
      quivers: loaded.autoBuy?.quivers ?? [],
      quiverBelow: loaded.autoBuy?.quiverBelow ?? 0,
    },
    statsAddAuto: {...config.statsAddAuto, enabled: false},
    hpPotion: loaded.hpPotion ?? config.hpPotion,
    spPotion: loaded.spPotion ?? config.spPotion,
    buffPotion: options.scenario?.autoBuffs ? loaded.buffPotion ?? config.buffPotion : {...config.buffPotion, enabled:false},
    autoBerserk: options.scenario?.autoBuffs ? loaded.autoBerserk : false,
    recovery: loaded.recovery ?? config.recovery,
    sit: options.mode === "auto" ? loaded.sit ?? config.sit : {...config.sit, enabled: false},
  };
  if (options.mode === "auto") {
    state.config.skills = (loaded.skills ?? []).filter(skill =>
      skill.use !== "escape" && (options.scenario?.autoBuffs || skill.use !== "buff"));
    state.config.equipRules = structuredClone(loaded.equipRules ?? []).flatMap(rule => {
      if (chosenAmmo !== undefined) {
        delete rule.ammo;
        delete rule.ammoId;
      } else if (rule.ammo === undefined && rule.ammoId !== undefined) {
        rule.ammo = state.inventory.items.find(item => item.itemId === rule.ammoId && item.qty > 0)?.uid;
      }
      if (lockedSlots.has("weapon")) delete rule.weapon;
      if (lockedSlots.has("shield")) delete rule.shield;
      if (lockedSlots.size > 0 && rule.gear?.length) {
        rule.gear = rule.gear.filter(uid => {
          const stack = state.inventory.items.find(item => item.uid === uid);
          const def = stack ? ITEMS.get(stack.itemId) : undefined;
          if (!def || def.category !== "equipment") return false;
          return !def.slots.some(s => lockedSlots.has(s as EditableSlot));
        });
        if (!rule.gear.length) delete rule.gear;
      }
      return rule.weapon !== undefined || rule.shield !== undefined || rule.ammo !== undefined || rule.gear?.length ? [rule] : [];
    });
    state.config.combat = loaded.combat ?? config.combat;
  } else if (options.mode === "skill") {
    const selected = attackSkills(snapshot).find(skill => skill.id === options.skill);
    if (!selected || !Number.isInteger(options.level) || options.level! < 1 || options.level! > selected.lv) {
      throw new Error("請選擇角色已學會的攻擊技能和等級。");
    }
    state.config.skills = buildSkillModeConfig(state, selected.id, options.level!);
  }
  const stats = derived(state);
  state.character.hp = Math.min(state.character.hp, stats.maxHp);
  state.character.sp = options.scenario?.infiniteSp ? stats.maxSp : Math.min(state.character.sp, stats.maxSp);
  return state;
}

const MONK_COMBO_CHAIN = ["MO_CHAINCOMBO", "MO_COMBOFINISH", "CH_TIGERFIST", "CH_CHAINCRUSH"] as const;
const SPHERE_ATTACK_SKILLS = new Set([
  "MO_FINGEROFFENSIVE", "MO_INVESTIGATE", "MO_COMBOFINISH",
  "CH_TIGERFIST", "CH_CHAINCRUSH", "MO_EXTREMITYFIST", "CH_PALMSTRIKE",
]);
const EXPLOSION_ATTACK_SKILLS = new Set(["MO_EXTREMITYFIST", "CH_PALMSTRIKE"]);
const HIDING_ATTACK_SKILLS = new Set(["AS_GRIMTOOTH", "RG_RAID"]);

function buildSkillModeConfig(state: GameState, selectedId: string, selectedLv: number) {
  const learned = state.character.skills ?? {};
  const list: {skill: string; lv: number; use: "attack" | "buff"; percent: number}[] = [];
  const added = new Set<string>();
  const pushSkill = (id: string, lv: number, use: "attack" | "buff") => {
    if (lv <= 0 || added.has(id)) return;
    added.add(id);
    list.push({skill: id, lv, use, percent: 0});
  };

  const attackList: {id: string; lv: number}[] = [];
  const comboIdx = MONK_COMBO_CHAIN.indexOf(selectedId as typeof MONK_COMBO_CHAIN[number]);
  if (comboIdx >= 0) {
    attackList.push({id: selectedId, lv: selectedLv});
    for (let i = comboIdx - 1; i >= 0; i--) {
      const prevId = MONK_COMBO_CHAIN[i];
      const prevLv = learned[prevId] ?? 0;
      if (prevLv > 0) attackList.push({id: prevId, lv: prevLv});
    }
  } else {
    attackList.push({id: selectedId, lv: selectedLv});
  }

  const needsExplosion = attackList.some(a => EXPLOSION_ATTACK_SKILLS.has(a.id));
  const needsSpheres = needsExplosion || attackList.some(a => SPHERE_ATTACK_SKILLS.has(a.id));
  const needsCartBoost = selectedId === "WS_CARTTERMINATION";
  const needsCart = needsCartBoost || selectedId === "MC_CARTREVOLUTION";
  const needsHiding = HIDING_ATTACK_SKILLS.has(selectedId);

  if (needsCart && !state.cart) {
    state.cart = {items: [{uid: 1, itemId: 520, qty: 8000}], nextUid: 2};
  }
  if (needsSpheres) {
    if ((learned.CH_SOULCOLLECT ?? 0) > 0) pushSkill("CH_SOULCOLLECT", learned.CH_SOULCOLLECT, "buff");
    else if ((learned.MO_CALLSPIRITS ?? 0) > 0) pushSkill("MO_CALLSPIRITS", learned.MO_CALLSPIRITS, "buff");
  }
  if (needsExplosion && (learned.MO_EXPLOSIONSPIRITS ?? 0) > 0) {
    pushSkill("MO_EXPLOSIONSPIRITS", learned.MO_EXPLOSIONSPIRITS, "buff");
  }
  if (needsCartBoost && (learned.WS_CARTBOOST ?? 0) > 0) {
    pushSkill("WS_CARTBOOST", learned.WS_CARTBOOST, "buff");
  }
  if (needsHiding && (learned.TF_HIDING ?? 0) > 0) {
    pushSkill("TF_HIDING", learned.TF_HIDING, "buff");
  }

  for (const a of attackList) {
    pushSkill(a.id, a.lv, "attack");
  }
  return list;
}

const NON_OFFENSIVE_MOB_SKILLS = new Set([
  "NPC_EMOTION", "NPC_EMOTION_ON", "NPC_RANDOMMOVE", "NPC_RUN", "AL_TELEPORT",
  "NPC_SUMMONSLAVE", "NPC_CALLSLAVE", "NPC_SUMMONMONSTER", "NPC_ALLHEAL", "AL_HEAL",
  "NPC_METAMORPHOSIS", "NPC_POWERUP", "NPC_AGIUP", "NPC_KEEPING", "NPC_DEFENDER",
  "NPC_MAGICMIRROR", "NPC_STONESKIN", "HP_ASSUMPTIO", "CR_REFLECTSHIELD", "CR_AUTOGUARD",
  "NPC_INVISIBLE", "TF_HIDING", "AS_CLOAKING", "NPC_REBIRTH", "NPC_ATTRICHANGE",
  "NPC_CHANGEFIRE", "NPC_CHANGEGROUND", "NPC_CHANGEHOLY", "NPC_CHANGETELEKINESIS",
  "NPC_CHANGEUNDEAD", "NPC_CHANGEWATER", "NPC_CHANGEWIND", "NPC_SMOKING", "NPC_SPEEDUP",
  "NPC_BARRIER", "PR_LEXAETERNA", "SM_ENDURE", "KN_TWOHANDQUICKEN", "MG_ENERGYCOAT",
  "CR_DEFENDER", "AL_INCAGI", "AL_BLESSING", "AL_ANGELUS", "PR_KYRIE", "PR_SANCTUARY",
  "MG_SIGHT", "AL_RUWACH", "AL_PNEUMA", "MG_SAFETYWALL",
]);

const SELF_TARGET_OFFENSIVE_MOB_SKILLS = new Set([
  "NPC_SELFDESTRUCTION",
  "NPC_EARTHQUAKE",
  "NPC_PULSESTRIKE",
  "NPC_HELLJUDGEMENT",
  "NPC_GRANDDARKNESS",
  "CR_GRANDCROSS",
  "SM_MAGNUM",
  "ASC_METEORASSAULT",
  "WZ_FROSTNOVA",
  "WZ_SIGHTRASHER",
  "NPC_VAMPIRE_GIFT",
  "NPC_EVILLAND",
  "NPC_DRAGONFEAR",
  "NPC_WIDEBLEEDING",
  "NPC_WIDECURSE",
  "NPC_WIDESILENCE",
  "NPC_WIDESLEEP",
  "NPC_WIDESTONE",
  "NPC_WIDEFREEZE",
  "NPC_WIDESTUN",
  "NPC_WIDESOULDRAIN",
  "NPC_SLOWCAST",
]);

export function monsterSkills(monsterId: number) {
  if (monsterId === DUMMY_MONSTER_ID) return [];
  const mob = MONSTERS.get(monsterId);
  if (!mob) return [];
  const result: {key: string; skill: string; name: string; lv: number; element?: string}[] = [
    {key: "__normal__", skill: "__normal__", name: "怪物普攻", lv: 1, element: mob.element},
  ];
  const seen = new Set<string>();
  for (const entry of mob.skills ?? []) {
    if (!entry.skill || NON_OFFENSIVE_MOB_SKILLS.has(entry.skill)) continue;
    if (entry.target === "self" && !SELF_TARGET_OFFENSIVE_MOB_SKILLS.has(entry.skill)) continue;
    const key = `${entry.skill}@${entry.lv}`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      key,
      skill: entry.skill,
      name: skillDisplayName(entry.skill, monsterId),
      lv: entry.lv,
      element: entry.element,
    });
  }
  return result;
}

export function testMonsterSkill(
  snapshot: GameSnapshot,
  options: {monsterId: number; skill: string; lv?: number; mode?: Options["mode"]; scenario?: Scenario; samples?: number}
) {
  const monster = MONSTERS.get(options.monsterId);
  if (!monster) throw new Error("請先選擇有效怪物。");
  registerItemDefs(snapshot.heldItems ?? []);
  const samples = Math.max(20, Math.min(400, options.samples ?? 200));
  const isNormal = options.skill === "__normal__";
  const skillEntry = isNormal
    ? null
    : (monster.skills ?? []).find(e => e.skill === options.skill && (options.lv == null || e.lv === options.lv))
      ?? (monster.skills ?? []).find(e => e.skill === options.skill);
  if (!isNormal && !skillEntry) throw new Error("此怪物沒有該技能。");

  let maxHp = 1;
  let hits = 0, misses = 0, blocked = 0, lethalCount = 0;
  let totalDamage = 0, hitDamageSum = 0;
  let minHit = Infinity, maxHit = 0;
  const ailments = new Map<string, number>();
  const sampleRolls: number[] = [];

  for (let i = 0; i < samples; i++) {
    const simOpts: Options = {
      monsterId: options.monsterId,
      mode: options.mode === "auto" ? "auto" : "normal",
      seconds: 30,
      counterattack: true,
      invincible: true,
      scenario: options.scenario,
    };
    const state = setup(snapshot, simOpts, 71001 + 3571 * i);
    setDamageImmunity(state);
    prepareEncounter(state, simOpts);
    const d = derived(state);
    if (i === 0) maxHp = d.maxHp;
    state.character.hp = d.maxHp;
    const mob = state.monsters[0];
    let trialDamage = 0;
    let trialResult: string | null = null;
    observeDamage(state, (_src, dmg) => {
      if (dmg > 0) trialDamage += dmg;
    });
    const emit = (ev: {type: string; result?: string; ailment?: string}) => {
      if ((ev.type === "monsterAttack" || ev.type === "mobSkill") && ev.result) {
        trialResult = ev.result;
      }
      if (ev.type === "ailmentStart" && ev.ailment) {
        const label = AILMENT_NAMES[ev.ailment as keyof typeof AILMENT_NAMES] ?? ev.ailment;
        ailments.set(label, (ailments.get(label) ?? 0) + 1);
      }
    };
    if (isNormal) {
      monsterAttack(state, mob, emit);
    } else {
      performMobSkill(state, mob, skillEntry!, emit);
    }
    if (trialDamage > 0) {
      hits++;
      hitDamageSum += trialDamage;
      totalDamage += trialDamage;
      if (trialDamage < minHit) minHit = trialDamage;
      if (trialDamage > maxHit) maxHit = trialDamage;
      if (trialDamage >= d.maxHp) lethalCount++;
    } else if (trialResult === "blocked") {
      blocked++;
    } else {
      misses++;
    }
    if (sampleRolls.length < 10) sampleRolls.push(trialDamage);
  }

  return {
    monsterName: monster.name,
    skill: options.skill,
    skillName: isNormal ? "怪物普攻" : skillDisplayName(options.skill, options.monsterId),
    lv: isNormal ? 1 : skillEntry!.lv,
    samples,
    maxHp,
    hits,
    misses,
    blocked,
    hitRate: (hits / samples) * 100,
    missRate: (misses / samples) * 100,
    blockRate: (blocked / samples) * 100,
    min: hits ? minHit : 0,
    max: hits ? maxHit : 0,
    avgHit: hits ? hitDamageSum / hits : 0,
    avgAll: totalDamage / samples,
    lethalCount,
    lethalRate: (lethalCount / samples) * 100,
    ailments: [...ailments.entries()].map(([name, count]) => ({name, rate: (count / samples) * 100}))
      .sort((a, b) => b.rate - a.rate),
    sampleRolls,
  };
}

export function previewCharacter(snapshot: GameSnapshot, scenario?: Scenario, mode: Options["mode"] = "normal", monsterId = 0) {
  registerItemDefs(snapshot.heldItems ?? []);
  const options: Options = {monsterId, mode:mode === "auto" ? "auto" : "normal", seconds:30};
  if (monsterId === DUMMY_MONSTER_ID) applyDummyConfig(scenario?.dummy);
  function panel(state: GameState) {
    const stats = derived(state);
    return {
      ...Object.fromEntries(Object.entries(stats.total).map(([key, value]) => [key.toUpperCase(), value])),
      "最大 HP":stats.maxHp, "最大 SP":stats.maxSp,
      "前 ATK":stats.statusAtk,
      "後 ATK":stats.weaponAtk + stats.atkBonus + stats.refineAtk,
      "精煉 ATK":stats.refineAtk,
      ASPD:stats.aspd, HIT:stats.hit, FLEE:stats.flee,
      CRIT:stats.crit, DEF:stats.hardDefShown, MDEF:stats.hardMdef,
      "MATK 下限":stats.matkMin, "MATK 上限":stats.matkMax,
    };
  }
  const hasEquipOverrides = !!scenario?.equipOverrides && Object.keys(scenario.equipOverrides).length > 0;
  const hasSimOverrides = !!normalizeSimOverrides(scenario?.simOverrides);
  const current = setup(snapshot, {...options, scenario}, 1);
  const baseline = setup(snapshot, {...options, scenario:{ammoItemId:scenario?.ammoItemId}}, 1);
  const modifier = prepareEncounter(current, {...options, scenario});
  prepareEncounter(baseline, {...options, scenario:{statuses:scenario?.statuses}});
  const base = panel(baseline);
  const equipment = getEquipped(current.inventory, current.equipment).map(({slot, stack, def}) => ({
    slot:SLOT_NAMES[slot], name:def.name, refine:stack.refine ?? 0, broken:!!stack.broken,
    cards:(stack.cards ?? []).filter(Boolean).map(id => ITEMS.get(id)?.name ?? `#${id}`),
  }));
  const ammo = getAmmo(current.inventory, current.equipment);
  const stats = derived(current);
  const rule = current.config.equipRules?.[current.ai.autoEquipIdx ?? -1];
  const ruleAmmoId = rule?.ammoId ?? (rule?.ammo == null ? undefined : snapshot.inventory.find(item => item.uid === rule.ammo)?.itemId);
  const missingRuleAmmo = ruleAmmoId && !current.inventory.items.some(item => item.itemId === ruleAmmoId && item.qty > 0)
    ? ITEMS.get(ruleAmmoId)?.name ?? `#${ruleAmmoId}`
    : !ammo && rule?.ammo != null ? `UID ${rule.ammo}` : undefined;
  const allocated = Object.fromEntries(Object.entries(baseline.character.stats)
    .map(([key, value]) => [key.toUpperCase(), value]));
  const petDef = current.pet ? petOf(current.pet.mob) : undefined;
  const activePet = current.pet && petDef ? {
    mob: current.pet.mob,
    name: current.pet.name || petDef.name,
    species: petDef.name,
    loyal: current.pet.intimacy >= PET_INTIMATE.loyal,
    loyalText: [...petDef.loyalText],
  } : null;
  return {
    base, current:current.buffs.length || hasEquipOverrides || hasSimOverrides ? panel(current) : null, hasEquipOverrides,
    pet: activePet,
    atkDetail: {
      statusAtk: stats.statusAtk,
      weaponAtk: stats.weaponAtk,
      atkBonus: stats.atkBonus,
      refineAtk: stats.refineAtk,
      overrefine: stats.overrefine,
      arrowAtk: stats.arrowAtk,
      masteryAtk: stats.passive.masteryAtk,
    },
    names:current.buffs.map(buff => GOSPEL_FIXED_BUFFS[buff.id]?.name ?? buffDisplayName(buff.id)), allocated, equipment,
    weaponType:stats.weaponType, attackElement:stats.attackElement, missingRuleAmmo,
    ammo:ammo ? {name:ammo.def.name, atk:ammo.def.atk, element:ammo.def.element, quantity:ammo.stack.qty,
      fromBag:ammo.stack.uid !== snapshot.equipment.ammo, manual:scenario?.ammoItemId !== undefined,
      simulated:!snapshot.inventory.some(item => item.uid === ammo.stack.uid),
      fromRule:modifier === "rule"} : null,
  };
}

const MOB_INCAPACITATED = ["stun", "freeze", "stoneWait", "stone", "sleep", "silence", "rokisweil", "winkCharm"] as const;

function applyOpeningMobDefense(
  state: GameState,
  monster: ActiveMonster,
  target: MonsterDef,
  allowReflect: boolean,
  emit: (event: Record<string, unknown>) => void
) {
  const skills = target.skills ?? [];
  const tried = new Set<string>();
  for (let idx = 0; idx < skills.length; idx++) {
    const e = skills[idx];
    const isPure = PURE_MOB_DEFENSE_SKILLS.has(e.skill);
    const isReflect = allowReflect && REFLECT_MOB_DEFENSE_SKILLS.has(e.skill);
    if (!isPure && !isReflect) continue;
    if (tried.has(e.skill)) continue;
    const openingState = e.state === "idle" || e.state === "chase" || e.state === "any" || e.cond === "onspawn";
    const openingCond = e.cond === "always" || e.cond === "onspawn";
    if (!openingState || !openingCond) continue;
    tried.add(e.skill);
    if (randInt(state.rng.ai, 0, 9999) > e.rate) continue;
    performMobSkill(state, monster, e, emit as never);
    const nextReady = state.time + e.delayMs;
    const readyMap = {...(monster.skillReadyAt ?? {})};
    for (let j = 0; j < skills.length; j++) {
      if (skills[j].skill === e.skill) readyMap[j] = Math.max(readyMap[j] ?? 0, nextReady);
    }
    monster.skillReadyAt = readyMap;
  }
}

function tryCombatMobDefense(
  state: GameState,
  monster: ActiveMonster,
  target: MonsterDef,
  emit: (event: Record<string, unknown>) => void
) {
  if (monster.casting || state.activity.kind === "dead") return false;
  if (MOB_INCAPACITATED.some(st => monster.status?.[st])) return false;
  const skills = target.skills ?? [];
  const hpPct = Math.floor((monster.hp * 100) / Math.max(1, target.hp));
  for (let idx = 0; idx < skills.length; idx++) {
    const e = skills[idx];
    if (!PURE_MOB_DEFENSE_SKILLS.has(e.skill)) continue;
    if ((monster.skillReadyAt?.[idx] ?? 0) > state.time) continue;
    if (e.state !== "attack" && e.state !== "angry" && e.state !== "anytarget" && e.state !== "any") continue;
    if (e.cond === "myhpltmaxrate") {
      if (hpPct > (e.condValue ?? 100)) continue;
    } else if (e.cond !== "always") {
      continue;
    }
    if (randInt(state.rng.ai, 0, 9999) > e.rate) continue;
    monster.skillReadyAt = {...(monster.skillReadyAt ?? {}), [idx]: state.time + e.delayMs};
    if (e.castMs > 0) {
      monster.casting = {idx, until: state.time + e.castMs};
      emit({type: "mobSkillCast", uid: monster.uid, monsterId: monster.monsterId, skill: e.skill, lv: e.lv, castMs: e.castMs});
    } else {
      performMobSkill(state, monster, e, emit as never);
    }
    return true;
  }
  return false;
}

const SUMMON_MOB_SKILLS = new Set(["NPC_SUMMONSLAVE", "NPC_CALLSLAVE", "NPC_SUMMONMONSTER", "NPC_METAMORPHOSIS"]);

function replaceTarget(
  state: GameState,
  target: MonsterDef,
  options: Options,
  emit: (event: Record<string, unknown>) => void = () => {}
): ActiveMonster {
  const isDummy = target.id === DUMMY_MONSTER_ID;
  const counterattack = !isDummy && !!(options.counterattack || options.invincible);
  const mobDefense = !isDummy && options.mobDefense !== false;
  const noSummons = isDummy || !!options.noSummons;
  let skillReadyAt: Record<number, number> | undefined;
  if (!counterattack || noSummons) {
    skillReadyAt = {};
    for (let index = 0; index < (target.skills ?? []).length; index++) {
      const sk = target.skills![index].skill;
      if ((noSummons && SUMMON_MOB_SKILLS.has(sk)) || (!counterattack && (!mobDefense || !PURE_MOB_DEFENSE_SKILLS.has(sk)))) {
        skillReadyAt[index] = NEVER;
      }
    }
  }
  const monster: ActiveMonster = {
    uid: state.nextMonsterUid++, monsterId: target.id, hp: target.hp, distance: 1,
    status: initialStatuses(options.scenario?.statuses ?? [], state.time),
    aggro: counterattack || mobDefense, arriveAt: state.time, engageAt: state.time,
    nextAttackAt: counterattack ? state.time + randInt(state.rng.encounter, 100, 500) : NEVER,
    ...(skillReadyAt && {skillReadyAt}),
  };
  state.monsters = [monster];
  state.targetUid = monster.uid;
  state.activity = {kind:"attacking", targetUid: monster.uid};
  state.timers.nextAmbush = NEVER;
  if (mobDefense) {
    applyOpeningMobDefense(state, monster, target, counterattack, emit);
  }
  return monster;
}

function prepareEncounter(
  state: GameState,
  options: Options,
  emit: (event: Record<string, unknown>) => void = () => {}
) {
  const target = MONSTERS.get(options.monsterId);
  const before = state.equipment.ammo;
  if (target) {
    const monster = replaceTarget(state, target, options, emit);
    if (options.mode === "auto") autoEquipFor(state, () => {}, monster);
  }
  if (before !== state.equipment.ammo && getAmmo(state.inventory, state.equipment)) return "rule";
  const weaponType = derived(state).weaponType;
  if (AMMO_REQUIRED_WEAPONS.has(weaponType) && !getAmmo(state.inventory, state.equipment)) {
    refillAmmo(state, () => {}, { equipOnly: true });
  }
  return null;
}

function restoreLockedBuffs(state: GameState, locked: ActiveBuff[]) {
  for (const b of state.buffs) {
    if (b.until !== NEVER) b.until = NEVER;
  }
  for (const snap of locked) {
    const existing = state.buffs.find(b => b.id === snap.id);
    if (!existing) {
      state.buffs.push(structuredClone(snap));
    } else {
      if (snap.count !== undefined && (existing.count ?? 0) < snap.count) existing.count = snap.count;
      if (snap.shield !== undefined && (existing.shield ?? 0) < snap.shield) existing.shield = snap.shield;
      if (snap.sphereUntil && (!existing.sphereUntil || existing.sphereUntil.length < snap.sphereUntil.length)) {
        existing.sphereUntil = [...snap.sphereUntil];
      }
      existing.until = NEVER;
    }
  }
}

type CombatEvent = Parameters<Parameters<typeof processAt>[1]>[0];
type BowlingHit = Extract<CombatEvent, {type: "skillHit"}>;

// The engine resolves two independent rolls consecutively per target.
// Keep simulation HP and RNG untouched. Only group events for reporting.
function processAttackResults(state: Parameters<typeof processAt>[0], emit: (event: CombatEvent & {parts?: number[]}) => void) {
  let first: BowlingHit | undefined;
  processAt(state, event => {
    if (event.type !== "skillHit" || event.skill !== "KN_BOWLINGBASH") {
      emit(event);
      return;
    }
    if (first && first.uid === event.uid) {
      const a = first;
      first = undefined;
      emit({...event, result: a.damage > 0 ? a.result : event.result,
        crit: Boolean(a.crit || event.crit), damage: a.damage + event.damage,
        parts: [a.damage, event.damage]});
      return;
    }
    if (first) emit(first);
    // A killing first hit prevents the second roll.
    first = event.hpLeft > 0 ? event : undefined;
    if (!first) emit(event);
  });
  if (first) emit(first);
}

export function testPlayerSkill(
  snapshot: GameSnapshot,
  options: {monsterId: number; skill: string; level?: number; scenario?: Scenario; samples?: number; seed?: number}
) {
  if (options.monsterId === DUMMY_MONSTER_ID) applyDummyConfig(options.scenario?.dummy);
  const monster = MONSTERS.get(options.monsterId);
  if (!monster) throw new Error("請先選擇有效目標怪物。");
  registerItemDefs(snapshot.heldItems ?? []);
  const isNormal = !options.skill || options.skill === "__normal__";
  const skillDef = isNormal ? null : SKILLS.get(options.skill);
  const selectedSkill = isNormal ? null : attackSkills(snapshot).find(s => s.id === options.skill);
  const lv = isNormal ? 1 : Math.max(1, Math.min(selectedSkill?.lv ?? skillDef?.maxLv ?? 10, Math.trunc(options.level ?? selectedSkill?.lv ?? 1)));
  if (!isNormal && !selectedSkill) throw new Error("請選擇角色已學會的攻擊技能。");

  const samples = Math.max(20, Math.min(400, options.samples ?? 200));
  const baseSeed = (options.seed ?? 91237) >>> 0;
  const keepAllBuffs = Boolean(options.scenario?.keepAllBuffs);
  const infiniteSp = Boolean(options.scenario?.infiniteSp);

  let normalRange: HitRange | undefined;
  let critRange: HitRange | undefined;
  let totalDamage = 0;
  let hits = 0, misses = 0, blocked = 0, doubleProcs = 0;
  let castMs = 0, delayMs = 0, cooldownMs = 0, castSamples = 0;
  const sampleRolls: {damage: number; parts?: number[]; crit: boolean; miss: boolean; doubleAttack: boolean}[] = [];
  let panelInfo: {element: string; modifier: number; cardRate: number; hit: number; crit: number; aspd: number; def: number; mdef: number} | null = null;

  for (let i = 0; i < samples; i++) {
    const simOpts: Options = {
      monsterId: options.monsterId,
      mode: isNormal ? "normal" : "skill",
      ...(isNormal ? {} : {skill: options.skill, level: lv}),
      seconds: 30,
      counterattack: false,
      mobDefense: false,
      noSummons: true,
      scenario: options.scenario,
    };
    const state = setup(snapshot, simOpts, (baseSeed + 3571 * i) >>> 0);
    const lockedBuffs = keepAllBuffs ? structuredClone(state.buffs) : null;
    prepareEncounter(state, simOpts);
    const mob = state.monsters[0];
    mob.hp = Math.max(mob.hp, 99999999);
    if (!panelInfo) {
      const st = derived(state);
      const eff = effectiveMonster(monster, mob.status);
      const def = monsterDefender(eff);
      panelInfo = {
        element: st.attackElement,
        modifier: attackerElementMod(st, st.attackElement, eff.element, eff.elementLv),
        cardRate: cardfixPermille(st, eff) / 1000,
        hit: playerHitRate(st, eff),
        crit: playerCritRate(st, eff),
        aspd: st.aspd,
        def: eff.def,
        mdef: def.mdef,
      };
    }

    let resolved = false;
    for (let step = 0; step < 30 && !resolved; step++) {
      if (infiniteSp) state.character.sp = derived(state).maxSp;
      if (lockedBuffs) restoreLockedBuffs(state, lockedBuffs);
      const next = nextEventTime(state);
      if (!Number.isFinite(next) || next > 30000 || state.activity.kind === "stopped" || state.activity.kind === "dead") break;
      moveTime(state, Math.max(state.time, next));
      processAttackResults(state, event => {
        if (resolved) return;
        if (!isNormal && event.type === "skillCast" && event.skill === options.skill) {
          castMs += event.castMs ?? 0;
          delayMs += event.delayMs ?? 0;
          cooldownMs += atLv(skillDef?.cooldownMs ?? [], event.lv) ?? 0;
          castSamples++;
        }
        if (isNormal && event.type === "playerAttack" && event.uid === mob.uid && !event.splash) {
          const atk = event as typeof event & AttackDetails;
          const isCrit = event.result === "crit" || ("crit" in event && event.crit === true);
          const isDA = Boolean(atk.doubleAttack);
          if (isDA) doubleProcs++;
          if (event.damage > 0) {
            hits++;
            totalDamage += event.damage;
            if (isCrit) critRange = {min: critRange ? Math.min(critRange.min, event.damage) : event.damage, max: critRange ? Math.max(critRange.max, event.damage) : event.damage, count: (critRange?.count ?? 0) + 1};
            else normalRange = {min: normalRange ? Math.min(normalRange.min, event.damage) : event.damage, max: normalRange ? Math.max(normalRange.max, event.damage) : event.damage, count: (normalRange?.count ?? 0) + 1};
            if (sampleRolls.length < 10) sampleRolls.push({damage: event.damage, crit: isCrit, miss: false, doubleAttack: isDA});
          } else if (event.result === "guard") {
            blocked++;
            if (sampleRolls.length < 10) sampleRolls.push({damage: 0, crit: false, miss: true, doubleAttack: isDA});
          } else {
            misses++;
            if (sampleRolls.length < 10) sampleRolls.push({damage: 0, crit: false, miss: true, doubleAttack: isDA});
          }
          resolved = true;
        } else if (!isNormal && event.type === "skillHit" && event.skill === options.skill && event.uid === mob.uid) {
          const isCrit = event.result === "crit" || ("crit" in event && event.crit === true);
          if (event.damage > 0) {
            hits++;
            totalDamage += event.damage;
            if (isCrit) critRange = {min: critRange ? Math.min(critRange.min, event.damage) : event.damage, max: critRange ? Math.max(critRange.max, event.damage) : event.damage, count: (critRange?.count ?? 0) + 1};
            else normalRange = {min: normalRange ? Math.min(normalRange.min, event.damage) : event.damage, max: normalRange ? Math.max(normalRange.max, event.damage) : event.damage, count: (normalRange?.count ?? 0) + 1};
            if (sampleRolls.length < 10) sampleRolls.push({parts: event.parts, damage: event.damage, crit: isCrit, miss: false, doubleAttack: false});
          } else if (event.result === "guard") {
            blocked++;
            if (sampleRolls.length < 10) sampleRolls.push({parts: event.parts, damage: 0, crit: false, miss: true, doubleAttack: false});
          } else {
            misses++;
            if (sampleRolls.length < 10) sampleRolls.push({parts: event.parts, damage: 0, crit: false, miss: true, doubleAttack: false});
          }
          resolved = true;
        }
      });
    }
  }

  const attempts = hits + misses + blocked;
  return {
    skill: isNormal ? "__normal__" : options.skill,
    skillName: isNormal ? "角色普攻" : skillDisplayName(options.skill),
    level: lv,
    monsterName: monster.name,
    samples,
    attempts,
    hits,
    misses,
    blocked,
    doubleProcs,
    avgDamage: attempts ? totalDamage / attempts : 0,
    avgHitDamage: hits ? totalDamage / hits : 0,
    normal: normalRange ?? null,
    critical: critRange ?? null,
    castMs: castSamples ? castMs / castSamples : 0,
    delayMs: castSamples ? delayMs / castSamples : 0,
    cooldownMs: castSamples ? cooldownMs / castSamples : 0,
    panel: panelInfo,
    sampleRolls,
  };
}

function buildSupportAlly(seed: number, mapId: string, allyMaxHp: number, allyMaxSp: number, allyVit: number, allyInt: number): GameState {
  const ally = createGameState("測試隊友", seed, {exp: 0, drop: 0});
  ally.character.baseLv = 99;
  ally.character.jobLv = 70;
  ally.character.stats.vit = allyVit;
  ally.character.stats.int = allyInt;
  ally.mapId = mapId;
  ally.saveMap = mapId;
  ally.activity = {kind: "idle", until: NEVER};
  ally.party = {id: 1, self: "ally", expShare: "each", itemShare: "each"};
  const baseD = derived(ally);
  const deltaHp = allyMaxHp - baseD.maxHp;
  const deltaSp = allyMaxSp - baseD.maxSp;
  if (deltaHp !== 0 || deltaSp !== 0) {
    ally.buffs.push({
      id: MARIONETTE_BUFF_ID,
      lv: 1,
      until: NEVER,
      bonuses: {
        ...(deltaHp !== 0 ? {maxHp: deltaHp} : {}),
        ...(deltaSp !== 0 ? {maxSp: deltaSp} : {}),
      },
    });
  }
  const finalD = derived(ally);
  ally.character.hp = finalD.maxHp;
  ally.character.sp = finalD.maxSp;
  return ally;
}

function simulateSupport(snapshot: GameSnapshot, options: Options) {
  if (![30, 60, 120].includes(options.seconds)) throw new Error("請選擇有效試算時間（30／60／120 秒）。");
  registerItemDefs(snapshot.heldItems ?? []);
  const available = supportSkills(snapshot);
  const selected = available.find(skill => skill.id === options.skill);
  const level = Math.trunc(options.level ?? selected?.lv ?? 0);
  if (!selected || !Number.isInteger(level) || level < 1 || level > selected.lv) {
    throw new Error("請選擇角色已學會的輔助技能與等級。");
  }
  const effectiveKind: SupportSkillKind = selected.id === "AM_POTIONPITCHER" && level >= 5 ? "sp" : selected.kind;
  const duration = options.seconds * 1000;
  const rngSkill = selected.id === "AM_POTIONPITCHER" || selected.id === "CR_SLIMPITCHER";
  const trials = options.trials ? Math.max(1, Math.min(32, Math.trunc(options.trials))) : (rngSkill ? 8 : 1);
  const seed = (options.seed ?? 91237) >>> 0;

  const sup = options.supportOptions ?? {};
  const clampInt = (v: unknown, fallback: number, min: number, max: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.trunc(n))) : fallback;
  };
  const clampFloat = (v: unknown, fallback: number, min: number, max: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  };
  const learnedConvLv = snapshot.character.skills?.PF_HPCONVERSION ?? 0;
  const autoHpConversion = selected.id === "PF_SOULCHANGE" && learnedConvLv > 0 && sup.autoHpConversion !== false;
  const hpConversionLv = learnedConvLv > 0 ? clampInt(sup.hpConversionLv, learnedConvLv, 1, learnedConvLv) : 0;
  const soulChangeThresholdPct = clampInt(sup.soulChangeThresholdPct, 80, 10, 100);
  const selfHealMode: SupportSelfHealMode =
    sup.selfHealMode === "periodic" || sup.selfHealMode === "potion" || sup.selfHealMode === "none" ? sup.selfHealMode : "autoFull";
  const selfHealAmount = clampInt(sup.selfHealAmount, 2500, 100, 99999);
  const selfHealInterval = clampFloat(sup.selfHealInterval, 2, 0.5, 30);
  const allyMaxHp = clampInt(sup.allyMaxHp, 15000, 500, 999999);
  const allyMaxSp = clampInt(sup.allyMaxSp, 3000, 100, 99999);
  const allySpRemain = clampInt(sup.allySpRemain, 0, 0, Math.max(0, allyMaxSp - 10));
  const allyVit = clampInt(sup.allyVit, 50, 1, 200);
  const allyInt = clampInt(sup.allyInt, 50, 1, 200);
  const allyCount = selected.targetType === "party" ? clampInt(sup.allyCount, 1, 1, 12) : 1;

  const songs = (options.scenario?.buffs ?? []).filter(effect => songIds.includes(effect.id)).map(effect => {
    effectTime(effect, maximumBuffLevel(effect.id));
    return {id: effect.id, name: buffDisplayName(effect.id), ...songParameters(effect)};
  });

  type SupportCastStat = {id: string; name: string; casts: number; castMs: number; delayMs: number; cooldownMs: number; totalSp: number; totalHeal: number};
  const castStats = new Map<string, SupportCastStat>();
  const castEntry = (id: string) => {
    if (!castStats.has(id)) {
      castStats.set(id, {id, name: skillDisplayName(id), casts: 0, castMs: 0, delayMs: 0, cooldownMs: 0, totalSp: 0, totalHeal: 0});
    }
    return castStats.get(id)!;
  };
  const consumablesMap = new Map<number, number>();
  const addConsumable = (itemId: number, qty: number) => {
    if (qty > 0) consumablesMap.set(itemId, (consumablesMap.get(itemId) ?? 0) + qty);
  };

  let totalPrimary = 0;
  let totalHpConsumed = 0;
  let totalSelfHealed = 0;
  let totalSpSpent = 0;
  let totalSelfSpConverted = 0;
  let totalHpWaitMs = 0;
  let totalSpWaitMs = 0;
  let totalEndingHp = 0;
  let totalEndingSp = 0;
  let totalCastsAll = 0;
  let totalOverflowSp = 0;
  let casterMaxHp = 0;
  let casterMaxSp = 0;
  let casterDex = 0;
  let casterInt = 0;
  let actualAllyMaxHp = allyMaxHp;
  let actualAllyMaxSp = allyMaxSp;
  let mapNameText: string | undefined;

  const timeline: {at: number; text: string; hp: number; sp: number; kind: string}[] = [];
  let timelineCount = 0;
  const maxTimeline = 1000;
  const infiniteSp = Boolean(options.scenario?.infiniteSp);

  for (let trial = 0; trial < trials; trial++) {
    const state = setup(snapshot, {...options, mode: "support"}, (seed + trial * 2654435761) >>> 0);
    const keepTrialLog = trial === 0;
    const record = (text: string, kind: "player" | "monster" | "system" = "system") => {
      if (!keepTrialLog) return;
      timelineCount++;
      if (timeline.length < maxTimeline) {
        timeline.push({at: state.time, text, hp: Math.max(0, state.character.hp), sp: Math.max(0, state.character.sp), kind});
      }
    };

    const lockedBuffs = options.scenario?.keepAllBuffs
      ? state.buffs
        .filter(buff => !(effectiveKind === "buff" && buff.id === selected.id))
        .map(buff => structuredClone(buff))
      : null;
    if (effectiveKind === "buff") {
      state.buffs = state.buffs.filter(buff => buff.id !== selected.id);
    }

    const d0 = derived(state);
    if (trial === 0) {
      casterMaxHp = d0.maxHp;
      casterMaxSp = d0.maxSp;
      casterDex = d0.total.dex;
      casterInt = d0.total.int;
      mapNameText = MAPS.get(state.mapId)?.name;
    }

    state.character.hp = d0.maxHp;
    state.character.sp = d0.maxSp;
    state.party = {id: 1, self: "self", expShare: "each", itemShare: "each"};
    state.config.partySupport = true;
    state.config.partyAssist = false;
    state.config.sit = {...state.config.sit, enabled: false};
    state.config.hpPotion = selfHealMode === "potion"
      ? {enabled: true, belowPercent: 80, items: [547]}
      : {...state.config.hpPotion, enabled: false};
    state.config.spPotion = {...state.config.spPotion, enabled: false};
    state.timers.nextAmbush = NEVER;
    state.monsters = [];
    state.targetUid = null;
    state.activity = {kind: "idle", until: 0};

    const allyState = buildSupportAlly((seed + trial * 17 + 101) >>> 0, state.mapId, allyMaxHp, allyMaxSp, allyVit, allyInt);
    const allyD0 = derived(allyState);
    if (trial === 0) {
      actualAllyMaxHp = allyD0.maxHp;
      actualAllyMaxSp = allyD0.maxSp;
    }

    // Build real engine AutoSkill rules for the chosen support skill
    const rules: GameState["config"]["skills"] = [];
    if (selected.id === "PF_SOULCHANGE") {
      rules.push({
        skill: "PF_SOULCHANGE",
        lv: level,
        use: "buff",
        percent: 0,
        ...(autoHpConversion ? {cond: {spAbove: soulChangeThresholdPct}} : {}),
      });
      if (autoHpConversion && hpConversionLv > 0) {
        rules.push({skill: "PF_HPCONVERSION", lv: hpConversionLv, use: "buff", percent: 0});
      }
    } else if (selected.id === "PF_HPCONVERSION") {
      rules.push({skill: "PF_HPCONVERSION", lv: level, use: "buff", percent: 0});
    } else if (selected.id === "MO_ABSORBSPIRITS") {
      const hasSoulCollect = (state.character.skills.CH_SOULCOLLECT ?? 0) > 0;
      rules.push({
        skill: "MO_ABSORBSPIRITS",
        lv: level,
        use: "heal",
        percent: 100,
        ...(hasSoulCollect ? {cond: {spheresAtLeast: 5}} : {}),
      });
      if (hasSoulCollect) {
        rules.push({skill: "CH_SOULCOLLECT", lv: 1, use: "buff", percent: 0});
      }
    } else if (effectiveKind === "heal" || selected.id === "AM_POTIONPITCHER") {
      rules.push({skill: selected.id, lv: level, use: "heal", percent: 99});
    } else {
      rules.push({skill: selected.id, lv: level, use: "buff", percent: 0});
    }
    state.config.skills = rules;

    // Collect required consumable item IDs so we can keep light non-overweight stacks
    const trackedItems = new Set<number>();
    for (const rule of rules) {
      for (const need of skillItemsAt(rule.skill, rule.lv)) trackedItems.add(need.itemId);
    }
    if (selfHealMode === "potion") trackedItems.add(547);

    const ensureConsumables = () => {
      for (const itemId of trackedItems) {
        const have = state.inventory.items.filter(i => i.itemId === itemId).reduce((sum, i) => sum + i.qty, 0);
        if (have < 5) {
          const add = 5 - have;
          const existing = state.inventory.items.find(i => i.itemId === itemId);
          if (existing) existing.qty += add;
          else state.inventory.items.push({uid: state.inventory.nextUid++, itemId, qty: add});
        }
      }
    };
    const snapshotTrackedCounts = () => {
      const m = new Map<number, number>();
      for (const itemId of trackedItems) {
        m.set(itemId, state.inventory.items.filter(i => i.itemId === itemId).reduce((sum, i) => sum + i.qty, 0));
      }
      return m;
    };

    const prepareTargets = () => {
      allyState.time = state.time;
      const dNow = derived(state);
      const adNow = derived(allyState);
      allyState.buffs = allyState.buffs.filter(b => b.until > state.time);

      if (selected.id === "PF_SOULCHANGE") {
        allyState.character.hp = adNow.maxHp;
        allyState.character.sp = Math.min(adNow.maxSp - 1, allySpRemain);
      } else if (selected.id === "PF_HPCONVERSION") {
        const convGain = Math.floor(Math.max(1, Math.floor(dNow.maxHp / 10)) * 10 * level / 100);
        const convCost = atLv(SKILLS.get("PF_HPCONVERSION")?.sp ?? [], level) ?? 5;
        if (state.character.sp + convGain > dNow.maxSp) {
          state.character.sp = Math.min(dNow.maxSp - 1, Math.max(convCost + 5, 10));
        }
      } else if (selected.id === "MO_ABSORBSPIRITS") {
        if (state.character.sp + 35 > dNow.maxSp) {
          state.character.sp = Math.min(dNow.maxSp - 1, Math.max(40, Math.floor(dNow.maxSp * 0.3)));
        }
      } else if (selected.id === "AM_POTIONPITCHER" && level >= 5) {
        allyState.character.hp = adNow.maxHp;
        allyState.character.sp = 0;
      } else if (selected.id === "AL_HEAL" || selected.id === "AM_POTIONPITCHER" || selected.id === "CR_SLIMPITCHER") {
        allyState.character.hp = 1;
        allyState.character.sp = adNow.maxSp;
        state.character.hp = dNow.maxHp;
      } else if (selected.id === "PR_SANCTUARY") {
        const sHeal = sanctuaryHeal(level);
        allyState.character.hp = 1;
        state.character.hp = Math.max(1, dNow.maxHp - sHeal - 100);
      } else if (selected.id === "NV_FIRSTAID") {
        state.character.hp = Math.max(1, dNow.maxHp - 50);
      } else if (effectiveKind === "buff") {
        allyState.character.hp = adNow.maxHp;
        allyState.character.sp = adNow.maxSp;
        allyState.buffs = allyState.buffs.filter(b => b.id !== selected.id);
        state.buffs = state.buffs.filter(b => b.id !== selected.id);
      }
      if (selfHealMode === "autoFull" && (selected.id === "PF_SOULCHANGE" || selected.id === "PF_HPCONVERSION")) {
        if (state.character.hp < dNow.maxHp) {
          totalSelfHealed += dNow.maxHp - state.character.hp;
          state.character.hp = dNow.maxHp;
        }
      }
    };

    const allyObj: Ally = {state: allyState, emit: () => {}};
    attachPartyHooks(state, {
      onKill() {},
      release() { return []; },
      allies() { return [allyObj]; },
      member() { return undefined; },
    });

    const pulses = songs.filter(song => song.heal > 0).map(song => ({
      ...song, at: song.interval, buff: state.buffs.find(buff => buff.id === song.id),
    }));
    let nextSelfHealAt = selfHealMode === "periodic" ? Math.round(selfHealInterval * 1000) : NEVER;
    let lastWaitCheckAt = 0;

    try {
      prepareTargets();
      ensureConsumables();
      const profNote = selected.id === "PF_SOULCHANGE"
        ? `（自身 MaxHP ${d0.maxHp}／MaxSP ${d0.maxSp}，隊友 MaxSP ${allyD0.maxSp}，殘留 ${allySpRemain} SP）`
        : effectiveKind === "heal"
          ? `（自身 INT ${d0.total.int}／DEX ${d0.total.dex}，隊友 MaxHP ${allyD0.maxHp}／VIT ${allyD0.total.vit}）`
          : `（自身 INT ${d0.total.int}／DEX ${d0.total.dex}／MaxSP ${d0.maxSp}）`;
      record(`開始輔助技能測試：${selected.name} Lv.${level} ${profNote}`, "system");

      for (let steps = 0; steps < 20000; steps++) {
        if (infiniteSp) state.character.sp = derived(state).maxSp;
        if (lockedBuffs) restoreLockedBuffs(state, lockedBuffs);
        ensureConsumables();
        prepareTargets();

        const pulse = pulses.find(entry => entry.buff && state.buffs.includes(entry.buff) && entry.at < entry.buff.until);
        const engineTime = nextEventTime(state);
        const next = Math.min(engineTime, pulse?.at ?? NEVER, nextSelfHealAt);
        if (next > duration || state.activity.kind === "stopped" || state.activity.kind === "dead") break;

        const prevTime = state.time;
        const dt = Math.max(0, next - prevTime);
        // Track idle wait bottleneck time (when not casting and after-cast delay is already over)
        if (dt > 0 && state.activity.kind === "idle" && prevTime >= state.timers.nextPlayerAttack) {
          const dWait = derived(state);
          const hpCost = Math.max(1, Math.floor(dWait.maxHp / 10));
          if ((selected.id === "PF_SOULCHANGE" && autoHpConversion) || selected.id === "PF_HPCONVERSION") {
            const convSpCost = atLv(SKILLS.get("PF_HPCONVERSION")?.sp ?? [], hpConversionLv || level) ?? 5;
            if (state.character.hp <= hpCost) totalHpWaitMs += dt;
            else if (state.character.sp < convSpCost) totalSpWaitMs += dt;
          } else {
            const skSp = atLv(SKILLS.get(selected.id)?.sp ?? [], level) ?? 0;
            if (skSp > 0 && state.character.sp < skSp) totalSpWaitMs += dt;
          }
        }

        moveTime(state, Math.max(state.time, next));
        allyState.time = state.time;

        if (nextSelfHealAt === next && next < engineTime) {
          nextSelfHealAt += Math.round(selfHealInterval * 1000);
          const healed = receiveHealing(state, selfHealAmount);
          if (healed > 0) {
            totalSelfHealed += healed;
            record(`隊友週期補血 · HP +${healed}（HP ${state.character.hp}／${derived(state).maxHp}）`, "player");
          }
          if (state.activity.kind === "idle") state.activity = {kind: "idle", until: state.time};
          continue;
        }
        if (pulse && pulse.at <= next && pulse.at < engineTime) {
          const healed = receiveHealing(state, pulse.heal);
          if (healed > 0) {
            totalSelfHealed += healed;
            record(`${pulse.name} · HP +${healed}`, "player");
          }
          pulse.at += pulse.interval;
          continue;
        }

        const countsBefore = snapshotTrackedCounts();
        const hpBefore = state.character.hp;
        const spBefore = state.character.sp;
        const allySpBefore = allyState.character.sp;
        const sancBefore = state.buffs.find(b => b.id === "PR_SANCTUARY")?.nextTick;
        let buffCountedThisStep = false;

        processAt(state, event => {
          if (event.type === "skillCast") {
            const entry = castEntry(event.skill);
            entry.casts++;
            entry.castMs += event.castMs;
            entry.delayMs += event.delayMs ?? 0;
            const def = SKILLS.get(event.skill);
            entry.cooldownMs += atLv(def?.cooldownMs ?? [], event.lv) ?? 0;
            totalCastsAll++;
            const rawSp = atLv(def?.sp ?? [], event.lv) ?? 0;
            const dCast = derived(state);
            const spRate = Math.max(0, 100 + (dCast.bonuses.spCostRate ?? 0));
            const spCost = rawSp > 0 ? Math.max(1, Math.floor((rawSp * spRate) / 100)) : 0;
            entry.totalSp += spCost;
            totalSpSpent += spCost;
            if (event.castMs > 0) {
              record(`開始詠唱 ${entry.name} Lv.${event.lv}（${(event.castMs / 1000).toFixed(2)}s，延遲 ${((event.delayMs ?? 0) / 1000).toFixed(2)}s）`, "player");
            }
          }
          if (event.type === "spGain") {
            const entry = castEntry(event.skill);
            const gain = event.sp ?? 0;
            totalSelfSpConverted += gain;
            if (event.skill === "PF_HPCONVERSION") {
              const hpUsed = Math.max(0, hpBefore - state.character.hp);
              totalHpConsumed += hpUsed;
              record(`${entry.name} Lv.${event.lv} · HP -${hpUsed} → 自身 SP +${gain}（SP ${state.character.sp}／${derived(state).maxSp}）`, "player");
            } else {
              record(`${entry.name} Lv.${event.lv} · 自身 SP +${gain}（SP ${state.character.sp}／${derived(state).maxSp}）`, "player");
            }
            if (selected.id === "PF_HPCONVERSION" || selected.id === "MO_ABSORBSPIRITS") {
              totalPrimary += gain;
              entry.totalHeal += gain;
            }
          }
          if (event.type === "support") {
            const entry = castEntry(event.skill);
            if (event.skill === "PF_SOULCHANGE") {
              const spGiven = Math.max(0, (event.sp ?? allyState.character.sp) - allySpBefore);
              const overflow = Math.max(0, (spBefore - (atLv(SKILLS.get("PF_SOULCHANGE")?.sp ?? [], event.lv) ?? 5)) - actualAllyMaxSp);
              totalOverflowSp += overflow;
              totalPrimary += spGiven;
              entry.totalHeal += spGiven;
              record(`心神互換完成 · 隊友淨回 +${spGiven} SP（隊友 ${allySpBefore}→${event.sp ?? allyState.character.sp}，自身 SP ${state.character.sp}）`, "player");
            } else if (event.skill === "AM_POTIONPITCHER" && (event.sp ?? 0) > 0) {
              const spGiven = event.sp ?? 0;
              totalPrimary += spGiven;
              entry.totalHeal += spGiven;
              record(`${entry.name} Lv.${event.lv} · 隊友回復 +${spGiven} SP`, "player");
            } else if ((event.hp ?? 0) > 0) {
              const hpGiven = event.hp ?? 0;
              totalPrimary += hpGiven;
              entry.totalHeal += hpGiven;
              record(`${entry.name} Lv.${event.lv} · 隊友回復 +${hpGiven} HP`, "player");
            } else if (effectiveKind === "buff" && event.skill === selected.id && !buffCountedThisStep) {
              buffCountedThisStep = true;
              totalPrimary += 1;
              record(`${selected.name} Lv.${level} 施放完成（對隊友）`, "player");
            }
          }
          if (event.type === "skillHeal") {
            const entry = castEntry(event.skill);
            if (event.skill === "NV_FIRSTAID") {
              const hpGiven = event.hp ?? 0;
              totalPrimary += hpGiven;
              entry.totalHeal += hpGiven;
              record(`${entry.name} Lv.${event.lv} · 回復 +${hpGiven} HP`, "player");
            }
          }
          if (event.type === "useItem" && (event.hp > 0 || event.sp > 0)) {
            totalSelfHealed += event.hp ?? 0;
            record(`使用 ${getItem(event.itemId).name} · HP +${event.hp ?? 0}／SP +${event.sp ?? 0}`, "player");
          }
          if (event.type === "buffStart" && effectiveKind === "buff" && event.buffId === selected.id && !buffCountedThisStep) {
            buffCountedThisStep = true;
            totalPrimary += 1;
            record(`${selected.name} Lv.${level} 生效`, "player");
          }
        });

        // Track PR_SANCTUARY ticks (sanctuaryTick updates state.character.hp directly without emitting an event)
        if (selected.id === "PR_SANCTUARY") {
          const sancAfter = state.buffs.find(b => b.id === "PR_SANCTUARY")?.nextTick;
          if (sancBefore !== undefined && sancAfter !== undefined && sancAfter > sancBefore) {
            const tickHp = sanctuaryHeal(level);
            totalPrimary += tickHp;
            castEntry("PR_SANCTUARY").totalHeal += tickHp;
            record(`光耀之堂 Lv.${level} 跳補 · 單人 +${tickHp} HP${allyCount > 1 ? `（${allyCount} 人共 +${tickHp * allyCount} HP）` : ""}`, "player");
          }
        }

        // Count consumables spent in this step
        for (const itemId of trackedItems) {
          const before = countsBefore.get(itemId) ?? 0;
          const after = state.inventory.items.filter(i => i.itemId === itemId).reduce((sum, i) => sum + i.qty, 0);
          if (before > after) addConsumable(itemId, before - after);
        }

        // Prevent monster searching in support test mode: park idle until next actionable moment
        if (state.activity.kind === "searching") {
          let wakeAt = NEVER;
          if (state.timers.nextPlayerAttack > state.time) wakeAt = Math.min(wakeAt, state.timers.nextPlayerAttack);
          for (const cdUntil of Object.values(state.cooldowns)) {
            if (cdUntil > state.time) wakeAt = Math.min(wakeAt, cdUntil);
          }
          if (selected.id === "PR_SANCTUARY") {
            const sancBuff = state.buffs.find(b => b.id === "PR_SANCTUARY");
            if (sancBuff && sancBuff.until > state.time) wakeAt = Math.min(wakeAt, sancBuff.until);
          }
          if (state.timers.nextHpRegen > state.time) wakeAt = Math.min(wakeAt, state.timers.nextHpRegen);
          if (state.timers.nextSpRegen > state.time) wakeAt = Math.min(wakeAt, state.timers.nextSpRegen);
          if (state.timers.nextSkillRegen > state.time) wakeAt = Math.min(wakeAt, state.timers.nextSkillRegen);
          if (nextSelfHealAt > state.time) wakeAt = Math.min(wakeAt, nextSelfHealAt);
          if (wakeAt === NEVER || wakeAt <= state.time) wakeAt = state.time + 500;
          if (wakeAt === lastWaitCheckAt) wakeAt = state.time + 250;
          lastWaitCheckAt = wakeAt;
          state.activity = {kind: "idle", until: Math.min(duration + 1, wakeAt)};
        }
        state.timers.nextAmbush = NEVER;
        if (steps === 19999) throw new Error("輔助模擬事件超過上限，請縮短試算時間。");
      }
      totalEndingHp += Math.max(0, state.character.hp);
      totalEndingSp += Math.max(0, state.character.sp);
    } finally {
      attachPartyHooks(state, null);
    }
  }

  const avgPrimary = totalPrimary / trials;
  const primaryPerSecond = avgPrimary / options.seconds;
  const mainStat = castStats.get(selected.id);
  const primaryCasts = (mainStat?.casts ?? 0) / trials;
  const avgPerCast = primaryCasts > 0 ? avgPrimary / primaryCasts : 0;
  const avgCycleMs = primaryCasts > 0 ? (duration / primaryCasts) : 0;
  const avgHpConsumed = totalHpConsumed / trials;
  const requiredHealHps = avgHpConsumed / options.seconds;
  const avgSelfHealed = totalSelfHealed / trials;
  const avgSpSpent = totalSpSpent / trials;
  const avgSelfSpConverted = totalSelfSpConverted / trials;
  const avgHpWaitMs = totalHpWaitMs / trials;
  const avgSpWaitMs = totalSpWaitMs / trials;
  const avgOverflowSp = totalOverflowSp / trials;

  const isPartyMulti = selected.targetType === "party" && allyCount > 1;
  const partyTotal = isPartyMulti ? avgPrimary * allyCount : null;
  const partyPerSecond = isPartyMulti ? primaryPerSecond * allyCount : null;

  const primaryLabel = effectiveKind === "sp"
    ? (selected.id === "PF_SOULCHANGE" ? `${options.seconds} 秒隊友淨回 SP` : selected.id === "AM_POTIONPITCHER" ? `${options.seconds} 秒藍水投擲回 SP` : `${options.seconds} 秒自身總轉 SP`)
    : effectiveKind === "heal"
      ? (isPartyMulti ? `${options.seconds} 秒單人補血（${allyCount} 人共 ${Math.round(partyTotal!).toLocaleString()}）` : `${options.seconds} 秒總補血量`)
      : `${options.seconds} 秒可施放次數`;
  const primaryUnit = effectiveKind === "sp" ? "SP" : effectiveKind === "heal" ? "HP" : "次";
  const primaryRateUnit = effectiveKind === "sp" ? "SP/秒" : effectiveKind === "heal" ? "HP/秒" : "次/秒";

  const bottlenecks: string[] = [];
  if (selected.id === "PF_SOULCHANGE") {
    if (infiniteSp) {
      bottlenecks.push("目前已勾選「永遠滿 SP」，換魔後自身 SP 會立即補滿並略過 HP轉換循環；若要實測真實「心神互換＋HP轉換」回魔量，請取消勾選「永遠滿 SP」。");
    }
    if (avgHpWaitMs >= 500) {
      bottlenecks.push(`自身 HP 不足（低於 10% 無法 HP轉換）共等待 ${(avgHpWaitMs / 1000).toFixed(1)} 秒，目前隊友補血量（需求約 ${Math.round(requiredHealHps)} HP/秒）是主要瓶頸。`);
    }
    if (avgSpWaitMs >= 500 && !infiniteSp) {
      bottlenecks.push(`換魔後自身 SP 低於 HP轉換門檻，等待自然回魔共 ${(avgSpWaitMs / 1000).toFixed(1)} 秒；若搭配聖母之頌歌、或隊友殘留 ≥ 5 SP 即換魔可顯著提速。`);
    }
    if (avgOverflowSp > 100 && actualAllyMaxSp > 0) {
      const recPct = Math.max(10, Math.min(100, Math.floor((actualAllyMaxSp * 100) / Math.max(1, casterMaxSp))));
      bottlenecks.push(`部分心神互換 SP 超出隊友上限 ${actualAllyMaxSp}（平均溢出 ${Math.round(avgOverflowSp)} SP），可將換魔門檻調降至約 ${recPct}% 縮短循環。`);
    }
    if (!autoHpConversion && learnedConvLv > 0) {
      bottlenecks.push("目前未勾選自動搭配「HP轉換」，僅靠自然回魔再換魔，回 SP 速度會大幅偏低。");
    }
    if (!bottlenecks.length) {
      bottlenecks.push("全程無 HP／SP 斷檔，已達目前詠唱與技能延遲極限（可透過高 DEX、布萊奇之詩或減延遲裝備再往上推）。");
    }
  } else if (effectiveKind === "sp" || effectiveKind === "heal" || effectiveKind === "buff") {
    if (avgHpWaitMs >= 500) {
      bottlenecks.push(`自身 HP 不足共等待 ${(avgHpWaitMs / 1000).toFixed(1)} 秒，需提高自身補血供給（需求約 ${Math.round(requiredHealHps)} HP/秒）。`);
    }
    if (avgSpWaitMs >= 500 && !infiniteSp) {
      bottlenecks.push(`SP 不足共等待 ${(avgSpWaitMs / 1000).toFixed(1)} 秒（技能平均消耗 ${(avgSpSpent / options.seconds).toFixed(1)} SP/秒），建議搭配聖母之頌歌、回魔裝或智者換魔。`);
    }
    if (!bottlenecks.length) {
      bottlenecks.push(`全程穩定循環無斷檔（平均週期 ${avgCycleMs > 0 ? `${(avgCycleMs / 1000).toFixed(2)} 秒/次` : "—"}），可透過布萊奇之詩、DEX 或減延遲裝備提升頻率。`);
    }
  }

  const castsSummary = [...castStats.values()].map(c => ({
    id: c.id,
    name: c.name,
    casts: c.casts / trials,
    avgCastMs: c.casts > 0 ? c.castMs / c.casts : 0,
    avgDelayMs: c.casts > 0 ? c.delayMs / c.casts : 0,
    avgCooldownMs: c.casts > 0 ? c.cooldownMs / c.casts : 0,
    totalSp: c.totalSp / trials,
    totalHeal: c.totalHeal / trials,
  })).sort((a, b) => b.casts - a.casts);

  const consumablesUsed = [...consumablesMap.entries()]
    .map(([itemId, qty]) => ({itemId, name: ITEMS.get(itemId)?.name ?? `#${itemId}`, qty: qty / trials}))
    .sort((a, b) => b.qty - a.qty);

  return {
    monster: {name: "輔助模擬（測試隊友）", lv: 99, hp: actualAllyMaxHp, element: "neutral", elementLv: 1, race: "demihuman", size: "medium"},
    panel: {
      element: "neutral", interval: 0, aspd: 0, hit: 100, crit: 0, cardRate: 1, modifier: 100,
      def: 0, mdef: 0, elementTarget: "neutral", elementLvTarget: 1, map: mapNameText,
    },
    defense: null,
    songs,
    timeline,
    timelineCount,
    normalAttacks: {doubleProcs: 0, doubleLanded: 0},
    invincible: false,
    mobDefense: false,
    noSummons: true,
    infiniteSp,
    keepAllBuffs: Boolean(options.scenario?.keepAllBuffs),
    dps: primaryPerSecond,
    summons: {count: 0, kills: 0, dps: 0, totalDps: primaryPerSecond},
    seed,
    averageKill: null,
    killedTrials: 0,
    kills: 0,
    casts: Math.round(totalCastsAll / trials),
    endingSp: totalEndingSp / trials,
    trials,
    seconds: options.seconds,
    lines: [],
    supportReport: {
      skillId: selected.id,
      skillName: selected.name,
      level,
      kind: effectiveKind,
      targetType: selected.targetType,
      seconds: options.seconds,
      trials,
      primaryLabel,
      primaryTotal: avgPrimary,
      primaryPerSecond,
      primaryUnit,
      primaryRateUnit,
      partyTotal,
      partyPerSecond,
      allyCount,
      primaryCasts,
      avgPerCast,
      avgCycleMs,
      totalHpConsumed: avgHpConsumed,
      requiredHealHps,
      totalSelfHealed: avgSelfHealed,
      totalSpSpent: avgSpSpent,
      spCostPerSecond: avgSpSpent / options.seconds,
      selfSpConverted: avgSelfSpConverted,
      hpWaitMs: avgHpWaitMs,
      spWaitMs: avgSpWaitMs,
      endingHp: totalEndingHp / trials,
      endingSp: totalEndingSp / trials,
      casterMaxHp,
      casterMaxSp,
      casterDex,
      casterInt,
      allyMaxHp: actualAllyMaxHp,
      allyMaxSp: actualAllyMaxSp,
      allySpRemain,
      selfHealMode,
      autoHpConversion,
      hpConversionLv,
      soulChangeThresholdPct,
      casts: castsSummary,
      consumablesUsed,
      bottlenecks,
    },
  };
}

// A transformed target keeps its UID. Settle the previous HP bar exactly once.
function settleForm(current: ActiveMonster, form: MonsterDef) {
  const remaining = beforeMorphHp.get(current);
  const next = MONSTERS.get(current.monsterId);
  if (remaining === undefined || !next) return null;
  beforeMorphHp.delete(current);
  return { damage: Math.max(0, form.hp - remaining), next };
}

export function simulate(snapshot: GameSnapshot, options: Options) {
  if (options.mode === "support") return simulateSupport(snapshot, options);
  if (options.monsterId === DUMMY_MONSTER_ID) applyDummyConfig(options.scenario?.dummy);
  const monster = MONSTERS.get(options.monsterId);
  if (!monster || ![30, 60, 120].includes(options.seconds)) throw new Error("請選擇有效怪物與試算時間。");
  registerItemDefs(snapshot.heldItems ?? []);
  const duration = options.seconds * 1000;
  const trials = options.trials ? Math.max(1, Math.min(32, Math.trunc(options.trials))) : 16;
  const seed = (options.seed ?? 91237) >>> 0;
  const songs = (options.scenario?.buffs ?? []).filter(effect => songIds.includes(effect.id)).map(effect => {
    effectTime(effect, maximumBuffLevel(effect.id));
    return {id:effect.id, name:buffDisplayName(effect.id), ...songParameters(effect)};
  });
  const gospelSpec = (options.scenario?.buffs ?? []).find(effect => effect.id === GOSPEL_PULSE_ID);
  const gospelConfig = gospelSpec ? {
    lv: gospelSpec.level,
    until: effectTime(gospelSpec, 10) || NEVER,
    casterCount: Math.min(MAX_GOSPEL_CASTERS, Math.max(1, Math.trunc(gospelSpec.casterCount || 1))),
  } : null;
  const lines = new Map<string, DamageLine>();
  const line = (id: string) => {
    if (!lines.has(id)) lines.set(id, {name: skillDisplayName(id), damage:0, hits:0, casts:0, castMs:0, delayMs:0, cooldownMs:0});
    return lines.get(id)!;
  };
  function addHit(range: HitRange | undefined, damage: number): HitRange {
    if (!range) return {min:damage, max:damage, count:1};
    range.min = Math.min(range.min, damage);
    range.max = Math.max(range.max, damage);
    range.count++;
    return range;
  }
  const normalAttacks: {doubleProcs: number; doubleLanded: number; right?: HitRange; left?: HitRange} = {
    doubleProcs: 0, doubleLanded: 0,
  };
  let total = 0, kills = 0, casts = 0, endingSp = 0;
  let summonCount = 0, summonKills = 0, summonDamage = 0;
  let totalZenySpent = 0;
  const zenyBySkill = new Map<string, {id: string; name: string; unitZeny: number; casts: number; totalZeny: number}>();
  const completedKillZenies: number[] = [];
  const completedKillCartZenies: number[] = [];
  const completedKillCartCasts: number[] = [];
  const completedSkillCasts = new Map<string, number>();
  const completedSkillZeny = new Map<string, number>();
  const isDummy = monster.id === DUMMY_MONSTER_ID;
  const counterattack = !isDummy && !!(options.counterattack || options.invincible);
  const mobDefense = !isDummy && options.mobDefense !== false;
  const killTimes: number[] = [];
  const deathTimes: number[] = [];
  const timeline: {at: number; text: string; hp: number; sp: number; kind: string}[] = [];
  let timelineCount = 0;
  const received = new Map<string, number>();
  let damageTaken = 0, timeExposed = 0, endingHp = 0;
  const soulChange = options.soulChange;
  const soulChangeSkill = SKILLS.get("PF_SOULCHANGE");
  const conversionSkill = SKILLS.get("PF_HPCONVERSION");
  const soulChangeCost = soulChangeSkill?.sp[0] ?? 5;
  const conversionCost = conversionSkill?.sp[4] ?? 5;
  const soulChangeInterval = soulChange?.interval === undefined ? 0 : soulChange.interval * 1000;
  if (soulChange && (!Number.isSafeInteger(soulChange.casterMinSp) ||
      soulChange.casterMinSp < soulChangeCost || soulChange.casterMinSp > soulChange.casterMaxSp)) {
    throw new Error("智者的互換 SP 門檻須介於技能消耗與最大 SP 之間。");
  }
  const casterHealAmount = soulChange?.healAmount ?? 0;
  const casterHealInterval = Math.max(1, soulChange?.healInterval || 5) * 1000;
  let panel;
  for (let run = 0; run < trials; run++) {
    const state = setup(snapshot, options, (seed + 7919 * run) >>> 0);
    const keepAllBuffs = Boolean(options.scenario?.keepAllBuffs);
    const infiniteSp = Boolean(options.scenario?.infiniteSp);
    const lockedBuffs = keepAllBuffs ? structuredClone(state.buffs) : null;
    if (options.invincible) setDamageImmunity(state);
    function record(text: string, kind = "system") {
      if (run !== 0) return;
      timelineCount++;
      if (timeline.length < 1000) timeline.push({at:state.time, text, hp:state.character.hp, sp:state.character.sp, kind});
    }
    const partyBuffs = new Map(state.buffs.filter(buff => SUPPORT_SCOPE[buff.id] || SONGS[buff.id]?.party)
      .map(buff => [buff.id, structuredClone(buff)]));
    const pendingPartyBuffs = new Map<string, number>();
    let nextPartyBuffAt = NEVER;
    function schedulePartyBuff(id: string) {
      if (!partyBuffs.has(id)) return;
      const readyAt = state.time + 1000;
      pendingPartyBuffs.set(id, readyAt);
      nextPartyBuffAt = Math.min(...pendingPartyBuffs.values());
    }
    function logMobDefenseEvent(ev: Record<string, unknown>) {
      if (ev.type === "buffEnd" && ev.dispelled === true) schedulePartyBuff(String(ev.buffId));
      if (ev.type === "mobSkillCast") {
        const mid = Number(ev.monsterId);
        record(`${MONSTERS.get(mid)?.name ?? "怪物"} 開始詠唱 ${skillDisplayName(String(ev.skill), mid)}（${Number(ev.castMs) / 1000} 秒）`, "monster");
      } else if (ev.type === "mobSkill") {
        const mid = Number(ev.monsterId);
        record(`${MONSTERS.get(mid)?.name ?? "怪物"} 使用 ${skillDisplayName(String(ev.skill), mid)}`, "monster");
      } else if (ev.type === "statusStart") {
        const mid = Number(ev.monsterId);
        const st = String(ev.status);
        record(`${MONSTERS.get(mid)?.name ?? "怪物"} 獲得 ${STATUS_NAMES[st as MobStatusId] ?? st}`, "monster");
      }
    }
    record(`對戰開始 · ${monster.name}`);
    prepareEncounter(state, options, logMobDefenseEvent);
    let current = state.monsters[0];
    let form = monster;
    const pulses = songs.filter(song => song.heal > 0).map(song => ({...song, at:song.interval,
      buff:state.buffs.find(buff => buff.id === song.id)}));
    const summonHp = new Map<number, number>();
    if (counterattack) observeDamage(state, (id, damage) => {
      if (damage <= 0) return;
      const name = skillDisplayName(id);
      damageTaken += damage;
      received.set(name, (received.get(name) ?? 0) + damage);
      record(`${name} · 受到 ${damage} 傷害`, "incoming");
    });
    let firstKill = false;
    let credited = 0;
    let killZeny = 0;
    let killCartZeny = 0;
    let killCartCasts = 0;
    const killSkillCasts = new Map<string, number>();
    const killSkillZeny = new Map<string, number>();
    const commitCompletedKillZeny = () => {
      completedKillZenies.push(killZeny);
      completedKillCartZenies.push(killCartZeny);
      completedKillCartCasts.push(killCartCasts);
      for (const [sid, cnt] of killSkillCasts) {
        completedSkillCasts.set(sid, (completedSkillCasts.get(sid) ?? 0) + cnt);
      }
      for (const [sid, amt] of killSkillZeny) {
        completedSkillZeny.set(sid, (completedSkillZeny.get(sid) ?? 0) + amt);
      }
      killZeny = 0;
      killCartZeny = 0;
      killCartCasts = 0;
      killSkillCasts.clear();
      killSkillZeny.clear();
    };
    const defenseTickMs = Math.max(500, monster.attackDelay);
    let nextDefenseCheckAt = !counterattack && mobDefense ? state.time + defenseTickMs : NEVER;
    const bragi = state.buffs.find(buff => buff.id === "BA_POEMBRAGI");
    const casterMaxHp = soulChange?.casterMaxHp ?? 0;
    const casterMaxSp = soulChange?.casterMaxSp ?? 0;
    const conversionHp = Math.max(1, Math.floor(casterMaxHp / 10));
    let casterHp = casterMaxHp;
    let nextCasterHealAt = casterHealAmount > 0 ? state.time + casterHealInterval : NEVER;
    let nextCasterHpRegenAt = soulChange ? state.time + HP_REGEN_INTERVAL_MS : NEVER;
    let nextCasterSpRegenAt = soulChange ? state.time + SP_REGEN_INTERVAL_MS : NEVER;
    let casterSp = casterMaxSp;
    let nextSoulChangeAt = NEVER;
    let nextSoulChangeAttemptAt = state.time + soulChangeInterval;
    let casterReadyAt = state.time;
    function bragiRate(stat: "castRate" | "delayRate") {
      return bragi && bragi.until > state.time ? bragi.bonuses?.[stat] ?? 0 : 0;
    }
    function casterDelay(baseMs: number) {
      return Math.max(0, Math.floor(baseMs * (100 + bragiRate("delayRate")) / 100));
    }
    let nextGospelAt = gospelConfig ? state.time : NEVER;
    const aeternaConfig = parseAeternaConfig(options.scenario?.statuses, state.time);
    let nextAeternaAt = aeternaConfig?.mode === "interval" && state.time + aeternaConfig.intervalMs < aeternaConfig.until
      ? state.time + aeternaConfig.intervalMs
      : NEVER;
    function applyGospelPulse() {
      if (!gospelConfig) return;
      const lv = gospelConfig.lv;
      const chance = 50 + 5 * lv;
      const pushOrReplaceBuff = (id: string, durationMs: number, bonuses?: ActiveBuff["bonuses"], buffLv = lv) => {
        const until = state.time + durationMs;
        const candidate = {id, lv: buffLv, until, ...(bonuses ? {bonuses} : {})} as ActiveBuff;
        const grp = bonuses ? undefined : buffGroup(candidate);
        state.buffs = state.buffs.filter(b => b.id !== id && (!grp || buffGroup(b) !== grp));
        state.buffs.push(candidate);
      };
      // Ally Gospel roll (identical to engine qh())
      if (randInt(state.rng.combat, 0, 99) < chance) {
        const roll = randInt(state.rng.combat, 0, 12);
        if (roll === 0) {
          const healed = receiveHealing(state, 1000 + randInt(state.rng.combat, 0, 8999));
          record(`聖音 Lv.${lv}（友方）· 回復 ${healed} HP`, "player");
        } else if (roll === 1) {
          state.ailments = {};
          record(`聖音 Lv.${lv}（友方）· 解除全部異常狀態`, "player");
        } else if (roll === 6 || roll === 7 || roll === 8 || roll === 9) {
          const bid = roll === 6 ? "AL_BLESSING" : roll === 7 ? "AL_INCAGI" : roll === 8 ? "PR_ASPERSIO" : "PR_BENEDICTIO";
          const blv = roll < 8 ? 10 : 1;
          pushOrReplaceBuff(bid, 60000, undefined, blv);
          record(`聖音 Lv.${lv}（友方）· 獲得 ${buffDisplayName(bid)} Lv.${blv}`, "player");
        } else if (roll === 12) {
          pushOrReplaceBuff("nativeIncHit", 60000, {hit: 50});
          pushOrReplaceBuff("nativeIncFlee", 60000, {flee: 50});
          record(`聖音 Lv.${lv}（友方）· 獲得 命中 +50、迴避 +50`, "player");
        } else {
          const map: Record<number, {id: string; ms: number}> = {
            2: {id: "nativeScResist", ms: 60000},
            3: {id: "nativeIncMhpRate", ms: 60000},
            4: {id: "nativeIncMspRate", ms: 60000},
            5: {id: "nativeIncAllStatus", ms: 60000},
            10: {id: "nativeIncDefRate", ms: 10000},
            11: {id: "nativeIncAtkRate", ms: 60000},
          };
          const chosen = map[roll];
          if (chosen) {
            const def = GOSPEL_FIXED_BUFFS[chosen.id];
            pushOrReplaceBuff(chosen.id, chosen.ms, structuredClone(def.bonuses) as ActiveBuff["bonuses"]);
            record(`聖音 Lv.${lv}（友方）· 獲得 ${def.name}`, "player");
          }
        }
      }
      // Enemy Gospel roll (identical to engine qh())
      if (current.hp > 0 && state.monsters.includes(current) && randInt(state.rng.combat, 0, 99) < chance) {
        const roll = randInt(state.rng.combat, 0, 9);
        const eff = effectiveMonster(monster, current.status);
        if (roll < 2) {
          let dmg = roll === 0 ? 3000 + randInt(state.rng.combat, 0, 4999) : 1500 + randInt(state.rng.combat, 0, 3999);
          if (roll === 0) {
            dmg = Math.max(0, dmg - Math.floor((dmg * eff.def) / 100) - Math.floor((eff.stats.vit * (eff.vitDefRate ?? 100)) / 100));
          }
          const dealt = Math.min(current.hp, dmg);
          if (dealt > 0) {
            current.hp -= dealt;
            const entry = line(GOSPEL_PULSE_ID);
            const effDmg = Math.min(dealt, Math.max(0, form.hp - credited));
            entry.normal = addHit(entry.normal, dealt);
            credited += effDmg;
            entry.damage += effDmg;
            entry.hits++;
            record(`聖音 Lv.${lv}（敵方）· 造成 ${dealt} 傷害`, "player");
            if (current.hp <= 0) {
              state.monsters = state.monsters.filter(m => m !== current);
            }
          }
        } else if (roll < 5) {
          if (!eff.boss) {
            const st = (roll === 2 ? "curse" : roll === 3 ? "blind" : "poison") as MobStatusId;
            (current.status ??= {})[st] = {until: state.time + 1800000, lv};
            record(`聖音 Lv.${lv}（敵方）· 目標陷入 ${STATUS_NAMES[st]}`, "monster");
          }
        } else if (roll !== 5 || !eff.boss) {
          const st = (roll === 5 ? "provoke" : roll === 6 ? "gospelDef" : roll === 7 ? "gospelAtk" : roll === 8 ? "gospelFlee" : "gospelSlow") as MobStatusId;
          (current.status ??= {})[st] = {until: roll === 5 ? NEVER : state.time + 20000, lv: roll === 5 ? 10 : 1};
          record(`聖音 Lv.${lv}（敵方）· 目標陷入 ${STATUS_NAMES[st]}`, "monster");
        }
      }
    }
    if (!panel) {
      const stats = derived(state);
      const target = effectiveMonster(monster, current.status);
      const defender = monsterDefender(target);
      panel = {
        element: stats.attackElement, interval: stats.attackIntervalMs, aspd: stats.aspd,
        hit: playerHitRate(stats, target), crit: playerCritRate(stats, target),
        cardRate:cardfixPermille(stats, target) / 1000,
        modifier: attackerElementMod(stats, stats.attackElement, target.element, target.elementLv),
        def: target.def, mdef: defender.mdef, elementTarget:target.element, elementLvTarget:target.elementLv, map: MAPS.get(state.mapId)?.name,
      };
    }
    for (let steps = 0; steps < 15000; steps++) {
      if (infiniteSp) state.character.sp = derived(state).maxSp;
      if (lockedBuffs) restoreLockedBuffs(state, lockedBuffs);
      const pulse = pulses.find(entry => entry.buff && state.buffs.includes(entry.buff) && entry.at < entry.buff.until);
      const engineTime = nextEventTime(state);
      let casterActionAt = NEVER;
      let convertHp = false;
      if (soulChange && nextSoulChangeAt === NEVER) {
        const maxSp = derived(state).maxSp;
        const sp = state.character.sp;
        convertHp = casterSp < soulChange.casterMinSp && casterHp > conversionHp &&
          casterSp >= conversionCost && conversionHp * 5 > conversionCost;
        const targetNeedsSp = soulChange.spBelow === undefined || sp * 100 < soulChange.spBelow * maxSp;
        if (convertHp) {
          casterActionAt = Math.max(state.time, casterReadyAt);
        } else if (targetNeedsSp && casterSp >= soulChange.casterMinSp &&
            sp < Math.min(maxSp, casterSp - soulChangeCost)) {
          casterActionAt = Math.max(state.time, casterReadyAt, nextSoulChangeAttemptAt);
        }
      }
      const next = Math.min(engineTime, pulse?.at ?? NEVER, nextDefenseCheckAt, nextGospelAt, nextAeternaAt, nextSoulChangeAt, casterActionAt, nextCasterHpRegenAt, nextCasterSpRegenAt, nextCasterHealAt, nextPartyBuffAt);
      if (next > duration || state.activity.kind === "stopped" || state.activity.kind === "dead") break;
      moveTime(state, Math.max(state.time, next));
      if (nextPartyBuffAt === next) {
        nextPartyBuffAt = NEVER;
        for (const [id, readyAt] of pendingPartyBuffs) {
          if (readyAt > state.time) {
            nextPartyBuffAt = Math.min(nextPartyBuffAt, readyAt);
            continue;
          }
          pendingPartyBuffs.delete(id);
          const buff = partyBuffs.get(id)!;
          const group = buffGroup(buff);
          if (state.buffs.some(active => active.until > state.time &&
              (active.id === id || (group && buffGroup(active) === group)))) continue;
          const until = buff.until === NEVER ? NEVER : state.time + buff.until;
          state.buffs.push({...structuredClone(buff), until});
          record(`隊友補回 ${buffDisplayName(id)}`, "player");
        }
        continue;
      }
      if (nextCasterHealAt === next) {
        nextCasterHealAt += casterHealInterval;
        const healed = Math.min(casterMaxHp - casterHp, casterHealAmount);
        if (healed > 0) {
          casterHp += healed;
          record(`隊友替智者補血 · HP +${healed}（智者 HP ${casterHp}／${casterMaxHp}）`, "player");
        }
        continue;
      }
      if (nextCasterHpRegenAt === next || nextCasterSpRegenAt === next) {
        if (nextCasterHpRegenAt === next) {
          casterHp = Math.min(casterMaxHp, casterHp + 1 + Math.floor(casterMaxHp / 200));
          nextCasterHpRegenAt += HP_REGEN_INTERVAL_MS;
        }
        if (nextCasterSpRegenAt === next) {
          casterSp = Math.min(casterMaxSp, casterSp + 1 + Math.floor(casterMaxSp / 100));
          nextCasterSpRegenAt += SP_REGEN_INTERVAL_MS;
        }
        continue;
      }
      if (casterActionAt === next && soulChange) {
        if (convertHp) {
          casterHp -= conversionHp;
          casterSp = Math.min(casterMaxSp, casterSp - conversionCost + conversionHp * 5);
          casterReadyAt = state.time + casterDelay(conversionSkill?.delayMs[4] ?? 1800);
          record(`智者施放 血魔轉換 Lv.5 · 智者 HP ${casterHp}／SP ${casterSp}`, "player");
        } else {
          const baseCastMs = Math.floor((soulChangeSkill?.castMs[0] ?? 3000) * Math.max(0, 150 - soulChange.casterDex) / 150);
          const castMs = Math.max(0, Math.floor(baseCastMs * (100 + bragiRate("castRate")) / 100));
          nextSoulChangeAt = state.time + castMs;
          nextSoulChangeAttemptAt = state.time + soulChangeInterval;
          record(`智者開始詠唱 心神互換（${castMs / 1000} 秒）`, "player");
        }
        continue;
      }
      if (nextSoulChangeAt === next) {
        nextSoulChangeAt = NEVER;
        casterReadyAt = state.time + casterDelay(soulChangeSkill?.delayMs[0] ?? 5000);
        const oldSp = state.character.sp;
        const casterSpBeforeSwap = casterSp;
        casterSp = Math.min(casterMaxSp, oldSp);
        state.character.sp = Math.min(derived(state).maxSp, casterSpBeforeSwap - soulChangeCost);
        record(`智者施放 心神互換 · 角色 SP ${oldSp} → ${state.character.sp} · 智者 SP ${casterSp}`, "player");
        continue;
      }
      if (pulse && pulse.at <= next && pulse.at < engineTime) {
        const healed = receiveHealing(state, pulse.heal);
        if (healed > 0) record(`${pulse.name} · HP +${healed}`);
        pulse.at += pulse.interval;
        continue;
      }
      if (aeternaConfig?.mode === "interval" && nextAeternaAt <= next) {
        const nextAt = state.time + aeternaConfig.intervalMs;
        nextAeternaAt = nextAt < aeternaConfig.until ? nextAt : NEVER;
        if (current.hp > 0 && state.monsters.includes(current)) {
          const st = current.status ?? (current.status = {});
          if (!st.aeterna && !st.freeze && !st.stone) {
            st.aeterna = {lv: 1, until: aeternaConfig.until};
            record(`隊友補放 天使之怒（每 ${aeternaConfig.intervalSec} 秒）`, "player");
          }
        }
        continue;
      }
      if (gospelConfig && nextGospelAt <= next && nextGospelAt < engineTime) {
        const nextAt = state.time + 10000;
        nextGospelAt = nextAt < gospelConfig.until ? nextAt : NEVER;
        for (let caster = 0; caster < gospelConfig.casterCount; caster++) applyGospelPulse();
        if (current.hp <= 0 && !state.monsters.includes(current)) {
          total += form.hp;
          kills++;
          commitCompletedKillZeny();
          if (!firstKill) {
            killTimes.push(state.time);
            firstKill = true;
          }
          record(`擊倒 ${form.name}`);
          record(`下一隻 ${monster.name} 進入戰鬥`, "monster");
          form = monster;
          current = replaceTarget(state, monster, options, logMobDefenseEvent);
          if (aeternaConfig) {
            if (state.time >= aeternaConfig.until) delete current.status?.aeterna;
            else if (current.status?.aeterna) current.status.aeterna.until = aeternaConfig.until;
            nextAeternaAt = aeternaConfig.mode === "interval" && state.time + aeternaConfig.intervalMs < aeternaConfig.until
              ? state.time + aeternaConfig.intervalMs : NEVER;
          }
          summonHp.clear();
          nextDefenseCheckAt = !counterattack && mobDefense ? state.time + defenseTickMs : NEVER;
          credited = 0;
        }
        continue;
      }
      if (!counterattack && mobDefense && nextDefenseCheckAt <= next && nextDefenseCheckAt < engineTime) {
        nextDefenseCheckAt = state.time + defenseTickMs;
        if (current.hp > 0 && state.monsters.includes(current)) {
          tryCombatMobDefense(state, current, form, logMobDefenseEvent);
        }
        continue;
      }
      processAttackResults(state, event => {
        if (event.type === "skillCast") {
          const entry = line(event.skill);
          entry.casts++;
          entry.castMs += event.castMs;
          entry.delayMs += event.delayMs ?? 0;
          const def = SKILLS.get(event.skill);
          entry.cooldownMs += atLv(def?.cooldownMs ?? [], event.lv) ?? 0;
          casts++;
          const zc = skillZenyCost(state, event.skill, event.lv);
          if (zc > 0) {
            totalZenySpent += zc;
            killZeny += zc;
            killSkillCasts.set(event.skill, (killSkillCasts.get(event.skill) ?? 0) + 1);
            killSkillZeny.set(event.skill, (killSkillZeny.get(event.skill) ?? 0) + zc);
            const zEntry = zenyBySkill.get(event.skill) ?? {id: event.skill, name: entry.name, unitZeny: zc, casts: 0, totalZeny: 0};
            zEntry.unitZeny = zc;
            zEntry.casts++;
            zEntry.totalZeny += zc;
            zenyBySkill.set(event.skill, zEntry);
            if (event.skill === "WS_CARTTERMINATION") {
              killCartZeny += zc;
              killCartCasts++;
            }
          }
          record(`角色開始施放 ${entry.name}（詠唱 ${event.castMs / 1000} 秒${zc > 0 ? `，消耗 ${zc.toLocaleString()} Z` : ""}）`, "player");
        }
        if (event.type === "mobSkillCast") {
          record(`${MONSTERS.get(event.monsterId)?.name ?? "怪物"} 開始詠唱 ${skillDisplayName(event.skill, event.monsterId)}（${event.castMs / 1000} 秒）`, "monster");
        }
        if (event.type === "mobSkill") {
          const name = MONSTERS.get(event.monsterId)?.name ?? "怪物";
          const skill = skillDisplayName(event.skill, event.monsterId);
          const outcome = event.result === "miss" ? "（未命中）" : event.heal ? `（回復 ${event.heal} HP）` : "";
          record(`${name} 使用 ${skill}${outcome}`, "monster");
          if (event.summoned?.length) {
            summonCount += event.summoned.length;
            const names = event.summoned.map(id => MONSTERS.get(id)?.name ?? `#${id}`);
            record(`${name} 召喚 ${names.join("、")}`, "monster");
            for (const minion of state.monsters) {
              if (minion.masterUid !== undefined && !summonHp.has(minion.uid)) summonHp.set(minion.uid, minion.hp);
            }
          }
        }
        if (event.type === "monsterAttack") {
          const name = MONSTERS.get(event.monsterId)?.name ?? "怪物";
          const outcome = event.damage > 0 ? "命中" : event.result === "blocked" ? "被擋下" : event.result === "perfectDodge" ? "完全迴避" : event.result === "miss" ? "未命中" : options.invincible ? "未扣 HP" : "未造成傷害";
          record(`${name} 普攻 · ${outcome}`, "monster");
        }
        if (event.type === "statusStart" || event.type === "statusEnd") {
          const name = MONSTERS.get(event.monsterId)?.name ?? "怪物";
          record(`${name} ${event.type === "statusStart" ? "受到" : "解除"} ${STATUS_NAMES[event.status] ?? event.status}`, "monster");
        }
        if (event.type === "monsterLeave") {
          record(`${MONSTERS.get(event.monsterId)?.name ?? "怪物"} 離開戰鬥`, "monster");
        }
        if (event.type === "buffStart" || event.type === "buffEnd") {
          const dispelled = event.type === "buffEnd" && event.dispelled;
          if (dispelled) schedulePartyBuff(event.buffId);
          record(`角色 ${buffDisplayName(event.buffId)} ${dispelled ? "被解除" : event.type === "buffStart" ? "生效" : "結束"}`);
        }
        const attack = event.type === "playerAttack" ? event as typeof event & AttackDetails : undefined;
        if (attack?.uid === current.uid && !attack.splash) {
          if (attack.doubleAttack) {
            normalAttacks.doubleProcs++;
            if (attack.result === "hit" && attack.damage > 0) normalAttacks.doubleLanded++;
          }
          if (attack.dualBeforeDefense) {
            const {right, left} = attack.dualBeforeDefense;
            normalAttacks.right = addHit(normalAttacks.right, right);
            normalAttacks.left = addHit(normalAttacks.left, left);
          }
        }
        if (attack?.uid === current.uid && !attack.damage) {
          const name = attack.doubleAttack ? "二刀連擊" : "角色普攻";
          const outcome = attack.result === "miss" ? "未命中" : attack.result === "guard" ? "被擋下" : "未造成傷害";
          record(`${name} · ${outcome}`, "player");
        }
        if (event.type === "skillHit" && event.uid === current.uid && !event.damage) {
          const name = skillDisplayName(event.skill);
          const outcome = event.result === "miss" ? "未命中" : (event.result === "guard" || event.result === "blocked") ? "被擋下" : "未造成傷害";
          record(`${name} · ${outcome}`, "player");
        }
        if (event.type === "homunAttack" && event.uid === current.uid && !event.damage) {
          const outcome = event.result === "miss" ? "未命中" : "未造成傷害";
          record(`生命體 · ${outcome}`, "player");
        }
        if (event.type === "skillInterrupt") {
          record(`詠唱中斷 · ${skillDisplayName(event.skill)}`);
        }
        if (event.type === "ailmentStart") {
          record(`狀態 · ${AILMENT_NAMES[event.ailment] ?? event.ailment}`);
        }
        if (event.type === "useItem" && (event.hp > 0 || event.sp > 0)) {
          record(`使用 ${getItem(event.itemId).name} · HP +${event.hp}／SP +${event.sp}`);
        }
        if (event.type === "death") record("角色倒下");
        if ((event.type === "playerAttack" || event.type === "skillHit" || event.type === "homunAttack") &&
            event.damage > 0) {
          const entry = line(event.type === "playerAttack" ? "普攻" : event.type === "homunAttack" ? "生命體" : event.skill);
          if (event.uid === current.uid) {
            const damage = Math.min(event.damage, Math.max(0, form.hp - credited));
            const critical = event.result === "crit" || ("crit" in event && event.crit === true);
            const slot = critical ? "critical" : "normal";
            entry[slot] = addHit(entry[slot], event.damage);
            credited += damage;
            entry.damage += damage;
            entry.hits++;
            const effective = damage < event.damage ? `（有效 ${damage}）` : "";
            const name = attack?.doubleAttack ? "二刀連擊" : entry.name;
            const hands = attack?.dualBeforeDefense;
            const split = hands ? ` · 右手 ${hands.right}＋左手 ${hands.left}${event.damage !== hands.right + hands.left ? "（防禦技能結算前）" : ""}` : "";
            const breaker = event.type === "skillHit" ? (event as typeof event & BreakerDetails).breaker : undefined;
            const breakerSplit = breaker ? ` · 物理 ${breaker.physical}${breaker.missed ? "（未命中）" : ""}＋INT ${breaker.intelligence}` : "";
            record(`${name} · ${critical ? "爆擊 " : ""}造成 ${event.damage} 傷害${event.parts ? "（" + event.parts.join("＋") + "）" : ""}${split}${breakerSplit}${effective}`, "player");
          } else {
            const prior = summonHp.get(event.uid);
            if (prior === undefined) return;
            const hpLeft = Math.max(0, event.hpLeft);
            const damage = hpLeft > 0 ? event.damage : Math.min(event.damage, prior);
            summonDamage += damage;
            summonHp.set(event.uid, hpLeft);
            record(`${entry.name} 命中召喚物 ${MONSTERS.get(event.monsterId)?.name ?? "小怪"} · ${damage} 傷害`, "player");
          }
        }
        if (event.type === "kill" && event.uid !== current.uid && summonHp.has(event.uid)) {
          summonKills++;
          summonHp.delete(event.uid);
          record(`擊倒召喚物 ${MONSTERS.get(event.monsterId)?.name ?? "小怪"}`, "player");
        }
      });
      const transition = settleForm(current, form);
      if (transition) {
        total += transition.damage;
        form = transition.next;
        credited = 0;
        record(`變身為 ${form.name} · HP ${form.hp}`, "monster");
      }
      if (current.hp <= 0 && !state.monsters.includes(current)) {
        total += form.hp;
        kills++;
        commitCompletedKillZeny();
        if (!firstKill) {
          killTimes.push(state.time);
          firstKill = true;
        }
        record(`擊倒 ${form.name}`);
        if (state.character.hp <= 0) {
          current.hp = form.hp;
          break;
        }
        record(`下一隻 ${monster.name} 進入戰鬥`, "monster");
        form = monster;
        current = replaceTarget(state, monster, options, logMobDefenseEvent);
        if (aeternaConfig) {
          if (state.time >= aeternaConfig.until) delete current.status?.aeterna;
          else if (current.status?.aeterna) current.status.aeterna.until = aeternaConfig.until;
          nextAeternaAt = aeternaConfig.mode === "interval" && state.time + aeternaConfig.intervalMs < aeternaConfig.until
            ? state.time + aeternaConfig.intervalMs : NEVER;
        }
        summonHp.clear();
        nextDefenseCheckAt = !counterattack && mobDefense ? state.time + defenseTickMs : NEVER;
        credited = 0;
      } else if (!state.monsters.includes(current) || current.monsterId !== form.id) break;
      if (steps === 14999) throw new Error("模擬事件超過上限，請改用較短的試算時間。");
    }
    total += Math.max(0, form.hp - current.hp);
    endingSp += state.character.sp;
    endingHp += Math.max(0, state.character.hp);
    if (state.activity.kind === "dead" || state.character.hp <= 0) deathTimes.push(state.time);
    timeExposed += state.activity.kind === "dead" || state.activity.kind === "stopped" || !state.monsters.includes(current)
      ? Math.min(duration, state.time) : duration;
  }
  const defense = counterattack ? {
    averageDamage: damageTaken / trials, damagePerSecond: timeExposed ? damageTaken * 1000 / timeExposed : 0,
    endingHp: endingHp / trials, deaths: deathTimes.length,
    averageDeath: deathTimes.length ? deathTimes.reduce((sum, time) => sum + time, 0) / deathTimes.length : null,
    received: [...received].map(([name, amount]) => ({name, average: amount / trials}))
      .sort((a, b) => b.average - a.average),
  } : null;
  const zeny = totalZenySpent > 0 ? (() => {
    const avgPerTrial = totalZenySpent / trials;
    const avgDmgPerTrial = total / trials;
    const estScale = !isDummy && kills === 0 && avgDmgPerTrial > 0 ? monster.hp / avgDmgPerTrial : null;
    const perKill = kills > 0
      ? completedKillZenies.reduce((sum, v) => sum + v, 0) / completedKillZenies.length
      : estScale != null ? avgPerTrial * estScale : null;
    const perKillMin = kills > 0 ? Math.min(...completedKillZenies) : null;
    const perKillMax = kills > 0 ? Math.max(...completedKillZenies) : null;
    const perKillEstimated = kills === 0 && perKill != null;
    const cartEntry = zenyBySkill.get("WS_CARTTERMINATION");
    const cartTermination = cartEntry ? {
      unitZeny: cartEntry.unitZeny,
      total: cartEntry.totalZeny / trials,
      perSecond: cartEntry.totalZeny / trials / options.seconds,
      castsPerTrial: cartEntry.casts / trials,
      castsPerKill: kills > 0
        ? completedKillCartCasts.reduce((sum, v) => sum + v, 0) / completedKillCartCasts.length
        : estScale != null ? (cartEntry.casts / trials) * estScale : null,
      perKill: kills > 0
        ? completedKillCartZenies.reduce((sum, v) => sum + v, 0) / completedKillCartZenies.length
        : estScale != null ? (cartEntry.totalZeny / trials) * estScale : null,
      perKillMin: kills > 0 ? Math.min(...completedKillCartZenies) : null,
      perKillMax: kills > 0 ? Math.max(...completedKillCartZenies) : null,
      perKillEstimated,
    } : null;
    return {
      total: avgPerTrial,
      perSecond: avgPerTrial / options.seconds,
      perKill,
      perKillMin,
      perKillMax,
      perKillEstimated,
      perMillionDamage: total > 0 ? (totalZenySpent / total) * 1_000_000 : null,
      kills,
      cartTermination,
      bySkill: [...zenyBySkill.values()].map(s => ({
        id: s.id,
        name: s.name,
        unitZeny: s.unitZeny,
        castsPerTrial: s.casts / trials,
        total: s.totalZeny / trials,
        perSecond: s.totalZeny / trials / options.seconds,
        castsPerKill: kills > 0
          ? (completedSkillCasts.get(s.id) ?? 0) / kills
          : estScale != null ? (s.casts / trials) * estScale : null,
        perKill: kills > 0
          ? (completedSkillZeny.get(s.id) ?? 0) / kills
          : estScale != null ? (s.totalZeny / trials) * estScale : null,
      })).sort((a, b) => b.total - a.total),
    };
  })() : null;
  return {monster: {name:monster.name, lv:monster.lv, hp:monster.hp, element:monster.element,
    elementLv:monster.elementLv, race:monster.race, size:monster.size}, panel,
    defense, songs, timeline, timelineCount, normalAttacks, invincible:!!options.invincible, mobDefense, noSummons:!!options.noSummons, infiniteSp:Boolean(options.scenario?.infiniteSp), keepAllBuffs:Boolean(options.scenario?.keepAllBuffs), dps: total / trials / options.seconds,
    summons: {count:summonCount, kills:summonKills, dps:summonDamage / trials / options.seconds,
      totalDps:(total + summonDamage) / trials / options.seconds},
    zeny,
    seed, averageKill: killTimes.length ? killTimes.reduce((sum, t) => sum + t, 0) / killTimes.length : null,
    killedTrials: killTimes.length, kills, casts, endingSp:endingSp / trials, trials, seconds:options.seconds,
    lines: [...lines.values()].sort((a,b) => b.damage - a.damage)
      .map(entry => ({...entry, share:total ? entry.damage / total : 0})),
  };
}

// =========================================================================
// Single-Step Gear / Card / Ammo Recommender (against target monster)
// =========================================================================

const MVP_CARD_IDS: ReadonlySet<number> = (() => {
  const set = new Set<number>();
  for (const mob of MONSTERS.values()) {
    if (mob.boss !== "mvp") continue;
    if (mob.card?.itemId) set.add(mob.card.itemId);
    for (const drop of mob.drops ?? []) {
      const def = ITEMS.get(drop.itemId);
      if (def?.category === "card") set.add(def.id);
    }
  }
  return set;
})();

const COMBO_PARTNERS_BY_ITEM: ReadonlyMap<number, ReadonlySet<number>> = (() => {
  const map = new Map<number, Set<number>>();
  for (const combo of ITEM_COMBOS) {
    for (const id of combo.items) {
      let s = map.get(id);
      if (!s) { s = new Set(); map.set(id, s); }
      for (const other of combo.items) if (other !== id) s.add(other);
    }
  }
  return map;
})();

const REC_ELEMENT_NAMES: Record<string, string> = {
  neutral: "無", water: "水", earth: "地", fire: "火", wind: "風",
  poison: "毒", holy: "聖", dark: "暗", ghost: "念", undead: "不死",
};

function cardSlotTypeFor(slot: EditableSlot, def?: ReturnType<typeof getItem>): string {
  if (slot === "headTop" || slot === "headMid" || slot === "headLow") return "headgear";
  if (slot === "accessory1" || slot === "accessory2") return "accessory";
  if (slot === "shield" && def?.category === "equipment" && def.weaponType) return "weapon";
  return slot;
}

interface RelevanceCtx {
  isMagic: boolean;
  chosenSkill?: string;
}

function offensiveRelevanceScore(bonuses: Record<string, unknown> | undefined, monster: MonsterDef, ctx: RelevanceCtx, depth = 0): number {
  if (!bonuses) return 0;
  let score = 0;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  const physW = ctx.isMagic ? 0.15 : 1.0;
  const magW = ctx.isMagic ? 1.5 : 0.15;

  score += Math.max(0, num(bonuses.atk)) * 0.45 * physW;
  score += Math.max(0, num(bonuses.watk)) * 0.5 * physW;
  score += Math.max(0, num(bonuses.masteryAtk)) * 0.5 * physW;
  score += Math.max(0, num(bonuses.weaponLv4Atk)) * 0.45 * physW;
  score += Math.max(0, num(bonuses.atkRate)) * 2.5 * physW;
  score += Math.max(0, num(bonuses.longAtkRate)) * 2.5 * physW;
  score += Math.max(0, num(bonuses.crit)) * 1.2 * physW;
  score += Math.max(0, num(bonuses.critLong)) * 1.1 * physW;
  score += Math.max(0, num(bonuses.critAtkRate)) * 2.2 * physW;
  score += Math.max(0, num(bonuses.aspdRate)) * 3.0 * physW;
  score += Math.max(0, num(bonuses.aspdAdd)) * 3.5 * physW;
  score += Math.max(0, num(bonuses.hit)) * 0.35 * physW;
  score += Math.max(0, num(bonuses.hitRate)) * 0.5 * physW;
  score += Math.max(0, num(bonuses.perfectHit)) * 0.25 * physW;
  score += Math.max(0, num(bonuses.perfectHitAdd)) * 0.35 * physW;

  score += Math.max(0, num(bonuses.matk)) * 0.8 * magW;
  score += Math.max(0, num(bonuses.equipMatk)) * 0.8 * magW;
  score += Math.max(0, num(bonuses.matkRate)) * 3.2 * magW;
  score += num(bonuses.castRate) < 0 ? Math.abs(num(bonuses.castRate)) * (ctx.isMagic ? 3.0 : 0.8) : 0;
  score += num(bonuses.delayRate) < 0 ? Math.abs(num(bonuses.delayRate)) * (ctx.isMagic ? 2.8 : 1.5) : 0;

  if (bonuses.noSizePenalty) score += 28 * physW;
  if (bonuses.maximize) score += 20 * physW;
  if (bonuses.attackElement && bonuses.attackElement !== "neutral") score += 10 * physW;
  const stats = bonuses.stats as Record<string, number> | undefined;
  if (stats) {
    score += Math.max(0, num(stats.str)) * 1.1 * physW;
    score += Math.max(0, num(stats.agi)) * 1.0 * physW;
    score += Math.max(0, num(stats.int)) * 1.4 * magW;
    score += Math.max(0, num(stats.dex)) * (ctx.isMagic ? 1.2 : 1.1);
    score += Math.max(0, num(stats.luk)) * 0.7 * physW;
  }
  const mapHit = (obj: unknown, key: string, mult: number) => {
    if (!obj || typeof obj !== "object") return 0;
    const rec = obj as Record<string, number>;
    return (Math.max(0, num(rec[key])) + Math.max(0, num(rec.all))) * mult;
  };
  const clsKey = monster.boss ? "boss" : "normal";
  score += mapHit(bonuses.raceDamage, monster.race, 3.2 * physW);
  score += mapHit(bonuses.targetElementDamage, monster.element, 3.2 * physW);
  score += mapHit(bonuses.sizeDamage, monster.size, 3.2 * physW);
  score += mapHit(bonuses.addClass, clsKey, 3.5 * physW);
  score += mapHit(bonuses.magicRaceDamage, monster.race, 3.5 * magW);
  score += mapHit(bonuses.critAddRace, monster.race, 1.5 * physW);
  if (bonuses.addRace2 && typeof bonuses.addRace2 === "object" && Array.isArray(monster.raceGroups)) {
    const rec = bonuses.addRace2 as Record<string, number>;
    for (const g of monster.raceGroups) score += Math.max(0, num(rec[g])) * 3.2 * physW;
  }
  if (bonuses.addDamageClass && typeof bonuses.addDamageClass === "object") {
    const rec = bonuses.addDamageClass as Record<string, number>;
    score += Math.max(0, num(rec[String(monster.id)])) * 3.5 * physW;
  }
  if (mapHit(bonuses.ignoreDefClass, clsKey, 1) > 0 || mapHit(bonuses.ignoreDefRace, monster.race, 1) > 0) score += 32 * physW;
  if (mapHit(bonuses.ignoreMdefClass, clsKey, 1) > 0) score += 34 * magW;
  if (mapHit(bonuses.defRatioAtkClass, clsKey, 1) > 0) score += 45 * physW;
  if (bonuses.elementAtkRate && typeof bonuses.elementAtkRate === "object") {
    const vals = Object.values(bonuses.elementAtkRate as Record<string, number>);
    score += vals.reduce((a, b) => a + Math.max(0, num(b)), 0) * 1.2;
  }
  if (bonuses.skillAtk && typeof bonuses.skillAtk === "object") {
    const rec = bonuses.skillAtk as Record<string, number>;
    if (ctx.chosenSkill && num(rec[ctx.chosenSkill]) > 0) {
      score += num(rec[ctx.chosenSkill]) * 4.5;
    } else {
      const vals = Object.values(rec);
      score += vals.reduce((a, b) => a + Math.max(0, num(b)), 0) * 1.0;
    }
  }
  if (bonuses.skillCastRate && typeof bonuses.skillCastRate === "object") {
    const rec = bonuses.skillCastRate as Record<string, number>;
    if (ctx.chosenSkill && num(rec[ctx.chosenSkill]) < 0) {
      score += Math.abs(num(rec[ctx.chosenSkill])) * 3.5;
    } else {
      const vals = Object.values(rec);
      score += vals.reduce((a, b) => a + (num(b) < 0 ? Math.abs(num(b)) : 0), 0) * 0.8;
    }
  }
  if (Array.isArray(bonuses.autoSpell) && bonuses.autoSpell.length) score += 8;
  if (Array.isArray(bonuses.autoSpellOnSkill) && bonuses.autoSpellOnSkill.length) score += 10;
  if (Array.isArray(bonuses.autoBonus) && bonuses.autoBonus.length) score += 14;
  if (Array.isArray(bonuses.scaled) && bonuses.scaled.length) score += 12;
  if (depth < 2 && Array.isArray(bonuses.cond)) {
    for (const c of bonuses.cond as { bonuses?: Record<string, unknown> }[]) {
      if (c?.bonuses) score += offensiveRelevanceScore(c.bonuses, monster, ctx, depth + 1) * 0.85;
    }
  }
  return score;
}

function evalFastDps(snapshot: GameSnapshot, options: Options, seed: number): number {
  const duration = 12_000;
  const trials = 2;
  const monster = MONSTERS.get(options.monsterId);
  if (!monster) return 0;
  const fastOpts: Options = {
    ...options,
    seconds: 30,
    counterattack: false,
    invincible: false,
    mobDefense: false,
    noSummons: true,
  };
  let total = 0;
  for (let run = 0; run < trials; run++) {
    const state = setup(snapshot, fastOpts, (seed + 7919 * run) >>> 0);
    const keepAllBuffs = Boolean(fastOpts.scenario?.keepAllBuffs);
    const infiniteSp = Boolean(fastOpts.scenario?.infiniteSp);
    const lockedBuffs = keepAllBuffs ? structuredClone(state.buffs) : null;
    prepareEncounter(state, fastOpts);
    let current = state.monsters[0];
    let form = monster;
    if (!current) continue;
    const fastAeterna = parseAeternaConfig(fastOpts.scenario?.statuses, state.time);
    let fastNextAeternaAt = fastAeterna?.mode === "interval" && state.time + fastAeterna.intervalMs < fastAeterna.until
      ? state.time + fastAeterna.intervalMs : NEVER;
    for (let steps = 0; steps < 2500; steps++) {
      if (infiniteSp) state.character.sp = derived(state).maxSp;
      if (lockedBuffs) restoreLockedBuffs(state, lockedBuffs);
      const engineTime = nextEventTime(state);
      const next = Math.min(engineTime, fastNextAeternaAt);
      if (next > duration || state.activity.kind === "stopped" || state.activity.kind === "dead") break;
      moveTime(state, Math.max(state.time, next));
      if (fastAeterna?.mode === "interval" && fastNextAeternaAt <= next) {
        const nextAt = state.time + fastAeterna.intervalMs;
        fastNextAeternaAt = nextAt < fastAeterna.until ? nextAt : NEVER;
        if (current.hp > 0 && state.monsters.includes(current)) {
          const st = current.status ?? (current.status = {});
          if (!st.aeterna && !st.freeze && !st.stone) st.aeterna = {lv: 1, until: fastAeterna.until};
        }
        continue;
      }
      processAt(state, () => {});
      const transition = settleForm(current, form);
      if (transition) {
        total += transition.damage;
        form = transition.next;
      }
      if (current.hp <= 0) {
        total += form.hp;
        if (state.character.hp <= 0) { current.hp = form.hp; break; }
        form = monster;
        current = replaceTarget(state, monster, fastOpts);
        if (fastAeterna) {
          if (state.time >= fastAeterna.until) delete current.status?.aeterna;
          else if (current.status?.aeterna) current.status.aeterna.until = fastAeterna.until;
          fastNextAeternaAt = fastAeterna.mode === "interval" && state.time + fastAeterna.intervalMs < fastAeterna.until
            ? state.time + fastAeterna.intervalMs : NEVER;
        }
      } else if (!state.monsters.includes(current) || current.monsterId !== form.id) {
        break;
      }
    }
    total += Math.max(0, form.hp - current.hp);
  }
  return total / trials / (duration / 1000);
}

export interface RecommendOneStepOptions {
  monsterId: number;
  mode: Options["mode"];
  skill?: string;
  level?: number;
  seconds?: number;
  mobDefense?: boolean;
  counterattack?: boolean;
  noSummons?: boolean;
  invincible?: boolean;
  soulChange?: Options["soulChange"];
  scenario?: Scenario;
  scope?: "all" | "cards" | "gear" | "ammo";
  slotFilter?: EditableSlot | "all";
  source?: "catalog" | "owned";
  /** -1 = match current slot refine (default +7 for empty slot); 0..10 = fixed refine */
  refineForNewGear?: number;
  includeMvpCards?: boolean;
  topN?: number;
  /** Number of sequential upgrade steps to search (1..5, default 1) */
  steps?: number;
  /** Max simulation evaluations budget across search (20..500, default 80) */
  maxEvaluations?: number;
  /** Monte-Carlo trials per finalist verification (2..30, default 10) */
  trials?: number;
  seed?: number;
}

export interface OneStepRecommendation {
  kind: "card" | "gear" | "ammo";
  slot: EditableSlot | "ammo";
  slotName: string;
  itemId: number;
  title: string;
  subtitle: string;
  detail: string;
  dps: number;
  deltaDps: number;
  deltaPct: number;
  mvp?: boolean;
  applyPatch: { slot: EditableSlot; override: EquipOverride } | { ammoItemId: number };
}

export interface MultiStepPlanStep extends OneStepRecommendation {
  step: number;
  stepDeltaDps: number;
  stepDeltaPct: number;
}

export function recommendOneStep(
  snapshot: GameSnapshot,
  options: RecommendOneStepOptions,
  onProgress?: (info: { step: number; totalSteps: number; evaluated: number; budget: number; phase: string }) => void,
) {
  const t0 = Date.now();
  if (options.monsterId === DUMMY_MONSTER_ID) applyDummyConfig(options.scenario?.dummy);
  const monster = MONSTERS.get(options.monsterId);
  if (!monster) throw new Error("請先選擇有效目標怪物。");
  registerItemDefs(snapshot.heldItems ?? []);

  const seed = (options.seed ?? 91237) >>> 0;
  const scope = options.scope ?? "all";
  const slotFilter = options.slotFilter ?? "all";
  const source = options.source ?? "catalog";
  const rawRefine = options.refineForNewGear ?? -1;
  const refineForNewGear = rawRefine < 0 ? -1 : Math.max(0, Math.min(10, Math.trunc(rawRefine)));
  const includeMvpCards = Boolean(options.includeMvpCards);
  const topN = Math.max(3, Math.min(30, Math.trunc(options.topN ?? 10)));
  const totalSteps = Math.max(1, Math.min(5, Math.trunc(options.steps ?? 1)));
  const verifyTrials = Math.max(2, Math.min(30, Math.trunc(options.trials ?? 10)));
  const maxEvaluations = Math.max(20, Math.min(500, Math.trunc(options.maxEvaluations ?? (totalSteps > 1 ? 120 : 80))));
  const simSeconds = [30, 60, 120].includes(options.seconds ?? 60) ? (options.seconds ?? 60) : 60;
  const verifySeconds = simSeconds === 120 ? 60 : simSeconds;

  const baseScenario: Scenario = structuredClone(options.scenario ?? {});
  const baseSimOpts: Options = {
    monsterId: options.monsterId,
    mode: options.mode,
    ...(options.mode === "skill" ? { skill: options.skill, level: options.level } : {}),
    seconds: verifySeconds,
    seed,
    mobDefense: options.mobDefense ?? true,
    counterattack: Boolean(options.counterattack),
    noSummons: Boolean(options.noSummons),
    invincible: Boolean(options.invincible),
    ...(options.soulChange ? { soulChange: options.soulChange } : {}),
    scenario: baseScenario,
  };

  const chosenSkillDef = options.mode === "skill" && options.skill ? SKILLS.get(options.skill) : undefined;
  const magicJobs = new Set(["mage", "mage_high", "wizard", "high_wizard", "sage", "professor", "priest", "high_priest"]);
  const isMagic = chosenSkillDef?.attackType === "magic"
    || (options.mode !== "normal" && !chosenSkillDef?.attackType && magicJobs.has(snapshot.character.job) && (snapshot.character.stats.int ?? 1) > (snapshot.character.stats.str ?? 1));
  const relCtx: RelevanceCtx = { isMagic, chosenSkill: options.mode === "skill" ? options.skill : undefined };
  const skillReqWeapons = chosenSkillDef?.weapons?.length ? new Set<string>(chosenSkillDef.weapons) : null;

  const baselineDps = simulate(snapshot, { ...baseSimOpts, seconds: simSeconds, trials: Math.max(12, Math.min(24, verifyTrials)), seed }).dps;
  let evaluatedCount = 1;
  let lastProgressAt = 0;
  const reportProgress = (step: number, phase: string, force = false) => {
    if (!onProgress) return;
    const now = Date.now();
    if (!force && now - lastProgressAt < 90) return;
    lastProgressAt = now;
    onProgress({ step, totalSteps, evaluated: evaluatedCount, budget: maxEvaluations, phase });
  };
  reportProgress(1, "建立基準 DPS", true);

  const applyPatchToScenario = (sc: Scenario, patch: OneStepRecommendation["applyPatch"]): Scenario => {
    if ("ammoItemId" in patch) return { ...sc, ammoItemId: patch.ammoItemId };
    return { ...sc, equipOverrides: { ...(sc.equipOverrides ?? {}), [patch.slot]: structuredClone(patch.override) } };
  };

  const evaluateSingleStepFrom = (
    stepScenario: Scenario,
    stepBaselineDps: number,
    stepNum: number,
    stepBudget: number,
    outLimit: number,
  ) => {
    const stepSimOpts: Options = { ...baseSimOpts, scenario: stepScenario };
    const stepState = setup(snapshot, stepSimOpts, seed);
    prepareEncounter(stepState, stepSimOpts);
    const stepDerived = derived(stepState);
    const fastBaselineDps = evalFastDps(snapshot, stepSimOpts, seed);
    const startEval = evaluatedCount;
    const withinBudget = () => (evaluatedCount - startEval) < stepBudget && evaluatedCount < maxEvaluations + 24;

    const currentBySlot = new Map<EditableSlot, { itemId: number; refine: number; cards: number[]; cardSlots: number; def: ReturnType<typeof getItem> }>();
    const wornItemIds = new Set<number>();
    for (const slot of EDITABLE_SLOTS) {
      const uid = stepState.equipment[slot];
      if (uid === undefined) continue;
      const stack = stepState.inventory.items.find(i => i.uid === uid);
      const def = stack ? ITEMS.get(stack.itemId) : undefined;
      if (!stack || def?.category !== "equipment") continue;
      const cards = (stack.cards ?? []).filter((id): id is number => typeof id === "number" && id > 0);
      currentBySlot.set(slot, { itemId: stack.itemId, refine: stack.refine ?? 0, cards, cardSlots: def.cardSlots ?? 0, def });
      wornItemIds.add(stack.itemId);
      for (const c of cards) wornItemIds.add(c);
    }
    const hasComboWithWorn = (id: number) => {
      const partners = COMBO_PARTNERS_BY_ITEM.get(id);
      if (!partners) return false;
      for (const p of partners) if (wornItemIds.has(p)) return true;
      return false;
    };

    const evalFastWithOverride = (slot: EditableSlot, override: EquipOverride): number => {
      evaluatedCount++;
      reportProgress(stepNum, "快篩候選裝備／卡片");
      const nextScenario: Scenario = {
        ...stepScenario,
        equipOverrides: { ...(stepScenario.equipOverrides ?? {}), [slot]: override },
      };
      return evalFastDps(snapshot, { ...stepSimOpts, scenario: nextScenario }, seed);
    };

    const evalAccuratePatch = (patch: OneStepRecommendation["applyPatch"]): number => {
      evaluatedCount++;
      reportProgress(stepNum, `精算驗證（${verifyTrials} 場）`);
      const nextScenario = applyPatchToScenario(stepScenario, patch);
      return simulate(snapshot, { ...stepSimOpts, trials: verifyTrials, seed, scenario: nextScenario }).dps;
    };

    const makeDelta = (dps: number) => ({
      dps,
      deltaDps: dps - stepBaselineDps,
      deltaPct: stepBaselineDps > 0 ? ((dps - stepBaselineDps) / stepBaselineDps) * 100 : (dps > 0 ? 100 : 0),
    });

    type DraftCandidate = Omit<OneStepRecommendation, "dps" | "deltaDps" | "deltaPct"> & { fastDps: number; rankScore?: number };

    const selectFinalists = (drafts: DraftCandidate[], maxTotal: number, perSlotGuarantee: number): DraftCandidate[] => {
      const accBest = new Map<number, DraftCandidate>();
      const nonAcc: DraftCandidate[] = [];
      for (const d of drafts) {
        if (d.slot === "accessory1" || d.slot === "accessory2") {
          const prev = accBest.get(d.itemId);
          if (!prev || (d.rankScore ?? d.fastDps) > (prev.rankScore ?? prev.fastDps)) accBest.set(d.itemId, d);
        } else {
          nonAcc.push(d);
        }
      }
      const deduped = [...nonAcc, ...accBest.values()].sort((a, b) => (b.rankScore ?? b.fastDps) - (a.rankScore ?? a.fastDps));
      if (slotFilter !== "all") return deduped.slice(0, maxTotal);

      const chosen: DraftCandidate[] = [];
      const chosenSet = new Set<DraftCandidate>();
      const perSlotCount = new Map<string, number>();
      for (const d of deduped) {
        const cnt = perSlotCount.get(d.slot) ?? 0;
        if (cnt < perSlotGuarantee) {
          chosen.push(d);
          chosenSet.add(d);
          perSlotCount.set(d.slot, cnt + 1);
        }
        if (chosen.length >= maxTotal) break;
      }
      for (const d of deduped) {
        if (chosen.length >= maxTotal) break;
        if (!chosenSet.has(d)) {
          chosen.push(d);
          chosenSet.add(d);
        }
      }
      return chosen;
    };

    const verifyFinalists = (finalists: DraftCandidate[], limit: number, maxPerSlotWhenAll: number): OneStepRecommendation[] => {
      const verified: OneStepRecommendation[] = [];
      for (const f of finalists) {
        const dps = evalAccuratePatch(f.applyPatch);
        const d = makeDelta(dps);
        if (d.deltaDps > 0.5 && (stepBaselineDps <= 0 || d.deltaPct >= 0.25)) {
          const { fastDps: _ignored, rankScore: _ignoredRank, ...rest } = f;
          verified.push({ ...rest, ...d });
        }
      }
      verified.sort((a, b) => b.deltaDps - a.deltaDps);
      if (slotFilter !== "all") return verified.slice(0, limit);
      const out: OneStepRecommendation[] = [];
      const slotCount = new Map<string, number>();
      for (const item of verified) {
        const c = slotCount.get(item.slot) ?? 0;
        if (c >= maxPerSlotWhenAll) continue;
        out.push(item);
        slotCount.set(item.slot, c + 1);
        if (out.length >= limit) break;
      }
      return out;
    };

    const breadthFactor = Math.max(0.45, Math.min(2.4, stepBudget / 80));

    // 1. Ammo recommendations (bow / instrument / whip / gunslinger firearms)
    let ammoRecommendations: OneStepRecommendation[] = [];
    if ((scope === "all" || scope === "ammo") && AMMO_REQUIRED_WEAPONS.has(stepDerived.weaponType)) {
      const wantAmmoType = stepDerived.weaponType === "grenade"
        ? "grenade"
        : ["revolver", "rifle", "shotgun", "gatling"].includes(stepDerived.weaponType)
          ? "bullet"
          : "arrow";
      const ammoLabel = wantAmmoType === "grenade" ? "榴彈" : wantAmmoType === "bullet" ? "子彈" : "箭矢";
      const currentAmmoId = getAmmo(stepState.inventory, stepState.equipment)?.def.id;
      const ammoDrafts: DraftCandidate[] = [];
      for (const def of ITEMS.values()) {
        if (def.category !== "ammo" || def.id === currentAmmoId) continue;
        const defAmmoType = (def as { ammoType?: string }).ammoType ?? "arrow";
        if (defAmmoType !== wantAmmoType) continue;
        if (!withinBudget()) break;
        evaluatedCount++;
        const fastDps = evalFastDps(snapshot, { ...stepSimOpts, scenario: { ...stepScenario, ammoItemId: def.id } }, seed);
        if (fastDps > fastBaselineDps * 0.99) {
          ammoDrafts.push({
            kind: "ammo",
            slot: "ammo",
            slotName: ammoLabel,
            itemId: def.id,
            title: `換${ammoLabel}：${def.name}`,
            subtitle: `ATK ${def.atk ?? 0} · ${REC_ELEMENT_NAMES[def.element ?? "neutral"] ?? (def.element ?? "無")}屬性`,
            detail: def.desc ?? "",
            applyPatch: { ammoItemId: def.id },
            fastDps,
          });
        }
      }
      ammoDrafts.sort((a, b) => b.fastDps - a.fastDps);
      ammoRecommendations = verifyFinalists(ammoDrafts.slice(0, Math.max(4, Math.round(6 * breadthFactor))), Math.min(outLimit, 6), 6);
    }

    // 2. Single-Card recommendations
    let cardRecommendations: OneStepRecommendation[] = [];
    if (scope === "all" || scope === "cards") {
      const targetSlots = slotFilter === "all" ? [...EDITABLE_SLOTS] : [slotFilter];
      const cardsBySlotType = new Map<string, (typeof ITEMS extends Map<number, infer V> ? V : never)[]>();
      for (const def of ITEMS.values()) {
        if (def.category !== "card") continue;
        if (!isPqOpenItem(def.id)) continue;
        if (!includeMvpCards && MVP_CARD_IDS.has(def.id)) continue;
        const list = cardsBySlotType.get(def.slotType) ?? [];
        list.push(def);
        cardsBySlotType.set(def.slotType, list);
      }

      const poolCap = Math.max(8, Math.round((slotFilter === "all" ? 16 : 32) * breadthFactor));
      const cardDrafts: DraftCandidate[] = [];
      for (const slot of targetSlots) {
        if (!withinBudget()) break;
        const cur = currentBySlot.get(slot);
        if (!cur || cur.cardSlots <= 0) continue;
        const stype = cardSlotTypeFor(slot, cur.def);
        const pool = cardsBySlotType.get(stype) ?? [];
        const rankedPool = pool
          .map(card => ({
            card,
            score: offensiveRelevanceScore(card.bonuses as Record<string, unknown> | undefined, monster, relCtx) + (hasComboWithWorn(card.id) ? 14 : 0),
          }))
          .filter(x => x.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, poolCap);

        const hasEmptySlot = cur.cards.length < cur.cardSlots;
        const distinctExistingIndices: number[] = [];
        if (!hasEmptySlot) {
          const seenCard = new Set<number>();
          cur.cards.forEach((cid, idx) => {
            if (!seenCard.has(cid)) { seenCard.add(cid); distinctExistingIndices.push(idx); }
          });
        }

        for (const { card } of rankedPool) {
          if (!withinBudget()) break;
          let bestFast = -1;
          let bestCards: number[] | null = null;
          let replacedId: number | null = null;

          if (hasEmptySlot) {
            const nextCards = [...cur.cards, card.id];
            bestFast = evalFastWithOverride(slot, { itemId: cur.itemId, refine: cur.refine, cards: nextCards });
            bestCards = nextCards;
          } else {
            for (const repIdx of distinctExistingIndices) {
              if (cur.cards[repIdx] === card.id) continue;
              const nextCards = [...cur.cards];
              nextCards[repIdx] = card.id;
              const dps = evalFastWithOverride(slot, { itemId: cur.itemId, refine: cur.refine, cards: nextCards });
              if (dps > bestFast) {
                bestFast = dps;
                bestCards = nextCards;
                replacedId = cur.cards[repIdx];
              }
            }
          }

          if (bestCards && bestFast > fastBaselineDps * 0.995) {
            const replacedName = replacedId != null ? (ITEMS.get(replacedId)?.name ?? `#${replacedId}`) : null;
            cardDrafts.push({
              kind: "card",
              slot,
              slotName: SLOT_NAMES[slot],
              itemId: card.id,
              title: `${SLOT_NAMES[slot]}：${card.name}`,
              subtitle: replacedName
                ? `插入 ${cur.def.name}（取代 ${replacedName}）`
                : `插入 ${cur.def.name} 空插槽`,
              detail: card.desc ?? "",
              mvp: MVP_CARD_IDS.has(card.id),
              applyPatch: { slot, override: { itemId: cur.itemId, refine: cur.refine, cards: bestCards } },
              fastDps: bestFast,
            });
          }
        }
      }
      const cardFinalistCap = Math.max(6, Math.round((slotFilter === "all" ? 14 : Math.min(20, outLimit + 6)) * breadthFactor));
      const cardFinalists = selectFinalists(cardDrafts, cardFinalistCap, 3);
      cardRecommendations = verifyFinalists(cardFinalists, outLimit, 3);
    }

    // 3. Single-Slot Gear recommendations
    let gearRecommendations: OneStepRecommendation[] = [];
    if (scope === "all" || scope === "gear") {
      const job = snapshot.character.job;
      const baseLv = snapshot.character.baseLv;
      const canDualWield = job === "assassin" || job === "assassin_cross" || (snapshot.character.skills?.AS_LEFT ?? 0) > 0;
      const targetSlots = slotFilter === "all" ? [...EDITABLE_SLOTS] : [slotFilter];
      const fitsSlot = (def: Extract<ReturnType<typeof getItem>, { category: "equipment" }>, slot: EditableSlot) => {
        if (def.slots.includes(slot)) return true;
        if (slot === "shield" && canDualWield && def.slots.includes("weapon") && def.weaponType && !TWO_HANDED_WEAPON_TYPES.has(def.weaponType)) {
          return true;
        }
        return false;
      };

      const curWeaponDef = currentBySlot.get("weapon")?.def;
      const wearingTwoHanded = Boolean(curWeaponDef?.category === "equipment" && curWeaponDef.weaponType && TWO_HANDED_WEAPON_TYPES.has(curWeaponDef.weaponType));
      const curWeaponMatchesSkill = !skillReqWeapons || !curWeaponDef || (curWeaponDef.category === "equipment" && Boolean(curWeaponDef.weaponType && skillReqWeapons.has(curWeaponDef.weaponType)));
      const isSpiralPierce = options.mode === "skill" && options.skill === "LK_SPIRALPIERCE";

      const gearDrafts: DraftCandidate[] = [];
      for (const slot of targetSlots) {
        if (!withinBudget()) break;
        if (slot === "shield" && slotFilter === "all" && wearingTwoHanded) continue;
        const cur = currentBySlot.get(slot);
        const curCardSlotType = cur ? cardSlotTypeFor(slot, cur.def) : null;

        if (source === "owned") {
          const seen = new Set<string>();
          for (const st of snapshot.inventory) {
            if (!withinBudget()) break;
            const def = ITEMS.get(st.itemId);
            if (!def || def.category !== "equipment") continue;
            if (!(def.jobs === "all" || def.jobs.includes(job)) || baseLv < def.equipLevel) continue;
            if (!fitsSlot(def, slot)) continue;
            if (slot === "weapon" && skillReqWeapons && curWeaponMatchesSkill && (!def.weaponType || !skillReqWeapons.has(def.weaponType))) continue;
            const cards = (st.cards ?? []).filter((id): id is number => typeof id === "number" && id > 0);
            const refine = st.refine ?? 0;
            if (cur && cur.itemId === st.itemId && cur.refine === refine && JSON.stringify(cur.cards) === JSON.stringify(cards)) continue;
            const sig = `${st.itemId}:${refine}:${cards.join(",")}`;
            if (seen.has(sig)) continue;
            seen.add(sig);
            const fastDps = evalFastWithOverride(slot, { itemId: st.itemId, refine, cards });
            if (fastDps > fastBaselineDps * 0.99) {
              gearDrafts.push({
                kind: "gear",
                slot,
                slotName: SLOT_NAMES[slot],
                itemId: st.itemId,
                title: `${SLOT_NAMES[slot]}：${refine > 0 ? `+${refine} ` : ""}${def.name}`,
                subtitle: cards.length ? `背包現有（含 ${cards.map(id => ITEMS.get(id)?.name ?? `#${id}`).join("、")}）` : "背包現有裝備",
                detail: def.desc ?? "",
                applyPatch: { slot, override: { itemId: st.itemId, refine, cards } },
                fastDps,
              });
            }
          }
        } else {
          const candidates: { def: Extract<ReturnType<typeof getItem>, { category: "equipment" }>; score: number }[] = [];
          const seenNameSlots = new Set<string>();
          for (const def of ITEMS.values()) {
            if (def.category !== "equipment") continue;
            if (!isPqOpenItem(def.id)) continue;
            if (!(def.jobs === "all" || def.jobs.includes(job)) || baseLv < def.equipLevel) continue;
            if (!fitsSlot(def, slot)) continue;
            if (cur && cur.itemId === def.id) continue;
            if (slot === "weapon" && skillReqWeapons && curWeaponMatchesSkill && (!def.weaponType || !skillReqWeapons.has(def.weaponType))) continue;
            const dupKey = `${def.name}|${def.cardSlots ?? 0}|${def.atk ?? 0}`;
            if (seenNameSlots.has(dupKey)) continue;
            seenNameSlots.add(dupKey);

            let sc = offensiveRelevanceScore(def.bonuses as Record<string, unknown> | undefined, monster, relCtx);
            if (slot === "weapon" || (slot === "shield" && def.weaponType)) {
              if (isMagic) {
                sc += (def.weaponLevel ?? 1) * 8 + (def.cardSlots ?? 0) * 6;
              } else {
                sc += (def.atk ?? 0) * 0.5 + (def.weaponLevel ?? 1) * 6 + (def.cardSlots ?? 0) * 14;
                if (isSpiralPierce) sc += (def.weight ?? 0) * 0.25;
              }
            } else {
              sc += (def.cardSlots ?? 0) * 5;
            }
            if (hasComboWithWorn(def.id)) sc += 18;
            if (sc > 0) candidates.push({ def, score: sc });
          }
          candidates.sort((a, b) => b.score - a.score);
          const perSlotCap = Math.max(4, Math.round((slotFilter === "all" ? (slot === "weapon" ? 18 : 8) : 28) * breadthFactor));
          for (const { def } of candidates.slice(0, perSlotCap)) {
            if (!withinBudget()) break;
            const targetRefine = refineForNewGear >= 0 ? refineForNewGear : (cur ? cur.refine : 7);
            const refine = def.refineable ? targetRefine : 0;
            const sameCardSlot = cur && curCardSlotType === cardSlotTypeFor(slot, def);
            const carriedCards = sameCardSlot ? cur.cards.slice(0, def.cardSlots ?? 0) : [];
            const fastDps = evalFastWithOverride(slot, { itemId: def.id, refine, cards: carriedCards });
            const extraEmptySockets = Math.max(0, (def.cardSlots ?? 0) - carriedCards.length);
            const socketGrace = totalSteps > 1 && extraEmptySockets > 0 ? 1 + Math.min(0.18, extraEmptySockets * 0.06) : 1;
            if (fastDps * socketGrace > fastBaselineDps * 0.985) {
              const refNote = def.refineable && cur && refine !== cur.refine ? ` · 以 +${refine} 試算（原 +${cur.refine}）` : "";
              gearDrafts.push({
                kind: "gear",
                slot,
                slotName: SLOT_NAMES[slot],
                itemId: def.id,
                title: `${SLOT_NAMES[slot]}：${refine > 0 ? `+${refine} ` : ""}${def.name}${def.cardSlots ? ` [${def.cardSlots}]` : ""}`,
                subtitle: (carriedCards.length
                  ? `替換 ${cur!.def.name}（沿用 ${carriedCards.length} 張卡）`
                  : (cur ? `替換 ${cur.def.name}` : "空部位穿戴")) + refNote,
                detail: def.desc ?? "",
                applyPatch: { slot, override: { itemId: def.id, refine, cards: carriedCards } },
                fastDps,
                rankScore: fastDps * socketGrace,
              });
            }
          }
        }
      }
      const gearFinalistCap = Math.max(6, Math.round((slotFilter === "all" ? 16 : Math.min(20, outLimit + 6)) * breadthFactor));
      const gearFinalists = selectFinalists(gearDrafts, gearFinalistCap, 3);
      gearRecommendations = verifyFinalists(gearFinalists, outLimit, 3);
    }

    return { ammoRecommendations, cardRecommendations, gearRecommendations };
  };

  // Step 1 evaluation
  const step1Budget = totalSteps === 1 ? maxEvaluations : Math.max(30, Math.round(maxEvaluations * (totalSteps === 2 ? 0.55 : 0.42)));
  const step1 = evaluateSingleStepFrom(baseScenario, baselineDps, 1, step1Budget, topN);

  // Optional Multi-Step Beam Search (steps 2..N)
  let multiStepPlan: MultiStepPlanStep[] = [];
  if (totalSteps > 1) {
    const allStep1 = [...step1.ammoRecommendations, ...step1.cardRecommendations, ...step1.gearRecommendations]
      .sort((a, b) => b.deltaDps - a.deltaDps);
    if (allStep1.length > 0) {
      type BeamNode = { scenario: Scenario; dps: number; plan: MultiStepPlanStep[] };
      const beamWidth = totalSteps >= 4 ? 1 : 2;
      let beam: BeamNode[] = allStep1.slice(0, beamWidth).map(rec => ({
        scenario: applyPatchToScenario(baseScenario, rec.applyPatch),
        dps: rec.dps,
        plan: [{
          ...rec,
          step: 1,
          stepDeltaDps: rec.deltaDps,
          stepDeltaPct: rec.deltaPct,
        }],
      }));

      for (let st = 2; st <= totalSteps; st++) {
        const remSteps = totalSteps - st + 1;
        const remBudget = Math.max(12, maxEvaluations - evaluatedCount);
        const perBranchBudget = Math.max(12, Math.floor(remBudget / (remSteps * beam.length)));
        reportProgress(st, `規劃第 ${st}/${totalSteps} 步連裝`, true);
        const nextBeam: BeamNode[] = [];
        for (const node of beam) {
          const sub = evaluateSingleStepFrom(node.scenario, node.dps, st, perBranchBudget, 4);
          const merged = [...sub.ammoRecommendations, ...sub.cardRecommendations, ...sub.gearRecommendations]
            .sort((a, b) => b.deltaDps - a.deltaDps);
          if (!merged.length) {
            nextBeam.push(node);
            continue;
          }
          for (const pick of merged.slice(0, beamWidth)) {
            const totalDelta = pick.dps - baselineDps;
            const totalPct = baselineDps > 0 ? (totalDelta / baselineDps) * 100 : (pick.dps > 0 ? 100 : 0);
            nextBeam.push({
              scenario: applyPatchToScenario(node.scenario, pick.applyPatch),
              dps: pick.dps,
              plan: [
                ...node.plan,
                {
                  ...pick,
                  step: st,
                  deltaDps: totalDelta,
                  deltaPct: totalPct,
                  stepDeltaDps: pick.deltaDps,
                  stepDeltaPct: pick.deltaPct,
                },
              ],
            });
          }
        }
        nextBeam.sort((a, b) => b.dps - a.dps);
        const seenSigs = new Set<string>();
        beam = [];
        for (const cand of nextBeam) {
          const sig = JSON.stringify({ o: cand.scenario.equipOverrides ?? {}, a: cand.scenario.ammoItemId ?? null });
          if (seenSigs.has(sig)) continue;
          seenSigs.add(sig);
          beam.push(cand);
          if (beam.length >= beamWidth) break;
        }
        if (!beam.length || evaluatedCount >= maxEvaluations + 20) break;
      }
      if (beam.length && beam[0].plan.length >= 1) {
        multiStepPlan = beam[0].plan;
      }
    }
  }

  return {
    monster: {
      id: monster.id,
      name: monster.name,
      lv: monster.lv,
      element: monster.element,
      elementLv: monster.elementLv,
      race: monster.race,
      size: monster.size,
      boss: !!monster.boss,
    },
    baselineDps,
    evaluatedCount,
    elapsedMs: Date.now() - t0,
    stepsRequested: totalSteps,
    trialsUsed: verifyTrials,
    budgetRequested: maxEvaluations,
    multiStepPlan,
    ammoRecommendations: step1.ammoRecommendations,
    cardRecommendations: step1.cardRecommendations,
    gearRecommendations: step1.gearRecommendations,
  };
}
