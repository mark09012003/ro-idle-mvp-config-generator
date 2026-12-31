// Studio Mobile Floating-Sheet & Deconstructed Sub-View Controller (<= 768px only)
// Keeps desktop (> 768px) completely untouched while eliminating long vertical scrolling on phones.

const MOBILE_MQ = "(max-width: 768px)";

function createSheetHeader(title, onClose) {
  const head = document.createElement("div");
  head.className = "msheet-header";
  const handle = document.createElement("div");
  handle.className = "msheet-handle";
  handle.setAttribute("aria-hidden", "true");
  const row = document.createElement("div");
  row.className = "msheet-head-row";
  const h = document.createElement("strong");
  h.className = "msheet-title";
  h.textContent = title;
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "btn btn-outline btn-sm msheet-close-btn";
  closeBtn.textContent = "完成";
  closeBtn.addEventListener("click", onClose);
  row.append(h, closeBtn);
  head.append(handle, row);
  return head;
}

export function initStudioMobileShell({ onAfterTabSync } = {}) {
  const $ = (id) => document.getElementById(id);
  const mq = window.matchMedia(MOBILE_MQ);

  // Shared backdrop for all floating mobile sheets
  let backdrop = $("mobile-sheet-backdrop");
  if (!backdrop) {
    backdrop = document.createElement("div");
    backdrop.id = "mobile-sheet-backdrop";
    backdrop.className = "msheet-backdrop";
    backdrop.hidden = true;
    document.body.append(backdrop);
  }

  let activeSheet = null; // { key, el, wasHidden, restoreParent, restoreNext }

  function closeSheet() {
    if (!activeSheet) return;
    const { key, el, wasHidden } = activeSheet;
    activeSheet = null;
    if (el) {
      el.classList.remove("is-msheet-open");
      if (key === "stats") {
        el.classList.remove("is-expanded");
      }
      if (wasHidden && (key === "import" || key === "rpack" || key === "menu")) {
        el.hidden = true;
      }
    }
    backdrop.hidden = true;
    document.body.classList.remove("msheet-lock");
    for (const btn of document.querySelectorAll("[data-msheet-trigger]")) {
      btn.classList.remove("is-active");
      btn.setAttribute("aria-expanded", "false");
    }
  }

  function ensureSheetHeader(el, title) {
    if (!el || el.querySelector(":scope > .msheet-header")) return;
    el.prepend(createSheetHeader(title, closeSheet));
  }

  function openSheet(key, el, title) {
    if (!mq.matches || !el) return;
    if (activeSheet?.key === key) {
      closeSheet();
      return;
    }
    closeSheet();
    const wasHidden = el.hidden;
    if (el.hidden) el.hidden = false;
    ensureSheetHeader(el, title);
    el.classList.add("is-msheet-open");
    if (key === "stats") {
      el.classList.add("is-expanded");
    }
    backdrop.hidden = false;
    document.body.classList.add("msheet-lock");
    activeSheet = { key, el, wasHidden };
    for (const btn of document.querySelectorAll(`[data-msheet-trigger="${key}"]`)) {
      btn.classList.add("is-active");
      btn.setAttribute("aria-expanded", "true");
    }
  }

  backdrop.addEventListener("click", closeSheet);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && activeSheet) closeSheet();
  });

  // ── 1. Mobile Tools Menu Sheet (replaces crowded topbar buttons) ──────────
  let toolsSheet = $("mobile-tools-sheet");
  if (!toolsSheet) {
    toolsSheet = document.createElement("section");
    toolsSheet.id = "mobile-tools-sheet";
    toolsSheet.className = "panel msheet-menu-panel";
    toolsSheet.hidden = true;
    toolsSheet.setAttribute("aria-label", "工作室工具選單");
    toolsSheet.innerHTML = `
      <div class="msheet-menu-grid">
        <button type="button" class="msheet-menu-tile" data-mmenu="char">
          <strong>角色管理與存檔</strong>
          <span>切換自訂／匯入角色、新建、儲存、傳到手機</span>
        </button>
        <button type="button" class="msheet-menu-tile" data-mmenu="import">
          <strong>匯入遊戲角色</strong>
          <span>書籤秒開、剪貼簿貼上或匯入 JSON 快照</span>
        </button>
        <button type="button" class="msheet-menu-tile" data-mmenu="rpack">
          <strong>本機資源包（選用）</strong>
          <span>載入戰鬥動畫、裝備與技能圖示</span>
        </button>
        <button type="button" class="msheet-menu-tile" data-mmenu="theme">
          <strong id="mmenu-theme-label">切換深／淺色主題</strong>
          <span>立即切換介面配色</span>
        </button>
        <button type="button" class="msheet-menu-tile" data-mmenu="stats">
          <strong>完整角色能力面板</strong>
          <span>檢視詳細數值、試算裝備明細與 DPS 基準</span>
        </button>
        <a class="msheet-menu-tile" href="../">
          <strong>← 返回巡迴配置</strong>
          <span>切換回 MVP 地圖巡迴配置產生器</span>
        </a>
      </div>
    `;
    document.body.append(toolsSheet);

    toolsSheet.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-mmenu]");
      if (!btn) return;
      const act = btn.dataset.mmenu;
      if (act === "char") {
        openSheet("char", $("char-bar"), "角色切換與管理");
      } else if (act === "import") {
        const drawer = $("import-drawer");
        if (drawer) {
          drawer.hidden = false;
          openSheet("import", drawer, "匯入遊戲角色");
        }
      } else if (act === "rpack") {
        const drawer = $("resource-pack-drawer");
        if (drawer) {
          drawer.hidden = false;
          openSheet("rpack", drawer, "本機資源包管理");
        }
      } else if (act === "theme") {
        $("theme-toggle")?.click();
        syncMenuThemeLabel();
      } else if (act === "stats") {
        openSheet("stats", $("character-panel"), "即時角色能力與 DPS 基準");
      }
    });
  }

  function syncMenuThemeLabel() {
    const lbl = $("mmenu-theme-label");
    const tBtn = $("theme-toggle");
    if (lbl && tBtn) lbl.textContent = `主題模式（目前：${tBtn.textContent.trim()}）`;
  }

  // Wire topbar mobile triggers
  $("mobile-topbar-role-btn")?.addEventListener("click", () => {
    openSheet("char", $("char-bar"), "角色切換與管理");
  });
  $("mobile-topbar-stats")?.addEventListener("click", () => {
    openSheet("stats", $("character-panel"), "即時角色能力與 DPS 基準");
  });
  $("mobile-topbar-menu")?.addEventListener("click", () => {
    syncMenuThemeLabel();
    openSheet("menu", toolsSheet, "模擬工作室工具");
  });

  // Also intercept close buttons of import / resource-pack drawers when open as mobile sheets
  $("close-import")?.addEventListener("click", () => {
    if (activeSheet?.key === "import") closeSheet();
  });
  $("close-resource-pack")?.addEventListener("click", () => {
    if (activeSheet?.key === "rpack") closeSheet();
  });

  // ── 2. Per-Tab Sub-View Switchers (Eliminates Vertical Scrolling) ─────────
  const subStates = {
    build: "stats",     // stats | identity | radar
    simulate: "target", // target | result | gear | recommend
    tower: "config",    // config | party | report
  };

  function applyBuildSub(sub) {
    subStates.build = sub;
    const tab = $("tab-build");
    if (!tab) return;
    tab.dataset.mobileSub = sub;
    for (const b of tab.querySelectorAll("[data-build-sub]")) {
      const on = b.dataset.buildSub === sub;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", String(on));
    }
  }

  function applySimSub(sub) {
    subStates.simulate = sub;
    const tab = $("tab-simulate");
    if (!tab) return;
    tab.dataset.mobileSub = sub;
    for (const b of tab.querySelectorAll("[data-sim-sub]")) {
      const on = b.dataset.simSub === sub;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", String(on));
    }
  }

  function applyTowerSub(sub) {
    subStates.tower = sub;
    const tab = $("tab-tower");
    if (!tab) return;
    tab.dataset.mobileSub = sub;
    for (const b of tab.querySelectorAll("[data-tower-sub]")) {
      const on = b.dataset.towerSub === sub;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", String(on));
    }
  }

  // Bind Build sub-tabs
  for (const b of document.querySelectorAll("[data-build-sub]")) {
    b.addEventListener("click", () => {
      applyBuildSub(b.dataset.buildSub);
      window.scrollTo({ top: 0, behavior: "instant" });
    });
  }
  applyBuildSub("stats");

  // Bind Simulate sub-tabs
  for (const b of document.querySelectorAll("[data-sim-sub]")) {
    b.addEventListener("click", () => {
      applySimSub(b.dataset.simSub);
      window.scrollTo({ top: 0, behavior: "instant" });
    });
  }
  applySimSub("target");

  // Auto-switch to Result sub-view when user explicitly runs simulation on mobile
  $("calculate")?.addEventListener("click", () => {
    if (mq.matches) applySimSub("result");
  });
  $("live-sim-run")?.addEventListener("click", () => {
    if (mq.matches && subStates.simulate === "target") applySimSub("result");
  });

  // Bind Tower sub-tabs
  for (const b of document.querySelectorAll("[data-tower-sub]")) {
    b.addEventListener("click", () => {
      applyTowerSub(b.dataset.towerSub);
      window.scrollTo({ top: 0, behavior: "instant" });
    });
  }
  applyTowerSub("config");

  $("tower-run")?.addEventListener("click", () => {
    if (mq.matches) applyTowerSub("report");
  });

  // ── 3. Per-Tab Floating Helper Sheet Triggers (Skills, Gear, Buffs) ───────
  function ensureSkillSheetExtras() {
    const panel = $("mobile-skill-tools-panel");
    if (!panel || panel.querySelector(".msheet-extra-acts")) return;
    const bar = document.createElement("div");
    bar.className = "msheet-extra-acts";
    const freeCb = document.createElement("label");
    freeCb.className = "check inline-check";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = Boolean($("build-free-skills")?.checked);
    cb.addEventListener("change", () => {
      const real = $("build-free-skills");
      if (real && real.checked !== cb.checked) real.click();
    });
    freeCb.append(cb, document.createTextNode(" 不限技能點"));
    const qBtn = document.createElement("button");
    qBtn.type = "button";
    qBtn.className = "btn btn-outline btn-sm";
    qBtn.textContent = "全學任務";
    qBtn.addEventListener("click", () => { $("skills-learn-quests")?.click(); closeSheet(); });
    const rBtn = document.createElement("button");
    rBtn.type = "button";
    rBtn.className = "btn btn-danger-ghost btn-sm";
    rBtn.textContent = "重置技能";
    rBtn.addEventListener("click", () => { $("skills-reset")?.click(); closeSheet(); });
    bar.append(freeCb, qBtn, rBtn);
    panel.append(bar);
  }

  function ensureBuffSheetExtras() {
    const panel = $("mobile-buff-filter-wrap");
    if (!panel || panel.querySelector(".msheet-extra-acts")) return;
    const bar = document.createElement("div");
    bar.className = "msheet-extra-acts";
    const autoLbl = document.createElement("label");
    autoLbl.className = "check inline-check";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = Boolean($("auto-buffs")?.checked);
    cb.addEventListener("change", () => {
      const real = $("auto-buffs");
      if (real && real.checked !== cb.checked) real.click();
    });
    autoLbl.append(cb, document.createTextNode(" 允許自補 Buff"));
    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = "btn btn-outline btn-sm";
    allBtn.textContent = "全部勾選";
    allBtn.addEventListener("click", () => { $("buff-select-all")?.click(); closeSheet(); });
    const clrBtn = document.createElement("button");
    clrBtn.type = "button";
    clrBtn.className = "btn btn-danger-ghost btn-sm";
    clrBtn.textContent = "清除勾選";
    clrBtn.addEventListener("click", () => { $("clear-manual-buffs")?.click(); closeSheet(); });
    bar.append(autoLbl, allBtn, clrBtn);
    panel.append(bar);
  }

  $("mobile-skill-tools-btn")?.addEventListener("click", () => {
    ensureSkillSheetExtras();
    const cb = $("mobile-skill-tools-panel")?.querySelector('.msheet-extra-acts input[type="checkbox"]');
    if (cb) cb.checked = Boolean($("build-free-skills")?.checked);
    openSheet("skill-tools", $("mobile-skill-tools-panel"), "技能篩選・檢視模式・重設");
  });

  $("mobile-gear-autofill-btn")?.addEventListener("click", () => {
    openSheet("gear-autofill", $("gear-autofill-bar"), "一鍵推薦配滿 10 部位");
  });
  $("mobile-gear-loadouts-btn")?.addEventListener("click", () => {
    openSheet("gear-loadouts", $("gear-loadouts-bar"), "整套配裝記憶");
  });
  $("mobile-gear-sets-btn")?.addEventListener("click", () => {
    const setsEl = $("gear-sets-panel");
    const cardSetsEl = $("job-card-sets-panel");
    const host = $("mobile-gear-sets-sheet");
    if (host) {
      openSheet("gear-sets", host, "套裝與職業卡套");
      // Make sure visible sets panels render nicely inside
      if (setsEl && !setsEl.hidden) setsEl.classList.add("is-in-sheet");
      if (cardSetsEl && !cardSetsEl.hidden) cardSetsEl.classList.add("is-in-sheet");
    }
  });
  $("mobile-gear-reset-btn")?.addEventListener("click", () => {
    $("gear-reset-all")?.click();
  });

  $("mobile-buff-filter-btn")?.addEventListener("click", () => {
    ensureBuffSheetExtras();
    const cb = $("mobile-buff-filter-wrap")?.querySelector('.msheet-extra-acts input[type="checkbox"]');
    if (cb) cb.checked = Boolean($("auto-buffs")?.checked);
    openSheet("buff-filter", $("mobile-buff-filter-wrap"), "Buff 來源與分類篩選");
  });
  $("mobile-buff-selected-btn")?.addEventListener("click", () => {
    // Toggle between All and Selected buff filter pill
    const selBtn = document.querySelector('#buff-view-pills [data-buff-view="selected"], [data-view="selected"], .buff-filter-bar button[data-value="selected"]');
    const allBtn = document.querySelector('#buff-view-pills [data-buff-view="all"], [data-view="all"], .buff-filter-bar button[data-value="all"]');
    if (selBtn && allBtn) {
      const isSel = selBtn.classList.contains("is-active") || selBtn.getAttribute("aria-pressed") === "true";
      (isSel ? allBtn : selBtn).click();
      $("mobile-buff-selected-btn").classList.toggle("is-active", !isSel);
    } else {
      openSheet("buff-filter", $("mobile-buff-filter-wrap"), "Buff 來源與分類篩選");
    }
  });

  // Dismissable mobile status toast (click to clear)
  $("status")?.addEventListener("click", () => {
    if (mq.matches) {
      const st = $("status");
      if (st) st.classList.add("is-mobile-dismissed");
    }
  });
  const statusEl = $("status");
  if (statusEl) {
    let toastTimer = 0;
    const statusObs = new MutationObserver(() => {
      if (!mq.matches) return;
      const txt = (statusEl.textContent || "").trim();
      statusEl.classList.remove("is-mobile-dismissed");
      if (toastTimer) clearTimeout(toastTimer);
      if (txt) {
        toastTimer = window.setTimeout(() => {
          statusEl.classList.add("is-mobile-dismissed");
        }, 3800);
      }
    });
    statusObs.observe(statusEl, { childList: true, characterData: true, subtree: true });
    if ((statusEl.textContent || "").trim()) {
      window.setTimeout(() => statusEl.classList.add("is-mobile-dismissed"), 3800);
    }
  }

  // Close sheet automatically if viewport resizes to desktop
  mq.addEventListener("change", (ev) => {
    if (!ev.matches) closeSheet();
  });

  return {
    closeSheet,
    openStatsSheet() { openSheet("stats", $("character-panel"), "即時角色能力與 DPS 基準"); },
    setBuildSub: applyBuildSub,
    setSimSub: applySimSub,
    setTowerSub: applyTowerSub,
    syncRoleChip(name, meta) {
      const nEl = $("mobile-role-name");
      const mEl = $("mobile-role-meta");
      if (nEl) nEl.textContent = name || "自訂角色";
      if (mEl) mEl.textContent = meta || "";
    },
    syncLiveDps(text, { up = false, down = false } = {}) {
      const pill = $("mobile-topbar-stats");
      if (!pill) return;
      pill.textContent = `${text} ▾`;
      pill.classList.toggle("is-up", up);
      pill.classList.toggle("is-down", down);
    },
    onMainTabChanged() {
      closeSheet();
      onAfterTabSync?.();
    },
  };
}
