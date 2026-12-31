"""Add optional undying mode (still recording real incoming damage), HP-loss observations, and monsterAttack export to the pinned engine."""
from pathlib import Path
import sys

path = Path(sys.argv[1])
source = path.read_text()
declaration = """
const damageObservers = new WeakMap<GameState, (source: string, lostHp: number) => void>();

export interface IncomingHitSnapshot {
  attackType: string;
  element?: string;
  skill?: string;
  monsterId?: number;
  hpBefore: number;
  spBefore: number;
  maxHp: number;
  damage: number;
  rawDamage?: number;
  armorElement?: string;
  kyrieBefore?: { shield: number; count: number } | null;
  buffs: { id: string; lv?: number; leftMs: number; count?: number; shield?: number; from?: string }[];
  ailments: string[];
}

const hitObservers = new WeakMap<GameState, (snap: IncomingHitSnapshot) => void>();
const pendingHitMeta = new WeakMap<GameState, { attackType: string; element?: string; rawDamage?: number }>();

export function setDamageImmunity(s: GameState) { s.gmNoDeath = true; }

export function observeDamage(s: GameState, onDamage: (source: string, lostHp: number) => void) {
  damageObservers.set(s, onDamage);
}

export function observeIncomingHit(s: GameState, onHit: (snap: IncomingHitSnapshot) => void) {
  hitObservers.set(s, onHit);
}

function captureIncomingHit(
  s: GameState,
  info: { attackType: string; element?: string; skill?: string; monsterId?: number; damage: number; rawDamage?: number; kyrieBefore?: { shield: number; count: number } | null },
) {
  const obs = hitObservers.get(s);
  if (!obs) return;
  const d = derived(s);
  const buffs = s.buffs
    .filter((b) => b.until > s.time)
    .map((b) => ({
      id: b.id,
      ...(b.lv !== undefined ? { lv: b.lv } : {}),
      leftMs: Math.max(0, b.until - s.time),
      ...(b.count !== undefined ? { count: b.count } : {}),
      ...(b.shield !== undefined ? { shield: b.shield } : {}),
      ...(b.from !== undefined ? { from: b.from } : {}),
    }));
  const ailments = Object.entries(s.ailments)
    .filter(([, v]) => v && v.until > s.time)
    .map(([k]) => k);
  obs({
    attackType: info.attackType,
    ...(info.element ? { element: info.element } : {}),
    ...(info.skill ? { skill: info.skill } : {}),
    ...(info.monsterId !== undefined ? { monsterId: info.monsterId } : {}),
    hpBefore: Math.max(0, s.character.hp),
    spBefore: Math.max(0, s.character.sp),
    maxHp: d.maxHp,
    damage: info.damage,
    ...(info.rawDamage !== undefined ? { rawDamage: info.rawDamage } : {}),
    armorElement: d.bonuses.armorElement ?? 'neutral',
    ...(info.kyrieBefore !== undefined ? { kyrieBefore: info.kyrieBefore } : {}),
    buffs,
    ailments,
  });
}
"""
anchor = "function damagePlayer(s: GameState, emit: Emit, damage:"
assert source.count(anchor) == 1
source = source.replace(anchor, declaration + "\n" + anchor)

def replace_once(old, new):
    global source
    if source.count(old) != 1:
        raise ValueError(f"Upstream damage path changed: {old}")
    source = source.replace(old, new)

replace_once("  const kyrie = s.buffs.find((b) => b.id === 'PR_KYRIE');", """  const kyrie = s.buffs.find((b) => b.id === 'PR_KYRIE');
  const __kyrieBefore = kyrie ? { shield: kyrie.shield ?? 0, count: kyrie.count ?? 0 } : null;
  const __rawNormalDmg = damage;""")

replace_once("  if (!devoted) c.hp = Math.max(hpFloor(s), c.hp - damage);", """  if (!devoted) {
    if (damage > 0) captureIncomingHit(s, { attackType: def.range > 3 ? '遠程普攻' : '近戰普攻', element: base.element, monsterId: m.monsterId, damage, rawDamage: __rawNormalDmg, kyrieBefore: __kyrieBefore });
    const before = c.hp;
    c.hp = Math.max(hpFloor(s), c.hp - damage);
    damageObservers.get(s)?.('怪物普攻', s.gmNoDeath ? damage : before - c.hp);
  }""")

