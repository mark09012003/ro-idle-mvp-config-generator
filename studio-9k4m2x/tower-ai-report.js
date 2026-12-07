const ELEMENT_ZH = {
  neutral: "無", water: "水", earth: "地", fire: "火", wind: "風",
  poison: "毒", holy: "聖", dark: "暗", ghost: "念", undead: "不死",
};

const RACE_ZH = {
  formless: "無形", undead: "不死", brute: "動物", plant: "植物", insect: "昆蟲",
  fish: "魚貝", demon: "惡魔", demihuman: "人形", angel: "天使", dragon: "龍族",
};

const SIZE_ZH = { small: "小", medium: "中", large: "大" };

const STATUS_ZH = {
  cleared: "通關",
  wipe: "團滅",
  stuck: "卡關（30分鐘無進展）",
  floorCap: "超時（60分鐘上限）",
  retreat: "撤退（存活人數不足）",
};

const REVIVE_ZH = {
  "combat-resurrection": "戰鬥復活術",
  "door-resurrection": "門後復活術",
  "door-leaf": "門後天地樹葉子",
  "segment-reset": "分段檢查點回歸",
  "unrevived": "未能復活",
};

const MODE_ZH = {
  tower: "專屬終結塔設定",
  idle: "沿用一般掛機設定",
  auto: "引擎自動建議",
};

function fmtNum(n) {
  return Math.round(Number(n) || 0).toLocaleString("en-US");
}

function fmtTime(ms) {
  const sec = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m >= 60
    ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}

function fmtStepTime(ms) {
  const totalSec = (Number(ms) || 0) / 1000;
  const m = Math.floor(totalSec / 60);
  const s = (totalSec % 60).toFixed(1).padStart(4, "0");
  return `${m}:${s}`;
}

function fmtFloorRanges(ranges) {
  if (!Array.isArray(ranges) || !ranges.length) return "";
  return ranges.map(r => {
    if (!Array.isArray(r) || !r.length) return "";
    const [a, b] = r;
    return b != null && b !== a ? `${a}-${b}F` : `${a}F`;
  }).filter(Boolean).join(", ");
}

