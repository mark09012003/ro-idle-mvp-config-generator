// Studio Skill VFX Engine
// Supports BOTH:
// 1. Original RO .str skill animations (client/effect/<name>.json + tex/*.png)
//    from the user's optionally imported playpq.com watch resource pack.
// 2. Crisp procedural RO skill effects (bolts, meteor, storm, arrows, falcon,
//    slashes, sonic blow, cart ram, acid bomb, asura, buffs, etc.) so every
//    skill animates cleanly even without a resource pack.

const ELEMENT_COLORS = {
  fire: [1, 0.3, 0.08],
  water: [0.3, 0.78, 1],
  wind: [0.65, 0.85, 1],
  earth: [0.76, 0.5, 0.2],
  holy: [1, 0.95, 0.55],
  dark: [0.7, 0.25, 0.92],
  ghost: [0.72, 0.68, 1],
  poison: [0.35, 1, 0.3],
  neutral: [1, 0.88, 0.68],
  undead: [0.62, 0.28, 0.68],
};

// Mapping of RO skill IDs to client/effect/<name>.json assets inside watch pack
export const SKILL_STR_EFFECTS = {
  AL_CRUCIS: { effects: ["cross"], anchor: "self" },
  AL_CURE: { effects: ["cure"], anchor: "target" },
  AL_HOLYLIGHT: { effects: ["holyhit"], anchor: "target" },
  AL_HOLYWATER: { effects: ["holywater"], anchor: "self" },
  AL_BLESSING: { effects: ["blessing"], anchor: "self" },
  AL_ANGELUS: { effects: ["angelus"], anchor: "self" },
  AL_PNEUMA: { effects: ["pneuma1"], anchor: "ground" },
  ALL_RESURRECTION: { effects: ["resurrection"], anchor: "target" },
  SM_PROVOKE: { effects: ["provoke"], anchor: "target" },
  SM_MAGNUM: { effects: ["firehit1"], variants: ["firehit1", "firehit2", "firehit3"], anchor: "target", secondaryProcedural: true },
  MG_ENERGYCOAT: { effects: ["energycoat"], anchor: "self" },
  MG_STONECURSE: { effects: ["stonecurse"], anchor: "target" },
  MG_SAFETYWALL: { effects: ["safetywall"], anchor: "ground" },
  MG_SIGHT: { effects: ["sight"], anchor: "self" },
  MG_LIGHTNINGBOLT: { effects: ["lightning"], anchor: "target" },
  MG_FIREBALL: { effects: ["firehit1"], variants: ["firehit1", "firehit2", "firehit3"], anchor: "target", secondaryProcedural: true },
  MG_THUNDERSTORM: { effects: ["thunderstorm"], anchor: "ground", durationMs: 1600 },
  MG_FIREWALL: { effects: ["firewall"], anchor: "ground", durationMs: 1800 },
  WZ_STORMGUST: { effects: ["stormgust"], anchor: "ground", durationMs: 2200 },
  WZ_METEOR: { effects: ["meteor1"], variants: ["meteor1", "meteor2", "meteor3", "meteor4"], anchor: "ground", durationMs: 1800 },
  WZ_VERMILION: { effects: ["lord"], anchor: "ground", durationMs: 2000 },
  WZ_WATERBALL: { effects: ["waterball"], anchor: "target" },
  WZ_FIREPILLAR: { effects: ["firepillar"], anchor: "ground", durationMs: 1600 },
  WZ_QUAGMIRE: { effects: ["quagmire"], anchor: "ground", durationMs: 1600 },
  WZ_EARTHSPIKE: { effects: ["earthhit"], anchor: "target", secondaryProcedural: true },
  WZ_SIGHTRASHER: { effects: ["firehit1"], variants: ["firehit1", "firehit2", "firehit3"], anchor: "target", secondaryProcedural: true },
  KN_BOWLINGBASH: { effects: ["bowling"], anchor: "target", secondaryProcedural: true },
  KN_TWOHANDQUICKEN: { effects: ["twohand"], anchor: "self" },
  KN_PIERCE: { effects: ["pierce"], anchor: "target" },
  KN_SPEARSTAB: { effects: ["spearstab"], anchor: "target" },
  KN_SPEARBOOMERANG: { effects: ["spearboomerang"], anchor: "target" },
  KN_BRANDISHSPEAR: { effects: ["brandish"], anchor: "target" },
  KN_AUTOCOUNTER: { effects: ["autocounter"], anchor: "self" },
  LK_BERSERK: { effects: ["berserk"], anchor: "self" },
  LK_CONCENTRATION: { effects: ["twohand"], anchor: "self" },
  AC_CONCENTRATION: { effects: ["concentration"], anchor: "self" },
  HT_SKIDTRAP: { effects: ["skidtrap"], anchor: "ground" },
  HT_LANDMINE: { effects: ["landmine"], anchor: "ground" },
  HT_SANDMAN: { effects: ["sandman"], anchor: "ground" },
  HT_BLASTMINE: { effects: ["blastmine"], anchor: "ground" },
  HT_CLAYMORETRAP: { effects: ["claymore"], anchor: "ground" },
  HT_FREEZINGTRAP: { effects: ["freezingtrap"], anchor: "ground" },
  HT_SHOCKWAVE: { effects: ["shockwavehit"], anchor: "target" },
  MC_MAMMONITE: { effects: ["maemor"], anchor: "target" },
  MC_CARTREVOLUTION: { effects: ["cartrevolution"], anchor: "target" },
  MC_LOUD: { effects: ["loud"], anchor: "self" },
  BS_ADRENALINE: { effects: ["adrenaline"], anchor: "self" },
  BS_HAMMERFALL: { effects: ["black_hammerfall"], anchor: "ground" },
  BS_WEAPONPERFECT: { effects: ["weaponperfection"], anchor: "self" },
  BS_MAXIMIZE: { effects: ["maximizepower"], anchor: "self" },
  WS_MELTDOWN: { effects: ["melt"], anchor: "self" },
  WS_CARTBOOST: { effects: ["cart"], anchor: "self" },
  AS_SONICBLOW: { effects: ["sonicblow"], anchor: "target" },
  AS_POISONREACT: { effects: ["poisonreact"], anchor: "self" },
  AS_VENOMDUST: { effects: ["venomdust"], anchor: "ground", durationMs: 1600 },
  AS_SPLASHER: { effects: ["venomsplasher"], anchor: "target" },
  AS_ENCHANTPOISON: { effects: ["invenom"], anchor: "self" },
  CR_SHIELDCHARGE: { effects: ["shield_charge"], anchor: "target" },
  CR_HOLYCROSS: { effects: ["holy_cross"], anchor: "target" },
  CR_SHIELDBOOMERANG: { effects: ["shield"], anchor: "target" },
  CR_PROVIDENCE: { effects: ["providence"], anchor: "self" },
  CR_DEFENDER: { effects: ["deffender"], anchor: "self" },
  PR_MAGNIFICAT: { effects: ["magnificat"], anchor: "self" },
  PR_KYRIE: { effects: ["kyrie"], anchor: "self" },
  PR_IMPOSITIO: { effects: ["impositio"], anchor: "self" },
  PR_LEXAETERNA: { effects: ["lexaeterna"], anchor: "target" },
  PR_SANCTUARY: { effects: ["sanctuary"], anchor: "ground", durationMs: 2200 },
  PR_TURNUNDEAD: { effects: ["holyhit"], anchor: "target" },
  PR_ASPERSIO: { effects: ["aspersio"], anchor: "self" },
  PR_GLORIA: { effects: ["gloria"], anchor: "self" },
  PR_MAGNUS: { effects: ["magnus"], anchor: "ground", durationMs: 2000 },
  HP_ASSUMPTIO: { effects: ["asum"], anchor: "self" },
  MO_INVESTIGATE: { effects: ["investigate"], anchor: "target" },
  AM_DEMONSTRATION: { effects: ["demonstration"], anchor: "ground" },
  RG_STEALCOIN: { effects: ["steal_coin"], anchor: "target" },
  SA_FLAMELAUNCHER: { effects: ["enc_fire"], anchor: "self" },
  SA_FROSTWEAPON: { effects: ["enc_ice"], anchor: "self" },
  SA_LIGHTNINGLOADER: { effects: ["enc_wind"], anchor: "self" },
  SA_SEISMICWEAPON: { effects: ["enc_earth"], anchor: "self" },
  SA_SPELLBREAKER: { effects: ["spell"], anchor: "target" },
  SA_DISPELL: { effects: ["dispel"], anchor: "target" },
  PF_SOULBURN: { effects: ["soulburn"], anchor: "target" },
};

