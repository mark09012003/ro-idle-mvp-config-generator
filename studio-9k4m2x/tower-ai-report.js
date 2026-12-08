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

function fmtPct(part, total) {
  if (!total || total <= 0) return "0.0%";
  return `${((part * 100) / total).toFixed(1)}%`;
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
  const bossCond = cond.boss ?? cond.targetBoss;
  if (bossCond === true) parts.push("只對Boss/MVP");
  if (bossCond === false) parts.push("只對小怪");
  const elements = cond.elements ?? cond.targetElements;
  if (Array.isArray(elements) && elements.length) {
    parts.push(`怪屬性=${elements.map(e => ELEMENT_ZH[e] || e).join("/")}`);
  }
  if (Array.isArray(cond.elementLevels) && cond.elementLevels.length) {
    parts.push(`怪屬等=${cond.elementLevels.map(lv => `Lv.${lv}`).join("/")}`);
  }
  const races = cond.races ?? cond.targetRaces;
  if (Array.isArray(races) && races.length) {
    parts.push(`怪種族=${races.map(r => RACE_ZH[r] || r).join("/")}`);
  }
  const sizes = cond.sizes ?? cond.targetSizes;
  if (Array.isArray(sizes) && sizes.length) {
    parts.push(`怪體型=${sizes.map(s => SIZE_ZH[s] || s).join("/")}`);
  }
  const monsters = cond.monsters ?? cond.targetMonsters;
  if (Array.isArray(monsters) && monsters.length) {
    parts.push(`指定怪=${monsters.map(id => names.monsters?.[id] || `#${id}`).join("/")}`);
  }
  const minEn = cond.minEnemies ?? cond.mobCountAtLeast;
  const maxEn = cond.maxEnemies ?? cond.mobCountAtMost;
  if (minEn != null) parts.push(`周圍怪≥${minEn}`);
  if (maxEn != null) parts.push(`周圍怪≤${maxEn}`);
  if (cond.minAggro != null) parts.push(`仇恨怪≥${cond.minAggro}`);
  if (cond.allyHpBelow != null) parts.push(`隊友HP<${cond.allyHpBelow}%`);
  if (cond.allyCountBelow != null) parts.push(`低血隊友≥${cond.allyCountBelow}`);
  if (cond.allyDead === true) parts.push("有隊友陣亡");
  if (cond.minIntervalSec != null) parts.push(`間隔≥${cond.minIntervalSec}s`);
  if (cond.refreshBeforeSec != null) parts.push(`剩${cond.refreshBeforeSec}s補放`);
  const resolveStatus = id => names.statuses?.[id] || names.skills?.[id] || id;
  if (cond.performingSec != null) parts.push(`演奏≥${cond.performingSec}s`);
  if (Array.isArray(cond.selfHas) && cond.selfHas.length) parts.push(`自己有[${cond.selfHas.map(resolveStatus).join("/")}]`);
  if (Array.isArray(cond.selfLacks) && cond.selfLacks.length) parts.push(`自己無[${cond.selfLacks.map(resolveStatus).join("/")}]`);
  if (Array.isArray(cond.allyHas) && cond.allyHas.length) parts.push(`隊友有[${cond.allyHas.map(resolveStatus).join("/")}]`);
  if (Array.isArray(cond.allyLacks) && cond.allyLacks.length) parts.push(`隊友全無[${cond.allyLacks.map(resolveStatus).join("/")}]`);
  if (Array.isArray(cond.allyAnyLacks) && cond.allyAnyLacks.length) parts.push(`有隊友無[${cond.allyAnyLacks.map(resolveStatus).join("/")}]`);
  if (Array.isArray(cond.allyTargetHas) && cond.allyTargetHas.length) parts.push(`目標隊友有[${cond.allyTargetHas.map(resolveStatus).join("/")}]`);
  if (Array.isArray(cond.allyTargetLacks) && cond.allyTargetLacks.length) parts.push(`目標隊友無[${cond.allyTargetLacks.map(resolveStatus).join("/")}]`);
  if (Array.isArray(cond.targetHas) && cond.targetHas.length) parts.push(`怪有[${cond.targetHas.map(resolveStatus).join("/")}]`);
  if (Array.isArray(cond.targetLacks) && cond.targetLacks.length) parts.push(`怪無[${cond.targetLacks.map(resolveStatus).join("/")}]`);
  if (cond.requireStatus) parts.push(`需要狀態=${cond.requireStatus}`);
  if (cond.forbidStatus) parts.push(`排除狀態=${cond.forbidStatus}`);
  if (cond.selfAilment) parts.push(`自己異常=${cond.selfAilment}`);
  if (cond.allyAilment) parts.push(`隊友異常=${cond.allyAilment}`);
  if (cond.targetStatus) parts.push(`怪狀態=${cond.targetStatus}`);
  if (cond.notTargetStatus) parts.push(`怪無狀態=${cond.notTargetStatus}`);
  const engaged = cond.engaged ?? cond.inCombat;
  if (engaged === true) parts.push("戰鬥中");
  if (engaged === false) parts.push("非戰鬥中");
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
  if (r.whileSitting || r.whenSit) when.push("坐下時");
  if (r.elements?.length) when.push(`屬性=${r.elements.map(e => ELEMENT_ZH[e] || e).join("/")}`);
  const elLvs = r.elementLevels ?? r.elementLvs;
  if (elLvs?.length) when.push(`屬等=${elLvs.join("/")}`);
  if (r.races?.length) when.push(`種族=${r.races.map(x => RACE_ZH[x] || x).join("/")}`);
  if (r.sizes?.length) when.push(`體型=${r.sizes.map(x => SIZE_ZH[x] || x).join("/")}`);
  const mobs = r.monsters ?? r.monsterIds;
  if (mobs?.length) when.push(`怪=${mobs.map(id => resolveMobName(id, names)).join("/")}`);
  const c = fmtCond(r.cond, names);
  if (c) when.push(`條件[${c}]`);

  const resolveUid = uid => names?.uids?.[uid] || `UID:${uid}`;
  const gear = [];
  if (r.weapon != null) gear.push(`武器:${resolveUid(r.weapon)}`);
  if (r.shield != null) gear.push(`副手:${resolveUid(r.shield)}`);
  for (const uid of r.gear ?? []) gear.push(resolveUid(uid));
  for (const id of r.gearItemIds ?? []) gear.push(resolveItemName(id, names));
  if (r.ammoId != null) gear.push(`彈藥:${resolveItemName(r.ammoId, names)}`);
  else if (r.ammo != null) gear.push(`彈藥:${resolveUid(r.ammo)}`);
  return `${when.length ? when.join(" + ") : "全部"} → ${gear.length ? gear.join("、") : "(無指定裝備)"}`;
}

function formatKeySkillAuditLine(sk) {
  const bits = [];
  bits.push(`成功 ${sk.castOk}`);
  if (sk.castNoEffect) bits.push(`施放無效/打斷 ${sk.castNoEffect}`);
  if (sk.noSp) bits.push(`SP不足 ${sk.noSp}`);
  if (sk.noCatalyst) bits.push(`缺觸媒/消耗品 ${sk.noCatalyst}`);
  if (sk.busyOrCd) bits.push(`冷卻/詠唱中 ${sk.busyOrCd}`);
  if (sk.condNotMet) bits.push(`條件未達 ${sk.condNotMet}`);
  if (sk.noValidTarget) bits.push(`目標不符/無需放 ${sk.noValidTarget}`);
  if (sk.preempted) {
    const topBy = Object.entries(sk.preemptedBy || {})
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([k, v]) => `${k}×${v}`)
      .join(",");
    bits.push(`被排在後面 ${sk.preempted}${topBy ? `(${topBy})` : ""}`);
  }
  return `${sk.skillName}：${bits.join("｜")}`;
}

