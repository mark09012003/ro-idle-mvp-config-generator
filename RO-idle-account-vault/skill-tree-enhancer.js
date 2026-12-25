(function (root) {
  const TIER_PREFIXES = ["初學", "一轉", "二轉", "三轉"];
  const VIEW_MODE_STORAGE_KEY = "pq_sk_view_mode_v2";

  function parseSkillLevelText(text) {
    const m = String(text || "").match(/Lv\s*(\d+)\s*\/\s*(\d+)/i);
    if (!m) return null;
    return { current: Number(m[1]), max: Number(m[2]) };
  }

  function formatTierLabel(jobObj, tierIdx) {
    if (!jobObj) return "";
    const name = String(jobObj.name || jobObj.id || "");
    if (jobObj.id === "novice" || jobObj.id === "novice_high") {
      return `初學・${name}`;
    }
    const prefix = TIER_PREFIXES[tierIdx] || "";
    return prefix ? `${prefix}・${name}` : name;
  }

  function buildJobSkillGraph(skillTrees, skillLabels, jobId) {
    if (!skillTrees || typeof skillTrees !== "object" || !jobId || !skillTrees[jobId]) {
      return null;
    }
    const labels = skillLabels && typeof skillLabels === "object" ? skillLabels : {};
    const job = skillTrees[jobId];
    const chain = [];
    const seenJobIds = new Set();
    for (let cur = job; cur && !seenJobIds.has(cur.id); cur = cur.from ? skillTrees[cur.from] : null) {
      seenJobIds.add(cur.id);
      chain.unshift(cur);
    }

    const jobEntries = Array.isArray(job.entries) ? job.entries : [];
    const seenSkills = new Set();
    const tiers = [];
    for (let ti = 0; ti < chain.length; ti += 1) {
      const tierJob = chain[ti];
      const tierSkillIds = new Set((tierJob.entries || []).map((e) => e.id));
      const entries = jobEntries.filter((e) => (
        !seenSkills.has(e.id) && (tierJob.id === job.id || tierSkillIds.has(e.id))
      ));
      for (const e of entries) seenSkills.add(e.id);
      if (entries.length) {
        const tierIndex = tiers.length;
        tiers.push({
          tierIndex,
          jobId: tierJob.id,
          jobName: tierJob.name || tierJob.id,
          shortLabel: formatTierLabel(tierJob, tierIndex),
          entries,
        });
      }
    }

    const nodes = new Map();
    const orderIndex = new Map();
    let seq = 0;
    for (const tier of tiers) {
      for (const entry of tier.entries) {
        const id = String(entry.id);
        orderIndex.set(id, seq++);
        nodes.set(id, {
          id,
          name: String(labels[id] || id),
          maxLv: Number(entry.maxLv) || 1,
          questJobLv: entry.questJobLv != null ? Number(entry.questJobLv) : null,
          tierIndex: tier.tierIndex,
          tierJobId: tier.jobId,
          tierJobName: tier.jobName,
          tierShortLabel: tier.shortLabel,
          requires: entry.requires && typeof entry.requires === "object" ? { ...entry.requires } : {},
          prereqs: [],
          unlocks: [],
          ancestors: new Set(),
          descendants: new Set(),
        });
      }
    }

    for (const node of nodes.values()) {
      for (const [reqId, rawLv] of Object.entries(node.requires)) {
        const needLv = Math.max(1, Math.floor(Number(rawLv) || 0));
        const reqNode = nodes.get(reqId);
        if (!reqNode) continue;
        node.prereqs.push({
          id: reqNode.id,
          name: reqNode.name,
          needLv,
          tierIndex: reqNode.tierIndex,
          tierJobName: reqNode.tierJobName,
          tierShortLabel: reqNode.tierShortLabel,
        });
        reqNode.unlocks.push({
          id: node.id,
          name: node.name,
          needLv,
          maxLv: node.maxLv,
          tierIndex: node.tierIndex,
          tierJobName: node.tierJobName,
          tierShortLabel: node.tierShortLabel,
        });
      }
    }

    for (const node of nodes.values()) {
      node.prereqs.sort((a, b) => a.tierIndex - b.tierIndex || (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0));
      node.unlocks.sort((a, b) => a.tierIndex - b.tierIndex || (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0));
    }

    const collectAncestors = (id, acc = new Set()) => {
      const node = nodes.get(id);
      if (!node) return acc;
      for (const p of node.prereqs) {
        if (!acc.has(p.id)) {
          acc.add(p.id);
          collectAncestors(p.id, acc);
        }
      }
      return acc;
    };
    const collectDescendants = (id, acc = new Set()) => {
      const node = nodes.get(id);
      if (!node) return acc;
      for (const u of node.unlocks) {
        if (!acc.has(u.id)) {
          acc.add(u.id);
          collectDescendants(u.id, acc);
        }
      }
      return acc;
    };
    for (const node of nodes.values()) {
      node.ancestors = collectAncestors(node.id);
      node.descendants = collectDescendants(node.id);
    }

    return { jobId: job.id, jobName: job.name || job.id, tiers, nodes };
  }

  function cleanHeadingJobName(headingText) {
    return String(headingText || "").trim().replace(/技能$/, "").trim();
  }

  function cleanTabJobName(tabText) {
    return String(tabText || "")
      .replace(/（可學\s*\d+\s*）/g, "")
      .replace(/^(?:初學|一轉|二轉|三轉)・/, "")
      .trim();
  }

  function resolveJobIdFromDom(skillTrees, skillLabels, {
    snapshotJobId = "",
    headingText = "",
    tabTexts = [],
    rowSkillNames = [],
  } = {}) {
    if (!skillTrees || typeof skillTrees !== "object") return null;
    const targetHeading = cleanHeadingJobName(headingText);
    const cleanedTabs = (Array.isArray(tabTexts) ? tabTexts : []).map(cleanTabJobName).filter(Boolean);
    const rowSet = new Set((Array.isArray(rowSkillNames) ? rowSkillNames : []).map((s) => String(s || "").trim()).filter(Boolean));

    if (snapshotJobId && skillTrees[snapshotJobId]) {
      const g = buildJobSkillGraph(skillTrees, skillLabels, snapshotJobId);
      if (g) {
        const headingOk = !targetHeading || g.tiers.some((t) => t.jobName === targetHeading);
        const tabsOk = !cleanedTabs.length || cleanedTabs.length === g.tiers.length;
        if (headingOk && tabsOk) return snapshotJobId;
      }
    }

    let bestId = null;
    let bestScore = -1;
    for (const jid of Object.keys(skillTrees)) {
      const g = buildJobSkillGraph(skillTrees, skillLabels, jid);
      if (!g) continue;
      let score = 0;
      if (cleanedTabs.length) {
        if (g.tiers.length !== cleanedTabs.length) continue;
        let tabsMatch = true;
        for (let i = 0; i < cleanedTabs.length; i += 1) {
          if (g.tiers[i].jobName !== cleanedTabs[i]) {
            tabsMatch = false;
            break;
          }
        }
        if (!tabsMatch) continue;
        score += 100;
      } else if (targetHeading) {
        if (g.tiers.length === 1 && g.tiers[0].jobName === targetHeading) score += 80;
        else if (g.tiers.some((t) => t.jobName === targetHeading)) score += 30;
        else continue;
      }

      const matchingTier = g.tiers.find((t) => t.jobName === targetHeading) || g.tiers[g.tiers.length - 1];
      if (matchingTier && rowSet.size) {
        let hits = 0;
        for (const e of matchingTier.entries) {
          const nm = g.nodes.get(e.id)?.name;
          if (nm && rowSet.has(nm)) hits += 1;
        }
        score += hits * 10 - Math.abs(matchingTier.entries.length - rowSet.size);
      }
      if (snapshotJobId && jid === snapshotJobId) score += 50;
      if (score > bestScore) {
        bestScore = score;
        bestId = jid;
      }
    }
    return bestId;
  }

  function computeTierTreeLayout(tierEntries, graph) {
    const entries = Array.isArray(tierEntries) ? tierEntries : [];
    const inTabIds = new Set(entries.map((e) => e.id));
    const entryIndex = new Map(entries.map((e, idx) => [e.id, idx]));

    const memoDepth = new Map();
    const getDepth = (id, visiting = new Set()) => {
      if (memoDepth.has(id)) return memoDepth.get(id);
      if (visiting.has(id)) return 0;
      visiting.add(id);
      const node = graph?.nodes?.get(id);
      let maxParentDepth = -1;
      for (const p of node?.prereqs || []) {
        if (!inTabIds.has(p.id)) continue;
        const d = getDepth(p.id, visiting);
        if (d > maxParentDepth) maxParentDepth = d;
      }
      visiting.delete(id);
      const depth = maxParentDepth + 1;
      memoDepth.set(id, depth);
      return depth;
    };
    for (const e of entries) getDepth(e.id);

    const childrenByParent = new Map();
    const primaryParent = new Map();
    const roots = [];

    for (const e of entries) {
      const node = graph?.nodes?.get(e.id);
      const inTabPrereqs = (node?.prereqs || []).filter((p) => inTabIds.has(p.id));
      if (!inTabPrereqs.length) {
        roots.push(e.id);
      } else {
        inTabPrereqs.sort((a, b) => (
          (getDepth(b.id) - getDepth(a.id))
          || ((entryIndex.get(a.id) ?? 0) - (entryIndex.get(b.id) ?? 0))
        ));
        const chosen = inTabPrereqs[0];
        primaryParent.set(e.id, chosen);
        if (!childrenByParent.has(chosen.id)) childrenByParent.set(chosen.id, []);
        childrenByParent.get(chosen.id).push(e.id);
      }
    }

    const layout = new Map();
    let order = 0;
    const visited = new Set();

    const visit = (id, depth) => {
      if (visited.has(id)) return;
      visited.add(id);
      const parent = primaryParent.get(id) || null;
      const kids = childrenByParent.get(id) || [];
      layout.set(id, {
        id,
        order: order++,
        depth,
        parentId: parent ? parent.id : null,
        parentNeedLv: parent ? parent.needLv : 0,
        hasInTabChildren: kids.length > 0,
      });
      for (const kidId of kids) {
        visit(kidId, depth + 1);
      }
    };

    for (const rootId of roots) visit(rootId, 0);
    for (const e of entries) {
      if (!visited.has(e.id)) visit(e.id, 0);
    }

    return layout;
  }

  function evaluateSkillState(node, levels, remainingPoints, {
    skillDetails = null,
    jobLv = null,
    totalTiers = 1,
  } = {}) {
    if (!node) return { kind: "locked", reason: "", quest: false };
    const detail = skillDetails?.[node.id] || null;
    if (detail?.status === "disabled") {
      return { kind: "disabled", reason: detail.reason || "此技能已停用", quest: false };
    }
    if (detail?.status === "pending") {
      return { kind: "pending", reason: detail.reason || "此技能尚未開放", quest: false };
    }
    const curLv = Math.max(0, Math.floor(Number(levels?.[node.id]) || 0));
    if (curLv >= node.maxLv) {
      return { kind: "maxed", reason: "已達最高等級", quest: node.questJobLv != null };
    }
    const missing = (node.prereqs || []).filter((p) => (Number(levels?.[p.id]) || 0) < p.needLv);
    if (missing.length > 0) {
      return {
        kind: "locked",
        lockedBy: "prereq",
        missing,
        reason: `要先學 ${missing.map((p) => `${p.name} Lv ${p.needLv}`).join("、")}`,
        quest: node.questJobLv != null,
      };
    }
    if (node.questJobLv != null) {
      const isCurrentTopTier = node.tierIndex >= totalTiers - 1;
      if (isCurrentTopTier && typeof jobLv === "number" && Number.isFinite(jobLv) && jobLv < node.questJobLv) {
        return {
          kind: "locked",
          lockedBy: "quest_lv",
          reason: `任務技能：需 Job Lv ${node.questJobLv}（目前 ${jobLv}）`,
          quest: true,
        };
      }
      return { kind: "learnable", reason: "", quest: true };
    }
    if (typeof remainingPoints === "number" && Number.isFinite(remainingPoints) && remainingPoints <= 0) {
      return { kind: "locked", lockedBy: "points", reason: "剩餘技能點不足", quest: false };
    }
    return { kind: "learnable", reason: "", quest: false };
  }

  function simulateSkillPreview(graph, baseSkills, baseSkillPoints, previewList, opts = {}) {
    const levels = {};
    for (const [k, v] of Object.entries(baseSkills || {})) {
      levels[k] = Math.max(0, Math.floor(Number(v) || 0));
    }
    let remainingPoints = typeof baseSkillPoints === "number" && Number.isFinite(baseSkillPoints)
      ? Math.max(0, Math.floor(baseSkillPoints))
      : null;
    const validPreview = [];
    const addedBySkill = {};
    let spentPoints = 0;

    if (!graph) {
      return { levels, remainingPoints, validPreview, addedBySkill, spentPoints };
    }
    const totalTiers = graph.tiers.length;
    for (const sid of Array.isArray(previewList) ? previewList : []) {
      const node = graph.nodes.get(sid);
      if (!node) continue;
      const st = evaluateSkillState(node, levels, remainingPoints, { ...opts, totalTiers });
      if (st.kind !== "learnable") continue;
      levels[sid] = (levels[sid] || 0) + 1;
      addedBySkill[sid] = (addedBySkill[sid] || 0) + 1;
      validPreview.push(sid);
      if (!st.quest) {
        spentPoints += 1;
        if (remainingPoints != null) remainingPoints = Math.max(0, remainingPoints - 1);
      }
    }
    return { levels, remainingPoints, validPreview, addedBySkill, spentPoints };
  }

  function computeRequiredLevelsForTarget(graph, targetSkillId) {
    const needed = new Map();
    const target = graph?.nodes?.get(targetSkillId);
    if (!target) return needed;
    const visitReq = (skillId, minLv, stack = new Set()) => {
      if (stack.has(skillId)) return;
      const node = graph.nodes.get(skillId);
      if (!node) return;
      const prev = needed.get(skillId) || 0;
      const clamped = Math.min(node.maxLv, Math.max(prev, minLv));
      if (clamped <= prev && prev > 0) return;
      needed.set(skillId, clamped);
      stack.add(skillId);
      for (const p of node.prereqs) {
        visitReq(p.id, p.needLv, stack);
      }
      stack.delete(skillId);
    };
    for (const p of target.prereqs) {
      visitReq(p.id, p.needLv);
    }
    return needed;
  }

  function planPrereqSteps(graph, currentLevels, targetSkillId) {
    const target = graph?.nodes?.get(targetSkillId);
    if (!target) {
      return { ok: false, steps: [], totalCost: 0, blockedReason: "unknown_skill" };
    }
    const baseLevels = currentLevels && typeof currentLevels === "object" ? currentLevels : {};
    const needed = computeRequiredLevelsForTarget(graph, targetSkillId);

    const orderedIds = [];
    const visited = new Set();
    const topo = (id, stack = new Set()) => {
      if (visited.has(id) || stack.has(id)) return;
      stack.add(id);
      const node = graph.nodes.get(id);
      for (const p of node?.prereqs || []) {
        if (needed.has(p.id)) topo(p.id, stack);
      }
      stack.delete(id);
      visited.add(id);
      orderedIds.push(id);
    };
    const sortedNeededIds = [...needed.keys()].sort((a, b) => {
      const na = graph.nodes.get(a);
      const nb = graph.nodes.get(b);
      return (na?.tierIndex ?? 0) - (nb?.tierIndex ?? 0);
    });
    for (const id of sortedNeededIds) topo(id);

    const steps = [];
    let totalCost = 0;
    for (const id of orderedIds) {
      const node = graph.nodes.get(id);
      const reqLv = needed.get(id) || 0;
      const curLv = Math.max(0, Math.floor(Number(baseLevels[id]) || 0));
      if (curLv >= reqLv) continue;
      if (node.questJobLv != null) {
        return {
          ok: false,
          steps: [],
          totalCost: 0,
          blockedReason: `前置「${node.name}」為任務技能（需 Job Lv ${node.questJobLv}）`,
        };
      }
      const addLv = reqLv - curLv;
      totalCost += addLv;
      steps.push({
        id,
        name: node.name,
        fromLv: curLv,
        toLv: reqLv,
        addLv,
        tierIndex: node.tierIndex,
        tierJobName: node.tierJobName,
        tierShortLabel: node.tierShortLabel,
      });
    }

    return { ok: true, steps, totalCost, blockedReason: "" };
  }

  const exported = {
    parseSkillLevelText,
    formatTierLabel,
    buildJobSkillGraph,
    resolveJobIdFromDom,
    computeTierTreeLayout,
    evaluateSkillState,
    simulateSkillPreview,
    planPrereqSteps,
  };

  root.PQSkillTreeEnhancer = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }

  if (typeof document === "undefined" || typeof window === "undefined" || !root.chrome?.runtime?.getURL) {
    return;
  }
  if (!/^https:\/\/playpq\.com$/i.test(window.location.origin)) {
    return;
  }

  let skillTreesCache = null;
  let skillLabelsCache = null;
  let skillDetailsCache = null;
  let catalogLoading = null;
  let liveSnapshot = null;
  let snapshotFetchInflight = null;
  let currentGraph = null;
  let localPreviewList = [];
  let observedLevelsByChar = new Map();
  let pinnedSkillIds = new Set();
  let viewMode = "columns"; // "columns" (3-column tree board) | "native" (original tab list)
  let enhancing = false;
  let allocating = false;
  let scheduleTimer = 0;
  let tooltipEl = null;
  let hoveredSkillId = null;

  try {
    const savedMode = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    if (savedMode === "native") viewMode = "native";
  } catch {}

  function setViewMode(next) {
    viewMode = next === "native" ? "native" : "columns";
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, viewMode);
    } catch {}
    hideTooltip();
  }

  async function ensureCatalogs() {
    if (skillTreesCache && skillLabelsCache && skillDetailsCache) return true;
    if (catalogLoading) return catalogLoading;
    catalogLoading = (async () => {
      try {
        const res = await chrome.runtime.sendMessage({
          type: "ro-vault:get-catalogs",
          keys: ["skillTrees", "skillLabels", "skillDetails"],
        });
        if (res?.ok && res.catalogs) {
          if (res.catalogs.skillTrees && typeof res.catalogs.skillTrees === "object") {
            skillTreesCache = res.catalogs.skillTrees;
          }
          if (res.catalogs.skillLabels && typeof res.catalogs.skillLabels === "object") {
            skillLabelsCache = res.catalogs.skillLabels;
          }
          if (res.catalogs.skillDetails && typeof res.catalogs.skillDetails === "object") {
            skillDetailsCache = res.catalogs.skillDetails;
          } else {
            skillDetailsCache = {};
          }
        }
      } catch {}
      return Boolean(skillTreesCache);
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

  async function ensureFallbackSnapshot() {
    if (liveSnapshot?.character?.skills || snapshotFetchInflight) return;
    snapshotFetchInflight = (async () => {
      try {
        const curName = detectCurrentCharName();
        const res = await fetch("/api/characters", { credentials: "same-origin", signal: AbortSignal.timeout(8000) });
        if (!res.ok) return;
        const data = await res.json();
        const chars = Array.isArray(data?.characters) ? data.characters : [];
        const hit = (curName && chars.find((c) => c && c.name === curName)) || chars[0];
        if (!hit || hit.id == null) return;
        const sRes = await fetch(`/api/characters/${encodeURIComponent(hit.id)}?deferCatchup=1`, {
          credentials: "same-origin",
          signal: AbortSignal.timeout(10000),
        });
        if (!sRes.ok) return;
        const sData = await sRes.json();
        if (sData?.snapshot?.character && !liveSnapshot) {
          liveSnapshot = sData.snapshot;
          scheduleEnhance();
        }
      } catch {}
    })().finally(() => {
      snapshotFetchInflight = null;
    });
  }

  if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.pq_cat_meta_v1) {
        skillTreesCache = null;
        skillLabelsCache = null;
        skillDetailsCache = null;
        scheduleEnhance();
      }
    });
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || msg.source !== "ro-vault-log-stream") return;
    if (msg.type === "snapshot" && msg.snapshot && msg.snapshot.character) {
      const prevId = liveSnapshot?.character?.id;
      const nextId = msg.snapshot.character.id;
      const prevSkillsJson = liveSnapshot ? JSON.stringify(liveSnapshot.character.skills || {}) : "";
      const nextSkillsJson = JSON.stringify(msg.snapshot.character.skills || {});
      liveSnapshot = msg.snapshot;
      if (prevId != null && nextId != null && String(prevId) !== String(nextId)) {
        observedLevelsByChar.clear();
        localPreviewList = [];
        pinnedSkillIds.clear();
      } else if (prevSkillsJson && prevSkillsJson !== nextSkillsJson) {
        localPreviewList = [];
      }
      scheduleEnhance();
    }
  });

  try {
    window.postMessage({ source: "ro-vault-ctx-req", type: "sync" }, window.location.origin);
  } catch {}

  function getCharKey() {
    return String(liveSnapshot?.character?.id || "dom");
  }

  function getObservedLevelsMap() {
    const key = getCharKey();
    if (!observedLevelsByChar.has(key)) observedLevelsByChar.set(key, {});
    return observedLevelsByChar.get(key);
  }

  function findSkillPanel() {
    const sections = document.querySelectorAll('section[role="tabpanel"]');
    for (const sec of sections) {
      const h4 = sec.querySelector(":scope > h4");
      const ul = sec.querySelector(":scope > ul");
      if (!h4 || !ul) continue;
      if (!/技能$/.test((h4.textContent || "").trim())) continue;
      if (ul.querySelector('button[aria-label$=" +1"]')) {
        const container = sec.parentElement;
        const tablist = container?.querySelector(':scope > div[role="tablist"][aria-label="技能分頁"]') || null;
        return { section: sec, heading: h4, list: ul, tablist, container };
      }
    }
    return null;
  }

  function extractRowInfo(li) {
    const plusBtn = li.querySelector('button[aria-label$=" +1"]');
    if (!plusBtn) return null;
    const rawAria = plusBtn.getAttribute("aria-label") || "";
    const skillName = rawAria.replace(/\s*\+1$/, "").trim();
    const headerRow = plusBtn.parentElement;
    const lvSpan = [...(headerRow?.children || [])].find((el) => /Lv\s*\d+\s*\/\s*\d+/i.test(el.textContent || ""));
    const lv = parseSkillLevelText(lvSpan?.textContent || "");
    const minusBtn = headerRow?.querySelector('button[aria-label$=" −1"]') || null;
    const previewBold = lvSpan?.querySelector("b[title]");
    const previewMatch = previewBold?.getAttribute("title")?.match(/\+(\d+)/);
    const previewAdded = previewMatch ? Number(previewMatch[1]) : 0;
    const nameText = (headerRow?.firstElementChild?.textContent || "").trim();
    const isSpecialTag = /\[(停用|尚未開放|任務)\]/.test(nameText);
    return {
      li,
      headerRow,
      plusBtn,
      minusBtn,
      skillName,
      currentLv: lv ? lv.current : 0,
      maxLv: lv ? lv.max : 1,
      previewAdded,
      isSpecialTag,
    };
  }

  function detectRemainingPointsFromDom() {
    const ps = document.querySelectorAll("p");
    for (const p of ps) {
      const txt = p.textContent || "";
      if (txt.includes("技能點：") && txt.includes("Job Lv")) {
        const b = p.querySelector("b");
        if (b && /^\d+$/.test(b.textContent.trim())) {
          return Number(b.textContent.trim());
        }
      }
    }
    return null;
  }

  function collectMappedRows(panel, graph) {
    const headingName = cleanHeadingJobName(panel.heading.textContent);
    const tabButtons = panel.tablist ? [...panel.tablist.querySelectorAll('button[role="tab"]')] : [];
    const activeTabIdx = tabButtons.findIndex((b) => b.getAttribute("aria-selected") === "true");
    let tier = (activeTabIdx >= 0 && graph.tiers[activeTabIdx]) || null;
    if (!tier || (headingName && tier.jobName !== headingName)) {
      tier = graph.tiers.find((t) => t.jobName === headingName) || graph.tiers[graph.tiers.length - 1];
    }

    const tierEntries = tier ? tier.entries : [];
    const byName = new Map();
    for (const e of tierEntries) {
      const node = graph.nodes.get(e.id);
      if (node && !byName.has(node.name)) byName.set(node.name, e.id);
    }

    const lis = [...panel.list.querySelectorAll(":scope > li")];
    const rowInfos = [];
    for (let i = 0; i < lis.length; i += 1) {
      const info = extractRowInfo(lis[i]);
      if (!info) continue;
      let skillId = byName.get(info.skillName) || null;
      if (!skillId && tierEntries[i] && tierEntries.length === lis.length) {
        skillId = tierEntries[i].id;
      }
      info.skillId = skillId;
      info.tier = tier;
      rowInfos.push(info);
    }
    return rowInfos;
  }

  function computeEffectiveState(graph, rowInfos) {
    const hasPreviewBar = Boolean(document.querySelector('[role="region"][aria-label="技能點預覽"]'));
    if (!hasPreviewBar) {
      localPreviewList = [];
      const obs = getObservedLevelsMap();
      for (const k of Object.keys(obs)) delete obs[k];
    }

    const baseSkills = {};
    if (liveSnapshot?.character?.skills) {
      for (const [sid, lv] of Object.entries(liveSnapshot.character.skills)) {
        baseSkills[sid] = Math.max(0, Math.floor(Number(lv) || 0));
      }
    }
    // Reconcile base levels for currently mounted native rows (committed = currentLv - previewAdded)
    for (const info of rowInfos) {
      if (!info.skillId) continue;
      const committed = Math.max(0, info.currentLv - info.previewAdded);
      if (!(info.skillId in baseSkills)) baseSkills[info.skillId] = committed;
    }

    const basePoints = typeof liveSnapshot?.character?.skillPoints === "number"
      ? liveSnapshot.character.skillPoints
      : null;
    const jobLv = typeof liveSnapshot?.character?.jobLv === "number"
      ? liveSnapshot.character.jobLv
      : null;

    // If native rows show previewAdded counts not yet in localPreviewList (e.g. user clicked in native view), sync
    if (hasPreviewBar) {
      for (const info of rowInfos) {
        if (!info.skillId) continue;
        const curCount = localPreviewList.filter((id) => id === info.skillId).length;
        if (info.previewAdded > curCount) {
          for (let k = curCount; k < info.previewAdded; k += 1) localPreviewList.push(info.skillId);
        } else if (info.previewAdded < curCount) {
          let diff = curCount - info.previewAdded;
          while (diff > 0) {
            const idx = localPreviewList.lastIndexOf(info.skillId);
            if (idx < 0) break;
            localPreviewList.splice(idx, 1);
            diff -= 1;
          }
        }
      }
    }

    const sim = simulateSkillPreview(graph, baseSkills, basePoints, localPreviewList, {
      skillDetails: skillDetailsCache,
      jobLv,
    });
    localPreviewList = sim.validPreview;

    // Ensure currently visible native DOM rows are authoritative
    const observed = getObservedLevelsMap();
    for (const info of rowInfos) {
      if (!info.skillId) continue;
      sim.levels[info.skillId] = info.currentLv;
      sim.addedBySkill[info.skillId] = info.previewAdded;
      if (hasPreviewBar) observed[info.skillId] = info.currentLv;
    }

    const domPts = detectRemainingPointsFromDom();
    const remainingPoints = domPts != null ? domPts : sim.remainingPoints;

    return {
      levels: sim.levels,
      addedBySkill: sim.addedBySkill,
      spentPoints: sim.spentPoints,
      remainingPoints,
      jobLv,
      hasPreviewBar,
    };
  }

  function waitForRowUpdate(li, prevLv, timeoutMs = 120) {
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        obs.disconnect();
        clearTimeout(timer);
        resolve();
      };
      const check = () => {
        if (!li.isConnected) return done();
        const info = extractRowInfo(li);
        if (!info || info.currentLv !== prevLv || info.plusBtn.disabled) done();
      };
      const obs = new MutationObserver(check);
      obs.observe(li, { childList: true, subtree: true, characterData: true, attributes: true });
      const timer = setTimeout(done, timeoutMs);
    });
  }

  function waitForTabContent(section, prevHeading, timeoutMs = 300) {
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        obs.disconnect();
        clearTimeout(timer);
        requestAnimationFrame(() => resolve());
      };
      const check = () => {
        const h4 = section.querySelector(":scope > h4");
        if (h4 && (h4.textContent || "").trim() !== prevHeading) done();
      };
      const obs = new MutationObserver(check);
      obs.observe(section, { childList: true, subtree: true, characterData: true });
      const timer = setTimeout(done, timeoutMs);
    });
  }

  async function switchNativeTab(panel, tierIndex) {
    if (!panel?.tablist || tierIndex == null || tierIndex < 0) return true;
    const tabs = [...panel.tablist.querySelectorAll('button[role="tab"]')];
    const targetTab = tabs[tierIndex];
    if (!targetTab) return false;
    if (targetTab.getAttribute("aria-selected") === "true") return true;
    const prevHeading = (panel.section.querySelector(":scope > h4")?.textContent || "").trim();
    const waitP = waitForTabContent(panel.section, prevHeading);
    targetTab.click();
    await waitP;
    return true;
  }

  function findNativeRowBySkill(panel, graph, skillId) {
    const rows = collectMappedRows(panel, graph);
    return rows.find((r) => r.skillId === skillId) || null;
  }

  async function clickNativePlusUntil(panel, graph, skillId, targetLv) {
    let added = 0;
    const maxLoops = 20;
    while (added < maxLoops) {
      const fresh = findSkillPanel();
      if (!fresh) break;
      const row = findNativeRowBySkill(fresh, graph, skillId);
      if (!row || row.currentLv >= targetLv || row.plusBtn.disabled) break;
      const prevLv = row.currentLv;
      const waitP = waitForRowUpdate(row.li, prevLv);
      row.plusBtn.click();
      await waitP;
      const after = extractRowInfo(row.li);
      if (!after || after.currentLv <= prevLv) break;
      localPreviewList.push(skillId);
      added += 1;
    }
    return added;
  }

  async function runAddOne(skillId) {
    if (allocating || !currentGraph) return;
    const node = currentGraph.nodes.get(skillId);
    if (!node) return;
    allocating = true;
    try {
      const panel = findSkillPanel();
      if (!panel) return;
      await switchNativeTab(panel, node.tierIndex);
      const fresh = findSkillPanel();
      if (!fresh) return;
      const row = findNativeRowBySkill(fresh, currentGraph, skillId);
      if (!row || row.plusBtn.disabled) return;
      const prevLv = row.currentLv;
      const waitP = waitForRowUpdate(row.li, prevLv);
      row.plusBtn.click();
      await waitP;
      const after = extractRowInfo(row.li);
      if (after && after.currentLv > prevLv) {
        localPreviewList.push(skillId);
      }
    } finally {
      allocating = false;
      await enhanceVisiblePanel();
    }
  }

  async function runRemoveOne(skillId) {
    if (allocating || !currentGraph) return;
    const node = currentGraph.nodes.get(skillId);
    if (!node) return;
    allocating = true;
    try {
      const panel = findSkillPanel();
      if (!panel) return;
      await switchNativeTab(panel, node.tierIndex);
      const fresh = findSkillPanel();
      if (!fresh) return;
      const row = findNativeRowBySkill(fresh, currentGraph, skillId);
      if (!row || !row.minusBtn || row.minusBtn.disabled) return;
      const prevLv = row.currentLv;
      const waitP = waitForRowUpdate(row.li, prevLv);
      row.minusBtn.click();
      await waitP;
      const idx = localPreviewList.lastIndexOf(skillId);
      if (idx >= 0) localPreviewList.splice(idx, 1);
    } finally {
      allocating = false;
      await enhanceVisiblePanel();
    }
  }

  async function runMaxOutSkill(skillId, targetLv) {
    if (allocating || !currentGraph) return;
    const node = currentGraph.nodes.get(skillId);
    if (!node) return;
    allocating = true;
    try {
      const panel = findSkillPanel();
      if (!panel) return;
      await switchNativeTab(panel, node.tierIndex);
      const fresh = findSkillPanel();
      if (!fresh) return;
      await clickNativePlusUntil(fresh, currentGraph, skillId, targetLv || node.maxLv);
    } finally {
      allocating = false;
      await enhanceVisiblePanel();
    }
  }

  async function runFillPrereqs(targetSkillId) {
    if (allocating || !currentGraph) return;
    const panel = findSkillPanel();
    if (!panel) return;
    const originTabs = panel.tablist ? [...panel.tablist.querySelectorAll('button[role="tab"]')] : [];
    const originTabIdx = originTabs.findIndex((b) => b.getAttribute("aria-selected") === "true");

    const rowInfos = collectMappedRows(panel, currentGraph);
    const { levels } = computeEffectiveState(currentGraph, rowInfos);
    const plan = planPrereqSteps(currentGraph, levels, targetSkillId);
    if (!plan.ok || !plan.steps.length) return;

    allocating = true;
    try {
      for (const step of plan.steps) {
        const curPanel = findSkillPanel();
        if (!curPanel) break;
        await switchNativeTab(curPanel, step.tierIndex);
        const activePanel = findSkillPanel();
        if (!activePanel) break;
        await clickNativePlusUntil(activePanel, currentGraph, step.id, step.toLv);
        const afterRow = findNativeRowBySkill(activePanel, currentGraph, step.id);
        if (!afterRow || afterRow.currentLv < step.toLv) break;
      }
      if (viewMode === "native") {
        const endPanel = findSkillPanel();
        if (endPanel && originTabIdx >= 0) {
          await switchNativeTab(endPanel, originTabIdx);
        }
      }
    } finally {
      allocating = false;
      await enhanceVisiblePanel();
      flashTargetSkill(targetSkillId);
    }
  }

  function flashTargetSkill(skillId) {
    const panel = findSkillPanel();
    if (!panel) return;
    const sel = viewMode === "columns"
      ? `.pq-sk-card[data-pq-sk-id="${CSS.escape(skillId)}"]`
      : `li[data-pq-sk-id="${CSS.escape(skillId)}"]`;
    const el = panel.section.querySelector(sel);
    if (!el || !el.isConnected) return;
    el.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
    el.classList.remove("pq-sk-flash");
    void el.offsetWidth;
    el.classList.add("pq-sk-flash");
    setTimeout(() => el.classList.remove("pq-sk-flash"), 1500);
  }

  async function jumpToSkill(skillId, tierIndex) {
    if (viewMode === "columns") {
      flashTargetSkill(skillId);
      return;
    }
    const panel = findSkillPanel();
    if (!panel) return;
    if (panel.tablist && tierIndex != null) {
      await switchNativeTab(panel, tierIndex);
      await enhanceVisiblePanel();
    }
    flashTargetSkill(skillId);
  }

  function clearChainHighlights(rootEl) {
    if (!rootEl) return;
    for (const el of rootEl.querySelectorAll(".pq-sk-hl-self, .pq-sk-hl-prereq, .pq-sk-hl-unlock")) {
      el.classList.remove("pq-sk-hl-self", "pq-sk-hl-prereq", "pq-sk-hl-unlock");
      delete el.dataset.pqReqBadge;
      delete el.dataset.pqUnlockBadge;
    }
  }

  function applyChainHighlights(rootEl, graph, skillId) {
    clearChainHighlights(rootEl);
    if (!rootEl || !graph || !skillId) return;
    const node = graph.nodes.get(skillId);
    if (!node) return;
    const neededMap = computeRequiredLevelsForTarget(graph, skillId);
    const directUnlockLv = new Map(node.unlocks.map((u) => [u.id, u.needLv]));
    const items = rootEl.querySelectorAll("[data-pq-sk-id]");
    for (const el of items) {
      const sid = el.dataset.pqSkId;
      if (sid === skillId) {
        el.classList.add("pq-sk-hl-self");
      } else if (node.ancestors.has(sid)) {
        el.classList.add("pq-sk-hl-prereq");
        const reqLv = neededMap.get(sid);
        if (reqLv) el.dataset.pqReqBadge = `需 Lv${reqLv}`;
      } else if (node.descendants.has(sid)) {
        el.classList.add("pq-sk-hl-unlock");
        const unlockNeed = directUnlockLv.get(sid);
        if (unlockNeed) el.dataset.pqUnlockBadge = `需本技 Lv${unlockNeed}`;
      }
    }
  }

  function ensureTooltipEl() {
    if (tooltipEl && tooltipEl.isConnected) return tooltipEl;
    tooltipEl = document.createElement("div");
    tooltipEl.id = "pq-sk-tooltip";
    tooltipEl.className = "pq-sk-tooltip";
    tooltipEl.hidden = true;
    document.body.append(tooltipEl);
    return tooltipEl;
  }

  function hideTooltip() {
    hoveredSkillId = null;
    if (tooltipEl) tooltipEl.hidden = true;
  }

  function renderDetailBody(container, node, curLv, state, levels, { compactHint = false } = {}) {
    container.replaceChildren();
    const detail = skillDetailsCache?.[node.id] || null;
    const descs = Array.isArray(detail?.descs) ? detail.descs : [];
    const curDesc = curLv > 0 && descs[curLv - 1] ? descs[curLv - 1] : "";
    const nextDesc = curLv < node.maxLv && descs[curLv] ? descs[curLv] : "";

    if (curDesc) {
      const p = document.createElement("div");
      p.className = "pq-sk-desc-row";
      p.innerHTML = `<span class="pq-sk-desc-tag">目前 Lv${curLv}</span>`;
      p.append(document.createTextNode(curDesc));
      container.append(p);
    }
    if (nextDesc) {
      const p = document.createElement("div");
      p.className = "pq-sk-desc-row";
      p.innerHTML = `<span class="pq-sk-desc-tag is-next">下一級 Lv${curLv + 1}</span>`;
      p.append(document.createTextNode(nextDesc));
      container.append(p);
    }
    if (!curDesc && !nextDesc) {
      const p = document.createElement("div");
      p.className = "pq-sk-desc-empty";
      p.textContent = "（無詳細技能說明）";
      container.append(p);
    }
    if (state?.reason && (state.kind === "locked" || state.kind === "disabled" || state.kind === "pending")) {
      const warn = document.createElement("div");
      warn.className = "pq-sk-desc-warn";
      warn.textContent = state.reason;
      container.append(warn);
    }
    if (node.prereqs.length > 0) {
      const line = document.createElement("div");
      line.className = "pq-sk-desc-rel";
      line.textContent = "前置：" + node.prereqs.map((p) => {
        const lv = levels[p.id] || 0;
        return `${p.name} Lv${lv}/${p.needLv}`;
      }).join("、");
      container.append(line);
    }
    if (node.unlocks.length > 0) {
      const line = document.createElement("div");
      line.className = "pq-sk-desc-rel is-unlock";
      line.textContent = "後續：" + node.unlocks.map((u) => {
        const tag = u.tierIndex !== node.tierIndex ? `[${u.tierJobName}]` : "";
        return `${tag}${u.name}(需Lv${u.needLv})`;
      }).join("、");
      container.append(line);
    }
    if (compactHint) {
      const foot = document.createElement("div");
      foot.className = "pq-sk-tooltip-foot";
      foot.textContent = "點擊卡片可固定展開說明";
      container.append(foot);
    }
  }

  function showTooltipForCard(cardEl, node, curLv, state, levels) {
    if (!cardEl || !node || pinnedSkillIds.has(node.id)) {
      hideTooltip();
      return;
    }
    hoveredSkillId = node.id;
    const tip = ensureTooltipEl();
    tip.replaceChildren();

    const head = document.createElement("div");
    head.className = "pq-sk-tooltip-head";
    const title = document.createElement("strong");
    title.textContent = node.name;
    const lvTag = document.createElement("span");
    lvTag.className = "pq-sk-tooltip-lv";
    lvTag.textContent = `Lv ${curLv} / ${node.maxLv}`;
    head.append(title, lvTag);
    tip.append(head);

    const body = document.createElement("div");
    body.className = "pq-sk-tooltip-body";
    renderDetailBody(body, node, curLv, state, levels, { compactHint: true });
    tip.append(body);

    tip.hidden = false;
    const rect = cardEl.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    const margin = 10;
    let left = rect.right + margin;
    if (left + tipRect.width > window.innerWidth - 8) {
      left = rect.left - tipRect.width - margin;
    }
    if (left < 8) {
      left = Math.max(8, Math.min(rect.left, window.innerWidth - tipRect.width - 8));
    }
    let top = rect.top;
    if (left < rect.right && left + tipRect.width > rect.left) {
      top = rect.bottom + 6;
    }
    if (top + tipRect.height > window.innerHeight - 8) {
      top = Math.max(8, window.innerHeight - tipRect.height - 8);
    }
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }

  function ensureToolbar(panel, { remainingPoints, spentPoints }) {
    let bar = panel.section.querySelector(':scope > .pq-sk-toolbar[data-pq-sk="toolbar"]');
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "pq-sk-toolbar";
      bar.dataset.pqSk = "toolbar";

      const modeBtn = document.createElement("button");
      modeBtn.type = "button";
      modeBtn.className = "xp-btn small pq-sk-mode-btn";
      modeBtn.addEventListener("click", () => {
        setViewMode(viewMode === "columns" ? "native" : "columns");
        void enhanceVisiblePanel();
      });

      const ptsBadge = document.createElement("span");
      ptsBadge.className = "pq-sk-pts-pill";

      const hint = document.createElement("span");
      hint.className = "pq-sk-hint";

      bar.append(modeBtn, ptsBadge, hint);
      panel.section.append(bar);
    }

    const modeBtn = bar.querySelector(".pq-sk-mode-btn");
    const nextLabel = viewMode === "columns" ? "🗂 三欄樹狀" : "📋 原版分頁";
    if (modeBtn.textContent !== nextLabel) modeBtn.textContent = nextLabel;
    modeBtn.setAttribute("aria-pressed", String(viewMode === "columns"));
    modeBtn.title = viewMode === "columns"
      ? "目前以初學／一轉／二轉並排呈現；點擊切回原版分頁清單"
      : "點擊切換為初學／一轉／二轉三欄樹狀檢視";

    const ptsBadge = bar.querySelector(".pq-sk-pts-pill");
    let ptsText = "";
    if (remainingPoints != null) {
      ptsText = spentPoints > 0
        ? `剩餘技能點：${remainingPoints}（預覽 -${spentPoints}）`
        : `剩餘技能點：${remainingPoints}`;
    } else if (spentPoints > 0) {
      ptsText = `已預覽 +${spentPoints} 點`;
    }
    ptsBadge.hidden = !ptsText;
    if (ptsBadge.textContent !== ptsText) ptsBadge.textContent = ptsText;

    const hint = bar.querySelector(".pq-sk-hint");
    hint.textContent = viewMode === "columns"
      ? "移上或點擊卡片看說明 · 滑過高亮跨欄前置／後續"
      : "點擊前置／後續標籤可跳轉分頁";
  }

  function renderColumnsBoard(panel, graph, eff) {
    let wrap = panel.section.querySelector(':scope > .pq-sk-board-wrap[data-pq-sk="board"]');
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.className = "pq-sk-board-wrap";
      wrap.dataset.pqSk = "board";
      panel.section.append(wrap);
    }
    wrap.hidden = false;

    const board = document.createElement("div");
    board.className = `pq-sk-board pq-sk-cols-${Math.min(Math.max(graph.tiers.length, 1), 4)}`;

    const totalTiers = graph.tiers.length;
    for (const tier of graph.tiers) {
      const col = document.createElement("div");
      col.className = `pq-sk-col${tier.tierIndex === 0 && totalTiers >= 3 ? " is-novice" : ""}`;
      col.dataset.pqSkTier = String(tier.tierIndex);

      const layout = computeTierTreeLayout(tier.entries, graph);
      const orderedEntries = [...tier.entries].sort((a, b) => (
        (layout.get(a.id)?.order ?? 0) - (layout.get(b.id)?.order ?? 0)
      ));

      let learnableCount = 0;
      let spentInTier = 0;
      const cardsFrag = document.createDocumentFragment();

      for (const entry of orderedEntries) {
        const node = graph.nodes.get(entry.id);
        if (!node) continue;
        const curLv = eff.levels[node.id] || 0;
        if (node.questJobLv == null) spentInTier += curLv;
        const added = eff.addedBySkill[node.id] || 0;
        const state = evaluateSkillState(node, eff.levels, eff.remainingPoints, {
          skillDetails: skillDetailsCache,
          jobLv: eff.jobLv,
          totalTiers,
        });
        if (state.kind === "learnable") learnableCount += 1;

        const lay = layout.get(node.id);
        const depth = Math.min(lay?.depth || 0, 3);
        const isMuted = state.kind === "disabled" || state.kind === "pending";
        const isPinned = pinnedSkillIds.has(node.id);

        const card = document.createElement("div");
        card.className = [
          "pq-sk-card",
          depth > 0 ? "is-child" : "",
          state.kind === "maxed" ? "is-maxed" : "",
          state.kind === "learnable" ? "is-learnable" : "",
          isMuted ? "is-muted" : "",
          isPinned ? "is-pinned" : "",
        ].filter(Boolean).join(" ");
        card.dataset.pqSkId = node.id;
        card.style.setProperty("--pq-sk-depth", String(depth));

        // Top compact row: name + Lv + actions
        const top = document.createElement("div");
        top.className = "pq-sk-card-top";

        const nameWrap = document.createElement("div");
        nameWrap.className = "pq-sk-card-name";
        const nameText = document.createElement("span");
        nameText.className = "pq-sk-name-txt";
        nameText.textContent = node.name;
        nameWrap.append(nameText);

        const tagText = state.kind === "disabled"
          ? "停用"
          : state.kind === "pending"
            ? "未開放"
            : node.questJobLv != null
              ? "任務"
              : "";
        if (tagText) {
          const tag = document.createElement("span");
          tag.className = "pq-sk-tag";
          tag.textContent = tagText;
          nameWrap.append(tag);
        }

        const ctrl = document.createElement("div");
        ctrl.className = "pq-sk-card-ctrl";

        const lvEl = document.createElement("span");
        lvEl.className = `pq-sk-lv${added > 0 ? " is-preview" : state.kind === "maxed" ? " is-max" : ""}`;
        lvEl.textContent = `${curLv}/${node.maxLv}`;
        lvEl.title = added > 0 ? `預覽 +${added}（目前 Lv ${curLv} / ${node.maxLv}）` : `Lv ${curLv} / ${node.maxLv}`;
        ctrl.append(lvEl);

        if (added > 0) {
          const minusBtn = document.createElement("button");
          minusBtn.type = "button";
          minusBtn.className = "xp-btn small pq-sk-mini-btn";
          minusBtn.textContent = "−";
          minusBtn.disabled = allocating;
          minusBtn.title = "取消預覽 1 級";
          minusBtn.setAttribute("aria-label", `${node.name} −1`);
          minusBtn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            void runRemoveOne(node.id);
          });
          ctrl.append(minusBtn);
        }

        if (state.kind !== "maxed" && !isMuted) {
          const plusBtn = document.createElement("button");
          plusBtn.type = "button";
          plusBtn.className = "xp-btn small pq-sk-mini-btn";
          plusBtn.textContent = "＋";
          plusBtn.disabled = allocating || state.kind !== "learnable";
          plusBtn.title = state.kind === "learnable"
            ? (state.quest ? "預覽學習任務技能（不耗點數）" : "預覽學習 1 級")
            : (state.reason || "目前無法學習");
          plusBtn.setAttribute("aria-label", `${node.name} +1`);
          plusBtn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            void runAddOne(node.id);
          });
          ctrl.append(plusBtn);
        }

        if (state.kind === "learnable" && node.maxLv > 1 && curLv < node.maxLv) {
          const maxBtn = document.createElement("button");
          maxBtn.type = "button";
          maxBtn.className = "xp-btn small pq-sk-mini-btn pq-sk-max-btn";
          maxBtn.textContent = "滿";
          maxBtn.disabled = allocating;
          const need = node.maxLv - curLv;
          maxBtn.title = `一鍵預覽點到滿級 Lv ${node.maxLv}（需 ${need} 點）`;
          maxBtn.setAttribute("aria-label", `${node.name} 一鍵點滿`);
          maxBtn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            void runMaxOutSkill(node.id, node.maxLv);
          });
          ctrl.append(maxBtn);
        } else if (state.kind === "locked" && state.lockedBy === "prereq" && node.questJobLv == null) {
          const plan = planPrereqSteps(graph, eff.levels, node.id);
          if (plan.ok && plan.steps.length > 0) {
            const noPts = eff.remainingPoints != null && eff.remainingPoints <= 0;
            const preBtn = document.createElement("button");
            preBtn.type = "button";
            preBtn.className = "xp-btn small pq-sk-mini-btn pq-sk-prereq-btn";
            preBtn.textContent = `前置(${plan.totalCost})`;
            preBtn.disabled = allocating || noPts;
            const stepDesc = plan.steps.map((s) => `${s.name} Lv${s.toLv}`).join(" → ");
            preBtn.title = noPts
              ? `剩餘技能點不足（需要 ${plan.totalCost} 點：${stepDesc}）`
              : `一鍵自動補齊前置（需 ${plan.totalCost} 點）：${stepDesc}`;
            preBtn.setAttribute("aria-label", `${node.name} 自動補齊前置技能`);
            preBtn.addEventListener("click", (e) => {
              e.preventDefault();
              e.stopPropagation();
              void runFillPrereqs(node.id);
            });
            ctrl.append(preBtn);
          }
        }

        top.append(nameWrap, ctrl);
        card.append(top);

        // Compact dependency pills: unmet prereqs + all downstream unlocks
        const unmetPrereqs = node.prereqs.filter((p) => (eff.levels[p.id] || 0) < p.needLv);
        if (unmetPrereqs.length > 0 || node.unlocks.length > 0) {
          const pills = document.createElement("div");
          pills.className = "pq-sk-card-pills";

          for (const p of unmetPrereqs) {
            const pLv = eff.levels[p.id] || 0;
            const chip = document.createElement("button");
            chip.type = "button";
            chip.className = "pq-sk-chip is-unmet";
            const tTag = p.tierIndex !== node.tierIndex ? `[${p.tierJobName}]` : "";
            chip.textContent = `需 ${tTag}${p.name} ${pLv}/${p.needLv}`;
            chip.title = `點擊定位前置技能：${p.name}`;
            chip.addEventListener("click", (e) => {
              e.preventDefault();
              e.stopPropagation();
              void jumpToSkill(p.id, p.tierIndex);
            });
            pills.append(chip);
          }

          for (const u of node.unlocks) {
            const met = curLv >= u.needLv;
            const chip = document.createElement("button");
            chip.type = "button";
            chip.className = `pq-sk-chip ${met ? "is-unlocked" : "is-downstream"}`;
            const tTag = u.tierIndex !== node.tierIndex ? `[${u.tierJobName}]` : "";
            chip.textContent = `${met ? "✓" : "▸"} ${tTag}${u.name}(${u.needLv})`;
            chip.title = `後續技能：${u.name}（需本技能 Lv ${u.needLv}）· 點擊定位`;
            chip.addEventListener("click", (e) => {
              e.preventDefault();
              e.stopPropagation();
              void jumpToSkill(u.id, u.tierIndex);
            });
            pills.append(chip);
          }

          card.append(pills);
        }

        // Pinned inline description drawer (only shown when user clicked card!)
        if (isPinned) {
          const drawer = document.createElement("div");
          drawer.className = "pq-sk-card-desc";
          renderDetailBody(drawer, node, curLv, state, eff.levels, { compactHint: false });
          card.append(drawer);
        }

        // Click card body to toggle pinned description
        card.addEventListener("click", (e) => {
          if (e.target.closest("button")) return;
          if (pinnedSkillIds.has(node.id)) {
            pinnedSkillIds.delete(node.id);
          } else {
            pinnedSkillIds.add(node.id);
          }
          hideTooltip();
          void enhanceVisiblePanel();
        });

        // Hover card: highlight full prereq/downstream chain across ALL 3 columns + show floating description
        card.addEventListener("mouseenter", () => {
          applyChainHighlights(board, graph, node.id);
          showTooltipForCard(card, node, curLv, state, eff.levels);
        });
        card.addEventListener("mouseleave", () => {
          clearChainHighlights(board);
          if (hoveredSkillId === node.id) hideTooltip();
        });

        cardsFrag.append(card);
      }

      const colHead = document.createElement("div");
      colHead.className = "pq-sk-col-head";
      const colTitle = document.createElement("span");
      colTitle.className = "pq-sk-col-title";
      colTitle.textContent = tier.shortLabel;
      const colStats = document.createElement("span");
      colStats.className = "pq-sk-col-stats";
      const spentBadge = document.createElement("span");
      spentBadge.className = "pq-sk-col-spent";
      spentBadge.textContent = `已點 ${spentInTier}`;
      colStats.append(spentBadge);
      if (learnableCount > 0) {
        const badge = document.createElement("span");
        badge.className = "pq-sk-col-badge";
        badge.textContent = `可學 ${learnableCount}`;
        colStats.append(badge);
      }
      colHead.append(colTitle, colStats);

      const colBody = document.createElement("div");
      colBody.className = "pq-sk-col-body";
      colBody.append(cardsFrag);

      col.append(colHead, colBody);
      board.append(col);
    }

    wrap.replaceChildren(board);
  }

  function enhanceNativeListView(panel, graph, rowInfos, eff) {
    const activeTier = rowInfos[0]?.tier || graph.tiers[graph.tiers.length - 1];
    const currentTierIndex = activeTier ? activeTier.tierIndex : 0;
    const layout = activeTier ? computeTierTreeLayout(activeTier.entries, graph) : new Map();

    panel.list.classList.add("pq-sk-list", "pq-sk-tree-mode");

    for (const info of rowInfos) {
      const node = info.skillId ? graph.nodes.get(info.skillId) : null;
      info.li.classList.add("pq-sk-row");
      if (info.skillId) info.li.dataset.pqSkId = info.skillId;

      const lay = info.skillId ? layout.get(info.skillId) : null;
      if (lay) {
        info.li.style.order = String(lay.order);
        info.li.style.setProperty("--pq-sk-depth", String(Math.min(lay.depth, 4)));
        info.li.classList.toggle("pq-sk-is-child", lay.depth > 0);
      } else {
        info.li.style.order = "";
        info.li.style.removeProperty("--pq-sk-depth");
        info.li.classList.remove("pq-sk-is-child");
      }

      if (!info.li.dataset.pqSkHoverBound) {
        info.li.dataset.pqSkHoverBound = "1";
        info.li.addEventListener("mouseenter", () => {
          const p = findSkillPanel();
          if (p && currentGraph && info.li.dataset.pqSkId) {
            applyChainHighlights(p.list, currentGraph, info.li.dataset.pqSkId);
          }
        });
        info.li.addEventListener("mouseleave", () => {
          const p = findSkillPanel();
          if (p) clearChainHighlights(p.list);
        });
      }

      // Update native-row 點滿 / 補前置 button
      let btn = info.headerRow?.querySelector(':scope > button[data-pq-sk="action"]');
      const canMax = !info.plusBtn.disabled && info.maxLv > 1 && info.currentLv < info.maxLv;
      let prereqPlan = null;
      if (!canMax && info.plusBtn.disabled && info.currentLv < info.maxLv && !info.isSpecialTag && node && node.prereqs.length > 0 && node.questJobLv == null) {
        const plan = planPrereqSteps(graph, eff.levels, node.id);
        if (plan.ok && plan.steps.length > 0) prereqPlan = plan;
      }
      if (!canMax && !prereqPlan) {
        if (btn) btn.remove();
      } else {
        if (!btn && info.headerRow) {
          btn = document.createElement("button");
          btn.type = "button";
          btn.dataset.pqSk = "action";
          btn.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            const mode = btn.dataset.pqSkMode;
            const sid = btn.dataset.pqSkTarget;
            if (!sid) return;
            if (mode === "max") void runMaxOutSkill(sid, Number(btn.dataset.pqSkMaxLv) || 10);
            else if (mode === "prereq") void runFillPrereqs(sid);
          });
          info.headerRow.append(btn);
        }
        if (btn && canMax) {
          btn.className = "xp-btn small h-7 shrink-0 pq-sk-action-btn pq-sk-max-btn";
          btn.dataset.pqSkMode = "max";
          btn.dataset.pqSkTarget = node ? node.id : "";
          btn.dataset.pqSkMaxLv = String(info.maxLv);
          btn.disabled = allocating;
          btn.textContent = "點滿";
        } else if (btn && prereqPlan) {
          const noPts = eff.remainingPoints != null && eff.remainingPoints <= 0;
          btn.className = "xp-btn small h-7 shrink-0 pq-sk-action-btn pq-sk-prereq-btn";
          btn.dataset.pqSkMode = "prereq";
          btn.dataset.pqSkTarget = node.id;
          btn.disabled = allocating || noPts;
          btn.textContent = `補前置(${prereqPlan.totalCost})`;
        }
      }

      // Update native-row prereq/unlock chips
      let meta = info.li.querySelector(':scope > .pq-sk-meta[data-pq-sk="meta"]');
      if (!node || (!node.prereqs.length && !node.unlocks.length)) {
        if (meta) meta.remove();
        continue;
      }
      if (!meta) {
        meta = document.createElement("div");
        meta.className = "pq-sk-meta";
        meta.dataset.pqSk = "meta";
        info.li.append(meta);
      }
      meta.replaceChildren();
      if (node.prereqs.length) {
        const line = document.createElement("div");
        line.className = "pq-sk-line pq-sk-line-prereq";
        const lbl = document.createElement("span");
        lbl.className = "pq-sk-line-label";
        lbl.textContent = "前置";
        line.append(lbl);
        for (const p of node.prereqs) {
          const pCur = eff.levels[p.id] || 0;
          const met = pCur >= p.needLv;
          const chip = document.createElement("button");
          chip.type = "button";
          chip.className = `pq-sk-chip ${met ? "is-met" : "is-unmet"}`;
          chip.textContent = `${met ? "✓ " : ""}${p.tierIndex !== currentTierIndex ? `[${p.tierJobName}] ` : ""}${p.name} Lv${met ? p.needLv : `${pCur}/${p.needLv}`}`;
          chip.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            void jumpToSkill(p.id, p.tierIndex);
          });
          line.append(chip);
        }
        meta.append(line);
      }
      if (node.unlocks.length) {
        const line = document.createElement("div");
        line.className = "pq-sk-line pq-sk-line-unlock";
        const lbl = document.createElement("span");
        lbl.className = "pq-sk-line-label";
        lbl.textContent = "後續";
        line.append(lbl);
        for (const u of node.unlocks) {
          const met = info.currentLv >= u.needLv;
          const chip = document.createElement("button");
          chip.type = "button";
          chip.className = `pq-sk-chip ${met ? "is-unlocked" : "is-downstream"}`;
          chip.textContent = `${met ? "✓ " : "▸ "}${u.tierIndex !== currentTierIndex ? `[${u.tierJobName}] ` : ""}${u.name} (需Lv${u.needLv})`;
          chip.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            void jumpToSkill(u.id, u.tierIndex);
          });
          line.append(chip);
        }
        meta.append(line);
      }
    }
  }

  async function enhanceVisiblePanel() {
    if (enhancing) return;
    const panel = findSkillPanel();
    if (!panel) {
      hideTooltip();
      return;
    }

    const ok = await ensureCatalogs();
    if (!ok || !skillTreesCache) return;
    if (!liveSnapshot?.character?.skills) void ensureFallbackSnapshot();

    const freshPanel = findSkillPanel();
    if (!freshPanel) return;

    const tabTexts = freshPanel.tablist
      ? [...freshPanel.tablist.querySelectorAll('button[role="tab"]')].map((b) => b.textContent || "")
      : [];
    const headingText = freshPanel.heading.textContent || "";
    const rawLis = [...freshPanel.list.querySelectorAll(":scope > li")];
    const rowSkillNames = rawLis
      .map((li) => extractRowInfo(li)?.skillName || "")
      .filter(Boolean);

    const jobId = resolveJobIdFromDom(skillTreesCache, skillLabelsCache, {
      snapshotJobId: liveSnapshot?.character?.job || "",
      headingText,
      tabTexts,
      rowSkillNames,
    });
    const graph = jobId ? buildJobSkillGraph(skillTreesCache, skillLabelsCache, jobId) : null;
    if (!graph) return;
    currentGraph = graph;

    enhancing = true;
    try {
      const rowInfos = collectMappedRows(freshPanel, graph);
      const eff = computeEffectiveState(graph, rowInfos);

      freshPanel.section.classList.add("pq-sk-panel");
      const isColMode = viewMode === "columns";
      freshPanel.section.classList.toggle("pq-sk-hide-native", isColMode);
      if (freshPanel.tablist) {
        freshPanel.tablist.classList.toggle("pq-sk-hidden-tablist", isColMode);
      }

      ensureToolbar(freshPanel, eff);

      if (isColMode) {
        renderColumnsBoard(freshPanel, graph, eff);
      } else {
        const boardWrap = freshPanel.section.querySelector(':scope > .pq-sk-board-wrap[data-pq-sk="board"]');
        if (boardWrap) boardWrap.hidden = true;
        enhanceNativeListView(freshPanel, graph, rowInfos, eff);
      }
    } finally {
      enhancing = false;
    }
  }

  function scheduleEnhance() {
    if (enhancing || allocating) return;
    if (scheduleTimer) return;
    scheduleTimer = window.setTimeout(() => {
      scheduleTimer = 0;
      void enhanceVisiblePanel();
    }, 30);
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      hideTooltip();
      if (pinnedSkillIds.size > 0) {
        pinnedSkillIds.clear();
        scheduleEnhance();
      }
    }
  });
  window.addEventListener("scroll", hideTooltip, true);
  window.addEventListener("resize", hideTooltip);

  const observer = new MutationObserver((mutations) => {
    if (enhancing || allocating) return;
    for (const m of mutations) {
      const t = m.target;
      if (t && t.nodeType === 1 && t.closest?.('[data-pq-sk], #pq-sk-tooltip, #pq-ctx-menu, #pq-ctx-toast')) continue;
      if (findSkillPanel()) {
        scheduleEnhance();
        return;
      }
    }
  });

  observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true,
    characterData: false,
  });

  if (findSkillPanel()) {
    scheduleEnhance();
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
