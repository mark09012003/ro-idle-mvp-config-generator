(function (root) {
  const TIER_PREFIXES = ["初學", "一轉", "二轉", "三轉"];
  const VIEW_MODE_STORAGE_KEY = "pq_sk_view_mode_v2";
  const SHOW_NOVICE_STORAGE_KEY = "pq_sk_show_novice_v1";

  function isNoviceJobId(jobId) {
    return jobId === "novice" || jobId === "novice_high";
  }

  function hasCollapsibleNoviceTier(graph) {
    return Boolean(graph && Array.isArray(graph.tiers) && graph.tiers.length >= 3 && isNoviceJobId(graph.tiers[0]?.jobId));
  }

  function getVisibleTiers(graph, showNovice = false) {
    if (!graph || !Array.isArray(graph.tiers)) return [];
    if (!showNovice && hasCollapsibleNoviceTier(graph)) {
      return graph.tiers.filter((t) => !isNoviceJobId(t.jobId));
    }
    return graph.tiers;
  }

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
          minJobLv: entry.minJobLv != null ? Number(entry.minJobLv) : null,
          questOneOf: Array.isArray(entry.questOneOf) ? entry.questOneOf.map(String) : null,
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
    if (node.minJobLv != null && typeof jobLv === "number" && Number.isFinite(jobLv) && jobLv < node.minJobLv) {
      return {
        kind: "locked",
        lockedBy: "min_job_lv",
        reason: `需要 Job Lv ${node.minJobLv}（目前 ${jobLv}）`,
        quest: node.questJobLv != null,
      };
    }
    if (Array.isArray(node.questOneOf) && node.questOneOf.length) {
      const taken = node.questOneOf.find((oid) => (Number(levels?.[oid]) || 0) > 0);
      if (taken) {
        return {
          kind: "locked",
          lockedBy: "quest_one_of",
          reason: "任務技能只能學其中一種",
          quest: true,
        };
      }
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
      if (node.minJobLv != null && typeof jobLv === "number" && Number.isFinite(jobLv) && jobLv < node.minJobLv) {
      return {
        kind: "locked",
        lockedBy: "min_job_lv",
        reason: `需要 Job Lv ${node.minJobLv}（目前 ${jobLv}）`,
        quest: node.questJobLv != null,
      };
    }
    if (Array.isArray(node.questOneOf) && node.questOneOf.length) {
      const taken = node.questOneOf.find((oid) => (Number(levels?.[oid]) || 0) > 0);
      if (taken) {
        return {
          kind: "locked",
          lockedBy: "quest_one_of",
          reason: "任務技能只能學其中一種",
          quest: true,
        };
      }
    }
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

  // Exact mirror of playpq.com sm(character): 1st-job points required before 2nd-job skills can be committed
  function computeFirstJobQuota(skillTrees, graph, levels, remainingPoints, jobLv) {
    if (!skillTrees || !graph || !graph.jobId) return null;
    const job = skillTrees[graph.jobId];
    const fromId = job?.from;
    if (!fromId || fromId === "novice" || fromId === "novice_high") return null;
    const fromJob = skillTrees[fromId];
    if (!fromJob || !Array.isArray(fromJob.entries)) return null;
    if (typeof remainingPoints !== "number" || !Number.isFinite(remainingPoints)) return null;
    if (typeof jobLv !== "number" || !Number.isFinite(jobLv) || jobLv < 1) return null;

    const lvMap = levels && typeof levels === "object" ? levels : {};
    const firstEntries = fromJob.entries.filter((e) => e.id !== "NV_BASIC" && e.questJobLv == null);
    const allEntries = (job.entries || []).filter((e) => e.id !== "NV_BASIC" && e.questJobLv == null);
    const totalPool = allEntries.reduce((sum, e) => sum + Math.max(0, Math.floor(Number(lvMap[e.id]) || 0)), remainingPoints);
    const required = Math.min(49, Math.max(0, totalPool - (jobLv - 1)));
    const spent = firstEntries.reduce((sum, e) => sum + Math.max(0, Math.floor(Number(lvMap[e.id]) || 0)), 0);
    const remaining = Math.max(0, required - spent);
    const firstTierIndex = graph.tiers.find((t) => t.jobId === fromId)?.tierIndex ?? 1;
    return { required, spent, remaining, met: spent >= required, firstTierIndex, firstJobId: fromId };
  }

  // Build server-valid learnSkills array: tier 0 -> tier 1 (all 1st-job pts first!) -> tier 2+ in topological order
  function buildCommitSkillList(graph, baseSkills, targetLevels) {
    if (!graph) return [];
    const base = baseSkills && typeof baseSkills === "object" ? baseSkills : {};
    const target = targetLevels && typeof targetLevels === "object" ? targetLevels : {};
    const cur = {};
    for (const [id, lv] of Object.entries(base)) cur[id] = Math.max(0, Math.floor(Number(lv) || 0));

    const out = [];
    for (const tier of graph.tiers) {
      const pending = new Set();
      for (const e of tier.entries) {
        const want = Math.max(0, Math.floor(Number(target[e.id]) || 0));
        const have = cur[e.id] || 0;
        if (want > have) pending.add(e.id);
      }
      let guard = 0;
      while (pending.size > 0 && guard < 100) {
        guard += 1;
        let progressed = false;
        for (const sid of [...pending]) {
          const node = graph.nodes.get(sid);
          if (!node) { pending.delete(sid); continue; }
          const want = Math.max(0, Math.floor(Number(target[sid]) || 0));
          const reqMet = node.prereqs.every((p) => (cur[p.id] || 0) >= p.needLv);
          if (!reqMet) continue;
          const have = cur[sid] || 0;
          for (let lv = have; lv < want; lv += 1) {
            out.push(sid);
            cur[sid] = lv + 1;
          }
          pending.delete(sid);
          progressed = true;
        }
        if (!progressed) break;
      }
    }
    return out;
  }

  function computeSkillMinTarget(graph, baseSkills, levels, skillId) {
    const baseLv = Math.max(0, Math.floor(Number(baseSkills?.[skillId]) || 0));
    const curLv = Math.max(0, Math.floor(Number(levels?.[skillId]) || 0));
    const node = graph?.nodes?.get(skillId);
    let downstreamReq = 0;
    if (node) {
      for (const u of node.unlocks) {
        if ((Number(levels?.[u.id]) || 0) > 0 && u.needLv > downstreamReq) {
          downstreamReq = u.needLv;
        }
      }
    }
    const floor = Math.max(baseLv, downstreamReq);
    // If currently above downstream floor, drop to floor first (preserving downstream skills);
    // otherwise drop all the way to committed baseLv.
    const nextLv = curLv > floor ? floor : baseLv;
    return { baseLv, downstreamReq, floor, nextLv };
  }

  function listNextJobBranches(skillTrees, jobId) {
    if (!skillTrees || typeof skillTrees !== "object" || !jobId) return [];
    const cur = skillTrees[jobId];
    if (!cur) return [];
    // Only offer 2nd-job preview for 1st-job characters (novice always changes at Job 10)
    if (jobId === "novice" || jobId === "novice_high") return [];
    const out = [];
    for (const j of Object.values(skillTrees)) {
      if (!j || j.from !== jobId) continue;
      const minChange = j.minChangeJobLv != null ? Number(j.minChangeJobLv) : 40;
      if (minChange < 40) continue;
      out.push({
        id: String(j.id),
        name: String(j.name || j.id),
        maxJobLv: Number(j.maxJobLv) || 50,
        minChangeJobLv: minChange,
      });
    }
    return out;
  }

  function computeJobChangeAdvice(skillTrees, previewGraph, levels, currentJobLv) {
    if (!skillTrees || !previewGraph || !previewGraph.jobId) return null;
    const secondJob = skillTrees[previewGraph.jobId];
    if (!secondJob || !secondJob.from) return null;
    const firstJob = skillTrees[secondJob.from];
    if (!firstJob) return null;

    const firstTier = previewGraph.tiers.find((t) => t.jobId === firstJob.id);
    const secondTier = previewGraph.tiers.find((t) => t.jobId === secondJob.id);
    if (!firstTier || !secondTier) return null;

    const firstMaxJobLv = Number(firstJob.maxJobLv) || 50;
    const firstMaxPts = Math.max(1, firstMaxJobLv - 1);
    const secondMaxJobLv = Number(secondJob.maxJobLv) || 50;
    const secondMaxPts = Math.max(1, secondMaxJobLv - 1);
    const minChangeJobLv = Number(secondJob.minChangeJobLv) || 40;
    const minChangePts = Math.max(0, minChangeJobLv - 1);

    const lvMap = levels && typeof levels === "object" ? levels : {};
    let firstSpent = 0;
    for (const e of firstTier.entries) {
      if (e.id === "NV_BASIC" || e.questJobLv != null) continue;
      firstSpent += Math.max(0, Math.floor(Number(lvMap[e.id]) || 0));
    }
    let secondSpent = 0;
    for (const e of secondTier.entries) {
      if (e.questJobLv != null) continue;
      secondSpent += Math.max(0, Math.floor(Number(lvMap[e.id]) || 0));
    }

    const totalSpent = firstSpent + secondSpent;
    const totalMaxPts = firstMaxPts + secondMaxPts;
    const recommendedJobLv = Math.max(minChangeJobLv, Math.min(firstMaxJobLv, firstSpent + 1));
    const earlyLossAt40 = Math.max(0, Math.min(firstSpent, firstMaxPts) - minChangePts);
    const borrowFromSecond = Math.max(0, firstSpent - firstMaxPts);
    const secondPoolCap = Math.max(0, secondMaxPts - borrowFromSecond);
    const overflow = Math.max(0, totalSpent - totalMaxPts);
    const spareAtRecommended = Math.max(0, (recommendedJobLv - 1) - firstSpent);
    const minBuildJobLv = Math.max(minChangeJobLv, Math.min(firstMaxJobLv, (totalSpent - secondMaxPts) + 1));

    const hasCurJobLv = typeof currentJobLv === "number" && Number.isFinite(currentJobLv) && currentJobLv >= 1;
    const levelsToGo = hasCurJobLv ? Math.max(0, recommendedJobLv - currentJobLv) : null;
    const alreadyReached = hasCurJobLv ? currentJobLv >= recommendedJobLv : false;

    return {
      firstJobId: firstJob.id,
      firstJobName: firstJob.name || firstJob.id,
      firstTierIndex: firstTier.tierIndex,
      secondJobId: secondJob.id,
      secondJobName: secondJob.name || secondJob.id,
      secondTierIndex: secondTier.tierIndex,
      firstMaxJobLv,
      firstMaxPts,
      secondMaxJobLv,
      secondMaxPts,
      minChangeJobLv,
      minChangePts,
      firstSpent,
      secondSpent,
      totalSpent,
      totalMaxPts,
      recommendedJobLv,
      minBuildJobLv,
      earlyLossAt40,
      borrowFromSecond,
      secondPoolCap,
      overflow,
      spareAtRecommended,
      currentJobLv: hasCurJobLv ? currentJobLv : null,
      levelsToGo,
      alreadyReached,
    };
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
    computeFirstJobQuota,
    buildCommitSkillList,
    computeSkillMinTarget,
    listNextJobBranches,
    computeJobChangeAdvice,
    hasCollapsibleNoviceTier,
    getVisibleTiers,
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
  let liveCharId = null;
  const charIdByName = new Map();
  let lastSnapSig = "";
  let snapshotFetchInflight = null;
  let currentGraph = null;
  let currentRealJobId = null;
  let localPreviewList = [];
  let previewTargetJobId = null;
  let simPreviewList = [];
  let observedLevelsByChar = new Map();
  let pinnedSkillIds = new Set();
  let viewMode = "columns"; // "columns" (clean multi-col like ro.ntome.com) | "native"
  let showNoviceCol = false; // Default hidden once 2nd job (3+ tiers); user can toggle via checkbox
  let enhancing = false;
  let allocating = false;
  let committing = false;
  let commitError = "";
  let scheduleTimer = 0;
  let tooltipEl = null;
  let hoveredSkillId = null;
  const skillIconUrls = new Map();
  const skillIconChecked = new Set();
  let skillIconLoading = false;
  let skillIconEpoch = 0;

  try {
    const savedMode = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    if (savedMode === "native") viewMode = "native";
    const savedNovice = window.localStorage.getItem(SHOW_NOVICE_STORAGE_KEY);
    if (savedNovice === "1") showNoviceCol = true;
  } catch {}

  function setShowNoviceCol(next) {
    showNoviceCol = Boolean(next);
    try {
      window.localStorage.setItem(SHOW_NOVICE_STORAGE_KEY, showNoviceCol ? "1" : "0");
    } catch {}
    hideTooltip();
  }

  function setViewMode(next) {
    viewMode = next === "native" ? "native" : "columns";
    if (viewMode === "native") {
      localPreviewList = [];
      previewTargetJobId = null;
      simPreviewList = [];
      commitError = "";
    }
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, viewMode);
    } catch {}
    hideTooltip();
  }

  function isPreviewSimActive() {
    return viewMode === "columns" && Boolean(previewTargetJobId);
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
          skillDetailsCache = res.catalogs.skillDetails && typeof res.catalogs.skillDetails === "object"
            ? res.catalogs.skillDetails
            : {};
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

  async function ensureFallbackSnapshot() {
    if ((liveSnapshot?.character?.skills && liveCharId) || snapshotFetchInflight) return;
    snapshotFetchInflight = (async () => {
      try {
        const cid = await resolveActiveCharId();
        if (!cid || liveSnapshot?.character?.skills) return;
        const sRes = await fetch(`/api/characters/${encodeURIComponent(cid)}?deferCatchup=1`, {
          credentials: "same-origin",
          signal: AbortSignal.timeout(10000),
        });
        if (!sRes.ok) return;
        const sData = await sRes.json();
        if (sData?.snapshot?.character && !liveSnapshot) {
          liveSnapshot = sData.snapshot;
          liveCharId = String(cid);
          scheduleEnhance();
        }
      } catch {}
    })().finally(() => {
      snapshotFetchInflight = null;
    });
  }

  async function loadSkillIconsForGraph(graph) {
    if (!graph || skillIconLoading || typeof indexedDB === "undefined") return;
    const missingIds = [...graph.nodes.keys()].filter((id) => !skillIconChecked.has(id));
    if (!missingIds.length) return;
    skillIconLoading = true;
    try {
      if (typeof indexedDB.databases === "function") {
        const dbs = await indexedDB.databases().catch(() => null);
        if (Array.isArray(dbs) && !dbs.some((d) => d && d.name === "norn-resource-pack")) {
          for (const id of missingIds) skillIconChecked.add(id);
          return;
        }
      }
      const cur = await new Promise((resolve) => {
        let aborted = false;
        const req = indexedDB.open("norn-resource-pack", 1);
        req.onupgradeneeded = () => {
          aborted = true;
          try { req.transaction?.abort(); } catch {}
        };
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
        req.onsuccess = () => {
          const db = req.result;
          if (aborted || !db.objectStoreNames.contains("packs")) {
            db.close();
            resolve(null);
            return;
          }
          try {
            const tx = db.transaction("packs", "readonly");
            const getReq = tx.objectStore("packs").get("current");
            tx.oncomplete = () => { db.close(); resolve(getReq.result || null); };
            tx.onerror = () => { db.close(); resolve(null); };
            tx.onabort = () => { db.close(); resolve(null); };
          } catch {
            db.close();
            resolve(null);
          }
        };
      });
      for (const id of missingIds) skillIconChecked.add(id);
      if (!cur || cur.enabled === false) return;
      const fileMap = cur.files instanceof Map ? cur.files : (cur.data instanceof Map ? cur.data : null);
      if (!fileMap) return;
      let loadedAny = false;
      for (const id of missingIds) {
        const raw = fileMap.get(`client/skill/${id}.png`)
          || fileMap.get(`client/skill/${id.toLowerCase()}.png`);
        if (!raw) continue;
        let blob = null;
        if (raw instanceof Blob) {
          blob = raw;
        } else if (raw instanceof Uint8Array || raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) {
          blob = new Blob([raw], { type: "image/png" });
        }
        if (!blob || !blob.size) continue;
        const url = URL.createObjectURL(blob);
        skillIconUrls.set(id, url);
        loadedAny = true;
      }
      if (loadedAny) {
        skillIconEpoch += 1;
        scheduleEnhance();
      }
    } catch {
      for (const id of missingIds) skillIconChecked.add(id);
    } finally {
      skillIconLoading = false;
    }
  }

  function harvestIconsFromNativeRows(rowInfos) {
    let added = false;
    for (const info of rowInfos) {
      if (!info.skillId || skillIconUrls.has(info.skillId)) continue;
      const img = info.headerRow?.querySelector("img[src]");
      const src = img?.getAttribute("src") || img?.src || "";
      if (src) {
        skillIconUrls.set(info.skillId, src);
        added = true;
      }
    }
    if (added) skillIconEpoch += 1;
  }

  if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.pq_cat_meta_v1) {
        skillTreesCache = null;
        skillLabelsCache = null;
        skillDetailsCache = null;
        skillIconChecked.clear();
        scheduleEnhance();
      }
    });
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
    if (msg.type === "snapshot" && msg.snapshot && msg.snapshot.character) {
      const ch = msg.snapshot.character;
      const incomingId = msg.characterId ?? ch.id ?? null;
      const nextId = incomingId != null ? String(incomingId) : liveCharId;
      if (nextId && ch.name) charIdByName.set(String(ch.name), nextId);
      const nextSig = JSON.stringify([nextId, ch.job, ch.jobLv, ch.skillPoints, ch.skills || {}]);
      if (nextSig === lastSnapSig) return;
      const prevId = liveCharId;
      const prevSkillsJson = liveSnapshot ? JSON.stringify(liveSnapshot.character.skills || {}) : "";
      const nextSkillsJson = JSON.stringify(ch.skills || {});
      liveSnapshot = msg.snapshot;
      if (nextId) liveCharId = nextId;
      lastSnapSig = nextSig;
      if (prevId != null && nextId != null && String(prevId) !== String(nextId)) {
        observedLevelsByChar.clear();
        localPreviewList = [];
        previewTargetJobId = null;
        simPreviewList = [];
        pinnedSkillIds.clear();
        commitError = "";
      } else if (prevSkillsJson && prevSkillsJson !== nextSkillsJson) {
        localPreviewList = [];
        simPreviewList = [];
        commitError = "";
      }
      if (findSkillPanel()) scheduleEnhance();
    }
  });

  try {
    window.postMessage({ source: "ro-vault-ctx-req", type: "sync" }, window.location.origin);
  } catch {}

  function getCharKey() {
    return String(liveCharId || liveSnapshot?.character?.id || "dom");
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

  function detectJobLvFromDom() {
    const ps = document.querySelectorAll("p");
    for (const p of ps) {
      const txt = p.textContent || "";
      if (txt.includes("技能點：") && txt.includes("Job Lv")) {
        const m = txt.match(/Job\s*Lv\s*(\d+)/i);
        if (m) return Number(m[1]);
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

  function computeEffectiveState(graph, rowInfos, { isPreviewSim = false } = {}) {
    const hasNativePreviewBar = Boolean(document.querySelector('[role="region"][aria-label="技能點預覽"]'));
    if (viewMode === "native" && !hasNativePreviewBar) {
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
    for (const info of rowInfos) {
      if (!info.skillId) continue;
      const committed = Math.max(0, info.currentLv - info.previewAdded);
      if (!(info.skillId in baseSkills)) baseSkills[info.skillId] = committed;
    }

    const realJobLv = typeof liveSnapshot?.character?.jobLv === "number"
      ? liveSnapshot.character.jobLv
      : detectJobLvFromDom();

    if (isPreviewSim) {
      const secondJob = skillTreesCache?.[graph.jobId];
      const firstJob = secondJob?.from ? skillTreesCache?.[secondJob.from] : null;
      const firstMaxPts = Math.max(1, (Number(firstJob?.maxJobLv) || 50) - 1);
      const secondMaxJobLv = Number(secondJob?.maxJobLv) || 50;
      const secondMaxPts = Math.max(1, secondMaxJobLv - 1);
      let baseNonNoviceSpent = 0;
      for (const node of graph.nodes.values()) {
        if (node.id === "NV_BASIC" || node.questJobLv != null) continue;
        baseNonNoviceSpent += Math.max(0, Math.floor(Number(baseSkills[node.id]) || 0));
      }
      const nvBasicMissing = Math.max(0, 9 - Math.max(0, Math.floor(Number(baseSkills.NV_BASIC) || 0)));
      const simBasePoints = Math.max(0, (firstMaxPts + secondMaxPts) - baseNonNoviceSpent + nvBasicMissing);
      const sim = simulateSkillPreview(graph, baseSkills, simBasePoints, simPreviewList, {
        skillDetails: skillDetailsCache,
        jobLv: secondMaxJobLv,
      });
      simPreviewList = sim.validPreview;
      const jobChangeAdvice = computeJobChangeAdvice(skillTreesCache, graph, sim.levels, realJobLv);
      return {
        isPreviewSim: true,
        baseSkills,
        levels: sim.levels,
        addedBySkill: sim.addedBySkill,
        spentPoints: sim.spentPoints,
        remainingPoints: sim.remainingPoints,
        jobLv: realJobLv,
        evalJobLv: secondMaxJobLv,
        hasPreviewBar: true,
        firstJobQuota: null,
        draftHasSecondJob: false,
        jobChangeAdvice,
      };
    }

    const basePoints = typeof liveSnapshot?.character?.skillPoints === "number"
      ? liveSnapshot.character.skillPoints
      : detectRemainingPointsFromDom();
    const jobLv = realJobLv;

    if (viewMode === "native" && hasNativePreviewBar) {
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

    if (viewMode === "native") {
      const observed = getObservedLevelsMap();
      for (const info of rowInfos) {
        if (!info.skillId) continue;
        sim.levels[info.skillId] = info.currentLv;
        sim.addedBySkill[info.skillId] = info.previewAdded;
        if (hasNativePreviewBar) observed[info.skillId] = info.currentLv;
      }
    }

    const remainingPoints = viewMode === "native"
      ? (detectRemainingPointsFromDom() ?? sim.remainingPoints)
      : sim.remainingPoints;
    const firstJobQuota = computeFirstJobQuota(skillTreesCache, graph, sim.levels, remainingPoints, jobLv);

    let draftHasSecondJob = false;
    if (firstJobQuota) {
      for (const [sid, add] of Object.entries(sim.addedBySkill)) {
        if (!(add > 0)) continue;
        const n = graph.nodes.get(sid);
        if (n && n.tierIndex > firstJobQuota.firstTierIndex && n.questJobLv == null) {
          draftHasSecondJob = true;
          break;
        }
      }
    }

    return {
      isPreviewSim: false,
      baseSkills,
      levels: sim.levels,
      addedBySkill: sim.addedBySkill,
      spentPoints: sim.spentPoints,
      remainingPoints,
      jobLv,
      evalJobLv: jobLv,
      hasPreviewBar: localPreviewList.length > 0 || hasNativePreviewBar,
      firstJobQuota,
      draftHasSecondJob,
      jobChangeAdvice: null,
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

  // Instant draft allocation in 3-column mode (allows drafting 2nd-job skills before 1st-job quota is filled!)
  async function runSmartAllocate(skillId, mode) {
    if (allocating || committing || !currentGraph) return;
    const node = currentGraph.nodes.get(skillId);
    if (!node) return;
    const panel = findSkillPanel();
    if (!panel) return;
    commitError = "";

    const simActive = isPreviewSimActive();
    const rowInfos = collectMappedRows(panel, currentGraph);
    const eff = computeEffectiveState(currentGraph, rowInfos, { isPreviewSim: simActive });
    const curLv = eff.levels[skillId] || 0;
    if (curLv >= node.maxLv) return;

    const targetLv = mode === "max" ? node.maxLv : Math.min(node.maxLv, curLv + 1);
    const prereqPlan = planPrereqSteps(currentGraph, eff.levels, skillId);
    if (!prereqPlan.ok) return;

    if (viewMode === "columns") {
      const targetList = simActive ? simPreviewList : localPreviewList;
      const nextPreview = [...targetList];
      for (const step of prereqPlan.steps) {
        for (let k = 0; k < step.addLv; k += 1) nextPreview.push(step.id);
      }
      for (let lv = curLv; lv < targetLv; lv += 1) nextPreview.push(skillId);
      if (simActive) simPreviewList = nextPreview;
      else localPreviewList = nextPreview;
      await enhanceVisiblePanel();
      return;
    }

    allocating = true;
    try {
      for (const step of prereqPlan.steps) {
        const curPanel = findSkillPanel();
        if (!curPanel) break;
        await switchNativeTab(curPanel, step.tierIndex);
        const activePanel = findSkillPanel();
        if (!activePanel) break;
        await clickNativePlusUntil(activePanel, currentGraph, step.id, step.toLv);
        const afterRow = findNativeRowBySkill(activePanel, currentGraph, step.id);
        if (!afterRow || afterRow.currentLv < step.toLv) return;
      }
      const curPanel = findSkillPanel();
      if (!curPanel) return;
      await switchNativeTab(curPanel, node.tierIndex);
      const activePanel = findSkillPanel();
      if (!activePanel) return;
      await clickNativePlusUntil(activePanel, currentGraph, skillId, targetLv);
    } finally {
      allocating = false;
      await enhanceVisiblePanel();
    }
  }

  async function runRemoveOne(skillId) {
    if (allocating || committing || !currentGraph) return;
    const node = currentGraph.nodes.get(skillId);
    if (!node) return;
    commitError = "";

    if (viewMode === "columns") {
      const targetList = isPreviewSimActive() ? simPreviewList : localPreviewList;
      const idx = targetList.lastIndexOf(skillId);
      if (idx >= 0) {
        targetList.splice(idx, 1);
        await enhanceVisiblePanel();
      }
      return;
    }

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

  async function runClearSkillPreview(skillId) {
    if (allocating || committing || !currentGraph) return;
    const panel = findSkillPanel();
    if (!panel) return;
    commitError = "";
    if (viewMode === "columns") {
      const simActive = isPreviewSimActive();
      const rowInfos = collectMappedRows(panel, currentGraph);
      const eff = computeEffectiveState(currentGraph, rowInfos, { isPreviewSim: simActive });
      const { baseLv, nextLv } = computeSkillMinTarget(currentGraph, eff.baseSkills, eff.levels, skillId);
      const keepAdded = Math.max(0, nextLv - baseLv);
      const sourceList = simActive ? simPreviewList : localPreviewList;
      let seen = 0;
      const next = [];
      for (const id of sourceList) {
        if (id !== skillId) {
          next.push(id);
        } else if (seen < keepAdded) {
          next.push(id);
          seen += 1;
        }
      }
      if (next.length !== sourceList.length) {
        if (simActive) simPreviewList = next;
        else localPreviewList = next;
        await enhanceVisiblePanel();
      }
      return;
    }
  }

  async function runResetDraft() {
    if (committing) return;
    if (isPreviewSimActive()) {
      simPreviewList = [];
    } else {
      localPreviewList = [];
    }
    commitError = "";
    await enhanceVisiblePanel();
  }

  async function runCommitDraft() {
    if (committing || isPreviewSimActive() || !currentGraph || !localPreviewList.length) return;
    const panel = findSkillPanel();
    if (!panel) return;
    const rowInfos = collectMappedRows(panel, currentGraph);
    const eff = computeEffectiveState(currentGraph, rowInfos);
    if (eff.draftHasSecondJob && eff.firstJobQuota && !eff.firstJobQuota.met) {
      commitError = `一轉還差 ${eff.firstJobQuota.remaining} 點（已點 ${eff.firstJobQuota.spent} / 需 ${eff.firstJobQuota.required}）`;
      await enhanceVisiblePanel();
      return;
    }

    const orderedSkills = buildCommitSkillList(currentGraph, eff.baseSkills, eff.levels);
    if (!orderedSkills.length) {
      localPreviewList = [];
      await enhanceVisiblePanel();
      return;
    }

    committing = true;
    commitError = "";
    await enhanceVisiblePanel();
    try {
      const charId = await resolveActiveCharId();
      if (!charId) throw new Error("無法確認目前角色 ID，請稍後再試");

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
        body: JSON.stringify({ commandId, command: { type: "learnSkills", skills: orderedSkills } }),
        signal: AbortSignal.timeout(20000),
      });
      const text = await res.text();
      let body = {};
      try { body = text ? JSON.parse(text) : {}; } catch {}
      if (!res.ok) {
        throw new Error(body?.error?.message || `套用技能失敗（HTTP ${res.status}）`);
      }
      const view = body?.view && typeof body.view === "object" ? body.view : null;
      const snap = (view?.snapshot && typeof view.snapshot === "object")
        ? view.snapshot
        : (body?.snapshot && typeof body.snapshot === "object" ? body.snapshot : null);
      if (snap?.character) {
        liveSnapshot = snap;
        liveCharId = String(charId);
        const ch = snap.character;
        lastSnapSig = JSON.stringify([liveCharId, ch.job, ch.jobLv, ch.skillPoints, ch.skills || {}]);
      }
      if (view?.snapshot || snap) {
        try {
          window.postMessage({
            source: "ro-vault-cmd-view",
            characterId: String(charId),
            view: view?.snapshot ? view : { snapshot: snap },
          }, window.location.origin);
        } catch {}
      }
      localPreviewList = [];
      commitError = "";
    } catch (err) {
      commitError = err?.message || String(err);
    } finally {
      committing = false;
      await enhanceVisiblePanel();
    }
  }

  function clearChainHighlights(rootEl) {
    if (!rootEl) return;
    for (const el of rootEl.querySelectorAll(".pq-sk-hl-self, .pq-sk-hl-prereq, .pq-sk-hl-unlock")) {
      el.classList.remove("pq-sk-hl-self", "pq-sk-hl-prereq", "pq-sk-hl-unlock");
      delete el.dataset.pqReqBadge;
      delete el.dataset.pqUnlockBadge;
      const nameBox = el.querySelector(".pq-sk-card-name");
      if (nameBox) {
        delete nameBox.dataset.pqReqBadge;
        delete nameBox.dataset.pqUnlockBadge;
      }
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
      const nameBox = el.querySelector(".pq-sk-card-name");
      if (sid === skillId) {
        el.classList.add("pq-sk-hl-self");
      } else if (node.ancestors.has(sid)) {
        el.classList.add("pq-sk-hl-prereq");
        const reqLv = neededMap.get(sid);
        if (reqLv) {
          el.dataset.pqReqBadge = `需 ${reqLv}`;
          if (nameBox) nameBox.dataset.pqReqBadge = `需 ${reqLv}`;
        }
      } else if (node.descendants.has(sid)) {
        el.classList.add("pq-sk-hl-unlock");
        const unlockNeed = directUnlockLv.get(sid);
        const txt = unlockNeed ? `後續(需${unlockNeed})` : "後續";
        el.dataset.pqUnlockBadge = txt;
        if (nameBox) nameBox.dataset.pqUnlockBadge = txt;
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

  const SKILL_WEAPON_LABELS = Object.freeze({
    AC_DOUBLE: "弓",
    AC_SHOWER: "弓",
    AC_CHARGEARROW: "弓",
    HT_PHANTASMIC: "弓",
    SN_SHARPSHOOTING: "弓",
    AS_SONICBLOW: "拳刃",
    AS_GRIMTOOTH: "拳刃",
    BA_MUSICALSTRIKE: "樂器",
    BA_DISSONANCE: "樂器",
    BA_WHISTLE: "樂器／鞭子",
    BA_ASSASSINCROSS: "樂器／鞭子",
    BA_POEMBRAGI: "樂器／鞭子",
    BA_APPLEIDUN: "樂器／鞭子",
    BD_ENCORE: "樂器／鞭子",
    BD_LULLABY: "樂器／鞭子",
    BD_RICHMANKIM: "樂器／鞭子",
    BD_ETERNALCHAOS: "樂器／鞭子",
    BD_DRUMBATTLEFIELD: "樂器／鞭子",
    BD_RINGNIBELUNGEN: "樂器／鞭子",
    BD_ROKISWEIL: "樂器／鞭子",
    BD_INTOABYSS: "樂器／鞭子",
    BD_SIEGFRIED: "樂器／鞭子",
    CG_ARROWVULCAN: "樂器／鞭子",
    CG_MOONLIT: "樂器／鞭子",
    CG_HERMODE: "樂器／鞭子",
    DC_THROWARROW: "鞭子",
    DC_UGLYDANCE: "鞭子",
    DC_HUMMING: "樂器／鞭子",
    DC_DONTFORGETME: "樂器／鞭子",
    DC_FORTUNEKISS: "樂器／鞭子",
    DC_SERVICEFORYOU: "樂器／鞭子",
    BS_HAMMERFALL: "短劍／單手劍／斧／鈍器",
    BS_ADRENALINE: "斧／鈍器",
    CR_SPEARQUICKEN: "雙手矛",
    KN_PIERCE: "長矛",
    KN_BRANDISHSPEAR: "長矛",
    KN_SPEARSTAB: "長矛",
    KN_SPEARBOOMERANG: "長矛",
    KN_TWOHANDQUICKEN: "雙手劍",
    LK_PARRYING: "雙手劍",
    LK_SPIRALPIERCE: "長矛",
    LK_JOINTBEAT: "長矛",
    NJ_HUUMA: "風魔飛鏢",
    GS_FLING: "槍械",
    GS_TRIPLEACTION: "子彈槍械",
    GS_BULLSEYE: "子彈槍械",
    GS_MADNESSCANCEL: "槍械",
    GS_ADJUSTMENT: "槍械",
    GS_MAGICALBULLET: "槍械",
    GS_CRACKER: "槍械",
    GS_SINGLEACTION: "槍械",
    GS_SNAKEEYE: "槍械",
    GS_CHAINACTION: "左輪",
    GS_TRACKING: "左輪／來福",
    GS_DISARM: "左輪／來福",
    GS_PIERCINGSHOT: "左輪／來福",
    GS_RAPIDSHOWER: "左輪",
    GS_DESPERADO: "左輪",
    GS_GATLINGFEVER: "格林",
    GS_DUST: "霰彈",
    GS_FULLBUSTER: "霰彈",
    GS_SPREADATTACK: "霰彈",
    GS_GROUNDDRIFT: "榴彈槍",
  });

  function renderDetailBody(container, node, curLv, state, levels, { compactHint = false } = {}) {
    container.replaceChildren();
    const weaponLabel = SKILL_WEAPON_LABELS[node.id] || "";
    if (weaponLabel) {
      const pw = document.createElement("div");
      pw.className = "pq-sk-desc-row";
      const tw = document.createElement("span");
      tw.className = "pq-sk-desc-tag is-weapon";
      tw.textContent = "限定武器";
      pw.append(tw, document.createTextNode(weaponLabel));
      container.append(pw);
    }
    const detail = skillDetailsCache?.[node.id] || null;
    const descs = Array.isArray(detail?.descs) ? detail.descs : [];
    const curDesc = curLv > 0 && descs[curLv - 1] ? descs[curLv - 1] : "";
    const nextDesc = curLv < node.maxLv && descs[curLv] ? descs[curLv] : "";

    if (curDesc) {
      const p = document.createElement("div");
      p.className = "pq-sk-desc-row";
      const tag = document.createElement("span");
      tag.className = "pq-sk-desc-tag";
      tag.textContent = `目前 Lv${curLv}`;
      p.append(tag, document.createTextNode(curDesc));
      container.append(p);
    }
    if (nextDesc) {
      const p = document.createElement("div");
      p.className = "pq-sk-desc-row";
      const tag = document.createElement("span");
      tag.className = "pq-sk-desc-tag is-next";
      tag.textContent = `下一級 Lv${curLv + 1}`;
      p.append(tag, document.createTextNode(nextDesc));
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
      foot.textContent = "點擊卡片固定說明 · 點 ＋／滿 會自動補前置";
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
    const headLeft = document.createElement("span");
    headLeft.className = "pq-sk-tooltip-title-wrap";
    const iconSrc = skillIconUrls.get(node.id);
    if (iconSrc) {
      const img = document.createElement("img");
      img.className = "pq-sk-icon";
      img.src = iconSrc;
      img.alt = "";
      img.width = 22;
      img.height = 22;
      headLeft.append(img);
    }
    const title = document.createElement("strong");
    title.textContent = node.name;
    headLeft.append(title);
    const lvTag = document.createElement("span");
    lvTag.className = "pq-sk-tooltip-lv";
    lvTag.textContent = `Lv ${curLv} / ${node.maxLv}`;
    head.append(headLeft, lvTag);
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

  function ensureToolbar(panel, eff, nextBranches = [], displayGraph = null) {
    const { remainingPoints, spentPoints, isPreviewSim, jobChangeAdvice } = eff;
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

      const noviceToggle = document.createElement("label");
      noviceToggle.className = "pq-sk-novice-toggle";
      noviceToggle.title = "二轉後預設隱藏初學者欄以騰出空間，勾選可重新顯示初學者技能";
      const noviceCb = document.createElement("input");
      noviceCb.type = "checkbox";
      noviceCb.className = "pq-sk-novice-cb";
      noviceCb.addEventListener("change", () => {
        setShowNoviceCol(noviceCb.checked);
        void enhanceVisiblePanel();
      });
      noviceToggle.append(noviceCb, document.createTextNode("顯示初學"));

      const previewGroup = document.createElement("div");
      previewGroup.className = "pq-sk-preview-group";

      const ptsBadge = document.createElement("span");
      ptsBadge.className = "pq-sk-pts-pill";

      const hint = document.createElement("span");
      hint.className = "pq-sk-hint";

      bar.append(modeBtn, noviceToggle, previewGroup, ptsBadge, hint);
      panel.section.append(bar);
    }

    const modeBtn = bar.querySelector(".pq-sk-mode-btn");
    const nextLabel = viewMode === "columns" ? "並排模式" : "原版分頁";
    if (modeBtn.textContent !== nextLabel) modeBtn.textContent = nextLabel;
    modeBtn.setAttribute("aria-pressed", String(viewMode === "columns"));
    modeBtn.title = viewMode === "columns"
      ? "切換回遊戲原版分頁清單"
      : "切換為多欄並排技能配點";

    const noviceToggle = bar.querySelector(".pq-sk-novice-toggle");
    const noviceCb = bar.querySelector(".pq-sk-novice-cb");
    const canToggleNovice = viewMode === "columns" && hasCollapsibleNoviceTier(displayGraph);
    noviceToggle.hidden = !canToggleNovice;
    if (noviceCb && noviceCb.checked !== showNoviceCol) {
      noviceCb.checked = showNoviceCol;
    }

    const previewGroup = bar.querySelector(".pq-sk-preview-group");
    const showPreviewControls = viewMode === "columns" && Array.isArray(nextBranches) && nextBranches.length > 0;
    previewGroup.hidden = !showPreviewControls;
    const prevSig = JSON.stringify([showPreviewControls, previewTargetJobId, nextBranches.map((b) => [b.id, b.name])]);
    if (previewGroup.dataset.pqSig !== prevSig) {
      previewGroup.dataset.pqSig = prevSig;
      previewGroup.replaceChildren();
      if (showPreviewControls) {
        if (!previewTargetJobId) {
          const openBtn = document.createElement("button");
          openBtn.type = "button";
          openBtn.className = "xp-btn small pq-sk-preview-btn";
          openBtn.textContent = "預覽二轉（轉職試算）";
          openBtn.title = "試算二轉技能與前置需求，幫你判斷幾等二轉才不會少技能點數（不消耗真實點數）";
          openBtn.addEventListener("click", () => {
            previewTargetJobId = nextBranches[0].id;
            simPreviewList = [];
            commitError = "";
            void enhanceVisiblePanel();
          });
          previewGroup.append(openBtn);
        } else {
          for (const br of nextBranches) {
            const bBtn = document.createElement("button");
            bBtn.type = "button";
            bBtn.className = "xp-btn small pq-sk-branch-btn";
            bBtn.textContent = br.name;
            bBtn.setAttribute("aria-pressed", String(previewTargetJobId === br.id));
            bBtn.addEventListener("click", () => {
              if (previewTargetJobId === br.id) return;
              previewTargetJobId = br.id;
              simPreviewList = [];
              void enhanceVisiblePanel();
            });
            previewGroup.append(bBtn);
          }
          const exitBtn = document.createElement("button");
          exitBtn.type = "button";
          exitBtn.className = "xp-btn small pq-sk-preview-exit-btn";
          exitBtn.textContent = "退出預覽";
          exitBtn.addEventListener("click", () => {
            previewTargetJobId = null;
            simPreviewList = [];
            void enhanceVisiblePanel();
          });
          previewGroup.append(exitBtn);
        }
      }
    }

    const ptsBadge = bar.querySelector(".pq-sk-pts-pill");
    ptsBadge.classList.toggle("is-sim", Boolean(isPreviewSim));
    let ptsText = "";
    if (isPreviewSim && jobChangeAdvice) {
      ptsText = jobChangeAdvice.overflow > 0
        ? `二轉模擬 · 超出上限 ${jobChangeAdvice.overflow} 點`
        : `二轉模擬 · 建議 Job ${jobChangeAdvice.recommendedJobLv} 二轉`;
    } else if (remainingPoints != null) {
      ptsText = spentPoints > 0
        ? `剩餘 ${remainingPoints} 點（預覽 -${spentPoints}）`
        : `剩餘 ${remainingPoints} 點`;
    } else if (spentPoints > 0) {
      ptsText = `已預覽 +${spentPoints} 點`;
    }
    ptsBadge.hidden = !ptsText;
    if (ptsBadge.textContent !== ptsText) ptsBadge.textContent = ptsText;

    const hint = bar.querySelector(".pq-sk-hint");
    const nextHint = isPreviewSim
      ? "模擬模式不會消耗點數 · 點選想學的二轉與一轉技能試算轉職等級"
      : viewMode === "columns"
        ? "滑鼠移上亮前置／後續與說明 · 點擊卡片固定說明"
        : "點擊「點滿」可快速預覽點滿";
    if (hint.textContent !== nextHint) hint.textContent = nextHint;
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

    const visibleTiers = getVisibleTiers(graph, showNoviceCol);
    const boardSig = JSON.stringify([
      graph.jobId,
      Boolean(eff.isPreviewSim),
      showNoviceCol,
      visibleTiers.map((t) => t.jobId),
      eff.remainingPoints,
      eff.spentPoints,
      eff.jobLv,
      eff.hasPreviewBar,
      eff.draftHasSecondJob,
      eff.firstJobQuota,
      eff.jobChangeAdvice,
      allocating,
      committing,
      commitError,
      skillIconEpoch,
      [...pinnedSkillIds].sort(),
      visibleTiers.map((t) => t.entries.map((e) => [e.id, eff.levels[e.id] || 0, eff.addedBySkill[e.id] || 0])),
    ]);
    if (wrap.dataset.pqSkSig === boardSig && wrap.firstElementChild) {
      return;
    }
    wrap.dataset.pqSkSig = boardSig;

    const board = document.createElement("div");
    board.className = `pq-sk-board pq-sk-cols-${Math.min(Math.max(visibleTiers.length, 1), 4)}`;

    const totalTiers = graph.tiers.length;
    for (const tier of visibleTiers) {
      const col = document.createElement("div");
      col.className = "pq-sk-col";
      col.dataset.pqSkTier = String(tier.tierIndex);

      let spentInTier = 0;
      const cardsFrag = document.createDocumentFragment();

      // Clean flat list order per tier — just like ro.ntome.com!
      for (const entry of tier.entries) {
        const node = graph.nodes.get(entry.id);
        if (!node) continue;
        const curLv = eff.levels[node.id] || 0;
        if (node.questJobLv == null) spentInTier += curLv;
        const added = eff.addedBySkill[node.id] || 0;
        const state = evaluateSkillState(node, eff.levels, eff.remainingPoints, {
          skillDetails: skillDetailsCache,
          jobLv: eff.evalJobLv,
          totalTiers,
        });

        const isMuted = state.kind === "disabled" || state.kind === "pending";
        const isPinned = pinnedSkillIds.has(node.id);
        const prereqPlan = (state.kind === "locked" && state.lockedBy === "prereq" && node.questJobLv == null)
          ? planPrereqSteps(graph, eff.levels, node.id)
          : null;
        const hasPoints = eff.remainingPoints == null || eff.remainingPoints > 0;
        const canAutoPrereq = Boolean(prereqPlan?.ok && prereqPlan.steps.length > 0 && hasPoints);
        const canClickAdd = state.kind === "learnable" || canAutoPrereq;

        const card = document.createElement("div");
        card.className = [
          "pq-sk-card",
          curLv > 0 ? "is-learned" : "",
          state.kind === "maxed" ? "is-maxed" : "",
          isMuted ? "is-muted" : "",
          isPinned ? "is-pinned" : "",
        ].filter(Boolean).join(" ");
        card.dataset.pqSkId = node.id;

        const top = document.createElement("div");
        top.className = "pq-sk-card-top";

        const nameWrap = document.createElement("div");
        nameWrap.className = "pq-sk-card-name";
        const iconUrl = skillIconUrls.get(node.id);
        if (iconUrl) {
          const iconImg = document.createElement("img");
          iconImg.className = "pq-sk-icon";
          iconImg.src = iconUrl;
          iconImg.alt = "";
          iconImg.width = 24;
          iconImg.height = 24;
          iconImg.decoding = "async";
          nameWrap.append(iconImg);
        }
        const nameText = document.createElement("span");
        nameText.className = "pq-sk-name-txt";
        nameText.textContent = node.name;
        nameWrap.append(nameText);

        const weaponLabel = SKILL_WEAPON_LABELS[node.id] || "";
        if (weaponLabel) {
          const wTag = document.createElement("span");
          wTag.className = "pq-sk-tag is-weapon";
          wTag.textContent = weaponLabel;
          wTag.title = `限定武器：${weaponLabel}`;
          nameWrap.append(wTag);
        }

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
        lvEl.className = `pq-sk-lv${added > 0 ? " is-preview" : state.kind === "maxed" ? " is-max" : curLv > 0 ? " is-has" : ""}`;
        lvEl.textContent = `${curLv}/${node.maxLv}`;
        lvEl.title = added > 0 ? `預覽 +${added}（目前 Lv ${curLv} / ${node.maxLv}）` : `Lv ${curLv} / ${node.maxLv}`;
        ctrl.append(lvEl);

        const minInfo = computeSkillMinTarget(graph, eff.baseSkills, eff.levels, node.id);
        const canUndo = added > 0 && !allocating && !committing;
        const canStepUp = !isMuted && state.kind !== "maxed" && canClickAdd && !allocating && !committing;
        const canMaxOut = canStepUp && node.maxLv > 1 && curLv < node.maxLv;

        // Fixed 4-slot button strip [0/min] [−] [＋] [滿] so buttons NEVER shift position while clicking!
        const clearBtn = document.createElement("button");
        clearBtn.type = "button";
        clearBtn.className = "xp-btn small pq-sk-mini-btn pq-sk-clear-btn";
        clearBtn.textContent = added > 0 ? String(minInfo.nextLv) : String(minInfo.baseLv);
        clearBtn.disabled = !canUndo;
        clearBtn.title = added > 0
          ? (minInfo.nextLv > minInfo.baseLv
            ? `退回前置最低需求 Lv ${minInfo.nextLv}（保留後續技能；再按一次可退回 Lv ${minInfo.baseLv}）`
            : `一鍵退回最低 Lv ${minInfo.baseLv}`)
          : "此技能尚無預覽點數";
        clearBtn.setAttribute("aria-label", `${node.name} 退回最低`);
        clearBtn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          void runClearSkillPreview(node.id);
        });

        const minusBtn = document.createElement("button");
        minusBtn.type = "button";
        minusBtn.className = "xp-btn small pq-sk-mini-btn";
        minusBtn.textContent = "−";
        minusBtn.disabled = !canUndo;
        minusBtn.title = added > 0 ? "取消預覽 1 級" : "此技能尚無預覽點數";
        minusBtn.setAttribute("aria-label", `${node.name} −1`);
        minusBtn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          void runRemoveOne(node.id);
        });

        const plusBtn = document.createElement("button");
        plusBtn.type = "button";
        plusBtn.className = "xp-btn small pq-sk-mini-btn";
        plusBtn.textContent = "＋";
        plusBtn.disabled = !canStepUp;
        plusBtn.title = state.kind === "maxed"
          ? "已達最高等級"
          : canAutoPrereq
            ? `自動補前置（${prereqPlan.totalCost} 點）並點 1 級`
            : state.kind === "learnable"
              ? (state.quest ? "預覽學習任務技能（不耗點數）" : "預覽 +1")
              : (state.reason || "目前無法學習");
        plusBtn.setAttribute("aria-label", `${node.name} +1`);
        plusBtn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          void runSmartAllocate(node.id, "one");
        });

        const maxBtn = document.createElement("button");
        maxBtn.type = "button";
        maxBtn.className = "xp-btn small pq-sk-mini-btn pq-sk-max-btn";
        maxBtn.textContent = "滿";
        maxBtn.disabled = !canMaxOut;
        const needSelf = node.maxLv - curLv;
        maxBtn.title = state.kind === "maxed"
          ? "已達最高等級"
          : node.maxLv <= 1
            ? "最高 1 級，直接點 ＋ 即可"
            : canAutoPrereq
              ? `自動補前置（${prereqPlan.totalCost} 點）並點到滿級 Lv ${node.maxLv}`
              : state.kind === "learnable"
                ? `一鍵預覽點滿至 Lv ${node.maxLv}（需 ${needSelf} 點）`
                : (state.reason || "目前無法學習");
        maxBtn.setAttribute("aria-label", `${node.name} 一鍵點滿`);
        maxBtn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          void runSmartAllocate(node.id, "max");
        });

        ctrl.append(clearBtn, minusBtn, plusBtn, maxBtn);

        top.append(nameWrap, ctrl);
        card.append(top);

        // Inline description ONLY when user clicked card to pin it
        if (isPinned) {
          const drawer = document.createElement("div");
          drawer.className = "pq-sk-card-desc";
          renderDetailBody(drawer, node, curLv, state, eff.levels, { compactHint: false });
          card.append(drawer);
        }

        // Click card body to toggle pinned description
        card.addEventListener("click", (e) => {
          if (e.target.closest("button")) return;
          if (pinnedSkillIds.has(node.id)) pinnedSkillIds.delete(node.id);
          else pinnedSkillIds.add(node.id);
          hideTooltip();
          void enhanceVisiblePanel();
        });

        // Right-click on a previewed card cancels 1 level (ro.ntome.com ergonomics!)
        card.addEventListener("contextmenu", (e) => {
          if (added > 0) {
            e.preventDefault();
            e.stopPropagation();
            void runRemoveOne(node.id);
          }
        });

        // Hover card: highlight prereqs (amber + 需N) & downstream unlocks (blue + 後續) + show tooltip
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
      const adv = eff.isPreviewSim ? eff.jobChangeAdvice : null;
      const isSimFirstTier = Boolean(adv && tier.tierIndex === adv.firstTierIndex);
      const isSimSecondTier = Boolean(adv && tier.tierIndex === adv.secondTierIndex);
      colTitle.textContent = isSimSecondTier ? `${tier.shortLabel}（預覽）` : tier.shortLabel;
      const spentBadge = document.createElement("span");
      const isFirstJobWithQuota = Boolean(!eff.isPreviewSim && eff.firstJobQuota && tier.tierIndex === eff.firstJobQuota.firstTierIndex && eff.firstJobQuota.required > 0);
      if (isSimFirstTier && adv) {
        spentBadge.className = `pq-sk-col-spent ${adv.borrowFromSecond > 0 ? "is-quota-short" : "is-sim-badge"}`;
        spentBadge.textContent = `模擬 ${adv.firstSpent}/${adv.firstMaxPts}`;
      } else if (isSimSecondTier && adv) {
        spentBadge.className = `pq-sk-col-spent ${adv.overflow > 0 ? "is-quota-short" : "is-sim-badge"}`;
        spentBadge.textContent = `模擬 ${adv.secondSpent}/${adv.secondPoolCap}`;
      } else if (isFirstJobWithQuota) {
        const q = eff.firstJobQuota;
        spentBadge.className = `pq-sk-col-spent ${q.met ? "is-quota-met" : "is-quota-short"}`;
        spentBadge.textContent = q.met
          ? `已點 ${q.spent}/${q.required} ✓`
          : `已點 ${q.spent}/${q.required}（差 ${q.remaining}）`;
      } else {
        spentBadge.className = "pq-sk-col-spent";
        spentBadge.textContent = `已點 ${spentInTier}`;
      }
      colHead.append(colTitle, spentBadge);

      const colBody = document.createElement("div");
      colBody.className = "pq-sk-col-body";
      colBody.append(cardsFrag);

      col.append(colHead);
      if (isSimFirstTier && adv) {
        const simNote = document.createElement("div");
        simNote.className = `pq-sk-sim-note${adv.alreadyReached ? " is-ready" : adv.borrowFromSecond > 0 ? " is-warn" : ""}`;
        const parts = [`建議至少 Job ${adv.recommendedJobLv} 二轉`];
        if (adv.currentJobLv != null) {
          parts.push(adv.alreadyReached ? `目前 Job ${adv.currentJobLv} 已達標 ✓` : `距目前 Job ${adv.currentJobLv} 差 ${adv.levelsToGo} 級`);
        }
        if (adv.borrowFromSecond > 0) {
          parts.push(`超過 ${adv.firstMaxPts} 點，需借二轉 ${adv.borrowFromSecond} 點`);
        } else if (adv.earlyLossAt40 > 0) {
          parts.push(`若 Job ${adv.minChangeJobLv} 早轉會少 ${adv.earlyLossAt40} 點`);
        } else {
          parts.push(`Job ${adv.minChangeJobLv} 轉職即可不缺點`);
        }
        simNote.textContent = parts.join(" · ");
        col.append(simNote);
      } else if (isFirstJobWithQuota && !eff.firstJobQuota.met) {
        const q = eff.firstJobQuota;
        const notice = document.createElement("div");
        notice.className = "pq-sk-quota-note";
        notice.textContent = `需點滿 ${q.required} 點才能套用二轉技能（尚差 ${q.remaining} 點，可先試點二轉）`;
        col.append(notice);
      }
      col.append(colBody);
      board.append(col);
    }

    const frag = document.createDocumentFragment();
    frag.append(board);

    if (eff.isPreviewSim && eff.jobChangeAdvice) {
      const adv = eff.jobChangeAdvice;
      const draftBar = document.createElement("div");
      draftBar.className = "pq-sk-draft-bar is-sim";
      draftBar.setAttribute("role", "region");
      draftBar.setAttribute("aria-label", "二轉技能與轉職等級試算");

      const msg = document.createElement("span");
      msg.className = "pq-sk-draft-msg";
      if (adv.overflow > 0) {
        msg.classList.add("is-error");
        msg.textContent = `⚠ 總計 ${adv.totalSpent}/${adv.totalMaxPts} 點（超出上限 ${adv.overflow} 點），即使 Job ${adv.firstMaxJobLv} 二轉仍點不完，請刪減技能`;
      } else {
        const statusTail = adv.currentJobLv != null
          ? (adv.alreadyReached ? `（目前 Job ${adv.currentJobLv} 已達標 ✓）` : `（目前 Job ${adv.currentJobLv}，再練 ${adv.levelsToGo} 級）`)
          : "";
        const borrowAlt = adv.secondSpent > 0 && adv.minBuildJobLv < adv.recommendedJobLv
          ? ` · 若願用二轉餘點補一轉，最快 Job ${adv.minBuildJobLv} 可轉`
          : "";
        msg.textContent = `【${adv.secondJobName}試算】一轉 ${adv.firstSpent}/${adv.firstMaxPts} ＋ 二轉 ${adv.secondSpent}/${adv.secondMaxPts} → 建議 Job ${adv.recommendedJobLv} 二轉${statusTail}${borrowAlt}`;
      }

      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "xp-btn small";
      resetBtn.textContent = "重設模擬";
      resetBtn.disabled = simPreviewList.length === 0;
      resetBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        void runResetDraft();
      });

      const exitBtn = document.createElement("button");
      exitBtn.type = "button";
      exitBtn.className = "xp-btn small pq-sk-preview-exit-btn";
      exitBtn.textContent = "退出預覽";
      exitBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        previewTargetJobId = null;
        simPreviewList = [];
        void enhanceVisiblePanel();
      });

      draftBar.append(msg, resetBtn, exitBtn);
      frag.append(draftBar);
    } else if (localPreviewList.length > 0 || commitError) {
      const draftBar = document.createElement("div");
      draftBar.className = "pq-sk-draft-bar";
      draftBar.setAttribute("role", "region");
      draftBar.setAttribute("aria-label", "三欄技能配點預覽");

      const msg = document.createElement("span");
      msg.className = "pq-sk-draft-msg";
      const quotaBlocked = Boolean(eff.draftHasSecondJob && eff.firstJobQuota && !eff.firstJobQuota.met);
      if (commitError) {
        msg.classList.add("is-error");
        msg.textContent = commitError;
      } else if (quotaBlocked) {
        msg.classList.add("is-warn");
        msg.textContent = `預覽共 ${eff.spentPoints} 點 · 一轉尚差 ${eff.firstJobQuota.remaining} 點（${eff.firstJobQuota.spent}/${eff.firstJobQuota.required}），補滿即可按確定`;
      } else {
        msg.textContent = `預覽中（共 ${eff.spentPoints} 點）：按「確定學習」一次套用`;
      }

      const confirmBtn = document.createElement("button");
      confirmBtn.type = "button";
      confirmBtn.className = "xp-btn small pq-sk-confirm-btn";
      confirmBtn.textContent = committing ? "套用中…" : "確定學習";
      confirmBtn.disabled = committing || quotaBlocked || localPreviewList.length === 0;
      confirmBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        void runCommitDraft();
      });

      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "xp-btn small";
      resetBtn.textContent = "重設";
      resetBtn.disabled = committing;
      resetBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        void runResetDraft();
      });

      draftBar.append(msg, confirmBtn, resetBtn);
      frag.append(draftBar);
    }

    wrap.replaceChildren(frag);
  }

  function enhanceNativeListView(panel, graph, rowInfos) {
    for (const info of rowInfos) {
      const node = info.skillId ? graph.nodes.get(info.skillId) : null;
      if (info.skillId) info.li.dataset.pqSkId = info.skillId;
      let btn = info.headerRow?.querySelector(':scope > button[data-pq-sk="action"]');
      const canMax = !info.plusBtn.disabled && info.maxLv > 1 && info.currentLv < info.maxLv;
      if (!canMax) {
        if (btn) btn.remove();
        continue;
      }
      if (!btn && info.headerRow) {
        btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.pqSk = "action";
        btn.className = "xp-btn small h-7 shrink-0 pq-sk-action-btn pq-sk-max-btn";
        btn.textContent = "點滿";
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const sid = btn.dataset.pqSkTarget;
          if (sid) void runSmartAllocate(sid, "max");
        });
        info.headerRow.append(btn);
      }
      if (btn) {
        btn.dataset.pqSkTarget = node ? node.id : "";
        btn.disabled = allocating;
      }
    }
  }

  let observer = null;

  function applyEnhanceSync(freshPanel) {
    if (!freshPanel || !skillTreesCache) return false;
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
    if (!jobId) {
      freshPanel.section.classList.remove("pq-sk-hide-native");
      if (freshPanel.tablist) freshPanel.tablist.classList.remove("pq-sk-hidden-tablist");
      return false;
    }
    if (currentRealJobId && currentRealJobId !== jobId) {
      previewTargetJobId = null;
      simPreviewList = [];
    }
    currentRealJobId = jobId;

    const nextBranches = listNextJobBranches(skillTreesCache, jobId);
    if (previewTargetJobId && !nextBranches.some((b) => b.id === previewTargetJobId)) {
      previewTargetJobId = null;
      simPreviewList = [];
    }

    const realGraph = buildJobSkillGraph(skillTreesCache, skillLabelsCache, jobId);
    if (!realGraph) {
      freshPanel.section.classList.remove("pq-sk-hide-native");
      if (freshPanel.tablist) freshPanel.tablist.classList.remove("pq-sk-hidden-tablist");
      return false;
    }
    const isPreviewSim = viewMode === "columns" && Boolean(previewTargetJobId);
    const displayGraph = isPreviewSim
      ? (buildJobSkillGraph(skillTreesCache, skillLabelsCache, previewTargetJobId) || realGraph)
      : realGraph;
    currentGraph = displayGraph;

    enhancing = true;
    try {
      const rowInfos = collectMappedRows(freshPanel, realGraph);
      harvestIconsFromNativeRows(rowInfos);
      void loadSkillIconsForGraph(displayGraph);
      const eff = computeEffectiveState(displayGraph, rowInfos, { isPreviewSim });

      freshPanel.section.classList.add("pq-sk-panel");
      const isColMode = viewMode === "columns";
      freshPanel.section.classList.toggle("pq-sk-hide-native", isColMode);
      if (freshPanel.tablist) {
        freshPanel.tablist.classList.toggle("pq-sk-hidden-tablist", isColMode);
      }

      ensureToolbar(freshPanel, eff, nextBranches, displayGraph);

      if (isColMode) {
        renderColumnsBoard(freshPanel, displayGraph, eff);
      } else {
        const boardWrap = freshPanel.section.querySelector(':scope > .pq-sk-board-wrap[data-pq-sk="board"]');
        if (boardWrap) boardWrap.hidden = true;
        enhanceNativeListView(freshPanel, realGraph, rowInfos);
      }
      return true;
    } finally {
      if (observer) observer.takeRecords();
      enhancing = false;
    }
  }

  function enhanceVisiblePanel(initialPanel = null) {
    if (enhancing) return;
    const panel = initialPanel || findSkillPanel();
    if (!panel) {
      hideTooltip();
      return;
    }

    if (!liveSnapshot?.character?.skills) void ensureFallbackSnapshot();

    // Fast synchronous path: when catalogs are already warm, swap DOM in the
    // same MutationObserver microtask BEFORE the browser paints the native UI.
    if (skillTreesCache && skillLabelsCache && skillDetailsCache) {
      applyEnhanceSync(panel);
      return;
    }

    // Catalogs still loading on first visit: pre-hide native list in columns mode
    // before paint so old UI never flashes, then restore if catalog load fails.
    const preHide = viewMode === "columns";
    if (preHide) {
      enhancing = true;
      try {
        panel.section.classList.add("pq-sk-panel", "pq-sk-hide-native");
        if (panel.tablist) panel.tablist.classList.add("pq-sk-hidden-tablist");
      } finally {
        if (observer) observer.takeRecords();
        enhancing = false;
      }
    }

    void ensureCatalogs().then((ok) => {
      const freshPanel = findSkillPanel();
      if (!freshPanel) return;
      if (!ok || !skillTreesCache) {
        freshPanel.section.classList.remove("pq-sk-hide-native");
        if (freshPanel.tablist) freshPanel.tablist.classList.remove("pq-sk-hidden-tablist");
        return;
      }
      if (!enhancing && !allocating) applyEnhanceSync(freshPanel);
    });
  }

  function scheduleEnhance(immediate = false) {
    if (enhancing || allocating) return;
    if (immediate) {
      if (scheduleTimer) {
        window.clearTimeout(scheduleTimer);
        scheduleTimer = 0;
      }
      enhanceVisiblePanel();
      return;
    }
    if (scheduleTimer) return;
    scheduleTimer = window.setTimeout(() => {
      scheduleTimer = 0;
      enhanceVisiblePanel();
    }, 16);
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      hideTooltip();
      if (pinnedSkillIds.size > 0) {
        pinnedSkillIds.clear();
        scheduleEnhance(true);
      }
    }
  });
  window.addEventListener("scroll", hideTooltip, true);
  window.addEventListener("resize", hideTooltip);

  // MutationObserver batches React's DOM commits before paint — apply synchronously
  // whenever the skill panel mounts or updates so native rows never flash for a frame.
  observer = new MutationObserver((mutations) => {
    if (enhancing || allocating) return;
    const panel = findSkillPanel();
    if (!panel) return;
    const mounted = viewMode === "columns"
      ? panel.section.querySelector(':scope > .pq-sk-board-wrap[data-pq-sk="board"]')
      : panel.section.querySelector(':scope > .pq-sk-toolbar[data-pq-sk="toolbar"]');
    if (!mounted) {
      enhanceVisiblePanel(panel);
      return;
    }
    for (const m of mutations) {
      const t = m.target;
      if (!t || t.nodeType !== 1) continue;
      if (t.closest?.('[data-pq-sk], #pq-sk-tooltip, #pq-ctx-menu, #pq-ctx-toast')) continue;
      if (m.type === "childList") {
        const nodes = [...m.addedNodes, ...m.removedNodes];
        if (nodes.length > 0 && nodes.every((n) => n.nodeType === 1 && n.hasAttribute?.("data-pq-sk"))) continue;
      }
      // Ignore unrelated page mutations (combat logs, HP bars, chat) outside the skill container!
      if (panel.container && panel.container.contains(t)) {
        enhanceVisiblePanel(panel);
        return;
      }
    }
  });

  observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true,
    characterData: false,
  });

  // Preload skill tree catalogs immediately at page startup so entering 「職業」 is 100% synchronous & zero-flash.
  void ensureCatalogs();
  if (findSkillPanel()) {
    enhanceVisiblePanel();
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