// Procedural skill FX profiles (used for skills without STR or when watch pack is not loaded)
const SKILL_PROC_MAP = {
  MG_FIREBOLT: ["firebolt", "fire", "target", 1],
  MG_COLDBOLT: ["coldbolt", "water", "target", 1],
  MG_LIGHTNINGBOLT: ["lightning", "wind", "target", 1],
  MG_FIREBALL: ["fireball", "fire", "target", 1],
  MG_THUNDERSTORM: ["lightning", "wind", "ground", 3],
  MG_FIREWALL: ["magnum", "fire", "ground", 1],
  MG_SOULSTRIKE: ["soul", "ghost", "target", 5],
  MG_NAPALMBEAT: ["napalm", "ghost", "target", 1],
  MG_FROSTDIVER: ["ice", "water", "target", 1],
  WZ_STORMGUST: ["storm", "water", "ground", 1],
  WZ_METEOR: ["meteor", "fire", "ground", 1],
  WZ_VERMILION: ["lightning", "wind", "ground", 4],
  WZ_HEAVENDRIVE: ["earth", "earth", "ground", 1],
  WZ_EARTHSPIKE: ["earth", "earth", "target", 1],
  WZ_JUPITEL: ["lightning", "wind", "target", 1],
  WZ_WATERBALL: ["coldbolt", "water", "target", 4],
  WZ_FROSTNOVA: ["nova", "water", "self", 1],
  WZ_SIGHTRASHER: ["magnum", "fire", "self", 1],
  WZ_SIGHTBLASTER: ["magnum", "fire", "self", 1],
  HW_NAPALMVULCAN: ["napalm", "ghost", "target", 5],
  HW_GRAVITATION: ["gravity", "ghost", "ground", 1],
  HW_MAGICCRASHER: ["bash", "neutral", "target", 1],
  SM_BASH: ["bash", "neutral", "target", 1],
  SM_MAGNUM: ["magnum", "fire", "self", 1],
  KN_PIERCE: ["spiral", "neutral", "target", 2],
  KN_SPEARSTAB: ["spiral", "neutral", "target", 1],
  KN_SPEARBOOMERANG: ["spiral", "neutral", "target", 1],
  KN_BRANDISHSPEAR: ["bowling", "neutral", "target", 2],
  KN_BOWLINGBASH: ["bowling", "neutral", "target", 2],
  KN_CHARGEATK: ["bash", "neutral", "target", 1],
  LK_SPIRALPIERCE: ["spiral", "neutral", "target", 5],
  LK_HEADCRUSH: ["bash", "neutral", "target", 1],
  LK_JOINTBEAT: ["bash", "neutral", "target", 1],
  CR_HOLYCROSS: ["cross", "holy", "target", 2],
  CR_GRANDCROSS: ["cross", "holy", "self", 1],
  CR_SHIELDCHARGE: ["shield", "neutral", "target", 1],
  CR_SHIELDBOOMERANG: ["shield", "neutral", "target", 1],
  PA_SHIELDCHAIN: ["shield", "neutral", "target", 5],
  PA_PRESSURE: ["pressure", "holy", "target", 1],
  PA_SACRIFICE: ["cross", "holy", "target", 1],
  AC_DOUBLE: ["double", "neutral", "target", 2],
  AC_SHOWER: ["shower", "neutral", "ground", 10],
  AC_CHARGEARROW: ["snipe", "neutral", "target", 1],
  HT_BLITZBEAT: ["falcon", "neutral", "target", 1],
  HT_PHANTASMIC: ["snipe", "ghost", "target", 1],
  HT_LANDMINE: ["trap", "earth", "ground", 1],
  HT_BLASTMINE: ["trap", "wind", "ground", 1],
  HT_CLAYMORETRAP: ["magnum", "fire", "ground", 1],
  SN_SHARPSHOOTING: ["snipe", "wind", "target", 1],
  SN_FALCONASSAULT: ["falcon", "holy", "target", 1],
  BA_MUSICALSTRIKE: ["snipe", "wind", "target", 1],
  DC_THROWARROW: ["snipe", "water", "target", 1],
  CG_ARROWVULCAN: ["double", "wind", "target", 5],
  CG_TAROTCARD: ["soul", "ghost", "target", 1],
  MC_MAMMONITE: ["coin", "holy", "target", 1],
  MC_CARTREVOLUTION: ["cart", "neutral", "target", 1],
  WS_CARTTERMINATION: ["cart", "fire", "target", 1],
  AM_ACIDTERROR: ["acid", "poison", "target", 1],
  AM_DEMONSTRATION: ["magnum", "fire", "ground", 1],
  CR_ACIDDEMONSTRATION: ["acid", "fire", "target", 1],
  AS_SONICBLOW: ["sonic", "neutral", "target", 8],
  AS_GRIMTOOTH: ["grim", "poison", "target", 1],
  AS_SPLASHER: ["acid", "poison", "target", 1],
  AS_VENOMKNIFE: ["double", "poison", "target", 1],
  ASC_METEORASSAULT: ["nova", "neutral", "self", 1],
  ASC_BREAKER: ["breaker", "ghost", "target", 1],
  TF_POISON: ["acid", "poison", "target", 1],
  RG_BACKSTAP: ["bash", "dark", "target", 1],
  RG_RAID: ["nova", "dark", "self", 1],
  RG_INTIMIDATE: ["bash", "dark", "target", 1],
  AL_HOLYLIGHT: ["cross", "holy", "target", 1],
  PR_TURNUNDEAD: ["cross", "holy", "target", 1],
  PR_MAGNUS: ["cross", "holy", "ground", 1],
  MO_EXTREMITYFIST: ["fist", "holy", "target", 1],
  MO_INVESTIGATE: ["palm", "neutral", "target", 1],
  CH_PALMSTRIKE: ["palm", "neutral", "target", 1],
  MO_FINGEROFFENSIVE: ["spheres", "holy", "target", 5],
  MO_TRIPLEATTACK: ["combo", "neutral", "target", 3],
  MO_CHAINCOMBO: ["combo", "neutral", "target", 4],
  MO_COMBOFINISH: ["palm", "neutral", "target", 1],
  CH_TIGERFIST: ["combo", "neutral", "target", 3],
  CH_CHAINCRUSH: ["combo", "neutral", "target", 5],
  AL_HEAL: ["heal", "holy", "self", 1],
};

