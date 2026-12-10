// Shared RO Idle Engine Worker Client + Zero-DPS Diagnostics (Batch 4: 4-1, 4-2, 4-7)

export const SITE_ASSET_VERSION = "20261210-rec38";
export const EXPECTED_ENGINE_VERSION = "7504a3159-rec35";

const NO_SNAPSHOT_ACTIONS = new Set([
  "targets",
  "builder",
  "mobSkills",
  "towerCatalog",
  "simulateTower",
  "suggestTowerSettings",
  "copyTowerFromIdle",
]);

/**
 * Creates a task-safe engine client with dedicated tower worker isolation:
 * - Cancelling a heavy tower run NEVER rejects unrelated queued DPS/stats tasks.
 * - Worker errors on heavy `simulateTower` NEVER fall back to main thread (prevents UI freeze).
 * - Optional version handshake notifies the page if a cached engine mismatches expectedEngineVersion.
 */
export function createEngineClient({
  workerUrl,
  engineUrl,
  getSnapshot,
  expectedEngineVersion = EXPECTED_ENGINE_VERSION,
  onVersionMismatch = null,
}) {
  let mainWorker = null;
  let towerWorker = null;
  let useDirectMain = false;
  let directEnginePromise = null;
  let sequence = 0;
  let versionChecked = false;
  const mainRequests = new Map();
  const towerRequests = new Map();

  async function loadDirectEngine() {
    if (!directEnginePromise) {
      directEnginePromise = import(engineUrl);
    }
    return directEnginePromise;
  }

  async function runDirect(action, options, extra) {
    if (action === "simulateTower") {
      throw new Error("背景計算執行緒發生錯誤，已取消 12 人終結塔主執行緒備援以避免凍結瀏覽器，請重新整理頁面後再試。");
    }
    const eng = await loadDirectEngine();
    const snap = getSnapshot?.();
    const map = {
      targets: () => eng.targets,
      builder: () => eng.builderCatalog(),
      towerCatalog: () => eng.towerCatalog?.(),
      suggestTowerSettings: () => eng.suggestTowerSettings?.(options.snapshot, options.partySize),
      copyTowerFromIdle: () => eng.copyTowerFromIdle?.(options.snapshot),
      skills: () => eng.attackSkills(snap),
      supportSkills: () => eng.supportSkills?.(snap) ?? [],
      scenario: () => eng.scenarioCatalog(snap),
      equipment: () => eng.equipmentCatalog?.(snap),
      character: () => eng.previewCharacter(snap, options.scenario, options.mode, options.monsterId),
      mobSkills: () => eng.monsterSkills(options.monsterId),
      testMobSkill: () => eng.testMonsterSkill(snap, options),
      testSkill: () => eng.testPlayerSkill(snap, options),
      recommendOneStep: () => eng.recommendOneStep?.(snap, options),
      simulate: () => eng.simulate(snap, options),
    };
    if (!map[action]) throw new Error(`未知的引擎指令：${action}`);
    return map[action]();
  }

  function checkVersionFromResult(action, result) {
    if (versionChecked || !expectedEngineVersion || !onVersionMismatch) return;
    if (action === "towerCatalog" && result?.engineVersion) {
      versionChecked = true;
      if (result.engineVersion !== expectedEngineVersion) {
        onVersionMismatch(result.engineVersion, expectedEngineVersion);
      }
    }
  }

  function fallbackMainToDirect() {
    useDirectMain = true;
    mainWorker?.terminate();
    mainWorker = null;
    const pending = [...mainRequests.values()];
    mainRequests.clear();
    for (const task of pending) {
      clearTimeout(task.timeout);
      runDirect(task.action, task.options, task.extra).then(task.resolve, task.reject);
    }
  }

  function getMainWorker() {
    if (mainWorker) return mainWorker;
    mainWorker = new Worker(workerUrl, {type: "module"});
    mainWorker.onmessage = ({data}) => {
      const task = mainRequests.get(data.id);
      if (!task) return;
      if (data.progress) {
        task.extra?.onProgress?.(data.progress);
        return;
      }
      mainRequests.delete(data.id);
      clearTimeout(task.timeout);
      if (data.error) task.reject(new Error(data.error));
      else {
        checkVersionFromResult(task.action, data.result);
        task.resolve(data.result);
      }
    };
    mainWorker.onerror = () => fallbackMainToDirect();
    return mainWorker;
  }

  function getTowerWorker() {
    if (towerWorker) return towerWorker;
    towerWorker = new Worker(workerUrl, {type: "module"});
    towerWorker.onmessage = ({data}) => {
      const task = towerRequests.get(data.id);
      if (!task) return;
      if (data.progress) {
        task.extra?.onProgress?.(data.progress);
        return;
      }
      towerRequests.delete(data.id);
      clearTimeout(task.timeout);
      if (data.error) task.reject(new Error(data.error));
      else task.resolve(data.result);
    };
    towerWorker.onerror = () => {
      cancelTower("終結塔模擬執行緒異常中止（未降級至主執行緒以避免卡死），請重試或減少模擬次數。");
    };
    return towerWorker;
  }

  function cancelTower(message = "已中止魔物終結塔模擬。") {
    towerWorker?.terminate();
    towerWorker = null;
    for (const task of towerRequests.values()) {
      clearTimeout(task.timeout);
      task.reject(new Error(message));
    }
    towerRequests.clear();
  }

  function cancelTask(id, message = "模擬任務已取消。") {
    if (towerRequests.has(id)) {
      cancelTower(message);
      return;
    }
    const task = mainRequests.get(id);
    if (!task) return;
    mainRequests.delete(id);
    clearTimeout(task.timeout);
    task.reject(new Error(message));
  }

  function call(action, options, extra) {
    const isTowerHeavy = action === "simulateTower";
    if (!isTowerHeavy && useDirectMain) {
      return runDirect(action, options, extra).then(res => {
        checkVersionFromResult(action, res);
        return res;
      });
    }
    return new Promise((resolve, reject) => {
      let thread;
      try {
        thread = isTowerHeavy ? getTowerWorker() : getMainWorker();
      } catch {
        if (isTowerHeavy) {
          reject(new Error("瀏覽器不支援背景計算執行緒（Web Worker），無法安全執行 12 人終結塔模擬。"));
          return;
        }
        useDirectMain = true;
        runDirect(action, options, extra).then(resolve, reject);
        return;
      }
      const id = ++sequence;
      const pool = isTowerHeavy ? towerRequests : mainRequests;
      const timeoutMs = extra?.timeoutMs ?? (isTowerHeavy ? 180000 : 25000);
      const timeout = setTimeout(() => {
        if (isTowerHeavy) {
          cancelTower("終結塔模擬逾時，請縮小樓層範圍或降低模擬次數。");
        } else {
          cancelTask(id, "本機試算逾時，請改用較短的模擬時間。");
        }
      }, timeoutMs);
      pool.set(id, {resolve, reject, timeout, action, options, extra});
      const noSnap = NO_SNAPSHOT_ACTIONS.has(action);
      thread.postMessage({id, action, snapshot: noSnap ? undefined : getSnapshot?.(), options});
    });
  }

  return {
    call,
    cancelTower,
    cancelTask,
  };
}