replace_once("""      note({ result: out.kind === 'hit' ? 'hit' : 'miss', damage: dmg, ...(out.kind === 'hit' && out.hits ? { hits: out.hits } : {}) });
      if (dmg > 0 && eff.drain) m.hp = Math.min(base.hp, m.hp + dmg);
      plagiarize(s, emit, e.skill, e.lv, dmg);
      if (damagePlayer(s, emit, dmg, m.monsterId, e.skill, { d, lv: e.lv, hits: out.kind === 'hit' ? out.hits ?? 1 : 1 })) return;""", """      note({ result: out.kind === 'hit' ? 'hit' : 'miss', damage: dmg, ...(out.kind === 'hit' && out.hits ? { hits: out.hits } : {}) });
      if (dmg > 0 && eff.drain) m.hp = Math.min(base.hp, m.hp + dmg);
      plagiarize(s, emit, e.skill, e.lv, dmg);
      pendingHitMeta.set(s, { attackType: longRange ? '遠程物理技能' : '近戰物理技能', element, rawDamage: raw });
      if (damagePlayer(s, emit, dmg, m.monsterId, e.skill, { d, lv: e.lv, hits: out.kind === 'hit' ? out.hits ?? 1 : 1 })) return;""")

replace_once("      note({ result: 'hit', damage: dmg, ...(out.kind === 'hit' && out.hits ? { hits: out.hits * waves } : waves > 1 ? { hits: waves } : {}) });\n      if (dmg > 0 && eff.drain) m.hp = Math.min(base.hp, m.hp + dmg);\n      plagiarize(s, emit, e.skill, e.lv, dmg);\n      if (damagePlayer(s, emit, dmg, m.monsterId, e.skill, { d, lv: e.lv, hits: out.kind === 'hit' ? out.hits ?? 1 : 1 })) return;", """      note({ result: 'hit', damage: dmg, ...(out.kind === 'hit' && out.hits ? { hits: out.hits * waves } : waves > 1 ? { hits: waves } : {}) });
      if (dmg > 0 && eff.drain) m.hp = Math.min(base.hp, m.hp + dmg);
      plagiarize(s, emit, e.skill, e.lv, dmg);
      pendingHitMeta.set(s, { attackType: '魔法技能', element, rawDamage: total });
      if (damagePlayer(s, emit, dmg, m.monsterId, e.skill, { d, lv: e.lv, hits: out.kind === 'hit' ? out.hits ?? 1 : 1 })) return;""")

replace_once("""  c.hp = Math.max(hpFloor(s), c.hp - damage);
  noteBigHit(s, damage);""", """  const __meta = pendingHitMeta.get(s);
  pendingHitMeta.delete(s);
  const __atkType = __meta?.attackType ?? (skill === 'CR_REFLECTSHIELD' || skill === 'NPC_MAGICMIRROR' ? '反射傷害' : skill ? '怪物技能' : '傷害');
  captureIncomingHit(s, { attackType: __atkType, element: __meta?.element, rawDamage: __meta?.rawDamage, skill, monsterId, damage });
  const before = c.hp;
  c.hp = Math.max(hpFloor(s), c.hp - damage);
  damageObservers.get(s)?.(skill ?? '怪物技能', s.gmNoDeath ? damage : before - c.hp);
  noteBigHit(s, damage);""")

for label, expression in (
    ("致命毒", "deadlyPoisonDamage(d.maxHp, c.hp, true)"),
    ("中毒", "playerPoisonDamage(d.maxHp, c.hp)"),
    ("石化", "stoneDamage(d.maxHp, c.hp)"),
):
    replace_once(f"c.hp -= {expression};", f"""{{
      const damage = {expression};
      captureIncomingHit(s, {{ attackType: '持續異常', skill: '{label}', damage }});
      const before = c.hp;
      c.hp = Math.max(hpFloor(s), c.hp - damage);
      damageObservers.get(s)?.('{label}', s.gmNoDeath ? damage : before - c.hp);
    }}""")