function formatLogEntry(entry) {
  if (entry.gap) return `--- ${entry.gap} ---`;
  const vitals = entry.hp != null ? ` [HP ${fmtNum(entry.hp)} / SP ${fmtNum(entry.sp ?? 0)}]` : "";
  return `[#${entry.step} ${fmtStepTime(entry.atMs)}] (${entry.kind}) ${entry.text}${vitals}`;
}

function buildMergedDeathWindowLogs(floorObj, maxLines = 180) {
  const deaths = floorObj.deaths || [];
  if (!deaths.length) return [];

  const pool = [];
  const seen = new Set();
  for (const e of [...(floorObj.deathWindowLogs || []), ...(floorObj.logs || [])]) {
    const key = e.seq ?? JSON.stringify([e.step, e.atMs, e.kind, e.actor, e.text, e.hp, e.sp]);
    if (seen.has(key)) continue;
    seen.add(key);
    pool.push(e);
  }
  pool.sort((a, b) => a.atMs - b.atMs || a.step - b.step || (a.seq ?? 0) - (b.seq ?? 0));

  const windows = [];
  for (const { atMs } of [...deaths].sort((a, b) => a.atMs - b.atMs)) {
    const start = Math.max(0, atMs - 5000);
    const end = atMs + 1500;
    const previous = windows[windows.length - 1];
    if (previous && start <= previous.end) {
      previous.end = end;
    } else {
      windows.push({ start, end });
    }
  }

  const entries = windows.map(({ start, end }) => pool.filter(e => e.atMs >= start && e.atMs <= end));
  const total = entries.reduce((sum, events) => sum + events.length, 0);
  const isSampled = total > maxLines;
  return entries.flatMap((events, index) => {
    if (!events.length) return [];
    const { start, end } = windows[index];
    const budget = Math.max(2, Math.floor(maxLines * events.length / total));
    const edge = Math.max(1, Math.floor(budget / 4));
    const selected = isSampled
      ? events.filter((e, i) => i < edge || i >= events.length - edge || e.key || e.kind === "death")
      : events;
    const omitted = events.length - selected.length;
    const note = omitted ? `，省略 ${omitted} 筆，已擷取事件見 JSON 匯出` : "";
    return [{ gap: `陣亡區間 ${fmtStepTime(start)}～${fmtStepTime(end)}（列出 ${selected.length} / ${events.length} 筆${note}）` }, ...selected];
  });
}

