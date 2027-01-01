(function (root) {
  const RETRYABLE_CODES = new Set(["BUSY_CATCHING_UP", "SERVER_BUSY", "RATE_LIMITED", "REVISION_CONFLICT"]);
  const STAT_KEYS = ["str", "agi", "vit", "int", "dex", "luk"];
  const MAX_STAT = 99;

  const STAT_META = {
    str: { label: "STR", color: "#f87171", hint: "物理攻擊力、負重上限" },
    agi: { label: "AGI", color: "#38bdf8", hint: "攻擊速度（ASPD）、迴避（FLEE）" },
    vit: { label: "VIT", color: "#4ade80", hint: "最大 HP、VIT 防禦、HP 回復、補品效果" },
    int: { label: "INT", color: "#a78bfa", hint: "魔法攻擊（MATK）、最大 SP、SP 回復、魔防" },
    dex: { label: "DEX", color: "#fbbf24", hint: "命中（HIT）、武器最低傷害、詠唱速度" },
    luk: { label: "LUK", color: "#f472b6", hint: "暴擊（CRIT）、完全迴避、少量 ATK" },
  };

  const ELEMENT_LABELS = {
    neutral: "無", water: "水", earth: "地", fire: "火", wind: "風",
    poison: "毒", holy: "聖", dark: "暗", shadow: "暗", ghost: "念", undead: "不死",
  };

  const WEAPON_TYPE_LABELS = {
    fist: "空手", dagger: "短劍", "1hSword": "單手劍", "2hSword": "雙手劍",
    "1hSpear": "單手矛", "2hSpear": "雙手矛", "1hAxe": "單手斧", "2hAxe": "雙手斧",
    mace: "鈍器", "2hMace": "雙手鈍器", staff: "杖", "2hStaff": "雙手杖",
    bow: "弓", knuckle: "拳套", instrument: "樂器", whip: "鞭子", book: "書", katar: "拳刃",
    revolver: "左輪手槍", rifle: "來福槍", shotgun: "霰彈槍",
    gatling: "格林機關槍", grenade: "榴彈發射器", huuma: "風魔飛鏢",
  };

  function statRaiseCost(currentVal) {
    const v = Math.max(1, Math.min(MAX_STAT, Math.floor(Number(currentVal) || 1)));
    return Math.floor((v - 1) / 10) + 2;
  }

  function costToReachStat(fromVal, toVal) {
    const a = Math.max(1, Math.min(MAX_STAT, Math.floor(Number(fromVal) || 1)));
    const b = Math.max(a, Math.min(MAX_STAT, Math.floor(Number(toVal) || a)));
    let total = 0;
    for (let v = a; v < b; v += 1) total += statRaiseCost(v);
    return total;
  }

  function maxAffordableStat(currentVal, remainingPoints) {
    let cur = Math.max(1, Math.min(MAX_STAT, Math.floor(Number(currentVal) || 1)));
    let pts = Math.max(0, Math.floor(Number(remainingPoints) || 0));
    while (cur < MAX_STAT) {
      const c = statRaiseCost(cur);
      if (pts < c) break;
      pts -= c;
      cur += 1;
    }
    return cur;
  }

  function applyStatDraft(baseStats, basePoints, draftAdds = {}) {
    const stats = {};
    const added = {};
    let rem = Math.max(0, Math.floor(Number(basePoints) || 0));
    let spent = 0;
    let totalAdded = 0;

    for (const k of STAT_KEYS) {
      let cur = Math.max(1, Math.min(MAX_STAT, Math.floor(Number(baseStats?.[k]) || 1)));
      const want = Math.max(0, Math.floor(Number(draftAdds?.[k]) || 0));
      let did = 0;
      for (let i = 0; i < want && cur < MAX_STAT; i += 1) {
        const c = statRaiseCost(cur);
        if (rem < c) break;
        rem -= c;
        spent += c;
        cur += 1;
        did += 1;
      }
      stats[k] = cur;
      if (did > 0) {
        added[k] = did;
        totalAdded += did;
      }
    }
    return { stats, added, spentPoints: spent, remainingPoints: rem, totalAdded };
  }

  function stepStatDraft(baseStats, basePoints, draftAdds, statKey, delta) {
    if (!STAT_KEYS.includes(statKey)) return { ...(draftAdds || {}) };
    const next = {};
    for (const k of STAT_KEYS) {
      const n = Math.max(0, Math.floor(Number(draftAdds?.[k]) || 0));
      if (n > 0) next[k] = n;
    }
    const baseVal = Math.max(1, Math.min(MAX_STAT, Math.floor(Number(baseStats?.[statKey]) || 1)));
    const curState = applyStatDraft(baseStats, basePoints, next);
    const curAdd = curState.added[statKey] || 0;
    const curVal = curState.stats[statKey];

    if (delta === -Infinity) {
      delete next[statKey];
      return next;
    }
    if (delta === Infinity) {
      const maxVal = maxAffordableStat(curVal, curState.remainingPoints);
      const totalAdd = maxVal - baseVal;
      if (totalAdd > 0) next[statKey] = totalAdd;
      else delete next[statKey];
      return next;
    }
    const d = Math.trunc(Number(delta) || 0);
    if (d < 0) {
      const after = Math.max(0, curAdd + d);
      if (after > 0) next[statKey] = after;
      else delete next[statKey];
      return next;
    }
    if (d > 0) {
      const maxVal = maxAffordableStat(curVal, curState.remainingPoints);
      const target = Math.min(maxVal, curVal + d);
      const totalAdd = target - baseVal;
      if (totalAdd > 0) next[statKey] = totalAdd;
      return next;
    }
    return next;
  }

  function setTargetStatDraft(baseStats, basePoints, draftAdds, statKey, targetVal) {
    if (!STAT_KEYS.includes(statKey)) return { ...(draftAdds || {}) };
    const next = {};
    for (const k of STAT_KEYS) {
      if (k === statKey) continue;
      const n = Math.max(0, Math.floor(Number(draftAdds?.[k]) || 0));
      if (n > 0) next[k] = n;
    }
    const withoutThis = applyStatDraft(baseStats, basePoints, next);
    const baseVal = Math.max(1, Math.min(MAX_STAT, Math.floor(Number(baseStats?.[statKey]) || 1)));
    const clampedTarget = Math.max(baseVal, Math.min(MAX_STAT, Math.floor(Number(targetVal) || baseVal)));
    const maxVal = maxAffordableStat(baseVal, withoutThis.remainingPoints);
    const finalVal = Math.min(clampedTarget, maxVal);
    const add = finalVal - baseVal;
    if (add > 0) next[statKey] = add;
    return next;
  }

  function buildRadarChartModel(baseStats, bonusStats = {}, previewStats = null) {
    const cx = 110;
    const cy = 104;
    const radius = 68;
    const base = {};
    const bonus = {};
    const total = {};
    const previewTotal = {};
    let maxVal = 100;
    let hasPreview = false;

    for (const k of STAT_KEYS) {
      base[k] = Math.max(1, Math.floor(Number(baseStats?.[k]) || 1));
      bonus[k] = Math.floor(Number(bonusStats?.[k]) || 0);
      total[k] = Math.max(1, base[k] + bonus[k]);
      const pv = previewStats ? Math.max(1, Math.floor(Number(previewStats[k]) || base[k])) : base[k];
      if (pv !== base[k]) hasPreview = true;
      previewTotal[k] = Math.max(1, pv + bonus[k]);
      maxVal = Math.max(maxVal, total[k], previewTotal[k]);
    }
    const scaleMax = Math.ceil(maxVal / 10) * 10;

    const pointAt = (axisIdx, ratio) => {
      const angle = (-Math.PI / 2) + (axisIdx * Math.PI * 2) / 6;
      const r = radius * Math.max(0, Math.min(1, ratio));
      return {
        x: Math.round((cx + r * Math.cos(angle)) * 10) / 10,
        y: Math.round((cy + r * Math.sin(angle)) * 10) / 10,
      };
    };

    const polyStr = (values) => STAT_KEYS
      .map((k, idx) => {
        const pt = pointAt(idx, values[k] / scaleMax);
        return `${pt.x},${pt.y}`;
      })
      .join(" ");

    const rings = [0.25, 0.5, 0.75, 1].map((frac) =>
      STAT_KEYS.map((_, idx) => {
        const pt = pointAt(idx, frac);
        return `${pt.x},${pt.y}`;
      }).join(" ")
    );

    const axes = STAT_KEYS.map((k, idx) => {
      const outer = pointAt(idx, 1);
      const labelPt = pointAt(idx, 1.24);
      const bVal = previewStats ? Math.floor(Number(previewStats[k]) || base[k]) : base[k];
      const bon = bonus[k];
      return {
        key: k,
        label: STAT_META[k].label,
        color: STAT_META[k].color,
        x2: outer.x,
        y2: outer.y,
        lx: labelPt.x,
        ly: labelPt.y,
        valueText: bon !== 0 ? `${bVal}${bon > 0 ? `+${bon}` : bon}` : String(bVal),
      };
    });

    return {
      cx,
      cy,
      radius,
      scaleMax,
      rings,
      axes,
      basePolygon: polyStr(base),
      totalPolygon: polyStr(total),
      previewPolygon: hasPreview ? polyStr(previewTotal) : null,
    };
  }

  function formatDurationShort(ms) {
    const sec = Math.max(0, Math.floor(Number(ms) / 1000));
    if (sec >= 3600) return `${Math.floor(sec / 3600)}h${Math.floor((sec % 3600) / 60)}m`;
    if (sec >= 60) return `${Math.floor(sec / 60)}m${sec % 60 > 0 ? `${sec % 60}s` : ""}`;
    return `${sec}s`;
  }

  function summarizeCharacterDetails(snapshot, catalogs = {}) {
    if (!snapshot || !snapshot.character) return null;
    const c = snapshot.character;
    const d = snapshot.derived && typeof snapshot.derived === "object" ? snapshot.derived : {};
    const weights = catalogs?.toolsCatalog?.weights || catalogs?.marketWeights || {};
    const jobLabels = catalogs?.jobLabels || {};
    const buffLabels = catalogs?.logEventLabels?.buffs || {};
    const skillLabels = catalogs?.skillLabels || {};
    const statusLabels = catalogs?.logEventLabels?.statuses || {};

    // Weight calculations (bag + cart)
    let bagWeight = 0;
    for (const st of Array.isArray(snapshot.inventory) ? snapshot.inventory : []) {
      if (!st || !st.itemId || !(Number(st.qty) > 0)) continue;
      const w = Number(weights[String(st.itemId)] ?? 0);
      if (w > 0) bagWeight += w * Math.floor(Number(st.qty));
    }
    const weightMax = Math.max(1, Number(d.weightMax) || 2000);
    const weightPct = Math.round((bagWeight / weightMax) * 1000) / 10;
    const weightState = weightPct >= 90 ? "danger" : weightPct >= 50 ? "warn" : "ok";

    let cartWeight = null;
    if (snapshot.cart && Array.isArray(snapshot.cart.items)) {
      cartWeight = 0;
      for (const st of snapshot.cart.items) {
        if (!st || !st.itemId || !(Number(st.qty) > 0)) continue;
        const w = Number(weights[String(st.itemId)] ?? 0);
        if (w > 0) cartWeight += w * Math.floor(Number(st.qty));
      }
    }

    // Rebirth label
    let rebirthText = "0 轉";
    if (c.rebirth && typeof c.rebirth === "object") {
      const cnt = (Number(c.rebirth.count) || 0) + 1;
      rebirthText = `${cnt} 轉`;
    }

    // HP / SP / EXP
    const maxHp = Math.max(1, Number(d.maxHp) || Number(c.hp) || 1);
    const hp = Math.max(0, Math.min(maxHp, Math.floor(Number(c.hp) ?? maxHp)));
    const maxSp = Math.max(1, Number(d.maxSp) || Number(c.sp) || 1);
    const sp = Math.max(0, Math.min(maxSp, Math.floor(Number(c.sp) ?? maxSp)));

    const baseExp = Math.max(0, Math.floor(Number(c.baseExp) || 0));
    const baseExpNext = Number(snapshot.baseExpNext) > 0 ? Number(snapshot.baseExpNext) : null;
    const baseExpPct = baseExpNext ? Math.min(100, Math.round((baseExp / baseExpNext) * 1000) / 10) : 100;

    const jobExp = Math.max(0, Math.floor(Number(c.jobExp) || 0));
    const jobExpNext = Number(snapshot.jobExpNext) > 0 ? Number(snapshot.jobExpNext) : null;
    const jobExpPct = jobExpNext ? Math.min(100, Math.round((jobExp / jobExpNext) * 1000) / 10) : 100;

    // ATK / Combat details
    const phys = d.physicalBonuses && typeof d.physicalBonuses === "object" ? d.physicalBonuses : {};
    const statusAtk = Math.floor(Number(d.statusAtk) || 0);
    const weaponAtk = Math.floor(Number(d.weaponAtk) || 0);
    const atkBonus = Math.floor(Number(d.atkBonus) || 0);
    const refineAtk = Math.floor(Number(d.refineAtk) || 0);
    const atkRate = Math.floor(Number(phys.atkRate) || 0);
    const equipAtkRaw = weaponAtk + atkBonus + refineAtk;
    const statusAtkShown = atkRate ? Math.floor((statusAtk * (100 + atkRate)) / 100) : statusAtk;
    const equipAtkShown = atkRate ? Math.floor((equipAtkRaw * (100 + atkRate)) / 100) : equipAtkRaw;

    const intervalMs = Math.max(1, Number(d.attackIntervalMs) || 1000);
    const attacksPerSec = Math.round((1000 / intervalMs) * 100) / 100;
    const aspdExact = Number.isFinite(Number(d.aspd)) ? Math.round(Number(d.aspd) * 10) / 10 : 0;

    const hasMag = Array.isArray(snapshot.buffs) && snapshot.buffs.some((b) => b && b.id === "PR_MAGNIFICAT");
    const hpRegen = Math.floor(Number(d.hpRegen) || 0);
    const spRegen = Math.floor(Number(d.spRegen) || 0) * (hasMag ? 2 : 1);

    // Extra bonus pills (from derived.bonuses when present)
    const bonusPills = [];
    const b = d.bonuses && typeof d.bonuses === "object" ? d.bonuses : {};
    if (Number(b.castRate)) bonusPills.push(`詠唱 ${b.castRate > 0 ? "+" : ""}${b.castRate}%`);
    if (Number(b.delayRate)) bonusPills.push(`延遲 ${b.delayRate > 0 ? "+" : ""}${b.delayRate}%`);
    if (Number(b.spCostRate)) bonusPills.push(`SP耗 ${b.spCostRate > 0 ? "+" : ""}${b.spCostRate}%`);
    if (Number(b.critDamageRate)) bonusPills.push(`暴傷 +${b.critDamageRate}%`);
    if (Number(b.rangedAtkRate)) bonusPills.push(`遠距 +${b.rangedAtkRate}%`);
    if (Number(b.matkRate)) bonusPills.push(`MATK ${b.matkRate > 0 ? "+" : ""}${b.matkRate}%`);
    if (Number(d.overrefine) > 0) bonusPills.push(`過精煉 +1~${d.overrefine}`);
    if (Number(phys.masteryAtk) > 0) bonusPills.push(`熟練度 +${phys.masteryAtk}`);
    if (phys.leftMasteryAtk !== undefined && Number(phys.leftMasteryAtk) > 0) bonusPills.push(`左手熟練 +${phys.leftMasteryAtk}`);
    if (Number(phys.weaponResearchDamage) > 0) bonusPills.push(`武器研究 +${phys.weaponResearchDamage}`);
    if (Number(phys.demonbaneAtk) > 0) bonusPills.push(`天使之擊 +${phys.demonbaneAtk}`);
    if (Number(phys.beastbaneAtk) > 0) bonusPills.push(`動物殺手 +${phys.beastbaneAtk}`);
    if (phys.dualWield) bonusPills.push(`雙刀 右${phys.dualWield.rightPercent}%／左${phys.dualWield.leftPercent}%`);
    if (Number(phys.hitRatePercent) > 0) bonusPills.push(`相對命中 +${phys.hitRatePercent}%`);

    // Active buffs & ailments
    const nowSim = Number(snapshot.time) || 0;
    const buffs = (Array.isArray(snapshot.buffs) ? snapshot.buffs : [])
      .filter((bf) => bf && bf.id)
      .map((bf) => {
        const name = buffLabels[bf.id] || skillLabels[bf.id] || bf.id;
        const remMs = Number.isFinite(Number(bf.until)) && Number(bf.until) < 1e14
          ? Math.max(0, Number(bf.until) - nowSim)
          : null;
        return {
          id: bf.id,
          name,
          lv: Number(bf.lv) || 0,
          remText: remMs != null && remMs > 0 ? formatDurationShort(remMs) : "",
        };
      });

    const ailments = (Array.isArray(snapshot.ailments) ? snapshot.ailments : [])
      .filter((al) => al && al.id)
      .map((al) => statusLabels[al.id] || al.id);

    return {
      name: String(c.name || ""),
      jobId: String(c.job || ""),
      jobName: jobLabels[String(c.job || "")] || String(c.job || ""),
      baseLv: Math.floor(Number(c.baseLv) || 1),
      jobLv: Math.floor(Number(c.jobLv) || 1),
      rebirthText,
      zeny: Math.max(0, Math.floor(Number(c.zeny) || 0)),
      statPoints: Math.max(0, Math.floor(Number(c.statPoints) || 0)),
      skillPoints: Math.max(0, Math.floor(Number(c.skillPoints) || 0)),
      hp, maxHp, hpPct: Math.round((hp / maxHp) * 1000) / 10, hpRegen,
      sp, maxSp, spPct: Math.round((sp / maxSp) * 1000) / 10, spRegen,
      baseExp, baseExpNext, baseExpPct,
      jobExp, jobExpNext, jobExpPct,
      bagWeight, weightMax, weightPct, weightState,
      weightRemain: Math.max(0, weightMax - bagWeight),
      cartWeight,
      atkDisplay: `${statusAtkShown} + ${equipAtkShown}`,
      atkBreakdown: `素質 ${statusAtk} · 武器 ${weaponAtk}${atkBonus ? ` · 裝卡 ${atkBonus > 0 ? "+" : ""}${atkBonus}` : ""}${refineAtk ? ` · 精煉 +${refineAtk}` : ""}${atkRate ? ` · 倍率 ${atkRate > 0 ? "+" : ""}${atkRate}%` : ""}`,
      matkDisplay: `${Math.floor(Number(d.matkMin) || 0)} ~ ${Math.floor(Number(d.matkMax) || 0)}`,
      defDisplay: `${Math.floor(Number(d.hardDefShown ?? d.hardDef) || 0)} + ${Math.floor(Number(d.vitDefShown ?? Math.floor((Number(d.vitDef) || 0) / 2)) || 0)}`,
      defActual: Math.floor(Number(d.hardDef) || 0),
      mdefDisplay: `${Math.floor(Number(d.hardMdef) || 0)} + ${Math.floor(Number(d.softMdef) || 0)}`,
      hit: Math.floor(Number(d.hit) || 0),
      flee: Math.floor(Number(d.flee) || 0),
      perfectDodge: Math.round((Number(d.perfectDodge) || 0) * 10) / 10,
      crit: Math.floor(Number(d.crit) || 0),
      aspdExact,
      attacksPerSec,
      intervalSec: (intervalMs / 1000).toFixed(2),
      weaponTypeLabel: WEAPON_TYPE_LABELS[d.weaponType] || String(d.weaponType || "空手"),
      attackElementLabel: ELEMENT_LABELS[d.attackElement] || String(d.attackElement || "無"),
      defElementLabel: ELEMENT_LABELS[d.defElement] || String(d.defElement || "無"),
      attackRange: d.attackRange != null ? Number(d.attackRange) : null,
      moveSpeedMs: Number(d.moveSpeedMs) || 150,
      gymPass: Math.floor(Number(c.gymPass) || 0),
      activeComboCount: Array.isArray(d.activeItemCombos) ? d.activeItemCombos.length : 0,
      rates: snapshot.rates || null,
      pet: snapshot.pet || null,
      bonusPills,
      buffs,
      ailments,
    };
  }

  const exported = {
    STAT_KEYS,
    STAT_META,
    MAX_STAT,
    statRaiseCost,
    costToReachStat,
    maxAffordableStat,
    applyStatDraft,
    stepStatDraft,
    setTargetStatDraft,
    buildRadarChartModel,
    summarizeCharacterDetails,
  };

  root.PQCharacterPanelEnhancer = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }

  if (typeof document === "undefined" || typeof window === "undefined" || !root.chrome?.runtime?.getURL) {
    return;
  }
  if (!/^https:\/\/playpq\.com$/i.test(window.location.origin)) {
    return;
  }

  let catalogsCache = null;
  let catalogLoading = null;
  let liveSnapshot = null;
  let liveCharId = null;
  const charIdByName = new Map();
  let snapshotFetchInflight = null;
  let enhancing = false;
  let committing = false;
  let scheduleTimer = 0;
  let observedGrid = null;
  let gridResizeObserver = null;
  let draftCharKey = "";
  let statDraftAdds = {};
  let confirmArmed = false;
  let statusNotice = null; // { tone, text }

  async function ensureCatalogs() {
    if (catalogsCache) return true;
    if (catalogLoading) return catalogLoading;
    catalogLoading = (async () => {
      try {
        const res = await chrome.runtime.sendMessage({
          type: "ro-vault:get-catalogs",
          keys: ["jobLabels", "skillLabels", "logEventLabels", "toolsCatalog", "marketWeights"],
        });
        if (res?.ok && res.catalogs) catalogsCache = res.catalogs;
      } catch {}
      return Boolean(catalogsCache);
    })().finally(() => {
      catalogLoading = null;
    });
    return catalogLoading;
  }

  function detectCurrentCharName() {
    const classicName = [...document.querySelectorAll(".xp-title .caption")]
      .map((caption) => {
        const t = caption.textContent.trim();
        return t.match(/^.+? - \[([^\]]+)\]\s+.+?\s+Lv\.\d+\s*\/\s*Job\s+\d+$/)?.[1]
          || t.match(/^P文字冒險Q - \[([^\]]+)\]/)?.[1];
      })
      .find(Boolean);
    if (classicName) return classicName;
    const nameNode = document.querySelector(
      '.ui2-avatar + div > b:first-child, .ui2-mstatus button[aria-label="打開完整狀態"] > b:first-child, b[class*="text-[var(--ink-name"]'
    );
    if (nameNode) {
      const modern = [...nameNode.childNodes]
        .filter((node) => node.nodeType === 3)
        .map((node) => node.textContent)
        .join("")
        .trim();
      if (modern) return modern;
    }
    return document.querySelector(".cz-brand-sub")?.textContent?.trim() || "";
  }

  async function resolveActiveCharId() {
    const curName = detectCurrentCharName() || String(liveSnapshot?.character?.name || "").trim();
    if (liveCharId && (!curName || !liveSnapshot?.character?.name || liveSnapshot.character.name === curName)) {
      return String(liveCharId);
    }
    if (curName && charIdByName.has(curName)) {
      liveCharId = String(charIdByName.get(curName));
      return liveCharId;
    }
    const res = await fetch("/api/characters", { credentials: "same-origin", signal: AbortSignal.timeout(8000) });
    if (!res.ok) return liveCharId ? String(liveCharId) : null;
    const data = await res.json();
    const chars = Array.isArray(data?.characters) ? data.characters : [];
    for (const ch of chars) {
      if (ch && ch.id != null && ch.name) charIdByName.set(String(ch.name), String(ch.id));
    }
    const hit = (curName && chars.find((c) => c && c.name === curName)) || chars[0];
    if (hit && hit.id != null) {
      liveCharId = String(hit.id);
      return liveCharId;
    }
    return liveCharId ? String(liveCharId) : null;
  }

  async function fetchFreshSnapshot(charId) {
    const res = await fetch(`/api/characters/${encodeURIComponent(charId)}?deferCatchup=1`, {
      credentials: "same-origin",
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error(`無法讀取角色資料（HTTP ${res.status}）`);
    const data = await res.json();
    const snap = data?.view?.snapshot || data?.snapshot || null;
    if (!snap?.character) throw new Error("伺服器未回傳角色快照");
    liveSnapshot = snap;
    liveCharId = String(charId);
    return snap;
  }

  async function ensureFallbackSnapshot() {
    if ((liveSnapshot?.character && liveCharId) || snapshotFetchInflight) return;
    snapshotFetchInflight = (async () => {
      try {
        const cid = await resolveActiveCharId();
        if (!cid) return;
        await fetchFreshSnapshot(cid);
        scheduleEnhance();
      } catch {}
    })().finally(() => {
      snapshotFetchInflight = null;
    });
  }

  async function sendCharacterCommand(charId, command) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        const commandId = globalThis.crypto?.randomUUID
          ? globalThis.crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
        const res = await fetch(`/api/characters/${encodeURIComponent(charId)}/commands`, {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "content-type": "application/json",
            "x-ro-client": "1",
            "x-ro-config-level": "11",
          },
          body: JSON.stringify({ commandId, command }),
          signal: AbortSignal.timeout(20000),
        });
        const text = await res.text();
        let body = {};
        try { body = text ? JSON.parse(text) : {}; } catch {}
        if (res.ok) {
          const view = body?.view && typeof body.view === "object" ? body.view : null;
          const snapshot = (view?.snapshot && typeof view.snapshot === "object")
            ? view.snapshot
            : (body?.snapshot && typeof body.snapshot === "object" ? body.snapshot : null);
          if (snapshot?.character) {
            liveSnapshot = snapshot;
            liveCharId = String(charId);
          }
          if (view?.snapshot || snapshot) {
            try {
              window.postMessage({
                source: "ro-vault-cmd-view",
                characterId: String(charId),
                view: view?.snapshot ? view : { snapshot },
              }, window.location.origin);
            } catch {}
          }
          return { ok: true, snapshot, view };
        }
        const code = body?.error?.code || `HTTP_${res.status}`;
        const message = body?.error?.message || `HTTP ${res.status}`;
        if (attempt + 1 < 4 && (RETRYABLE_CODES.has(code) || [429, 502, 503, 504].includes(res.status))) {
          await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
          continue;
        }
        return { ok: false, error: message };
      } catch (err) {
        if (attempt + 1 < 4) {
          await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
          continue;
        }
        return { ok: false, error: err?.message || String(err) };
      }
    }
    return { ok: false, error: "伺服器忙碌，重試後仍未成功" };
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || msg.source !== "ro-vault-log-stream") return;
    if (msg.type === "characters" && Array.isArray(msg.characters)) {
      for (const ch of msg.characters) {
        if (ch && ch.id != null && ch.name) charIdByName.set(String(ch.name), String(ch.id));
      }
      return;
    }
    if (msg.type === "snapshot" && msg.snapshot && typeof msg.snapshot === "object") {
      const ch = msg.snapshot.character;
      const incomingId = msg.characterId ?? ch?.id ?? null;
      const nextId = incomingId != null ? String(incomingId) : liveCharId;
      if (nextId && ch?.name) charIdByName.set(String(ch.name), nextId);
      const charChanged = liveCharId && nextId && String(liveCharId) !== String(nextId);
      if (msg.snapshot.character && typeof msg.snapshot.character === "object") {
        let nextSnap = msg.snapshot;
        if (!charChanged && liveSnapshot && nextSnap.stats === undefined && liveSnapshot.stats !== undefined) {
          nextSnap = { ...nextSnap, stats: liveSnapshot.stats };
        }
        liveSnapshot = nextSnap;
      } else if (liveSnapshot && !charChanged) {
        liveSnapshot = { ...liveSnapshot, ...msg.snapshot };
      }
      if (nextId) liveCharId = nextId;
      if (charChanged) {
        statDraftAdds = {};
        confirmArmed = false;
        statusNotice = null;
      }
      if (findCharacterContainer()) scheduleEnhance();
    }
  });

  try {
    window.postMessage({ source: "ro-vault-ctx-req", type: "sync" }, window.location.origin);
  } catch {}

  const HIDE_GROUP_LEGENDS = new Set(["基本屬性", "能力值", "詳細能力值", "職業與經驗"]);

  function findCharacterContainer() {
    const strBtn = document.querySelector('button[aria-label="STR +1"]');
    let group = strBtn ? strBtn.closest(".xp-group") : null;
    if (!group) {
      for (const g of document.querySelectorAll(".xp-group")) {
        if (g.dataset.pqChar) continue;
        const leg = g.querySelector(":scope > .legend")?.textContent?.trim() || "";
        if (leg === "裝備欄" || leg === "基本屬性" || leg === "詳細能力值") {
          group = g;
          break;
        }
      }
    }
    const grid = group?.parentElement;
    if (!group || !grid || !grid.classList.contains("grid")) return null;

    // Collect sibling groups to classify Equipment, Appearance, and redundant native panels
    const groups = [...grid.querySelectorAll(":scope > .xp-group:not([data-pq-char])")];
    let equipGroup = null;
    let lookGroup = null;
    const hideGroups = [];
    const extraLeftGroups = [];

    for (const g of groups) {
      const leg = g.querySelector(":scope > .legend")?.textContent?.trim() || "";
      if (leg === "裝備欄" || leg === "裝備") {
        equipGroup = g;
      } else if (leg === "形象") {
        lookGroup = g;
      } else if (HIDE_GROUP_LEGENDS.has(leg)) {
        hideGroups.push(g);
      } else {
        extraLeftGroups.push(g);
      }
    }

    // Detect UI2 SectionNav for Character page (裝備與屬性 / 詳細能力值 / 形象)
    let sectionNav = null;
    let statsTabBtn = null;
    let lookTabBtn = null;
    const nav = grid.closest(".flex")?.querySelector(':scope > nav[aria-label="設定分類"]')
      || document.querySelector('nav[aria-label="設定分類"]');
    if (nav) {
      const navBtns = [...nav.querySelectorAll("button")];
      const hasEquipTab = navBtns.some((b) => b.textContent.trim().startsWith("裝備與屬性"));
      const statsBtn = navBtns.find((b) => b.textContent.trim().startsWith("詳細能力值"));
      const lookBtn = navBtns.find((b) => b.textContent.trim().startsWith("形象"));
      if (hasEquipTab && statsBtn && lookBtn) {
        sectionNav = nav;
        statsTabBtn = statsBtn;
        lookTabBtn = lookBtn;
      }
    }

    // Extract Guild name from native StatusWindow before hiding it
    let guildName = "";
    const statusBox = strBtn ? strBtn.closest(".xp-sunken") : null;
    if (statusBox) {
      for (const row of statusBox.querySelectorAll("div")) {
        const spans = row.querySelectorAll(":scope > span");
        if (spans.length === 2 && spans[0].textContent.trim() === "Guild") {
          const val = spans[1].textContent.trim();
          if (val && val !== "—") guildName = val;
          break;
        }
      }
    }

    return {
      grid,
      primaryGroup: equipGroup || group,
      equipGroup,
      lookGroup,
      hideGroups,
      extraLeftGroups,
      statusBox,
      sectionNav,
      statsTabBtn,
      lookTabBtn,
      guildName,
      isEquipWindow: Boolean(equipGroup),
    };
  }

  function applyCharacterDomMerge(info) {
    const { grid, equipGroup, lookGroup, hideGroups, extraLeftGroups, statusBox, statsTabBtn } = info;
    grid.classList.add("pq-char-grid");

    // 1. Hide redundant native panels (屬性數值 / 基本屬性 / 詳細能力值 / 職業與經驗) via CSS only (React-safe)
    for (const g of hideGroups) {
      g.classList.add("pq-char-hide-native");
    }
    if (statsTabBtn) {
      statsTabBtn.classList.add("pq-char-hide-native");
    }
    if (equipGroup && statusBox && equipGroup.contains(statusBox)) {
      statusBox.classList.add("pq-char-hide-native");
      const growthBar = equipGroup.querySelector('[aria-label="屬性點預覽"]');
      if (growthBar) growthBar.classList.add("pq-char-hide-native");
      for (const p of equipGroup.querySelectorAll("p")) {
        if (p.textContent.includes("屬性的 ▲")) p.classList.add("pq-char-hide-native");
      }
    }

    // 2. Mark Equipment & Appearance groups for unified Left Column placement
    if (equipGroup) {
      equipGroup.classList.add("pq-char-primary-equip");
      equipGroup.classList.toggle("pq-char-has-merged-look", Boolean(lookGroup));
    }
    if (lookGroup) {
      lookGroup.classList.add("pq-char-look-group");
    }
    for (const g of extraLeftGroups) {
      g.classList.add("pq-char-left-extra");
    }
  }

  async function runLookToggleCommand(command, label) {
    try {
      const charId = await resolveActiveCharId();
      if (!charId) return;
      const res = await sendCharacterCommand(charId, command);
      if (!res.ok) {
        statusNotice = { tone: "error", text: `${label}失敗：${res.error || "未知錯誤"}` };
      } else {
        if (!res.snapshot?.character) {
          try { await fetchFreshSnapshot(charId); } catch {}
        }
        statusNotice = { tone: "ok", text: `✓ 已更新「${label}」` };
      }
      void enhanceCharacterPage(true);
    } catch {}
  }

  function renderInlineLookMerge(info) {
    const { equipGroup, lookGroup, lookTabBtn } = info;
    if (!equipGroup) return;
    let box = equipGroup.querySelector(':scope > .pq-char-inline-look[data-pq-char="look"]');
    // If native AppearanceEditor (<Group title="形象">) is already mounted right in this grid (Classic),
    // merge via CSS instead of duplicating controls.
    if (lookGroup || !liveSnapshot?.character) {
      if (box) box.remove();
      return;
    }

    if (!box) {
      box = document.createElement("div");
      box.className = "xp-sunken pq-char-inline-look";
      box.dataset.pqChar = "look";
      equipGroup.append(box);
    }

    const s = liveSnapshot;
    const c = s.character;
    const app = s.appearance || { sex: "m", hair: 1, hairColor: 0 };
    const sig = JSON.stringify([
      app.sex, app.hair, app.hairColor, Boolean(s.appearanceLocked),
      Boolean(s.showLevel), Boolean(s.hideCostume), Boolean(s.gmHideCostume),
      Boolean(s.hideFalcon), Boolean(c.riding), Boolean(c.falcon), Boolean(lookTabBtn),
    ]);
    if (box.dataset.pqLookSig === sig && box.firstElementChild) return;
    box.dataset.pqLookSig = sig;
    box.replaceChildren();

    const head = document.createElement("div");
    head.className = "pq-char-look-head";
    const title = document.createElement("strong");
    title.textContent = "形象與顯示設定";
    const meta = document.createElement("span");
    meta.className = "pq-char-look-meta";
    meta.textContent = `${app.sex === "f" ? "女" : "男"} · 髮型 ${app.hair} · 髮色 ${(Number(app.hairColor) || 0) + 1}`;
    head.append(title, meta);
    if (lookTabBtn) {
      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "xp-btn small pq-char-look-more";
      moreBtn.textContent = "髮型券・稱號・改名 →";
      moreBtn.addEventListener("click", () => lookTabBtn.click());
      head.append(moreBtn);
    }
    box.append(head);

    const checks = document.createElement("div");
    checks.className = "pq-char-look-checks";
    const addCheck = (checked, disabled, text, onChange) => {
      const lbl = document.createElement("label");
      lbl.className = `pq-char-look-check${disabled ? " is-disabled" : ""}`;
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = checked;
      cb.disabled = disabled;
      cb.addEventListener("change", () => onChange(cb.checked));
      lbl.append(cb, document.createTextNode(text));
      checks.append(lbl);
    };

    addCheck(s.showLevel === true, false, "查看形象時顯示等級", (v) => {
      void runLookToggleCommand({ type: "setShowLevel", show: v }, "顯示等級");
    });
    addCheck(s.hideCostume === true, s.gmHideCostume === true, "對外隱藏時裝", (v) => {
      void runLookToggleCommand({ type: "setHideCostume", hide: v }, "隱藏時裝");
    });
    if (c.falcon || s.hideFalcon) {
      addCheck(s.hideFalcon === true, false, "形象不顯示獵鷹", (v) => {
        void runLookToggleCommand({ type: "setHideFalcon", hide: v }, "隱藏獵鷹");
      });
    }
    box.append(checks);

    if (c.riding || c.falcon) {
      const mountRow = document.createElement("div");
      mountRow.className = "pq-char-look-mounts";
      if (c.riding) {
        const sp = document.createElement("span");
        sp.className = "pq-char-chip is-buff";
        sp.textContent = "大嘴鳥：騎乘中";
        mountRow.append(sp);
      }
      if (c.falcon) {
        const sp = document.createElement("span");
        sp.className = "pq-char-chip is-buff";
        sp.textContent = "獵鷹：攜帶中";
        mountRow.append(sp);
      }
      box.append(mountRow);
    }
  }

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  function buildRadarSvgElement(model) {
    const svg = svgEl("svg", {
      viewBox: "0 0 220 208",
      class: "pq-char-radar-svg",
      role: "img",
      "aria-label": "六維屬性雷達圖",
    });

    for (const ringPts of model.rings) {
      svg.append(svgEl("polygon", { points: ringPts, class: "pq-radar-ring" }));
    }
    for (const ax of model.axes) {
      svg.append(svgEl("line", { x1: model.cx, y1: model.cy, x2: ax.x2, y2: ax.y2, class: "pq-radar-axis" }));
    }

    svg.append(svgEl("polygon", { points: model.totalPolygon, class: "pq-radar-poly-total" }));
    svg.append(svgEl("polygon", { points: model.basePolygon, class: "pq-radar-poly-base" }));
    if (model.previewPolygon) {
      svg.append(svgEl("polygon", { points: model.previewPolygon, class: "pq-radar-poly-preview" }));
    }

    for (const ax of model.axes) {
      const g = svgEl("g");
      const nameTxt = svgEl("text", {
        x: ax.lx,
        y: ax.ly - 4,
        "text-anchor": "middle",
        class: "pq-radar-lbl-name",
      });
      nameTxt.textContent = ax.label;
      const valTxt = svgEl("text", {
        x: ax.lx,
        y: ax.ly + 8,
        "text-anchor": "middle",
        class: "pq-radar-lbl-val",
      });
      valTxt.textContent = ax.valueText;
      g.append(nameTxt, valTxt);
      svg.append(g);
    }

    return svg;
  }

  function buildProgressBar(label, valueText, pct, tone = "blue", subText = "") {
    const wrap = document.createElement("div");
    wrap.className = "pq-char-bar-item";
    const head = document.createElement("div");
    head.className = "pq-char-bar-head";
    const lbl = document.createElement("span");
    lbl.className = "pq-char-bar-lbl";
    lbl.textContent = label;
    const val = document.createElement("span");
    val.className = "pq-char-bar-val";
    val.textContent = valueText;
    head.append(lbl, val);

    const track = document.createElement("div");
    track.className = "pq-char-bar-track";
    const fill = document.createElement("div");
    fill.className = `pq-char-bar-fill is-${tone}`;
    fill.style.width = `${Math.max(0, Math.min(100, Number(pct) || 0))}%`;
    track.append(fill);

    wrap.append(head, track);
    if (subText) {
      const sub = document.createElement("div");
      sub.className = "pq-char-bar-sub";
      sub.textContent = subText;
      wrap.append(sub);
    }
    return wrap;
  }

  async function commitStatDraft() {
    if (committing || !liveSnapshot?.character) return;
    const baseStats = liveSnapshot.character.stats || {};
    const basePoints = liveSnapshot.character.statPoints || 0;
    const applied = applyStatDraft(baseStats, basePoints, statDraftAdds);
    if (applied.totalAdded <= 0) return;

    if (!confirmArmed) {
      confirmArmed = true;
      statusNotice = {
        tone: "warn",
        text: `請再次點擊「確認分配」送出（消耗 ${applied.spentPoints} 點，分配後須重置師才能重配）`,
      };
      void enhanceCharacterPage(true);
      return;
    }

    committing = true;
    confirmArmed = false;
    statusNotice = { tone: "busy", text: `正在分配 ${applied.totalAdded} 點素質…` };
    await enhanceCharacterPage(true);

    try {
      const charId = await resolveActiveCharId();
      if (!charId) throw new Error("無法確認目前角色 ID");
      const freshSnap = await fetchFreshSnapshot(charId);
      const freshApplied = applyStatDraft(freshSnap.character.stats, freshSnap.character.statPoints, statDraftAdds);
      if (freshApplied.totalAdded <= 0) {
        statDraftAdds = {};
        statusNotice = { tone: "error", text: "目前剩餘屬性點不足，已取消預覽" };
        return;
      }

      const res = await sendCharacterCommand(charId, { type: "allocateStats", stats: freshApplied.added });
      if (!res.ok) throw new Error(res.error || "分配失敗");
      if (!res.snapshot?.character) {
        try { await fetchFreshSnapshot(charId); } catch {}
      }

      statDraftAdds = {};
      const parts = STAT_KEYS
        .filter((k) => freshApplied.added[k] > 0)
        .map((k) => `${STAT_META[k].label} +${freshApplied.added[k]}`);
      statusNotice = {
        tone: "ok",
        text: `✓ 已分配 ${parts.join("、")}（消耗 ${freshApplied.spentPoints} 點）`,
      };
    } catch (err) {
      statusNotice = { tone: "error", text: `分配失敗：${err?.message || String(err)}` };
    } finally {
      committing = false;
      await enhanceCharacterPage(true);
    }
  }

  function syncGridWidthClass(grid) {
    if (!grid || !grid.isConnected) return;
    const w = grid.clientWidth || grid.getBoundingClientRect?.().width || 0;
    grid.classList.toggle("is-wide", w >= 960);
  }

  function observeGridWidth(grid) {
    syncGridWidthClass(grid);
    if (observedGrid === grid) return;
    if (gridResizeObserver) {
      try { gridResizeObserver.disconnect(); } catch {}
      gridResizeObserver = null;
    }
    observedGrid = grid;
    if (typeof ResizeObserver === "function") {
      gridResizeObserver = new ResizeObserver(() => syncGridWidthClass(grid));
      gridResizeObserver.observe(grid);
    }
  }

  function renderCharacterDashboard(info) {
    const { grid, primaryGroup, equipGroup, lookGroup, guildName } = info;
    applyCharacterDomMerge(info);
    observeGridWidth(grid);
    renderInlineLookMerge(info);

    let panel = grid.querySelector(':scope > .pq-char-panel[data-pq-char="panel"]');
    if (!panel) {
      panel = document.createElement("div");
      panel.className = "xp-group pq-char-panel";
      panel.dataset.pqChar = "panel";
      const anchor = equipGroup || primaryGroup;
      anchor.insertAdjacentElement("afterend", panel);
    }
    grid.classList.toggle("pq-char-only-dashboard", !equipGroup && !lookGroup);

    if (!liveSnapshot?.character) {
      const waitSig = "loading";
      if (panel.dataset.pqCharSig === waitSig) return;
      panel.dataset.pqCharSig = waitSig;
      panel.replaceChildren();
      const leg = document.createElement("span");
      leg.className = "legend";
      leg.textContent = "角色儀表板・六維圖・快速配點";
      const muted = document.createElement("div");
      muted.className = "pq-char-muted";
      muted.textContent = "讀取角色詳細資料中…";
      panel.append(leg, muted);
      return;
    }

    const c = liveSnapshot.character;
    const d = liveSnapshot.derived || {};
    const curKey = `${liveCharId || ""}:${c.name || ""}:${c.job || ""}`;
    if (draftCharKey !== curKey) {
      draftCharKey = curKey;
      statDraftAdds = {};
      confirmArmed = false;
      statusNotice = null;
    }

    const applied = applyStatDraft(c.stats || {}, c.statPoints || 0, statDraftAdds);
    const details = summarizeCharacterDetails(liveSnapshot, catalogsCache || {});
    const radarModel = buildRadarChartModel(c.stats || {}, d.bonus || {}, applied.totalAdded > 0 ? applied.stats : null);

    const sig = JSON.stringify([
      curKey,
      c.baseLv, c.jobLv, c.baseExp, c.jobExp, c.hp, c.sp, c.zeny, c.statPoints, c.skillPoints,
      c.stats, d.bonus, d.maxHp, d.maxSp, d.statusAtk, d.weaponAtk, d.atkBonus, d.refineAtk,
      d.matkMin, d.matkMax, d.hardDef, d.hardDefShown, d.vitDef, d.hardMdef, d.softMdef,
      d.hit, d.flee, d.perfectDodge, d.crit, d.aspd, d.attackIntervalMs, d.weightMax,
      details?.bagWeight, details?.cartWeight, details?.buffs?.length, details?.ailments?.length,
      applied.added, confirmArmed, committing, statusNotice,
    ]);
    if (panel.dataset.pqCharSig === sig && panel.firstElementChild) return;
    panel.dataset.pqCharSig = sig;
    panel.replaceChildren();

    // Legend header
    const legend = document.createElement("span");
    legend.className = "legend pq-char-legend";
    const legTitle = document.createElement("span");
    legTitle.textContent = "角色儀表板・六維圖・快速配點";
    const legMeta = document.createElement("span");
    legMeta.className = "pq-char-legend-meta";
    legMeta.textContent = `${details.jobName} · ${details.rebirthText} · Lv.${details.baseLv}/${details.jobLv} · ${details.zeny.toLocaleString()} Z`;
    legend.append(legTitle, legMeta);
    panel.append(legend);

    const body = document.createElement("div");
    body.className = "pq-char-body";

    // ── Section 1: 6-Stat Radar Chart + Core Vital/EXP/Weight Bars ─────────
    const topGrid = document.createElement("div");
    topGrid.className = "pq-char-top-grid";

    const radarBox = document.createElement("div");
    radarBox.className = "xp-sunken pq-char-radar-box";
    radarBox.append(buildRadarSvgElement(radarModel));
    const radarLegend = document.createElement("div");
    radarLegend.className = "pq-char-radar-legend";
    radarLegend.innerHTML =
      '<span class="pq-rl-item"><i class="pq-rl-dot is-base"></i>基礎</span>'
      + '<span class="pq-rl-item"><i class="pq-rl-dot is-total"></i>含加成</span>'
      + (radarModel.previewPolygon ? '<span class="pq-rl-item"><i class="pq-rl-dot is-preview"></i>預覽</span>' : "");
    radarBox.append(radarLegend);

    const vitalsBox = document.createElement("div");
    vitalsBox.className = "xp-sunken pq-char-vitals-box";
    vitalsBox.append(
      buildProgressBar(
        "HP",
        `${details.hp.toLocaleString()} / ${details.maxHp.toLocaleString()} (${details.hpPct}%)`,
        details.hpPct,
        "hp",
        `自然回復 ${details.hpRegen} / 6s（坐 3s）`
      ),
      buildProgressBar(
        "SP",
        `${details.sp.toLocaleString()} / ${details.maxSp.toLocaleString()} (${details.spPct}%)`,
        details.spPct,
        "sp",
        `自然回復 ${details.spRegen} / 8s（坐 4s）`
      ),
      buildProgressBar(
        "負重",
        `${details.bagWeight.toLocaleString()} / ${details.weightMax.toLocaleString()} (${details.weightPct}%)`,
        details.weightPct,
        details.weightState === "danger" ? "danger" : details.weightState === "warn" ? "warn" : "weight",
        details.weightState === "danger"
          ? "⚠ ≥90% 無法攻擊與回血"
          : details.weightState === "warn"
            ? `⚠ ≥50% 停止自然回復 · 餘 ${details.weightRemain.toLocaleString()}`
            : `可再攜帶 ${details.weightRemain.toLocaleString()} 重${details.cartWeight != null ? ` · 手推車 ${details.cartWeight.toLocaleString()}/8,000` : ""}`
      ),
      buildProgressBar(
        `Base Lv.${details.baseLv}`,
        details.baseExpNext ? `${details.baseExpPct}%` : "MAX",
        details.baseExpPct,
        "exp",
        details.baseExpNext
          ? `${details.baseExp.toLocaleString()} / ${details.baseExpNext.toLocaleString()}（差 ${(details.baseExpNext - details.baseExp).toLocaleString()}）`
          : "已達 Base 上限"
      ),
      buildProgressBar(
        `Job Lv.${details.jobLv}`,
        details.jobExpNext ? `${details.jobExpPct}%` : "MAX",
        details.jobExpPct,
        "job",
        details.jobExpNext
          ? `${details.jobExp.toLocaleString()} / ${details.jobExpNext.toLocaleString()}（差 ${(details.jobExpNext - details.jobExp).toLocaleString()}）`
          : "已達 Job 上限"
      )
    );

    topGrid.append(radarBox, vitalsBox);
    body.append(topGrid);

    // ── Section 2: Quick Batch Stat Point Allocator ────────────────────────
    const allocBox = document.createElement("div");
    allocBox.className = "xp-sunken pq-char-alloc-box";

    const allocHead = document.createElement("div");
    allocHead.className = "pq-char-alloc-head";
    const allocTitle = document.createElement("strong");
    allocTitle.textContent = "快速點數設定";
    const ptsBadge = document.createElement("span");
    ptsBadge.className = `pq-char-pts-pill${applied.remainingPoints > 0 ? " has-pts" : ""}`;
    ptsBadge.textContent = applied.spentPoints > 0
      ? `剩餘 ${applied.remainingPoints} 點（預覽用 ${applied.spentPoints}）`
      : `剩餘屬性點：${applied.remainingPoints}`;
    allocHead.append(allocTitle, ptsBadge);
    allocBox.append(allocHead);

    const rowsWrap = document.createElement("div");
    rowsWrap.className = "pq-char-stat-rows";

    const updateDraft = (nextDraft) => {
      statDraftAdds = nextDraft;
      confirmArmed = false;
      statusNotice = null;
      void enhanceCharacterPage(true);
    };

    for (const k of STAT_KEYS) {
      const meta = STAT_META[k];
      const baseVal = Math.max(1, Math.min(MAX_STAT, Math.floor(Number(c.stats?.[k]) || 1)));
      const curVal = applied.stats[k];
      const addVal = applied.added[k] || 0;
      const bonusVal = Math.floor(Number(d.bonus?.[k]) || 0);
      const nextCost = curVal < MAX_STAT ? statRaiseCost(curVal) : 0;
      const canAdd = curVal < MAX_STAT && applied.remainingPoints >= nextCost;
      const canSub = addVal > 0;

      const row = document.createElement("div");
      row.className = `pq-char-stat-row${addVal > 0 ? " is-changed" : ""}`;
      row.title = meta.hint;
      row.dataset.statKey = k;

      const nameEl = document.createElement("span");
      nameEl.className = "pq-char-stat-name";
      nameEl.textContent = meta.label;

      const valWrap = document.createElement("div");
      valWrap.className = "pq-char-stat-val-wrap";
      const targetInput = document.createElement("input");
      targetInput.type = "number";
      targetInput.min = String(baseVal);
      targetInput.max = String(MAX_STAT);
      targetInput.className = "xp-input pq-char-stat-input";
      targetInput.value = String(curVal);
      targetInput.disabled = committing || (baseVal >= MAX_STAT && addVal === 0);
      targetInput.setAttribute("aria-label", `${meta.label} 目標點數`);
      targetInput.addEventListener("change", () => {
        const next = setTargetStatDraft(c.stats || {}, c.statPoints || 0, statDraftAdds, k, Number(targetInput.value));
        updateDraft(next);
      });
      valWrap.append(targetInput);

      if (bonusVal !== 0) {
        const bonEl = document.createElement("span");
        bonEl.className = `pq-char-stat-bonus ${bonusVal > 0 ? "is-pos" : "is-neg"}`;
        bonEl.textContent = `${bonusVal > 0 ? "+" : ""}${bonusVal}`;
        valWrap.append(bonEl);
      }
      if (addVal > 0) {
        const addTag = document.createElement("span");
        addTag.className = "pq-char-stat-add";
        addTag.textContent = `(+${addVal})`;
        valWrap.append(addTag);
      }

      const btns = document.createElement("div");
      btns.className = "pq-char-stat-btns";
      const mkBtn = (text, disabled, onClick, extraCls = "") => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `xp-btn small pq-char-qbtn${extraCls ? ` ${extraCls}` : ""}`;
        b.textContent = text;
        b.disabled = committing || disabled;
        b.addEventListener("click", onClick);
        return b;
      };
      btns.append(
        mkBtn("−10", !canSub, () => updateDraft(stepStatDraft(c.stats || {}, c.statPoints || 0, statDraftAdds, k, -10))),
        mkBtn("−1", !canSub, () => updateDraft(stepStatDraft(c.stats || {}, c.statPoints || 0, statDraftAdds, k, -1))),
        mkBtn("+1", !canAdd, () => updateDraft(stepStatDraft(c.stats || {}, c.statPoints || 0, statDraftAdds, k, 1))),
        mkBtn("+10", !canAdd, () => updateDraft(stepStatDraft(c.stats || {}, c.statPoints || 0, statDraftAdds, k, 10))),
        mkBtn("滿", !canAdd, () => updateDraft(stepStatDraft(c.stats || {}, c.statPoints || 0, statDraftAdds, k, Infinity)), "is-max")
      );

      const costEl = document.createElement("span");
      costEl.className = "pq-char-stat-cost";
      costEl.textContent = curVal >= MAX_STAT ? "MAX" : `需 ${nextCost}`;

      row.append(nameEl, valWrap, btns, costEl);
      rowsWrap.append(row);
    }
    allocBox.append(rowsWrap);

    if (applied.totalAdded > 0 || statusNotice?.text) {
      const foot = document.createElement("div");
      foot.className = "pq-char-alloc-foot";

      if (applied.totalAdded > 0) {
        const commitBtn = document.createElement("button");
        commitBtn.type = "button";
        commitBtn.className = `xp-btn small pq-char-commit-btn${confirmArmed ? " is-confirm" : ""}`;
        commitBtn.disabled = committing;
        commitBtn.textContent = committing
          ? "分配中…"
          : confirmArmed
            ? `確認分配（消耗 ${applied.spentPoints} 點）`
            : `套用分配（+${applied.totalAdded}，耗 ${applied.spentPoints} 點）`;
        commitBtn.addEventListener("click", () => { void commitStatDraft(); });

        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "xp-btn small";
        resetBtn.disabled = committing;
        resetBtn.textContent = "重設預覽";
        resetBtn.addEventListener("click", () => updateDraft({}));

        foot.append(commitBtn, resetBtn);
      }
      if (statusNotice?.text) {
        const note = document.createElement("div");
        note.className = `pq-char-notice is-${statusNotice.tone || "ok"}`;
        note.textContent = statusNotice.text;
        foot.append(note);
      }
      allocBox.append(foot);
    }
    body.append(allocBox);

    // ── Section 3: Extended Character Combat & Status Details ──────────────
    const detBox = document.createElement("div");
    detBox.className = "xp-sunken pq-char-details-box";

    const detHead = document.createElement("div");
    detHead.className = "pq-char-det-head";
    const detTitle = document.createElement("strong");
    detTitle.textContent = "更多角色細節";
    const detSub = document.createElement("span");
    detSub.className = "pq-char-det-sub";
    detSub.textContent = `${details.weaponTypeLabel} · 攻屬 ${details.attackElementLabel} ／ 防屬 ${details.defElementLabel}`;
    detHead.append(detTitle, detSub);
    detBox.append(detHead);

    const kvGrid = document.createElement("div");
    kvGrid.className = "pq-char-kv-grid";
    const addKv = (k, v, hint = "") => {
      const cell = document.createElement("div");
      cell.className = "pq-char-kv";
      if (hint) cell.title = hint;
      const ks = document.createElement("span");
      ks.className = "pq-char-kv-k";
      ks.textContent = k;
      const vs = document.createElement("strong");
      vs.className = "pq-char-kv-v";
      vs.textContent = v;
      cell.append(ks, vs);
      kvGrid.append(cell);
    };

    addKv("ATK（拆解）", details.atkDisplay, details.atkBreakdown);
    addKv("MATK", details.matkDisplay);
    addKv("精確 ASPD", `${details.aspdExact}（${details.attacksPerSec}/秒）`, `攻擊間隔 ${details.intervalSec} 秒`);
    addKv("HIT ／ CRIT", `${details.hit} ／ ${details.crit}`);
    addKv("FLEE ／ 完迴", `${details.flee} ＋ ${details.perfectDodge}`);
    addKv("DEF（實際減傷）", `${details.defDisplay}（實 ${details.defActual}%）`, "防具精煉每級顯示 +1、實際減傷每級 0.7%");
    addKv("MDEF", details.mdefDisplay);
    addKv("射程 ／ 移速", `${details.attackRange != null ? `${details.attackRange} 格` : "近戰"} ／ ${details.moveSpeedMs}ms`);
    addKv("技能點 ／ 套裝", `餘 ${details.skillPoints} 點 ／ ${details.activeComboCount} 套生效`);
    if (details.rates) {
      addKv("倍率 ／ 負重券", `經×${details.rates.exp} 寶×${details.rates.drop}${details.gymPass > 0 ? ` · 券Lv.${details.gymPass}` : ""}`);
    }
    if (guildName) {
      addKv("公會", guildName);
    }
    detBox.append(kvGrid);

    const atkNote = document.createElement("div");
    atkNote.className = "pq-char-atk-note";
    atkNote.textContent = `ATK 明細：${details.atkBreakdown}`;
    detBox.append(atkNote);

    if (details.bonusPills.length) {
      const pillsRow = document.createElement("div");
      pillsRow.className = "pq-char-pill-row";
      for (const txt of details.bonusPills) {
        const sp = document.createElement("span");
        sp.className = "pq-char-chip is-bonus";
        sp.textContent = txt;
        pillsRow.append(sp);
      }
      detBox.append(pillsRow);
    }

    if (details.buffs.length || details.ailments.length) {
      const statusRow = document.createElement("div");
      statusRow.className = "pq-char-pill-row";
      for (const al of details.ailments) {
        const sp = document.createElement("span");
        sp.className = "pq-char-chip is-ailment";
        sp.textContent = `⚠ ${al}`;
        statusRow.append(sp);
      }
      for (const bf of details.buffs.slice(0, 10)) {
        const sp = document.createElement("span");
        sp.className = "pq-char-chip is-buff";
        sp.textContent = `${bf.name}${bf.remText ? ` ${bf.remText}` : ""}`;
        statusRow.append(sp);
      }
      if (details.buffs.length > 10) {
        const more = document.createElement("span");
        more.className = "pq-char-chip";
        more.textContent = `+${details.buffs.length - 10} 個 Buff`;
        statusRow.append(more);
      }
      detBox.append(statusRow);
    }

    body.append(detBox);
    panel.append(body);
  }

  let observer = null;

  function applyCharacterEnhanceSync(freshInfo, force = false) {
    if (!freshInfo) return;
    enhancing = true;
    try {
      if (!force && Object.keys(statDraftAdds).length > 0) {
        const existing = freshInfo.grid.querySelector(':scope > .pq-char-panel[data-pq-char="panel"]');
        if (existing) {
          applyCharacterDomMerge(freshInfo);
          return;
        }
      }
      renderCharacterDashboard(freshInfo);
    } finally {
      if (observer) observer.takeRecords();
      enhancing = false;
    }
  }

  function enhanceCharacterPage(force = false, initialInfo = null) {
    if (enhancing) return;
    const info = initialInfo || findCharacterContainer();
    if (!info) return;

    if (!liveSnapshot?.character || !liveCharId) void ensureFallbackSnapshot();

    // Render synchronously before paint so native stat/job cards never flash!
    applyCharacterEnhanceSync(info, force);

    // If catalogs were not loaded yet, refresh once they resolve so dynamic labels fill in cleanly.
    if (!catalogsCache) {
      void ensureCatalogs().then(() => {
        const freshInfo = findCharacterContainer();
        if (freshInfo && !enhancing && !committing) applyCharacterEnhanceSync(freshInfo, force);
      });
    }
  }

  function scheduleEnhance(immediate = false) {
    if (enhancing || committing) return;
    if (immediate) {
      if (scheduleTimer) {
        window.clearTimeout(scheduleTimer);
        scheduleTimer = 0;
      }
      enhanceCharacterPage(false);
      return;
    }
    if (scheduleTimer) return;
    scheduleTimer = window.setTimeout(() => {
      scheduleTimer = 0;
      enhanceCharacterPage(false);
    }, 16);
  }

  observer = new MutationObserver((mutations) => {
    if (enhancing || committing) return;
    const info = findCharacterContainer();
    if (!info) return;
    const existing = info.grid.querySelector(':scope > .pq-char-panel[data-pq-char="panel"]');
    if (!existing) {
      enhanceCharacterPage(false, info);
      return;
    }
    for (const m of mutations) {
      const t = m.target;
      if (!t || t.nodeType !== 1) continue;
      if (t.closest?.('[data-pq-char], [data-pq-bag-cfg], [data-pq-pet], [data-pq-sk], #pq-ctx-menu, #pq-ctx-toast')) continue;
      if (m.type === "childList") {
        const nodes = [...m.addedNodes, ...m.removedNodes];
        if (nodes.length > 0 && nodes.every((n) => n.nodeType === 1 && n.hasAttribute?.("data-pq-char"))) continue;
      }
      if (info.grid.contains(t)) {
        enhanceCharacterPage(false, info);
        return;
      }
    }
  });

  observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true,
    characterData: false,
  });

  // Preload catalogs eagerly at page load so entering the character panel is 100% synchronous & zero-flash.
  void ensureCatalogs();
  if (findCharacterContainer()) {
    enhanceCharacterPage(false);
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
