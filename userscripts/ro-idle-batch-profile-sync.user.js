// ==UserScript==
// @name         北歐神話：諾倫放置 — 配置區塊批次套用（原生介面版）
// @namespace    https://github.com/mark09012003/ro-idle-mvp-config-generator
// @version      3.0.0
// @description  使用 ro-idle.app 原生 xp-window／xp-group／xp-btn 介面樣式，將修改中的掛機設定（可自選大區塊或細項，如自動存倉、倉庫補給、藥水等）一次套用到指定的單一或多個已存配置（01、02、03…）。
// @author       mark09012003
// @license      MIT
// @homepageURL  https://github.com/mark09012003/ro-idle-mvp-config-generator
// @supportURL   https://github.com/mark09012003/ro-idle-mvp-config-generator/issues
// @downloadURL  https://mark09012003.github.io/ro-idle-mvp-config-generator/userscripts/ro-idle-batch-profile-sync.user.js
// @updateURL    https://mark09012003.github.io/ro-idle-mvp-config-generator/userscripts/ro-idle-batch-profile-sync.user.js
// @match        https://ro-idle.app/*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
  "use strict";

  const STYLE_ID = "ro-batch-sync-style";
  const BACKDROP_ID = "ro-batch-sync-backdrop";
  const BACKUP_KEY_PREFIX = "ro-idle:batch-sync:backup:";

  const SECTION_DEFS = [
    {
      id: "items",
      label: "道具・存倉・補給・拾取",
      children: [
        { id: "items.autoStorage", label: "自動存倉（道具存放）", keys: ["autoStorage"] },
        { id: "items.restock", label: "倉庫補給", keys: ["restock"] },
        { id: "items.townBuy", label: "城鎮購買", keys: ["townBuy", "autoBuy"] },
        { id: "items.autoSell", label: "自動販賣", keys: ["autoSell"] },
        { id: "items.loot", label: "拾取與篩選", keys: ["autoLoot", "lootFilter", "lootPriority", "rarePickup"] },
        { id: "items.misc", label: "負重／修裝／鑑定", keys: ["supplyWeightPercent", "autoRepair", "autoIdentify"] },
      ],
    },
    {
      id: "recovery",
      label: "藥水・回復・坐下",
      children: [
        { id: "recovery.hpPotion", label: "HP 藥水", keys: ["hpPotion"] },
        { id: "recovery.spPotion", label: "SP 藥水", keys: ["spPotion"] },
        { id: "recovery.buffPotion", label: "Buff 藥水", keys: ["buffPotion"] },
        { id: "recovery.cureItems", label: "異常解除道具", keys: ["cureItems"] },
        { id: "recovery.recovery", label: "恢復順序", keys: ["recovery"] },
        { id: "recovery.sit", label: "坐下回復", keys: ["sit"] },
      ],
    },
    {
      id: "skills",
      label: "技能與切磋",
      children: [
        { id: "skills.main", label: "掛機技能", keys: ["skills"] },
        { id: "skills.duel", label: "切磋技能", keys: ["duel"] },
      ],
    },
    {
      id: "escape",
      label: "逃生與瞬移",
      keys: ["escape", "siegeThreshold", "autoReturnAfterWing"],
    },
    {
      id: "map",
      label: "地圖・輪替・選怪規則",
      children: [
        { id: "map.location", label: "掛機地圖／輪替／覆寫", keys: ["lockMap", "mapRotation", "mapOverrides"] },
        { id: "map.monsters", label: "選怪／怪物控制／引怪數", keys: ["targets", "monsterRules", "lureCount"] },
      ],
    },
    {
      id: "equip",
      label: "換裝規則",
      keys: ["equipRules"],
    },
    {
      id: "macros",
      label: "事件巨集",
      keys: ["macros"],
    },
    {
      id: "party",
      label: "組隊行為・寵物／生命體",
      children: [
        { id: "party.team", label: "組隊協助與輔助", keys: ["partyAssist", "partyAssistSkipEscape", "partyAssistNames", "partySupport"] },
        { id: "party.homun", label: "人工生命體", keys: ["homun"] },
        { id: "party.pet", label: "寵物", keys: ["pet"] },
      ],
    },
    {
      id: "other",
      label: "其他掛機設定",
      children: [
        { id: "other.profileSwitch", label: "自動切換配置檔", keys: ["profileSwitch"] },
        { id: "other.combat", label: "攻擊方式／狂怒", keys: ["combat", "autoBerserk"] },
        { id: "other.stats", label: "自動配點", keys: ["statsAddAuto"] },
        { id: "other.limits", label: "停止條件／死後復掛", keys: ["stopAtLv", "deathLimit", "stopOnNoIncome", "stopOnOverweight", "autoResumeAfterDeath"] },
      ],
    },
  ];

  const LEGEND_TO_LEAVES = [
    { match: "道具設定", leaves: ["items.autoStorage", "items.autoSell", "items.restock", "items.townBuy", "items.loot"] },
    { match: "回城與負重", leaves: ["items.autoStorage", "items.autoSell", "items.misc"] },
    { match: "藥水與補給", leaves: ["recovery.hpPotion", "recovery.spPotion", "recovery.buffPotion", "recovery.cureItems", "recovery.recovery", "items.restock", "items.townBuy"] },
    { match: "箭矢與魔力礦石", leaves: ["items.restock", "items.townBuy"] },
    { match: "休息與撿取", leaves: ["recovery.sit", "items.loot"] },
    { match: "掛機地圖", leaves: ["map.location"] },
    { match: "地圖輪替", leaves: ["map.location"] },
    { match: "依地圖另外設定", leaves: ["map.location"] },
    { match: "選怪", leaves: ["map.monsters"] },
    { match: "怪物控制", leaves: ["map.monsters"] },
    { match: "逃生", leaves: ["escape", "other.limits"] },
    { match: "換裝規則", leaves: ["equip"] },
    { match: "掛機技能", leaves: ["skills.main"] },
    { match: "切磋技能", leaves: ["skills.duel"] },
    { match: "攻擊方式", leaves: ["other.combat"] },
    { match: "事件巨集", leaves: ["macros"] },
    { match: "組隊行為", leaves: ["party.team"] },
    { match: "人工生命體", leaves: ["party.homun"] },
    { match: "寵物", leaves: ["party.pet"] },
    { match: "自動配點", leaves: ["other.stats"] },
    { match: "自動切換配置檔", leaves: ["other.profileSwitch"] },
  ];

  const LEAF_ITEMS = [];
  for (const sec of SECTION_DEFS) {
    if (Array.isArray(sec.children) && sec.children.length) {
      for (const child of sec.children) {
        LEAF_ITEMS.push({ id: child.id, parentId: sec.id, label: child.label, keys: child.keys });
      }
    } else {
      LEAF_ITEMS.push({ id: sec.id, parentId: sec.id, label: sec.label, keys: sec.keys });
    }
  }
  const LEAF_BY_ID = new Map(LEAF_ITEMS.map((item) => [item.id, item]));

  function cloneJson(value) {
    if (typeof structuredClone === "function") return structuredClone(value);
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  }

  function stableStringify(value) {
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) return "[" + value.map(stableStringify).join(",") + "]";
    const keys = Object.keys(value).sort();
    return "{" + keys.map((k) => JSON.stringify(k) + ":" + stableStringify(value[k])).join(",") + "}";
  }

  function mergeSelectedKeys(targetConfig, sourceConfig, selectedLeafIds) {
    const next = cloneJson(targetConfig && typeof targetConfig === "object" ? targetConfig : {});
    const src = sourceConfig && typeof sourceConfig === "object" ? sourceConfig : {};
    const keysToCopy = new Set();
    for (const leafId of selectedLeafIds) {
      const leaf = LEAF_BY_ID.get(leafId);
      if (!leaf) continue;
      for (const k of leaf.keys) keysToCopy.add(k);
    }
    for (const key of keysToCopy) {
      if (Object.prototype.hasOwnProperty.call(src, key) && src[key] !== undefined) {
        next[key] = cloneJson(src[key]);
      } else {
        delete next[key];
      }
    }
    return next;
  }

  function detectChangedLeafIds(currentConfig, baselineConfig) {
    const cur = currentConfig && typeof currentConfig === "object" ? currentConfig : {};
    const base = baselineConfig && typeof baselineConfig === "object" ? baselineConfig : {};
    const changed = [];
    for (const leaf of LEAF_ITEMS) {
      const differs = leaf.keys.some((key) => stableStringify(cur[key]) !== stableStringify(base[key]));
      if (differs) changed.push(leaf.id);
    }
    return changed;
  }

  function compareProfileName(a, b) {
    const na = String(a?.name ?? a ?? "");
    const nb = String(b?.name ?? b ?? "");
    const numA = /^\d+$/.test(na) ? Number(na) : null;
    const numB = /^\d+$/.test(nb) ? Number(nb) : null;
    if (numA !== null && numB !== null) return numA - numB;
    if (numA !== null) return -1;
    if (numB !== null) return 1;
    return na.localeCompare(nb, "zh-Hant");
  }

  function resolveLegendLeaves(legendText) {
    const clean = String(legendText || "").replace(/^[▶▼]\s*/, "").trim();
    const hit = LEGEND_TO_LEAVES.find((entry) => clean.includes(entry.match));
    return hit ? hit.leaves : null;
  }

  // =========================================================================
  // ro-idle.app Same-Origin API Helpers
  // =========================================================================

  async function fetchCharacters() {
    const res = await fetch("/api/characters", { credentials: "same-origin" });
    if (!res.ok) throw new Error(`讀取角色列表失敗（HTTP ${res.status}），請先登入遊戲。`);
    const data = await res.json();
    if (Array.isArray(data)) return data;
    if (Array.isArray(data?.characters)) return data.characters;
    return [];
  }

  async function fetchCharacterSnapshot(charId) {
    const res = await fetch(`/api/characters/${encodeURIComponent(charId)}?deferCatchup=1`, {
      credentials: "same-origin",
    });
    if (!res.ok) throw new Error(`讀取角色設定失敗（HTTP ${res.status}）。`);
    const payload = await res.json();
    const snapshot = payload?.snapshot;
    if (!snapshot || typeof snapshot !== "object" || !snapshot.character) {
      throw new Error("伺服器未回傳有效的角色快照。");
    }
    return {
      character: snapshot.character,
      config: snapshot.config && typeof snapshot.config === "object" ? snapshot.config : {},
      profiles: Array.isArray(snapshot.profiles) ? [...snapshot.profiles].sort(compareProfileName) : [],
      activeProfile: snapshot.activeProfile ?? null,
    };
  }

  async function sendCharacterCommand(charId, command) {
    const retryableCodes = new Set(["BUSY_CATCHING_UP", "SERVER_BUSY", "RATE_LIMITED", "REVISION_CONFLICT"]);
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const commandId =
        globalThis.crypto && typeof globalThis.crypto.randomUUID === "function"
          ? globalThis.crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      try {
        const res = await fetch(`/api/characters/${encodeURIComponent(charId)}/commands`, {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "content-type": "application/json",
            "x-ro-client": "1",
          },
          body: JSON.stringify({ commandId, command }),
        });
        const text = await res.text();
        let body = {};
        try {
          body = text ? JSON.parse(text) : {};
        } catch {
          body = {};
        }
        if (res.ok) return { ok: true };
        const code = body?.error?.code || `HTTP_${res.status}`;
        const msg = body?.error?.message || `伺服器拒絕請求（HTTP ${res.status}）`;
        if (attempt < 3 && (retryableCodes.has(code) || [429, 502, 503, 504].includes(res.status))) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          continue;
        }
        return { ok: false, error: msg };
      } catch (err) {
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          continue;
        }
        return { ok: false, error: err?.message || String(err) };
      }
    }
    return { ok: false, error: "伺服器忙碌，重試後仍未成功。" };
  }

  function findNativeApplyButton() {
    const btns = document.querySelectorAll("button.xp-btn");
    for (const btn of btns) {
      if (btn.textContent?.trim() === "套用設定") return btn;
    }
    return null;
  }

  function isNativeDraftDirty() {
    const btn = findNativeApplyButton();
    return Boolean(btn && !btn.disabled);
  }

  async function flushNativeDraftIfDirty() {
    const btn = findNativeApplyButton();
    if (!btn || btn.disabled) return false;
    btn.click();
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 120));
      if (btn.disabled) return true;
    }
    return true;
  }

  function detectEditingCharId(characters) {
    if (!characters.length) return "";
    const altSel = document.querySelector('select[aria-label="編輯哪隻角色的掛機設定"]');
    if (altSel && altSel.value) {
      const hit = characters.find((c) => String(c.id) === String(altSel.value));
      if (hit) return String(hit.id);
    }
    const urlMatch = location.href.match(/[?&]char(?:Id)?=([^&#]+)/i) || location.pathname.match(/\/characters\/([^/]+)/i);
    if (urlMatch) {
      const hit = characters.find((c) => String(c.id) === decodeURIComponent(urlMatch[1]));
      if (hit) return String(hit.id);
    }
    const bodyText = document.body?.innerText?.slice(0, 4000) || "";
    const byName = characters.find((c) => c.name && bodyText.includes(c.name));
    if (byName) return String(byName.id);
    return String(characters[0].id);
  }

  function loadBackup(charId) {
    try {
      const raw = localStorage.getItem(BACKUP_KEY_PREFIX + charId);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && Array.isArray(parsed.profiles) && parsed.profiles.length ? parsed : null;
    } catch {
      return null;
    }
  }

  function saveBackup(charId, profilesSnapshot) {
    try {
      localStorage.setItem(
        BACKUP_KEY_PREFIX + charId,
        JSON.stringify({
          savedAt: Date.now(),
          profiles: profilesSnapshot.map((p) => ({ name: p.name, config: cloneJson(p.config) })),
        })
      );
    } catch {
      // ignore
    }
  }

  // =========================================================================
  // 100% Native RO Theme Styles (uses game's own CSS variables & xp-* classes)
  // =========================================================================

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      .rbs-legend-link {
        margin-left: 8px;
        padding: 0 3px;
        border: 0;
        background: transparent;
        color: var(--select, #4f72c4);
        font-family: inherit;
        font-size: 11px;
        font-weight: normal;
        line-height: 1.2;
        cursor: pointer;
        opacity: 0.85;
      }
      .rbs-legend-link:hover {
        opacity: 1;
        text-decoration: underline;
      }
      #${BACKDROP_ID} {
        position: fixed;
        inset: 0;
        z-index: 99995;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 12px;
        background: rgba(0, 0, 0, 0.36);
        font-family: var(--ui-font, inherit);
        font-size: 12px;
        color: var(--text);
      }
      #${BACKDROP_ID}[hidden] { display: none; }
      .rbs-win {
        width: min(680px, 100%);
        max-height: min(86vh, 760px);
        display: flex;
        flex-direction: column;
      }
      .rbs-body {
        padding: 8px 10px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 8px;
        background: var(--face);
        color: var(--text);
      }
      .rbs-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
      }
      .rbs-between {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
      }
      .rbs-grid {
        display: grid;
        grid-template-columns: 1.25fr 1fr;
        gap: 8px;
      }
      @media (max-width: 640px) {
        .rbs-grid { grid-template-columns: 1fr; }
      }
      .rbs-scroll {
        max-height: 270px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 4px;
      }
      .rbs-sec-item {
        padding: 4px 6px;
        border: 1px solid var(--edge-mid);
        border-radius: 3px;
        background: var(--face);
      }
      .rbs-children {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 3px 8px;
        margin-top: 4px;
        padding: 4px 0 1px 18px;
        border-top: 1px dotted var(--edge-mid);
      }
      .rbs-check {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        cursor: pointer;
        user-select: none;
        color: var(--text);
      }
      .rbs-check input {
        margin: 0;
        cursor: pointer;
      }
      .rbs-tag {
        display: inline-block;
        padding: 0 5px;
        border-radius: 3px;
        font-size: 11px;
        background: var(--select-soft);
        color: var(--title-text, var(--text));
        border: 1px solid var(--edge-mid);
      }
      .rbs-tag-warn {
        color: var(--accent, #c26a00);
        border-color: var(--accent, #c26a00);
        background: var(--face-2);
      }
      .rbs-profile-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 4px 6px;
        border: 1px solid var(--edge-mid);
        border-radius: 3px;
        background: var(--face);
      }
      .rbs-profile-row.is-checked {
        background: var(--select-soft);
        border-color: var(--select);
      }
      .rbs-dim {
        color: var(--text-dim);
        font-size: 11px;
      }
      .rbs-status {
        padding: 5px 8px;
        font-size: 12px;
        color: var(--text);
      }
      .rbs-status.is-err {
        color: var(--danger);
      }
      .rbs-status.is-ok {
        color: var(--rk-ink, var(--text));
      }
      .rbs-foot {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 6px 10px;
        background: var(--face-2);
        border-top: 1px solid var(--edge-mid);
      }
    `;
    document.head.appendChild(style);
  }

  function createEl(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "class") node.className = v;
      else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k in node) node[k] = v;
      else node.setAttribute(k, String(v));
    }
    for (const child of children) {
      if (child === null || child === undefined || child === false) continue;
      node.append(typeof child === "string" ? document.createTextNode(child) : child);
    }
    return node;
  }

  const state = {
    open: false,
    busy: false,
    characters: [],
    charId: "",
    snapshot: null,
    selectedLeaves: new Set(),
    selectedProfiles: new Set(),
    diffLeaves: new Set(),
    autoFlushDraft: true,
    applyBackAfterSave: false,
    keepBackup: true,
    triggerLabel: "",
    statusText: "請勾選要覆寫的區塊與目標配置。",
    statusKind: "",
  };

  let backdropEl = null;

  function setStatus(text, kind = "") {
    state.statusText = text;
    state.statusKind = kind;
    const el = backdropEl?.querySelector(".rbs-status");
    if (el) {
      el.textContent = text;
      el.className = `xp-sunken rbs-status${kind ? ` is-${kind}` : ""}`;
    }
  }

  function openModal({ preselectLeaves = null, triggerLabel = "" } = {}) {
    state.open = true;
    state.triggerLabel = triggerLabel;
    if (Array.isArray(preselectLeaves) && preselectLeaves.length) {
      state.selectedLeaves = new Set(preselectLeaves);
    }
    renderModal();
    loadCharacterData("", Boolean(preselectLeaves && preselectLeaves.length));
  }

  async function loadCharacterData(preferredCharId = "", keepPresetSelection = false) {
    state.busy = true;
    renderModal();
    setStatus("正在讀取角色與已存配置…");
    try {
      const chars = await fetchCharacters();
      state.characters = chars;
      if (!chars.length) {
        state.snapshot = null;
        setStatus("找不到角色資料，請確認已在 ro-idle.app 登入。", "err");
        return;
      }
      const nextId =
        (preferredCharId && chars.some((c) => String(c.id) === String(preferredCharId)) && String(preferredCharId)) ||
        detectEditingCharId(chars);
      state.charId = nextId;
      const snap = await fetchCharacterSnapshot(nextId);
      state.snapshot = snap;

      const baseline =
        (snap.activeProfile && snap.profiles.find((p) => p.name === snap.activeProfile)) ||
        snap.profiles.find((p) => p.name === "01") ||
        snap.profiles[0] ||
        null;
      const changed = baseline ? detectChangedLeafIds(snap.config, baseline.config) : [];
      state.diffLeaves = new Set(changed);
      if (!keepPresetSelection && changed.length && state.selectedLeaves.size === 0) {
        state.selectedLeaves = new Set(changed);
      }

      const validNames = new Set(snap.profiles.map((p) => p.name));
      state.selectedProfiles = new Set([...state.selectedProfiles].filter((n) => validNames.has(n)));

      setStatus(
        state.triggerLabel
          ? `已預選「${state.triggerLabel}」（可自行增減細項），請勾選目標配置。`
          : changed.length
          ? `已讀取「${snap.character.name}」（共 ${snap.profiles.length} 份配置），偵測到 ${changed.length} 項變更（對比：${baseline.name}）。`
          : `已讀取「${snap.character.name}」（共 ${snap.profiles.length} 份配置），請勾選要覆寫的區塊與目標配置。`,
        state.triggerLabel || changed.length ? "ok" : ""
      );
    } catch (err) {
      setStatus(err?.message || String(err), "err");
    } finally {
      state.busy = false;
      renderModal();
    }
  }

  async function executeBatchApply() {
    if (state.busy || !state.snapshot) return;
    const leafIds = [...state.selectedLeaves];
    const targetNames = [...state.selectedProfiles].sort(compareProfileName);
    if (!leafIds.length) {
      setStatus("請先勾選至少 1 個設定區塊。", "err");
      return;
    }
    if (!targetNames.length) {
      setStatus("請先勾選至少 1 份目標配置（例如 01、02、03）。", "err");
      return;
    }

    state.busy = true;
    renderModal();

    try {
      if (state.autoFlushDraft && isNativeDraftDirty()) {
        setStatus("先送出畫面上尚未套用的修改…");
        await flushNativeDraftIfDirty();
      }

      setStatus("正在同步最新伺服器設定…");
      const fresh = await fetchCharacterSnapshot(state.charId);
      state.snapshot = fresh;

      const targets = targetNames
        .map((name) => fresh.profiles.find((p) => p.name === name))
        .filter(Boolean);
      if (!targets.length) {
        setStatus("勾選的目標配置已不存在，請重新讀取。", "err");
        return;
      }

      if (state.keepBackup) {
        saveBackup(state.charId, targets);
      }

      for (let i = 0; i < targets.length; i += 1) {
        const target = targets[i];
        setStatus(`正在寫入配置「${target.name}」（${i + 1}/${targets.length}）…`);
        const merged = mergeSelectedKeys(target.config, fresh.config, leafIds);
        const res = await sendCharacterCommand(state.charId, {
          type: "profileSave",
          name: target.name,
          config: merged,
        });
        if (!res.ok) {
          setStatus(`寫入配置「${target.name}」失敗：${res.error}`, "err");
          return;
        }
        if (i < targets.length - 1) await new Promise((r) => setTimeout(r, 120));
      }

      if (state.applyBackAfterSave && targets.length) {
        const firstName = targets[0].name;
        setStatus(`正在切回配置「${firstName}」…`);
        const applyRes = await sendCharacterCommand(state.charId, {
          type: "profileApply",
          name: firstName,
        });
        if (!applyRes.ok) {
          setStatus(`已寫入 ${targetNames.join("、")}，但切回「${firstName}」失敗：${applyRes.error}`, "err");
          return;
        }
      }

      state.snapshot = await fetchCharacterSnapshot(state.charId);
      setStatus(
        `已完成：已將 ${leafIds.length} 個細項套用至 ${targetNames.join("、")}${
          state.applyBackAfterSave ? `，並切回「${targets[0].name}」` : ""
        }。`,
        "ok"
      );
    } catch (err) {
      setStatus(`批次套用失敗：${err?.message || String(err)}`, "err");
    } finally {
      state.busy = false;
      renderModal();
    }
  }

  async function executeRestoreBackup() {
    if (state.busy || !state.charId) return;
    const backup = loadBackup(state.charId);
    if (!backup) {
      setStatus("此角色目前沒有可還原的備份。", "err");
      return;
    }
    state.busy = true;
    renderModal();
    try {
      for (let i = 0; i < backup.profiles.length; i += 1) {
        const p = backup.profiles[i];
        setStatus(`正在還原配置「${p.name}」（${i + 1}/${backup.profiles.length}）…`);
        const res = await sendCharacterCommand(state.charId, {
          type: "profileSave",
          name: p.name,
          config: p.config,
        });
        if (!res.ok) {
          setStatus(`還原「${p.name}」失敗：${res.error}`, "err");
          return;
        }
        if (i < backup.profiles.length - 1) await new Promise((r) => setTimeout(r, 120));
      }
      state.snapshot = await fetchCharacterSnapshot(state.charId);
      setStatus(`已還原 ${backup.profiles.map((p) => p.name).join("、")} 至上次套用前。`, "ok");
    } catch (err) {
      setStatus(`還原失敗：${err?.message || String(err)}`, "err");
    } finally {
      state.busy = false;
      renderModal();
    }
  }

  function renderSectionGroup(sec) {
    const hasChildren = Array.isArray(sec.children) && sec.children.length > 0;
    const leafIds = hasChildren ? sec.children.map((c) => c.id) : [sec.id];
    const checkedCount = leafIds.filter((id) => state.selectedLeaves.has(id)).length;
    const allChecked = checkedCount === leafIds.length;
    const someChecked = checkedCount > 0 && checkedCount < leafIds.length;
    const hasDiff = leafIds.some((id) => state.diffLeaves.has(id));

    const parentCb = createEl("input", {
      type: "checkbox",
      checked: allChecked,
      disabled: state.busy,
      onChange: (e) => {
        for (const id of leafIds) {
          if (e.target.checked) state.selectedLeaves.add(id);
          else state.selectedLeaves.delete(id);
        }
        renderModal();
      },
    });
    parentCb.indeterminate = someChecked;

    const head = createEl("div", { class: "rbs-between" }, [
      createEl("label", { class: "rbs-check" }, [parentCb, sec.label]),
      hasDiff ? createEl("span", { class: "rbs-tag rbs-tag-warn" }, ["有變更"]) : null,
    ]);

    if (!hasChildren) {
      return createEl("div", { class: "rbs-sec-item" }, [head]);
    }

    const childNodes = sec.children.map((child) => {
      const cb = createEl("input", {
        type: "checkbox",
        checked: state.selectedLeaves.has(child.id),
        disabled: state.busy,
        onChange: (e) => {
          if (e.target.checked) state.selectedLeaves.add(child.id);
          else state.selectedLeaves.delete(child.id);
          renderModal();
        },
      });
      return createEl("label", { class: "rbs-check" }, [
        cb,
        child.label,
        state.diffLeaves.has(child.id) ? createEl("span", { class: "rbs-tag rbs-tag-warn" }, ["改"]) : null,
      ]);
    });

    return createEl("div", { class: "rbs-sec-item" }, [head, createEl("div", { class: "rbs-children" }, childNodes)]);
  }

  function renderModal() {
    if (!backdropEl) return;
    backdropEl.hidden = !state.open;
    if (!state.open) return;

    const snap = state.snapshot;
    const profiles = snap?.profiles ?? [];
    const backup = state.charId ? loadBackup(state.charId) : null;
    const dirty = isNativeDraftDirty();

    const dirtyBanner = dirty
      ? createEl("div", { class: "xp-sunken rbs-between", style: "padding: 5px 8px;" }, [
          createEl("span", { style: "color: var(--accent, #c26a00);" }, [
            state.autoFlushDraft
              ? "畫面上有尚未按「套用設定」的修改；按套用時會先自動送出。"
              : "畫面上有尚未按「套用設定」的修改，目前將以伺服器現有設定寫入。",
          ]),
          createEl(
            "button",
            {
              type: "button",
              class: "xp-btn small",
              disabled: state.busy,
              onClick: async () => {
                state.busy = true;
                renderModal();
                await flushNativeDraftIfDirty();
                await loadCharacterData(state.charId, state.selectedLeaves.size > 0);
              },
            },
            ["先套用畫面修改"]
          ),
        ])
      : null;

    const charSelect = createEl(
      "select",
      {
        class: "xp-input",
        disabled: state.busy || !state.characters.length,
        onChange: (e) => {
          state.selectedLeaves.clear();
          state.selectedProfiles.clear();
          state.triggerLabel = "";
          loadCharacterData(e.target.value, false);
        },
      },
      state.characters.map((c) =>
        createEl("option", { value: String(c.id), selected: String(c.id) === String(state.charId) }, [
          `${c.name}${c.job ? ` (${c.job})` : ""}`,
        ])
      )
    );

    const activeBadge = snap
      ? createEl("span", { class: `rbs-tag${snap.activeProfile ? "" : " rbs-tag-warn"}` }, [
          snap.activeProfile ? `目前配置：${snap.activeProfile}` : "目前狀態：自訂（未儲存）",
        ])
      : null;

    const bar = createEl("div", { class: "xp-sunken rbs-row", style: "padding: 5px 8px;" }, [
      createEl("span", {}, ["角色："]),
      charSelect,
      activeBadge,
      createEl("span", { style: "flex: 1;" }),
      createEl(
        "button",
        {
          type: "button",
          class: "xp-btn small",
          disabled: state.busy,
          onClick: () => loadCharacterData(state.charId, state.selectedLeaves.size > 0),
        },
        ["重新讀取"]
      ),
    ]);

    const sectionGroup = createEl("fieldset", { class: "xp-group min-w-0" }, [
      createEl("legend", { class: "legend" }, [`1. 要覆寫的區塊（已選 ${state.selectedLeaves.size} 項）`]),
      createEl("div", { class: "rbs-row", style: "margin-bottom: 5px;" }, [
        createEl(
          "button",
          {
            type: "button",
            class: "xp-btn small",
            disabled: state.busy || !state.diffLeaves.size,
            onClick: () => {
              state.selectedLeaves = new Set(state.diffLeaves);
              renderModal();
            },
          },
          [`只選變更 (${state.diffLeaves.size})`]
        ),
        createEl(
          "button",
          {
            type: "button",
            class: "xp-btn small",
            disabled: state.busy,
            onClick: () => {
              state.selectedLeaves = new Set(LEAF_ITEMS.map((i) => i.id));
              renderModal();
            },
          },
          ["全選"]
        ),
        createEl(
          "button",
          {
            type: "button",
            class: "xp-btn small",
            disabled: state.busy,
            onClick: () => {
              state.selectedLeaves.clear();
              renderModal();
            },
          },
          ["清除"]
        ),
      ]),
      createEl("div", { class: "xp-sunken rbs-scroll" }, SECTION_DEFS.map(renderSectionGroup)),
    ]);

    const profileRows = profiles.length
      ? profiles.map((p) => {
          const checked = state.selectedProfiles.has(p.name);
          const cb = createEl("input", {
            type: "checkbox",
            checked,
            disabled: state.busy,
            onChange: (e) => {
              if (e.target.checked) state.selectedProfiles.add(p.name);
              else state.selectedProfiles.delete(p.name);
              renderModal();
            },
          });
          const mapInfo = p.config?.lockMap ? p.config.lockMap : "未指定地圖";
          return createEl("div", { class: `rbs-profile-row${checked ? " is-checked" : ""}` }, [
            createEl("label", { class: "rbs-check" }, [cb, p.name]),
            createEl("span", { class: "rbs-dim" }, [mapInfo]),
          ]);
        })
      : [createEl("div", { class: "rbs-dim", style: "padding: 6px;" }, ["目前角色尚未建立任何已存配置。"])];

    const profileGroup = createEl("fieldset", { class: "xp-group min-w-0" }, [
      createEl("legend", { class: "legend" }, [`2. 目標配置（已選 ${state.selectedProfiles.size} 份）`]),
      createEl("div", { class: "rbs-row", style: "margin-bottom: 5px;" }, [
        createEl(
          "button",
          {
            type: "button",
            class: "xp-btn small",
            disabled: state.busy || !profiles.length,
            onClick: () => {
              state.selectedProfiles = new Set(profiles.map((p) => p.name));
              renderModal();
            },
          },
          ["全選"]
        ),
        createEl(
          "button",
          {
            type: "button",
            class: "xp-btn small",
            disabled: state.busy || !profiles.length,
            onClick: () => {
              state.selectedProfiles = new Set(profiles.filter((p) => /^(0[1-9]|10)$/.test(p.name)).map((p) => p.name));
              renderModal();
            },
          },
          ["數字 01-10"]
        ),
        createEl(
          "button",
          {
            type: "button",
            class: "xp-btn small",
            disabled: state.busy,
            onClick: () => {
              state.selectedProfiles.clear();
              renderModal();
            },
          },
          ["清除"]
        ),
      ]),
      createEl("div", { class: "xp-sunken rbs-scroll" }, profileRows),
    ]);

    const optionsGroup = createEl("div", { class: "rbs-row", style: "gap: 6px 14px;" }, [
      createEl("label", { class: "rbs-check" }, [
        createEl("input", {
          type: "checkbox",
          checked: state.autoFlushDraft,
          disabled: state.busy,
          onChange: (e) => {
            state.autoFlushDraft = e.target.checked;
            renderModal();
          },
        }),
        "寫入前自動先按「套用設定」",
      ]),
      createEl("label", { class: "rbs-check" }, [
        createEl("input", {
          type: "checkbox",
          checked: state.applyBackAfterSave,
          disabled: state.busy,
          onChange: (e) => {
            state.applyBackAfterSave = e.target.checked;
            renderModal();
          },
        }),
        "完成後切回第一個勾選的配置",
      ]),
      createEl("label", { class: "rbs-check" }, [
        createEl("input", {
          type: "checkbox",
          checked: state.keepBackup,
          disabled: state.busy,
          onChange: (e) => {
            state.keepBackup = e.target.checked;
          },
        }),
        "寫入前保留備份",
      ]),
    ]);

    const statusEl = createEl(
      "div",
      { class: `xp-sunken rbs-status${state.statusKind ? ` is-${state.statusKind}` : ""}` },
      [state.statusText]
    );

    const win = createEl("div", { class: "xp-window rbs-win", onClick: (e) => e.stopPropagation() }, [
      createEl("div", { class: "xp-title" }, [
        createEl("span", { "aria-hidden": "true" }, ["▣"]),
        createEl("span", { class: "caption" }, ["配置區塊批次套用"]),
        createEl(
          "button",
          {
            type: "button",
            class: "xp-title-btn close",
            "aria-label": "關閉",
            onClick: () => {
              if (state.busy) return;
              state.open = false;
              renderModal();
            },
          },
          ["×"]
        ),
      ]),
      createEl("div", { class: "rbs-body" }, [
        dirtyBanner,
        bar,
        createEl("div", { class: "rbs-grid" }, [sectionGroup, profileGroup]),
        optionsGroup,
        statusEl,
      ]),
      createEl("div", { class: "rbs-foot" }, [
        createEl(
          "button",
          {
            type: "button",
            class: "xp-btn",
            disabled: state.busy || !backup,
            title: backup
              ? `上次備份：${new Date(backup.savedAt).toLocaleString()}（${backup.profiles.map((p) => p.name).join("、")}）`
              : "尚無備份",
            onClick: executeRestoreBackup,
          },
          [backup ? `還原上次套用（${backup.profiles.map((p) => p.name).join("、")}）` : "還原上次套用"]
        ),
        createEl("div", { class: "rbs-row" }, [
          createEl(
            "button",
            {
              type: "button",
              class: "xp-btn",
              disabled: state.busy,
              onClick: () => {
                state.open = false;
                renderModal();
              },
            },
            ["關閉"]
          ),
          createEl(
            "button",
            {
              type: "button",
              class: "xp-btn primary",
              disabled: state.busy || !state.selectedLeaves.size || !state.selectedProfiles.size,
              onClick: executeBatchApply,
            },
            [state.busy ? "套用中…" : `套用到已選配置（${state.selectedProfiles.size} 份）`]
          ),
        ]),
      ]),
    ]);

    backdropEl.replaceChildren(win);
  }

  // =========================================================================
  // Native DOM Injection inside AutoConfigPanel & ProfileBar
  // =========================================================================

  function embedIntoGameDom() {
    // 1) ProfileBar: plain native xp-btn next to "把目前的設定另存"
    const nameInput = document.querySelector('input[aria-label="配置名稱"]');
    if (nameInput?.parentElement && !nameInput.parentElement.querySelector('[data-rbs-embed="profilebar"]')) {
      const saveBtn = [...nameInput.parentElement.querySelectorAll("button.xp-btn")].find((b) =>
        b.textContent?.includes("把目前的設定另存")
      );
      const batchBtn = createEl(
        "button",
        {
          type: "button",
          class: "xp-btn",
          "data-rbs-embed": "profilebar",
          title: "將指定設定區塊一次套用到多個已存配置（例如 01、02、03）",
          onClick: () => openModal(),
        },
        ["批次套用區塊…"]
      );
      if (saveBtn) saveBtn.insertAdjacentElement("afterend", batchBtn);
      else nameInput.parentElement.appendChild(batchBtn);
    }

    // 2) Top action bar: plain native xp-btn next to "還原"
    const applyBtn = findNativeApplyButton();
    if (applyBtn?.parentElement && !applyBtn.parentElement.querySelector('[data-rbs-embed="toolbar"]')) {
      const resetBtn = [...applyBtn.parentElement.querySelectorAll("button.xp-btn")].find(
        (b) => b.textContent?.trim() === "還原"
      );
      const toolbarBtn = createEl(
        "button",
        {
          type: "button",
          class: "xp-btn",
          "data-rbs-embed": "toolbar",
          title: "將指定設定區塊一次套用到多個配置",
          onClick: () => openModal(),
        },
        ["套用區塊到配置"]
      );
      if (resetBtn) resetBtn.insertAdjacentElement("afterend", toolbarBtn);
      else applyBtn.insertAdjacentElement("afterend", toolbarBtn);
    }

    // 3) Subtle inline text link inside each section <legend class="legend"> (no bulky box)
    const legends = document.querySelectorAll("fieldset.xp-group > legend.legend");
    for (const legend of legends) {
      if (legend.querySelector('[data-rbs-embed="section"]')) continue;
      const leaves = resolveLegendLeaves(legend.textContent);
      if (!leaves) continue;
      const cleanTitle = String(legend.textContent || "").replace(/^[▶▼]\s*/, "").trim();
      const linkBtn = createEl(
        "button",
        {
          type: "button",
          class: "rbs-legend-link",
          "data-rbs-embed": "section",
          title: `將「${cleanTitle}」套用到其他配置`,
          onClick: (e) => {
            e.preventDefault();
            e.stopPropagation();
            openModal({ preselectLeaves: leaves, triggerLabel: cleanTitle });
          },
        },
        ["[套用到其他配置]"]
      );
      legend.appendChild(linkBtn);
    }
  }

  let rafPending = false;
  function scheduleEmbed() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      embedIntoGameDom();
    });
  }

  function mount() {
    injectStyles();
    if (!document.getElementById(BACKDROP_ID)) {
      backdropEl = createEl("div", {
        id: BACKDROP_ID,
        hidden: true,
        onClick: () => {
          if (state.busy) return;
          state.open = false;
          renderModal();
        },
      });
      document.body.appendChild(backdropEl);
    }
    embedIntoGameDom();
    const observer = new MutationObserver(scheduleEmbed);
    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      SECTION_DEFS,
      LEAF_ITEMS,
      mergeSelectedKeys,
      detectChangedLeafIds,
      compareProfileName,
      resolveLegendLeaves,
    };
    return;
  }

  if (document.body) {
    mount();
  } else {
    window.addEventListener("DOMContentLoaded", mount, { once: true });
  }
})();
