// SPDX-License-Identifier: GPL-3.0-only
import { createGameState, type GameState, type ActiveMonster } from "./src/game/sim/state";
import { attachPartyHooks, autoRuleStatus, derived, moveTime, nextEventTime, observeDamage, observeIncomingHit, processAt, weightPercent, type PartyHooks, type Ally, type IncomingHitSnapshot } from "./src/game/sim/engine";
import { TOWER, TOWER_TOP, towerStage, towerSegments, segmentOf, towerMonsterIds } from "./src/game/tower/data";
import { towerFloorsOf } from "./src/game/tower/floors";
import { towerSettingsFromIdle, towerEngineConfig, towerDefaultLootItems, type TowerMemberSettings } from "./src/game/tower/settings";
import { towerCopyFromIdle } from "./src/game/tower/carry";
import { QUIVER_OF } from "./src/game/data/quivers";
import { AVAILABLE } from "./src/game/content/available";
import { countStall, newStallCount, stallWhy, TOWER_STALL_TEXT, type TowerStallCount, type TowerStallWhy } from "./src/game/tower/stall";
import { defaultAutoConfig, type AutoConfig, type AutoSkill } from "./src/game/ai/config";
import { MONSTERS, type MonsterDef } from "./src/game/data/monsters";
import { INSTANCE_MONSTER_LIST } from "./src/game/data/instance";
import { MAPS, type MapDef } from "./src/game/data/maps";
import { ITEMS, registerItemDefs } from "./src/game/data/items";
import { SKILLS } from "./src/game/data/skills";
import { BUFFS, buffDisplayName } from "./src/game/data/buffs";
import { AILMENT_NAMES } from "./src/game/combat/ailments";
import { STATUS_NAMES, type MobStatusId } from "./src/game/combat/monsterStatus";
import { SLOT_NAMES } from "./src/game/items/equipment";
import { ATTACK_EFFECT_TYPES, canAttackWithSkill, PROC_SKILLS, SKILL_BUFFS, SKILL_EFFECTS, SUPPORT_SCOPE } from "./src/game/combat/skillEffects";
import { SONGS } from "./src/game/combat/songs";
import { PET_INTIMATE, petOf } from "./src/game/data/pets";
import { createRng } from "./src/game/core/rng";
import { NEVER } from "./src/game/config/gameplay";
import { addItem, countItem, inventoryWeightUnits, itemWeightUnits, removeItem, toWeightUnits } from "./src/game/items/inventory";
import { SP_REGEN_INTERVAL_MS } from "./src/game/character/stats";
import type { GameSnapshot } from "./src/game/view";
import type { EquipSlot } from "./src/game/core/types";

for (const mob of INSTANCE_MONSTER_LIST) {
  if (!MONSTERS.has(mob.id)) (MONSTERS as Map<number, MonsterDef>).set(mob.id, mob);
}

const MOB_SKILL_NAME_MAP = new Map<string, string>();
for (const mob of MONSTERS.values()) {
  for (const e of mob.skills ?? []) {
    if (e.skill && e.name && !MOB_SKILL_NAME_MAP.has(e.skill)) {
      MOB_SKILL_NAME_MAP.set(e.skill, e.name);
    }
  }
}

function towerSkillName(id: string, monsterId?: number): string {
  if (monsterId !== undefined) {
    const entry = MONSTERS.get(monsterId)?.skills?.find(e => e.skill === id && e.name);
    if (entry?.name) return entry.name;
  }
  return SKILLS.get(id)?.name ?? MOB_SKILL_NAME_MAP.get(id) ?? id;
}

const STALL_MS = 1_800_000;
const FLOOR_CAP_MS = 3_600_000;
const DOOR_REVIVE_WAIT_MS = 300_000;
const BLUE_GEM_ID = 717;
const YGG_LEAF_ID = 610;
const RESURRECT_SP_COST = 60;
const RESURRECT_HP_PCT = [10, 30, 50, 80] as const;
const SEGMENT_CHECKPOINT_FLOORS = new Set([26, 51, 76, 96, 100, 101]);

const HEAD_SLOTS: readonly EquipSlot[] = ["headTop", "headMid", "headLow"];
const TWO_HANDED_WEAPON_TYPES = new Set([
  "2hSword", "2hSpear", "2hAxe", "2hMace", "2hStaff", "bow", "katar",
  "revolver", "rifle", "shotgun", "gatling", "grenade", "huuma",
]);
const TOWER_AMMO_WEAPONS = new Set([
  "bow", "instrument", "whip", "revolver", "rifle", "shotgun", "gatling", "grenade",
]);

const PURE_SUPPORT_JOBS = new Set([
  "acolyte", "priest", "high_priest", "bard", "clown", "dancer", "gypsy",
]);

const AUTO_BUFF_PRIORITY: readonly string[] = [
  "AL_BLESSING",
  "AL_INCAGI",
  "HP_ASSUMPTIO",
  "PR_KYRIE",
  "PR_MAGNIFICAT",
  "PR_IMPOSITIO",
  "PR_GLORIA",
  "PR_SUFFRAGIUM",
  "CR_DEVOTION",
  "CR_AUTOGUARD",
  "CR_DEFENDER",
  "CR_REFLECTSHIELD",
  "KN_TWOHANDQUICKEN",
  "LK_CONCENTRATION",
  "LK_AURABLADE",
  "LK_PARRYING",
  "BS_ADRENALINE",
  "BS_WEAPONPERFECT",
  "WS_OVERTHRUSTMAX",
  "BS_OVERTHRUST",
  "BS_MAXIMIZE",
  "WS_CARTBOOST",
  "WS_MELTDOWN",
  "AC_CONCENTRATION",
  "SN_SIGHT",
  "SN_WINDWALK",
  "ASC_EDP",
  "MG_ENERGYCOAT",
  "HW_MAGICPOWER",
  "CH_SOULCOLLECT",
  "MO_CALLSPIRITS",
  "MO_EXPLOSIONSPIRITS",
  "MO_STEELBODY",
  "PF_DOUBLECASTING",
  "SM_ENDURE",
];

const AUTO_SONG_PRIORITY: readonly string[] = [
  "BA_POEMBRAGI",
  "DC_SERVICEFORYOU",
  "BA_APPLEIDUN",
  "DC_FORTUNEKISS",
  "BA_WHISTLE",
  "BA_ASSASSINCROSS",
  "DC_HUMMING",
];

const AUTO_ATTACK_PRIORITY: readonly string[] = [
  "WS_CARTTERMINATION",
  "CR_ACIDDEMONSTRATION",
  "SN_SHARPSHOOTING",
  "AC_DOUBLE",
  "LK_SPIRALPIERCE",
  "KN_BOWLINGBASH",
  "KN_PIERCE",
  "AS_SONICBLOW",
  "ASC_BREAKER",
  "ASC_METEORASSAULT",
  "WZ_STORMGUST",
  "WZ_VERMILION",
  "WZ_METEOR",
  "HW_NAPALMVULCAN",
  "WZ_JUPITEL",
  "PA_SHIELDCHAIN",
  "CR_HOLYCROSS",
  "CR_GRANDCROSS",
  "CR_SHIELDBOOMERANG",
  "MO_FINGEROFFENSIVE",
  "CH_PALMSTRIKE",
  "RG_BACKSTAP",
  "MC_MAMMONITE",
  "MC_CARTREVOLUTION",
  "CG_ARROWVULCAN",
  "BA_MUSICALSTRIKE",
  "DC_THROWARROW",
  "SM_BASH",
  "MG_COLDBOLT",
  "MG_FIREBOLT",
  "MG_LIGHTNINGBOLT",
  "AL_HOLYLIGHT",
];

const MONK_COMBO_CHAIN = ["MO_CHAINCOMBO", "MO_COMBOFINISH", "CH_TIGERFIST", "CH_CHAINCRUSH"] as const;
const SPHERE_ATTACK_SKILLS = new Set([
  "MO_FINGEROFFENSIVE", "MO_INVESTIGATE", "MO_COMBOFINISH",
  "CH_TIGERFIST", "CH_CHAINCRUSH", "MO_EXTREMITYFIST", "CH_PALMSTRIKE",
]);
const EXPLOSION_ATTACK_SKILLS = new Set(["MO_EXTREMITYFIST", "CH_PALMSTRIKE"]);
const HIDING_ATTACK_SKILLS = new Set(["AS_GRIMTOOTH", "RG_RAID"]);

export type TowerEquipOverride = { itemId: number | null; refine?: number; cards?: number[] };

export interface TowerMemberSupplies {
  hpPotionId?: number;
  hpPotionQty?: number;
  hpBelow?: number;
  spPotionId?: number;
  spPotionQty?: number;
  spBelow?: number;
  blueGemQty?: number;
  yggLeafQty?: number;
  ammoQty?: number;
  autoResurrect?: boolean;
  bossFirst?: boolean;
  partyAssist?: boolean;
  partySupport?: boolean;
  skillOnly?: boolean;
}

export interface TowerMemberInput {
  id: string;
  name?: string;
  snapshot: GameSnapshot;
  scenario?: {
    ammoItemId?: number;
    equipOverrides?: Partial<Record<EquipSlot, TowerEquipOverride>>;
    simOverrides?: Record<string, unknown>;
  };
  towerSettings?: TowerMemberSettings | null;
  mode?: "auto" | "tower" | "idle";
  mainSkill?: { skill: string; lv: number } | null;
  supplies?: TowerMemberSupplies;
}

export type TowerLogKind = "system" | "player" | "monster" | "incoming" | "heal" | "buff" | "death" | "equip";

export interface TowerLogEntry {
  seq?: number;
  step: number;
  atMs: number;
  actor?: string;
  kind: TowerLogKind;
  key?: boolean;
  text: string;
  hp?: number;
  sp?: number;
}

export interface TowerSimOptions {
  startFloor?: number;
  endFloor?: number;
  trials?: number;
  seed?: number;
  minAlive?: number;
  fullRecoveryOnStart?: boolean;
  infiniteSupplies?: boolean;
  refillEveryNFloors?: number;
  floor100Thorns?: boolean;
  logMode?: "standard" | "full" | "compact";
}

export interface TowerProgress {
  trial: number;
  trials: number;
  floor: number;
  endFloor: number;
  wave?: number;
  stageLabel: string;
}

export interface TowerDeathEvent {
  memberId: string;
  memberName: string;
  monsterId: number | null;
  monsterName: string;
  skill?: string;
  damage?: number;
  atMs: number;
  step?: number;
  hpBefore?: number;
  spBefore?: number;
  maxHp?: number;
  overkill?: number;
  attackType?: string;
  element?: string;
  armorElement?: string;
  protections?: string[];
  ailments?: string[];
  protectionNote?: string;
}

export interface TowerReviveEvent {
  memberId: string;
  memberName: string;
  method: "combat-resurrection" | "door-resurrection" | "door-leaf" | "segment-reset" | "unrevived";
  byName?: string;
  atMs?: number;
  step?: number;
  hpAfter?: number;
  spAfter?: number;
  maxHp?: number;
  maxSp?: number;
  nextDeathAfterSec?: number | null;
  survivedFloor?: boolean;
}

export interface TowerBossSwitch {
  atMs: number;
  step: number;
  monsterId: number;
  monsterName: string;
  monsterUid: number;
  from: string | null;
  to: string | null;
  reason: string;
}

export interface TowerKeySkillAudit {
  skill: string;
  skillName: string;
  castOk: number;
  castNoEffect: number;
  noSp: number;
  noCatalyst: number;
  busyOrCd: number;
  condNotMet: number;
  noValidTarget: number;
  preempted: number;
  preemptedBy: Record<string, number>;
}

export interface TowerMobSpeciesReport {
  monsterId: number;
  name: string;
  isBoss: boolean;
  killed: number;
  total: number;
  firstEngageMs: number | null;
  lastKillMs: number | null;
  activeCombatMs: number;
  effectiveDamage: number;
  hits: number;
  misses: number;
  immunes: number;
  guards: number;
  arrowsUsed: Record<string, number>;
}

export interface TowerFloorTimeBreakdown {
  combatMs: number;
  searchMoveMs: number;
  waitSitMs: number;
  otherMs: number;
}

export interface TowerFloorReport {
  floor: number;
  segmentFrom: number;
  segmentTo: number;
  isBossFloor: boolean;
  bossNames: string[];
  mobTotal: number;
  status: "cleared" | "wipe" | "stuck" | "floorCap" | "retreat";
  elapsedMs: number;
  damageDealt: number;
  damageTaken: number;
  healingDone: number;
  deaths: TowerDeathEvent[];
  revives: TowerReviveEvent[];
  bossSwitches?: TowerBossSwitch[];
  mobBreakdown?: TowerMobSpeciesReport[];
  hitStats?: {
    hits: number;
    misses: number;
    guards: number;
    immunes: number;
    effectiveDamage: number;
  };
  timeBreakdown?: TowerFloorTimeBreakdown;
  keySkillAudits?: { memberName: string; skills: TowerKeySkillAudit[] }[];
  stallWhy?: TowerStallWhy[];
  stallReasons?: string[];
  stallCounts?: TowerStallCount;
  remainingMobs?: { monsterId: number; name: string; count: number; hpPct?: number }[];
  aliveAfter: number;
  steps: number;
  logTotal: number;
  logs: TowerLogEntry[];
  deathWindowLogs?: TowerLogEntry[];
}

export interface TowerSupplyLedgerEntry {
  itemId: number;
  name: string;
  startQty: number;
  autoRefillQty: number;
  usedQty: number;
  endQty: number;
  depleted: boolean;
  firstDepletedFloor?: number;
  firstDepletedAtMs?: number;
}

interface TowerPerformanceAudit {
  skill: string;
  name: string;
  entryStatus: string | null;
  starts: number;
}

export interface TowerMemberReport {
  id: string;
  name: string;
  rawName?: string;
  slotIndex?: number;
  job: string;
  baseLv: number;
  jobLv: number;
  mode: "auto" | "tower" | "idle";
  maxHp: number;
  maxSp: number;
  baseStats: { str: number; agi: number; vit: number; int: number; dex: number; luk: number };
  combatStats: {
    atk: number;
    matkMin: number;
    matkMax: number;
    hit: number;
    flee: number;
    crit: number;
    aspd: number;
    hardDef: number;
    softDef: number;
    hardMdef: number;
    softMdef: number;
    attackElement: string;
    armorElement: string;
  };
  equipment: {
    slot: string;
    slotName: string;
    itemId: number;
    name: string;
    refine: number;
    cards: string[];
    qty?: number;
  }[];
  damageDealt: number;
  dps: number;
  damageShare: number;
  damageTaken: number;
  healingDone: number;
  kills: number;
  deaths: number;
  revivesGiven: number;
  consumablesUsed: { itemId: number; name: string; qty: number }[];
  supplyAudit: { itemId: number; name: string; startQty: number; endQty: number; usedQty: number; depleted: boolean }[];
  supplyLedger: TowerSupplyLedgerEntry[];
  keySkillAudit?: TowerKeySkillAudit[];
  performanceAudit?: TowerPerformanceAudit[];
  sharpNoSpCombatPct?: number | null;
  sharpCombatMs?: number;
  sharpNoSpMs?: number;
  effectiveSettings: TowerMemberSettings;
  resolvedNames: {
    skills: Record<string, string>;
    items: Record<number, string>;
    monsters: Record<number, string>;
    uids?: Record<number, string>;
  };
  endingHp: number;
  endingSp: number;
  aliveAtEnd: boolean;
  startWeightPercent: number;
}

export interface TowerTrialResult {
  trial: number;
  seed: number;
  outcome: "cleared" | "wipe" | "stuck" | "floorCap" | "retreat";
  startFloor: number;
  endFloor: number;
  highestClearedFloor: number;
  stoppedAtFloor: number | null;
  totalElapsedMs: number;
  totalSteps: number;
  totalDeaths: number;
  floors: TowerFloorReport[];
  members: TowerMemberReport[];
  stopReasonText: string;
}

function monsterSummary(id: number, count: number, bossFlag?: boolean, mvpFlag?: boolean) {
  const def = MONSTERS.get(id);
  return {
    id,
    name: def?.name ?? `#${id}`,
    count,
    lv: def?.lv ?? 1,
    hp: def?.hp ?? 0,
    element: def?.element ?? "neutral",
    elementLv: def?.elementLv ?? 1,
    race: def?.race ?? "formless",
    size: def?.size ?? "medium",
    boss: Boolean(bossFlag || def?.boss),
    mvp: Boolean(mvpFlag || def?.mvp),
  };
}