function resolveProcProfile(skillId, skillName = "") {
  const row = SKILL_PROC_MAP[skillId];
  if (row) {
    return {
      kind: row[0],
      color: ELEMENT_COLORS[row[1]] || ELEMENT_COLORS.neutral,
      anchor: row[2],
      count: row[3] || 1,
    };
  }
  const n = String(skillName || "");
  if (/火箭|火球|隕石|火牆|火柱|怒爆|火/.test(n)) return { kind: "fireball", color: ELEMENT_COLORS.fire, anchor: "target", count: 1 };
  if (/冰箭|暴風雪|冰凍|水球|霜/.test(n)) return { kind: "coldbolt", color: ELEMENT_COLORS.water, anchor: "target", count: 1 };
  if (/雷擊|雷鳴|怒雷|雷爆/.test(n)) return { kind: "lightning", color: ELEMENT_COLORS.wind, anchor: "target", count: 1 };
  if (/崩裂|地刺|地震|地/.test(n)) return { kind: "earth", color: ELEMENT_COLORS.earth, anchor: "ground", count: 1 };
  if (/手推車/.test(n)) return { kind: "cart", color: ELEMENT_COLORS.fire, anchor: "target", count: 1 };
  if (/二連矢|箭雨|銳利|狙殺|奧義箭/.test(n)) return { kind: "double", color: ELEMENT_COLORS.neutral, anchor: "target", count: 2 };
  if (/閃電衝擊|獵鷹/.test(n)) return { kind: "falcon", color: ELEMENT_COLORS.holy, anchor: "target", count: 1 };
  if (/音速投擲/.test(n)) return { kind: "sonic", color: ELEMENT_COLORS.neutral, anchor: "target", count: 8 };
  if (/阿修羅/.test(n)) return { kind: "fist", color: ELEMENT_COLORS.holy, anchor: "target", count: 1 };
  if (/強酸|毒/.test(n)) return { kind: "acid", color: ELEMENT_COLORS.poison, anchor: "target", count: 1 };
  if (/十字|聖光|驅魔/.test(n)) return { kind: "cross", color: ELEMENT_COLORS.holy, anchor: "target", count: 1 };
  if (/螺旋|連刺|槍/.test(n)) return { kind: "spiral", color: ELEMENT_COLORS.neutral, anchor: "target", count: 2 };
  if (/金錢攻擊/.test(n)) return { kind: "coin", color: ELEMENT_COLORS.holy, anchor: "target", count: 1 };
  return { kind: "bash", color: ELEMENT_COLORS.neutral, anchor: "target", count: 1 };
}

