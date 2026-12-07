// SPDX-License-Identifier: GPL-3.0-only
import { createGameState, type GameState, type ActiveMonster } from "./src/game/sim/state";
import { attachPartyHooks, derived, moveTime, nextEventTime, observeDamage, processAt, weightPercent, type PartyHooks, type Ally } from "./src/game/sim/engine";
import { TOWER, TOWER_TOP, towerStage, towerSegments, segmentOf } from "./src/game/tower/data";
import { towerSettingsFromIdle, towerEngineConfig, type TowerMemberSettings } from "./src/game/tower/settings";
import { countStall, newStallCount, stallWhy, TOWER_STALL_TEXT, type TowerStallCount, type TowerStallWhy } from "./src/game/tower/stall";
import { defaultAutoConfig, type AutoConfig, type AutoSkill } from "./src/game/ai/config";
import { MONSTERS, type MonsterDef } from "./src/game/data/monsters";
import { INSTANCE_MONSTER_LIST } from "./src/game/data/instance";
import { MAPS, type MapDef } from "./src/game/data/maps";
import { ITEMS, registerItemDefs } from "./src/game/data/items";
import { SKILLS } from "./src/game/data/skills";
import { canAttackWithSkill } from "./src/game/combat/skillEffects";
import { PET_INTIMATE, petOf } from "./src/game/data/pets";
import { createRng } from "./src/game/core/rng";
import { NEVER } from "./src/game/config/gameplay";
import { addItem, countItem, removeItem } from "./src/game/items/inventory";
import { SP_REGEN_INTERVAL_MS } from "./src/game/character/stats";
import type { GameSnapshot } from "./src/game/view";
import type { EquipSlot } from "./src/game/core/types";