replace_once("""    c.hp = Math.max(hpFloor(s), c.hp - dmg);
    emit({ type: 'ailmentDamage', ailment: 'bleeding'""", """    captureIncomingHit(s, { attackType: '持續異常', skill: '出血', damage: dmg });
    const before = c.hp;
    c.hp = Math.max(hpFloor(s), c.hp - dmg);
    damageObservers.get(s)?.('出血', s.gmNoDeath ? dmg : before - c.hp);
    emit({ type: 'ailmentDamage', ailment: 'bleeding'""")

replace_once("function autoEquipFor(", "export function autoEquipFor(")
replace_once("function monsterAttack(", "export function monsterAttack(")

# Apply optional simulation overrides (__simOverrides: aspd up to 193, critRate, hitRate, allSkillsCanCrit) cleanly inside derived() and damage.ts.
sim_override_helper = """
function applySimOverrides(s: GameState, d: DerivedStats): DerivedStats {
  const ov = (s as unknown as { __simOverrides?: { critRate?: number | null; aspd?: number | null; hitRate?: number | null; allSkillsCanCrit?: boolean } }).__simOverrides;
  if (!ov) return d;
  let out = d;
  if (typeof ov.aspd === 'number' && Number.isFinite(ov.aspd)) {
    const aspd = Math.max(100, Math.min(193, ov.aspd));
    const amotion = Math.max(70, Math.round((200 - aspd) * 10));
    const attackIntervalMs = Math.max(140, Math.round((200 - aspd) * 20));
    out = { ...out, aspd, amotion, attackIntervalMs };
  }
  if (typeof ov.critRate === 'number' && Number.isFinite(ov.critRate)) {
    const crit = Math.max(0, Math.min(100, ov.critRate));
    out = { ...out, crit, __critRateOverride: crit } as DerivedStats;
  }
  if (typeof ov.hitRate === 'number' && Number.isFinite(ov.hitRate)) {
    const hitRate = Math.max(0, Math.min(100, ov.hitRate));
    out = { ...out, __hitRateOverride: hitRate } as DerivedStats;
  }
  if (ov.allSkillsCanCrit) {
    out = { ...out, __allSkillsCanCrit: true } as DerivedStats;
  }
  return out;
}
"""
replace_once("export function derived(s: GameState): DerivedStats {", sim_override_helper + "\nexport function derived(s: GameState): DerivedStats {")
replace_once("  if (same && !VERIFY_DERIVED) return prev!;", "  if (same && !VERIFY_DERIVED) return applySimOverrides(s, prev!);")
replace_once("""  fast.value = value;
  return value;
}""", """  fast.value = value;
  return applySimOverrides(s, value);
}""")

# Preserve the actual skill critical roll in the emitted event for the simulation log.
damage_path = path.parent.parent / "combat" / "damage.ts"
damage_source = damage_path.read_text()