function procDurationMs(effect) {
  const k = effect.fx.kind;
  if (k === "firebolt" || k === "coldbolt") return 560 + Math.min(10, Math.max(1, effect.lv || 5)) * 55;
  if (k === "storm" || k === "meteor") return 1150;
  if (k === "sonic") return 820;
  return 720;
}

// Procedural quad generator (compatible with playpq.com's WebGL quad format)
function evalProceduralQuads(effect, elapsedMs) {
  const dur = procDurationMs(effect);
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0 || elapsedMs >= dur) return [];
  const out = [];
  const i = elapsedMs / dur;
  const k = effect.fx.kind;
  const baseCol = effect.fx.color;
  const push = (x, y, w, h, alpha = 1, angle = 0, color = baseCol) => {
    const a = Math.max(0, Math.min(1, alpha));
    if (a <= 0.01) return;
    out.push({ x, y, w, h, alpha: a, angle, color });
  };
  const seg = (a, b, thickness, alpha = 1, color = baseCol) => {
    push((a.x + b.x) / 2, (a.y + b.y) / 2, Math.hypot(b.x - a.x, b.y - a.y), thickness, alpha, Math.atan2(b.y - a.y, b.x - a.x), color);
  };
  const ring = (c, rad, alpha, squash = 0.42, color = baseCol) => {
    for (let s = 0; s < 18; s += 1) {
      const a0 = (s * Math.PI * 2) / 18;
      const a1 = ((s + 1) * Math.PI * 2) / 18;
      seg(
        { x: c.x + Math.cos(a0) * rad, y: c.y + Math.sin(a0) * rad * squash },
        { x: c.x + Math.cos(a1) * rad, y: c.y + Math.sin(a1) * rad * squash },
        4,
        alpha,
        color
      );
    }
  };
  const burst = (c, u, radius = 44, color = baseCol) => {
    if (u < 0 || u > 1) return;
    push(c.x, c.y - 26, radius * (0.3 + u), radius * (0.3 + u), (1 - u) * 0.9, 0, color);
    for (let s = 0; s < 8; s += 1) {
      const a = (s * Math.PI) / 4;
      push(c.x + Math.cos(a) * u * radius, c.y - 26 + Math.sin(a) * u * radius, 5, 18 * (1 - u) + 3, 1 - u, a, color);
    }
  };
  const boltShot = (target, u, thin = false, color = baseCol) => {
    if (u < 0 || u > 1) return;
    const cx = effect.caster.x + (target.x - effect.caster.x) * u;
    const cy = effect.caster.y - 34 + (target.y - effect.caster.y) * u;
    seg(
      { x: cx - (target.x - effect.caster.x) * 0.14, y: cy - (target.y - effect.caster.y) * 0.14 },
      { x: cx, y: cy },
      thin ? 4 : 11,
      1,
      color
    );
    push(cx, cy, thin ? 7 : 20, thin ? 7 : 20, 0.95, 0, color);
  };

  const anchor = effect.fx.anchor === "self" ? effect.caster : effect.target;

  if (k === "firebolt" || k === "coldbolt" || k === "shower") {
    const count = k === "shower" ? 10 : Math.min(10, Math.max(3, effect.lv || 5));
    const stepMs = k === "shower" ? 38 : 55;
    for (let b = 0; b < count; b += 1) {
      const u = (elapsedMs - b * stepMs) / 280;
      const dx = ((b * 23) % 48) - 24;
      if (u >= 0 && u <= 1) {
        seg(
          { x: anchor.x + dx - 18, y: anchor.y - 165 + u * 145 },
          { x: anchor.x + dx, y: anchor.y - 115 + u * 145 },
          k === "shower" ? 4 : 13
        );
      }
      if (u >= 0.85 && u <= 1.75) {
        burst({ x: anchor.x + dx, y: anchor.y }, (u - 0.85) / 0.9, k === "shower" ? 26 : 40);
      }
    }
  } else if (k === "storm") {
    const fade = Math.sin(Math.PI * i);
    ring(anchor, 52 + 16 * Math.sin(i * 6), fade * 0.85);
    for (let s = 0; s < 14; s += 1) {
      const a = i * 9 + (s * Math.PI * 2) / 14;
      const r = 18 + (s % 4) * 14;
      const h = ((i * 1.4 + s / 14) % 1) * 105;
      push(anchor.x + Math.cos(a) * r, anchor.y - h, 10, 22, fade * 0.85, a);
    }
  } else if (k === "meteor") {
    for (let m = 0; m < 4; m += 1) {
      const u = (elapsedMs - m * 180) / 340;
      const dx = (m - 1.5) * 28;
      if (u >= 0 && u <= 1) {
        const mx = anchor.x + dx - 65 * (1 - u);
        const my = anchor.y - 160 * (1 - u) - 10;
        seg({ x: mx - 24, y: my - 40 }, { x: mx, y: my }, 18);
        push(mx, my, 28, 28, 1);
      }
      if (u >= 0.9 && u <= 1.8) {
        burst({ x: anchor.x + dx, y: anchor.y }, (u - 0.9) / 0.9, 64);
      }
    }
  } else if (k === "lightning") {
    const bolts = Math.max(1, effect.fx.count || 1);
    for (let b = 0; b < bolts; b += 1) {
      const dx = bolts === 1 ? 0 : (b - (bolts - 1) / 2) * 26;
      const u = (elapsedMs - b * 90) / 480;
      if (u >= 0 && u <= 1) {
        for (let z = 0; z < 6; z += 1) {
          seg(
            { x: anchor.x + dx + (z % 2 ? 12 : -12), y: anchor.y - 150 + z * 24 },
            { x: anchor.x + dx + (z % 2 ? -12 : 12), y: anchor.y - 126 + z * 24 },
            5,
            1 - u
          );
        }
        burst({ x: anchor.x + dx, y: anchor.y }, u, 50);
      }
    }
  } else if (k === "earth") {
    for (let e = 0; e < 7; e += 1) {
      const t = Math.max(0, Math.min(1, (i - e * 0.05) * 3));
      const rx = anchor.x + (e - 3) * 14;
      seg({ x: rx, y: anchor.y + 4 }, { x: rx - 4, y: anchor.y - 68 * Math.sin(t * Math.PI) }, 10, 1 - i);
    }
    ring(anchor, 50 * i, 1 - i);
  } else if (k === "double" || k === "snipe" || k === "soul" || k === "fireball" || k === "breaker" || k === "spheres") {
    const count = k === "double" ? 2 : k === "soul" || k === "spheres" ? 5 : 1;
    const thin = k === "double" || k === "snipe";
    for (let b = 0; b < count; b += 1) {
      const u = (elapsedMs - b * 65) / 260;
      boltShot({ x: anchor.x + ((b % 3) - 1) * 6, y: anchor.y }, u, thin);
    }
    burst(anchor, (elapsedMs - 240) / 420, k === "fireball" || k === "breaker" ? 72 : 42);
  } else if (k === "falcon") {
    const u = Math.min(1, elapsedMs / 360);
    const fx = effect.caster.x + (anchor.x - effect.caster.x) * u;
    const fy = effect.caster.y - 84 + u * (anchor.y - effect.caster.y + 52);
    const flap = Math.sin(u * 16) * 12;
    seg({ x: fx - 24, y: fy - flap }, { x: fx, y: fy }, 6, 1 - i * 0.4);
    seg({ x: fx, y: fy }, { x: fx + 24, y: fy - flap }, 6, 1 - i * 0.4);
    burst(anchor, (elapsedMs - 320) / 360, 52);
  } else if (k === "cart") {
    const u = Math.min(1, elapsedMs / 320);
    const cx = effect.caster.x + (anchor.x - effect.caster.x) * u;
    const cy = anchor.y - 30;
    seg({ x: cx - 28, y: cy - 18 }, { x: cx + 22, y: cy - 18 }, 6, 1 - i);
    seg({ x: cx - 24, y: cy + 6 }, { x: cx + 24, y: cy + 6 }, 6, 1 - i);
    seg({ x: cx - 22, y: cy - 18 }, { x: cx - 22, y: cy + 6 }, 6, 1 - i);
    seg({ x: cx + 22, y: cy - 18 }, { x: cx + 22, y: cy + 6 }, 6, 1 - i);
    burst(anchor, (elapsedMs - 260) / 420, 66);
  } else if (k === "acid") {
    const u = Math.min(1, elapsedMs / 320);
    const ax = effect.caster.x + (anchor.x - effect.caster.x) * u;
    const ay = effect.caster.y - 34 + (anchor.y - effect.caster.y) * u - 70 * Math.sin(Math.PI * u);
    if (u < 1) push(ax, ay, 14, 16, 1, u * 6);
    const bu = (elapsedMs - 280) / 440;
    if (bu >= 0) {
      ring(anchor, 44 * bu, 1 - bu);
      for (let s = 0; s < 10; s += 1) {
        push(anchor.x + Math.sin(s * 4) * 40 * bu, anchor.y - 52 * bu * (1 - bu) - 10, 8, 12, 1 - bu);
      }
    }
  } else if (k === "cross" || k === "pressure") {
    const a = Math.sin(Math.PI * i);
    const yOff = k === "pressure" ? -90 * (1 - Math.min(1, i * 2.5)) : 0;
    push(anchor.x, anchor.y - 46 + yOff, 14, 125, a);
    push(anchor.x, anchor.y - 58 + yOff, 92, 14, a);
    ring(anchor, 22 + 56 * i, 1 - i);
  } else if (k === "magnum" || k === "nova") {
    ring(anchor, 18 + 76 * i, 1 - i);
    for (let s = 0; s < 14; s += 1) {
      const a = (s * Math.PI * 2) / 14;
      push(anchor.x + Math.cos(a) * 76 * i, anchor.y - 16 + Math.sin(a) * 32 * i, 12, 34, 1 - i, a);
    }
  } else if (k === "spiral") {
    const u = Math.min(1, elapsedMs / 300);
    const sx = effect.caster.x + (anchor.x - effect.caster.x) * u;
    const sy = anchor.y - 32;
    seg({ x: sx - 64, y: sy }, { x: sx + 22, y: sy }, 6, 1 - i);
    for (let r = 0; r < 5; r += 1) {
      ring({ x: anchor.x - 32 + r * 14, y: sy }, 12 + 4 * Math.sin(i * 22 + r), 1 - i, 1);
    }
  } else if (k === "shield") {
    const u = Math.sin(Math.PI * i);
    const sx = effect.caster.x + (anchor.x - effect.caster.x) * u;
    const sy = anchor.y - 38;
    push(sx, sy, 26, 30, 1 - i * 0.4, i * 4);
    burst(anchor, (elapsedMs - 260) / 400, 44);
  } else if (k === "coin") {
    for (let c = 0; c < 9; c += 1) {
      push(anchor.x + Math.sin(c * 2.7) * 44 * i, anchor.y - 78 * Math.sin(i * Math.PI) + (c % 3) * 8, 10, 10, 1 - i);
    }
    burst(anchor, i, 48);
  } else if (k === "sonic") {
    for (let s = 0; s < 8; s += 1) {
      const su = (elapsedMs - s * 58) / 280;
      if (su >= 0 && su <= 1) {
        const dir = s % 2 ? 1 : -1;
        seg({ x: anchor.x - 32 * dir, y: anchor.y - 60 }, { x: anchor.x + 32 * dir, y: anchor.y - 8 }, 6, 1 - su);
        burst({ x: anchor.x + dir * 8, y: anchor.y }, su, 40);
      }
    }
  } else if (k === "fist") {
    ring(anchor, 25 + 85 * i, 1 - i);
    push(anchor.x, anchor.y - 54, 42 * (0.6 + i), 150, (1 - i) * 0.95);
    burst(anchor, i, 96);
  } else if (k === "ice") {
    for (let s = 0; s < 7; s += 1) {
      push(anchor.x + (s - 3) * 8, anchor.y - 24 - (s % 3) * 9, 9, 44, 1 - i, -0.2 + (s % 3) * 0.2);
    }
    ring(anchor, 36, 1 - i);
  } else if (k === "heal") {
    const a = Math.sin(Math.PI * i);
    push(anchor.x, anchor.y - 52, 46, 130, a * 0.75);
    ring(anchor, 26 + 8 * Math.sin(i * 6), a);
  } else {
    // bash / bowling / combo / palm / grim / trap / napalm / generic impact
    const hits = Math.max(1, Math.min(5, effect.fx.count || 1));
    for (let h = 0; h < hits; h += 1) {
      const hu = (elapsedMs - h * 75) / 380;
      burst({ x: anchor.x + (h % 2 ? 8 : -8), y: anchor.y }, hu, k === "bowling" || k === "napalm" ? 62 : 44);
    }
    seg({ x: anchor.x - 34 * i, y: anchor.y - 58 }, { x: anchor.x + 34 * i, y: anchor.y - 8 }, 7, 1 - i);
  }

  return out;
}