function fmtCond(cond, names = {}) {
  if (!cond || typeof cond !== "object") return "";
  const parts = [];
  const floors = cond.floors || cond.towerFloors;
  if (Array.isArray(floors) && floors.length) parts.push(`樓層=${fmtFloorRanges(floors)}`);
  if (cond.hpBelow != null) parts.push(`自己HP<${cond.hpBelow}%`);
  if (cond.hpAbove != null) parts.push(`自己HP>${cond.hpAbove}%`);
  if (cond.spBelow != null) parts.push(`自己SP<${cond.spBelow}%`);
  if (cond.spAbove != null) parts.push(`自己SP>${cond.spAbove}%`);
  if (cond.targetHpBelow != null) parts.push(`目標HP<${cond.targetHpBelow}%`);
  if (cond.targetHpAbove != null) parts.push(`目標HP>${cond.targetHpAbove}%`);
  if (cond.targetBoss === true) parts.push("只對Boss/MVP");
  if (cond.targetBoss === false) parts.push("只對小怪");
  if (Array.isArray(cond.targetElements) && cond.targetElements.length) {
    parts.push(`怪屬性=${cond.targetElements.map(e => ELEMENT_ZH[e] || e).join("/")}`);
  }
  if (Array.isArray(cond.targetRaces) && cond.targetRaces.length) {
    parts.push(`怪種族=${cond.targetRaces.map(r => RACE_ZH[r] || r).join("/")}`);
  }
  if (Array.isArray(cond.targetSizes) && cond.targetSizes.length) {
    parts.push(`怪體型=${cond.targetSizes.map(s => SIZE_ZH[s] || s).join("/")}`);
  }
  if (Array.isArray(cond.targetMonsters) && cond.targetMonsters.length) {
    parts.push(`指定怪=${cond.targetMonsters.map(id => names.monsters?.[id] || `#${id}`).join("/")}`);
  }
  if (cond.mobCountAtLeast != null) parts.push(`周圍怪≥${cond.mobCountAtLeast}`);
  if (cond.mobCountAtMost != null) parts.push(`周圍怪≤${cond.mobCountAtMost}`);
  if (cond.minAggro != null) parts.push(`仇恨怪≥${cond.minAggro}`);
  if (cond.allyHpBelow != null) parts.push(`隊友HP<${cond.allyHpBelow}%`);
  if (cond.allyCountBelow != null) parts.push(`低血隊友≥${cond.allyCountBelow}`);
  if (cond.allyDead === true) parts.push("有隊友陣亡");
  if (cond.minIntervalSec != null) parts.push(`間隔≥${cond.minIntervalSec}s`);
  if (cond.refreshBeforeSec != null) parts.push(`剩${cond.refreshBeforeSec}s補放`);
  if (cond.requireStatus) parts.push(`需要狀態=${cond.requireStatus}`);
  if (cond.forbidStatus) parts.push(`排除狀態=${cond.forbidStatus}`);
  if (cond.selfAilment) parts.push(`自己異常=${cond.selfAilment}`);
  if (cond.allyAilment) parts.push(`隊友異常=${cond.allyAilment}`);
  if (cond.targetStatus) parts.push(`怪狀態=${cond.targetStatus}`);
  if (cond.notTargetStatus) parts.push(`怪無狀態=${cond.notTargetStatus}`);
  if (cond.inCombat === true) parts.push("戰鬥中");
  if (cond.inCombat === false) parts.push("非戰鬥中");
  return parts.join(" & ");
}

function resolveSkillName(id, names) {
  return names?.skills?.[id] || id;
}

function resolveItemName(id, names) {
  return names?.items?.[id] || `#${id}`;
}

function resolveMobName(id, names) {
  return names?.monsters?.[id] || `#${id}`;
}

function formatSkillRule(s, names) {
  const name = resolveSkillName(s.skill, names);
  const lv = s.lv != null ? `Lv.${s.lv}` : "";
  const tags = [];
  if (s.enabled === false) tags.push("停用");
  if (s.use === "attack") {
    tags.push(`SP≥${s.percent ?? 0}%`);
    if (s.repeat === "once") tags.push(`每隻怪一次${s.maxAttempts ? `(最多${s.maxAttempts}次)` : ""}`);
    if (s.targetMonsterId) tags.push(`限對:${resolveMobName(s.targetMonsterId, names)}`);
  } else if (s.use === "heal") {
    tags.push(`觸發<${s.percent ?? 60}%`);
    if (s.minSpPercent) tags.push(`SP≥${s.minSpPercent}%`);
    if (s.target === "self") tags.push("僅自己");
    else if (s.target === "allies") tags.push(s.allyNames?.length ? `只給:${s.allyNames.join(",")}` : "只給隊友");
    else if (s.allyNames?.length) tags.push(`自己+${s.allyNames.join(",")}`);
  } else if (s.use === "buff") {
    if (s.minSpPercent || s.percent) tags.push(`SP≥${s.minSpPercent ?? s.percent}%`);
    if (s.target === "self") tags.push("僅自己");
    else if (s.target === "allies") tags.push(s.allyNames?.length ? `只給:${s.allyNames.join(",")}` : "只給隊友");
    else if (s.allyNames?.length) tags.push(`自己+${s.allyNames.join(",")}`);
    if (s.allyLv != null && s.allyLv !== s.lv) tags.push(`隊友Lv.${s.allyLv}`);
  }
  const c = fmtCond(s.cond, names);
  if (c) tags.push(`條件[${c}]`);
  return `${name} ${lv}${tags.length ? ` (${tags.join(" · ")})` : ""}`;
}

function formatEquipRule(r, names) {
  const when = [];
  if (r.enabled === false) when.push("停用");
  if (r.whenSit) when.push("坐下時");
  if (r.elements?.length) when.push(`屬性=${r.elements.map(e => ELEMENT_ZH[e] || e).join("/")}`);
  if (r.elementLvs?.length) when.push(`屬等=${r.elementLvs.join("/")}`);
  if (r.races?.length) when.push(`種族=${r.races.map(x => RACE_ZH[x] || x).join("/")}`);
  if (r.sizes?.length) when.push(`體型=${r.sizes.map(x => SIZE_ZH[x] || x).join("/")}`);
  if (r.monsterIds?.length) when.push(`怪=${r.monsterIds.map(id => resolveMobName(id, names)).join("/")}`);
  const c = fmtCond(r.cond, names);
  if (c) when.push(`條件[${c}]`);

  const gear = [];
  for (const id of r.gearItemIds ?? []) gear.push(resolveItemName(id, names));
  if (!gear.length && r.gear?.length) gear.push(`裝備UID:${r.gear.join(",")}`);
  if (r.ammoId != null) gear.push(`彈藥:${resolveItemName(r.ammoId, names)}`);
  else if (r.ammo != null) gear.push(`彈藥UID:${r.ammo}`);
  return `${when.length ? when.join(" + ") : "全部"} → ${gear.length ? gear.join("、") : "(無指定裝備)"}`;
}

function selectDiagnosticLogs(logs, maxLines = 70) {
  if (!Array.isArray(logs) || !logs.length) return [];
  if (logs.length <= maxLines) return logs;

  const pickedIdx = new Set();
  // 1. Always include first 6 entries (floor start & initial buffs)
  for (let i = 0; i < Math.min(6, logs.length); i++) pickedIdx.add(i);
  // 2. Around every death event (10 lines before + 3 lines after)
  for (let i = 0; i < logs.length; i++) {
    if (logs[i].kind === "death") {
      for (let j = Math.max(0, i - 10); j <= Math.min(logs.length - 1, i + 3); j++) {
        pickedIdx.add(j);
      }
    }
  }
  // 3. Prioritize high-signal events (ailments, equips, revives, boss spawns, heals) over generic small-mob kill lines
  for (let i = 0; i < logs.length; i++) {
    const e = logs[i];
    if (e.kind === "equip" || (e.kind === "incoming" && e.key) || (e.key && !e.text?.startsWith("擊倒 "))) {
      pickedIdx.add(i);
    }
  }
  // 4. Tail entries leading into wipe / stall / end
  const tailCount = Math.min(35, logs.length);
  for (let i = logs.length - tailCount; i < logs.length; i++) pickedIdx.add(i);

  const sorted = [...pickedIdx].sort((a, b) => a - b);
  // If still over budget, trim middle non-death/non-tail entries while keeping start + deaths + tail
  let finalIdx = sorted;
  if (sorted.length > maxLines) {
    const mustKeep = new Set();
    for (let i = 0; i < Math.min(4, logs.length); i++) mustKeep.add(i);
    for (let i = 0; i < logs.length; i++) {
      if (logs[i].kind === "death") {
        for (let j = Math.max(0, i - 6); j <= Math.min(logs.length - 1, i + 2); j++) mustKeep.add(j);
      }
    }
    for (let i = Math.max(0, logs.length - 28); i < logs.length; i++) mustKeep.add(i);
    const keepList = [...mustKeep].sort((a, b) => a - b);
    if (keepList.length >= maxLines) {
      finalIdx = keepList.slice(keepList.length - maxLines);
    } else {
      const remainingBudget = maxLines - keepList.length;
      const extras = sorted.filter(i => !mustKeep.has(i));
      const stride = Math.max(1, Math.ceil(extras.length / remainingBudget));
      for (let k = 0; k < extras.length && mustKeep.size < maxLines; k += stride) {
        mustKeep.add(extras[k]);
      }
      finalIdx = [...mustKeep].sort((a, b) => a - b);
    }
  }

  const out = [];
  let prev = -1;
  for (const idx of finalIdx) {
    if (prev >= 0 && idx > prev + 1) {
      out.push({ gap: idx - prev - 1 });
    }
    out.push(logs[idx]);
    prev = idx;
  }
  return out;
}

function formatLogEntry(entry) {
  if (entry.gap) return `...（省略中間 ${entry.gap} 筆紀錄）...`;
  const vitals = entry.hp != null ? ` [HP ${fmtNum(entry.hp)} / SP ${fmtNum(entry.sp ?? 0)}]` : "";
  return `[#${entry.step} ${fmtStepTime(entry.atMs)}] (${entry.kind}) ${entry.text}${vitals}`;
}

function renderFloorDiagnostics(f, floorCatalogMap, maxLogLines = 70) {
  const lines = [];
  const statusText = STATUS_ZH[f.status] || f.status;
  const bossTag = f.bossNames?.length ? ` · Boss: ${f.bossNames.join("、")}` : "";
  lines.push(`### 第 ${f.floor} 樓（${statusText}${bossTag}）`);

  const catFloor = floorCatalogMap.get(f.floor);
  if (catFloor?.mobs?.length) {
    const mobDesc = catFloor.mobs.map(m => {
      const elZh = ELEMENT_ZH[m.element] || m.element;
      const raceZh = RACE_ZH[m.race] || m.race;
      const sizeZh = SIZE_ZH[m.size] || m.size;
      const tag = m.mvp ? "[MVP]" : (m.boss ? "[Boss]" : "");
      return `${tag}${m.name}×${m.count} (${elZh}${m.elementLv}/${raceZh}/${sizeZh}, HP ${fmtNum(m.hp)})`;
    }).join("；");
    lines.push(`- **樓層怪物配置**：${mobDesc}`);
  }

  lines.push(`- **戰鬥統計**：耗時 ${fmtTime(f.elapsedMs)}｜步數 ${fmtNum(f.steps ?? 0)}｜總輸出 ${fmtNum(f.damageDealt)}｜承傷 ${fmtNum(f.damageTaken)}｜治療 ${fmtNum(f.healingDone)}｜層後存活 ${f.aliveAfter} 人`);

  if (f.stallReasons?.length) {
    lines.push(`- **引擎卡關診斷**：${f.stallReasons.join("；")}`);
  }
  if (f.stallCounts) {
    const sc = f.stallCounts;
    lines.push(`- **卡關期間統計**：命中 ${sc.hits}、落空(Miss) ${sc.miss}、格擋(Guard) ${sc.guard}、屬性無效 ${sc.immune}、對必打怪傷害 ${fmtNum(sc.dmg)}、怪物補血 ${fmtNum(sc.heal)}`);
  }
  if (f.remainingMobs?.length) {
    lines.push(`- **未清完必打怪**：${f.remainingMobs.map(m => `${m.name}×${m.count}${m.hpPct != null && m.hpPct < 100 ? `(剩${m.hpPct}%)` : ""}`).join("、")}`);
  }
  if (f.deaths?.length) {
    lines.push(`- **陣亡時間軸（${f.deaths.length} 次）**：`);
    for (const d of f.deaths) {
      const src = d.skill
        ? `${d.monsterName} 的「${d.skill}」${d.damage ? `(${fmtNum(d.damage)} 傷)` : ""}`
        : `${d.monsterName}${d.damage ? `(${fmtNum(d.damage)} 傷)` : ""}`;
      lines.push(`  - [${fmtStepTime(d.atMs)}] ${d.memberName} 遭 ${src} 擊倒`);
    }
  }
  if (f.revives?.length) {
    lines.push(`- **復活紀錄**：${f.revives.map(r => `${r.memberName}←${REVIVE_ZH[r.method] || r.method}${r.byName ? `(${r.byName})` : ""}`).join("；")}`);
  }

  const sampled = selectDiagnosticLogs(f.logs || [], maxLogLines);
  if (sampled.length) {
    lines.push(`- **關鍵戰鬥紀錄（共 ${fmtNum(f.logTotal ?? f.logs.length)} 筆，節錄重點 ${sampled.filter(x => !x.gap).length} 筆）**：`);
    lines.push("```text");
    for (const entry of sampled) lines.push(formatLogEntry(entry));
    lines.push("```");
  }
  return lines.join("\n");
}

function renderMemberSection(m, getJobName) {
  const lines = [];
  const jobLabel = typeof getJobName === "function" ? (getJobName(m.job) || m.job) : m.job;
  const weightWarn = m.startWeightPercent >= 90 ? " ⚠️超重≥90%無法攻擊！" : "";
  lines.push(`### ${m.name}（${jobLabel} Base ${m.baseLv} / Job ${m.jobLv ?? "?"} · ${MODE_ZH[m.mode] || m.mode || "auto"}）`);
  lines.push(`- **實戰表現**：總輸出 ${fmtNum(m.damageDealt)}（${fmtNum(m.dps)}/s，佔比 ${(m.damageShare * 100).toFixed(1)}%）｜承傷 ${fmtNum(m.damageTaken)}｜治療 ${fmtNum(m.healingDone)}｜${m.kills}殺 / ${m.deaths}死 / ${m.revivesGiven}救｜結束時 ${m.aliveAtEnd ? `存活 (HP ${fmtNum(m.endingHp)}/${fmtNum(m.maxHp)}, SP ${fmtNum(m.endingSp)}/${fmtNum(m.maxSp)})` : "陣亡"}｜出發負重 ${m.startWeightPercent ?? "?"}%${weightWarn}`);

  if (m.baseStats) {
    const s = m.baseStats;
    const cs = m.combatStats;
    const combatStr = cs
      ? `｜ATK ${cs.atk} / MATK ${cs.matkMin}-${cs.matkMax} / HIT ${cs.hit} / FLEE ${cs.flee} / CRIT ${cs.crit} / ASPD ${cs.aspd} / DEF ${cs.hardDef}+${cs.softDef} / MDEF ${cs.hardMdef}+${cs.softMdef} / 攻屬:${ELEMENT_ZH[cs.attackElement] || cs.attackElement} / 甲屬:${ELEMENT_ZH[cs.armorElement] || cs.armorElement}`
      : "";
    lines.push(`- **素質與面板**：STR ${s.str} AGI ${s.agi} VIT ${s.vit} INT ${s.int} DEX ${s.dex} LUK ${s.luk}｜MaxHP ${fmtNum(m.maxHp)} / MaxSP ${fmtNum(m.maxSp)}${combatStr}`);
  }

  if (m.equipment?.length) {
    const eqText = m.equipment.map(e => {
      const ref = e.refine > 0 ? `+${e.refine}` : "";
      const cards = e.cards?.length ? `[${e.cards.join("+")}]` : "";
      const qty = e.qty != null ? `×${fmtNum(e.qty)}` : "";
      return `${e.slotName}:${ref}${e.name}${cards}${qty}`;
    }).join("｜");
    lines.push(`- **裝備**：${eqText}`);
  }

  if (m.supplyAudit?.length) {
    const supText = m.supplyAudit.slice(0, 12).map(u => {
      const warn = u.depleted ? "⚠️已耗盡" : "";
      return `${u.name}(用${fmtNum(u.usedQty)}, 剩${fmtNum(u.endQty)}/${fmtNum(u.startQty)}${warn})`;
    }).join("、");
    lines.push(`- **補給消耗與存量**：${supText}`);
  } else if (m.consumablesUsed?.length) {
    lines.push(`- **消耗品使用**：${m.consumablesUsed.map(u => `${u.name}×${fmtNum(u.qty)}`).join("、")}`);
  }

  const cfg = m.effectiveSettings;
  const names = m.resolvedNames || {};
  if (cfg) {
    const flags = [
      cfg.bossFirst ? "優先打Boss" : null,
      cfg.partyAssist ? "集火隊友目標" : null,
      cfg.partySupport ? "輔助隊友" : null,
      cfg.skillOnly ? "只用技能不普攻" : null,
      cfg.autoResurrect ? "門後自動復活" : null,
      cfg.retreatOnDead ? "有人死就撤退" : null,
      cfg.recovery?.order ? `恢復順序:${cfg.recovery.order === "skillFirst" ? "技能優先" : "藥水優先"}` : null,
    ].filter(Boolean);
    lines.push(`- **掛機行為**：${flags.length ? flags.join("、") : "預設"}`);

    const pots = [];
    if (cfg.hpPotion?.enabled) {
      const c = fmtCond(cfg.hpPotion.cond, names);
      pots.push(`HP<${cfg.hpPotion.belowPercent}%喝[${(cfg.hpPotion.items || []).map(id => resolveItemName(id, names)).join(",")}]${c ? `(${c})` : ""}`);
    } else {
      pots.push("HP藥水:關");
    }
    if (cfg.spPotion?.enabled) {
      const c = fmtCond(cfg.spPotion.cond, names);
      pots.push(`SP<${cfg.spPotion.belowPercent}%喝[${(cfg.spPotion.items || []).map(id => resolveItemName(id, names)).join(",")}]${c ? `(${c})` : ""}`);
    } else {
      pots.push("SP藥水:關");
    }
    if (cfg.buffPotion?.enabled && cfg.buffPotion.items?.length) {
      pots.push(`Buff藥:[${cfg.buffPotion.items.map(id => resolveItemName(id, names)).join(",")}]`);
    }
    if (cfg.cureItems?.length) {
      pots.push(`解狀態:[${cfg.cureItems.map(id => resolveItemName(id, names)).join(",")}]`);
    }
    if (cfg.sit?.enabled) {
      pots.push(`坐下(HP<${cfg.sit.hpBelow}%回${cfg.sit.hpUntil}%, SP<${cfg.sit.spBelow}%回${cfg.sit.spUntil}%)`);
    }
    lines.push(`- **補給與恢復**：${pots.join("｜")}`);

    const activeSkills = (cfg.skills || []).filter(s => s.enabled !== false);
    const atkSkills = activeSkills.filter(s => s.use === "attack");
    const buffSkills = activeSkills.filter(s => s.use === "buff");
    const healSkills = activeSkills.filter(s => s.use === "heal");
    if (atkSkills.length) lines.push(`- **攻擊技能**：${atkSkills.map(s => formatSkillRule(s, names)).join("；")}`);
    if (buffSkills.length) lines.push(`- **輔助／Buff 技能**：${buffSkills.map(s => formatSkillRule(s, names)).join("；")}`);
    if (healSkills.length) lines.push(`- **回復／復活技能**：${healSkills.map(s => formatSkillRule(s, names)).join("；")}`);
    if (!activeSkills.length) lines.push(`- **掛機技能**：（未設定任何技能，純普攻）`);

    const activeEq = (cfg.equipRules || []).filter(r => r.enabled !== false);
    if (activeEq.length) {
      lines.push(`- **自動換裝／換箭**：${activeEq.map(r => formatEquipRule(r, names)).join("；")}`);
    }
    if (cfg.targetFirst?.length) {
      lines.push(`- **優先擊殺目標**：${cfg.targetFirst.map(id => resolveMobName(id, names)).join("、")}`);
    }
    if (cfg.ignoreMonsters?.length) {
      lines.push(`- **忽略怪物**：${cfg.ignoreMonsters.map(id => resolveMobName(id, names)).join("、")}`);
    }
    const activeMacros = (cfg.macros || []).filter(mc => mc.enabled !== false);
    if (activeMacros.length) {
      lines.push(`- **事件巨集**：${activeMacros.map(mc => `${mc.name}(CD ${mc.cooldownSec ?? 0}s${fmtCond(mc.cond, names) ? `, ${fmtCond(mc.cond, names)}` : ""})`).join("；")}`);
    }
  }
  return lines.join("\n");
}

export function buildTowerAiMarkdown(result, opts = {}) {
  const {
    trialIndex = 0,
    towerInfo = null,
    getJobName = null,
    focusFloor = null,
  } = opts;
  const runs = result?.runs || [];
  const run = runs[Math.max(0, Math.min(runs.length - 1, trialIndex))] || runs[0];
  if (!run) return "";

  const floorCatalogMap = new Map();
  for (const f of towerInfo?.floors || []) floorCatalogMap.set(f.floor, f);

  const lines = [];
  lines.push("# RO 魔物終結塔模擬診斷報告（AI 解析用）");
  lines.push("");
  lines.push("> 請根據以下終結塔模擬結果、問題樓層戰報、隊伍面板裝備、補給耗盡紀錄與實際掛機規則，分析**止步／團滅／卡關／陣亡／效率瓶頸的根本原因**，並按影響大小提出具體修改建議（例如：該換什麼屬性箭矢或裝備卡片、補哪個技能或條件積木、隊友 Buff 對象怎麼分、藥水／藍礦／負重怎麼調整）。");
  lines.push("");

  // 1. Overview
  lines.push("## 1. 模擬總覽");
  lines.push(`- **模擬範圍**：第 ${result.startFloor}～${result.endFloor} 樓（${result.partySize} 人隊伍，第 ${run.trial}/${result.trials} 輪，Seed ${run.seed}）`);
  lines.push(`- **模擬條件**：最少存活撤退門檻 ${result.minAlive ?? 1} 人｜無限補給：${result.infiniteSupplies ? "開啟" : "關閉（依實際存量）"}｜100F 荊棘：${result.floor100Thorns ? "開啟" : "關閉"}｜日誌模式：${result.logMode ?? "standard"}`);
  lines.push(`- **本輪結果**：${STATUS_ZH[run.outcome] || run.outcome}｜最高通關：${run.highestClearedFloor >= result.startFloor ? `第 ${run.highestClearedFloor} 樓` : "尚未通關"}${run.stoppedAtFloor ? `｜止步：第 ${run.stoppedAtFloor} 樓` : ""}`);
  lines.push(`- **總耗時與傷亡**：耗時 ${fmtTime(run.totalElapsedMs)}｜總步數 ${fmtNum(run.totalSteps)}｜總陣亡 ${run.totalDeaths} 次`);
  lines.push(`- **引擎總結**：${run.stopReasonText}`);
  if (result.trials > 1 && result.summary) {
    const s = result.summary;
    const hotspots = (s.stopDistribution || []).map(x => `${x.floor}F×${x.count}`).join("、");
    lines.push(`- **多輪統計（${result.trials} 輪）**：通關率 ${Math.round(s.clearRate * 100)}%（${s.clearedCount}/${result.trials}）｜平均最高 ${s.avgHighestFloor.toFixed(1)}F（${s.minHighestFloor}～${s.maxHighestFloor}F）｜平均陣亡 ${s.avgDeaths.toFixed(1)} 次${hotspots ? `｜止步熱點：${hotspots}` : ""}`);
  }
  lines.push("");

  // 2. Problem / Focus Floors Deep Dive
  const problemFloors = [];
  const addedFloors = new Set();
  const pushFloor = f => {
    if (!f || addedFloors.has(f.floor)) return;
    addedFloors.add(f.floor);
    problemFloors.push(f);
  };
  // Always include stop floor first
  const stopFloor = run.floors.find(f => f.status !== "cleared");
  if (stopFloor) pushFloor(stopFloor);
  // Include user-focused floor if different
  if (focusFloor != null) {
    const ff = run.floors.find(f => f.floor === focusFloor);
    if (ff) pushFloor(ff);
  }
  // Include up to 4 floors with deaths (preferring highest floors / boss floors)
  const deathFloors = run.floors
    .filter(f => f.status === "cleared" && (f.deaths?.length ?? 0) > 0)
    .sort((a, b) => b.deaths.length - a.deaths.length || b.floor - a.floor)
    .slice(0, 4);
  for (const df of deathFloors) pushFloor(df);
  // If cleared cleanly with no issues, include the slowest boss floor or final floor for optimization tips
  if (!problemFloors.length && run.floors.length) {
    const slowest = [...run.floors].sort((a, b) => b.elapsedMs - a.elapsedMs)[0];
    pushFloor(slowest);
    pushFloor(run.floors[run.floors.length - 1]);
  }

  lines.push("## 2. 重點／問題樓層深度診斷");
  lines.push("");
  for (const f of problemFloors) {
    const budget = f === stopFloor || f.floor === focusFloor ? 80 : 35;
    lines.push(renderFloorDiagnostics(f, floorCatalogMap, budget));
    lines.push("");
  }

  // 3. Party Members, Gear, Supplies & Effective Tower Config
  lines.push("## 3. 隊伍成員能力、裝備、補給與實際掛機設定");
  lines.push("");
  for (const m of run.members || []) {
    lines.push(renderMemberSection(m, getJobName));
    lines.push("");
  }

  // 4. Compact Floor Summary Table
  const allFloors = run.floors || [];
  let tableFloors = allFloors;
  let tableNote = `共 ${allFloors.length} 層`;
  if (allFloors.length > 30) {
    const tailStart = Math.max(0, allFloors.length - 5);
    tableFloors = allFloors.filter((f, idx) =>
      f.isBossFloor || f.status !== "cleared" || (f.deaths?.length ?? 0) > 0 || idx >= tailStart || f.floor === focusFloor
    );
    tableNote = `精簡列出 Boss 層、陣亡／止步層與最後 5 層（${tableFloors.length} / ${allFloors.length} 層）`;
  }
  lines.push(`## 4. 逐層戰報摘要（${tableNote}）`);
  lines.push("");
  lines.push("| 樓層 | Boss | 狀態 | 耗時 | 輸出 / 承傷 / 治療 | 陣亡／備註 |");
  lines.push("| --- | --- | --- | --- | --- | --- |");
  for (const f of tableFloors) {
    const notes = [];
    if (f.deaths?.length) notes.push(`亡${f.deaths.length}(${f.deaths.map(d => `${d.memberName}←${d.monsterName}${d.skill ? `:${d.skill}` : ""}`).join(", ")})`);
    if (f.stallReasons?.length) notes.push(f.stallReasons.join("；"));
    lines.push(`| ${f.floor}F | ${f.bossNames?.length ? f.bossNames.join("、") : "—"} | ${STATUS_ZH[f.status] || f.status} | ${fmtTime(f.elapsedMs)} | ${fmtNum(f.damageDealt)} / ${fmtNum(f.damageTaken)} / ${fmtNum(f.healingDone)} | ${notes.length ? notes.join("；") : "—"} |`);
  }
  lines.push("");

  return lines.join("\n");
}

export function buildTowerFloorAiMarkdown(result, opts = {}) {
  const {
    trialIndex = 0,
    floorNumber,
    towerInfo = null,
    getJobName = null,
  } = opts;
  const runs = result?.runs || [];
  const run = runs[Math.max(0, Math.min(runs.length - 1, trialIndex))] || runs[0];
  if (!run) return "";
  const floorObj = run.floors.find(f => f.floor === floorNumber) || run.floors[run.floors.length - 1];
  if (!floorObj) return "";

  const floorCatalogMap = new Map();
  for (const f of towerInfo?.floors || []) floorCatalogMap.set(f.floor, f);

  const lines = [];
  lines.push(`# RO 魔物終結塔 第 ${floorObj.floor} 樓單層診斷報告（AI 解析用）`);
  lines.push("");
  lines.push("> 請幫我分析這一層的戰鬥過程、陣亡或卡關原因，以及隊伍裝備與掛機設定該如何調整。");
  lines.push("");
  lines.push(renderFloorDiagnostics(floorObj, floorCatalogMap, 200));
  lines.push("");
  lines.push("## 隊伍成員能力、裝備與掛機設定");
  lines.push("");
  for (const m of run.members || []) {
    lines.push(renderMemberSection(m, getJobName));
    lines.push("");
  }
  return lines.join("\n");
}

export function buildTowerAiJson(result, opts = {}) {
  const { trialIndex = 0, towerInfo = null } = opts;
  const runs = result?.runs || [];
  const run = runs[Math.max(0, Math.min(runs.length - 1, trialIndex))] || runs[0];
  const floorCatalogMap = new Map();
  for (const f of towerInfo?.floors || []) floorCatalogMap.set(f.floor, f);

  return {
    format: "ro-idle-tower-ai-diagnostics",
    version: 1,
    exportedAt: new Date().toISOString(),
    simulation: {
      startFloor: result.startFloor,
      endFloor: result.endFloor,
      trials: result.trials,
      selectedTrial: run ? run.trial : 1,
      partySize: result.partySize,
      minAlive: result.minAlive ?? 1,
      infiniteSupplies: Boolean(result.infiniteSupplies),
      floor100Thorns: Boolean(result.floor100Thorns),
      logMode: result.logMode ?? "standard",
      summary: result.summary,
    },
    run: run ? {
      ...run,
      floors: (run.floors || []).map(f => ({
        ...f,
        catalogMobs: floorCatalogMap.get(f.floor)?.mobs ?? [],
      })),
    } : null,
  };
}