for old_d, new_d in [
    (
        "export function playerHitRate(d: DerivedStats, mob: MonsterDef): number {\n  return clampHitRate(withHitBonus(d, 80 + d.hit - monsterFlee(mob)), PLAYER_VS_MONSTER_HIT_MAX);\n}",
        "export function playerHitRate(d: DerivedStats, mob: MonsterDef): number {\n  const __ov = (d as unknown as { __hitRateOverride?: number }).__hitRateOverride;\n  if (typeof __ov === 'number') return __ov;\n  return clampHitRate(withHitBonus(d, 80 + d.hit - monsterFlee(mob)), PLAYER_VS_MONSTER_HIT_MAX);\n}",
    ),
    (
        "function critRateVs(d: DerivedStats, race: MonsterDef['race'], luk: number, skillAdd = 0): number {\n  // CriticalAddRace",
        "function critRateVs(d: DerivedStats, race: MonsterDef['race'], luk: number, skillAdd = 0): number {\n  const __ov = (d as unknown as { __critRateOverride?: number }).__critRateOverride;\n  if (typeof __ov === 'number') return __ov;\n  // CriticalAddRace",
    ),
    (
        "  const hitRate = clampHitRate(withHitBonus(d, 80 + d.hit + (double ? d.passive.doubleAttackHit : 0) - t.flee), t.hitCap);",
        "  const __hitOv = (d as unknown as { __hitRateOverride?: number }).__hitRateOverride;\n  const hitRate = typeof __hitOv === 'number' ? __hitOv : clampHitRate(withHitBonus(d, 80 + d.hit + (double ? d.passive.doubleAttackHit : 0) - t.flee), t.hitCap);",
    ),
    (
        "  if (!critical && !o.ignoreFlee && !chancePercent(rng, Math.min(100, clampHitRate(base + Math.floor((base * o.hitBonus) / 100), t.hitCap) + (o.hitAfterCap ?? 0)))) {",
        "  const __hitOv = (d as unknown as { __hitRateOverride?: number }).__hitRateOverride;\n  const __skillHit = typeof __hitOv === 'number' ? __hitOv : Math.min(100, clampHitRate(base + Math.floor((base * o.hitBonus) / 100), t.hitCap) + (o.hitAfterCap ?? 0));\n  if (!critical && !o.ignoreFlee && !chancePercent(rng, __skillHit)) {",
    ),
    # Optional override: allow non-crittable skills (weapon, special weapon, magic, grand cross, misc) to crit.
    (
        """  if (o.sacrificeBase !== undefined) {
    // 捨命以 MaxHP 算基底、無視 DEF／FLEE；仍是無屬性武器傷害，吃物理卡片及目標防護。
    const fixed = attrFix(d, 'neutral', mob, withSkillAtk(Math.floor(o.sacrificeBase * o.ratio / 100)));
    return { kind: 'hit', damage: applyCardRates(fixed.dmg, d, mob), elementMod: fixed.elementMod, hits: 1 };
  }
  const critical = o.critBonus !== undefined && chancePercent(rng, critRateVs(d, mob.race, t.luk, o.critBonus));""",
        """  const __allowAllCrit = Boolean((d as unknown as { __allSkillsCanCrit?: boolean }).__allSkillsCanCrit);
  const critical = (o.critBonus !== undefined || __allowAllCrit) && chancePercent(rng, critRateVs(d, mob.race, t.luk, o.critBonus ?? 0));
  if (o.sacrificeBase !== undefined) {
    // 捨命以 MaxHP 算基底、無視 DEF／FLEE；仍是無屬性武器傷害，吃物理卡片及目標防護。
    let sac = withSkillAtk(Math.floor(o.sacrificeBase * o.ratio / 100));
    if (critical && d.bonuses.critAtkRate) sac += Math.floor((sac * d.bonuses.critAtkRate) / 100);
    const fixed = attrFix(d, 'neutral', mob, sac);
    return { kind: 'hit', damage: applyCardRates(fixed.dmg, d, mob), elementMod: fixed.elementMod, hits: 1, crit: critical };
  }""",
    ),
    (
        """    damage = withSkillAtk(damage);
    damage = Math.max(1, damage + (SPIRAL_REFINE_ATK[d.weaponLevel] ?? 0) * d.weaponRefine);
    const fixed = attrFix(d, d.attackElement, mob, damage);
    // 星星的角：螺旋擊刺只吃精煉 ATK 與星星的角（battle.cpp 3409–3411），屬性之後加上（3709–3712；p6.55）
    return { kind: 'hit', damage: applyCardRates(fixed.dmg + d.passive.starAtk, d, mob) * o.hits, elementMod: fixed.elementMod, hits: o.hits };""",
        """    damage = withSkillAtk(damage);
    if (critical && d.bonuses.critAtkRate) damage += Math.floor((damage * d.bonuses.critAtkRate) / 100);
    damage = Math.max(1, damage + (SPIRAL_REFINE_ATK[d.weaponLevel] ?? 0) * d.weaponRefine);
    const fixed = attrFix(d, d.attackElement, mob, damage);
    // 星星的角：螺旋擊刺只吃精煉 ATK 與星星的角（battle.cpp 3409–3411），屬性之後加上（3709–3712；p6.55）
    return { kind: 'hit', damage: applyCardRates(fixed.dmg + d.passive.starAtk, d, mob) * o.hits, elementMod: fixed.elementMod, hits: o.hits, crit: critical };""",
    ),
    (
        """    sd = t.reduce(rng, d, sd, o.skill === 'PA_SHIELDCHAIN' || o.shieldChainAdd ? 'noPierce' : undefined);""",
        """    sd = t.reduce(rng, d, sd, critical ? 'ignore' : o.skill === 'PA_SHIELDCHAIN' || o.shieldChainAdd ? 'noPierce' : undefined);""",
    ),
    (
        """    sd = withSkillAtk(sd);
    const ele = !o.element || o.element === 'weapon' ? d.attackElement : o.element;
    const fx = attrFix(d, ele, mob, sd);
    const em = fx.elementMod;
    sd = fx.dmg;
    sd = applyCardRates(sd, d, mob);
    return { kind: 'hit', damage: sd * o.hits, elementMod: em, hits: o.hits };""",
        """    sd = withSkillAtk(sd);
    if (critical && d.bonuses.critAtkRate) sd += Math.floor((sd * d.bonuses.critAtkRate) / 100);
    const ele = !o.element || o.element === 'weapon' ? d.attackElement : o.element;
    const fx = attrFix(d, ele, mob, sd);
    const em = fx.elementMod;
    sd = fx.dmg;
    sd = applyCardRates(sd, d, mob);
    return { kind: 'hit', damage: sd * o.hits, elementMod: em, hits: o.hits, crit: critical };""",
    ),
    (
        """  if (o.matkBase && !o.matkPreRe) {
    // 魔擊術：MATK 擲骰取代武器基底；仍走物理 DEF、精煉與物理卡片，不吃武器體型。
    let damage = Math.max(1, t.reduce(rng, d, withSkillAtk(matkRoll(rng, d))) + d.refineAtk);
    const fixed = attrFix(d, 'neutral', mob, damage);
    damage = o.noCards ? fixed.dmg : applyCardRates(fixed.dmg, d, mob);
    return { kind: 'hit', damage, elementMod: fixed.elementMod, hits: 1 };
  }""",
        """  if (o.matkBase && !o.matkPreRe) {
    // 魔擊術：MATK 擲骰取代武器基底；仍走物理 DEF、精煉與物理卡片，不吃武器體型。
    let baseMatk = withSkillAtk(critical ? d.matkMax : matkRoll(rng, d));
    if (critical && d.bonuses.critAtkRate) baseMatk += Math.floor((baseMatk * d.bonuses.critAtkRate) / 100);
    let damage = Math.max(1, t.reduce(rng, d, baseMatk, critical ? 'ignore' : undefined) + d.refineAtk);
    const fixed = attrFix(d, 'neutral', mob, damage);
    damage = o.noCards ? fixed.dmg : applyCardRates(fixed.dmg, d, mob);
    return { kind: 'hit', damage, elementMod: fixed.elementMod, hits: 1, crit: critical };
  }""",
    ),
    (
        """export function grandCrossDamage(rng: RngState, d: DerivedStats, mob: MonsterDef, lv: number): SkillHit {
  const atk = Math.max(1, reduceByMonsterDef(rng, d, mob, grandCrossAtk(rng, d, mob.size)) + d.refineAtk);
  let dmg = Math.max(1, atk + matkRoll(rng, d));
  dmg = Math.floor((dmg * (100 + 40 * lv)) / 100);
  dmg = Math.max(1, Math.floor((dmg * (100 - mob.mdef)) / 100) - monsterSoftMdef(mob));
  const em = attackerElementMod(d, 'holy', mob.element, mob.elementLv);
  dmg = Math.max(em > 0 ? 1 : 0, Math.floor((dmg * em) / 100));
  dmg = Math.max(em > 0 ? 1 : 0, Math.floor((dmg * em) / 100));
  return plantSkill(mob, { kind: 'hit', damage: dmg, elementMod: em, hits: 1 });
}""",
        """export function grandCrossDamage(rng: RngState, d: DerivedStats, mob: MonsterDef, lv: number): SkillHit {
  const critical = Boolean((d as unknown as { __allSkillsCanCrit?: boolean }).__allSkillsCanCrit) && chancePercent(rng, critRateVs(d, mob.race, mob.stats.luk, 0));
  const atk = Math.max(1, reduceByMonsterDef(rng, d, mob, grandCrossAtk(rng, d, mob.size), critical ? 'ignore' : undefined) + d.refineAtk);
  let dmg = Math.max(1, atk + (critical ? d.matkMax : matkRoll(rng, d)));
  dmg = Math.floor((dmg * (100 + 40 * lv)) / 100);
  if (critical && d.bonuses.critAtkRate) dmg += Math.floor((dmg * d.bonuses.critAtkRate) / 100);
  if (!critical) dmg = Math.max(1, Math.floor((dmg * (100 - mob.mdef)) / 100) - monsterSoftMdef(mob));
  const em = attackerElementMod(d, 'holy', mob.element, mob.elementLv);
  dmg = Math.max(em > 0 ? 1 : 0, Math.floor((dmg * em) / 100));
  dmg = Math.max(em > 0 ? 1 : 0, Math.floor((dmg * em) / 100));
  return plantSkill(mob, { kind: 'hit', damage: dmg, elementMod: em, hits: 1, crit: critical });
}""",
    ),
    (
        """export function magicSkillHit(rng: RngState, d: DerivedStats, t: Defender, o: MagicSkillOpts): SkillHit {
  const mob = t.profile;
  const matk = o.fixedBase !== undefined ? 0 : d.matkMax > d.matkMin ? randInt(rng, d.matkMin, d.matkMax - 1) : d.matkMin;""",
        """export function magicSkillHit(rng: RngState, d: DerivedStats, t: Defender, o: MagicSkillOpts): SkillHit {
  const mob = t.profile;
  const critical = Boolean((d as unknown as { __allSkillsCanCrit?: boolean }).__allSkillsCanCrit) && chancePercent(rng, critRateVs(d, mob.race, t.luk, 0));
  const matk = o.fixedBase !== undefined ? 0 : (critical ? d.matkMax : d.matkMax > d.matkMin ? randInt(rng, d.matkMin, d.matkMax - 1) : d.matkMin);""",
    ),
    (
        """  const skillAtk = o.skill ? d.bonuses.skillAtk?.[o.skill] ?? 0 : 0;
  if (skillAtk) dmg += Math.trunc((dmg * skillAtk) / 100);
  if (!o.ignoreMdef) {""",
        """  const skillAtk = o.skill ? d.bonuses.skillAtk?.[o.skill] ?? 0 : 0;
  if (skillAtk) dmg += Math.trunc((dmg * skillAtk) / 100);
  if (critical && d.bonuses.critAtkRate) dmg += Math.floor((dmg * d.bonuses.critAtkRate) / 100);
  if (!o.ignoreMdef && !critical) {""",
    ),
    (
        """  if (race && !o.noCards) dmg = Math.floor((dmg * (100 + race)) / 100);
  return { kind: 'hit', damage: dmg * o.hits, elementMod, hits: o.hits };
}""",
        """  if (race && !o.noCards) dmg = Math.floor((dmg * (100 + race)) / 100);
  return { kind: 'hit', damage: dmg * o.hits, elementMod, hits: o.hits, crit: critical };
}

export function rollExtraSkillCrit(rng: RngState, d: DerivedStats, mob: MonsterDef): { crit: boolean; critAtkRate: number } {
  if (!(d as unknown as { __allSkillsCanCrit?: boolean }).__allSkillsCanCrit) return { crit: false, critAtkRate: 0 };
  const crit = chancePercent(rng, critRateVs(d, mob.race, mob.stats.luk, 0));
  return { crit, critAtkRate: crit ? (d.bonuses.critAtkRate ?? 0) : 0 };
}""",
    ),
]:
    assert damage_source.count(old_d) == 1, f"damage.ts anchor changed: {old_d}"
    damage_source = damage_source.replace(old_d, new_d)