export function towerCatalog() {
  const floors = [];
  for (let f = 1; f <= TOWER_TOP; f++) {
    const seg = segmentOf(f);
    if (f <= 98) {
      const def = TOWER.floors[f - 1];
      const mobs = def.mobs.map(m => monsterSummary(m.id, m.count, m.boss, m.mvp));
      const bosses = mobs.filter(m => m.boss || m.mvp);
      floors.push({
        floor: f,
        segment: seg,
        scene: def.map,
        isBossFloor: bosses.length > 0,
        bossNames: bosses.map(b => b.name),
        totalCount: mobs.reduce((s, m) => s + m.count, 0),
        mobs,
      });
    } else if (f === 99) {
      const pool = TOWER.floor99Random.options.map(m => monsterSummary(m.id, m.count, true, false));
      floors.push({
        floor: 99,
        segment: seg,
        scene: TOWER.floors[98].map,
        isBossFloor: true,
        bossNames: [`隨機精英 ×${TOWER.floor99Random.draws}`],
        totalCount: TOWER.floor99Random.draws,
        mobs: pool,
        randomDraws: TOWER.floor99Random.draws,
      });
    } else if (f === 100) {
      const mobs = TOWER.floor100.required.map(m => monsterSummary(m.id, m.count, true, true));
      floors.push({
        floor: 100,
        segment: seg,
        scene: TOWER.floor100.map,
        isBossFloor: true,
        bossNames: mobs.map(m => m.name),
        totalCount: mobs.reduce((s, m) => s + m.count, 0),
        mobs,
      });
    } else {
      const waves = TOWER.floor101.waves.map((w, idx) => ({
        wave: idx + 1,
        delayMs: w.delayMs,
        mobs: w.mobs.map(m => monsterSummary(m.id, m.count, m.boss, m.mvp)),
      }));
      const flat = waves.flatMap(w => w.mobs);
      const bosses = flat.filter(m => m.boss || m.mvp);
      floors.push({
        floor: 101,
        segment: seg,
        scene: TOWER.floor101.map,
        isBossFloor: true,
        bossNames: bosses.map(b => b.name),
        totalCount: flat.reduce((s, m) => s + m.count, 0),
        mobs: flat,
        waves,
      });
    }
  }

  const pickItem = (id: number) => {
    const def = ITEMS.get(id);
    return def ? { id: def.id, name: def.name, weight: def.weight } : null;
  };
  const sortWithPriority = (ids: number[], preferred: number[]) => {
    const prefIdx = new Map(preferred.map((id, idx) => [id, idx]));
    return [...new Set(ids)]
      .map(pickItem)
      .filter((x): x is { id: number; name: string; weight: number } => Boolean(x))
      .sort((a, b) => {
        const pa = prefIdx.has(a.id) ? prefIdx.get(a.id)! : 9999;
        const pb = prefIdx.has(b.id) ? prefIdx.get(b.id)! : 9999;
        return pa - pb || a.name.localeCompare(b.name, "zh-TW");
      });
  };
  const allItems = [...ITEMS.values()];
  const hpIds = allItems
    .filter(i => i.category === "consumable" && (i.effect.healHp || i.effect.healHpPercent || i.effect.castSkill?.skill === "AL_HEAL") && AVAILABLE.items.has(i.id))
    .map(i => i.id);
  const spIds = allItems
    .filter(i => i.category === "consumable" && (i.effect.healSp || i.effect.healSpPercent) && AVAILABLE.items.has(i.id))
    .map(i => i.id);
  const buffIds = allItems
    .filter(i => i.category === "consumable" && i.effect.buff && AVAILABLE.items.has(i.id))
    .map(i => i.id);
  const cureIds = allItems
    .filter(i => i.category === "consumable" && Boolean(i.effect.cure?.length) && AVAILABLE.items.has(i.id))
    .map(i => i.id);
  const arrowIds = allItems
    .filter(i => i.category === "ammo" && AVAILABLE.items.has(i.id))
    .map(i => i.id);
  const quivers = [...QUIVER_OF.entries()]
    .map(([arrowId, quiverId]) => {
      const a = ITEMS.get(arrowId);
      const q = ITEMS.get(quiverId);
      return a && q ? { arrowId, arrowName: a.name, quiverId, quiverName: q.name } : null;
    })
    .filter((x): x is { arrowId: number; arrowName: string; quiverId: number; quiverName: string } => Boolean(x));

  const RANGES: [number, number][] = [[1, 25], [26, 50], [51, 75], [76, 99], [100, 100], [101, 101]];
  const rangeLabel = ([a, b]: [number, number]) => (a === b ? `第 ${a} 樓` : `第 ${a}–${b} 樓`);
  const tMonsterIds = towerMonsterIds().filter(id => MONSTERS.has(id) && towerFloorsOf(id).length > 0);
  const monsterGroups = RANGES.map(([a, b]) => ({
    label: rangeLabel([a, b]),
    monsters: tMonsterIds
      .filter(id => { const f = towerFloorsOf(id)[0]; return f >= a && f <= b; })
      .map(id => {
        const m = MONSTERS.get(id)!;
        return { id, name: m.name, lv: m.lv, boss: Boolean(m.boss), floors: towerFloorsOf(id) };
      })
      .sort((x, y) => x.floors[0] - y.floors[0] || x.lv - y.lv),
  })).filter(g => g.monsters.length > 0);

  const floorOptions = {
    groups: RANGES.map(r => ({ label: rangeLabel(r), range: r })),
    bosses: [
      ...TOWER.floors.flatMap(f => {
        const b = f.mobs.filter(m => m.boss || m.mvp);
        return b.length ? [{ floor: f.floor, label: `第 ${f.floor} 樓（${b.map(m => MONSTERS.get(m.id)?.name ?? `#${m.id}`).join("、")}）` }] : [];
      }),
      { floor: 100, label: `第 100 樓（${TOWER.floor100.required.map(m => MONSTERS.get(m.id)?.name ?? `#${m.id}`).join("、")}）` },
      { floor: 101, label: "第 101 樓（夜勝魔／泉水）" },
    ],
  };

  const skillPurposes: Record<string, "attack" | "buff" | "heal" | "escape"> = {};
  for (const [id, eff] of Object.entries(SKILL_EFFECTS)) {
    if (PROC_SKILLS.includes(id)) continue;
    const t = eff?.type;
    if (t && ATTACK_EFFECT_TYPES.includes(t)) skillPurposes[id] = "attack";
    else if (t === "heal" || t === "cure" || t === "resurrect") skillPurposes[id] = "heal";
    else if (t === "buff" || t === "place" || t === "reveal" || t === "craftArrow" || t === "craftPotion" || t === "summon" || t === "homun" || t === "song" || t === "adapt" || t === "encore") skillPurposes[id] = "buff";
    else if (t === "teleport" || t === "hide") skillPurposes[id] = "escape";
  }

  const songs: Record<string, { ensemble: boolean; enemy: boolean; performers: boolean }> = {};
  for (const [id, s] of Object.entries(SONGS)) {
    songs[id] = {
      ensemble: Boolean(s.ensemble),
      enemy: Boolean(s.enemy),
      performers: Boolean(s.performers),
    };
  }

  const statusLabels: Record<string, string> = {};
  const labelForStatus = (id: string): string => {
    const nm = (AILMENT_NAMES as Record<string, string>)[id]
      ?? (STATUS_NAMES as Record<string, string>)[id]
      ?? SKILLS.get(id)?.name
      ?? BUFFS[id]?.name
      ?? buffDisplayName(id)
      ?? id;
    statusLabels[id] = nm;
    return nm;
  };

  const songIds = Object.keys(SONGS).filter(id => SKILLS.has(id));
  const skillBuffIds = Object.keys(SKILL_BUFFS).filter(id => SKILLS.has(id) && id !== "MO_CALLSPIRITS");
  const itemBuffIds = Object.keys(BUFFS);
  const ailmentIds = Object.keys(AILMENT_NAMES);
  const mobStatusIds = Object.keys(STATUS_NAMES);

  const allyStatusIds = [...new Set([...songIds, ...skillBuffIds, ...itemBuffIds])];
  const selfStatusIds = [...new Set(["CR_DEVOTION", ...allyStatusIds, ...ailmentIds])];
  const groupOfStatus = (id: string): "song" | "skill" | "buff" | "ailment" => {
    if (id in SONGS) return "song";
    if (id in AILMENT_NAMES) return "ailment";
    if (id in SKILL_BUFFS || id === "CR_DEVOTION" || SKILLS.has(id)) return "skill";
    return "buff";
  };

  const allyStatuses = allyStatusIds.map(id => ({ id, name: labelForStatus(id), group: groupOfStatus(id) }));
  const selfStatuses = selfStatusIds.map(id => ({ id, name: labelForStatus(id), group: groupOfStatus(id) }));
  const mobStatuses = mobStatusIds.map(id => ({ id, name: labelForStatus(id) }));

  return {
    engineVersion: "7504a3159-rec35",
    topFloor: TOWER_TOP,
    segments: towerSegments(),
    stallMs: STALL_MS,
    floorCapMs: FLOOR_CAP_MS,
    doorDelayMs: TOWER.doorDelayMs,
    floors,
    monsterGroups,
    floorOptions,
    hpPotions: sortWithPriority(hpIds, [547, 504, 522, 608, 607, 503, 502, 501]),
    spPotions: sortWithPriority(spIds, [505, 526, 608, 607, 522]),
    buffPotions: sortWithPriority(buffIds, [645, 656, 657, 12118, 12119, 12120, 12121]),
    cureItems: sortWithPriority(cureIds, [506, 525, 526, 523]),
    arrows: sortWithPriority(arrowIds, [1751, 1752, 1754, 1755, 1756, 1757, 1765, 1767, 1753, 1750]),
    quivers,
    defaultLootItems: towerDefaultLootItems(),
    supportScope: SUPPORT_SCOPE,
    skillPurposes,
    songs,
    statusOptions: {
      allyStatuses,
      selfStatuses,
      mobStatuses,
      statusLabels,
    },
    blueGemId: BLUE_GEM_ID,
    yggLeafId: YGG_LEAF_ID,
  };
}

function applyEquipOverridesForTower(
  state: GameState,
  snapshot: GameSnapshot,
  overrides?: Partial<Record<EquipSlot, TowerEquipOverride>>,
) {
  if (!overrides) return;
  const stackByUid = new Map(snapshot.inventory.map(item => [item.uid, item]));
  for (const [rawSlot, patch] of Object.entries(overrides)) {
    if (!patch) continue;
    const slot = rawSlot as EquipSlot;
    if (patch.itemId === null) {
      delete state.equipment[slot];
      continue;
    }
    const def = ITEMS.get(patch.itemId);
    if (!def || def.category !== "equipment") continue;
    if (HEAD_SLOTS.includes(slot)) {
      for (const other of HEAD_SLOTS) {
        if (other === slot) continue;
        const otherUid = state.equipment[other];
        if (otherUid === undefined) continue;
        const otherStack = state.inventory.items.find(item => item.uid === otherUid);
        const otherDef = otherStack ? ITEMS.get(otherStack.itemId) : undefined;
        if (otherDef?.category === "equipment" && otherDef.slots.some(s => def.slots.includes(s))) {
          delete state.equipment[other];
        }
      }
    }
    if (slot === "weapon" && def.weaponType && TWO_HANDED_WEAPON_TYPES.has(def.weaponType)) {
      delete state.equipment.shield;
    }
    if (slot === "shield" && state.equipment.weapon !== undefined) {
      const wStack = state.inventory.items.find(item => item.uid === state.equipment.weapon);
      const wDef = wStack ? ITEMS.get(wStack.itemId) : undefined;
      if (wDef?.category === "equipment" && wDef.weaponType && TWO_HANDED_WEAPON_TYPES.has(wDef.weaponType)) {
        delete state.equipment.weapon;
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
      ...(refine > 0 ? { refine } : {}),
      ...(cards.length > 0 ? { cards } : {}),
      ...(forged ? { forged } : {}),
    });
    state.equipment[slot] = uid;
  }
}

function ensureInventoryItemWithinWeight(state: GameState, itemId: number, targetQty: number, maxWeightPct = 88) {
  if (!Number.isFinite(targetQty) || targetQty <= 0) return;
  if (!ITEMS.has(itemId)) return;
  const have = countItem(state.inventory, itemId);
  const need = Math.floor(targetQty) - have;
  if (need <= 0) return;
  const d = derived(state);
  const maxUnits = Math.floor((toWeightUnits(d.weightMax) * maxWeightPct) / 100);
  const usedUnits = inventoryWeightUnits(state.inventory);
  const roomUnits = Math.max(0, maxUnits - usedUnits);
  const unit = itemWeightUnits(itemId, 1);
  const fitQty = unit > 0 ? Math.floor(roomUnits / unit) : need;
  const toAdd = Math.min(need, fitQty);
  if (toAdd > 0) {
    addItem(state.inventory, itemId, toAdd);
  }
}

function buildAutoTowerSettings(
  state: GameState,
  member: TowerMemberInput,
  partySize: number,
): TowerMemberSettings {
  const learned: Record<string, number> = { ...(state.character.skills ?? {}) };
  const copy = state.character.plagiarized;
  if (copy && copy.skill && copy.lv > 0) {
    learned[copy.skill] = Math.max(learned[copy.skill] ?? 0, Math.min(copy.lv, learned.RG_PLAGIARISM ?? 0));
  }
  const sup = member.supplies ?? {};
  const isSupportJob = PURE_SUPPORT_JOBS.has(state.character.job);
  const skills: AutoSkill[] = [];
  const added = new Set<string>();
  const pushRule = (rule: AutoSkill) => {
    const key = `${rule.use}:${rule.skill}`;
    if (added.has(key) || !SKILLS.has(rule.skill) || rule.lv <= 0) return;
    added.add(key);
    skills.push(rule);
  };

  // 1. Mid-combat Resurrection for Priests
  if (sup.autoResurrect !== false && (learned.ALL_RESURRECTION ?? 0) > 0) {
    pushRule({ skill: "ALL_RESURRECTION", lv: learned.ALL_RESURRECTION, use: "heal", percent: 0 });
  }

  // 2. Healing skills
  if ((learned.AL_HEAL ?? 0) > 0) {
    pushRule({ skill: "AL_HEAL", lv: learned.AL_HEAL, use: "heal", percent: 75 });
  }
  if ((learned.PR_SANCTUARY ?? 0) > 0) {
    pushRule({ skill: "PR_SANCTUARY", lv: learned.PR_SANCTUARY, use: "heal", percent: 60 });
  }
  if ((learned.CR_SLIMPITCHER ?? 0) > 0) {
    pushRule({ skill: "CR_SLIMPITCHER", lv: learned.CR_SLIMPITCHER, use: "heal", percent: 70 });
  }

  // 3. Buffs & songs
  const hasAssumptio = (learned.HP_ASSUMPTIO ?? 0) > 0;
  for (const buffId of AUTO_BUFF_PRIORITY) {
    const lv = learned[buffId] ?? 0;
    if (lv <= 0) continue;
    if (buffId === "PR_KYRIE" && hasAssumptio) continue;
    if (buffId === "BS_OVERTHRUST" && (learned.WS_OVERTHRUSTMAX ?? 0) > 0) continue;
    if (buffId === "MO_CALLSPIRITS" && (learned.CH_SOULCOLLECT ?? 0) > 0) continue;
    pushRule({ skill: buffId, lv, use: "buff", percent: 0 });
  }
  for (const songId of AUTO_SONG_PRIORITY) {
    const lv = learned[songId] ?? 0;
    if (lv > 0) {
      pushRule({ skill: songId, lv, use: "buff", percent: 0 });
      break;
    }
  }

  // 4. Attack skill(s)
  const chosenMain = member.mainSkill && member.mainSkill.skill && member.mainSkill.skill !== "__normal__"
    ? member.mainSkill
    : null;
  const allowAutoAttack = !isSupportJob || partySize === 1 || sup.partyAssist === true || Boolean(chosenMain);
  if (allowAutoAttack) {
    let atkSkill: { skill: string; lv: number } | null = null;
    if (chosenMain && (learned[chosenMain.skill] ?? 0) > 0 && canAttackWithSkill(chosenMain.skill)) {
      atkSkill = { skill: chosenMain.skill, lv: Math.min(chosenMain.lv, learned[chosenMain.skill]) };
    } else if (!member.mainSkill) {
      for (const id of AUTO_ATTACK_PRIORITY) {
        const lv = learned[id] ?? 0;
        if (lv > 0 && canAttackWithSkill(id)) {
          atkSkill = { skill: id, lv };
          break;
        }
      }
    }
    if (atkSkill) {
      const chain: { id: string; lv: number }[] = [];
      const comboIdx = MONK_COMBO_CHAIN.indexOf(atkSkill.skill as typeof MONK_COMBO_CHAIN[number]);
      if (comboIdx >= 0) {
        chain.push({ id: atkSkill.skill, lv: atkSkill.lv });
        for (let i = comboIdx - 1; i >= 0; i--) {
          const prevId = MONK_COMBO_CHAIN[i];
          if ((learned[prevId] ?? 0) > 0) chain.push({ id: prevId, lv: learned[prevId] });
        }
      } else {
        chain.push({ id: atkSkill.skill, lv: atkSkill.lv });
      }
      if (chain.some(c => EXPLOSION_ATTACK_SKILLS.has(c.id)) && (learned.MO_EXPLOSIONSPIRITS ?? 0) > 0) {
        pushRule({ skill: "MO_EXPLOSIONSPIRITS", lv: learned.MO_EXPLOSIONSPIRITS, use: "buff", percent: 0 });
      }
      if (chain.some(c => SPHERE_ATTACK_SKILLS.has(c.id))) {
        if ((learned.CH_SOULCOLLECT ?? 0) > 0) pushRule({ skill: "CH_SOULCOLLECT", lv: learned.CH_SOULCOLLECT, use: "buff", percent: 0 });
        else if ((learned.MO_CALLSPIRITS ?? 0) > 0) pushRule({ skill: "MO_CALLSPIRITS", lv: learned.MO_CALLSPIRITS, use: "buff", percent: 0 });
      }
      if (atkSkill.skill === "WS_CARTTERMINATION" && (learned.WS_CARTBOOST ?? 0) > 0) {
        pushRule({ skill: "WS_CARTBOOST", lv: learned.WS_CARTBOOST, use: "buff", percent: 0 });
      }
      if (HIDING_ATTACK_SKILLS.has(atkSkill.skill) && (learned.TF_HIDING ?? 0) > 0) {
        pushRule({ skill: "TF_HIDING", lv: learned.TF_HIDING, use: "buff", percent: 0 });
      }
      for (const c of chain) {
        pushRule({ skill: c.id, lv: c.lv, use: "attack", percent: 0 });
      }
    }
  }

  const base = defaultAutoConfig();
  const hpPotion = sup.hpPotionId && (sup.hpBelow ?? 0) > 0
    ? { enabled: true, belowPercent: Math.max(1, Math.min(99, Math.trunc(sup.hpBelow!))), items: [sup.hpPotionId] }
    : { ...base.hpPotion, enabled: false };
  const spPotion = sup.spPotionId && (sup.spBelow ?? 0) > 0
    ? { enabled: true, belowPercent: Math.max(1, Math.min(99, Math.trunc(sup.spBelow!))), items: [sup.spPotionId] }
    : { ...base.spPotion, enabled: false };

  const hasAttackSkill = skills.some(s => s.use === "attack");

  return {
    skills,
    skillOnly: sup.skillOnly ?? false,
    hpPotion,
    spPotion,
    buffPotion: { ...base.buffPotion, enabled: false },
    recovery: { ...base.recovery },
    sit: { ...base.sit, enabled: false },
    partyAssist: sup.partyAssist ?? (!isSupportJob || partySize === 1 || hasAttackSkill),
    partySupport: sup.partySupport ?? true,
    loot: { auto: false },
    targetFirst: [],
    bossFirst: sup.bossFirst ?? true,
    targetOrder: "arrival",
    fountain: { hpBelow: 100, spBelow: 100 },
  };
}

function materializeTowerEquipRules(state: GameState, settings: TowerMemberSettings) {
  if (!Array.isArray(settings.equipRules) || !settings.equipRules.length) return;
  type PortableSpec = { itemId: number; refine?: number; cards?: number[] };
  type PortableEquipRule = NonNullable<TowerMemberSettings["equipRules"]>[number] & {
    weaponItem?: PortableSpec;
    shieldItem?: PortableSpec;
    gearItems?: PortableSpec[];
  };
  const ensureEquipCopy = (spec: PortableSpec): number | undefined => {
    if (!spec || !Number.isInteger(spec.itemId)) return undefined;
    const def = ITEMS.get(spec.itemId);
    if (!def || def.category !== "equipment") return undefined;
    const refine = def.refineable ? Math.max(0, Math.min(10, Math.trunc(spec.refine ?? 0))) : 0;
    const cards = (spec.cards ?? []).filter(id => Number.isInteger(id) && ITEMS.get(id)?.category === "card").slice(0, def.cardSlots ?? 0);
    const existing = state.inventory.items.find(it =>
      it.itemId === spec.itemId &&
      (it.refine ?? 0) === refine &&
      JSON.stringify(it.cards ?? []) === JSON.stringify(cards),
    );
    if (existing) return existing.uid;
    const uid = state.inventory.nextUid++;
    state.inventory.items.push({
      uid,
      itemId: spec.itemId,
      qty: 1,
      ...(refine > 0 ? { refine } : {}),
      ...(cards.length > 0 ? { cards } : {}),
    });
    return uid;
  };

  settings.equipRules = (settings.equipRules as PortableEquipRule[]).map(rawRule => {
    const { weaponItem, shieldItem, gearItems, ...rule } = rawRule;
    const next = { ...rule };
    if (weaponItem && (next.weapon === undefined || !state.inventory.items.some(i => i.uid === next.weapon))) {
      const uid = ensureEquipCopy(weaponItem);
      if (uid !== undefined) next.weapon = uid;
    }
    if (shieldItem && (next.shield === undefined || !state.inventory.items.some(i => i.uid === next.shield))) {
      const uid = ensureEquipCopy(shieldItem);
      if (uid !== undefined) next.shield = uid;
    }
    if (Array.isArray(gearItems) && gearItems.length) {
      const uids: number[] = Array.isArray(next.gear) ? [...next.gear] : [];
      for (const spec of gearItems) {
        const uid = ensureEquipCopy(spec);
        if (uid !== undefined && !uids.includes(uid)) uids.push(uid);
      }
      if (uids.length) next.gear = uids;
    }
    if (next.ammoId !== undefined && ITEMS.get(next.ammoId)?.category === "ammo") {
      let st = next.ammo !== undefined ? state.inventory.items.find(i => i.uid === next.ammo && i.qty > 0) : undefined;
      if (!st) st = state.inventory.items.find(i => i.itemId === next.ammoId && i.qty > 0);
      if (!st) {
        ensureInventoryItemWithinWeight(state, next.ammoId, 500, 86);
        st = state.inventory.items.find(i => i.itemId === next.ammoId && i.qty > 0);
      }
      if (st) next.ammo = st.uid;
    }
    return next;
  });
}

export function copyTowerFromIdle(snapshot: GameSnapshot): { settings: TowerMemberSettings; notes: string[] } {
  registerItemDefs(snapshot.heldItems ?? []);
  const idleConfig: AutoConfig = {
    ...defaultAutoConfig(),
    ...(snapshot.config ? structuredClone(snapshot.config) : {}),
  };
  return towerCopyFromIdle(idleConfig, id => SKILLS.get(id)?.name ?? id);
}

export function suggestTowerSettings(snapshot: GameSnapshot, partySize = 4): TowerMemberSettings {
  registerItemDefs(snapshot.heldItems ?? []);
  const state = createGameState(snapshot.character.name || "隊員", 1, { exp: 0, drop: 0 });
  state.character = structuredClone(snapshot.character);
  const member: TowerMemberInput = {
    id: "preview",
    name: snapshot.character.name,
    snapshot,
    mode: "auto",
    supplies: {
      hpPotionId: 547,
      hpBelow: 55,
      spPotionId: 505,
      spBelow: 20,
      autoResurrect: true,
      bossFirst: true,
    },
  };
  return buildAutoTowerSettings(state, member, Math.max(1, partySize));
}

function resolveMemberTowerSettings(
  state: GameState,
  member: TowerMemberInput,
  idleConfig: AutoConfig,
  partySize: number,
): TowerMemberSettings {
  const sup = member.supplies ?? {};
  const mode = member.mode ?? (member.towerSettings ? "tower" : (idleConfig.skills?.length ? "idle" : "auto"));
  let settings: TowerMemberSettings;
  if (mode === "tower" && member.towerSettings) {
    const baseAuto = defaultAutoConfig();
    const raw = structuredClone(member.towerSettings) as Record<string, unknown>;
    const sitRaw = (raw.sit && typeof raw.sit === "object" ? raw.sit : {}) as Record<string, unknown>;
    const sitNorm = {
      enabled: Boolean(sitRaw.enabled),
      hpBelow: Number.isFinite(Number(sitRaw.hpBelow)) ? Number(sitRaw.hpBelow) : 40,
      spBelow: Number.isFinite(Number(sitRaw.spBelow)) ? Number(sitRaw.spBelow) : 20,
      hpUntil: Number.isFinite(Number(sitRaw.hpUntil)) ? Number(sitRaw.hpUntil)
        : Number.isFinite(Number(sitRaw.hpTo)) ? Number(sitRaw.hpTo) : 90,
      spUntil: Number.isFinite(Number(sitRaw.spUntil)) ? Number(sitRaw.spUntil)
        : Number.isFinite(Number(sitRaw.spTo)) ? Number(sitRaw.spTo) : 90,
      ...(sitRaw.cond && typeof sitRaw.cond === "object" ? { cond: sitRaw.cond } : {}),
    };
    const recRaw = (raw.recovery && typeof raw.recovery === "object" ? raw.recovery : {}) as Record<string, unknown>;
    const normPot = (p: unknown, fallback: AutoConfig["hpPotion"]) => {
      const o = (p && typeof p === "object" ? p : {}) as Record<string, unknown>;
      return {
        enabled: typeof o.enabled === "boolean" ? o.enabled : fallback.enabled,
        belowPercent: Number.isFinite(Number(o.belowPercent)) ? Number(o.belowPercent) : fallback.belowPercent,
        items: Array.isArray(o.items) ? o.items.map(Number).filter(n => Number.isFinite(n) && n > 0) : [...fallback.items],
        ...(o.cond && typeof o.cond === "object" ? { cond: o.cond } : {}),
      };
    };
    settings = {
      ...(raw as unknown as TowerMemberSettings),
      skills: Array.isArray(raw.skills) ? (raw.skills as AutoSkill[]) : [],
      skillOnly: Boolean(raw.skillOnly),
      hpPotion: normPot(raw.hpPotion, { ...baseAuto.hpPotion, enabled: false }),
      spPotion: normPot(raw.spPotion, { ...baseAuto.spPotion, enabled: false }),
      buffPotion: normPot(raw.buffPotion, { ...baseAuto.buffPotion, enabled: false }),
      cureItems: Array.isArray(raw.cureItems) ? raw.cureItems.map(Number).filter(n => Number.isFinite(n) && n > 0) : [],
      recovery: {
        order: recRaw.order === "skillFirst" ? "skillFirst" : "itemFirst",
        hysteresis: Number.isFinite(Number(recRaw.hysteresis)) ? Math.max(0, Math.min(50, Number(recRaw.hysteresis))) : 5,
      },
      sit: sitNorm as TowerMemberSettings["sit"],
      partyAssist: raw.partyAssist !== false,
      partySupport: raw.partySupport !== false,
      equipRules: Array.isArray(raw.equipRules) ? (raw.equipRules as TowerMemberSettings["equipRules"]) : [],
      loot: (raw.loot && typeof raw.loot === "object" ? raw.loot : { auto: false }) as TowerMemberSettings["loot"],
      targetFirst: Array.isArray(raw.targetFirst) ? raw.targetFirst.map(Number).filter(n => Number.isFinite(n) && n > 0) : [],
      bossFirst: raw.bossFirst !== false,
      targetOrder: (raw.targetOrder === "exp" || raw.targetOrder === "loot" ? raw.targetOrder : "arrival"),
      fountain: {
        hpBelow: Number.isFinite(Number((raw.fountain as Record<string, unknown> | undefined)?.hpBelow)) ? Number((raw.fountain as Record<string, unknown>).hpBelow) : 100,
        spBelow: Number.isFinite(Number((raw.fountain as Record<string, unknown> | undefined)?.spBelow)) ? Number((raw.fountain as Record<string, unknown>).spBelow) : 100,
      },
    };
    const migrateCond = (cond: Record<string, unknown> | undefined) => {
      if (!cond) return;
      if (cond.towerFloors && !cond.floors) {
        cond.floors = cond.towerFloors;
        delete cond.towerFloors;
      }
    };
    for (const s of settings.skills ?? []) migrateCond(s.cond as Record<string, unknown> | undefined);
    for (const r of settings.equipRules ?? []) migrateCond(r.cond as Record<string, unknown> | undefined);
    for (const m of settings.macros ?? []) migrateCond(m.cond as Record<string, unknown> | undefined);
    migrateCond(settings.hpPotion?.cond as Record<string, unknown> | undefined);
    migrateCond(settings.spPotion?.cond as Record<string, unknown> | undefined);
    migrateCond(settings.buffPotion?.cond as Record<string, unknown> | undefined);
    migrateCond(settings.sit?.cond as Record<string, unknown> | undefined);
  } else if (mode === "idle") {
    settings = towerSettingsFromIdle(idleConfig);
  } else {
    settings = buildAutoTowerSettings(state, member, partySize);
  }
  // When not using an explicit custom towerSettings profile, apply quick-bar supply/toggle overrides
  if (mode !== "tower") {
    if (sup.hpPotionId && (sup.hpBelow ?? 0) > 0) {
      settings.hpPotion = {
        ...(settings.hpPotion?.cond ? { cond: settings.hpPotion.cond } : {}),
        enabled: true,
        belowPercent: Math.max(1, Math.min(99, Math.trunc(sup.hpBelow!))),
        items: [sup.hpPotionId, ...(settings.hpPotion?.items ?? []).filter(id => id !== sup.hpPotionId)],
      };
    }
    if (sup.spPotionId && (sup.spBelow ?? 0) > 0) {
      settings.spPotion = {
        ...(settings.spPotion?.cond ? { cond: settings.spPotion.cond } : {}),
        enabled: true,
        belowPercent: Math.max(1, Math.min(99, Math.trunc(sup.spBelow!))),
        items: [sup.spPotionId, ...(settings.spPotion?.items ?? []).filter(id => id !== sup.spPotionId)],
      };
    }
    if (sup.bossFirst !== undefined) settings.bossFirst = sup.bossFirst;
    if (sup.partyAssist !== undefined) settings.partyAssist = sup.partyAssist;
    if (sup.partySupport !== undefined) settings.partySupport = sup.partySupport;
    if (sup.skillOnly !== undefined) {
      settings.skillOnly = sup.skillOnly && settings.skills.some(s => s.use === "attack");
    }
  } else if (settings.skillOnly && !settings.skills.some(s => s.use === "attack" && s.enabled !== false)) {
    settings.skillOnly = false;
  }
  if (settings.skillOnly && !settings.skills.some(s => s.use === "attack" && s.enabled !== false)) {
    settings.skillOnly = false;
  }
  // Keep loot off during simulation to avoid pointless ground pickup animation stalls when noIncome = true
  settings.loot = { auto: false };
  return settings;
}

const KEY_AUDIT_SKILLS = [
  "MG_SAFETYWALL",
  "SA_DISPELL",
  "AL_HEAL",
  "ALL_RESURRECTION",
  "PF_SOULCHANGE",
  "SN_SHARPSHOOTING",
] as const;

const KEY_AUDIT_SKILL_SET = new Set<string>(KEY_AUDIT_SKILLS);

const PROTECT_BUFF_IDS = new Set([
  "MG_SAFETYWALL", "AL_PNEUMA", "PR_KYRIE", "HP_ASSUMPTIO",
  "AL_ANGELUS", "MG_ENERGYCOAT", "CR_DEVOTION", "CR_AUTOGUARD",
  "CR_DEFENDER", "CR_REFLECTSHIELD", "LK_PARRYING", "MO_STEELBODY",
  "PF_FOGWALL", "SA_LANDPROTECTOR", "HP_BASILICA",
]);

function newKeySkillAudit(skill: string): TowerKeySkillAudit {
  return {
    skill,
    skillName: SKILLS.get(skill)?.name ?? skill,
    castOk: 0,
    castNoEffect: 0,
    noSp: 0,
    noCatalyst: 0,
    busyOrCd: 0,
    condNotMet: 0,
    noValidTarget: 0,
    preempted: 0,
    preemptedBy: {},
  };
}

function classifyRuleReason(reason: string): "noSp" | "noCatalyst" | "busyOrCd" | "condNotMet" | "noValidTarget" {
  if (reason.includes("SP 不足") || (reason.includes("SP ") && reason.includes("未達"))) return "noSp";
  if (reason.includes("缺少") || reason.includes("礦石") || reason.includes("箭矢不足") || reason.includes("材料") || reason.includes("觸媒")) return "noCatalyst";
  if (reason.includes("冷卻") || reason.includes("延遲") || reason.includes("詠唱") || reason.includes("等待連段") || reason.includes("動作")) return "busyOrCd";
  if (
    reason.includes("沒有死亡的隊友") ||
    reason.includes("沒有需要") ||
    reason.includes("等待目標") ||
    reason.includes("尚未進入技能射程") ||
    reason.includes("對目前目標無效") ||
    reason.includes("效果持續中") ||
    reason.includes("輔助隊友") ||
    reason.includes("沒有組隊") ||
    reason.includes("隊友名單") ||
    reason.includes("已對目前目標")
  ) return "noValidTarget";
  return "condNotMet";
}

function diagnoseDeathProtection(
  actor: TowerActor,
  hit: IncomingHitSnapshot,
  simTime: number,
  actorById: Map<string, TowerActor>,
): { protections: string[]; ailments: string[]; protectionNote: string } {
  const protections: string[] = [];
  const hasBuff = (id: string) => hit.buffs.find(b => b.id === id);

  for (const b of hit.buffs) {
    if (!PROTECT_BUFF_IDS.has(b.id)) continue;
    const sec = (b.leftMs / 1000).toFixed(1);
    const extras: string[] = [`剩${sec}s`];
    if (b.count !== undefined) extras.push(`剩${b.count}次`);
    if (b.shield !== undefined) extras.push(`盾${Math.round(b.shield)}`);
    if (b.from) {
      const donor = actorById.get(b.from);
      extras.push(`來自:${donor?.name ?? b.from}${donor?.state.activity.kind === "dead" ? "(已陣亡)" : ""}`);
    }
    protections.push(`${buffDisplayName(b.id)}(${extras.join("/")})`);
  }
  if (hit.kyrieBefore && !hasBuff("PR_KYRIE")) {
    protections.push(`霸邪之陣(受擊前剩盾${Math.round(hit.kyrieBefore.shield)}/剩${hit.kyrieBefore.count}次)`);
  }

  const ailments = hit.ailments.map(a => AILMENT_NAMES[a as keyof typeof AILMENT_NAMES] ?? a);
  const notes: string[] = [];
  const sw = hasBuff("MG_SAFETYWALL");
  const pneuma = hasBuff("AL_PNEUMA");
  const assumptio = hasBuff("HP_ASSUMPTIO");
  const dev = hasBuff("CR_DEVOTION");
  const isMeleeNormal = hit.attackType === "近戰普攻";
  const isMeleeSkill = hit.attackType === "近戰物理技能";
  const isRangedSkill = hit.attackType === "遠程物理技能" || hit.attackType === "遠程普攻";
  const isMagic = hit.attackType === "魔法技能";

  if (sw) {
    if (isMeleeSkill) {
      notes.push(`身上有暗之障壁(剩${sw.count ?? "?"}次)，但模擬引擎暗之障壁僅擋近戰普攻，未擋下怪物近戰物理技能`);
    } else if (isRangedSkill || isMagic) {
      notes.push(`身上有暗之障壁(剩${sw.count ?? "?"}次)，但${hit.attackType}穿透暗之障壁`);
    }
  } else if (isMeleeNormal || isMeleeSkill) {
    const endedAt = actor.lastBuffEndedAt.get("MG_SAFETYWALL");
    if (endedAt !== undefined && simTime - endedAt <= 15_000) {
      notes.push(`暗之障壁已於 ${((simTime - endedAt) / 1000).toFixed(1)}s 前耗盡／消失，未及時補上`);
    } else {
      notes.push("受擊時未套用暗之障壁");
    }
  }

  if (pneuma && (isMeleeNormal || isMeleeSkill)) {
    notes.push("光之障壁僅擋遠程，無法擋近戰");
  }
  if (hit.kyrieBefore) {
    notes.push(`霸邪之陣被本次攻擊擊破(原剩盾 ${Math.round(hit.kyrieBefore.shield)}，溢出致死)`);
  } else if (hasBuff("PR_KYRIE") && isMeleeSkill) {
    notes.push("身上有霸邪之陣，但未抵擋怪物物理技能");
  }
  if (assumptio) {
    notes.push("聖母之祈福生效中(已減傷至1/3)，但單下傷害仍超過剩餘HP");
  } else {
    const assEnded = actor.lastBuffEndedAt.get("HP_ASSUMPTIO");
    if (assEnded !== undefined && simTime - assEnded <= 15_000) {
      notes.push(`聖母之祈福已於 ${((simTime - assEnded) / 1000).toFixed(1)}s 前到期`);
    }
  }
  if (dev) {
    const donor = dev.from ? actorById.get(dev.from) : undefined;
    if (donor && donor.state.activity.kind === "dead") {
      notes.push(`犧牲連結對象 ${donor.name} 已陣亡，傷害無法轉移`);
    } else {
      notes.push("身上有犧牲狀態但本次傷害未被轉移");
    }
  }
  if (!protections.length && !notes.length) {
    notes.push("受擊時沒有任何障壁或減傷保護");
  }
  if (ailments.length) {
    notes.push(`受異常狀態影響：${ailments.join("、")}`);
  }

  return {
    protections,
    ailments,
    protectionNote: notes.join("；"),
  };
}

interface TowerActor {
  id: string;
  name: string;
  rawName: string;
  slotIndex: number;
  input: TowerMemberInput;
  state: GameState;
  idleConfig: AutoConfig;
  towerSettings: TowerMemberSettings;
  effectiveMode: "auto" | "tower" | "idle";
  startCombatStats: TowerMemberReport["combatStats"];
  startEquipment: TowerMemberReport["equipment"];
  emit: (ev: Record<string, unknown>) => void;
  damageDealt: number;
  damageTaken: number;
  healingDone: number;
  kills: number;
  deaths: number;
  revivesGiven: number;
  consumablesUsed: Map<number, number>;
  autoRefilled: Map<number, number>;
  firstDepleted: Map<number, { floor: number; atMs: number }>;
  lastIncomingHit: IncomingHitSnapshot | null;
  performanceAudit: Map<string, TowerPerformanceAudit>;
  lastBuffEndedAt: Map<string, number>;
  keySkillTotals: Map<string, TowerKeySkillAudit>;
  floorKeySkills: Map<string, TowerKeySkillAudit>;
  lastAuditCheckAt: number;
  sharpCombatMs: number;
  sharpNoSpMs: number;
  floorDamageDealt: number;
  floorDamageTaken: number;
  floorHealingDone: number;
  ammoItemId?: number;
  startWeightPercent: number;
  initialItemCounts: Map<number, number>;
}

const REPORT_EQUIP_SLOTS: readonly EquipSlot[] = [
  "weapon", "shield", "armor", "garment", "shoes",
  "headTop", "headMid", "headLow", "accessory1", "accessory2", "ammo",
];

function snapshotMemberEquipment(state: GameState): TowerMemberReport["equipment"] {
  const out: TowerMemberReport["equipment"] = [];
  for (const slot of REPORT_EQUIP_SLOTS) {
    const uid = state.equipment[slot];
    if (uid === undefined) continue;
    const st = state.inventory.items.find(i => i.uid === uid);
    if (!st) continue;
    const def = ITEMS.get(st.itemId);
    const cards = (st.cards ?? [])
      .filter((c): c is number => typeof c === "number" && c > 0)
      .map(cid => ITEMS.get(cid)?.name ?? `#${cid}`);
    out.push({
      slot,
      slotName: SLOT_NAMES[slot] ?? slot,
      itemId: st.itemId,
      name: def?.name ?? `#${st.itemId}`,
      refine: st.refine ?? 0,
      cards,
      ...(slot === "ammo" ? { qty: st.qty } : {}),
    });
  }
  return out;
}

function collectResolvedNamesForSettings(
  state: GameState,
  settings: TowerMemberSettings,
): TowerMemberReport["resolvedNames"] {
  const skills: Record<string, string> = {};
  const items: Record<number, string> = {};
  const monsters: Record<number, string> = {};
  const uids: Record<number, string> = {};
  const addSkill = (id?: string) => {
    if (id && !skills[id]) skills[id] = SKILLS.get(id)?.name ?? id;
  };
  const addItem = (id?: number) => {
    if (typeof id === "number" && id > 0 && !items[id]) items[id] = ITEMS.get(id)?.name ?? `#${id}`;
  };
  const addMob = (id?: number) => {
    if (typeof id === "number" && id > 0 && !monsters[id]) monsters[id] = MONSTERS.get(id)?.name ?? `#${id}`;
  };
  const addUidItem = (uid?: number) => {
    if (typeof uid !== "number") return;
    const st = state.inventory.items.find(i => i.uid === uid);
    if (!st) return;
    addItem(st.itemId);
    const ref = st.refine ? `+${st.refine}` : "";
    const cards = (st.cards ?? [])
      .filter((c): c is number => typeof c === "number" && c > 0)
      .map(cid => ITEMS.get(cid)?.name ?? `#${cid}`);
    uids[uid] = `${ref}${ITEMS.get(st.itemId)?.name ?? `#${st.itemId}`}${cards.length ? `[${cards.join("+")}]` : ""}`;
  };

  for (const s of settings.skills ?? []) {
    addSkill(s.skill);
    if (s.targetMonsterId) addMob(s.targetMonsterId);
  }
  for (const id of settings.hpPotion?.items ?? []) addItem(id);
  for (const id of settings.spPotion?.items ?? []) addItem(id);
  for (const id of settings.buffPotion?.items ?? []) addItem(id);
  for (const id of settings.cureItems ?? []) addItem(id);
  for (const id of settings.targetFirst ?? []) addMob(id);
  for (const id of settings.ignoreMonsters ?? []) addMob(id);
  for (const r of settings.equipRules ?? []) {
    for (const mid of (r.monsters ?? (r as unknown as { monsterIds?: number[] }).monsterIds ?? [])) addMob(mid);
    if (r.weapon !== undefined) addUidItem(r.weapon);
    if (r.shield !== undefined) addUidItem(r.shield);
    for (const uid of r.gear ?? []) addUidItem(uid);
    for (const itemId of ((r as unknown as { gearItemIds?: number[] }).gearItemIds ?? [])) addItem(itemId);
    if (r.ammo !== undefined) addUidItem(r.ammo);
    const ammoId = (r as unknown as { ammoId?: number }).ammoId;
    if (ammoId !== undefined) addItem(ammoId);
  }
  for (const m of settings.macros ?? []) {
    for (const st of m.steps ?? []) {
      if (st.do === "skill") addSkill(st.skill);
      else if (st.do === "item") addItem(st.itemId);
      else if (st.do === "equip") {
        addUidItem(st.uid);
        const itemId = (st as unknown as { itemId?: number }).itemId;
        if (itemId !== undefined) addItem(itemId);
      }
    }
  }
  return { skills, items, monsters, ...(Object.keys(uids).length ? { uids } : {}) };
}

function setupActor(member: TowerMemberInput, seed: number, partySize: number, slotIndex: number): TowerActor {
  const snap = member.snapshot;
  registerItemDefs(snap.heldItems ?? []);
  const rawName = (member.name || snap.character.name || "隊員").trim();
  const tagSuffix = `#${String(slotIndex + 1).padStart(2, "0")}`;
  const name = rawName.endsWith(tagSuffix) ? rawName : `${rawName}${tagSuffix}`;
  const state = createGameState(name, seed, { exp: 0, drop: 0 });
  if (member.scenario?.simOverrides) {
    (state as unknown as Record<string, unknown>).__simOverrides = structuredClone(member.scenario.simOverrides);
  }
  state.character = structuredClone(snap.character);
  state.character.name = name;
  state.inventory = {
    items: structuredClone(snap.inventory ?? []),
    nextUid: Math.max(0, ...(snap.inventory ?? []).map(i => i.uid)) + 1,
  };
  state.equipment = { ...(snap.equipment ?? {}) };
  applyEquipOverridesForTower(state, snap, member.scenario?.equipOverrides);

  const needsCart = Boolean(
    snap.cart ||
    ["merchant", "blacksmith", "whitesmith", "alchemist", "creator"].includes(state.character.job) ||
    (state.character.skills?.WS_CARTTERMINATION ?? 0) > 0 ||
    (state.character.skills?.MC_CARTREVOLUTION ?? 0) > 0,
  );
  if (needsCart) {
    const rawCart = snap.cart as { items?: { uid?: number; itemId: number; qty: number }[]; weight?: number; overrideWeight?: boolean } | null | undefined;
    const w = Math.max(0, Math.min(8000, Math.round(Number(rawCart?.weight) || 0)));
    if (rawCart?.overrideWeight && w > 0) {
      state.cart = { items: [{ uid: 1, itemId: 520, qty: w }], nextUid: 2 };
    } else if (rawCart?.overrideWeight) {
      state.cart = { items: [], nextUid: 1 };
    } else if (Array.isArray(rawCart?.items) && rawCart.items.length > 0) {
      const items = rawCart.items.map((it, idx) => ({ uid: it.uid ?? (idx + 1), itemId: it.itemId, qty: it.qty }));
      state.cart = { items, nextUid: Math.max(0, ...items.map((i) => i.uid)) + 1 };
    } else if (w > 0) {
      state.cart = { items: [{ uid: 1, itemId: 520, qty: w }], nextUid: 2 };
    } else {
      state.cart = { items: [{ uid: 1, itemId: 520, qty: 8000 }], nextUid: 2 };
    }
  }

  if (snap.pet?.mob) {
    const petDef = petOf(snap.pet.mob);
    if (petDef) {
      state.pet = {
        mob: snap.pet.mob,
        egg: snap.pet.egg ?? petDef.egg,
        intimacy: snap.pet.intimacy ?? PET_INTIMATE.max,
        hunger: snap.pet.hunger ?? 100,
        nextHungerAt: NEVER,
        ...(snap.pet.name ? { name: snap.pet.name } : {}),
        ...(snap.pet.equip ? { equip: snap.pet.equip } : {}),
      };
    }
  }

  const sup = member.supplies ?? {};
  // Ensure custom crafted characters have Zeny for Cart Termination / Mammonite
  if (
    ((state.character.skills?.WS_CARTTERMINATION ?? 0) > 0 || (state.character.skills?.MC_MAMMONITE ?? 0) > 0) &&
    (state.character.zeny ?? 0) < 500_000
  ) {
    state.character.zeny = 5_000_000;
  }

  const chosenAmmo = member.scenario?.ammoItemId;
  let ammoItemId = chosenAmmo;
  if (chosenAmmo !== undefined && ITEMS.get(chosenAmmo)?.category === "ammo") {
    const qty = Math.max(500, sup.ammoQty ?? 1500);
    ensureInventoryItemWithinWeight(state, chosenAmmo, qty, 85);
    const stack = state.inventory.items.find(i => i.itemId === chosenAmmo && i.qty > 0);
    if (stack) state.equipment.ammo = stack.uid;
  } else if (state.equipment.ammo !== undefined) {
    const st = state.inventory.items.find(i => i.uid === state.equipment.ammo);
    if (st) {
      ammoItemId = st.itemId;
      if ((sup.ammoQty ?? 0) > 0) ensureInventoryItemWithinWeight(state, st.itemId, sup.ammoQty!, 85);
    }
  } else if (state.equipment.weapon !== undefined) {
    const wSt = state.inventory.items.find(i => i.uid === state.equipment.weapon);
    const wDef = wSt ? ITEMS.get(wSt.itemId) : undefined;
    if (wDef?.category === "equipment" && wDef.weaponType && TOWER_AMMO_WEAPONS.has(wDef.weaponType)) {
      const defaultAmmo = wDef.weaponType === "grenade"
        ? 13203 // Flare Sphere
        : ["revolver", "rifle", "shotgun", "gatling"].includes(wDef.weaponType)
          ? 13200 // Bullet
          : 1750; // Arrow
      ammoItemId = defaultAmmo;
      ensureInventoryItemWithinWeight(state, defaultAmmo, Math.max(500, sup.ammoQty ?? 1500), 85);
      const aStack = state.inventory.items.find(i => i.itemId === defaultAmmo && i.qty > 0);
      if (aStack) state.equipment.ammo = aStack.uid;
    }
  }

  // Priority order: gems & leaves -> skill catalysts (for custom builds) -> HP potions -> SP potions (all capped strictly under 88% weight so character is never locked out of attacking)
  if ((sup.blueGemQty ?? 0) > 0) {
    ensureInventoryItemWithinWeight(state, BLUE_GEM_ID, sup.blueGemQty!, 88);
  }
  if ((sup.yggLeafQty ?? 0) > 0) {
    ensureInventoryItemWithinWeight(state, YGG_LEAF_ID, sup.yggLeafQty!, 88);
  }
  if ((state.character.skills?.ASC_EDP ?? 0) > 0 && countItem(state.inventory, 678) === 0) {
    ensureInventoryItemWithinWeight(state, 678, 20, 88);
  }
  if ((state.character.skills?.CR_ACIDDEMONSTRATION ?? 0) > 0) {
    if (countItem(state.inventory, 7135) === 0) ensureInventoryItemWithinWeight(state, 7135, 30, 88);
    if (countItem(state.inventory, 7136) === 0) ensureInventoryItemWithinWeight(state, 7136, 30, 88);
  }
  const idleConfig: AutoConfig = {
    ...defaultAutoConfig(),
    ...(snap.config ? structuredClone(snap.config) : {}),
  };
  const towerSettings = resolveMemberTowerSettings(state, member, idleConfig, partySize);
  materializeTowerEquipRules(state, towerSettings);
  // Single source of truth for starter HP/SP potion stock:
  // In "tower" mode, carry the primary potion configured in towerSettings (not a stale supplies.hpPotionId)
  const effectiveHpPotId = member.mode === "tower" && member.towerSettings
    ? (towerSettings.hpPotion?.enabled ? (towerSettings.hpPotion.items?.[0] ?? 0) : 0)
    : (sup.hpPotionId ?? (towerSettings.hpPotion?.enabled ? (towerSettings.hpPotion.items?.[0] ?? 0) : 0));
  const effectiveSpPotId = member.mode === "tower" && member.towerSettings
    ? (towerSettings.spPotion?.enabled ? (towerSettings.spPotion.items?.[0] ?? 0) : 0)
    : (sup.spPotionId ?? (towerSettings.spPotion?.enabled ? (towerSettings.spPotion.items?.[0] ?? 0) : 0));
  if (effectiveHpPotId > 0 && (sup.hpPotionQty ?? 0) > 0) {
    ensureInventoryItemWithinWeight(state, effectiveHpPotId, sup.hpPotionQty!, 88);
  }
  if (effectiveSpPotId > 0 && (sup.spPotionQty ?? 0) > 0) {
    ensureInventoryItemWithinWeight(state, effectiveSpPotId, sup.spPotionQty!, 88);
  }
  // Ensure configured buff potions & cure items have starter stock (within 88% weight)
  if (towerSettings.buffPotion?.enabled) {
    for (const pid of towerSettings.buffPotion.items ?? []) {
      if (countItem(state.inventory, pid) === 0) ensureInventoryItemWithinWeight(state, pid, 10, 88);
    }
  }
  for (const cid of towerSettings.cureItems ?? []) {
    if (countItem(state.inventory, cid) === 0) ensureInventoryItemWithinWeight(state, cid, 15, 88);
  }

  state.party = { id: 1, self: member.id, expShare: "even", itemShare: "each" };
  state.entitlement.noIncome = true;
  state.buffs = [];
  state.ailments = {};
  state.activity = { kind: "idle", until: 0 };
  state.runUntil = NEVER;

  const d = derived(state);
  state.character.hp = d.maxHp;
  state.character.sp = d.maxSp;

  const initialItemCounts = new Map<number, number>();
  for (const st of state.inventory.items) {
    const def = ITEMS.get(st.itemId);
    if (def && (def.category === "consumable" || def.category === "ammo" || st.itemId === BLUE_GEM_ID || st.itemId === YGG_LEAF_ID || def.category === "etc")) {
      initialItemCounts.set(st.itemId, (initialItemCounts.get(st.itemId) ?? 0) + st.qty);
    }
  }

  const startWeightPercent = Math.round(weightPercent(state, d) * 10) / 10;

  const effectiveMode: "auto" | "tower" | "idle" =
    member.mode ?? (member.towerSettings ? "tower" : (idleConfig.skills?.length ? "idle" : "auto"));
  const startCombatStats: TowerMemberReport["combatStats"] = {
    atk: Math.round(d.statusAtk + d.weaponAtk + d.atkBonus + d.refineAtk),
    matkMin: Math.round(d.matkMin),
    matkMax: Math.round(d.matkMax),
    hit: Math.round(d.hit),
    flee: Math.round(d.flee),
    crit: Math.round(d.crit),
    aspd: Math.round(d.aspd * 10) / 10,
    hardDef: Math.round(d.hardDefShown),
    softDef: Math.round(d.def2),
    hardMdef: Math.round(d.hardMdef),
    softMdef: Math.round(d.softMdef),
    attackElement: d.attackElement ?? "neutral",
    armorElement: d.bonuses.armorElement ?? "neutral",
  };
  const startEquipment = snapshotMemberEquipment(state);

  return {
    id: member.id,
    name,
    rawName,
    slotIndex: slotIndex + 1,
    input: member,
    state,
    idleConfig,
    towerSettings,
    effectiveMode,
    startCombatStats,
    startEquipment,
    emit: () => {},
    damageDealt: 0,
    damageTaken: 0,
    healingDone: 0,
    kills: 0,
    deaths: 0,
    revivesGiven: 0,
    consumablesUsed: new Map(),
    autoRefilled: new Map(),
    firstDepleted: new Map(),
    lastIncomingHit: null,
    performanceAudit: new Map(),
    lastBuffEndedAt: new Map(),
    keySkillTotals: new Map(),
    floorKeySkills: new Map(),
    lastAuditCheckAt: -10_000,
    sharpCombatMs: 0,
    sharpNoSpMs: 0,
    floorDamageDealt: 0,
    floorDamageTaken: 0,
    floorHealingDone: 0,
    ammoItemId,
    startWeightPercent,
    initialItemCounts,
  };
}

function topUpInfiniteSupplies(actor: TowerActor) {
  const sup = actor.input.supplies ?? {};
  const s = actor.state;
  const refillTo = (itemId: number, minQty: number, targetQty: number) => {
    const before = countItem(s.inventory, itemId);
    if (before >= minQty) return;
    ensureInventoryItemWithinWeight(s, itemId, targetQty, 85);
    const after = countItem(s.inventory, itemId);
    const added = Math.max(0, after - before);
    if (added > 0) actor.autoRefilled.set(itemId, (actor.autoRefilled.get(itemId) ?? 0) + added);
  };
  const hpIds = actor.towerSettings.hpPotion?.items ?? [];
  const spIds = actor.towerSettings.spPotion?.items ?? [];
  if (hpIds[0]) refillTo(hpIds[0], 15, 30);
  if (spIds[0]) refillTo(spIds[0], 15, 30);
  if ((sup.blueGemQty ?? 0) > 0 || (s.character.skills?.ALL_RESURRECTION ?? 0) > 0 || (s.character.skills?.MG_SAFETYWALL ?? 0) > 0 || (s.character.skills?.SA_DISPELL ?? 0) > 0) {
    refillTo(BLUE_GEM_ID, 10, 20);
  }
  if ((sup.yggLeafQty ?? 0) > 0) refillTo(YGG_LEAF_ID, 3, 5);
  if ((s.character.skills?.ASC_EDP ?? 0) > 0) refillTo(678, 5, 15);
  if ((s.character.skills?.CR_ACIDDEMONSTRATION ?? 0) > 0) {
    refillTo(7135, 10, 25);
    refillTo(7136, 10, 25);
  }
  if (actor.ammoItemId) {
    refillTo(actor.ammoItemId, 200, 600);
    if (s.equipment.ammo === undefined) {
      const st = s.inventory.items.find(i => i.itemId === actor.ammoItemId && i.qty > 0);
      if (st) s.equipment.ammo = st.uid;
    }
  }
}

function recordDepletionIfEmpty(actor: TowerActor, itemId: number, floor: number, floorAtMs: number, infiniteSupplies: boolean) {
  if (infiniteSupplies || itemId <= 0) return;
  if (actor.firstDepleted.has(itemId)) return;
  if ((actor.initialItemCounts.get(itemId) ?? 0) <= 0) return;
  if (countItem(actor.state.inventory, itemId) === 0) {
    actor.firstDepleted.set(itemId, { floor, atMs: Math.max(0, floorAtMs) });
  }
}

function runDoorRevives(
  actors: TowerActor[],
  currentTime: number,
  floor: number,
  floorStartTime: number,
  step: number,
  infiniteSupplies: boolean,
): { revives: TowerReviveEvent[]; timeAfter: number } {
  const revives: TowerReviveEvent[] = [];
  let t = currentTime;
  const dead = actors.filter(a => a.state.activity.kind === "dead");
  if (!dead.length) return { revives, timeAfter: t };

  for (const fallen of dead) {
    const living = actors.filter(a => a.state.activity.kind !== "dead" && a.state.activity.kind !== "stopped");
    if (!living.length) break;

    // 1. Living member with ALL_RESURRECTION + Blue Gemstone + enough SP (or wait up to 5 min for SP regen if weight < 50%)
    const resCandidates = living
      .filter(a => (a.state.character.skills?.ALL_RESURRECTION ?? 0) > 0 && countItem(a.state.inventory, BLUE_GEM_ID) > 0)
      .sort((a, b) => (b.state.character.skills.ALL_RESURRECTION ?? 0) - (a.state.character.skills.ALL_RESURRECTION ?? 0));

    let revived = false;
    for (const healer of resCandidates) {
      const lv = Math.min(4, Math.max(1, healer.state.character.skills.ALL_RESURRECTION ?? 1));
      const hd = derived(healer.state);
      if (healer.state.character.sp < RESURRECT_SP_COST) {
        if (weightPercent(healer.state, hd) < 50 && hd.spRegen > 0) {
          const ticksNeeded = Math.ceil((RESURRECT_SP_COST - healer.state.character.sp) / hd.spRegen);
          const waitMs = ticksNeeded * SP_REGEN_INTERVAL_MS;
          if (waitMs <= DOOR_REVIVE_WAIT_MS) {
            t += waitMs;
            for (const a of living) {
              const ad = derived(a.state);
              if (weightPercent(a.state, ad) < 50) {
                a.state.character.sp = Math.min(ad.maxSp, a.state.character.sp + ticksNeeded * ad.spRegen);
              }
              a.state.time = t;
            }
          }
        }
      }
      if (healer.state.character.sp >= RESURRECT_SP_COST) {
        const gemStack = healer.state.inventory.items.find(i => i.itemId === BLUE_GEM_ID && i.qty > 0);
        if (gemStack) {
          removeItem(healer.state.inventory, gemStack.uid, 1);
          recordDepletionIfEmpty(healer, BLUE_GEM_ID, floor, t - floorStartTime, infiniteSupplies);
          healer.state.character.sp -= RESURRECT_SP_COST;
          healer.consumablesUsed.set(BLUE_GEM_ID, (healer.consumablesUsed.get(BLUE_GEM_ID) ?? 0) + 1);
          healer.revivesGiven++;
          const fd = derived(fallen.state);
          const pct = RESURRECT_HP_PCT[lv - 1] ?? 10;
          fallen.state.character.hp = Math.max(1, Math.floor((fd.maxHp * pct) / 100));
          fallen.state.activity = { kind: "idle", until: t };
          fallen.state.time = t;
          revives.push({
            memberId: fallen.id,
            memberName: fallen.name,
            method: "door-resurrection",
            byName: healer.name,
            atMs: Math.max(0, t - floorStartTime),
            step,
            hpAfter: Math.round(fallen.state.character.hp),
            spAfter: Math.round(fallen.state.character.sp),
            maxHp: Math.round(fd.maxHp),
            maxSp: Math.round(fd.maxSp),
          });
          revived = true;
          break;
        }
      }
    }
    if (revived) continue;

    // 2. Fallback: living member with Yggdrasil Leaf (#610)
    const leafHolder = living.find(a => countItem(a.state.inventory, YGG_LEAF_ID) > 0);
    if (leafHolder) {
      const leafStack = leafHolder.state.inventory.items.find(i => i.itemId === YGG_LEAF_ID && i.qty > 0);
      if (leafStack) {
        removeItem(leafHolder.state.inventory, leafStack.uid, 1);
        recordDepletionIfEmpty(leafHolder, YGG_LEAF_ID, floor, t - floorStartTime, infiniteSupplies);
        leafHolder.consumablesUsed.set(YGG_LEAF_ID, (leafHolder.consumablesUsed.get(YGG_LEAF_ID) ?? 0) + 1);
        leafHolder.revivesGiven++;
        const fd = derived(fallen.state);
        fallen.state.character.hp = Math.max(1, Math.floor((fd.maxHp * 10) / 100));
        fallen.state.activity = { kind: "idle", until: t };
        fallen.state.time = t;
        revives.push({
          memberId: fallen.id,
          memberName: fallen.name,
          method: "door-leaf",
          byName: leafHolder.name,
          atMs: Math.max(0, t - floorStartTime),
          step,
          hpAfter: Math.round(fallen.state.character.hp),
          spAfter: Math.round(fallen.state.character.sp),
          maxHp: Math.round(fd.maxHp),
          maxSp: Math.round(fd.maxSp),
        });
        continue;
      }
    }

    revives.push({ memberId: fallen.id, memberName: fallen.name, method: "unrevived", atMs: Math.max(0, t - floorStartTime), step });
  }
  return { revives, timeAfter: t };
}

function runSingleTrial(
  partyMembers: TowerMemberInput[],
  options: Required<Pick<TowerSimOptions, "startFloor" | "endFloor" | "minAlive" | "fullRecoveryOnStart" | "infiniteSupplies" | "refillEveryNFloors" | "floor100Thorns" | "logMode">>,
  trialIndex: number,
  trials: number,
  seed: number,
  onProgress?: (p: TowerProgress) => void,
): TowerTrialResult {
  const stageRng = createRng((seed ^ 0x9e3779b9) >>> 0);
  const actors = partyMembers.map((m, i) => setupActor(m, (seed + 4099 * (i + 1)) >>> 0, partyMembers.length, i));
  const actorById = new Map(actors.map(a => [a.id, a]));
  // Expand any rawName references in allyNames / allyName to matching unique tagged actor names (#01, #02, ...)
  const rawNameToUnique = new Map<string, string[]>();
  for (const a of actors) {
    const arr = rawNameToUnique.get(a.rawName) ?? [];
    arr.push(a.name);
    rawNameToUnique.set(a.rawName, arr);
  }
  const expandAllyNames = (names?: string[]) => {
    if (!names?.length) return names;
    const out: string[] = [];
    for (const n of names) {
      const matched = rawNameToUnique.get(n);
      if (matched?.length) out.push(...matched);
      else out.push(n);
    }
    return [...new Set(out)];
  };
  for (const a of actors) {
    for (const sk of a.towerSettings.skills ?? []) {
      if (sk.allyNames?.length) sk.allyNames = expandAllyNames(sk.allyNames);
      if (sk.allyName && rawNameToUnique.has(sk.allyName)) {
        sk.allyNames = expandAllyNames([...(sk.allyNames ?? []), sk.allyName]);
      }
    }
    for (const mc of a.towerSettings.macros ?? []) {
      for (const st of mc.steps ?? []) {
        if (st.do === "skill" && st.allyNames?.length) st.allyNames = expandAllyNames(st.allyNames);
      }
    }
  }
  const mapStore = MAPS as Map<string, MapDef>;

  let simTime = 0;
  let sharedMonsters: ActiveMonster[] = [];
  let uidCounter = 1;
  let highestClearedFloor = options.startFloor - 1;
  let stoppedAtFloor: number | null = null;
  let outcome: TowerTrialResult["outcome"] = "cleared";
  let stopReasonText = `成功通關第 ${options.startFloor}～${options.endFloor} 樓！`;
  const floorReports: TowerFloorReport[] = [];

  for (const actor of actors) {
    observeDamage(actor.state, (_src, lostHp) => {
      if (lostHp > 0) {
        actor.damageTaken += lostHp;
        actor.floorDamageTaken += lostHp;
      }
    });
    observeIncomingHit(actor.state, snap => {
      actor.lastIncomingHit = snap;
    });
  }

  let activeRequiredIds = new Set<number>();
  let requiredKillsThisStage = 0;
  let activeFloorPushLog: ((entry: Omit<TowerLogEntry, "step" | "atMs">) => void) | null = null;
  let activeFloorMobStats: Map<number, TowerMobSpeciesReport> | null = null;
  let activeFloorStartTime = 0;
  let activeCheckBossSwitches: ((hint?: string) => void) | null = null;

  const hooks: PartyHooks = {
    onKill(killer, m) {
      const who = actorById.get(killer.party?.self ?? "");
      if (who) who.kills++;
      if (!m.masterUid && activeRequiredIds.has(m.monsterId)) {
        requiredKillsThisStage++;
      }
      const def = MONSTERS.get(m.monsterId);
      const ms = activeFloorMobStats?.get(m.monsterId);
      if (ms) {
        ms.killed++;
        ms.lastKillMs = Math.max(0, simTime - activeFloorStartTime);
      }
      activeFloorPushLog?.({
        actor: who?.name,
        kind: "player",
        key: true,
        text: `擊倒 ${def?.name ?? `#${m.monsterId}`}${def?.boss || def?.mvp ? " [BOSS]" : ""}${who ? `（最後一擊：${who.name}）` : ""}`,
      });
    },
    release(s) {
      const deadId = s.party?.self;
      const living = actors.filter(a => a.id !== deadId && a.state.activity.kind !== "dead" && a.state.activity.kind !== "stopped");
      for (const m of sharedMonsters) {
        if (m.near && deadId) m.near = m.near.filter(id => id !== deadId);
        if (m.target === deadId && living.length > 0) {
          let best = living[0];
          let bestDmg = m.dmg?.[best.id] ?? 0;
          for (const cand of living) {
            const d = m.dmg?.[cand.id] ?? 0;
            if (d > bestDmg) { best = cand; bestDmg = d; }
          }
          m.target = best.id;
        }
      }
      activeCheckBossSwitches?.("原目標陣亡（轉往最高傷害存活隊友）");
      return sharedMonsters;
    },
    allies(s) {
      const selfId = s.party?.self;
      return actors
        .filter(a => a.id !== selfId && a.state.activity.kind !== "stopped")
        .map<Ally>(a => ({ state: a.state, emit: a.emit as Ally["emit"] }));
    },
    member(charId) {
      const a = actorById.get(charId);
      return a ? { state: a.state, emit: a.emit as Ally["emit"] } : undefined;
    },
    mates(s) {
      const selfId = s.party?.self;
      return actors.filter(a => a.id !== selfId).map(a => a.state);
    },
  };

  for (const actor of actors) {
    attachPartyHooks(actor.state, hooks);
  }

  for (let floor = options.startFloor; floor <= options.endFloor; floor++) {
    const seg = segmentOf(floor);
    const waveCount = floor === 101 ? TOWER.floor101.waves.length : 1;
    const floorStartTime = simTime;
    activeFloorStartTime = floorStartTime;
    const floorDeaths: TowerDeathEvent[] = [];
    const floorRevives: TowerReviveEvent[] = [];
    const floorBossSwitches: TowerBossSwitch[] = [];
    const floorMobStats = new Map<number, TowerMobSpeciesReport>();
    activeFloorMobStats = floorMobStats;
    const floorTimeBreakdown: TowerFloorTimeBreakdown = { combatMs: 0, searchMoveMs: 0, waitSitMs: 0, otherMs: 0 };
    const bossTargetByUid = new Map<number, string | undefined>();
    const ensureMobStat = (monsterId: number): TowerMobSpeciesReport => {
      let st = floorMobStats.get(monsterId);
      if (!st) {
        const def = MONSTERS.get(monsterId);
        st = {
          monsterId,
          name: def?.name ?? `#${monsterId}`,
          isBoss: Boolean(def?.boss || def?.mvp),
          killed: 0,
          total: 0,
          firstEngageMs: null,
          lastKillMs: null,
          activeCombatMs: 0,
          effectiveDamage: 0,
          hits: 0,
          misses: 0,
          immunes: 0,
          guards: 0,
          arrowsUsed: {},
        };
        floorMobStats.set(monsterId, st);
      }
      return st;
    };
    let floorStatus: TowerFloorReport["status"] = "cleared";
    let floorStallWhy: TowerStallWhy[] | undefined;
    let floorStallCounts: TowerStallCount | undefined;
    let floorRemaining: TowerFloorReport["remainingMobs"] | undefined;
    let floorMobTotal = 0;
    let floorSteps = 0;
    let floorLogTotal = 0;
    let floorLogSeq = 0;
    const floorLogs: TowerLogEntry[] = [];
    const preDeathRing: TowerLogEntry[] = [];
    let preDeathHead = 0;
    const deathWindowMap = new Map<number, TowerLogEntry>();
    let deathWindowUntil = -1;
    const floorSpan = options.endFloor - options.startFloor + 1;
    const logLimit = options.logMode === "full"
      ? 4000
      : options.logMode === "compact"
        ? 600
        : (floorSpan <= 5 ? 2000 : 600);
    const compactOnly = options.logMode === "compact";
    const pushFloorLog = (entry: Omit<TowerLogEntry, "step" | "atMs">) => {
      const built: TowerLogEntry = {
        seq: ++floorLogSeq,
        step: floorSteps,
        atMs: Math.max(0, simTime - floorStartTime),
        ...entry,
      };
      const cutoff = built.atMs - 5000;
      while (preDeathHead < preDeathRing.length && preDeathRing[preDeathHead].atMs < cutoff) {
        preDeathHead++;
      }
      if (preDeathHead >= 512) {
        preDeathRing.splice(0, preDeathHead);
        preDeathHead = 0;
      }
      preDeathRing.push(built);
      if (entry.kind === "death") {
        for (let i = preDeathHead; i < preDeathRing.length; i++) {
          const item = preDeathRing[i];
          deathWindowMap.set(item.seq!, item);
        }
        deathWindowUntil = Math.max(deathWindowUntil, simTime + 1500);
      } else if (simTime <= deathWindowUntil) {
        deathWindowMap.set(built.seq!, built);
      }
      if (compactOnly && !entry.key) return;
      floorLogTotal++;
      if (floorLogs.length < logLimit) {
        floorLogs.push(built);
      } else if (entry.key && floorLogs.length < logLimit + 120) {
        // Always reserve extra tail room for critical events (deaths, revives, boss kills, floor end)
        floorLogs.push(built);
      }
    };
    activeFloorPushLog = pushFloorLog;
    const floorBossNameSet = new Set<string>();

    const checkBossTargetSwitches = (hint?: string, stepActor?: TowerActor | null, stepSkill?: string | null) => {
      for (const m of sharedMonsters) {
        if (m.hp <= 0) continue;
        const mDef = MONSTERS.get(m.monsterId);
        if (!mDef?.boss && !mDef?.mvp) continue;
        const prevId = bossTargetByUid.get(m.uid);
        const nextId = m.target;
        if (nextId === prevId) continue;
        bossTargetByUid.set(m.uid, nextId);
        const prevActor = prevId ? actorById.get(prevId) : undefined;
        const nextActor = nextId ? actorById.get(nextId) : undefined;
        let reason: string;
        if (!prevId) reason = "開戰首次鎖定";
        else if (hint) reason = hint;
        else if (prevActor?.state.activity.kind === "dead") reason = "原目標陣亡（轉往最高傷害存活隊友）";
        else if (stepSkill === "SM_PROVOKE") reason = "挑釁吸怪";
        else if (stepActor && stepActor.id === nextId) reason = "隊友攻擊／輸出轉移仇恨";
        else reason = "仇恨轉移";
        const sw: TowerBossSwitch = {
          atMs: Math.max(0, simTime - floorStartTime),
          step: floorSteps,
          monsterId: m.monsterId,
          monsterName: mDef.name,
          monsterUid: m.uid,
          from: prevActor?.name ?? null,
          to: nextActor?.name ?? null,
          reason,
        };
        floorBossSwitches.push(sw);
        pushFloorLog({
          actor: sw.to ?? undefined,
          kind: "monster",
          key: true,
          text: `🎯 [Boss換目標] ${mDef.name}：${sw.from ?? "無"} → ${sw.to ?? "無"}（${reason}）`,
        });
      }
    };
    activeCheckBossSwitches = (hint?: string) => checkBossTargetSwitches(hint);

    for (const actor of actors) {
      actor.floorDamageDealt = 0;
      actor.floorDamageTaken = 0;
      actor.floorHealingDone = 0;
      actor.floorKeySkills = new Map();
    }

    // Official segment checkpoint: dead members return with full HP/SP at segment boundary
    if (floor > options.startFloor && SEGMENT_CHECKPOINT_FLOORS.has(floor)) {
      for (const actor of actors) {
        if (actor.state.activity.kind === "dead") {
          const d = derived(actor.state);
          actor.state.character.hp = d.maxHp;
          actor.state.character.sp = d.maxSp;
          actor.state.activity = { kind: "idle", until: simTime };
          actor.state.time = simTime;
          floorRevives.push({
            memberId: actor.id,
            memberName: actor.name,
            method: "segment-reset",
            atMs: 0,
            step: 0,
            hpAfter: Math.round(d.maxHp),
            spAfter: Math.round(d.maxSp),
            maxHp: Math.round(d.maxHp),
            maxSp: Math.round(d.maxSp),
          });
          pushFloorLog({
            actor: actor.name,
            kind: "heal",
            key: true,
            text: `分段檢查點：${actor.name} 滿血滿魔歸隊（HP ${d.maxHp} / SP ${d.maxSp}）`,
            hp: d.maxHp,
            sp: d.maxSp,
          });
        }
      }
    }

    // Periodic staged supply refill (every N floors, or segment checkpoints when N === 25):
    // tops each member's consumables/ammo back up to their starting carried stock (preserving real weight cap!)
    const shouldPeriodicRefill = !options.infiniteSupplies
      && options.refillEveryNFloors > 0
      && floor > options.startFloor
      && (options.refillEveryNFloors === 25
        ? SEGMENT_CHECKPOINT_FLOORS.has(floor)
        : ((floor - options.startFloor) % options.refillEveryNFloors === 0));
    if (shouldPeriodicRefill) {
      let totalAdded = 0;
      for (const actor of actors) {
        for (const [itemId, startQty] of actor.initialItemCounts.entries()) {
          if (startQty <= 0) continue;
          const cur = countItem(actor.state.inventory, itemId);
          const delta = Math.max(0, startQty - cur);
          if (delta > 0) {
            addItem(actor.state.inventory, itemId, delta);
            actor.autoRefilled.set(itemId, (actor.autoRefilled.get(itemId) ?? 0) + delta);
            totalAdded += delta;
          }
        }
      }
      if (totalAdded > 0) {
        pushFloorLog({
          kind: "system",
          key: true,
          text: `📦 第 ${floor} 樓分段補給（${options.refillEveryNFloors === 25 ? "分段點" : `每 ${options.refillEveryNFloors} 樓`}）：全隊消耗品／箭矢已回補至出發帶量（共補 ${totalAdded.toLocaleString("zh-TW")} 件）`,
        });
      }
    }

    // 101F entrance spring (fountain) full heal
    if (floor === 101) {
      for (const actor of actors) {
        if (actor.state.activity.kind === "dead") continue;
        const d = derived(actor.state);
        const fnt = actor.towerSettings.fountain ?? { hpBelow: 100, spBelow: 100 };
        if (actor.state.character.hp * 100 <= d.maxHp * fnt.hpBelow || actor.state.character.sp * 100 <= d.maxSp * fnt.spBelow) {
          actor.state.character.hp = d.maxHp;
          actor.state.character.sp = d.maxSp;
          pushFloorLog({
            actor: actor.name,
            kind: "heal",
            key: true,
            text: `101F 入口泉水：${actor.name} HP／SP 全滿`,
            hp: d.maxHp,
            sp: d.maxSp,
          });
        }
      }
    }

    for (let wave = 0; wave < waveCount; wave++) {
      onProgress?.({
        trial: trialIndex + 1,
        trials,
        floor,
        endFloor: options.endFloor,
        ...(floor === 101 ? { wave: wave + 1 } : {}),
        stageLabel: floor === 101 ? `第 101 樓（第 ${wave + 1}/${waveCount} 波）` : `第 ${floor} 樓`,
      });

      if (floor === 101 && wave > 0) {
        const delayMs = TOWER.floor101.waves[wave]?.delayMs ?? 10_500;
        simTime += delayMs;
        for (const actor of actors) {
          if (actor.state.activity.kind !== "dead" && actor.state.activity.kind !== "stopped") {
            moveTime(actor.state, simTime);
          } else {
            actor.state.time = simTime;
          }
        }
      }

      const stage = towerStage(floor, stageRng, wave, options.floor100Thorns);
      const mapId = floor === 101 ? `tower_101_${wave}` : `tower_${floor}`;
      const spawns = [
        ...stage.required.map(r => ({ monsterId: r.monsterId, count: r.count })),
        ...stage.optional.map(r => ({ monsterId: r.monsterId, count: r.count })),
      ];
      activeRequiredIds = new Set(stage.required.map(r => r.monsterId));
      const floorBossIds = stage.required
        .filter(r => Boolean(MONSTERS.get(r.monsterId)?.boss || MONSTERS.get(r.monsterId)?.mvp))
        .map(r => r.monsterId);

      for (const r of stage.required) {
        floorMobTotal += r.count;
        const def = MONSTERS.get(r.monsterId);
        if (def?.boss || def?.mvp) floorBossNameSet.add(def.name);
        ensureMobStat(r.monsterId).total += r.count;
      }
      for (const r of stage.optional) {
        ensureMobStat(r.monsterId).total += r.count;
      }

      const stageMobSummary = stage.required
        .map(r => `${MONSTERS.get(r.monsterId)?.name ?? `#${r.monsterId}`}×${r.count}`)
        .join("、");
      pushFloorLog({
        kind: "system",
        key: true,
        text: floor === 101
          ? `進入第 101 樓 第 ${wave + 1}/${waveCount} 波（${stageMobSummary}）`
          : `進入第 ${floor} 樓（${stageMobSummary}）`,
      });
      if (floor === options.startFloor && wave === 0) {
        for (const actor of actors) {
          const wp = Math.round(weightPercent(actor.state) * 10) / 10;
          if (wp >= 90) {
            pushFloorLog({
              actor: actor.name,
              kind: "death",
              key: true,
              text: `⚠ ${actor.name} 進場負重 ${wp}%（達 90% 無法攻擊與施法！請減少藥水／箭矢數量或清空多餘背包道具）`,
            });
          }
          const wUid = actor.state.equipment.weapon;
          const wSt = wUid !== undefined ? actor.state.inventory.items.find(i => i.uid === wUid) : undefined;
          const wDef = wSt ? ITEMS.get(wSt.itemId) : undefined;
          if (wDef?.category === "equipment" && wDef.weaponType && TOWER_AMMO_WEAPONS.has(wDef.weaponType) && actor.state.equipment.ammo === undefined) {
            const ammoWord = wDef.weaponType === "grenade" ? "榴彈" : ["revolver", "rifle", "shotgun", "gatling"].includes(wDef.weaponType) ? "子彈" : "箭矢";
            pushFloorLog({
              actor: actor.name,
              kind: "death",
              key: true,
              text: `⚠ ${actor.name} 裝備 ${wDef.name} 但沒有${ammoWord}，無法攻擊！`,
            });
          }
        }
      }

      const tempMap: MapDef = {
        id: mapId,
        name: floor === 101 ? `魔物終結塔 101F 第${wave + 1}波` : `魔物終結塔 ${floor}F`,
        type: "dungeon",
        spawns,
        area: stage.area,
        connections: [],
        teleportAllowed: false,
        safe: false,
        travelFromTownMs: 0,
        description: "",
        instance: { monsterNoTeleport: true, noWarpPlayer: true, assistEngaged: true, expEven: true },
      };

      mapStore.set(mapId, tempMap);
      try {
        sharedMonsters = [];
        requiredKillsThisStage = 0;

        for (const actor of actors) {
          const s = actor.state;
          s.mapId = mapId;
          s.saveMap = mapId;
          s.monsters = sharedMonsters;
          s.nextMonsterUid = uidCounter;
          s.targetUid = null;
          s.ground = [];
          s.placed = [];
          s.summons = [];
          s.config = towerEngineConfig(actor.towerSettings, actor.idleConfig, mapId, floorBossIds);
          s.ai.autoEquipKey = undefined;
          s.ai.autoEquipUid = undefined;
          s.ai.searchSince = null;
          s.timers.nextAmbush = NEVER;
          s.time = simTime;
          if (s.activity.kind !== "dead" && s.activity.kind !== "stopped") {
            s.activity = { kind: "idle", until: simTime };
            s.timers.nextPlayerAttack = Math.max(s.timers.nextPlayerAttack, simTime);
          } else if (s.activity.kind === "dead") {
            s.activity = { kind: "dead", until: NEVER };
          }
        }

        if (floor === options.startFloor && wave === 0) {
          for (const actor of actors) {
            const rules = actor.state.config.skills;
            if (!rules.some(rule => SKILL_EFFECTS[rule.skill]?.type === "song")) continue;
            const statuses = autoRuleStatus(actor.state);
            for (const [index, rule] of rules.entries()) {
              if (SKILL_EFFECTS[rule.skill]?.type !== "song" || actor.performanceAudit.has(rule.skill)) continue;
              const name = towerSkillName(rule.skill);
              const required = SKILLS.get(rule.skill)?.weapons ?? [];
              const status = statuses[index];
              const weaponNames: Record<string, string> = { whip: "鞭子", instrument: "樂器" };
              const entryStatus = status === "武器不符" && required.length
                ? `武器不符（需要${required.map(type => weaponNames[type] ?? type).join("／")}）`
                : status ?? null;
              actor.performanceAudit.set(rule.skill, { skill: rule.skill, name, entryStatus, starts: 0 });
              if (entryStatus) {
                pushFloorLog({
                  actor: actor.name,
                  kind: "buff",
                  key: true,
                  text: `${actor.name} 進場歌舞檢查：${name} · ${entryStatus}`,
                });
              }
            }
          }
        }

        const remainingRequiredPoolCount = () =>
          tempMap.spawns.reduce((sum, sp) => sum + (activeRequiredIds.has(sp.monsterId) ? Math.max(0, sp.count) : 0), 0);

        const totalRequiredHp = () => {
          let hp = 0;
          for (const sp of tempMap.spawns) {
            if (activeRequiredIds.has(sp.monsterId) && sp.count > 0) {
              hp += sp.count * (MONSTERS.get(sp.monsterId)?.hp ?? 1);
            }
          }
          for (const m of sharedMonsters) {
            if (!m.masterUid && activeRequiredIds.has(m.monsterId) && m.hp > 0) {
              hp += m.hp;
            }
          }
          return hp;
        };

        const stageStart = simTime;
        let lastProgressAt = simTime;
        let bestRequiredHp = totalRequiredHp();
        let lastObservedKills = 0;
        let stallSinceProgress = newStallCount();
        const stallFullStage = newStallCount();
        const isReq = (id: number) => activeRequiredIds.has(id);

        const getKeyAudit = (actor: TowerActor, skill: string) => {
          let tot = actor.keySkillTotals.get(skill);
          if (!tot) { tot = newKeySkillAudit(skill); actor.keySkillTotals.set(skill, tot); }
          let fl = actor.floorKeySkills.get(skill);
          if (!fl) { fl = newKeySkillAudit(skill); actor.floorKeySkills.set(skill, fl); }
          return { tot, fl };
        };

        let stepActionLabel: string | null = null;
        let stepCastSkill: string | null = null;

        for (const actor of actors) {
          actor.emit = (ev: Record<string, unknown>) => {
            const type = String(ev.type || "");
            const hp = Math.max(0, Math.round(actor.state.character.hp));
            const sp = Math.max(0, Math.round(actor.state.character.sp));
            const floorAtMs = Math.max(0, simTime - floorStartTime);
            if (type === "found" || type === "ambush") {
              const mid = Number(ev.monsterId);
              const spEntry = tempMap.spawns.find(x => x.monsterId === mid && x.count > 0);
              if (spEntry) spEntry.count = Math.max(0, spEntry.count - 1);
              const mDef = MONSTERS.get(mid);
              const isBoss = Boolean(mDef?.boss || mDef?.mvp);
              const ms = ensureMobStat(mid);
              if (ms.firstEngageMs === null) ms.firstEngageMs = floorAtMs;
              pushFloorLog({
                actor: actor.name,
                kind: isBoss ? "monster" : "system",
                key: isBoss,
                text: type === "ambush"
                  ? `${actor.name} 遭 ${mDef?.name ?? `#${mid}`}${isBoss ? " [BOSS]" : ""} 主動突襲`
                  : `${actor.name} 遭遇 ${mDef?.name ?? `#${mid}`}${isBoss ? " [BOSS]" : ""}`,
                hp,
                sp,
              });
            } else if (type === "playerAttack" || type === "skillHit" || type === "homunAttack") {
              const dmg = Number(ev.damage ?? 0);
              if (dmg > 0) {
                actor.damageDealt += dmg;
                actor.floorDamageDealt += dmg;
              }
              countStall(stallSinceProgress, ev as never, isReq);
              countStall(stallFullStage, ev as never, isReq);
              const mid = Number(ev.monsterId);
              const mDef = MONSTERS.get(mid);
              const mName = mDef?.name ?? `#${mid}`;
              const result = String(ev.result ?? "");
              const skId = type === "skillHit" ? String(ev.skill ?? "") : "";
              if (type === "skillHit") {
                stepActionLabel = towerSkillName(skId);
                stepCastSkill = skId;
                if (KEY_AUDIT_SKILL_SET.has(skId)) {
                  const { tot, fl } = getKeyAudit(actor, skId);
                  if (dmg > 0 && result !== "miss" && result !== "guard") { tot.castOk++; fl.castOk++; }
                  else { tot.castNoEffect++; fl.castNoEffect++; }
                }
              } else if (type === "playerAttack") {
                stepActionLabel = "普攻";
              }
              // Track per-mob-species stats & arrow usage
              if (mid > 0) {
                const ms = ensureMobStat(mid);
                if (ms.firstEngageMs === null) ms.firstEngageMs = floorAtMs;
                if (result === "miss") ms.misses++;
                else if (result === "guard") ms.guards++;
                else if (dmg <= 0 && Number(ev.elementMod ?? 100) <= 0) ms.immunes++;
                else if (dmg > 0) {
                  ms.hits++;
                  ms.effectiveDamage += dmg;
                }
                if (type === "playerAttack" || type === "skillHit") {
                  const aUid = actor.state.equipment.ammo;
                  const aSt = aUid !== undefined ? actor.state.inventory.items.find(i => i.uid === aUid) : undefined;
                  if (aSt) {
                    const aName = ITEMS.get(aSt.itemId)?.name ?? `#${aSt.itemId}`;
                    ms.arrowsUsed[aName] = (ms.arrowsUsed[aName] ?? 0) + 1;
                    recordDepletionIfEmpty(actor, aSt.itemId, floor, floorAtMs, options.infiniteSupplies);
                  } else if (actor.ammoItemId) {
                    recordDepletionIfEmpty(actor, actor.ammoItemId, floor, floorAtMs, options.infiniteSupplies);
                  }
                }
              }
              const label = type === "skillHit"
                ? `${towerSkillName(skId)} Lv.${ev.lv ?? 1}`
                : type === "homunAttack" ? "生命體攻擊" : "普攻";
              let detail: string;
              if (result === "miss") detail = "落空";
              else if (result === "guard") detail = "被格擋";
              else if (dmg <= 0 && Number(ev.elementMod ?? 100) <= 0) detail = "屬性無效（0 傷害）";
              else {
                const critTag = result === "crit" || ev.crit === true ? " 爆擊" : "";
                const hpLeft = ev.hpLeft != null && mDef?.hp ? `（剩 ${Math.max(0, Math.round((Number(ev.hpLeft) * 100) / mDef.hp))}%）` : "";
                detail = `造成 ${dmg.toLocaleString("zh-TW")} 傷害${critTag}${hpLeft}`;
              }
              pushFloorLog({
                actor: actor.name,
                kind: "player",
                text: `${actor.name} ${label} → ${mName}：${detail}`,
                hp,
                sp,
              });
            } else if (type === "monsterAttack") {
              const mid = Number(ev.monsterId);
              const mName = MONSTERS.get(mid)?.name ?? `#${mid}`;
              const dmg = Number(ev.damage ?? 0);
              const res = String(ev.result ?? "");
              const detail = res === "miss" || res === "dodge" || res === "perfectDodge"
                ? "閃避"
                : res === "blocked"
                  ? `格擋${ev.blockedBy ? `（${towerSkillName(String(ev.blockedBy))}）` : ""}`
                  : `造成 ${dmg.toLocaleString("zh-TW")} 傷害`;
              pushFloorLog({
                actor: actor.name,
                kind: dmg > 0 ? "incoming" : "monster",
                text: `${mName} 普攻 → ${actor.name}：${detail}`,
                hp,
                sp,
              });
            } else if (type === "mobSkillCast") {
              const mid = Number(ev.monsterId);
              const mDef = MONSTERS.get(mid);
              const skName = towerSkillName(String(ev.skill ?? ""), mid);
              const castSec = ((Number(ev.castMs ?? 0)) / 1000).toFixed(1);
              pushFloorLog({
                actor: actor.name,
                kind: "monster",
                key: Boolean(mDef?.boss || mDef?.mvp),
                text: `${mDef?.name ?? `#${mid}`} 開始詠唱 ${skName}（${castSec}s）`,
                hp,
                sp,
              });
            } else if (type === "mobSkill") {
              countStall(stallSinceProgress, ev as never, isReq);
              countStall(stallFullStage, ev as never, isReq);
              const mid = Number(ev.monsterId);
              const mDef = MONSTERS.get(mid);
              const skName = towerSkillName(String(ev.skill ?? ""), mid);
              const dmg = Number(ev.damage ?? 0);
              const heal = Number(ev.heal ?? 0);
              const isBoss = Boolean(mDef?.boss || mDef?.mvp);
              const effectText = heal > 0
                ? `回復 ${heal.toLocaleString("zh-TW")} HP`
                : dmg > 0
                  ? `對 ${actor.name} 造成 ${dmg.toLocaleString("zh-TW")} 傷害`
                  : ev.result === "blocked"
                    ? `對 ${actor.name} 被擋下`
                    : ev.result === "miss"
                      ? `對 ${actor.name} 落空`
                      : "發動";
              pushFloorLog({
                actor: actor.name,
                kind: dmg > 0 ? "incoming" : "monster",
                key: isBoss || dmg >= 2000 || heal > 0,
                text: `${mDef?.name ?? `#${mid}`} 施放 ${skName} → ${effectText}`,
                hp,
                sp,
              });
            } else if (type === "devoted") {
              const by = String(ev.by ?? "");
              const dmg = Number(ev.damage ?? 0);
              pushFloorLog({
                actor: actor.name,
                kind: "buff",
                text: `🛡 ${actor.name} 受到的 ${dmg.toLocaleString("zh-TW")} 傷害由 ${by}（犧牲）代為承受`,
                hp,
                sp,
              });
            } else if (type === "dispelAlly") {
              if (ev.to !== undefined) {
                const ok = Boolean(ev.ok);
                stepActionLabel = "魔法效果解除";
                stepCastSkill = "SA_DISPELL";
                const { tot, fl } = getKeyAudit(actor, "SA_DISPELL");
                if (ok) { tot.castOk++; fl.castOk++; } else { tot.castNoEffect++; fl.castNoEffect++; }
                pushFloorLog({
                  actor: actor.name,
                  kind: "heal",
                  key: true,
                  text: `${actor.name} 對 ${ev.to} 施放 魔法效果解除 Lv.${ev.lv ?? 1}（${ok ? "成功" : "失敗／無效"}）`,
                  hp,
                  sp,
                });
              }
            } else if (type === "statusStart") {
              const mid = Number(ev.monsterId);
              const mName = MONSTERS.get(mid)?.name ?? `#${mid}`;
              const st = String(ev.status ?? "");
              pushFloorLog({
                actor: actor.name,
                kind: "monster",
                text: `${mName} 狀態：${STATUS_NAMES[st as MobStatusId] ?? st}`,
                hp,
                sp,
              });
            } else if (type === "ailmentStart") {
              const ail = String(ev.ailment ?? "");
              pushFloorLog({
                actor: actor.name,
                kind: "incoming",
                key: true,
                text: `${actor.name} 陷入異常：${AILMENT_NAMES[ail as keyof typeof AILMENT_NAMES] ?? ail}`,
                hp,
                sp,
              });
            } else if (type === "ailmentDamage") {
              const ail = String(ev.ailment ?? "");
              const dmg = Number(ev.damage ?? 0);
              pushFloorLog({
                actor: actor.name,
                kind: "incoming",
                text: `${actor.name} 受到 ${AILMENT_NAMES[ail as keyof typeof AILMENT_NAMES] ?? ail} 傷害 ${dmg.toLocaleString("zh-TW")}`,
                hp,
                sp,
              });
            } else if (type === "skillHeal") {
              const healHp = Number(ev.hp ?? 0);
              const healSp = Number(ev.sp ?? 0);
              if (healHp > 0) {
                actor.healingDone += healHp;
                actor.floorHealingDone += healHp;
              }
              const skId = String(ev.skill ?? "");
              if (ev.from === undefined) {
                stepActionLabel = towerSkillName(skId);
                stepCastSkill = skId;
                if (KEY_AUDIT_SKILL_SET.has(skId)) {
                  const { tot, fl } = getKeyAudit(actor, skId);
                  if (healHp > 0 || healSp > 0) { tot.castOk++; fl.castOk++; }
                  else { tot.castNoEffect++; fl.castNoEffect++; }
                }
              }
              const skName = towerSkillName(skId);
              const amt = healHp > 0 ? `+${healHp.toLocaleString("zh-TW")} HP` : healSp > 0 ? `+${healSp.toLocaleString("zh-TW")} SP` : "";
              pushFloorLog({
                actor: actor.name,
                kind: "heal",
                text: `${actor.name} 施放 ${skName} Lv.${ev.lv ?? 1}${amt ? `（${amt}）` : ""}`,
                hp,
                sp,
              });
            } else if (type === "support") {
              if (ev.to !== undefined) {
                const healHp = Number(ev.hp ?? 0);
                const healSp = Number(ev.sp ?? 0);
                if (healHp > 0) {
                  actor.healingDone += healHp;
                  actor.floorHealingDone += healHp;
                }
                const skId = String(ev.skill ?? "");
                stepActionLabel = towerSkillName(skId);
                stepCastSkill = skId;
                if (KEY_AUDIT_SKILL_SET.has(skId)) {
                  const { tot, fl } = getKeyAudit(actor, skId);
                  tot.castOk++;
                  fl.castOk++;
                }
                const targetName = String(ev.to);
                const skName = towerSkillName(skId);
                if (ev.revived === true) {
                  actor.revivesGiven++;
                  const targetActor = actors.find(a => a.name === targetName);
                  const td = targetActor ? derived(targetActor.state) : null;
                  const hpAfter = targetActor ? Math.round(targetActor.state.character.hp) : undefined;
                  const spAfter = targetActor ? Math.round(targetActor.state.character.sp) : undefined;
                  floorRevives.push({
                    memberId: targetActor?.id ?? targetName,
                    memberName: targetName,
                    method: "combat-resurrection",
                    byName: actor.name,
                    atMs: floorAtMs,
                    step: floorSteps,
                    ...(hpAfter !== undefined ? { hpAfter } : {}),
                    ...(spAfter !== undefined ? { spAfter } : {}),
                    ...(td ? { maxHp: Math.round(td.maxHp), maxSp: Math.round(td.maxSp) } : {}),
                  });
                  pushFloorLog({
                    actor: actor.name,
                    kind: "heal",
                    key: true,
                    text: `✚ ${actor.name} 對 ${targetName} 施放 ${skName} Lv.${ev.lv ?? 1}（戰鬥復活！起身 HP ${hpAfter ?? "?"}/${td ? Math.round(td.maxHp) : "?"} · SP ${spAfter ?? "?"}/${td ? Math.round(td.maxSp) : "?"}）`,
                    hp,
                    sp,
                  });
                } else {
                  const amt = healHp > 0 ? `+${healHp.toLocaleString("zh-TW")} HP` : healSp > 0 ? `+${healSp.toLocaleString("zh-TW")} SP` : "";
                  pushFloorLog({
                    actor: actor.name,
                    kind: healHp > 0 || healSp > 0 ? "heal" : "buff",
                    text: `${actor.name} 對 ${targetName} 施放 ${skName} Lv.${ev.lv ?? 1}${amt ? `（${amt}）` : ""}`,
                    hp,
                    sp,
                  });
                }
              }
            } else if (type === "buffStart") {
              const bid = String(ev.buffId ?? "");
              if (bid === "PERFORMING") {
                const performance = actor.state.buffs.find(b => b.id === bid)?.perform;
                if (performance && !performance.follower) {
                  const name = towerSkillName(performance.skill);
                  const isEns = Boolean(SONGS[performance.skill]?.ensemble);
                  const audit = actor.performanceAudit.get(performance.skill)
                    ?? { skill: performance.skill, name, entryStatus: null, starts: 0 };
                  audit.starts++;
                  actor.performanceAudit.set(performance.skill, audit);
                  pushFloorLog({
                    actor: actor.name,
                    kind: "buff",
                    key: true,
                    text: `${actor.name} ${isEns ? "發起合奏" : "開始演奏"} ${name} Lv.${performance.lv}`,
                    hp,
                    sp,
                  });
                }
              }
              if (bid) {
                if (bid === "MG_SAFETYWALL" && stepCastSkill !== "MG_SAFETYWALL") {
                  stepActionLabel = buffDisplayName(bid);
                  stepCastSkill = bid;
                  const { tot, fl } = getKeyAudit(actor, "MG_SAFETYWALL");
                  tot.castOk++;
                  fl.castOk++;
                }
                pushFloorLog({
                  actor: actor.name,
                  kind: "buff",
                  text: `${actor.name} 獲得狀態：${buffDisplayName(bid)}${ev.lv ? ` Lv.${ev.lv}` : ""}`,
                  hp,
                  sp,
                });
              }
            } else if (type === "ensembleJoin") {
              const skName = towerSkillName(String(ev.skill ?? ""));
              const leader = String(ev.by ?? "搭檔");
              pushFloorLog({
                actor: actor.name,
                kind: "buff",
                key: true,
                text: `${actor.name} 加入合奏 ${skName} Lv.${ev.lv ?? 1}（由 ${leader} 主導；僅主導者可用臨機應變中斷）`,
                hp,
                sp,
              });
            } else if (type === "buffEnd") {
              const bid = String(ev.buffId ?? "");
              if (bid) {
                actor.lastBuffEndedAt.set(bid, simTime);
                if (bid === "PERFORMING") {
                  pushFloorLog({
                    actor: actor.name,
                    kind: "buff",
                    text: `${actor.name} 結束演奏${ev.reason === "sp" ? "（SP 不足）" : "（效果殘留 20 秒）"}`,
                    hp,
                    sp,
                  });
                } else if (PROTECT_BUFF_IDS.has(bid)) {
                  pushFloorLog({
                    actor: actor.name,
                    kind: "buff",
                    text: `${actor.name} 保護結束：${buffDisplayName(bid)}`,
                    hp,
                    sp,
                  });
                }
              }
            } else if (type === "equip") {
              const itemId = Number(ev.itemId);
              const slot = String(ev.slot ?? "");
              const itemName = ITEMS.get(itemId)?.name ?? `#${itemId}`;
              const slotLabel = SLOT_NAMES[slot as keyof typeof SLOT_NAMES] ?? slot;
              pushFloorLog({
                actor: actor.name,
                kind: "equip",
                key: true,
                text: `${actor.name} 換裝 [${slotLabel}] → ${itemName}`,
                hp,
                sp,
              });
            } else if (type === "useItem") {
              const itemId = Number(ev.itemId);
              if (itemId > 0) {
                stepActionLabel = `使用${ITEMS.get(itemId)?.name ?? `#${itemId}`}`;
                actor.consumablesUsed.set(itemId, (actor.consumablesUsed.get(itemId) ?? 0) + 1);
                recordDepletionIfEmpty(actor, itemId, floor, floorAtMs, options.infiniteSupplies);
                const itemName = ITEMS.get(itemId)?.name ?? `#${itemId}`;
                const gainHp = Number(ev.hp ?? 0);
                const gainSp = Number(ev.sp ?? 0);
                const gain = [gainHp > 0 ? `+${gainHp} HP` : "", gainSp > 0 ? `+${gainSp} SP` : ""].filter(Boolean).join(" / ");
                pushFloorLog({
                  actor: actor.name,
                  kind: "heal",
                  text: `${actor.name} 使用 ${itemName}${gain ? `（${gain}）` : ""}`,
                  hp,
                  sp,
                });
              }
            } else if (type === "skillCast") {
              const sk = String(ev.skill || "");
              stepActionLabel = towerSkillName(sk);
              stepCastSkill = sk;
              if (sk === "ALL_RESURRECTION" || sk === "PR_SANCTUARY" || sk === "PR_MAGNUS" || sk === "MG_SAFETYWALL" || sk === "HP_BASILICA" || sk === "SA_DISPELL") {
                actor.consumablesUsed.set(BLUE_GEM_ID, (actor.consumablesUsed.get(BLUE_GEM_ID) ?? 0) + 1);
                recordDepletionIfEmpty(actor, BLUE_GEM_ID, floor, floorAtMs, options.infiniteSupplies);
              }
              if (Number(ev.castMs ?? 0) >= 300) {
                pushFloorLog({
                  actor: actor.name,
                  kind: "player",
                  text: `${actor.name} 詠唱 ${towerSkillName(sk)} Lv.${ev.lv ?? 1}（${(Number(ev.castMs) / 1000).toFixed(1)}s）`,
                  hp,
                  sp,
                });
              }
            } else if (type === "skillInterrupt") {
              const sk = String(ev.skill || "");
              if (KEY_AUDIT_SKILL_SET.has(sk)) {
                const { tot, fl } = getKeyAudit(actor, sk);
                tot.castNoEffect++;
                fl.castNoEffect++;
              }
              pushFloorLog({
                actor: actor.name,
                kind: "incoming",
                text: `${actor.name} 詠唱 ${towerSkillName(sk)} 被打斷`,
                hp,
                sp,
              });
            } else if (type === "stop") {
              // In Tower, never permanently halt a living member due to idle stop rules
              if (actor.state.character.hp > 0) {
                actor.state.pendingStop = null;
                actor.state.activity = { kind: "idle", until: simTime + 1000 };
              }
            } else if (type === "death") {
              actor.deaths++;
              const mid = ev.monsterId == null ? null : Number(ev.monsterId);
              const mName = mid != null ? (MONSTERS.get(mid)?.name ?? `#${mid}`) : "異常狀態";
              const skName = ev.skill ? towerSkillName(String(ev.skill), mid ?? undefined) : undefined;
              const dmg = ev.damage != null ? Number(ev.damage) : undefined;
              const hit = actor.lastIncomingHit;
              const diag = hit ? diagnoseDeathProtection(actor, hit, simTime, actorById) : null;
              const hpBefore = hit ? Math.round(hit.hpBefore) : undefined;
              const spBefore = hit ? Math.round(hit.spBefore) : undefined;
              const maxHp = hit ? Math.round(hit.maxHp) : Math.round(derived(actor.state).maxHp);
              const overkill = dmg != null && hpBefore != null ? Math.max(0, Math.round(dmg - hpBefore)) : undefined;
              floorDeaths.push({
                memberId: actor.id,
                memberName: actor.name,
                monsterId: mid,
                monsterName: mName,
                ...(skName ? { skill: skName } : {}),
                ...(dmg != null ? { damage: dmg } : {}),
                atMs: floorAtMs,
                step: floorSteps,
                ...(hpBefore !== undefined ? { hpBefore } : {}),
                ...(spBefore !== undefined ? { spBefore } : {}),
                maxHp,
                ...(overkill !== undefined ? { overkill } : {}),
                ...(hit?.attackType ? { attackType: hit.attackType } : {}),
                ...(hit?.element ? { element: hit.element } : {}),
                ...(hit?.armorElement ? { armorElement: hit.armorElement } : {}),
                ...(diag ? { protections: diag.protections, ailments: diag.ailments, protectionNote: diag.protectionNote } : {}),
              });
              const protBrief = diag?.protectionNote ? `｜${diag.protectionNote}` : "";
              pushFloorLog({
                actor: actor.name,
                kind: "death",
                key: true,
                text: `☠ ${actor.name} 陣亡（受擊前 HP ${hpBefore ?? "?"}/${maxHp}，被 ${mName}${skName ? ` 的 ${skName}` : ""}${hit?.attackType ? `[${hit.attackType}${hit.element ? `/${hit.element}` : ""}]` : ""}${dmg != null ? ` 造成 ${dmg.toLocaleString("zh-TW")} 傷害` : ""} 擊倒${protBrief}）`,
                hp: 0,
                sp,
              });
            }
          };
        }

        const MAX_STEPS = 250_000;
        let stageCleared = false;
        for (let step = 0; step < MAX_STEPS; step++) {
          const living = actors.filter(a => a.state.activity.kind !== "dead" && a.state.activity.kind !== "stopped");
          if (!living.length) {
            floorStatus = "wipe";
            break;
          }

          const poolLeft = remainingRequiredPoolCount();
          const activeReqLeft = sharedMonsters.some(m => !m.masterUid && activeRequiredIds.has(m.monsterId) && m.hp > 0);
          if (poolLeft === 0 && !activeReqLeft) {
            stageCleared = true;
            break;
          }

          const curHp = totalRequiredHp();
          if (requiredKillsThisStage > lastObservedKills || curHp < bestRequiredHp) {
            lastObservedKills = requiredKillsThisStage;
            if (curHp < bestRequiredHp) bestRequiredHp = curHp;
            lastProgressAt = simTime;
            stallSinceProgress = newStallCount();
          }

          if (simTime - lastProgressAt >= STALL_MS) {
            floorStatus = "stuck";
            floorStallWhy = stallWhy(stallSinceProgress);
            floorStallCounts = stallSinceProgress;
            break;
          }
          if (simTime - stageStart >= FLOOR_CAP_MS) {
            floorStatus = "floorCap";
            floorStallWhy = stallWhy(stallFullStage);
            floorStallCounts = stallFullStage;
            break;
          }

          const deadline = Math.min(lastProgressAt + STALL_MS, stageStart + FLOOR_CAP_MS);
          let nextT = NEVER;
          let chosen: TowerActor | null = null;
          for (const actor of living) {
            const nt = nextEventTime(actor.state);
            if (nt < nextT) {
              nextT = nt;
              chosen = actor;
            }
          }

          if (!chosen || !Number.isFinite(nextT) || nextT === NEVER) {
            simTime = deadline;
            floorStatus = simTime - stageStart >= FLOOR_CAP_MS ? "floorCap" : "stuck";
            floorStallWhy = stallWhy(stallSinceProgress);
            floorStallCounts = stallSinceProgress;
            break;
          }

          if (nextT > deadline) {
            simTime = deadline;
            floorStatus = simTime - stageStart >= FLOOR_CAP_MS ? "floorCap" : "stuck";
            floorStallWhy = stallWhy(stallSinceProgress);
            floorStallCounts = stallSinceProgress;
            break;
          }

          const prevSimTime = simTime;
          simTime = Math.max(simTime, nextT);
          const dt = simTime - prevSimTime;
          if (dt > 0) {
            // Classify floor wall-clock time & active per-mob combat time & Sniper Sharp Shooting SP-starved ratio
            const engagedMobIds = new Set<number>();
            let anyFighting = false;
            let anySearchMove = false;
            let anyWaitSit = false;
            for (const actor of living) {
              const st = actor.state;
              const tgt = st.targetUid != null ? sharedMonsters.find(m => m.uid === st.targetUid && m.hp > 0) : undefined;
              if (st.activity.kind === "casting" || (tgt && tgt.arriveAt <= prevSimTime)) {
                anyFighting = true;
                if (tgt) engagedMobIds.add(tgt.monsterId);
              } else if (st.activity.kind === "searching" || st.activity.kind === "approaching" || (tgt && tgt.arriveAt > prevSimTime)) {
                anySearchMove = true;
              } else if (st.activity.kind === "sitting" || st.activity.kind === "idle") {
                anyWaitSit = true;
              }
              // Track Sniper SN_SHARPSHOOTING SP-starved combat time ratio
              if (tgt) {
                const sharpRule = st.config.skills.find(r => r.skill === "SN_SHARPSHOOTING" && r.use === "attack" && r.enabled !== false);
                if (sharpRule) {
                  actor.sharpCombatMs += dt;
                  const ad = derived(st);
                  const spPct = ad.maxSp > 0 ? (st.character.sp * 100) / ad.maxSp : 0;
                  const skDef = SKILLS.get("SN_SHARPSHOOTING");
                  const lvIdx = Math.max(0, Math.min((sharpRule.lv ?? 5) - 1, 9));
                  const baseCost = Array.isArray(skDef?.sp) ? (skDef!.sp[lvIdx] ?? 30) : (typeof skDef?.sp === "number" ? skDef.sp : 30);
                  if (st.character.sp < baseCost || spPct < (sharpRule.percent ?? 0)) {
                    actor.sharpNoSpMs += dt;
                  }
                }
              }
            }
            if (anyFighting) floorTimeBreakdown.combatMs += dt;
            else if (anySearchMove) floorTimeBreakdown.searchMoveMs += dt;
            else if (anyWaitSit) floorTimeBreakdown.waitSitMs += dt;
            else floorTimeBreakdown.otherMs += dt;
            for (const mid of engagedMobIds) {
              ensureMobStat(mid).activeCombatMs += dt;
            }
          }

          for (const actor of actors) {
            if (actor.state.activity.kind !== "dead" && actor.state.activity.kind !== "stopped") {
              moveTime(actor.state, simTime);
            } else {
              actor.state.time = simTime;
            }
          }

          // Sample key-skill rule readiness BEFORE processAt (throttled to <= 1 check / 400ms per actor for speed)
          let preKeyAudit: { skill: string; reason: string | null; isBusy: boolean }[] | null = null;
          if (simTime - chosen.lastAuditCheckAt >= 400 && sharedMonsters.some(m => m.hp > 0)) {
            const keyIndices: { idx: number; skill: string }[] = [];
            for (let ri = 0; ri < chosen.state.config.skills.length; ri++) {
              const r = chosen.state.config.skills[ri];
              if (r.enabled !== false && KEY_AUDIT_SKILL_SET.has(r.skill)) {
                keyIndices.push({ idx: ri, skill: r.skill });
              }
            }
            if (keyIndices.length) {
              chosen.lastAuditCheckAt = simTime;
              const isBusy = chosen.state.activity.kind === "casting" || chosen.state.timers.nextPlayerAttack > simTime;
              const statuses = isBusy ? null : autoRuleStatus(chosen.state);
              preKeyAudit = keyIndices.map(k => ({
                skill: k.skill,
                reason: statuses ? statuses[k.idx] : "冷卻或詠唱中",
                isBusy,
              }));
            }
          }

          stepActionLabel = null;
          stepCastSkill = null;
          floorSteps++;
          processAt(chosen.state, chosen.emit as Ally["emit"]);

          // Reconcile key-skill audit against what chosen actually did this step
          if (preKeyAudit && (stepActionLabel || preKeyAudit[0]?.isBusy)) {
            for (const item of preKeyAudit) {
              if (stepCastSkill === item.skill) continue; // actually cast this step (already counted)
              const { tot, fl } = getKeyAudit(chosen, item.skill);
              if (item.isBusy) {
                tot.busyOrCd++; fl.busyOrCd++;
              } else if (item.reason === null) {
                tot.preempted++; fl.preempted++;
                if (stepActionLabel) {
                  tot.preemptedBy[stepActionLabel] = (tot.preemptedBy[stepActionLabel] ?? 0) + 1;
                  fl.preemptedBy[stepActionLabel] = (fl.preemptedBy[stepActionLabel] ?? 0) + 1;
                }
              } else {
                const bucket = classifyRuleReason(item.reason);
                tot[bucket]++; fl[bucket]++;
              }
            }
          }

          // Sync shared monsters & monster UID counter across all party members
          sharedMonsters = chosen.state.monsters;
          uidCounter = Math.max(uidCounter, chosen.state.nextMonsterUid);
          checkBossTargetSwitches(undefined, chosen, stepCastSkill);
          for (const actor of actors) {
            actor.state.monsters = sharedMonsters;
            actor.state.nextMonsterUid = uidCounter;
            if (actor.state.activity.kind === "dead") {
              actor.state.activity = { kind: "dead", until: NEVER };
            }
            if (options.infiniteSupplies) {
              topUpInfiniteSupplies(actor);
            }
          }

          if (step === MAX_STEPS - 1) {
            floorStatus = "floorCap";
            floorStallWhy = stallWhy(stallFullStage);
            floorStallCounts = stallFullStage;
          }
        }

        if (!stageCleared) {
          const remMap = new Map<number, { count: number; hpSum: number; maxHpSum: number }>();
          for (const sp of tempMap.spawns) {
            if (activeRequiredIds.has(sp.monsterId) && sp.count > 0) {
              const defHp = MONSTERS.get(sp.monsterId)?.hp ?? 1;
              const prev = remMap.get(sp.monsterId) ?? { count: 0, hpSum: 0, maxHpSum: 0 };
              prev.count += sp.count;
              prev.hpSum += sp.count * defHp;
              prev.maxHpSum += sp.count * defHp;
              remMap.set(sp.monsterId, prev);
            }
          }
          for (const m of sharedMonsters) {
            if (!m.masterUid && activeRequiredIds.has(m.monsterId) && m.hp > 0) {
              const defHp = MONSTERS.get(m.monsterId)?.hp ?? 1;
              const prev = remMap.get(m.monsterId) ?? { count: 0, hpSum: 0, maxHpSum: 0 };
              prev.count += 1;
              prev.hpSum += m.hp;
              prev.maxHpSum += defHp;
              remMap.set(m.monsterId, prev);
            }
          }
          floorRemaining = [...remMap.entries()].map(([monsterId, info]) => ({
            monsterId,
            name: MONSTERS.get(monsterId)?.name ?? `#${monsterId}`,
            count: info.count,
            hpPct: info.maxHpSum > 0 ? Math.round((info.hpSum * 1000) / info.maxHpSum) / 10 : undefined,
          }));
        }
      } finally {
        mapStore.delete(mapId);
      }

      if (floorStatus !== "cleared") break;
    }

    // Between-floor door delay & door revive (only if floor cleared and more floors remain)
    sharedMonsters = [];
    for (const actor of actors) actor.state.monsters = sharedMonsters;

    if (floorStatus === "cleared") {
      highestClearedFloor = floor;
      if (floor < options.endFloor) {
        simTime += TOWER.doorDelayMs;
        for (const actor of actors) {
          if (actor.state.activity.kind !== "dead" && actor.state.activity.kind !== "stopped") {
            moveTime(actor.state, simTime);
          } else {
            actor.state.time = simTime;
          }
        }
        const doorRes = runDoorRevives(actors, simTime, floor, floorStartTime, floorSteps, options.infiniteSupplies);
        simTime = doorRes.timeAfter;
        floorRevives.push(...doorRes.revives);
        for (const rv of doorRes.revives) {
          const vitalsTag = rv.hpAfter != null ? `（起身 HP ${rv.hpAfter}/${rv.maxHp ?? "?"} · SP ${rv.spAfter ?? "?"}/${rv.maxSp ?? "?"}）` : "";
          pushFloorLog({
            actor: rv.byName || rv.memberName,
            kind: rv.method === "unrevived" ? "death" : "heal",
            key: true,
            text: rv.method === "door-resurrection"
              ? `✚ 門後復活：${rv.byName} 以復活術救回 ${rv.memberName}${vitalsTag}`
              : rv.method === "door-leaf"
                ? `✚ 門後復活：${rv.byName} 使用天地樹葉子救回 ${rv.memberName}${vitalsTag}`
                : `⚠ ${rv.memberName} 門後未能復活（待下一分段檢查點歸隊）`,
          });
        }

        const aliveAfterDoor = actors.filter(a => a.state.activity.kind !== "dead" && a.state.activity.kind !== "stopped").length;
        if (aliveAfterDoor < options.minAlive) {
          floorStatus = "retreat";
        }
      }
      pushFloorLog({
        kind: "system",
        key: true,
        text: `✓ 通過第 ${floor} 樓（共 ${floorSteps} 步，耗時 ${((simTime - floorStartTime) / 1000).toFixed(1)} 秒）`,
      });
    } else {
      pushFloorLog({
        kind: "death",
        key: true,
        text: floorStatus === "wipe"
          ? `✕ 第 ${floor} 樓全隊陣亡（共 ${floorSteps} 步）`
          : `✕ 第 ${floor} 樓結束（${floorStatus}，共 ${floorSteps} 步）`,
      });
    }

    // Compute post-revive survival within this floor
    for (const rv of floorRevives) {
      if (rv.method === "unrevived" || rv.atMs == null) continue;
      const reviveAt = rv.atMs;
      const nextDeath = floorDeaths.find(d => d.memberId === rv.memberId && (
        d.atMs > reviveAt || (d.atMs === reviveAt && (d.step ?? -1) > (rv.step ?? -1))
      ));
      if (nextDeath) {
        rv.nextDeathAfterSec = Math.round(((nextDeath.atMs - rv.atMs) / 1000) * 10) / 10;
        rv.survivedFloor = false;
      } else {
        rv.nextDeathAfterSec = null;
        rv.survivedFloor = true;
      }
    }

    activeFloorPushLog = null;
    activeFloorMobStats = null;
    activeCheckBossSwitches = null;
    const aliveAfter = actors.filter(a => a.state.activity.kind !== "dead" && a.state.activity.kind !== "stopped").length;
    const floorKeySkillAudits = actors
      .filter(a => a.floorKeySkills.size > 0)
      .map(a => ({ memberName: a.name, skills: [...a.floorKeySkills.values()] }));
    const deathWindowLogs = deathWindowMap.size
      ? [...deathWindowMap.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v)
      : undefined;
    const mobList = floorMobStats.size
      ? [...floorMobStats.values()].sort((a, b) => Number(b.isBoss) - Number(a.isBoss) || b.activeCombatMs - a.activeCombatMs)
      : undefined;
    const hitStats = mobList
      ? mobList.reduce(
          (acc, m) => {
            acc.hits += m.hits;
            acc.misses += m.misses;
            acc.guards += m.guards;
            acc.immunes += m.immunes;
            acc.effectiveDamage += m.effectiveDamage;
            return acc;
          },
          { hits: 0, misses: 0, guards: 0, immunes: 0, effectiveDamage: 0 },
        )
      : undefined;
    floorReports.push({
      floor,
      segmentFrom: seg.from,
      segmentTo: seg.to,
      isBossFloor: floorBossNameSet.size > 0 || floor === 99 || floor === 100 || floor === 101,
      bossNames: [...floorBossNameSet],
      mobTotal: floorMobTotal,
      status: floorStatus,
      elapsedMs: simTime - floorStartTime,
      damageDealt: actors.reduce((s, a) => s + a.floorDamageDealt, 0),
      damageTaken: actors.reduce((s, a) => s + a.floorDamageTaken, 0),
      healingDone: actors.reduce((s, a) => s + a.floorHealingDone, 0),
      deaths: floorDeaths,
      revives: floorRevives,
      ...(floorBossSwitches.length ? { bossSwitches: floorBossSwitches } : {}),
      ...(mobList ? { mobBreakdown: mobList } : {}),
      ...(hitStats ? { hitStats } : {}),
      timeBreakdown: floorTimeBreakdown,
      ...(floorKeySkillAudits.length ? { keySkillAudits: floorKeySkillAudits } : {}),
      ...(floorStallWhy ? { stallWhy: floorStallWhy, stallReasons: floorStallWhy.map(w => TOWER_STALL_TEXT[w]) } : {}),
      ...(floorStallCounts ? { stallCounts: floorStallCounts } : {}),
      ...(floorRemaining ? { remainingMobs: floorRemaining } : {}),
      aliveAfter,
      steps: floorSteps,
      logTotal: floorLogTotal,
      logs: floorLogs,
      ...(deathWindowLogs ? { deathWindowLogs } : {}),
    });

    if (floorStatus !== "cleared") {
      outcome = floorStatus;
      stoppedAtFloor = floor;
      if (floorStatus === "wipe") {
        stopReasonText = `第 ${floor} 樓全隊陣亡（團滅）`;
      } else if (floorStatus === "stuck") {
        const whyText = (floorStallWhy ?? []).map(w => TOWER_STALL_TEXT[w]).join("；");
        stopReasonText = `第 ${floor} 樓連續 30 分鐘無進展：${whyText || "傷害不足"}`;
      } else if (floorStatus === "floorCap") {
        const whyText = (floorStallWhy ?? []).map(w => TOWER_STALL_TEXT[w]).join("；");
        stopReasonText = `第 ${floor} 樓超過 60 分鐘上限：${whyText || "清怪速度過慢"}`;
      } else if (floorStatus === "retreat") {
        stopReasonText = `第 ${floor} 樓打完後存活人數低於 ${options.minAlive} 人，觸發撤退`;
      }
      break;
    }
  }

  for (const actor of actors) {
    attachPartyHooks(actor.state, null);
  }

  const totalDamageDealt = actors.reduce((s, a) => s + a.damageDealt, 0);
  const elapsedSec = Math.max(0.001, simTime / 1000);
  const memberReports: TowerMemberReport[] = actors.map(a => {
    const d = derived(a.state);
    // Combine tracked consumablesUsed with actual ammo / item inventory deltas (when not infiniteSupplies)
    const usedMap = new Map<number, number>(a.consumablesUsed);
    if (!options.infiniteSupplies) {
      for (const [itemId, startQty] of a.initialItemCounts) {
        const endQty = countItem(a.state.inventory, itemId);
        const delta = startQty - endQty;
        if (delta > (usedMap.get(itemId) ?? 0)) {
          usedMap.set(itemId, delta);
        }
      }
    }
    const trackedSupplyIds = new Set<number>([
      ...usedMap.keys(),
      ...a.autoRefilled.keys(),
      ...a.firstDepleted.keys(),
      ...(a.towerSettings.hpPotion?.items ?? []),
      ...(a.towerSettings.spPotion?.items ?? []),
      ...(a.towerSettings.buffPotion?.items ?? []),
      ...(a.towerSettings.cureItems ?? []),
      ...(a.ammoItemId ? [a.ammoItemId] : []),
      ...(a.initialItemCounts.has(BLUE_GEM_ID) ? [BLUE_GEM_ID] : []),
      ...(a.initialItemCounts.has(YGG_LEAF_ID) ? [YGG_LEAF_ID] : []),
    ]);
    const supplyLedger: TowerSupplyLedgerEntry[] = [...trackedSupplyIds]
      .filter(id => id > 0)
      .map(itemId => {
        const startQty = a.initialItemCounts.get(itemId) ?? 0;
        const autoRefillQty = a.autoRefilled.get(itemId) ?? 0;
        const endQty = countItem(a.state.inventory, itemId);
        // Exact conservation-of-inventory balance: start + autoRefill - used = end
        const usedQty = Math.max(0, startQty + autoRefillQty - endQty);
        const dep = a.firstDepleted.get(itemId);
        return {
          itemId,
          name: ITEMS.get(itemId)?.name ?? `#${itemId}`,
          startQty,
          autoRefillQty,
          usedQty,
          endQty,
          depleted: !options.infiniteSupplies && startQty > 0 && endQty === 0,
          ...(dep ? { firstDepletedFloor: dep.floor, firstDepletedAtMs: dep.atMs } : {}),
        };
      })
      .filter(x => x.startQty > 0 || x.autoRefillQty > 0 || x.usedQty > 0)
      .sort((x, y) => Number(y.depleted) - Number(x.depleted) || y.usedQty - x.usedQty);

    const supplyAudit = supplyLedger.map(x => ({
      itemId: x.itemId,
      name: x.name,
      startQty: x.startQty,
      endQty: x.endQty,
      usedQty: x.usedQty,
      depleted: x.depleted,
    }));

    const sharpNoSpCombatPct = a.sharpCombatMs > 0
      ? Math.round((a.sharpNoSpMs * 1000) / a.sharpCombatMs) / 10
      : null;

    return {
      id: a.id,
      name: a.name,
      rawName: a.rawName,
      slotIndex: a.slotIndex,
      job: a.state.character.job,
      baseLv: a.state.character.baseLv,
      jobLv: a.state.character.jobLv,
      mode: a.effectiveMode,
      maxHp: d.maxHp,
      maxSp: d.maxSp,
      baseStats: { ...a.state.character.stats },
      combatStats: a.startCombatStats,
      equipment: a.startEquipment,
      damageDealt: a.damageDealt,
      dps: a.damageDealt / elapsedSec,
      damageShare: totalDamageDealt > 0 ? a.damageDealt / totalDamageDealt : 0,
      damageTaken: a.damageTaken,
      healingDone: a.healingDone,
      kills: a.kills,
      deaths: a.deaths,
      revivesGiven: a.revivesGiven,
      consumablesUsed: supplyLedger
        .filter(x => x.usedQty > 0)
        .map(x => ({ itemId: x.itemId, name: x.name, qty: x.usedQty })),
      supplyAudit,
      supplyLedger,
      ...(a.performanceAudit.size ? { performanceAudit: [...a.performanceAudit.values()] } : {}),
      ...(a.keySkillTotals.size ? { keySkillAudit: [...a.keySkillTotals.values()] } : {}),
      ...(sharpNoSpCombatPct !== null ? { sharpNoSpCombatPct, sharpCombatMs: a.sharpCombatMs, sharpNoSpMs: a.sharpNoSpMs } : {}),
      effectiveSettings: structuredClone(a.towerSettings),
      resolvedNames: collectResolvedNamesForSettings(a.state, a.towerSettings),
      endingHp: Math.max(0, a.state.character.hp),
      endingSp: Math.max(0, a.state.character.sp),
      aliveAtEnd: a.state.activity.kind !== "dead",
      startWeightPercent: a.startWeightPercent,
    };
  });

  return {
    trial: trialIndex + 1,
    seed,
    outcome,
    startFloor: options.startFloor,
    endFloor: options.endFloor,
    highestClearedFloor,
    stoppedAtFloor,
    totalElapsedMs: simTime,
    totalSteps: floorReports.reduce((s, f) => s + f.steps, 0),
    totalDeaths: actors.reduce((s, a) => s + a.deaths, 0),
    floors: floorReports,
    members: memberReports,
    stopReasonText,
  };
}

export function simulateTower(
  partyMembers: TowerMemberInput[],
  options: TowerSimOptions = {},
  onProgress?: (p: TowerProgress) => void,
) {
  if (!Array.isArray(partyMembers) || partyMembers.length < 1 || partyMembers.length > 12) {
    throw new Error("隊伍人數須為 1～12 人。");
  }
  const startFloor = Math.max(1, Math.min(TOWER_TOP, Math.trunc(options.startFloor ?? 1)));
  const endFloor = Math.max(startFloor, Math.min(TOWER_TOP, Math.trunc(options.endFloor ?? TOWER_TOP)));
  const trials = Math.max(1, Math.min(10, Math.trunc(options.trials ?? 1)));
  const seed = (options.seed ?? 20261207) >>> 0;
  const minAlive = Math.max(1, Math.min(partyMembers.length, Math.trunc(options.minAlive ?? 1)));

  const logMode = options.logMode === "full" || options.logMode === "compact" ? options.logMode : "standard";

  const refillEveryNFloors = options.infiniteSupplies
    ? 0
    : Math.max(0, Math.min(50, Math.trunc(options.refillEveryNFloors ?? 0)));

  const resolvedOpts = {
    startFloor,
    endFloor,
    minAlive,
    fullRecoveryOnStart: options.fullRecoveryOnStart !== false,
    infiniteSupplies: Boolean(options.infiniteSupplies),
    refillEveryNFloors,
    floor100Thorns: Boolean(options.floor100Thorns),
    logMode,
  };

  const runs: TowerTrialResult[] = [];
  for (let i = 0; i < trials; i++) {
    runs.push(runSingleTrial(partyMembers, resolvedOpts, i, trials, (seed + 7919 * i) >>> 0, onProgress));
  }

  const clearedCount = runs.filter(r => r.outcome === "cleared").length;
  const highestFloors = runs.map(r => r.highestClearedFloor);
  const stopDistribution = new Map<number, { floor: number; count: number; outcomes: Record<string, number> }>();
  for (const r of runs) {
    if (r.stoppedAtFloor != null) {
      const entry = stopDistribution.get(r.stoppedAtFloor) ?? { floor: r.stoppedAtFloor, count: 0, outcomes: {} };
      entry.count++;
      entry.outcomes[r.outcome] = (entry.outcomes[r.outcome] ?? 0) + 1;
      stopDistribution.set(r.stoppedAtFloor, entry);
    }
  }

  return {
    startFloor,
    endFloor,
    trials,
    partySize: partyMembers.length,
    minAlive: resolvedOpts.minAlive,
    infiniteSupplies: resolvedOpts.infiniteSupplies,
    refillEveryNFloors: resolvedOpts.refillEveryNFloors,
    floor100Thorns: resolvedOpts.floor100Thorns,
    logMode: resolvedOpts.logMode,
    summary: {
      clearRate: clearedCount / trials,
      clearedCount,
      avgHighestFloor: highestFloors.reduce((a, b) => a + b, 0) / trials,
      minHighestFloor: Math.min(...highestFloors),
      maxHighestFloor: Math.max(...highestFloors),
      avgElapsedMs: runs.reduce((s, r) => s + r.totalElapsedMs, 0) / trials,
      avgDeaths: runs.reduce((s, r) => s + r.totalDeaths, 0) / trials,
      stopDistribution: [...stopDistribution.values()].sort((a, b) => b.count - a.count || a.floor - b.floor),
    },
    runs,
  };
}