for (const mob of INSTANCE_MONSTER_LIST) {
  if (!MONSTERS.has(mob.id)) (MONSTERS as Map<number, MonsterDef>).set(mob.id, mob);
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
const TWO_HANDED_WEAPON_TYPES = new Set(["2h_sword", "2h_spear", "2h_axe", "2h_staff", "bow", "katar", "huuma"]);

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

export interface TowerSimOptions {
  startFloor?: number;
  endFloor?: number;
  trials?: number;
  seed?: number;
  minAlive?: number;
  fullRecoveryOnStart?: boolean;
  infiniteSupplies?: boolean;
  floor100Thorns?: boolean;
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
}

export interface TowerReviveEvent {
  memberId: string;
  memberName: string;
  method: "combat-resurrection" | "door-resurrection" | "door-leaf" | "segment-reset" | "unrevived";
  byName?: string;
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
  stallWhy?: TowerStallWhy[];
  stallReasons?: string[];
  stallCounts?: TowerStallCount;
  remainingMobs?: { monsterId: number; name: string; count: number; hpPct?: number }[];
  aliveAfter: number;
}

export interface TowerMemberReport {
  id: string;
  name: string;
  job: string;
  baseLv: number;
  maxHp: number;
  maxSp: number;
  damageDealt: number;
  dps: number;
  damageShare: number;
  damageTaken: number;
  healingDone: number;
  kills: number;
  deaths: number;
  revivesGiven: number;
  consumablesUsed: { itemId: number; name: string; qty: number }[];
  endingHp: number;
  endingSp: number;
  aliveAtEnd: boolean;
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

  return {
    topFloor: TOWER_TOP,
    segments: towerSegments(),
    stallMs: STALL_MS,
    floorCapMs: FLOOR_CAP_MS,
    doorDelayMs: TOWER.doorDelayMs,
    floors,
    hpPotions: [547, 504, 522, 608, 607, 503, 502, 501].map(pickItem).filter(Boolean),
    spPotions: [505, 526, 608, 607, 522].map(pickItem).filter(Boolean),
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

function ensureInventoryItem(state: GameState, itemId: number, targetQty: number) {
  if (!Number.isFinite(targetQty) || targetQty <= 0) return;
  if (!ITEMS.has(itemId)) return;
  const have = countItem(state.inventory, itemId);
  const need = Math.floor(targetQty) - have;
  if (need > 0) {
    addItem(state.inventory, itemId, need);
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
    settings = structuredClone(member.towerSettings);
  } else if (mode === "idle") {
    settings = towerSettingsFromIdle(idleConfig);
  } else {
    settings = buildAutoTowerSettings(state, member, partySize);
  }
  // Apply optional per-member supply/behavior overrides on top cleanly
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
    // Only allow skillOnly when the member actually has an attack skill, otherwise engine stops immediately on first mob
    settings.skillOnly = sup.skillOnly && settings.skills.some(s => s.use === "attack");
  } else if (settings.skillOnly && !settings.skills.some(s => s.use === "attack")) {
    settings.skillOnly = false;
  }
  // Keep loot off during simulation to avoid pointless ground pickup animation stalls when noIncome = true
  settings.loot = { auto: false };
  return settings;
}

interface TowerActor {
  id: string;
  name: string;
  input: TowerMemberInput;
  state: GameState;
  idleConfig: AutoConfig;
  towerSettings: TowerMemberSettings;
  emit: (ev: Record<string, unknown>) => void;
  damageDealt: number;
  damageTaken: number;
  healingDone: number;
  kills: number;
  deaths: number;
  revivesGiven: number;
  consumablesUsed: Map<number, number>;
  floorDamageDealt: number;
  floorDamageTaken: number;
  floorHealingDone: number;
  ammoItemId?: number;
  initialItemCounts: Map<number, number>;
}

function setupActor(member: TowerMemberInput, seed: number, partySize: number): TowerActor {
  const snap = member.snapshot;
  registerItemDefs(snap.heldItems ?? []);
  const name = (member.name || snap.character.name || "隊員").trim();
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
  if (needsCart) state.cart = { items: [], nextUid: 1 };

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
  const chosenAmmo = member.scenario?.ammoItemId;
  let ammoItemId = chosenAmmo;
  if (chosenAmmo !== undefined && ITEMS.get(chosenAmmo)?.category === "ammo") {
    const qty = Math.max(1000, sup.ammoQty ?? 5000);
    ensureInventoryItem(state, chosenAmmo, qty);
    const stack = state.inventory.items.find(i => i.itemId === chosenAmmo && i.qty > 0);
    if (stack) state.equipment.ammo = stack.uid;
  } else if (state.equipment.ammo !== undefined) {
    const st = state.inventory.items.find(i => i.uid === state.equipment.ammo);
    if (st) {
      ammoItemId = st.itemId;
      if ((sup.ammoQty ?? 0) > 0) ensureInventoryItem(state, st.itemId, sup.ammoQty!);
    }
  } else if (state.equipment.weapon !== undefined) {
    const wSt = state.inventory.items.find(i => i.uid === state.equipment.weapon);
    const wDef = wSt ? ITEMS.get(wSt.itemId) : undefined;
    if (wDef?.category === "equipment" && (wDef.weaponType === "bow" || wDef.weaponType === "instrument" || wDef.weaponType === "whip")) {
      const defaultArrow = 1750; // Arrow
      ammoItemId = defaultArrow;
      ensureInventoryItem(state, defaultArrow, Math.max(2000, sup.ammoQty ?? 5000));
      const aStack = state.inventory.items.find(i => i.itemId === defaultArrow && i.qty > 0);
      if (aStack) state.equipment.ammo = aStack.uid;
    }
  }

  if (sup.hpPotionId && (sup.hpPotionQty ?? 0) > 0) {
    ensureInventoryItem(state, sup.hpPotionId, sup.hpPotionQty!);
  }
  if (sup.spPotionId && (sup.spPotionQty ?? 0) > 0) {
    ensureInventoryItem(state, sup.spPotionId, sup.spPotionQty!);
  }
  if ((sup.blueGemQty ?? 0) > 0) {
    ensureInventoryItem(state, BLUE_GEM_ID, sup.blueGemQty!);
  }
  if ((sup.yggLeafQty ?? 0) > 0) {
    ensureInventoryItem(state, YGG_LEAF_ID, sup.yggLeafQty!);
  }

  const idleConfig: AutoConfig = {
    ...defaultAutoConfig(),
    ...(snap.config ? structuredClone(snap.config) : {}),
  };
  const towerSettings = resolveMemberTowerSettings(state, member, idleConfig, partySize);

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

  return {
    id: member.id,
    name,
    input: member,
    state,
    idleConfig,
    towerSettings,
    emit: () => {},
    damageDealt: 0,
    damageTaken: 0,
    healingDone: 0,
    kills: 0,
    deaths: 0,
    revivesGiven: 0,
    consumablesUsed: new Map(),
    floorDamageDealt: 0,
    floorDamageTaken: 0,
    floorHealingDone: 0,
    ammoItemId,
    initialItemCounts,
  };
}

function topUpInfiniteSupplies(actor: TowerActor) {
  const sup = actor.input.supplies ?? {};
  const s = actor.state;
  const hpIds = actor.towerSettings.hpPotion?.items ?? [];
  const spIds = actor.towerSettings.spPotion?.items ?? [];
  if (hpIds[0] && countItem(s.inventory, hpIds[0]) < 20) addItem(s.inventory, hpIds[0], 50);
  if (spIds[0] && countItem(s.inventory, spIds[0]) < 20) addItem(s.inventory, spIds[0], 50);
  if (((sup.blueGemQty ?? 0) > 0 || (s.character.skills?.ALL_RESURRECTION ?? 0) > 0) && countItem(s.inventory, BLUE_GEM_ID) < 10) {
    addItem(s.inventory, BLUE_GEM_ID, 20);
  }
  if ((sup.yggLeafQty ?? 0) > 0 && countItem(s.inventory, YGG_LEAF_ID) < 3) {
    addItem(s.inventory, YGG_LEAF_ID, 5);
  }
  if (actor.ammoItemId && countItem(s.inventory, actor.ammoItemId) < 200) {
    addItem(s.inventory, actor.ammoItemId, 1000);
    if (s.equipment.ammo === undefined) {
      const st = s.inventory.items.find(i => i.itemId === actor.ammoItemId && i.qty > 0);
      if (st) s.equipment.ammo = st.uid;
    }
  }
}

function runDoorRevives(actors: TowerActor[], currentTime: number): { revives: TowerReviveEvent[]; timeAfter: number } {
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
          healer.state.character.sp -= RESURRECT_SP_COST;
          healer.consumablesUsed.set(BLUE_GEM_ID, (healer.consumablesUsed.get(BLUE_GEM_ID) ?? 0) + 1);
          healer.revivesGiven++;
          const fd = derived(fallen.state);
          const pct = RESURRECT_HP_PCT[lv - 1] ?? 10;
          fallen.state.character.hp = Math.max(1, Math.floor((fd.maxHp * pct) / 100));
          fallen.state.activity = { kind: "idle", until: t };
          fallen.state.time = t;
          revives.push({ memberId: fallen.id, memberName: fallen.name, method: "door-resurrection", byName: healer.name });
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
        leafHolder.consumablesUsed.set(YGG_LEAF_ID, (leafHolder.consumablesUsed.get(YGG_LEAF_ID) ?? 0) + 1);
        leafHolder.revivesGiven++;
        const fd = derived(fallen.state);
        fallen.state.character.hp = Math.max(1, Math.floor((fd.maxHp * 10) / 100));
        fallen.state.activity = { kind: "idle", until: t };
        fallen.state.time = t;
        revives.push({ memberId: fallen.id, memberName: fallen.name, method: "door-leaf", byName: leafHolder.name });
        continue;
      }
    }

    revives.push({ memberId: fallen.id, memberName: fallen.name, method: "unrevived" });
  }
  return { revives, timeAfter: t };
}

