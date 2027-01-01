// Studio Multi-Column Skill Board (matches PQ小助手 v1.30.1 layout & UX)
// - Clean flat single-row cards grouped by tier (初學 | 一轉 | 二轉)
// - Default hides Novice column after 2nd job with a "顯示初學" checkbox toggle
// - Fixed 4-slot [0/min] [−] [＋] [滿] buttons (zero horizontal shift)
// - Non-recoloring hover badges (需 X / 後續) + floating hover tooltip + click-to-pin
// - 1st-job quota reminder while allowing drafting 2nd-job skills first
// - 1st-job "預覽二轉（轉職試算）" mode with live Job Lv recommendation
// - Optional real 24x24 skill icons from Studio's local resource pack

import { getSkillIconUrl, getSkillIconUrlSync } from "./resource-pack.js?v=pq-664808f3e-1";

const SHOW_NOVICE_KEY = "ro-idle-studio-show-novice-v1";

const SHORT_WEAPON_NAME = {
  fist: "空手", dagger: "短劍", "1hSword": "單手劍", "2hSword": "雙手劍",
  "1hSpear": "單手矛", "2hSpear": "雙手矛", "1hAxe": "單手斧", "2hAxe": "雙手斧",
  mace: "鈍器", "2hMace": "雙手鈍器", staff: "杖", "2hStaff": "雙手杖",
  bow: "弓", knuckle: "拳套", instrument: "樂器", whip: "鞭子",
  book: "書", katar: "拳刃",
  revolver: "左輪", rifle: "來福", gatling: "格林", shotgun: "霰彈", grenade: "榴彈槍",
  huuma: "風魔飛鏢",
};

export function formatSkillWeaponBadge(node) {
  if (!node) return "";
  const id = String(node.id || "");
  const weapons = Array.isArray(node.weapons) ? node.weapons : null;
  if (weapons && weapons.length > 0 && weapons.length < 12) {
    const s = new Set(weapons);
    if (s.size === 2 && s.has("1hSpear") && s.has("2hSpear")) return "長矛";
    if (s.size === 2 && s.has("1hAxe") && s.has("2hAxe")) return "斧頭";
    if (s.size === 3 && s.has("1hAxe") && s.has("2hAxe") && s.has("mace")) return "斧／鈍器";
    if (s.size === 5 && s.has("dagger") && s.has("1hSword") && s.has("1hAxe") && s.has("2hAxe") && s.has("mace")) return "短劍／單手劍／斧／鈍器";
    if (s.size === 2 && s.has("instrument") && s.has("whip")) return "樂器／鞭子";
    if (s.size === 2 && s.has("revolver") && s.has("rifle")) return "左輪／來福";
    return weapons.map(w => SHORT_WEAPON_NAME[w] || w).join("／");
  }
  if (id === "GS_CHAINACTION") return "左輪";
  if (id === "GS_CRACKER") return "槍械";
  if (id.startsWith("GS_") && id !== "GS_GLITTERING" && id !== "GS_INCREASING") {
    return node.ammoType === "bullet" ? "子彈槍械" : "槍械";
  }
  return "";
}
const TIER_PREFIXES = ["初學", "一轉", "二轉", "三轉"];

function isNoviceJobId(id) {
  return id === "novice" || id === "novice_high";
}

function formatTierLabel(jobDef, tierIdx) {
  if (!jobDef) return "";
  const name = String(jobDef.name || jobDef.id || "");
  if (isNoviceJobId(jobDef.id)) return `初學・${name}`;
  const pref = TIER_PREFIXES[tierIdx] || "";
  return pref ? `${pref}・${name}` : name;
}

