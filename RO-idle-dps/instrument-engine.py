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
      if (damagePlayer(s, emit, dmg, m.monsterId, e.skill)) return;""", """      note({ result: out.kind === 'hit' ? 'hit' : 'miss', damage: dmg, ...(out.kind === 'hit' && out.hits ? { hits: out.hits } : {}) });
      if (dmg > 0 && eff.drain) m.hp = Math.min(base.hp, m.hp + dmg);
      plagiarize(s, emit, e.skill, e.lv, dmg);
      pendingHitMeta.set(s, { attackType: longRange ? '遠程物理技能' : '近戰物理技能', element, rawDamage: raw });
      if (damagePlayer(s, emit, dmg, m.monsterId, e.skill)) return;""")

replace_once("      note({ result: 'hit', damage: dmg, ...(out.kind === 'hit' && out.hits ? { hits: out.hits * waves } : waves > 1 ? { hits: waves } : {}) });\n      if (dmg > 0 && eff.drain) m.hp = Math.min(base.hp, m.hp + dmg);\n      plagiarize(s, emit, e.skill, e.lv, dmg);\n      if (damagePlayer(s, emit, dmg, m.monsterId, e.skill)) return;", """      note({ result: 'hit', damage: dmg, ...(out.kind === 'hit' && out.hits ? { hits: out.hits * waves } : waves > 1 ? { hits: waves } : {}) });
      if (dmg > 0 && eff.drain) m.hp = Math.min(base.hp, m.hp + dmg);
      plagiarize(s, emit, e.skill, e.lv, dmg);
      pendingHitMeta.set(s, { attackType: '魔法技能', element, rawDamage: total });
      if (damagePlayer(s, emit, dmg, m.monsterId, e.skill)) return;""")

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

# Preserve the actual skill critical roll in the emitted event for the simulation log.
damage_path = path.parent.parent / "combat" / "damage.ts"
damage_source = damage_path.read_text()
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
replace_once("""    const damage = prot.damage + (id === 'ASC_BREAKER' ? mobDefense(s, m, emit, breakerMisc, 'misc').damage : 0);""",
    """    const breakerInt = id === 'ASC_BREAKER' ? mobDefense(s, m, emit, breakerMisc, 'misc').damage : 0;
    const damage = prot.damage + breakerInt;""")
replace_once("""      ...(out.kind === 'hit' && 'crit' in out && out.crit && !guarded && !prot.blocked && damage > 0 ? { crit: true } : {}),""",
    """      ...(out.kind === 'hit' && 'crit' in out && out.crit && !guarded && !prot.blocked && damage > 0 ? { crit: true } : {}),
      ...(id === 'ASC_BREAKER' ? { breaker: { physical: prot.damage, intelligence: breakerInt, missed: breakerPhysicalMiss } } : {}),""")
path.write_text(source)