function selectStallTailLogs(logs, maxLines = 35) {
  if (!Array.isArray(logs) || !logs.length) return [];
  if (logs.length <= maxLines) return logs;
  const head = logs.slice(0, 4);
  const tail = logs.slice(-Math.max(10, maxLines - 5));
  return [...head, { gap: `省略中間 ${logs.length - head.length - tail.length} 筆紀錄` }, ...tail];
}

function renderMobAndTimeBreakdown(f) {
  const lines = [];
  const tb = f.timeBreakdown;
  if (tb) {
    const tot = tb.combatMs + tb.searchMoveMs + tb.waitSitMs + tb.otherMs;
    lines.push(`- **時間構成**：交戰 ${fmtTime(tb.combatMs)} (${fmtPct(tb.combatMs, tot)})｜找怪／移動 ${fmtTime(tb.searchMoveMs)} (${fmtPct(tb.searchMoveMs, tot)})｜坐下／等待 ${fmtTime(tb.waitSitMs)} (${fmtPct(tb.waitSitMs, tot)})${tb.otherMs > 0 ? `｜其他 ${fmtTime(tb.otherMs)}` : ""}`);
  }
  if (f.mobBreakdown?.length) {
    lines.push(`- **按怪種拆解耗時與有效傷害**：`);
    lines.push("| 怪種 | 擊殺/總數 | 首交戰→末擊殺 | 交戰耗時 | 有效傷害 | 命中/落空/格擋/免疫 | 消耗箭矢 |");
    lines.push("| --- | --- | --- | --- | --- | --- | --- |");
    for (const mb of f.mobBreakdown) {
      const span = mb.firstEngageMs != null
        ? `${fmtStepTime(mb.firstEngageMs)}→${mb.lastKillMs != null ? fmtStepTime(mb.lastKillMs) : "未清"}`
        : "未交戰";
      const arrows = Object.entries(mb.arrowsUsed || {})
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => `${k}×${fmtNum(v)}`)
        .join("、") || "—";
      lines.push(`| ${mb.isBoss ? "[BOSS]" : ""}${mb.name} | ${mb.killed}/${mb.total} | ${span} | ${fmtTime(mb.activeCombatMs)} | ${fmtNum(mb.effectiveDamage)} | ${mb.hits}/${mb.misses}/${mb.guards}/${mb.immunes} | ${arrows} |`);
    }
  }
  return lines;
}