export function buildStudioSkillGraph(jobMap, jobId) {
  const job = jobMap?.get(jobId);
  if (!job) return null;
  const chain = [];
  const seen = new Set();
  for (let cur = job; cur && !seen.has(cur.id); cur = cur.from ? jobMap.get(cur.from) : null) {
    seen.add(cur.id);
    chain.unshift(cur);
  }
  const jobEntries = Array.isArray(job.skillTree) ? job.skillTree : [];
  const seenSkills = new Set();
  const tiers = [];
  for (let ti = 0; ti < chain.length; ti += 1) {
    const tierJob = chain[ti];
    const tierIds = new Set((tierJob.skillTree || []).map((e) => e.id));
    const entries = jobEntries.filter((e) => !seenSkills.has(e.id) && (tierJob.id === job.id || tierIds.has(e.id)));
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
  const order = new Map();
  let seq = 0;
  for (const tier of tiers) {
    for (const entry of tier.entries) {
      order.set(entry.id, seq++);
      nodes.set(entry.id, {
        ...entry,
        tierIndex: tier.tierIndex,
        tierJobId: tier.jobId,
        tierShortLabel: tier.shortLabel,
        prereqs: [],
        unlocks: [],
      });
    }
  }

  for (const node of nodes.values()) {
    for (const [reqId, rawLv] of Object.entries(node.requires || {})) {
      const reqNode = nodes.get(reqId);
      const needLv = Math.max(1, Math.floor(Number(rawLv) || 0));
      if (!reqNode) continue;
      node.prereqs.push({ id: reqNode.id, name: reqNode.name, needLv, tierIndex: reqNode.tierIndex });
      reqNode.unlocks.push({ id: node.id, name: node.name, needLv, tierIndex: node.tierIndex });
    }
  }
  for (const node of nodes.values()) {
    node.prereqs.sort((a, b) => a.tierIndex - b.tierIndex || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
    node.unlocks.sort((a, b) => a.tierIndex - b.tierIndex || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  }

  return { jobId: job.id, jobName: job.name || job.id, tiers, nodes };
}

export function listStudioNextBranches(jobMap, jobId) {
  if (!jobMap || !jobId || isNoviceJobId(jobId)) return [];
  const cur = jobMap.get(jobId);
  if (!cur || cur.tier !== 1) return [];
  const out = [];
  for (const j of jobMap.values()) {
    if (!j || j.from !== jobId || j.tier !== 2) continue;
    out.push({
      id: j.id,
      name: j.name || j.id,
      maxJobLv: Number(j.maxJobLv) || 50,
      minChangeJobLv: 40,
    });
  }
  return out;
}

export function computeStudioJobChangeAdvice(jobMap, previewGraph, levels, currentJobLv) {
  if (!jobMap || !previewGraph) return null;
  const secondJob = jobMap.get(previewGraph.jobId);
  const firstJob = secondJob?.from ? jobMap.get(secondJob.from) : null;
  if (!secondJob || !firstJob) return null;
  const firstTier = previewGraph.tiers.find((t) => t.jobId === firstJob.id);
  const secondTier = previewGraph.tiers.find((t) => t.jobId === secondJob.id);
  if (!firstTier || !secondTier) return null;

  const firstMaxJobLv = Number(firstJob.maxJobLv) || 50;
  const firstMaxPts = Math.max(1, firstMaxJobLv - 1);
  const secondMaxJobLv = Number(secondJob.maxJobLv) || 50;
  const secondMaxPts = Math.max(1, secondMaxJobLv - 1);
  const minChangeJobLv = 40;
  const minChangePts = 39;

  let firstSpent = 0;
  for (const e of firstTier.entries) {
    if (e.id === "NV_BASIC" || e.questJobLv != null) continue;
    firstSpent += Math.max(0, Math.floor(Number(levels[e.id]) || 0));
  }
  let secondSpent = 0;
  for (const e of secondTier.entries) {
    if (e.questJobLv != null) continue;
    secondSpent += Math.max(0, Math.floor(Number(levels[e.id]) || 0));
  }

  const totalSpent = firstSpent + secondSpent;
  const totalMaxPts = firstMaxPts + secondMaxPts;
  const recommendedJobLv = Math.max(minChangeJobLv, Math.min(firstMaxJobLv, firstSpent + 1));
  const earlyLossAt40 = Math.max(0, Math.min(firstSpent, firstMaxPts) - minChangePts);
  const borrowFromSecond = Math.max(0, firstSpent - firstMaxPts);
  const secondPoolCap = Math.max(0, secondMaxPts - borrowFromSecond);
  const overflow = Math.max(0, totalSpent - totalMaxPts);
  const minBuildJobLv = Math.max(minChangeJobLv, Math.min(firstMaxJobLv, (totalSpent - secondMaxPts) + 1));
  const curLv = Number.isFinite(Number(currentJobLv)) ? Math.floor(Number(currentJobLv)) : null;

  return {
    firstTierIndex: firstTier.tierIndex,
    secondTierIndex: secondTier.tierIndex,
    secondJobName: secondJob.name || secondJob.id,
    firstMaxJobLv,
    firstMaxPts,
    secondMaxJobLv,
    secondMaxPts,
    minChangeJobLv,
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
    currentJobLv: curLv,
    levelsToGo: curLv != null ? Math.max(0, recommendedJobLv - curLv) : null,
    alreadyReached: curLv != null ? curLv >= recommendedJobLv : false,
  };
}

function computeSkillMinTarget(graph, levels, skillId, minFloor = 0) {
  const curLv = Math.max(0, Math.floor(Number(levels[skillId]) || 0));
  const node = graph?.nodes?.get(skillId);
  let downstreamReq = 0;
  if (node) {
    for (const u of node.unlocks) {
      if ((Number(levels[u.id]) || 0) > 0 && u.needLv > downstreamReq) {
        downstreamReq = u.needLv;
      }
    }
  }
  const floor = Math.max(minFloor, downstreamReq);
  const nextLv = curLv > floor ? floor : minFloor;
  return { minFloor, downstreamReq, floor, nextLv };
}

function collectMissingPrereqs(graph, levels, skillId, visited = new Set()) {
  if (visited.has(skillId)) return [];
  visited.add(skillId);
  const node = graph.nodes.get(skillId);
  if (!node) return [];
  const steps = [];
  for (const p of node.prereqs) {
    if ((levels[p.id] || 0) < p.needLv) {
      steps.push(...collectMissingPrereqs(graph, levels, p.id, visited));
      steps.push({ id: p.id, targetLv: p.needLv });
    }
  }
  return steps;
}

export function createStudioSkillColumnsController({
  mountEl,
  createFallbackIconEl,
  getDescriptionAt,
  onSetRealSkillLevel,
  onToggleAutoCast,
  onRequestRerender,
}) {
  let showNovice = false;
  try {
    if (localStorage.getItem(SHOW_NOVICE_KEY) === "1") showNovice = true;
  } catch {}

  let previewBranchId = null;
  let simSkills = null;
  let lastRealJobId = null;
  let mobileActiveTier = "0";
  const pinnedIds = new Set();
  let tooltipEl = null;
  let hoveredSkillId = null;
  let iconRefreshTimer = 0;

  function setShowNovice(next) {
    showNovice = Boolean(next);
    try { localStorage.setItem(SHOW_NOVICE_KEY, showNovice ? "1" : "0"); } catch {}
    hideTooltip();
    onRequestRerender?.();
  }

  function ensureTooltip() {
    if (tooltipEl && tooltipEl.isConnected) return tooltipEl;
    tooltipEl = document.createElement("div");
    tooltipEl.id = "st-sk-tooltip";
    tooltipEl.className = "st-sk-tooltip";
    tooltipEl.hidden = true;
    document.body.append(tooltipEl);
    return tooltipEl;
  }

  function hideTooltip() {
    hoveredSkillId = null;
    if (tooltipEl) tooltipEl.hidden = true;
  }

  function buildDetailContent(container, node, curLv, levels, { isAutoCast = false, showAutoToggle = false, onToggleAuto = null } = {}) {
    container.replaceChildren();
    const weaponBadge = formatSkillWeaponBadge(node);
    if (weaponBadge) {
      const rw = document.createElement("div");
      rw.className = "st-sk-desc-row";
      const tw = document.createElement("span");
      tw.className = "st-sk-desc-tag is-weapon";
      tw.textContent = "限定武器";
      rw.append(tw, document.createTextNode(weaponBadge));
      container.append(rw);
    }
    const curDesc = curLv > 0 ? getDescriptionAt(node, curLv) : getDescriptionAt(node, 1);
    const r1 = document.createElement("div");
    r1.className = "st-sk-desc-row";
    const t1 = document.createElement("span");
    t1.className = "st-sk-desc-tag";
    t1.textContent = curLv > 0 ? `目前 Lv.${curLv}` : "Lv.1 效果";
    r1.append(t1, document.createTextNode(curDesc));
    container.append(r1);

    if (curLv > 0 && curLv < node.maxLv) {
      const nextDesc = getDescriptionAt(node, curLv + 1);
      if (nextDesc && nextDesc !== curDesc) {
        const r2 = document.createElement("div");
        r2.className = "st-sk-desc-row";
        const t2 = document.createElement("span");
        t2.className = "st-sk-desc-tag is-next";
        t2.textContent = `下一級 Lv.${curLv + 1}`;
        r2.append(t2, document.createTextNode(nextDesc));
        container.append(r2);
      }
    }

    if (node.prereqs.length) {
      const pr = document.createElement("div");
      pr.className = "st-sk-desc-rel";
      pr.textContent = `前置：${node.prereqs.map((p) => `${p.name} Lv.${levels[p.id] || 0}/${p.needLv}`).join("、")}`;
      container.append(pr);
    }
    if (node.unlocks.length) {
      const ul = document.createElement("div");
      ul.className = "st-sk-desc-rel is-unlock";
      ul.textContent = `後續：${node.unlocks.map((u) => `${u.name}(需Lv.${u.needLv})`).join("、")}`;
      container.append(ul);
    }
    if (showAutoToggle && onToggleAuto) {
      const lbl = document.createElement("label");
      lbl.className = "st-sk-auto-cast";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = Boolean(isAutoCast);
      cb.addEventListener("change", (e) => {
        e.stopPropagation();
        onToggleAuto(cb.checked);
      });
      lbl.append(cb, document.createTextNode(" 掛機施放（加入 DPS 攻擊技能）"));
      container.append(lbl);
    }
  }

  function showTooltipFor(cardEl, node, curLv, levels) {
    if (pinnedIds.has(node.id)) { hideTooltip(); return; }
    const tip = ensureTooltip();
    hoveredSkillId = node.id;
    tip.replaceChildren();

    const head = document.createElement("div");
    head.className = "st-sk-tooltip-head";
    const titleWrap = document.createElement("span");
    titleWrap.className = "st-sk-tooltip-title";
    const iconUrl = getSkillIconUrlSync(node.id);
    if (iconUrl) {
      const img = document.createElement("img");
      img.className = "st-sk-icon";
      img.src = iconUrl;
      img.alt = "";
      img.width = 20;
      img.height = 20;
      titleWrap.append(img);
    }
    const strong = document.createElement("strong");
    strong.textContent = node.name;
    titleWrap.append(strong);
    const lv = document.createElement("span");
    lv.className = "st-sk-tooltip-lv";
    lv.textContent = `Lv ${curLv} / ${node.maxLv}`;
    head.append(titleWrap, lv);

    const body = document.createElement("div");
    body.className = "st-sk-tooltip-body";
    buildDetailContent(body, node, curLv, levels);
    const foot = document.createElement("div");
    foot.className = "st-sk-tooltip-foot";
    foot.textContent = "點擊卡片固定說明 · 點 ＋／滿 自動補前置 · 右鍵 −1";
    body.append(foot);

    tip.append(head, body);
    tip.hidden = false;

    const rect = cardEl.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    const margin = 10;
    let left = rect.right + margin;
    if (left + tipRect.width > window.innerWidth - 8) left = rect.left - tipRect.width - margin;
    if (left < 8) left = Math.max(8, Math.min(rect.left, window.innerWidth - tipRect.width - 8));
    let top = rect.top;
    if (left < rect.right && left + tipRect.width > rect.left) top = rect.bottom + 6;
    if (top + tipRect.height > window.innerHeight - 8) top = Math.max(8, window.innerHeight - tipRect.height - 8);
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }

  function applyHoverBadges(boardEl, graph, targetId) {
    clearHoverBadges(boardEl);
    const node = graph.nodes.get(targetId);
    if (!node) return;
    const reqMap = new Map(node.prereqs.map((p) => [p.id, p.needLv]));
    const unlockMap = new Map(node.unlocks.map((u) => [u.id, u.needLv]));
    for (const el of boardEl.querySelectorAll(".st-sk-card[data-skill-id]")) {
      const sid = el.dataset.skillId;
      const nameBox = el.querySelector(".st-sk-card-name");
      if (sid === targetId) {
        el.classList.add("is-hl-self");
      } else if (reqMap.has(sid)) {
        el.dataset.stReqBadge = `需 ${reqMap.get(sid)}`;
        if (nameBox) nameBox.dataset.stReqBadge = `需 ${reqMap.get(sid)}`;
      } else if (unlockMap.has(sid)) {
        el.dataset.stUnlockBadge = `後續(需${unlockMap.get(sid)})`;
        if (nameBox) nameBox.dataset.stUnlockBadge = `後續(需${unlockMap.get(sid)})`;
      }
    }
  }

  function clearHoverBadges(boardEl) {
    for (const el of boardEl.querySelectorAll(".st-sk-card")) {
      el.classList.remove("is-hl-self");
      delete el.dataset.stReqBadge;
      delete el.dataset.stUnlockBadge;
      const nameBox = el.querySelector(".st-sk-card-name");
      if (nameBox) {
        delete nameBox.dataset.stReqBadge;
        delete nameBox.dataset.stUnlockBadge;
      }
    }
  }

  function setSimSkillLevel(graph, baseSkills, skillId, targetLv) {
    const node = graph.nodes.get(skillId);
    if (!node) return;
    const cur = { ...(simSkills || baseSkills) };
    const baseLv = Math.max(0, Math.floor(Number(baseSkills[skillId]) || 0));
    const clamped = Math.max(baseLv, Math.min(node.maxLv, Math.floor(Number(targetLv) || 0)));
    if (clamped > (cur[skillId] || 0)) {
      const prereqs = collectMissingPrereqs(graph, cur, skillId);
      for (const p of prereqs) {
        cur[p.id] = Math.max(cur[p.id] || 0, p.targetLv);
      }
      cur[skillId] = clamped;
    } else {
      cur[skillId] = clamped;
      if (clamped === 0) delete cur[skillId];
      // Cascade lower only simulated additions above baseSkills
      let changed = true;
      while (changed) {
        changed = false;
        for (const n of graph.nodes.values()) {
          if (!(cur[n.id] > 0) || !n.prereqs.length) continue;
          const reqOk = n.prereqs.every((p) => (cur[p.id] || 0) >= p.needLv);
          if (!reqOk) {
            const b = Math.max(0, Math.floor(Number(baseSkills[n.id]) || 0));
            if ((cur[n.id] || 0) > b) {
              if (b > 0) cur[n.id] = b;
              else delete cur[n.id];
              changed = true;
            }
          }
        }
      }
    }
    simSkills = cur;
    onRequestRerender?.();
  }

  function preloadIcons(graph) {
    let triggered = false;
    for (const id of graph.nodes.keys()) {
      if (getSkillIconUrlSync(id)) continue;
      getSkillIconUrl(id).then((url) => {
        if (!url || triggered) return;
        triggered = true;
        if (!iconRefreshTimer) {
          iconRefreshTimer = window.setTimeout(() => {
            iconRefreshTimer = 0;
            onRequestRerender?.();
          }, 40);
        }
      });
    }
  }

  window.addEventListener("scroll", hideTooltip, true);
  window.addEventListener("resize", hideTooltip);

  return {
    hideTooltip,
    resetPreview() {
      previewBranchId = null;
      simSkills = null;
    },
    render({ jobMap, character, matchSet, autoCastSet, breakdown, freeSkills }) {
      if (!mountEl || !jobMap || !character) return;
      const realJobId = character.job;
      if (lastRealJobId && lastRealJobId !== realJobId) {
        previewBranchId = null;
        simSkills = null;
        mobileActiveTier = "0";
        pinnedIds.clear();
      }
      lastRealJobId = realJobId;

      const nextBranches = listStudioNextBranches(jobMap, realJobId);
      if (previewBranchId && !nextBranches.some((b) => b.id === previewBranchId)) {
        previewBranchId = null;
        simSkills = null;
      }

      const isPreviewSim = Boolean(previewBranchId);
      const displayJobId = isPreviewSim ? previewBranchId : realJobId;
      const graph = buildStudioSkillGraph(jobMap, displayJobId);
      if (!graph) return;
      preloadIcons(graph);

      const baseSkills = character.skills || {};
      if (isPreviewSim && !simSkills) simSkills = { ...baseSkills };
      const levels = isPreviewSim ? simSkills : baseSkills;
      const advice = isPreviewSim ? computeStudioJobChangeAdvice(jobMap, graph, levels, character.jobLv) : null;

      const canHideNovice = graph.tiers.length >= 3 && isNoviceJobId(graph.tiers[0]?.jobId);
      const visibleTiers = canHideNovice && !showNovice
        ? graph.tiers.filter((t) => !isNoviceJobId(t.jobId))
        : graph.tiers;

      const frag = document.createDocumentFragment();

      // ── Sub-toolbar: Novice toggle + 2nd-job preview controls ──────────────
      const subbar = document.createElement("div");
      subbar.className = "st-sk-subbar";

      if (canHideNovice) {
        const lbl = document.createElement("label");
        lbl.className = "st-sk-novice-toggle";
        lbl.title = "二轉後預設隱藏初學欄以騰出空間，勾選可顯示初學者技能";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = showNovice;
        cb.addEventListener("change", () => setShowNovice(cb.checked));
        lbl.append(cb, document.createTextNode(" 顯示初學"));
        subbar.append(lbl);
      }

      if (nextBranches.length > 0) {
        const pGroup = document.createElement("div");
        pGroup.className = "st-sk-preview-group";
        if (!isPreviewSim) {
          const openBtn = document.createElement("button");
          openBtn.type = "button";
          openBtn.className = "btn btn-sm st-sk-preview-btn";
          openBtn.textContent = "預覽二轉（轉職試算）";
          openBtn.addEventListener("click", () => {
            previewBranchId = nextBranches[0].id;
            simSkills = { ...baseSkills };
            onRequestRerender?.();
          });
          pGroup.append(openBtn);
        } else {
          for (const br of nextBranches) {
            const bBtn = document.createElement("button");
            bBtn.type = "button";
            bBtn.className = `btn btn-sm st-sk-branch-btn${previewBranchId === br.id ? " is-active" : ""}`;
            bBtn.textContent = br.name;
            bBtn.addEventListener("click", () => {
              if (previewBranchId === br.id) return;
              previewBranchId = br.id;
              simSkills = { ...baseSkills };
              onRequestRerender?.();
            });
            pGroup.append(bBtn);
          }
          const exitBtn = document.createElement("button");
          exitBtn.type = "button";
          exitBtn.className = "btn btn-ghost btn-sm";
          exitBtn.textContent = "退出預覽";
          exitBtn.addEventListener("click", () => {
            previewBranchId = null;
            simSkills = null;
            onRequestRerender?.();
          });
          pGroup.append(exitBtn);
        }
        subbar.append(pGroup);
      }

      const hint = document.createElement("span");
      hint.className = "st-sk-subhint";
      hint.textContent = isPreviewSim
        ? "二轉模擬模式（不會修改角色真實技能點）"
        : "滑鼠移上顯示前置／後續與說明 · 點擊卡片固定說明與掛機開關";
      subbar.append(hint);
      frag.append(subbar);

      // ── Mobile Tier Switcher (shown <= 640px when >= 2 tiers) ─────────────
      const validMobileKeys = new Set(visibleTiers.map((_, idx) => String(idx)));
      validMobileKeys.add("all");
      if (!validMobileKeys.has(mobileActiveTier)) {
        mobileActiveTier = visibleTiers.length > 0 ? "0" : "all";
      }
      if (visibleTiers.length >= 2) {
        const mTabs = document.createElement("div");
        mTabs.className = "st-sk-mobile-tabs";
        mTabs.setAttribute("role", "tablist");
        mTabs.setAttribute("aria-label", "切換技能分欄");
        visibleTiers.forEach((tier, idx) => {
          const key = String(idx);
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = `st-sk-mobile-tab${mobileActiveTier === key ? " is-active" : ""}`;
          btn.setAttribute("role", "tab");
          btn.setAttribute("aria-selected", String(mobileActiveTier === key));
          const tierPts = tier.entries.reduce((s, e) => s + (e.questJobLv != null ? 0 : (levels[e.id] || 0)), 0);
          btn.textContent = `${tier.shortLabel} (${tierPts})`;
          btn.addEventListener("click", () => {
            if (mobileActiveTier === key) return;
            mobileActiveTier = key;
            onRequestRerender?.();
          });
          mTabs.append(btn);
        });
        const allBtn = document.createElement("button");
        allBtn.type = "button";
        allBtn.className = `st-sk-mobile-tab${mobileActiveTier === "all" ? " is-active" : ""}`;
        allBtn.setAttribute("role", "tab");
        allBtn.setAttribute("aria-selected", String(mobileActiveTier === "all"));
        allBtn.textContent = "全部";
        allBtn.addEventListener("click", () => {
          if (mobileActiveTier === "all") return;
          mobileActiveTier = "all";
          onRequestRerender?.();
        });
        mTabs.append(allBtn);
        frag.append(mTabs);
      }

      // ── Multi-Column Board ─────────────────────────────────────────────────
      const boardWrap = document.createElement("div");
      boardWrap.className = "st-sk-board-wrap";
      const board = document.createElement("div");
      board.className = `st-sk-board st-sk-cols-${Math.min(Math.max(visibleTiers.length, 1), 4)}`;

      for (let vIdx = 0; vIdx < visibleTiers.length; vIdx += 1) {
        const tier = visibleTiers[vIdx];
        const col = document.createElement("div");
        const hideOnMobile = visibleTiers.length >= 2 && mobileActiveTier !== "all" && mobileActiveTier !== String(vIdx);
        col.className = `st-sk-col${hideOnMobile ? " is-mobile-hidden" : ""}`;

        const head = document.createElement("div");
        head.className = "st-sk-col-head";
        const colTitle = document.createElement("span");
        colTitle.className = "st-sk-col-title";
        const isSimFirst = Boolean(advice && tier.tierIndex === advice.firstTierIndex);
        const isSimSecond = Boolean(advice && tier.tierIndex === advice.secondTierIndex);
        colTitle.textContent = isSimSecond ? `${tier.shortLabel}（預覽）` : tier.shortLabel;

        const spentBadge = document.createElement("span");
        const isRealFirstWithQuota = Boolean(!isPreviewSim && breakdown.isSecondJob && tier.tierIndex === 1 && breakdown.firstReq > 0);
        const isRealSecond = Boolean(!isPreviewSim && breakdown.isSecondJob && tier.tierIndex === 2);

        if (isSimFirst && advice) {
          spentBadge.className = `st-sk-col-spent ${advice.borrowFromSecond > 0 ? "is-warn" : "is-sim"}`;
          spentBadge.textContent = `模擬 ${advice.firstSpent}/${advice.firstMaxPts}`;
        } else if (isSimSecond && advice) {
          spentBadge.className = `st-sk-col-spent ${advice.overflow > 0 ? "is-warn" : "is-sim"}`;
          spentBadge.textContent = `模擬 ${advice.secondSpent}/${advice.secondPoolCap}`;
        } else if (isRealFirstWithQuota) {
          spentBadge.className = `st-sk-col-spent ${breakdown.firstMissing === 0 ? "is-ok" : "is-warn"}`;
          spentBadge.textContent = breakdown.firstMissing === 0
            ? `已點 ${breakdown.firstSpent}/${breakdown.firstReq} ✓`
            : `已點 ${breakdown.firstSpent}/${breakdown.firstReq}（差 ${breakdown.firstMissing}）`;
        } else if (isRealSecond) {
          spentBadge.className = `st-sk-col-spent ${!freeSkills && breakdown.secondSpent > breakdown.secondCap ? "is-warn" : ""}`;
          spentBadge.textContent = `已點 ${breakdown.secondSpent}/${breakdown.secondCap}`;
        } else {
          const tierPts = tier.entries.reduce((s, e) => s + (e.questJobLv != null ? 0 : (levels[e.id] || 0)), 0);
          spentBadge.className = "st-sk-col-spent";
          spentBadge.textContent = `已點 ${tierPts}`;
        }
        head.append(colTitle, spentBadge);
        col.append(head);

        if (isSimFirst && advice) {
          const simNote = document.createElement("div");
          simNote.className = `st-sk-sim-note${advice.alreadyReached ? " is-ready" : advice.borrowFromSecond > 0 ? " is-warn" : ""}`;
          const parts = [`建議至少 Job ${advice.recommendedJobLv} 二轉`];
          if (advice.currentJobLv != null) {
            parts.push(advice.alreadyReached ? `目前 Job ${advice.currentJobLv} 已達標 ✓` : `距目前 Job ${advice.currentJobLv} 差 ${advice.levelsToGo} 級`);
          }
          if (advice.borrowFromSecond > 0) parts.push(`超過 ${advice.firstMaxPts} 點，需借二轉 ${advice.borrowFromSecond} 點`);
          else if (advice.earlyLossAt40 > 0) parts.push(`若 Job ${advice.minChangeJobLv} 早轉會少 ${advice.earlyLossAt40} 點`);
          else parts.push(`Job ${advice.minChangeJobLv} 轉職即可不缺點`);
          simNote.textContent = parts.join(" · ");
          col.append(simNote);
        } else if (isRealFirstWithQuota && breakdown.firstMissing > 0 && !freeSkills) {
          const note = document.createElement("div");
          note.className = "st-sk-quota-note";
          note.textContent = `一轉需點滿 ${breakdown.firstReq} 點（尚差 ${breakdown.firstMissing} 點，可先試點二轉再補齊）`;
          col.append(note);
        }

        const body = document.createElement("div");
        body.className = "st-sk-col-body";

        for (const entry of tier.entries) {
          const node = graph.nodes.get(entry.id);
          if (!node) continue;
          const curLv = Math.max(0, Math.floor(Number(levels[node.id]) || 0));
          const isMatch = isPreviewSim || !matchSet || matchSet.has(node.id);
          const isPinned = pinnedIds.has(node.id);
          const isAuto = !isPreviewSim && curLv > 0 && node.attack && autoCastSet.has(node.id);
          const minFloor = isPreviewSim
            ? Math.max(0, Math.floor(Number(baseSkills[node.id]) || 0))
            : (!freeSkills && node.id === "NV_BASIC" && !isNoviceJobId(realJobId) ? 9 : 0);
          const minInfo = computeSkillMinTarget(graph, levels, node.id, minFloor);

          const card = document.createElement("div");
          card.className = [
            "st-sk-card",
            curLv > 0 ? "is-learned" : "",
            curLv >= node.maxLv ? "is-maxed" : "",
            !isMatch ? "is-dimmed" : "",
            isPinned ? "is-pinned" : "",
          ].filter(Boolean).join(" ");
          card.dataset.skillId = node.id;

          const top = document.createElement("div");
          top.className = "st-sk-card-top";

          const nameWrap = document.createElement("div");
          nameWrap.className = "st-sk-card-name";

          const packIconUrl = getSkillIconUrlSync(node.id);
          if (packIconUrl) {
            const img = document.createElement("img");
            img.className = "st-sk-icon";
            img.src = packIconUrl;
            img.alt = "";
            img.width = 24;
            img.height = 24;
            nameWrap.append(img);
          } else if (createFallbackIconEl) {
            const fb = createFallbackIconEl(node);
            fb.classList.add("st-sk-fb-icon");
            nameWrap.append(fb);
          }

          const nameTxt = document.createElement("span");
          nameTxt.className = "st-sk-name-txt";
          nameTxt.textContent = node.name;
          nameWrap.append(nameTxt);

          const weaponBadge = formatSkillWeaponBadge(node);
          if (weaponBadge) {
            const wTag = document.createElement("span");
            wTag.className = "st-sk-tag is-weapon";
            wTag.textContent = weaponBadge;
            wTag.title = `限定武器：${weaponBadge}`;
            nameWrap.append(wTag);
          }

          if (node.questJobLv != null) {
            const qTag = document.createElement("span");
            qTag.className = "st-sk-tag";
            qTag.textContent = "任務";
            nameWrap.append(qTag);
          } else if (isAuto) {
            const aTag = document.createElement("span");
            aTag.className = "st-sk-tag is-auto";
            aTag.textContent = "施放";
            nameWrap.append(aTag);
          }

          const ctrl = document.createElement("div");
          ctrl.className = "st-sk-card-ctrl";

          const lvEl = document.createElement("span");
          lvEl.className = `st-sk-lv${curLv >= node.maxLv ? " is-max" : curLv > 0 ? " is-has" : ""}`;
          lvEl.textContent = `${curLv}/${node.maxLv}`;

          const canLower = curLv > minFloor;
          const canRaise = curLv < node.maxLv;
          const canMax = canRaise && node.maxLv > 1;

          const applyLevel = (nextLv) => {
            if (isPreviewSim) setSimSkillLevel(graph, baseSkills, node.id, nextLv);
            else onSetRealSkillLevel(node.id, nextLv);
          };

          const clearBtn = document.createElement("button");
          clearBtn.type = "button";
          clearBtn.className = "st-sk-mini-btn is-clear";
          clearBtn.textContent = String(canLower ? minInfo.nextLv : minFloor);
          clearBtn.disabled = !canLower;
          clearBtn.title = canLower
            ? (minInfo.nextLv > minFloor ? `退回前置最低需求 Lv ${minInfo.nextLv}（再按可退至 Lv ${minFloor}）` : `一鍵退回 Lv ${minFloor}`)
            : `已達最低 Lv ${minFloor}`;
          clearBtn.setAttribute("aria-label", `${node.name} 退回最低`);
          clearBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            applyLevel(minInfo.nextLv);
          });

          const minusBtn = document.createElement("button");
          minusBtn.type = "button";
          minusBtn.className = "st-sk-mini-btn";
          minusBtn.textContent = "−";
          minusBtn.disabled = !canLower;
          minusBtn.setAttribute("aria-label", `${node.name} −1`);
          minusBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            applyLevel(curLv - 1);
          });

          const plusBtn = document.createElement("button");
          plusBtn.type = "button";
          plusBtn.className = "st-sk-mini-btn";
          plusBtn.textContent = "＋";
          plusBtn.disabled = !canRaise;
          plusBtn.setAttribute("aria-label", `${node.name} +1`);
          plusBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            applyLevel(curLv + 1);
          });

          const maxBtn = document.createElement("button");
          maxBtn.type = "button";
          maxBtn.className = "st-sk-mini-btn is-max";
          maxBtn.textContent = "滿";
          maxBtn.disabled = !canMax;
          maxBtn.setAttribute("aria-label", `${node.name} 一鍵點滿`);
          maxBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            applyLevel(node.maxLv);
          });

          ctrl.append(lvEl, clearBtn, minusBtn, plusBtn, maxBtn);
          top.append(nameWrap, ctrl);
          card.append(top);

          if (isPinned) {
            const drawer = document.createElement("div");
            drawer.className = "st-sk-card-desc";
            buildDetailContent(drawer, node, curLv, levels, {
              isAutoCast: isAuto,
              showAutoToggle: !isPreviewSim && curLv > 0 && Boolean(node.attack),
              onToggleAuto: (checked) => onToggleAutoCast(node.id, checked),
            });
            card.append(drawer);
          }

          card.addEventListener("click", (e) => {
            if (e.target.closest("button, input, label")) return;
            if (pinnedIds.has(node.id)) pinnedIds.delete(node.id);
            else pinnedIds.add(node.id);
            hideTooltip();
            onRequestRerender?.();
          });

          card.addEventListener("contextmenu", (e) => {
            if (canLower) {
              e.preventDefault();
              e.stopPropagation();
              applyLevel(curLv - 1);
            }
          });

          card.addEventListener("mouseenter", () => {
            applyHoverBadges(board, graph, node.id);
            showTooltipFor(card, node, curLv, levels);
          });
          card.addEventListener("mouseleave", () => {
            clearHoverBadges(board);
            if (hoveredSkillId === node.id) hideTooltip();
          });

          body.append(card);
        }

        col.append(body);
        board.append(col);
      }

      boardWrap.append(board);
      frag.append(boardWrap);

      // ── Sticky simulation summary bar for 1st-job 2nd-job preview ─────────
      if (isPreviewSim && advice) {
        const bar = document.createElement("div");
        bar.className = "st-sk-sim-bar";
        const msg = document.createElement("span");
        msg.className = `st-sk-sim-bar-msg${advice.overflow > 0 ? " is-error" : ""}`;
        if (advice.overflow > 0) {
          msg.textContent = `⚠ 總計 ${advice.totalSpent}/${advice.totalMaxPts} 點（超出上限 ${advice.overflow} 點），即使 Job ${advice.firstMaxJobLv} 二轉仍點不完`;
        } else {
          const tail = advice.currentJobLv != null
            ? (advice.alreadyReached ? `（目前 Job ${advice.currentJobLv} 已達標 ✓）` : `（目前 Job ${advice.currentJobLv}，再練 ${advice.levelsToGo} 級）`)
            : "";
          const alt = advice.secondSpent > 0 && advice.minBuildJobLv < advice.recommendedJobLv
            ? ` · 若願用二轉餘點補一轉，最快 Job ${advice.minBuildJobLv} 可轉`
            : "";
          msg.textContent = `【${advice.secondJobName}試算】一轉 ${advice.firstSpent}/${advice.firstMaxPts} ＋ 二轉 ${advice.secondSpent}/${advice.secondMaxPts} → 建議 Job ${advice.recommendedJobLv} 二轉${tail}${alt}`;
        }
        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "btn btn-outline btn-sm";
        resetBtn.textContent = "重設模擬";
        resetBtn.addEventListener("click", () => {
          simSkills = { ...baseSkills };
          onRequestRerender?.();
        });
        const exitBtn = document.createElement("button");
        exitBtn.type = "button";
        exitBtn.className = "btn btn-ghost btn-sm";
        exitBtn.textContent = "退出預覽";
        exitBtn.addEventListener("click", () => {
          previewBranchId = null;
          simSkills = null;
          onRequestRerender?.();
        });
        bar.append(msg, resetBtn, exitBtn);
        frag.append(bar);
      }

      mountEl.replaceChildren(frag);
    },
  };
}