old_return = """  if (!o.noCards) dmg = applyCardRates(dmg, d, mob, o.noEnchants);
  return { kind: 'hit', damage: dmg * o.hits, elementMod, hits: o.hits };"""
assert damage_source.count(old_return) == 1
damage_source = damage_source.replace(old_return,
    old_return.replace("hits: o.hits };", "hits: o.hits, crit: critical };"))
old_type = "hits: number; baseMiss?: true };"
assert damage_source.count(old_type) == 1
damage_source = damage_source.replace(old_type, "hits: number; baseMiss?: true; crit?: boolean };")

# Keep the real pre-defense hand totals and the proc roll, even on misses or blocks.
attack_start = damage_source.index("export function playerAttack(")
attack_end = damage_source.index("\nfunction handDamage(", attack_start)
attack = damage_source[attack_start:attack_end]
for old, new in [
    ("return { kind: 'miss' };", "return { kind: 'miss', ...(double ? { doubleAttack: true as const } : {}) };"),
    ("dual: { right: r, left: l } };", "dual: { right: r, left: l }, ...(double ? { doubleAttack: true as const } : {}) };"),
    ("...(double ? { hits } : {})", "...(double ? { hits, doubleAttack: true as const } : {})"),
]:
    assert attack.count(old) == 1
    attack = attack.replace(old, new)