function runSingleTrial(
  partyMembers: TowerMemberInput[],
  options: Required<Pick<TowerSimOptions, "startFloor" | "endFloor" | "minAlive" | "fullRecoveryOnStart" | "infiniteSupplies" | "floor100Thorns">>,
  trialIndex: number,
  trials: number,
  seed: number,
  onProgress?: (p: TowerProgress) => void,
): TowerTrialResult {
  const stageRng = createRng((seed ^ 0x9e3779b9) >>> 0);
  const actors = partyMembers.map((m, i) => setupActor(m, (seed + 4099 * (i + 1)) >>> 0, partyMembers.length));
  const actorById = new Map(actors.map(a => [a.id, a]));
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
  }

  let activeRequiredIds = new Set<number>();
  let requiredKillsThisStage = 0;

  const hooks: PartyHooks = {
    onKill(killer, m) {
      const who = actorById.get(killer.party?.self ?? "");
      if (who) who.kills++;
      if (!m.masterUid && activeRequiredIds.has(m.monsterId)) {
        requiredKillsThisStage++;
      }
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
    const floorDeaths: TowerDeathEvent[] = [];
    const floorRevives: TowerReviveEvent[] = [];
    let floorStatus: TowerFloorReport["status"] = "cleared";
    let floorStallWhy: TowerStallWhy[] | undefined;
    let floorStallCounts: TowerStallCount | undefined;
    let floorRemaining: TowerFloorReport["remainingMobs"] | undefined;
    let floorMobTotal = 0;
    const floorBossNameSet = new Set<string>();

    for (const actor of actors) {
      actor.floorDamageDealt = 0;
      actor.floorDamageTaken = 0;
      actor.floorHealingDone = 0;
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
          floorRevives.push({ memberId: actor.id, memberName: actor.name, method: "segment-reset" });
        }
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

        for (const actor of actors) {
          actor.emit = (ev: Record<string, unknown>) => {
            const type = String(ev.type || "");
            if (type === "found" || type === "ambush") {
              const mid = Number(ev.monsterId);
              const sp = tempMap.spawns.find(x => x.monsterId === mid && x.count > 0);
              if (sp) sp.count = Math.max(0, sp.count - 1);
            } else if (type === "playerAttack" || type === "skillHit" || type === "homunAttack") {
              const dmg = Number(ev.damage ?? 0);
              if (dmg > 0) {
                actor.damageDealt += dmg;
                actor.floorDamageDealt += dmg;
              }
              countStall(stallSinceProgress, ev as never, isReq);
              countStall(stallFullStage, ev as never, isReq);
            } else if (type === "mobSkill") {
              countStall(stallSinceProgress, ev as never, isReq);
              countStall(stallFullStage, ev as never, isReq);
            } else if (type === "skillHeal") {
              const hp = Number(ev.hp ?? 0);
              if (hp > 0) {
                actor.healingDone += hp;
                actor.floorHealingDone += hp;
              }
            } else if (type === "support") {
              if (ev.to !== undefined) {
                const hp = Number(ev.hp ?? 0);
                if (hp > 0) {
                  actor.healingDone += hp;
                  actor.floorHealingDone += hp;
                }
                if (ev.revived === true) {
                  actor.revivesGiven++;
                  const targetName = String(ev.to);
                  const targetActor = actors.find(a => a.name === targetName);
                  floorRevives.push({
                    memberId: targetActor?.id ?? targetName,
                    memberName: targetName,
                    method: "combat-resurrection",
                    byName: actor.name,
                  });
                }
              }
            } else if (type === "useItem") {
              const itemId = Number(ev.itemId);
              if (itemId > 0) {
                actor.consumablesUsed.set(itemId, (actor.consumablesUsed.get(itemId) ?? 0) + 1);
              }
            } else if (type === "skillCast") {
              const sk = String(ev.skill || "");
              if (sk === "ALL_RESURRECTION" || sk === "PR_SANCTUARY" || sk === "PR_MAGNUS" || sk === "MG_SAFETYWALL" || sk === "HP_BASILICA") {
                actor.consumablesUsed.set(BLUE_GEM_ID, (actor.consumablesUsed.get(BLUE_GEM_ID) ?? 0) + 1);
              }
            } else if (type === "stop") {
              // In Tower, never permanently halt a living member due to idle stop rules
              if (actor.state.character.hp > 0) {
                actor.state.pendingStop = null;
                actor.state.activity = { kind: "idle", until: simTime + 1000 };
              }
            } else if (type === "death") {
              actor.deaths++;
              const mid = ev.monsterId == null ? null : Number(ev.monsterId);
              floorDeaths.push({
                memberId: actor.id,
                memberName: actor.name,
                monsterId: mid,
                monsterName: mid != null ? (MONSTERS.get(mid)?.name ?? `#${mid}`) : "異常狀態",
                ...(ev.skill ? { skill: String(ev.skill) } : {}),
                ...(ev.damage != null ? { damage: Number(ev.damage) } : {}),
                atMs: simTime - floorStartTime,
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

          simTime = Math.max(simTime, nextT);
          for (const actor of actors) {
            if (actor.state.activity.kind !== "dead" && actor.state.activity.kind !== "stopped") {
              moveTime(actor.state, simTime);
            } else {
              actor.state.time = simTime;
            }
          }

          processAt(chosen.state, chosen.emit as Ally["emit"]);

          // Sync shared monsters & monster UID counter across all party members
          sharedMonsters = chosen.state.monsters;
          uidCounter = Math.max(uidCounter, chosen.state.nextMonsterUid);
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
        const doorRes = runDoorRevives(actors, simTime);
        simTime = doorRes.timeAfter;
        floorRevives.push(...doorRes.revives);

        const aliveAfterDoor = actors.filter(a => a.state.activity.kind !== "dead" && a.state.activity.kind !== "stopped").length;
        if (aliveAfterDoor < options.minAlive) {
          floorStatus = "retreat";
        }
      }
    }

    const aliveAfter = actors.filter(a => a.state.activity.kind !== "dead" && a.state.activity.kind !== "stopped").length;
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
      ...(floorStallWhy ? { stallWhy: floorStallWhy, stallReasons: floorStallWhy.map(w => TOWER_STALL_TEXT[w]) } : {}),
      ...(floorStallCounts ? { stallCounts: floorStallCounts } : {}),
      ...(floorRemaining ? { remainingMobs: floorRemaining } : {}),
      aliveAfter,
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
    return {
      id: a.id,
      name: a.name,
      job: a.state.character.job,
      baseLv: a.state.character.baseLv,
      maxHp: d.maxHp,
      maxSp: d.maxSp,
      damageDealt: a.damageDealt,
      dps: a.damageDealt / elapsedSec,
      damageShare: totalDamageDealt > 0 ? a.damageDealt / totalDamageDealt : 0,
      damageTaken: a.damageTaken,
      healingDone: a.healingDone,
      kills: a.kills,
      deaths: a.deaths,
      revivesGiven: a.revivesGiven,
      consumablesUsed: [...usedMap.entries()]
        .map(([itemId, qty]) => ({ itemId, name: ITEMS.get(itemId)?.name ?? `#${itemId}`, qty }))
        .sort((x, y) => y.qty - x.qty),
      endingHp: Math.max(0, a.state.character.hp),
      endingSp: Math.max(0, a.state.character.sp),
      aliveAtEnd: a.state.activity.kind !== "dead",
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

  const resolvedOpts = {
    startFloor,
    endFloor,
    minAlive,
    fullRecoveryOnStart: options.fullRecoveryOnStart !== false,
    infiniteSupplies: Boolean(options.infiniteSupplies),
    floor100Thorns: Boolean(options.floor100Thorns),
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
    infiniteSupplies: resolvedOpts.infiniteSupplies,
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