/**
 * Produces a clear first-line diagnosis when DPS is 0 (4-7) plus full combat multiplier details.
 */
export function buildDpsDiagnostics(result, {elementMap = {}, raceMap = {}, sizeMap = {}, fmt = n => String(n)} = {}) {
  const {monster, panel} = result || {};
  if (!panel) return {zeroReason: null, breakdown: ""};
  const atkEl = elementMap[panel.element] ?? panel.element ?? "無";
  const tgtEl = elementMap[panel.elementTarget] ?? panel.elementTarget ?? "無";
  const tgtElLv = panel.elementLvTarget ?? 1;
  const hitRate = Number(panel.hit ?? 0);
  const missRate = Math.max(0, 100 - hitRate);
  const modPct = Number(panel.modifier ?? 100);
  const cardRate = Number(panel.cardRate ?? 1);
  const raceLabel = raceMap[monster?.race] ?? monster?.race ?? "";
  const sizeLabel = sizeMap[monster?.size] ?? monster?.size ?? "";

  let zeroReason = null;
  if (!(result.dps > 0)) {
    if (modPct <= 0) {
      zeroReason = `屬性無效（0%）：「${atkEl}屬性」對「${tgtEl} ${tgtElLv}」傷害倍率為 0%，請改用屬性附加、屬性武器或屬性箭矢。`;
    } else if (hitRate <= 5) {
      zeroReason = `命中過低（打不到）：命中率僅 ${fmt(hitRate)}%（Miss ${fmt(missRate)}%），請提高 DEX／HIT 或改用必中／暴擊手段。`;
    } else if (cardRate <= 0) {
      zeroReason = `卡片／種族增傷倍率為 0，請檢查裝備與卡片效果。`;
    } else {
      zeroReason = `有效傷害為 0（打不動或無法施放）：請確認目標 DEF ${fmt(panel.def)}／MDEF ${fmt(panel.mdef)}、怪物防禦技（光壁／暗壁／反射）或技能武器／箭矢／SP 條件。`;
    }
  }

  const breakdown = [
    `屬性 ${atkEl}→${tgtEl}${tgtElLv}（×${fmt(modPct / 100)}）`,
    `種族／體型 ${raceLabel}・${sizeLabel}`,
    `卡片 ×${fmt(cardRate)}`,
    `命中 ${fmt(hitRate)}%（Miss ${fmt(missRate)}%）`,
    `硬防 DEF ${fmt(panel.def)}／MDEF ${fmt(panel.mdef)}`,
  ].join(" · ");

  return {zeroReason, breakdown};
}


