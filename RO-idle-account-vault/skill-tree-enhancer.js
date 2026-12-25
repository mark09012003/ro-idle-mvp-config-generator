(function (root) {
  const TIER_PREFIXES = ["", "一轉", "二轉", "三轉"];
  const TREE_MODE_STORAGE_KEY = "pq_sk_tree_mode_v1";

  function parseSkillLevelText(text) {
    const m = String(text || "").match(/Lv\s*(\d+)\s*\/\s*(\d+)/i);
    if (!m) return null;
    return { current: Number(m[1]), max: Number(m[2]) };
  }

  function formatTierLabel(jobObj, tierIdx) {
    if (!jobObj) return "";
    const name = String(jobObj.name || jobObj.id || "");
    if (jobObj.id === "novice" || jobObj.id === "novice_high") return name;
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
        tiers.push({
          tierIndex: tiers.length,
          jobId: tierJob.id,
          jobName: tierJob.name || tierJob.id,
          shortLabel: formatTierLabel(tierJob, tiers.length),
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
      .replace(/^(?:一轉|二轉|三轉)・/, "")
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

    // Compute longest in-tab ancestor depth so DAG nodes pick their deepest in-tab parent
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
    // Safety net for any cycle
    for (const e of entries) {
      if (!visited.has(e.id)) visit(e.id, 0);
    }

    return layout;
  }

  function planPrereqSteps(graph, currentLevels, targetSkillId) {
    const target = graph?.nodes?.get(targetSkillId);
    if (!target) {
      return { ok: false, steps: [], totalCost: 0, blockedReason: "unknown_skill" };
    }
    const baseLevels = currentLevels && typeof currentLevels === "object" ? currentLevels : {};

    // Propagate maximum required level across the full prerequisite DAG
    const needed = new Map();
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

    // Topological order of required prerequisites, grouped by ascending tierIndex to minimize tab switches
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
    planPrereqSteps,
  };

  root.PQSkillTreeEnhancer = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }

  // Only attach browser UI listeners when running inside playpq.com
  if (typeof document === "undefined" || typeof window === "undefined" || !root.chrome?.runtime?.getURL) {
    return;
  }
  if (!/^https:\/\/playpq\.com$/i.test(window.location.origin)) {
    return;
  }

  let skillTreesCache = null;
  let skillLabelsCache = null;
  let catalogLoading = null;
  let liveSnapshot = null;
  let currentGraph = null;
  let observedLevelsByChar = new Map();
  let treeMode = true;
  let enhancing = false;
  let allocating = false;
  let scheduleTimer = 0;

  try {
    const savedMode = window.localStorage.getItem(TREE_MODE_STORAGE_KEY);
    if (savedMode === "flat") treeMode = false;
  } catch {}

  function setTreeMode(next) {
    treeMode = Boolean(next);
    try {
      window.localStorage.setItem(TREE_MODE_STORAGE_KEY, treeMode ? "tree" : "flat");
    } catch {}
  }

  async function ensureCatalogs() {
    if (skillTreesCache && skillLabelsCache) return true;
    if (catalogLoading) return catalogLoading;
    catalogLoading = (async () => {
      try {
        const res = await chrome.runtime.sendMessage({
          type: "ro-vault:get-catalogs",
          keys: ["skillTrees", "skillLabels"],
        });
        if (res?.ok && res.catalogs) {
          if (res.catalogs.skillTrees && typeof res.catalogs.skillTrees === "object") {
            skillTreesCache = res.catalogs.skillTrees;
          }
          if (res.catalogs.skillLabels && typeof res.catalogs.skillLabels === "object") {
            skillLabelsCache = res.catalogs.skillLabels;
          }
        }
      } catch {}
      return Boolean(skillTreesCache);
    })().finally(() => {
      catalogLoading = null;
    });
    return catalogLoading;
  }

  if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.pq_cat_meta_v1) {
        skillTreesCache = null;
        skillLabelsCache = null;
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
      liveSnapshot = msg.snapshot;
      if (prevId != null && nextId != null && String(prevId) !== String(nextId)) {
        observedLevelsByChar.clear();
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
    // Classic oN renders: "Job Lv X / Y　技能點：<b>N</b>"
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

  function buildCurrentLevels(graph, rowInfos) {
    const levels = {};
    const snapSkills = liveSnapshot?.character?.skills || {};
    for (const [sid, lv] of Object.entries(snapSkills)) {
      levels[sid] = Math.max(0, Math.floor(Number(lv) || 0));
    }
    const observed = getObservedLevelsMap();
    // If preview bar is NOT present, drop any stale previewed boosts from observed map
    const hasPreviewBar = Boolean(document.querySelector('[role="region"][aria-label="技能點預覽"]'));
    if (!hasPreviewBar) {
      for (const k of Object.keys(observed)) delete observed[k];
    } else {
      for (const [sid, lv] of Object.entries(observed)) {
        levels[sid] = lv;
      }
    }
    for (const info of rowInfos) {
      if (info.skillId) {
        levels[info.skillId] = info.currentLv;
        if (hasPreviewBar) observed[info.skillId] = info.currentLv;
      }
    }
    return { levels, hasPreviewBar };
  }

  function clearHoverHighlights(list) {
    if (!list) return;
    for (const el of list.querySelectorAll(".pq-sk-hl-self, .pq-sk-hl-prereq, .pq-sk-hl-unlock")) {
      el.classList.remove("pq-sk-hl-self", "pq-sk-hl-prereq", "pq-sk-hl-unlock");
    }
  }

  function applyHoverHighlights(list, graph, hoveredId) {
    clearHoverHighlights(list);
    if (!list || !graph || !hoveredId) return;
    const node = graph.nodes.get(hoveredId);
    if (!node) return;
    for (const li of list.children) {
      const sid = li.dataset?.pqSkId;
      if (!sid) continue;
      if (sid === hoveredId) li.classList.add("pq-sk-hl-self");
      else if (node.ancestors.has(sid)) li.classList.add("pq-sk-hl-prereq");
      else if (node.descendants.has(sid)) li.classList.add("pq-sk-hl-unlock");
    }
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

  async function clickPlusUntil(li, targetLv) {
    let steps = 0;
    const maxLoops = 20;
    while (steps < maxLoops && li.isConnected) {
      const info = extractRowInfo(li);
      if (!info || info.currentLv >= targetLv || info.plusBtn.disabled) break;
      const prevLv = info.currentLv;
      const waitP = waitForRowUpdate(li, prevLv);
      info.plusBtn.click();
      await waitP;
      const after = extractRowInfo(li);
      if (!after || after.currentLv <= prevLv) break;
      steps += 1;
    }
    return steps;
  }

  async function switchToTab(tablist, section, tierIndex) {
    if (!tablist || tierIndex < 0) return true;
    const tabs = [...tablist.querySelectorAll('button[role="tab"]')];
    const targetTab = tabs[tierIndex];
    if (!targetTab) return false;
    if (targetTab.getAttribute("aria-selected") === "true") return true;
    const prevHeading = (section.querySelector(":scope > h4")?.textContent || "").trim();
    const waitP = waitForTabContent(section, prevHeading);
    targetTab.click();
    await waitP;
    await enhanceVisiblePanel();
    return true;
  }

  function flashSkillRow(li) {
    if (!li || !li.isConnected) return;
    li.scrollIntoView({ behavior: "smooth", block: "center" });
    li.classList.remove("pq-sk-flash");
    void li.offsetWidth;
    li.classList.add("pq-sk-flash");
    setTimeout(() => li.classList.remove("pq-sk-flash"), 1500);
  }

  async function jumpToSkill(skillId, tierIndex) {
    const panel = findSkillPanel();
    if (!panel) return;
    if (panel.tablist && tierIndex != null) {
      await switchToTab(panel.tablist, panel.section, tierIndex);
    }
    const refreshed = findSkillPanel();
    if (!refreshed) return;
    const targetLi = refreshed.list.querySelector(`li[data-pq-sk-id="${CSS.escape(skillId)}"]`);
    if (targetLi) flashSkillRow(targetLi);
  }

  async function runMaxOutSkill(skillId, targetLv) {
    if (allocating) return;
    allocating = true;
    try {
      const panel = findSkillPanel();
      if (!panel) return;
      const li = panel.list.querySelector(`li[data-pq-sk-id="${CSS.escape(skillId)}"]`);
      if (!li) return;
      await clickPlusUntil(li, targetLv);
    } finally {
      allocating = false;
      scheduleEnhance();
    }
  }

  async function runFillPrereqs(graph, targetSkillId) {
    if (allocating || !graph) return;
    const panel = findSkillPanel();
    if (!panel) return;
    const originTabs = panel.tablist ? [...panel.tablist.querySelectorAll('button[role="tab"]')] : [];
    const originTabIdx = originTabs.findIndex((b) => b.getAttribute("aria-selected") === "true");

    const rowInfos = collectMappedRows(panel, graph);
    const { levels } = buildCurrentLevels(graph, rowInfos);
    const plan = planPrereqSteps(graph, levels, targetSkillId);
    if (!plan.ok || !plan.steps.length) return;

    allocating = true;
    try {
      for (const step of plan.steps) {
        const curPanel = findSkillPanel();
        if (!curPanel) break;
        if (curPanel.tablist) {
          await switchToTab(curPanel.tablist, curPanel.section, step.tierIndex);
        }
        const activePanel = findSkillPanel();
        if (!activePanel) break;
        const stepLi = activePanel.list.querySelector(`li[data-pq-sk-id="${CSS.escape(step.id)}"]`);
        if (!stepLi) break;
        await clickPlusUntil(stepLi, step.toLv);
        const after = extractRowInfo(stepLi);
        if (!after || after.currentLv < step.toLv) {
          // Out of skill points mid-way — stop cleanly
          break;
        }
      }
      const endPanel = findSkillPanel();
      if (endPanel && endPanel.tablist && originTabIdx >= 0) {
        await switchToTab(endPanel.tablist, endPanel.section, originTabIdx);
      }
      const finalPanel = findSkillPanel();
      const targetLi = finalPanel?.list.querySelector(`li[data-pq-sk-id="${CSS.escape(targetSkillId)}"]`);
      if (targetLi) flashSkillRow(targetLi);
    } finally {
      allocating = false;
      scheduleEnhance();
    }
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

  function ensureToolbar(panel, graph, { remainingPoints, totalPreviewed }) {
    let bar = panel.section.querySelector(':scope > .pq-sk-toolbar[data-pq-sk="toolbar"]');
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "pq-sk-toolbar";
      bar.dataset.pqSk = "toolbar";

      const modeBtn = document.createElement("button");
      modeBtn.type = "button";
      modeBtn.className = "xp-btn small pq-sk-mode-btn";
      modeBtn.addEventListener("click", () => {
        setTreeMode(!treeMode);
        void enhanceVisiblePanel();
      });

      const ptsBadge = document.createElement("span");
      ptsBadge.className = "pq-sk-pts-pill";

      const hint = document.createElement("span");
      hint.className = "pq-sk-hint";
      hint.textContent = "點擊前置／後續技能可快速跳轉";

      bar.append(modeBtn, ptsBadge, hint);
      panel.section.append(bar);
    }

    const modeBtn = bar.querySelector(".pq-sk-mode-btn");
    const nextModeLabel = treeMode ? "🌳 技能樹排列" : "📋 原版清單";
    if (modeBtn.textContent !== nextModeLabel) modeBtn.textContent = nextModeLabel;
    modeBtn.setAttribute("aria-pressed", String(treeMode));
    modeBtn.title = treeMode ? "目前依前置→後續分支縮排顯示；點擊切回原版順序" : "點擊切換為技能樹分支排列";

    const ptsBadge = bar.querySelector(".pq-sk-pts-pill");
    let ptsText = "";
    if (remainingPoints != null) {
      ptsText = totalPreviewed > 0
        ? `剩餘技能點：${remainingPoints}（預覽 -${totalPreviewed}）`
        : `剩餘技能點：${remainingPoints}`;
    } else if (totalPreviewed > 0) {
      ptsText = `已預覽 +${totalPreviewed} 點`;
    }
    ptsBadge.hidden = !ptsText;
    if (ptsBadge.textContent !== ptsText) ptsBadge.textContent = ptsText;
  }

  function updateRowButtons(info, node, graph, levels, remainingPoints) {
    if (!info.headerRow) return;
    let btn = info.headerRow.querySelector(':scope > button[data-pq-sk="action"]');

    const canMax = !info.plusBtn.disabled && info.maxLv > 1 && info.currentLv < info.maxLv;
    let prereqPlan = null;
    if (
      !canMax
      && info.plusBtn.disabled
      && info.currentLv < info.maxLv
      && !info.isSpecialTag
      && node
      && node.prereqs.length > 0
      && node.questJobLv == null
    ) {
      const plan = planPrereqSteps(graph, levels, node.id);
      if (plan.ok && plan.steps.length > 0) {
        prereqPlan = plan;
      }
    }

    if (!canMax && !prereqPlan) {
      if (btn) btn.remove();
      return;
    }

    if (!btn) {
      btn = document.createElement("button");
      btn.type = "button";
      btn.dataset.pqSk = "action";
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const mode = btn.dataset.pqSkMode;
        const sid = btn.dataset.pqSkTarget;
        if (!sid) return;
        if (mode === "max") {
          void runMaxOutSkill(sid, Number(btn.dataset.pqSkMaxLv) || 10);
        } else if (mode === "prereq") {
          void runFillPrereqs(currentGraph, sid);
        }
      });
      info.headerRow.append(btn);
    }

    if (canMax) {
      const need = info.maxLv - info.currentLv;
      const effNeed = remainingPoints != null ? Math.min(need, remainingPoints) : need;
      btn.className = "xp-btn small h-7 shrink-0 pq-sk-action-btn pq-sk-max-btn";
      btn.dataset.pqSkMode = "max";
      btn.dataset.pqSkTarget = node ? node.id : "";
      btn.dataset.pqSkMaxLv = String(info.maxLv);
      btn.disabled = allocating;
      const txt = "點滿";
      if (btn.textContent !== txt) btn.textContent = txt;
      btn.title = effNeed < need
        ? `一鍵預覽點到底（剩餘技能點可 +${effNeed} 級；按「確定」才會正式學習）`
        : `一鍵預覽點到滿級 Lv ${info.maxLv}（消耗 ${need} 點；按「確定」才會正式學習）`;
      btn.setAttribute("aria-label", `${info.skillName} 一鍵點滿`);
    } else if (prereqPlan) {
      const noPts = remainingPoints != null && remainingPoints <= 0;
      btn.className = "xp-btn small h-7 shrink-0 pq-sk-action-btn pq-sk-prereq-btn";
      btn.dataset.pqSkMode = "prereq";
      btn.dataset.pqSkTarget = node.id;
      btn.disabled = allocating || noPts;
      const txt = `補前置(${prereqPlan.totalCost})`;
      if (btn.textContent !== txt) btn.textContent = txt;
      const stepDesc = prereqPlan.steps.map((s) => `${s.name} Lv${s.toLv}`).join(" → ");
      btn.title = noPts
        ? `剩餘技能點不足（需要 ${prereqPlan.totalCost} 點：${stepDesc}）`
        : `自動預覽補齊前置技能（共需 ${prereqPlan.totalCost} 點）：${stepDesc}`;
      btn.setAttribute("aria-label", `${info.skillName} 自動補齊前置技能`);
    }
  }

  function updateRowMeta(info, node, currentTierIndex, levels) {
    let meta = info.li.querySelector(':scope > .pq-sk-meta[data-pq-sk="meta"]');
    const hasPrereqs = node && node.prereqs.length > 0;
    const hasUnlocks = node && node.unlocks.length > 0;
    if (!hasPrereqs && !hasUnlocks) {
      if (meta) meta.remove();
      return;
    }

    const sigParts = [
      `lv:${info.currentLv}`,
      ...(node.prereqs.map((p) => `p:${p.id}:${levels[p.id] || 0}/${p.needLv}`)),
      ...(node.unlocks.map((u) => `u:${u.id}:${u.needLv}:${levels[u.id] || 0}`)),
    ];
    const sig = sigParts.join("|");
    if (meta && meta.dataset.pqSkSig === sig) return;

    if (!meta) {
      meta = document.createElement("div");
      meta.className = "pq-sk-meta";
      meta.dataset.pqSk = "meta";
      info.li.append(meta);
    }
    meta.dataset.pqSkSig = sig;
    meta.replaceChildren();

    const makeGroup = (kindLabel, kindClass, chips) => {
      const line = document.createElement("div");
      line.className = `pq-sk-line pq-sk-line-${kindClass}`;
      const tag = document.createElement("span");
      tag.className = "pq-sk-line-label";
      tag.textContent = kindLabel;
      line.append(tag);
      for (const chip of chips) line.append(chip);
      return line;
    };

    if (hasPrereqs) {
      const chips = node.prereqs.map((p) => {
        const pCur = levels[p.id] || 0;
        const met = pCur >= p.needLv;
        const cross = p.tierIndex !== currentTierIndex;
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = `pq-sk-chip ${met ? "is-met" : "is-unmet"}`;
        const tierTag = cross ? `[${p.tierJobName}] ` : "";
        chip.textContent = met
          ? `✓ ${tierTag}${p.name} Lv${p.needLv}`
          : `${tierTag}${p.name} Lv${pCur}/${p.needLv}`;
        chip.title = cross
          ? `點擊切換至「${p.tierJobName}」檢視前置技能：${p.name}`
          : `點擊跳至前置技能：${p.name}`;
        chip.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          void jumpToSkill(p.id, p.tierIndex);
        });
        return chip;
      });
      meta.append(makeGroup("前置", "prereq", chips));
    }

    if (hasUnlocks) {
      const chips = node.unlocks.map((u) => {
        const satisfied = info.currentLv >= u.needLv;
        const uCur = levels[u.id] || 0;
        const cross = u.tierIndex !== currentTierIndex;
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = `pq-sk-chip ${satisfied ? "is-unlocked" : "is-downstream"}`;
        const tierTag = cross ? `[${u.tierJobName}] ` : "";
        const learnedTag = uCur > 0 ? ` · 已Lv${uCur}` : "";
        chip.textContent = satisfied
          ? `✓ ${tierTag}${u.name} (需Lv${u.needLv}${learnedTag})`
          : `▸ ${tierTag}${u.name} (需Lv${u.needLv}${learnedTag})`;
        chip.title = cross
          ? `此技能解鎖「${u.tierJobName}」後續技能：${u.name}（需本技能 Lv ${u.needLv}）· 點擊跳轉`
          : `解鎖後續技能：${u.name}（需本技能 Lv ${u.needLv}）· 點擊跳轉`;
        chip.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          void jumpToSkill(u.id, u.tierIndex);
        });
        return chip;
      });
      meta.append(makeGroup("後續", "unlock", chips));
    }
  }

  async function enhanceVisiblePanel() {
    if (enhancing) return;
    const panel = findSkillPanel();
    if (!panel) return;

    const ok = await ensureCatalogs();
    if (!ok || !skillTreesCache) return;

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
      const activeTier = rowInfos[0]?.tier || graph.tiers[graph.tiers.length - 1];
      const currentTierIndex = activeTier ? activeTier.tierIndex : 0;
      const { levels, hasPreviewBar } = buildCurrentLevels(graph, rowInfos);

      // Compute remaining skill points (DOM oN takes precedence; fallback to snapshot - previewed)
      let totalPreviewed = 0;
      if (hasPreviewBar && liveSnapshot?.character?.skills) {
        for (const [sid, lv] of Object.entries(levels)) {
          const node = graph.nodes.get(sid);
          if (node?.questJobLv != null) continue;
          const base = Math.max(0, Math.floor(Number(liveSnapshot.character.skills[sid]) || 0));
          if (lv > base) totalPreviewed += lv - base;
        }
      }
      let remainingPoints = detectRemainingPointsFromDom();
      if (remainingPoints == null && typeof liveSnapshot?.character?.skillPoints === "number") {
        remainingPoints = Math.max(0, liveSnapshot.character.skillPoints - totalPreviewed);
      }

      freshPanel.section.classList.add("pq-sk-panel");
      freshPanel.list.classList.add("pq-sk-list");
      freshPanel.list.classList.toggle("pq-sk-tree-mode", treeMode);

      ensureToolbar(freshPanel, graph, { remainingPoints, totalPreviewed });

      const layout = activeTier ? computeTierTreeLayout(activeTier.entries, graph) : new Map();

      for (const info of rowInfos) {
        const node = info.skillId ? graph.nodes.get(info.skillId) : null;
        info.li.classList.add("pq-sk-row");
        if (info.skillId) info.li.dataset.pqSkId = info.skillId;

        const lay = info.skillId ? layout.get(info.skillId) : null;
        if (treeMode && lay) {
          info.li.style.order = String(lay.order);
          info.li.style.setProperty("--pq-sk-depth", String(Math.min(lay.depth, 4)));
          info.li.classList.toggle("pq-sk-is-child", lay.depth > 0);
          info.li.classList.toggle("pq-sk-has-children", lay.hasInTabChildren);
        } else {
          info.li.style.order = "";
          info.li.style.removeProperty("--pq-sk-depth");
          info.li.classList.remove("pq-sk-is-child", "pq-sk-has-children");
        }

        if (!info.li.dataset.pqSkHoverBound) {
          info.li.dataset.pqSkHoverBound = "1";
          info.li.addEventListener("mouseenter", () => {
            const p = findSkillPanel();
            if (p && currentGraph && info.li.dataset.pqSkId) {
              applyHoverHighlights(p.list, currentGraph, info.li.dataset.pqSkId);
            }
          });
          info.li.addEventListener("mouseleave", () => {
            const p = findSkillPanel();
            if (p) clearHoverHighlights(p.list);
          });
        }

        updateRowButtons(info, node, graph, levels, remainingPoints);
        updateRowMeta(info, node, currentTierIndex, levels);
      }
    } finally {
      enhancing = false;
    }
  }

  function scheduleEnhance() {
    if (enhancing) return;
    if (scheduleTimer) return;
    scheduleTimer = window.setTimeout(() => {
      scheduleTimer = 0;
      void enhanceVisiblePanel();
    }, 30);
  }

  const observer = new MutationObserver((mutations) => {
    if (enhancing) return;
    for (const m of mutations) {
      const t = m.target;
      if (t && t.nodeType === 1 && t.closest?.('[data-pq-sk], #pq-ctx-menu, #pq-ctx-toast')) continue;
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