function renderFloorDiagnostics(f, floorCatalogMap, opts = {}) {
  const { includeMobBreakdown = false, maxLogLines = 180 } = opts;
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

  // Boss target switches
  if (f.bossSwitches?.length) {
    lines.push(`- **Boss 換目標紀錄（${f.bossSwitches.length} 次）**：`);
    for (const sw of f.bossSwitches.slice(0, 25)) {
      lines.push(`  - [${fmtStepTime(sw.atMs)} #${sw.step}] ${sw.monsterName}：${sw.from ?? "無"} → ${sw.to ?? "無"}（${sw.reason}）`);
    }
  }

  // Detailed lethal hit pre/post state
  if (f.deaths?.length) {
    lines.push(`- **致死事件前後狀態（${f.deaths.length} 次）**：`);
    for (const d of f.deaths) {
      const elZh = d.element ? (ELEMENT_ZH[d.element] || d.element) : "";
      const typeTag = d.attackType ? `[${d.attackType}${elZh ? `/${elZh}` : ""}]` : "";
      const hpTag = d.hpBefore != null ? `受擊前 HP ${fmtNum(d.hpBefore)}/${fmtNum(d.maxHp ?? 0)} (SP ${fmtNum(d.spBefore ?? 0)})` : "受擊前狀態未知";
      const src = `${d.monsterName}${d.skill ? ` 的「${d.skill}」` : ""}${typeTag}`;
      const dmgTag = d.damage != null ? `造成 ${fmtNum(d.damage)} 傷害${d.overkill ? `（溢出 ${fmtNum(d.overkill)}）` : ""}` : "";
      lines.push(`  - [${fmtStepTime(d.atMs)}${d.step != null ? ` #${d.step}` : ""}] **${d.memberName}**｜${hpTag} → 遭 ${src} ${dmgTag}｜陣亡後 HP 0`);
      const armorZh = d.armorElement ? (ELEMENT_ZH[d.armorElement] || d.armorElement) : "";
      const protList = d.protections == null
        ? "未記錄"
        : d.protections.join("、") || "無主動障壁／減傷 Buff";
      lines.push(`    - 當時保護：${protList}${armorZh ? `｜甲屬:${armorZh}` : ""}${d.ailments?.length ? `｜異常:${d.ailments.join("、")}` : ""}`);
      if (d.protectionNote) {
        lines.push(`    - 保護判定：${d.protectionNote}`);
      }
    }
  }

  // Detailed revives with post-revive HP/SP and survival
  if (f.revives?.length) {
    lines.push(`- **復活與起身狀態（${f.revives.length} 次）**：`);
    for (const r of f.revives) {
      const timeTag = r.atMs != null ? `[${fmtStepTime(r.atMs)}${r.step != null ? ` #${r.step}` : ""}] ` : "";
      const vitals = r.hpAfter != null ? `｜起身 HP ${fmtNum(r.hpAfter)}/${fmtNum(r.maxHp ?? 0)} · SP ${fmtNum(r.spAfter ?? 0)}/${fmtNum(r.maxSp ?? 0)}` : "";
      const surv = r.method === "unrevived"
        ? ""
        : r.survivedFloor === false && r.nextDeathAfterSec != null
          ? `｜⚠ 起身 ${r.nextDeathAfterSec}s 後再次陣亡`
          : r.survivedFloor === true
            ? "｜✓ 起身後站穩至本層結束"
            : "";
      lines.push(`  - ${timeTag}**${r.memberName}** ← ${REVIVE_ZH[r.method] || r.method}${r.byName ? `（${r.byName}）` : ""}${vitals}${surv}`);
    }
  }

  // Per-floor key skill audit
  if (f.keySkillAudits?.length) {
    lines.push(`- **本層關鍵技能出手診斷（暗壁／解除／治癒／復活／心神／銳利）**：`);
    for (const item of f.keySkillAudits) {
      lines.push(`  - **${item.memberName}**：${item.skills.map(formatKeySkillAuditLine).join("；")}`);
    }
  }

  // Per-mob species & floor time breakdown (for slow floors, non-cleared floors, or explicit single-floor)
  if (includeMobBreakdown || f.status !== "cleared" || f.elapsedMs >= 180_000) {
    lines.push(...renderMobAndTimeBreakdown(f));
  }

  // Smart log attachment:
  // - Floor with deaths -> full merged [firstDeath - 5s, lastDeath + 1.5s] window
  // - Non-cleared floor without deaths -> concise stall tail sample
  if (f.deaths?.length) {
    const windowLogs = buildMergedDeathWindowLogs(f, maxLogLines);
    if (windowLogs.length) {
      lines.push(`- **陣亡前後事件節錄（${windowLogs.filter(x => !x.gap).length} 筆）**：`);
      lines.push("```text");
      for (const entry of windowLogs) lines.push(formatLogEntry(entry));
      lines.push("```");
    }
  } else if (f.status !== "cleared" && f.logs?.length) {
    const tailLogs = selectStallTailLogs(f.logs, 35);
    lines.push(`- **卡關／超時尾段紀錄（共 ${fmtNum(f.logTotal ?? f.logs.length)} 筆，節錄 ${tailLogs.filter(x => !x.gap).length} 筆）**：`);
    lines.push("```text");
    for (const entry of tailLogs) lines.push(formatLogEntry(entry));
    lines.push("```");
  }

  return lines.join("\n");
}

function renderMemberSection(m, getJobName, statusLabels = null) {
  const lines = [];
  const jobLabel = typeof getJobName === "function" ? (getJobName(m.job) || m.job) : m.job;
  const weightWarn = m.startWeightPercent >= 90 ? " ⚠️超重≥90%無法攻擊！" : "";
  lines.push(`### ${m.name}（${jobLabel} Base ${m.baseLv} / Job ${m.jobLv ?? "?"} · ${MODE_ZH[m.mode] || m.mode || "auto"}）`);
  lines.push(`- **實戰表現**：總輸出 ${fmtNum(m.damageDealt)}（${fmtNum(m.dps)}/s，佔比 ${(m.damageShare * 100).toFixed(1)}%）｜承傷 ${fmtNum(m.damageTaken)}｜治療 ${fmtNum(m.healingDone)}｜${m.kills}殺 / ${m.deaths}死 / ${m.revivesGiven}救｜結束時 ${m.aliveAtEnd ? `存活 (HP ${fmtNum(m.endingHp)}/${fmtNum(m.maxHp)}, SP ${fmtNum(m.endingSp)}/${fmtNum(m.maxSp)})` : "陣亡"}｜出發負重 ${m.startWeightPercent ?? "?"}%${weightWarn}`);

  if (m.sharpNoSpCombatPct != null) {
    lines.push(`- **銳利射擊 SP 缺口**：交戰中因 SP 不足無法放銳利射擊時間比例 **${m.sharpNoSpCombatPct}%**（${fmtTime(m.sharpNoSpMs)} / 總交戰 ${fmtTime(m.sharpCombatMs)}）`);
  }

  if (m.performanceAudit?.length) {
    lines.push("- **歌舞施放紀錄**：");
    for (const song of m.performanceAudit) {
      const entry = song.entryStatus ? `｜進場：${song.entryStatus}` : "";
      lines.push(`  - ${song.name}：開始演奏 ${song.starts} 次${entry}`);
    }
  }
  if (m.keySkillAudit?.length) {
    lines.push(`- **整場關鍵技能出手統計**：${m.keySkillAudit.map(formatKeySkillAuditLine).join("；")}`);
  }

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

  // Balanced Supply Ledger: start + autoRefill - used = end (+ first depletion floor & time)
  if (m.supplyLedger?.length) {
    lines.push(`- **補給對帳（出發 + 自動補 − 消耗 = 期末）**：`);
    for (const u of m.supplyLedger.slice(0, 12)) {
      const depTag = u.firstDepletedFloor != null
        ? ` ⚠️首次缺貨：${u.firstDepletedFloor}F ${fmtStepTime(u.firstDepletedAtMs ?? 0)}`
        : (u.depleted ? " ⚠️已耗盡" : "");
      lines.push(`  - ${u.name}：出發 ${fmtNum(u.startQty)} + 自補 ${fmtNum(u.autoRefillQty)} − 消耗 ${fmtNum(u.usedQty)} = 期末 ${fmtNum(u.endQty)}${depTag}`);
    }
  } else if (m.supplyAudit?.length) {
    const supText = m.supplyAudit.slice(0, 12).map(u => `${u.name}(用${fmtNum(u.usedQty)}, 剩${fmtNum(u.endQty)}/${fmtNum(u.startQty)}${u.depleted ? "⚠️已耗盡" : ""})`).join("、");
    lines.push(`- **補給消耗與存量**：${supText}`);
  }

  const cfg = m.effectiveSettings;
  const names = statusLabels
    ? { ...(m.resolvedNames || {}), statuses: { ...(statusLabels || {}), ...(m.resolvedNames?.statuses || {}) } }
    : (m.resolvedNames || {});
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
  lines.push("> 本報告每位隊員均使用唯一編號（例如 `角色#01`、`角色#02`），請依據「Boss 換目標紀錄」「致死攻擊前後狀態與保護判定」「復活起身後是否站穩」「關鍵技能沒出手原因」「慢層怪種與找怪耗時」「逐角色補給對帳與銳利 SP 缺口」，直接診斷**誰在承傷、為什麼保不住、卡關或耗時瓶頸在哪**，並依優先順序給出可執行的調整方案（障壁／減傷、復活順序、集火與技能優先級、換箭／卡片與補 SP 門檻）。");
  lines.push("");

  // 1. Overview
  lines.push("## 1. 模擬總覽");
  lines.push(`- **模擬範圍**：第 ${result.startFloor}～${result.endFloor} 樓（${result.partySize} 人隊伍，第 ${run.trial}/${result.trials} 輪，Seed ${run.seed}）`);
  const supplyModelText = result.infiniteSupplies
    ? "無限補給（開啟）"
    : (result.refillEveryNFloors > 0
      ? (result.refillEveryNFloors === 25 ? "分段檢查點回補至出發帶量" : `每 ${result.refillEveryNFloors} 樓回補至出發帶量`)
      : "關閉（全程單趟出發帶量）");
  lines.push(`- **模擬條件**：最少存活撤退門檻 ${result.minAlive ?? 1} 人｜補給模式：${supplyModelText}｜100F 荊棘：${result.floor100Thorns ? "開啟" : "關閉"}｜日誌模式：${result.logMode ?? "standard"}`);
  lines.push(`- **本輪結果**：${STATUS_ZH[run.outcome] || run.outcome}｜最高通關：${run.highestClearedFloor >= result.startFloor ? `第 ${run.highestClearedFloor} 樓` : "尚未通關"}${run.stoppedAtFloor ? `｜止步：第 ${run.stoppedAtFloor} 樓` : ""}`);
  lines.push(`- **總耗時與傷亡**：耗時 ${fmtTime(run.totalElapsedMs)}｜總步數 ${fmtNum(run.totalSteps)}｜總陣亡 ${run.totalDeaths} 次`);
  lines.push(`- **引擎總結**：${run.stopReasonText}`);
  if (result.trials > 1 && result.summary) {
    const s = result.summary;
    const hotspots = (s.stopDistribution || []).map(x => `${x.floor}F×${x.count}`).join("、");
    lines.push(`- **多輪統計（${result.trials} 輪）**：通關率 ${Math.round(s.clearRate * 100)}%（${s.clearedCount}/${result.trials}）｜平均最高 ${s.avgHighestFloor.toFixed(1)}F（${s.minHighestFloor}～${s.maxHighestFloor}F）｜平均陣亡 ${s.avgDeaths.toFixed(1)} 次${hotspots ? `｜止步熱點：${hotspots}` : ""}`);
  }
  lines.push("");

  // 2. Problem / Death Floors Deep Dive (with merged 5s pre-death windows)
  const problemFloors = [];
  const addedFloors = new Set();
  const pushFloor = f => {
    if (!f || addedFloors.has(f.floor)) return;
    addedFloors.add(f.floor);
    problemFloors.push(f);
  };
  const stopFloor = run.floors.find(f => f.status !== "cleared");
  if (stopFloor) pushFloor(stopFloor);
  if (focusFloor != null) {
    const ff = run.floors.find(f => f.floor === focusFloor);
    if (ff) pushFloor(ff);
  }
  // Include up to 4 floors with deaths (prioritizing most deaths / highest floor)
  const deathFloors = run.floors
    .filter(f => f.status === "cleared" && (f.deaths?.length ?? 0) > 0)
    .sort((a, b) => b.deaths.length - a.deaths.length || b.floor - a.floor)
    .slice(0, 4);
  for (const df of deathFloors) pushFloor(df);

  // Also include up to 2 particularly slow floors (>= 3 min or slowest) for per-mob time breakdown!
  const slowFloors = run.floors
    .filter(f => !addedFloors.has(f.floor) && f.elapsedMs >= 180_000)
    .sort((a, b) => b.elapsedMs - a.elapsedMs)
    .slice(0, 2);
  for (const sf of slowFloors) pushFloor(sf);

  if (!problemFloors.length && run.floors.length) {
    const slowest = [...run.floors].sort((a, b) => b.elapsedMs - a.elapsedMs)[0];
    pushFloor(slowest);
    pushFloor(run.floors[run.floors.length - 1]);
  }

  lines.push("## 2. 重點／問題樓層與慢層深度診斷");
  lines.push("");
  for (const f of problemFloors) {
    const isSlowOnly = f.status === "cleared" && !(f.deaths?.length > 0);
    const budget = f === stopFloor || f.floor === focusFloor ? 200 : 120;
    lines.push(renderFloorDiagnostics(f, floorCatalogMap, {
      includeMobBreakdown: isSlowOnly || f === stopFloor || f.elapsedMs >= 180_000,
      maxLogLines: budget,
    }));
    lines.push("");
  }

  // 3. Party Members, Gear, Balanced Supply Ledger, Key Skill Audit & Effective Config
  lines.push("## 3. 隊伍成員能力、裝備、補給對帳與實際掛機設定");
  lines.push("");
  const statusLabels = towerInfo?.statusOptions?.statusLabels || null;
  for (const m of run.members || []) {
    lines.push(renderMemberSection(m, getJobName, statusLabels));
    lines.push("");
  }

  // 4. Compact Floor Summary Table
  const allFloors = run.floors || [];
  let tableFloors = allFloors;
  let tableNote = `共 ${allFloors.length} 層`;
  if (allFloors.length > 30) {
    const tailStart = Math.max(0, allFloors.length - 5);
    tableFloors = allFloors.filter((f, idx) =>
      f.isBossFloor || f.status !== "cleared" || (f.deaths?.length ?? 0) > 0 || f.elapsedMs >= 180_000 || idx >= tailStart || f.floor === focusFloor
    );
    tableNote = `精簡列出 Boss 層、陣亡／止步層、耗時 ≥3 分鐘層與最後 5 層（${tableFloors.length} / ${allFloors.length} 層）`;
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
  lines.push("> 請幫我分析這一層的承傷目標、致死攻擊保護判定、關鍵技能沒出手原因、按怪種耗時，以及隊伍裝備與掛機設定該如何調整。");
  lines.push("");
  lines.push(renderFloorDiagnostics(floorObj, floorCatalogMap, { includeMobBreakdown: true, maxLogLines: 260 }));
  lines.push("");
  lines.push("## 隊伍成員能力、裝備、補給對帳與掛機設定");
  lines.push("");
  const statusLabels = towerInfo?.statusOptions?.statusLabels || null;
  for (const m of run.members || []) {
    lines.push(renderMemberSection(m, getJobName, statusLabels));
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
    version: 2,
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