export function readSupportOptions($) {
  return {
    autoHpConversion: Boolean($("support-auto-hpconv")?.checked ?? true),
    hpConversionLv: Number($("support-hpconv-lv")?.value || 5),
    soulChangeThresholdPct: Number($("support-sc-threshold")?.value || 80),
    selfHealMode: $("support-self-heal-mode")?.value || "autoFull",
    selfHealAmount: Number($("support-self-heal-amount")?.value || 2500),
    selfHealInterval: Number($("support-self-heal-interval")?.value || 2),
    allyMaxHp: Number($("support-ally-max-hp")?.value || 15000),
    allyMaxSp: Number($("support-ally-max-sp")?.value || 3000),
    allySpRemain: Number($("support-ally-sp-remain")?.value || 0),
    allyVit: Number($("support-ally-vit")?.value || 50),
    allyInt: Number($("support-ally-int")?.value || 50),
    allyCount: Number($("support-ally-count")?.value || 1),
  };
}

export function applySupportOptions($, saved) {
  if (!saved || typeof saved !== "object") return;
  if (typeof saved.autoHpConversion === "boolean" && $("support-auto-hpconv")) {
    $("support-auto-hpconv").checked = saved.autoHpConversion;
  }
  if (saved.hpConversionLv && $("support-hpconv-lv") && [...$("support-hpconv-lv").options].some(o => o.value === String(saved.hpConversionLv))) {
    $("support-hpconv-lv").value = String(saved.hpConversionLv);
  }
  const numMap = [
    ["support-sc-threshold", saved.soulChangeThresholdPct],
    ["support-self-heal-amount", saved.selfHealAmount],
    ["support-self-heal-interval", saved.selfHealInterval],
    ["support-ally-max-hp", saved.allyMaxHp],
    ["support-ally-max-sp", saved.allyMaxSp],
    ["support-ally-sp-remain", saved.allySpRemain],
    ["support-ally-vit", saved.allyVit],
    ["support-ally-int", saved.allyInt],
    ["support-ally-count", saved.allyCount],
  ];
  for (const [id, val] of numMap) {
    if (val !== undefined && val !== null && val !== "" && $(id)) $(id).value = String(val);
  }
  if (saved.selfHealMode && $("support-self-heal-mode") && [...$("support-self-heal-mode").options].some(o => o.value === saved.selfHealMode)) {
    $("support-self-heal-mode").value = saved.selfHealMode;
  }
}