damage_source = damage_source[:attack_start] + attack + damage_source[attack_end:]
damage_source = damage_source.replace("| { kind: 'miss' }\n  | { kind: 'perfectDodge' }", "| { kind: 'miss'; doubleAttack?: true }\n  | { kind: 'perfectDodge' }", 1)
damage_source = damage_source.replace("hits?: number; dual?:", "hits?: number; doubleAttack?: true; dual?:", 1)
damage_path.write_text(damage_source)
replace_once("    // 雙刀的左右手、拳刃的附加傷害明細：", """    ...('doubleAttack' in raw && raw.doubleAttack ? { doubleAttack: true } : {}),
    ...(out.kind === 'hit' && out.dual ? { dualBeforeDefense: out.dual } : {}),
    // 雙刀的左右手、拳刃的附加傷害明細：""")
replace_once("""      type: 'skillHit', skill: id, lv, uid: m.uid, monsterId: m.monsterId, result: id === 'ASC_BREAKER' && damage > 0 ? 'hit' : guarded || prot.blocked ? 'miss' : out.kind,
      damage,""", """      type: 'skillHit', skill: id, lv, uid: m.uid, monsterId: m.monsterId, result: id === 'ASC_BREAKER' && damage > 0 ? 'hit' : guarded || prot.blocked ? 'miss' : out.kind,
      ...(out.kind === 'hit' && 'crit' in out && out.crit && !guarded && !prot.blocked && damage > 0 ? { crit: true } : {}),
      damage,""")