// ── RO .str JSON keyframe interpolation (matches playpq.com XO / QO) ────────
const STR_SCRATCH = {
  srcalpha: 0,
  destalpha: 0,
  angle: 0,
  aniframe: 0,
  color: new Float64Array(4),
  pos: new Float64Array(2),
  uv: new Float64Array(8),
  xy: new Float64Array(8),
};

function evalStrLayer(layer, frame) {
  if (!Number.isFinite(frame) || !Array.isArray(layer?.textures) || !layer.textures.length) return null;
  const keys = layer.keys;
  if (!Array.isArray(keys) || !keys.length) return null;

  let maxFrame = 0;
  let lastKey0Frame = 0;
  let k0Idx = -1;
  let k1Idx = -1;
  for (let i = 0; i < keys.length; i += 1) {
    const kf = keys[i];
    if (kf.frame <= frame) {
      if (kf.type === 0) k0Idx = i;
      if (kf.type === 1) k1Idx = i;
    }
    if (kf.frame > maxFrame) maxFrame = kf.frame;
    if (kf.type === 0 && kf.frame > lastKey0Frame) lastKey0Frame = kf.frame;
  }
  if (k0Idx < 0 || (k1Idx < 0 && maxFrame < frame)) return null;

  const k0 = keys[k0Idx];
  const k1 = keys[k1Idx];
  const dt = frame - k0.frame;
  STR_SCRATCH.srcalpha = k0.srcalpha;
  STR_SCRATCH.destalpha = k0.destalpha;

  if (k1Idx !== k0Idx + 1 || !k1 || k1.frame !== k0.frame) {
    if (k1 && lastKey0Frame <= k0.frame) return null;
    STR_SCRATCH.angle = k0.angle;
    STR_SCRATCH.aniframe = k0.aniframe;
    STR_SCRATCH.color.set(k0.color);
    STR_SCRATCH.pos.set(k0.pos);
    STR_SCRATCH.uv.set(k0.uv);
    STR_SCRATCH.xy.set(k0.xy);
  } else {
    for (let j = 0; j < 4; j += 1) STR_SCRATCH.color[j] = k0.color[j] + k1.color[j] * dt;
    for (let j = 0; j < 8; j += 1) {
      STR_SCRATCH.uv[j] = k0.uv[j] + k1.uv[j] * dt;
      STR_SCRATCH.xy[j] = k0.xy[j] + k1.xy[j] * dt;
    }
    STR_SCRATCH.angle = k0.angle + k1.angle * dt;
    STR_SCRATCH.pos[0] = k0.pos[0] + k1.pos[0] * dt;
    STR_SCRATCH.pos[1] = k0.pos[1] + k1.pos[1] * dt;
    switch (k1.anitype) {
      case 1: STR_SCRATCH.aniframe = k0.aniframe + k1.aniframe * dt; break;
      case 2: STR_SCRATCH.aniframe = Math.min(k0.aniframe + k1.delay * dt, layer.textures.length - 1); break;
      case 3: STR_SCRATCH.aniframe = (k0.aniframe + k1.delay * dt) % layer.textures.length; break;
      case 4: STR_SCRATCH.aniframe = (k0.aniframe - k1.delay * dt) % layer.textures.length; break;
      default: STR_SCRATCH.aniframe = 0; break;
    }
  }

  const texCnt = layer.textures.length;
  const texIdx = Math.floor(((STR_SCRATCH.aniframe % texCnt) + texCnt) % texCnt);
  return {
    destalpha: STR_SCRATCH.destalpha,
    angle: STR_SCRATCH.angle,
    texName: layer.textures[texIdx],
    pos: STR_SCRATCH.pos,
    xy: STR_SCRATCH.xy,
    uv: STR_SCRATCH.uv,
    color: STR_SCRATCH.color,
  };
}