export function syncSupportOptionVisibility($, supportSkillList) {
  const skillId = $("support-skill")?.value || "";
  const level = Number($("support-skill-level")?.value || 1);
  const selected = (supportSkillList || []).find(s => s.id === skillId);
  const descEl = $("support-description");
  if (descEl) {
    const desc = selected?.descs?.[Math.max(0, level - 1)] || selected?.descs?.[0] || "";
    descEl.textContent = desc;
    descEl.hidden = !desc;
  }

  const isSoulChange = skillId === "PF_SOULCHANGE";
  const isHpConv = skillId === "PF_HPCONVERSION";
  const isBluePitch = skillId === "AM_POTIONPITCHER" && level >= 5;
  const isHpPitch = (skillId === "AM_POTIONPITCHER" && level < 5) || skillId === "CR_SLIMPITCHER";
  const isPartyHeal = skillId === "PR_SANCTUARY" || skillId === "CR_SLIMPITCHER";
  const showAllyHp = skillId === "AL_HEAL" || isHpPitch || skillId === "PR_SANCTUARY";
  const showAllyBox = showAllyHp || isBluePitch || isPartyHeal;

  if ($("support-opt-soulchange")) $("support-opt-soulchange").hidden = !isSoulChange;
  if ($("support-hpconv-lv-wrap")) {
    const hasConv = Boolean(selected?.hpConversionMaxLv > 0);
    const autoConv = Boolean($("support-auto-hpconv")?.checked);
    if ($("support-auto-hpconv")) $("support-auto-hpconv").disabled = !hasConv;
    $("support-hpconv-lv-wrap").hidden = !hasConv || !autoConv;
  }
  if ($("support-opt-selfheal")) {
    const showSelfHeal = isHpConv || (isSoulChange && Boolean($("support-auto-hpconv")?.checked) && Boolean(selected?.hpConversionMaxLv > 0));
    $("support-opt-selfheal").hidden = !showSelfHeal;
    const isPeriodic = ($("support-self-heal-mode")?.value || "autoFull") === "periodic";
    if ($("support-self-heal-amount-wrap")) $("support-self-heal-amount-wrap").hidden = !isPeriodic;
    if ($("support-self-heal-interval-wrap")) $("support-self-heal-interval-wrap").hidden = !isPeriodic;
  }
  if ($("support-opt-ally")) {
    $("support-opt-ally").hidden = !showAllyBox;
    if ($("support-ally-max-hp-wrap")) $("support-ally-max-hp-wrap").hidden = !showAllyHp;
    if ($("support-ally-vit-wrap")) $("support-ally-vit-wrap").hidden = !isHpPitch;
    if ($("support-ally-int-wrap")) $("support-ally-int-wrap").hidden = !isBluePitch;
    if ($("support-ally-count-wrap")) $("support-ally-count-wrap").hidden = !isPartyHeal;
  }
  if ($("support-options-box")) {
    const anyVisible = isSoulChange || isHpConv || showAllyBox;
    $("support-options-box").hidden = !anyVisible;
  }
}