replace_once("    let breakerMisc = 0;", """    const breakerPhysicalMiss = id === 'ASC_BREAKER' && out.kind !== 'hit';
    let breakerMisc = 0;""")
replace_once("""    const damage = plantCap(m.monsterId, prot.damage + (id === 'ASC_BREAKER' ? mobDefense(s, m, emit, breakerMisc, 'misc').damage : 0),""",
    """    const breakerInt = id === 'ASC_BREAKER' ? mobDefense(s, m, emit, breakerMisc, 'misc').damage : 0;
    const damage = plantCap(m.monsterId, prot.damage + breakerInt,""")
replace_once("""      ...(out.kind === 'hit' && 'crit' in out && out.crit && !guarded && !prot.blocked && damage > 0 ? { crit: true } : {}),""",
    """      ...(out.kind === 'hit' && 'crit' in out && out.crit && !guarded && !prot.blocked && damage > 0 ? { crit: true } : {}),
      ...(id === 'ASC_BREAKER' ? { breaker: { physical: prot.damage, intelligence: breakerInt, missed: breakerPhysicalMiss } } : {}),""")
replace_once(
    "import { attackerElementMod, grandCrossDamage, grandCrossSelfDamage, stacksMasteries, monsterAttackPlayer, monsterMagicAttackPlayer, monsterSkillAttackPlayer, playerAttackMonster, skillMagicDamage, skillWeaponDamage, summonAttackMonster, homunAttackMonster, monsterAttackHomun, monsterSoftMdef } from '../combat/damage';",
    "import { attackerElementMod, grandCrossDamage, grandCrossSelfDamage, stacksMasteries, monsterAttackPlayer, monsterMagicAttackPlayer, monsterSkillAttackPlayer, playerAttackMonster, skillMagicDamage, skillWeaponDamage, summonAttackMonster, homunAttackMonster, monsterAttackHomun, monsterSoftMdef, rollExtraSkillCrit } from '../combat/damage';",
)
replace_once(
    """    let out = id === 'PA_PRESSURE' ? { kind: 'hit' as const, damage: 500 + 300 * lv, elementMod: 100, hits: 1 }
      // 雜項傷害有屬性時（強酸火煙瓶投擲：無屬性，battle_calc_misc_attack 的 battle_attr_fix）每段乘屬性倍率；重力原野 IgnoreElement 不乘
      : e.type === 'weapon' && e.misc ? (() => { const em = e.element ? attackerElementMod(d, e.element, mob.element, mob.elementLv) : 100; return { kind: 'hit' as const, damage: Math.floor(e.misc(lv, d.total.int, mob, miscAmount(s, id, lv, !!mob.boss)) * em / 100) * miscHits, elementMod: em, hits: miscHits }; })()""",
    """    let out = id === 'PA_PRESSURE' ? (() => { const __rc = rollExtraSkillCrit(s.rng.combat, d, mob); let __dmg = 500 + 300 * lv; if (__rc.crit && __rc.critAtkRate) __dmg += Math.floor((__dmg * __rc.critAtkRate) / 100); return { kind: 'hit' as const, damage: __dmg, elementMod: 100, hits: 1, ...(__rc.crit ? { crit: true } : {}) }; })()
      // 雜項傷害有屬性時（強酸火煙瓶投擲：無屬性，battle_calc_misc_attack 的 battle_attr_fix）每段乘屬性倍率；重力原野 IgnoreElement 不乘
      : e.type === 'weapon' && e.misc ? (() => { const em = e.element ? attackerElementMod(d, e.element, mob.element, mob.elementLv) : 100; const __rc = rollExtraSkillCrit(s.rng.combat, d, mob); let __per = Math.floor(e.misc(lv, d.total.int, mob, miscAmount(s, id, lv, !!mob.boss)) * em / 100); if (__rc.crit && __rc.critAtkRate) __per += Math.floor((__per * __rc.critAtkRate) / 100); return { kind: 'hit' as const, damage: __per * miscHits, elementMod: em, hits: miscHits, ...(__rc.crit ? { crit: true } : {}) }; })()""",
)
replace_once(
    """  // 天使之怒（battle.cpp SC_AETERNA）：下一次受到的傷害 ×2
  if (st.aeterna && dmg > 0) {
    dmg *= 2;
    endMobStatus(m, 'aeterna', emit);
  }""",
    """  // 天使之怒（battle.cpp SC_AETERNA）：下一次受到的傷害 ×2；Studio 支援常駐每下天怒（persistent）
  if (st.aeterna && dmg > 0) {
    dmg *= 2;
    if (!(st.aeterna as { persistent?: boolean }).persistent) endMobStatus(m, 'aeterna', emit);
  }""",
)
path.write_text(source)

# Capture remaining HP before the game refills the same monster on transformation.
morph_path = path.with_name("instantMetamorph.ts")
morph = morph_path.read_text()
hook = "  Object.assign(m, { monsterId: to, hp: metamorphHp(to), skillReadyAt: {} });"
if morph.count(hook) != 1:
    raise RuntimeError("Unexpected monster transformation hook")
morph_path.write_text(morph.replace(hook, "  beforeMorphHp.set(m, m.hp);\n" + hook)
                      + "\nexport const beforeMorphHp = new WeakMap<ActiveMonster, number>();\n")