function createSoftGlowPixels() {
  const data = new Uint8Array(32 * 32 * 4);
  for (let y = 0; y < 32; y += 1) {
    for (let x = 0; x < 32; x += 1) {
      const dx = (x + 0.5) / 16 - 1;
      const dy = (y + 0.5) / 16 - 1;
      const d = Math.hypot(dx, dy);
      const a = d >= 1 ? 0 : Math.pow(1 - d, 1.7);
      const off = (y * 32 + x) * 4;
      data[off] = 255;
      data[off + 1] = 255;
      data[off + 2] = 255;
      data[off + 3] = Math.round(a * 255);
    }
  }
  return data;
}

export function createSkillFxEngine(canvas, { loadEffectBundle, stageW = 640, stageH = 248 } = {}) {
  const strScale = 0.5;
  const activeStr = [];
  const activeProc = [];
  const loadedStr = new Map();
  const loadingStr = new Map();
  const texCache = new Map();
  const firstFrameCache = new WeakMap();
  let disposed = false;
  let dirty = false;

  let gl = null;
  let program = null;
  let buffer = null;
  let glowTex = null;
  let aPos = -1;
  let aUv = -1;
  let uColor = null;
  let uAdditive = null;
  let uImage = null;
  let blendTable = null;
  const quadVerts = new Float32Array(16);

  try {
    gl = canvas?.getContext("webgl", { alpha: true, premultipliedAlpha: true }) || null;
  } catch {
    gl = null;
  }

  if (gl) {
    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };
    const vs = compile(
      gl.VERTEX_SHADER,
      `attribute vec2 p; attribute vec2 uv; varying vec2 t;
       void main(){ t=uv; gl_Position=vec4(p.x/${(stageW / 2).toFixed(1)}-1.0, 1.0-p.y/${(stageH / 2).toFixed(1)}, 0.0, 1.0); }`
    );
    const fs = compile(
      gl.FRAGMENT_SHADER,
      `precision mediump float; uniform sampler2D image; uniform vec4 color; uniform float additive; varying vec2 t;
       void main(){ vec4 c=texture2D(image,t)*color; gl_FragColor=vec4(c.rgb*c.a, c.a*(1.0-additive)); }`
    );
    if (vs && fs) {
      program = gl.createProgram();
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        program = null;
      }
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    }
    if (program) {
      buffer = gl.createBuffer();
      glowTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, glowTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 32, 32, 0, gl.RGBA, gl.UNSIGNED_BYTE, createSoftGlowPixels());
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      aPos = gl.getAttribLocation(program, "p");
      aUv = gl.getAttribLocation(program, "uv");
      uColor = gl.getUniformLocation(program, "color");
      uAdditive = gl.getUniformLocation(program, "additive");
      uImage = gl.getUniformLocation(program, "image");
      blendTable = [
        gl.ZERO, gl.ZERO, gl.ONE, gl.SRC_COLOR, gl.ONE_MINUS_SRC_COLOR,
        gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.DST_ALPHA, gl.ONE_MINUS_DST_ALPHA,
        gl.DST_COLOR, gl.ONE_MINUS_DST_COLOR, gl.SRC_ALPHA_SATURATE,
      ];
    } else {
      gl = null;
    }
  }

  function getFirstFrame(data) {
    let f0 = firstFrameCache.get(data);
    if (f0 === undefined) {
      const candidates = data.layers.flatMap((l) =>
        (l.keys || []).filter((k) => k.type === 0 && (k.color?.[3] ?? 1) > 0).map((k) => k.frame)
      );
      f0 = candidates.length ? Math.min(...candidates) : 0;
      if (!Number.isFinite(f0) || f0 >= data.maxKey) f0 = 0;
      firstFrameCache.set(data, f0);
    }
    return f0;
  }

  function loadTextureFromUrl(texKey, url) {
    if (!gl || !url) return Promise.resolve(null);
    if (texCache.has(texKey)) return texCache.get(texKey);
    const prom = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        if (disposed || !gl) { resolve(null); return; }
        const tex = gl.createTexture();
        if (!tex) { resolve(null); return; }
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        resolve(tex);
      };
      img.onerror = () => resolve(null);
      img.src = url;
    });
    texCache.set(texKey, prom);
    return prom;
  }

  function ensureStrLoaded(effectName) {
    if (!gl || !loadEffectBundle || loadedStr.has(effectName) || loadingStr.has(effectName)) return;
    const prom = Promise.resolve(loadEffectBundle(effectName))
      .then(async (bundle) => {
        if (!bundle || disposed) {
          loadedStr.set(effectName, null);
          return;
        }
        const entries = await Promise.all(
          [...bundle.textureUrls.entries()].map(async ([tName, url]) => [tName, await loadTextureFromUrl(`${effectName}:${tName}`, url)])
        );
        const textures = new Map(entries.filter(([, tex]) => Boolean(tex)));
        if (!disposed) {
          loadedStr.set(effectName, { data: bundle.data, textures });
        }
      })
      .catch(() => {
        loadedStr.set(effectName, null);
      })
      .finally(() => {
        loadingStr.delete(effectName);
      });
    loadingStr.set(effectName, prom);
  }

  function drawQuad(state, tex, x, y, scale) {
    const cos = Math.cos(state.angle || 0);
    const sin = Math.sin(state.angle || 0);
    const order = [0, 1, 3, 2];
    for (let i = 0; i < 4; i += 1) {
      const idx = order[i];
      const rx = state.xy[idx];
      const ry = state.xy[idx + 4];
      quadVerts[i * 4] = x + (state.pos[0] - 320 + rx * cos - ry * sin) * scale;
      quadVerts[i * 4 + 1] = y + (state.pos[1] - 320 + rx * sin + ry * cos) * scale;
      quadVerts[i * 4 + 2] = state.uv[idx];
      quadVerts[i * 4 + 3] = state.uv[idx + 4];
    }
    const dst = blendTable[state.destalpha] ?? gl.ONE_MINUS_SRC_ALPHA;
    const additive = dst === gl.ONE || dst === gl.DST_ALPHA;
    gl.uniform1f(uAdditive, additive ? 1 : 0);
    if (additive) gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform4f(
      uColor,
      Math.max(0, Math.min(1, state.color[0])),
      Math.max(0, Math.min(1, state.color[1])),
      Math.max(0, Math.min(1, state.color[2])),
      Math.max(0, Math.min(1, state.color[3]))
    );
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.DYNAMIC_DRAW);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  // Fallback 2D canvas draw (if WebGL is unavailable)
  const fallbackCtx = !gl && canvas ? canvas.getContext("2d") : null;

  return {
    isWebGL: Boolean(gl),
    resetPackCache() {
      loadedStr.clear();
      loadingStr.clear();
      if (gl) {
        for (const prom of texCache.values()) {
          prom.then((t) => { if (t && gl) gl.deleteTexture(t); });
        }
      }
      texCache.clear();
    },
    clear() {
      activeStr.length = 0;
      activeProc.length = 0;
      dirty = true;
    },
    hasActive() {
      return activeStr.length > 0 || activeProc.length > 0;
    },
    playSkill(skillId, { skillName = "", caster, target, lv = 5, now = performance.now(), hasPackEffects = false } = {}) {
      if (disposed || !caster || !target) return;
      const strSpec = skillId ? SKILL_STR_EFFECTS[skillId] : null;
      let playedStr = false;
      if (gl && hasPackEffects && strSpec?.effects?.length) {
        const anchor = strSpec.anchor === "self" ? caster : target;
        const pool = strSpec.variants?.length ? strSpec.variants : strSpec.effects;
        const chosen = strSpec.variants?.length
          ? [pool[Math.floor(Math.random() * pool.length)]]
          : pool;
        for (const effName of chosen) {
          ensureStrLoaded(effName);
          if (loadedStr.get(effName) !== null) {
            activeStr.push({
              name: effName,
              x: anchor.x,
              y: anchor.y - 24,
              start: now,
              duration: strSpec.durationMs,
            });
            if (activeStr.length > 36) activeStr.shift();
            playedStr = true;
          }
        }
      }
      if (!playedStr || strSpec?.secondaryProcedural) {
        const fx = resolveProcProfile(skillId, skillName);
        activeProc.push({
          effect: { fx, caster: { ...caster }, target: { ...target }, lv: Math.max(1, Math.min(10, Number(lv) || 5)) },
          start: now,
        });
        if (activeProc.length > 36) activeProc.shift();
      }
    },
    render(now) {
      if (disposed) return;
      const prevCount = activeStr.length + activeProc.length;
      for (let i = activeStr.length - 1; i >= 0; i -= 1) {
        const item = activeStr[i];
        const entry = loadedStr.get(item.name);
        if (entry === null) {
          activeStr.splice(i, 1);
          continue;
        }
        const naturalMs = entry?.data
          ? ((entry.data.maxKey - getFirstFrame(entry.data)) / Math.max(1, entry.data.fps || 30)) * 1000
          : 1500;
        const limit = item.duration ?? Math.max(450, Math.min(3500, naturalMs));
        if (now - item.start >= limit) activeStr.splice(i, 1);
      }
      for (let i = activeProc.length - 1; i >= 0; i -= 1) {
        if (now - activeProc[i].start >= procDurationMs(activeProc[i].effect)) {
          activeProc.splice(i, 1);
        }
      }
      if (activeStr.length + activeProc.length < prevCount) dirty = true;
      if (!activeStr.length && !activeProc.length && !dirty) return;

      if (gl && !gl.isContextLost()) {
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        dirty = false;
        if (!activeStr.length && !activeProc.length) return;

        gl.useProgram(program);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.enable(gl.BLEND);
        gl.disable(gl.DEPTH_TEST);
        gl.activeTexture(gl.TEXTURE0);
        gl.uniform1i(uImage, 0);
        gl.enableVertexAttribArray(aPos);
        gl.enableVertexAttribArray(aUv);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0);
        gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 8);

        let drawn = 0;
        for (const p of activeProc) {
          const quads = evalProceduralQuads(p.effect, now - p.start);
          for (const q of quads) {
            if (drawn++ >= 1536) break;
            drawQuad(
              {
                pos: [320, 320],
                xy: [-q.w / 2, q.w / 2, q.w / 2, -q.w / 2, -q.h / 2, -q.h / 2, q.h / 2, q.h / 2],
                uv: [0, 1, 1, 0, 0, 0, 1, 1],
                color: [q.color[0], q.color[1], q.color[2], q.alpha],
                angle: q.angle,
                destalpha: 2,
              },
              glowTex,
              q.x,
              q.y,
              1
            );
            dirty = true;
          }
        }

        for (const s of activeStr) {
          const entry = loadedStr.get(s.name);
          if (!entry || now < s.start) continue;
          const data = entry.data;
          const fps = data.fps > 0 ? data.fps : 30;
          const maxKey = data.maxKey > 0 ? data.maxKey : 1;
          const frame = (((now - s.start) * fps) / 1000 + getFirstFrame(data)) % maxKey;
          const scale = data.kind === "sprite" ? 1 : strScale;
          for (const layer of data.layers) {
            const st = evalStrLayer(layer, frame);
            if (!st) continue;
            const tex = entry.textures.get(st.texName);
            if (tex) {
              drawQuad(st, tex, s.x, s.y, scale);
              dirty = true;
            }
          }
        }
      } else if (fallbackCtx) {
        const dpr = canvas.width / stageW;
        fallbackCtx.save();
        fallbackCtx.clearRect(0, 0, canvas.width, canvas.height);
        fallbackCtx.scale(dpr, dpr);
        fallbackCtx.globalCompositeOperation = "lighter";
        for (const p of activeProc) {
          for (const q of evalProceduralQuads(p.effect, now - p.start)) {
            fallbackCtx.save();
            fallbackCtx.translate(q.x, q.y);
            fallbackCtx.rotate(q.angle || 0);
            fallbackCtx.fillStyle = `rgba(${Math.round(q.color[0] * 255)},${Math.round(q.color[1] * 255)},${Math.round(q.color[2] * 255)},${(q.alpha * 0.72).toFixed(3)})`;
            fallbackCtx.beginPath();
            fallbackCtx.ellipse(0, 0, Math.max(1, q.w / 2), Math.max(1, q.h / 2), 0, 0, Math.PI * 2);
            fallbackCtx.fill();
            fallbackCtx.restore();
            dirty = true;
          }
        }
        fallbackCtx.restore();
      }
    },
    dispose() {
      disposed = true;
      activeStr.length = 0;
      activeProc.length = 0;
      this.resetPackCache();
      if (gl) {
        if (glowTex) gl.deleteTexture(glowTex);
        if (buffer) gl.deleteBuffer(buffer);
        if (program) gl.deleteProgram(program);
      }
    },
  };
}