export function renderSupportResult(container, sr, {format, seconds}) {
  if (!container || !sr) return;
  container.replaceChildren();

  const kpiGrid = document.createElement("div");
  kpiGrid.className = "kpi-grid";

  const makeKpi = (label, value, {primary = false, sm = false, deltaId = null} = {}) => {
    const card = document.createElement("div");
    card.className = primary ? "kpi-card kpi-primary" : "kpi-card";
    const lbl = document.createElement("span");
    lbl.className = "kpi-label";
    lbl.textContent = label;
    if (deltaId) {
      const row = document.createElement("div");
      row.className = "kpi-val-row";
      const val = document.createElement("strong");
      val.className = sm ? "kpi-val kpi-val-sm" : "kpi-val";
      val.textContent = value;
      const delta = document.createElement("span");
      delta.id = deltaId;
      delta.className = "compare-delta";
      delta.hidden = true;
      row.append(val, delta);
      card.append(lbl, row);
    } else {
      const val = document.createElement("strong");
      val.className = sm ? "kpi-val kpi-val-sm" : "kpi-val";
      val.textContent = value;
      card.append(lbl, val);
    }
    return card;
  };

  const totalStr = `${format(Math.round(sr.primaryTotal))} ${sr.primaryUnit}`;
  const rateStr = `${format(sr.primaryPerSecond)} ${sr.primaryRateUnit}`;
  const partyNote = sr.partyTotal != null ? `（${sr.allyCount} 人共 ${format(Math.round(sr.partyTotal))} ${sr.primaryUnit}）` : "";
  const castStr = sr.kind === "buff"
    ? `${format(sr.primaryCasts)} 次 · 週期 ${sr.avgCycleMs > 0 ? seconds(sr.avgCycleMs) : "—"}`
    : `${format(sr.primaryCasts)} 次 · 均 ${format(Math.round(sr.avgPerCast))} ${sr.primaryUnit}/次`;

  const fourthLabel = sr.totalHpConsumed > 0
    ? "HP 消耗 ／ 所需補血 HPS"
    : "技能 SP 消耗 ／ 期末 SP";
  const fourthVal = sr.totalHpConsumed > 0
    ? `${format(Math.round(sr.totalHpConsumed))} HP · ${format(sr.requiredHealHps)}/秒`
    : `${format(Math.round(sr.totalSpSpent))} SP（${format(sr.spCostPerSecond)}/秒）· 剩 ${format(Math.round(sr.endingSp))}`;

  kpiGrid.append(
    makeKpi(sr.primaryLabel, totalStr, {primary: true, deltaId: "support-result-delta"}),
    makeKpi(sr.partyTotal != null ? `平均每秒（單人）／全隊` : "平均每秒效率", sr.partyTotal != null ? `${rateStr}${partyNote}` : rateStr, {sm: sr.partyTotal != null}),
    makeKpi("施放次數 ／ 單次均值", castStr, {sm: true}),
    makeKpi(fourthLabel, fourthVal, {sm: true}),
  );
  container.append(kpiGrid);

  const meta = document.createElement("p");
  meta.className = "result-meta";
  const selfHealLabelMap = {
    autoFull: "隊友即時補滿",
    periodic: "隊友週期補血",
    potion: "自喝白色纖細",
    none: "僅靠自然回復",
  };
  const metaParts = [
    `${sr.trials} 次 × ${sr.seconds} 秒`,
    `自身 MaxHP ${format(sr.casterMaxHp)}／MaxSP ${format(sr.casterMaxSp)}（INT ${sr.casterInt}・DEX ${sr.casterDex}）`,
    `期末剩餘 HP ${format(Math.round(sr.endingHp))}／SP ${format(Math.round(sr.endingSp))}`,
  ];
  if (sr.skillId === "PF_SOULCHANGE") {
    metaParts.push(`隊友 MaxSP ${format(sr.allyMaxSp)}（殘留 ${format(sr.allySpRemain)}）`);
    metaParts.push(`換魔門檻 ${sr.soulChangeThresholdPct}%`);
    metaParts.push(`補血模式：${selfHealLabelMap[sr.selfHealMode] ?? sr.selfHealMode}`);
  } else if (sr.skillId === "PF_HPCONVERSION") {
    metaParts.push(`補血模式：${selfHealLabelMap[sr.selfHealMode] ?? sr.selfHealMode}`);
  }
  meta.textContent = metaParts.join(" · ");
  container.append(meta);

  if (sr.bottlenecks?.length) {
    const hints = document.createElement("div");
    hints.className = "support-hints";
    const title = document.createElement("strong");
    title.textContent = "效率與瓶頸診斷";
    const ul = document.createElement("ul");
    for (const text of sr.bottlenecks) {
      const li = document.createElement("li");
      li.textContent = text;
      ul.append(li);
    }
    hints.append(title, ul);
    container.append(hints);
  }

  if (sr.consumablesUsed?.length) {
    const bar = document.createElement("div");
    bar.className = "support-items-bar";
    const lbl = document.createElement("span");
    lbl.textContent = `${sr.seconds} 秒消耗品：`;
    bar.append(lbl);
    for (const item of sr.consumablesUsed) {
      const pill = document.createElement("span");
      pill.className = "support-item-pill";
      pill.textContent = `${item.name} × ${format(item.qty)}`;
      bar.append(pill);
    }
    container.append(bar);
  }

  if (sr.casts?.length) {
    const scroll = document.createElement("div");
    scroll.className = "table-scroll";
    const table = document.createElement("table");
    const thead = document.createElement("thead");
    thead.innerHTML = '<tr><th scope="col">施放技能</th><th scope="col">次數</th><th scope="col">平均詠唱／延遲／冷卻</th><th scope="col">技能 SP 消耗</th><th scope="col">合計回復量</th></tr>';
    const tbody = document.createElement("tbody");
    for (const c of sr.casts) {
      const tr = document.createElement("tr");
      const timing = [c.avgCastMs, c.avgDelayMs, c.avgCooldownMs].map(v => seconds(v)).join("／");
      const cells = [
        c.name,
        `${format(c.casts)} 次`,
        timing,
        `${format(Math.round(c.totalSp))} SP`,
        c.totalHeal > 0 ? `${format(Math.round(c.totalHeal))} ${sr.kind === "heal" ? "HP" : "SP"}` : "—",
      ];
      for (const txt of cells) {
        const td = document.createElement("td");
        td.textContent = txt;
        tr.append(td);
      }
      tbody.append(tr);
    }
    table.append(thead, tbody);
    scroll.append(table);
    container.append(scroll);
  }
}
