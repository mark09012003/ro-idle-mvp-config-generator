(function (root) {
  const M = root.QuickConfigModel;
  const S = root.QuickConfigSmart;

  const ESCAPE_ACTIONS = [
    ["none", "不逃"],
    ["fly", "蒼蠅翅膀"],
    ["butterfly", "蝴蝶翅膀"],
  ];
  const DANGER_ACTIONS = [
    ["none", "不逃"],
    ["fly", "蒼蠅翅膀"],
    ["butterfly", "蝴蝶翅膀"],
    ["teleport", "瞬間移動"],
  ];
  const MONSTER_ACTIONS = [
    ["attack", "主動打"],
    ["priority", "優先打"],
    ["defend", "被打才打"],
    ["lure", "引怪"],
    ["ignore", "略過"],
  ];
  const MONSTER_ESCAPES = [
    ["", "不逃"],
    ["sight", "看到就逃"],
    ["attacked", "被打才逃"],
    ["afterTarget", "打完再逃"],
  ];
  const REPAIR_MODES = [
    ["", "不自動修"],
    ["onReturn", "回城順便修"],
    ["trip", "壞了專程修"],
  ];

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "onClick") node.addEventListener("click", v);
      else if (k === "onChange") node.addEventListener("change", v);
      else if (k === "onInput") node.addEventListener("input", v);
      else if (k === "onKeyDown") node.addEventListener("keydown", v);
      else if (k === "onFocus") node.addEventListener("focus", v);
      else if (k === "checked") node.checked = Boolean(v);
      else if (k === "value") node.value = String(v);
      else if (k === "disabled") node.disabled = Boolean(v);
      else if (k === "open") node.open = Boolean(v);
      else node.setAttribute(k, v === true ? "" : String(v));
    }
    for (const ch of children) {
      if (ch === undefined || ch === null || ch === false) continue;
      node.append(typeof ch === "string" || typeof ch === "number" ? document.createTextNode(String(ch)) : ch);
    }
    return node;
  }

  function createQuickConfigController(bridge) {
    const container = document.querySelector("#quick-config-view");
    const vaultView = document.querySelector("#vault-view");
    const mainCaption = document.querySelector("#main-caption");

    const catalogs = {
      loaded: false,
      loading: null,
      maps: [],
      mapById: new Map(),
      items: [],
      itemById: new Map(),
      monsters: [],
      monsterById: new Map(),
      monsterMetaById: new Map(),
      skills: {},
    };

    const qstate = {
      open: false,
      busy: false,
      loadingChar: false,
      tab: "map", // map | recovery | items | skills | party | macros
      charId: "",
      charName: "",
      running: false,
      snapshot: null,
      baseConfig: null,
      draft: null,
      syncMode: "live",
      status: "",
      statusTone: "",
      mapSearch: "",
      itemSearch: {
        hp: "", sp: "", buff: "", cure: "",
        sell: "", store: "", townBuy: "", restock: "", rare: "",
        lootFilter: "", lootPriority: "", buyPotions: "",
      },
      openDetails: {},
      monsterSearch: "",
      mc: {
        scope: "global", // global | mapOverride
        mapId: "",
        query: "",
        filter: "all", // all | map | configured | boss | aggro
        searchAll: false,
      },
      targetSearch: { whitelist: "", blacklist: "" },
      batchOpen: false,
      batchChars: new Set(),
      batchSections: new Set(["recovery.potions", "escape", "items.sell"]),
      batchSyncMode: "active",
      batchBusy: false,
      batchLog: "",
    };

    async function ensureCatalogs() {
      if (catalogs.loaded) return;
      if (catalogs.loading) return catalogs.loading;
      catalogs.loading = (async () => {
        const loadJson = async (name, fallback) => {
          try {
            const url = root.chrome?.runtime?.getURL ? root.chrome.runtime.getURL(name) : name;
            const res = await fetch(url);
            if (!res.ok) return fallback;
            return await res.json();
          } catch {
            return fallback;
          }
        };
        const [maps, items, monstersObj, monsterMetaObj, skills] = await Promise.all([
          loadJson("ro-catalog.json", []),
          loadJson("item-labels.json", []),
          loadJson("monster-labels.json", {}),
          loadJson("monster-meta.json", {}),
          loadJson("skill-labels.json", {}),
        ]);
        catalogs.maps = Array.isArray(maps) ? maps : [];
        catalogs.mapById = new Map(catalogs.maps.map((m) => [m.id, m]));
        catalogs.items = Array.isArray(items) ? items : [];
        catalogs.itemById = new Map(catalogs.items.map((it) => [it[0], { id: it[0], name: it[1], cat: it[2] }]));
        catalogs.monsterById = new Map();
        catalogs.monsterMetaById = new Map();
        const mons = [];
        for (const [idStr, tuple] of Object.entries(monsterMetaObj || {})) {
          const id = Number(idStr);
          if (id > 0 && Array.isArray(tuple) && tuple[0]) {
            const meta = { id, name: String(tuple[0]), lv: Number(tuple[1]) || 0, aggro: Boolean(tuple[2]), boss: tuple[3] || "" };
            catalogs.monsterById.set(id, meta.name);
            catalogs.monsterMetaById.set(id, meta);
            mons.push(meta);
          }
        }
        for (const [idStr, name] of Object.entries(monstersObj || {})) {
          const id = Number(idStr);
          if (id > 0 && name && !catalogs.monsterById.has(id)) {
            const meta = { id, name, lv: 0, aggro: false, boss: "" };
            catalogs.monsterById.set(id, name);
            catalogs.monsterMetaById.set(id, meta);
            mons.push(meta);
          }
        }
        for (const mp of catalogs.maps) {
          for (const mon of (mp.monsters || [])) {
            if (!mon || !mon.id) continue;
            if (!catalogs.monsterById.has(mon.id)) {
              const meta = { id: mon.id, name: mon.name, lv: 0, aggro: false, boss: mon.kind === "mvp" || mon.kind === "boss" ? mon.kind : "" };
              catalogs.monsterById.set(mon.id, mon.name);
              catalogs.monsterMetaById.set(mon.id, meta);
              mons.push(meta);
            } else if ((mon.kind === "mvp" || mon.kind === "boss") && !catalogs.monsterMetaById.get(mon.id)?.boss) {
              catalogs.monsterMetaById.get(mon.id).boss = mon.kind;
            }
          }
        }
        mons.sort((a, b) => a.id - b.id);
        catalogs.monsters = mons;
        catalogs.skills = skills && typeof skills === "object" ? skills : {};
        catalogs.loaded = true;
      })();
      return catalogs.loading;
    }

    function itemName(id) {
      const entry = catalogs.itemById.get(Number(id));
      return entry ? entry.name : `#${id}`;
    }

    function monsterName(id) {
      return catalogs.monsterById.get(Number(id)) || `怪物 #${id}`;
    }

    function skillName(skillId) {
      return catalogs.skills[skillId] || skillId;
    }

    function mapLabel(mapId) {
      if (!mapId) return "未設定";
      const mp = catalogs.mapById.get(mapId);
      return mp ? `${mp.name} (${mp.id})` : mapId;
    }

    function setStatus(text, tone = "") {
      qstate.status = text || "";
      qstate.statusTone = tone;
      const elNode = container?.querySelector("#qc-status-box");
      if (elNode) {
        elNode.textContent = qstate.status;
        elNode.dataset.tone = qstate.statusTone;
        elNode.hidden = !qstate.status;
      }
    }

    function liveCharacters() {
      return (bridge.getLiveCharacters && bridge.getLiveCharacters()) || [];
    }

    async function loadCharacter(charId, charNameHint) {
      qstate.loadingChar = true;
      qstate.charId = String(charId || "");
      qstate.charName = String(charNameHint || "");
      qstate.status = `正在讀取「${qstate.charName || qstate.charId}」掛機設定…`;
      qstate.statusTone = "";
      render();
      try {
        await ensureCatalogs();
        const snap = await bridge.readCharacter(qstate.charId, qstate.charName);
        if (!snap || !snap.ok) {
          throw new Error(snap?.error || "無法讀取角色設定，請確認 playpq.com 已登入。");
        }
        qstate.snapshot = snap;
        qstate.charName = snap.name || qstate.charName;
        qstate.running = Boolean(snap.running);
        const normalized = M.ensureDraftShape(snap.config || {});
        qstate.baseConfig = M.clone(normalized);
        qstate.draft = M.clone(normalized);
        qstate.syncMode = M.recommendSyncMode(snap);
        qstate.mc.mapId = normalized.lockMap || "";
        qstate.mc.query = "";
        qstate.batchOpen = false;
        qstate.batchLog = "";
        qstate.status = "";
        qstate.statusTone = "";
      } catch (err) {
        qstate.snapshot = null;
        qstate.baseConfig = null;
        qstate.draft = null;
        qstate.status = err?.message || String(err);
        qstate.statusTone = "error";
      } finally {
        qstate.loadingChar = false;
        render();
      }
    }

    async function openForCharacter(character) {
      const chars = liveCharacters();
      let chosen = character;
      if (!chosen || !chosen.id) {
        chosen = bridge.getDefaultCharacter ? bridge.getDefaultCharacter() : chars[0];
      }
      qstate.open = true;
      if (vaultView) vaultView.hidden = true;
      if (mainCaption) mainCaption.hidden = true;
      if (container) container.hidden = false;
      if (!chosen || !chosen.id) {
        qstate.snapshot = null;
        qstate.baseConfig = null;
        qstate.draft = null;
        qstate.status = "找不到目前登入帳號的角色，請先在 playpq.com 登入並按重新整理。";
        qstate.statusTone = "error";
        render();
        return;
      }
      await loadCharacter(chosen.id, chosen.name);
    }

    function close() {
      const diff = qstate.baseConfig && qstate.draft ? M.diffConfigPaths(qstate.baseConfig, qstate.draft) : { dirtyCount: 0 };
      if (diff.dirtyCount > 0 && !qstate.busy) {
        if (!window.confirm(`尚有 ${diff.dirtyCount} 項未套用的掛機設定修改，確定要返回帳號櫃嗎？`)) {
          return;
        }
      }
      qstate.open = false;
      qstate.batchOpen = false;
      if (container) container.hidden = true;
      if (vaultView) vaultView.hidden = false;
      if (mainCaption) mainCaption.hidden = false;
      if (bridge.onClose) bridge.onClose();
    }

    async function runInstantCommand(command, label, afterFn) {
      if (qstate.busy || !qstate.charId) return;
      qstate.busy = true;
      setStatus(`正在執行：${label}…`);
      renderSaveBarOnly();
      try {
        const res = await bridge.sendCommand(qstate.charId, command);
        if (!res || !res.ok) throw new Error(res?.error || "伺服器拒絕指令");
        if (afterFn) afterFn();
        setStatus(`✓ ${label}完成`, "ok");
        if (bridge.onToast) bridge.onToast(`「${qstate.charName}」${label}完成`);
      } catch (err) {
        setStatus(`${label}失敗：${err?.message || String(err)}`, "error");
      } finally {
        qstate.busy = false;
        render();
      }
    }

    async function applyDraftChanges() {
      if (qstate.busy || !qstate.snapshot || !qstate.baseConfig || !qstate.draft) return;
      const plan = M.buildSaveCommands(qstate.snapshot, qstate.baseConfig, qstate.draft, {
        syncMode: qstate.syncMode,
      });
      if (!plan.commands.length) return;

      qstate.busy = true;
      render();
      try {
        for (let i = 0; i < plan.commands.length; i += 1) {
          const cmd = plan.commands[i];
          const stepText = cmd.type === "updateConfig"
            ? `套用「${qstate.charName}」即時掛機設定…`
            : `同步覆寫配置檔「${cmd.name}」（${i}/${plan.commands.length - 1}）…`;
          setStatus(stepText);
          const res = await bridge.sendCommand(qstate.charId, cmd);
          if (!res || !res.ok) throw new Error(res?.error || "寫入設定失敗");
          if (i < plan.commands.length - 1) await new Promise((r) => setTimeout(r, 110));
        }
        const updatedLive = plan.commands[0].config;
        qstate.snapshot = {
          ...qstate.snapshot,
          config: M.clone(updatedLive),
          profiles: (qstate.snapshot.profiles || []).map((p) => {
            const saved = plan.commands.find((c) => c.type === "profileSave" && c.name === p.name);
            return saved ? { ...p, config: M.clone(saved.config) } : p;
          }),
        };
        const normalized = M.ensureDraftShape(updatedLive);
        qstate.baseConfig = M.clone(normalized);
        qstate.draft = M.clone(normalized);
        const profNote = plan.syncedProfiles.length
          ? `，並已同步覆寫配置檔：${plan.syncedProfiles.join("、")}`
          : "";
        setStatus(`✓ 已套用 ${plan.diff.dirtyCount} 項修改${profNote}`, "ok");
        if (bridge.onToast) bridge.onToast(`「${qstate.charName}」設定已儲存${profNote}`);
      } catch (err) {
        setStatus(`儲存失敗：${err?.message || String(err)}`, "error");
      } finally {
        qstate.busy = false;
        render();
      }
    }

    async function runBatchSync() {
      if (qstate.batchBusy || !qstate.draft) return;
      const targetIds = [...qstate.batchChars];
      const sectionIds = [...qstate.batchSections];
      if (!targetIds.length) { qstate.batchLog = "請先勾選至少 1 隻目標角色。"; render(); return; }
      if (!sectionIds.length) { qstate.batchLog = "請先勾選至少 1 個要同步的子區塊。"; render(); return; }
      qstate.batchBusy = true;
      qstate.batchLog = `正在讀取 ${targetIds.length} 隻角色設定…`;
      render();
      try {
        const allChars = liveCharacters();
        const entries = [];
        for (const cid of targetIds) {
          const ch = allChars.find((c) => String(c.id) === String(cid));
          const cname = ch?.name || cid;
          qstate.batchLog = `讀取「${cname}」設定中…`;
          render();
          const snap = await bridge.readCharacter(String(cid), cname);
          entries.push({ charId: String(cid), charName: cname, snapshot: snap?.ok ? snap : null });
        }
        const plans = M.buildBatchSyncPlan(qstate.draft, entries, sectionIds, qstate.batchSyncMode);
        const results = [];
        for (const plan of plans) {
          if (plan.skippedReason || !plan.commands.length) {
            results.push(`✕ ${plan.charName}（${plan.skippedReason || "無變更"}）`);
            continue;
          }
          let ok = true;
          let errMsg = "";
          for (let i = 0; i < plan.commands.length; i += 1) {
            const cmd = plan.commands[i];
            qstate.batchLog = `同步「${plan.charName}」${cmd.type === "profileSave" ? `配置 ${cmd.name}` : "即時設定"}…`;
            render();
            const r = await bridge.sendCommand(plan.charId, cmd);
            if (!r || !r.ok) { ok = false; errMsg = r?.error || "寫入失敗"; break; }
            if (i < plan.commands.length - 1) await new Promise((res) => setTimeout(res, 110));
          }
          if (ok) {
            const pTxt = plan.syncedProfiles.length ? `＋配置 ${plan.syncedProfiles.join("/")}` : "";
            results.push(`✓ ${plan.charName}${pTxt}`);
          } else {
            results.push(`✕ ${plan.charName}（${errMsg}）`);
          }
        }
        qstate.batchLog = results.join(" · ");
        if (bridge.onToast) bridge.onToast(`多角色細粒度同步完成（${targetIds.length} 隻）`);
      } catch (err) {
        qstate.batchLog = `同步失敗：${err?.message || String(err)}`;
      } finally {
        qstate.batchBusy = false;
        render();
      }
    }

    function updateDraft(mutator, shouldFullRender = false) {
      if (!qstate.draft) return;
      mutator(qstate.draft);
      if (shouldFullRender) render();
      else renderSaveBarOnly();
    }

    function renderSaveBarOnly() {
      const slot = container?.querySelector("#qc-savebar-slot");
      if (!slot) return;
      slot.replaceChildren();
      const bar = buildSaveBar();
      if (bar) slot.append(bar);
    }

    function makeCheckboxRow(label, checkedVal, onToggle) {
      return el("label", { class: "qc-check" }, [
        el("input", { type: "checkbox", checked: Boolean(checkedVal), onChange: (e) => onToggle(e.target.checked) }),
        label,
      ]);
    }

    function makeSelect(options, currentVal, onChange, cls = "qc-select") {
      const sel = el("select", { class: cls, onChange: (e) => onChange(e.target.value) });
      for (const [val, text] of options) {
        const opt = el("option", { value: val }, [text]);
        if (String(val) === String(currentVal ?? "")) opt.selected = true;
        sel.append(opt);
      }
      return sel;
    }

    function makeNumInput(val, min, max, onChange, wide = false) {
      return el("input", {
        type: "number",
        class: `qc-input-num${wide ? " wide" : ""}`,
        min,
        max,
        value: val ?? 0,
        onInput: (e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(M.clampInt(n, min, max, val));
        },
      });
    }

    function buildTopBar() {
      const chars = liveCharacters();
      const charSelect = el("select", {
        class: "qc-char-select",
        "aria-label": "選擇角色",
        disabled: qstate.busy || qstate.loadingChar,
        onChange: (e) => {
          const id = e.target.value;
          const ch = chars.find((c) => String(c.id) === String(id));
          loadCharacter(id, ch?.name || "");
        },
      });
      chars.forEach((ch) => {
        const prefix = ch.running ? "● " : "○ ";
        const job = ch.jobLabel || (root.AccountVault?.jobName ? root.AccountVault.jobName(ch.job) : "") || "";
        const opt = el("option", { value: String(ch.id) }, [`${prefix}${ch.name}${job ? ` (${job})` : ""}`]);
        if (String(ch.id) === String(qstate.charId)) opt.selected = true;
        charSelect.append(opt);
      });
      if (!chars.length) charSelect.append(el("option", { value: "" }, [qstate.charName || "無可用角色"]));

      const runBtn = el("button", {
        class: `btn tiny qc-run-btn ${qstate.running ? "is-running" : "is-stopped"}`,
        type: "button",
        disabled: qstate.busy || qstate.loadingChar || !qstate.snapshot,
        onClick: () => {
          const nextRun = !qstate.running;
          runInstantCommand({ type: nextRun ? "start" : "stop" }, nextRun ? "開始掛機" : "停止掛機", () => { qstate.running = nextRun; });
        },
      }, [qstate.running ? "⏹ 停掛" : "▶ 開掛"]);

      const reloadBtn = el("button", {
        class: "icon-btn live-refresh",
        type: "button",
        title: "重新讀取伺服器設定",
        disabled: qstate.busy || qstate.loadingChar,
        onClick: () => loadCharacter(qstate.charId, qstate.charName),
      }, ["↻"]);

      const topRow = el("div", { class: "qc-top-row" }, [
        el("button", { class: "btn tiny qc-back-btn", type: "button", onClick: close }, ["← 返回"]),
        charSelect,
        runBtn,
        reloadBtn,
      ]);

      const profiles = Array.isArray(qstate.snapshot?.profiles) ? qstate.snapshot.profiles : [];
      const profSelect = el("select", {
        class: "qc-profile-select",
        "aria-label": "快速切換配置檔",
        disabled: qstate.busy || qstate.loadingChar || !profiles.length,
      });
      if (!profiles.length) profSelect.append(el("option", { value: "" }, ["尚無已存配置檔"]));
      else profiles.forEach((p) => {
        const isCur = p.name === qstate.snapshot?.activeProfile;
        const opt = el("option", { value: p.name }, [`${p.name}${isCur ? "（目前）" : ""}`]);
        if (isCur) opt.selected = true;
        profSelect.append(opt);
      });

      const applyProfBtn = el("button", {
        class: "btn tiny",
        type: "button",
        disabled: qstate.busy || qstate.loadingChar || !profiles.length,
        onClick: async () => {
          const name = profSelect.value;
          if (!name) return;
          await runInstantCommand({ type: "profileApply", name }, `切換配置「${name}」`);
          await loadCharacter(qstate.charId, qstate.charName);
        },
      }, ["套用"]);

      const otherCount = chars.filter((c) => String(c.id) !== String(qstate.charId)).length;
      const batchBtn = el("button", {
        class: `btn tiny ${qstate.batchOpen ? "primary" : ""}`,
        type: "button",
        disabled: qstate.busy || qstate.loadingChar || !qstate.draft || otherCount === 0,
        title: otherCount ? "細粒度多角色批次同步" : "同帳號沒有其他角色可同步",
        onClick: () => {
          qstate.batchOpen = !qstate.batchOpen;
          if (qstate.batchOpen && qstate.batchChars.size === 0) {
            chars.filter((c) => String(c.id) !== String(qstate.charId)).forEach((c) => qstate.batchChars.add(String(c.id)));
          }
          render();
        },
      }, ["⇄ 同步多角"]);

      return el("header", { class: "qc-topbar" }, [
        topRow,
        el("div", { class: "qc-profile-row" }, [el("span", { class: "qc-profile-label" }, ["配置"]), profSelect, applyProfBtn, batchBtn]),
      ]);
    }

    function buildTabs() {
      const tabs = [
        ["map", "基本與地圖"],
        ["recovery", "喝水與逃生"],
        ["items", "補給與撿取"],
        ["skills", "技能與換裝"],
        ["party", "組隊・寵・點"],
        ["macros", "巨集與配置"],
      ];
      return el("nav", { class: "qc-tabs qc-tabs-6", role: "tablist" }, tabs.map(([id, label]) =>
        el("button", {
          class: `qc-tab ${qstate.tab === id ? "is-active" : ""}`,
          type: "button",
          role: "tab",
          "aria-selected": String(qstate.tab === id),
          onClick: () => { qstate.tab = id; render(); },
        }, [label])
      ));
    }

    function buildBatchPanel() {
      if (!qstate.batchOpen || !qstate.draft) return null;
      const others = liveCharacters().filter((c) => String(c.id) !== String(qstate.charId));
      const charChecks = el("div", { class: "qc-batch-list" }, others.map((c) => {
        const cid = String(c.id);
        return el("label", { class: "qc-check" }, [
          el("input", {
            type: "checkbox",
            checked: qstate.batchChars.has(cid),
            disabled: qstate.batchBusy,
            onChange: (e) => { if (e.target.checked) qstate.batchChars.add(cid); else qstate.batchChars.delete(cid); },
          }),
          `${c.running ? "● " : "○ "}${c.name}`,
        ]);
      }));

      const secChecks = el("div", { class: "qc-chips" }, M.SYNC_SECTIONS.map((sec) => {
        const active = qstate.batchSections.has(sec.id);
        return el("button", {
          type: "button",
          class: `qc-chip ${active ? "is-active" : ""}`,
          disabled: qstate.batchBusy,
          onClick: () => {
            if (qstate.batchSections.has(sec.id)) qstate.batchSections.delete(sec.id);
            else qstate.batchSections.add(sec.id);
            render();
          },
        }, [`${active ? "✓ " : ""}${sec.label}`]);
      }));

      const modeSel = makeSelect([
        ["live", "僅套用各角色即時設定"],
        ["active", "同步覆寫各角色目前配置檔"],
        ["numeric", "同步覆寫各角色全部巡迴配置（01～10）"],
        ["all", "同步覆寫各角色全部配置檔"],
      ], qstate.batchSyncMode, (v) => { qstate.batchSyncMode = v; });

      return el("section", { class: "qc-batch-panel" }, [
        el("div", { class: "qc-card-title" }, [
          "⇄ 同帳號多角色細粒度同步",
          el("button", { class: "btn tiny", type: "button", onClick: () => { qstate.batchOpen = false; render(); } }, ["關閉"]),
        ]),
        el("div", { class: "qc-row" }, [
          el("strong", { style: "font-size:12px" }, ["1. 目標角色"]),
          el("div", { class: "qc-row-wrap" }, [
            el("button", { class: "btn tiny", type: "button", onClick: () => { others.forEach((c) => qstate.batchChars.add(String(c.id))); render(); } }, ["全選"]),
            el("button", { class: "btn tiny", type: "button", onClick: () => { qstate.batchChars.clear(); render(); } }, ["清除"]),
          ]),
        ]),
        charChecks,
        el("div", { class: "qc-row" }, [
          el("strong", { style: "font-size:12px" }, [`2. 細項子區塊（已選 ${qstate.batchSections.size}）`]),
          el("div", { class: "qc-row-wrap" }, [
            el("button", { class: "btn tiny", type: "button", onClick: () => { qstate.batchSections = new Set(["recovery.potions", "escape", "items.sell"]); render(); } }, ["常用"]),
            el("button", { class: "btn tiny", type: "button", onClick: () => { qstate.batchSections = new Set(M.SYNC_SECTIONS.map((s) => s.id)); render(); } }, ["全選"]),
            el("button", { class: "btn tiny", type: "button", onClick: () => { qstate.batchSections.clear(); render(); } }, ["清空"]),
          ]),
        ]),
        secChecks,
        el("div", { class: "qc-row" }, [el("span", { style: "font-size:12px;color:var(--dim)" }, ["寫入方式"]), modeSel]),
        el("button", { class: "btn tiny primary", type: "button", disabled: qstate.batchBusy, onClick: runBatchSync }, [qstate.batchBusy ? "同步中…" : "開始批次同步"]),
        qstate.batchLog ? el("p", { class: "qc-hint", style: "color:var(--title);font-weight:600" }, [qstate.batchLog]) : null,
      ]);
    }

    function rebuildPickerList(box, query, activeList, filterCats, onToggle) {
      box.replaceChildren();
      const q = String(query || "").trim();
      if (!q) { box.hidden = true; return; }
      const allowedCats = filterCats ? new Set(filterCats) : null;
      const scored = [];
      for (const [id, name, cat] of catalogs.items) {
        if (allowedCats && !allowedCats.has(cat)) continue;
        const sc = S ? S.scoreTextMatch(q, name, [String(id)]) : (name.toLowerCase().includes(q.toLowerCase()) || String(id).includes(q) ? 60 : 0);
        if (sc <= 0) continue;
        scored.push({ id, name, sc });
      }
      scored.sort((a, b) => (b.sc - a.sc) || a.id - b.id);
      const matches = scored.slice(0, 25);
      box.hidden = false;
      if (!matches.length) { box.append(el("span", { class: "qc-hint" }, ["找不到符合的道具"])); return; }
      const set = new Set(activeList);
      matches.forEach(({ id, name }) => {
        const added = set.has(id);
        box.append(el("div", { class: "qc-picker-item" }, [
          el("span", { class: "qc-picker-name", title: `${name} (#${id})` }, [`${name} `, el("small", { style: "color:var(--dim)" }, [`#${id}`])]),
          el("button", {
            class: `btn tiny ${added ? "" : "primary"}`,
            type: "button",
            onClick: () => {
              if (!added && S) S.recordRecent("item", id);
              onToggle(id);
            },
          }, [added ? "移除" : "+ 加入"]),
        ]));
      });
    }

    function buildSmartRecItemChips(activeList, recMode, onToggle) {
      if (!S || !recMode) return null;
      const recs = S.recommendItemsForContext({
        mode: recMode,
        catalogs,
        snapshot: qstate.snapshot,
        recentIds: S.loadRecent("item"),
        excludeIds: activeList,
      }).slice(0, 7);
      if (!recs.length) return null;
      return el("div", { class: "qc-rec-bar" }, [
        el("span", { class: "qc-rec-label" }, ["★ 推薦"]),
        ...recs.map((r) => el("button", {
          type: "button",
          class: "qc-chip is-rec",
          title: `${r.name} (#${r.id}) · ${r.reason}`,
          onClick: () => {
            S.recordRecent("item", r.id);
            onToggle(r.id);
          },
        }, [
          `+ ${r.name}`,
          r.qty > 0 ? el("span", { class: "qc-chip-meta" }, [`×${r.qty}`]) : null,
        ])),
      ]);
    }

    function buildItemChipsAndSearch(list, searchKey, filterCats, onToggle, placeholder, recMode = "") {
      const q = (qstate.itemSearch[searchKey] || "").trim();
      const chips = el("div", { class: "qc-chips" }, list.length
        ? list.map((id) => el("span", { class: "qc-chip is-active" }, [
            itemName(id),
            el("button", { class: "qc-chip-x", type: "button", title: "移除", onClick: () => onToggle(id) }, ["×"]),
          ]))
        : [el("span", { class: "qc-hint" }, ["（尚未設定）"])]
      );
      const recBar = buildSmartRecItemChips(list, recMode, onToggle);
      const resultBox = el("div", { class: "qc-picker-results", hidden: !q });
      const searchInput = el("input", {
        type: "search",
        class: "qc-search",
        placeholder: placeholder || "搜尋道具名稱或 ID 加入…",
        value: qstate.itemSearch[searchKey] || "",
        onInput: (e) => {
          qstate.itemSearch[searchKey] = e.target.value;
          rebuildPickerList(resultBox, e.target.value, list, filterCats, onToggle);
        },
      });
      rebuildPickerList(resultBox, q, list, filterCats, onToggle);
      return [chips, recBar, searchInput, resultBox].filter(Boolean);
    }

    function buildSmartMapPicker(currentMapId, onPick, extraOpts = {}) {
      if (!S) return el("span", { class: "qc-hint" }, [mapLabel(currentMapId)]);
      const options = S.buildMapOptions({
        catalogs,
        snapshot: qstate.snapshot,
        draft: qstate.draft,
        recentIds: S.loadRecent("map"),
      });
      return S.createSmartCombobox(el, {
        options,
        value: currentMapId || "",
        placeholder: "輸入地圖名、區域、代碼或怪物名（如 深淵、古城、gl_knt02）…",
        emptyLabel: extraOpts.emptyLabel || "選擇地圖…",
        filters: [
          { id: "all", label: "全部" },
          { id: "rec", label: "★ 推薦" },
          { id: "mvp", label: "MVP 圖" },
          { id: "boss", label: "Boss 圖" },
        ],
        defaultFilter: extraOpts.defaultFilter || "all",
        maxShown: 45,
        ...extraOpts,
        onSelect: (val, opt) => {
          if (val) S.recordRecent("map", val);
          onPick(val, opt);
        },
      });
    }

    function buildSmartSkillPicker(currentSkillId, onPick, extraOpts = {}) {
      if (!S) return el("span", { class: "qc-hint" }, [skillName(currentSkillId)]);
      const baseOpts = S.buildSkillOptions({
        catalogs,
        snapshot: qstate.snapshot,
        draft: qstate.draft,
        recentIds: S.loadRecent("skill"),
      });
      const options = extraOpts.allowEmpty
        ? [{ value: "", label: extraOpts.emptyLabel || "無", subtitle: "不設定", recommended: false, recScore: 999, tags: ["learned", "rec", "all"], searchFields: ["none", "無"] }, ...baseOpts]
        : baseOpts;
      return S.createSmartCombobox(el, {
        options,
        value: currentSkillId || "",
        placeholder: "輸入技能中文名或代碼（如 治癒、二連、HEAL）…",
        emptyLabel: extraOpts.emptyLabel || "選擇技能…",
        filters: [
          { id: "all", label: "全部" },
          { id: "learned", label: "已學主動技" },
          { id: "rec", label: "★ 推薦" },
        ],
        defaultFilter: extraOpts.defaultFilter || "all",
        maxShown: 45,
        ...extraOpts,
        onSelect: (val, opt) => {
          if (val) S.recordRecent("skill", val);
          onPick(val, opt);
        },
      });
    }

    function buildSmartItemSinglePicker(currentItemId, mode, onPick, extraOpts = {}) {
      if (!S) return el("span", { class: "qc-hint" }, [itemName(currentItemId)]);
      const recs = S.recommendItemsForContext({
        mode: mode || "macroItem",
        catalogs,
        snapshot: qstate.snapshot,
        recentIds: S.loadRecent("item"),
      });
      const recMap = new Map(recs.map((r) => [r.id, r]));
      const allowedCats = extraOpts.filterCats ? new Set(extraOpts.filterCats) : null;
      const options = [];
      for (const [id, name, cat] of catalogs.items) {
        if (allowedCats && !allowedCats.has(cat)) continue;
        const rec = recMap.get(id);
        options.push({
          value: String(id),
          label: name,
          subtitle: `#${id}${rec?.qty ? ` · 背包×${rec.qty}` : ""}`,
          badge: cat === "ammo" ? "箭矢" : cat === "card" ? "卡" : "",
          reason: rec ? rec.reason : "",
          recommended: Boolean(rec),
          recScore: rec ? rec.score : 0,
          tags: [rec ? "rec" : "", rec?.qty ? "bag" : "", "all"].filter(Boolean),
          searchFields: [String(id)],
        });
      }
      options.sort((a, b) => (b.recScore - a.recScore) || Number(a.value) - Number(b.value));
      return S.createSmartCombobox(el, {
        options,
        value: currentItemId ? String(currentItemId) : "",
        placeholder: "輸入道具名稱或 ID 搜尋…",
        emptyLabel: extraOpts.emptyLabel || "選擇道具…",
        filters: [
          { id: "all", label: "全部" },
          { id: "rec", label: "★ 推薦" },
          { id: "bag", label: "背包持有" },
        ],
        defaultFilter: "all",
        maxShown: 45,
        ...extraOpts,
        onSelect: (val, opt) => {
          if (val) S.recordRecent("item", Number(val));
          onPick(Number(val), opt);
        },
      });
    }

    function buildMonsterListPicker(activeIds, searchVal, onSearchChange, onToggle, placeholder, showChips = true) {
      const activeSet = new Set(activeIds.map(Number));
      const chips = showChips ? el("div", { class: "qc-chips" }, activeIds.length
        ? activeIds.map((id) => el("span", { class: "qc-chip is-active" }, [
            monsterName(id),
            el("button", { class: "qc-chip-x", type: "button", onClick: () => onToggle(id) }, ["×"]),
          ]))
        : [el("span", { class: "qc-hint" }, ["（未設定）"])]
      ) : null;

      // Smart recommended monsters from current lockMap & rotation maps
      let recBar = null;
      if (S) {
        const recMons = S.buildMonsterOptions({
          catalogs,
          draft: qstate.draft,
          recentIds: S.loadRecent("monster"),
        }).filter((m) => m.recommended && !activeSet.has(m.numId)).slice(0, 8);
        if (recMons.length) {
          recBar = el("div", { class: "qc-rec-bar" }, [
            el("span", { class: "qc-rec-label" }, ["★ 本圖／輪替"]),
            ...recMons.map((m) => el("button", {
              type: "button",
              class: "qc-chip is-rec",
              title: `${m.label} (#${m.numId}) · ${m.reason}`,
              onClick: () => {
                S.recordRecent("monster", m.numId);
                onToggle(m.numId);
              },
            }, [`+ ${m.label}${m.badge ? ` [${m.badge}]` : ""}`])),
          ]);
        }
      }

      const resBox = el("div", { class: "qc-picker-results", hidden: !String(searchVal || "").trim() });
      const rebuild = (q) => {
        resBox.replaceChildren();
        const kw = String(q || "").trim();
        if (!kw) { resBox.hidden = true; return; }
        resBox.hidden = false;
        const scored = [];
        for (const m of catalogs.monsters) {
          const sc = S ? S.scoreTextMatch(kw, m.name, [String(m.id)]) : (m.name.toLowerCase().includes(kw.toLowerCase()) || String(m.id).includes(kw) ? 60 : 0);
          if (sc > 0) scored.push({ m, sc });
        }
        scored.sort((a, b) => (b.sc - a.sc) || a.m.id - b.m.id);
        const matches = scored.slice(0, 18).map((x) => x.m);
        if (!matches.length) { resBox.append(el("span", { class: "qc-hint" }, ["找不到符合怪物"])); return; }
        matches.forEach((m) => {
          const added = activeSet.has(m.id);
          resBox.append(el("div", { class: "qc-picker-item" }, [
            el("span", { class: "qc-picker-name" }, [`${m.name} #${m.id}`]),
            el("button", {
              class: `btn tiny ${added ? "" : "primary"}`,
              type: "button",
              onClick: () => {
                if (!added && S) S.recordRecent("monster", m.id);
                onToggle(m.id);
              },
            }, [added ? "移除" : "+ 加入"]),
          ]));
        });
      };
      const inp = el("input", {
        type: "search",
        class: "qc-search",
        placeholder: placeholder || "搜尋怪物名稱或 ID…",
        value: searchVal || "",
        onInput: (e) => { onSearchChange(e.target.value); rebuild(e.target.value); },
      });
      rebuild(searchVal);
      return [chips, recBar, inp, resBox].filter(Boolean);
    }

    function getTeammateSuggestions() {
      if (!S) return [];
      const vaultNames = bridge.getVaultCharacterNames ? bridge.getVaultCharacterNames() : [];
      return S.recommendTeammates({
        liveChars: liveCharacters(),
        vaultNames,
        selfName: qstate.charName,
      });
    }

    // ========================================================================
    // TAB 1: Basic Map, Full MapRotation Stops, Targets, MonsterRules, MapOverrides
    // ========================================================================
    function buildMapTab() {
      const d = qstate.draft;
      const smartMapPicker = buildSmartMapPicker(d.lockMap, (mapId) => {
        updateDraft((cfg) => { cfg.lockMap = mapId; }, true);
      }, { emptyLabel: "點此搜尋或選擇掛機地圖…" });

      // 1-click quick recommended map chips (rotation/profile/recent/same-region MVP)
      const quickMaps = S ? S.buildMapOptions({
        catalogs,
        snapshot: qstate.snapshot,
        draft: d,
        recentIds: S.loadRecent("map"),
      }).filter((m) => m.recommended && m.value !== d.lockMap).slice(0, 5) : [];

      const quickMapBar = quickMaps.length
        ? el("div", { class: "qc-rec-bar" }, [
            el("span", { class: "qc-rec-label" }, ["★ 常去／同區"]),
            ...quickMaps.map((m) => el("button", {
              type: "button",
              class: "qc-chip is-rec",
              title: `${m.label} (${m.value}) · ${m.reason}`,
              onClick: () => {
                if (S) S.recordRecent("map", m.value);
                updateDraft((cfg) => { cfg.lockMap = m.value; }, true);
              },
            }, [`${m.label}${m.badge ? ` [${m.badge}]` : ""}`])),
          ])
        : null;

      // 1. Fixed Map & Full MapRotation Editor
      const rot = d.mapRotation;
      const rotStops = rot?.maps || [];
      const rotAddPicker = buildSmartMapPicker("", (mapId) => {
        if (!mapId) return;
        updateDraft((cfg) => { M.addRotationStop(cfg, mapId, 10); }, true);
      }, {
        actionLabel: "+ 加站",
        emptyLabel: "+ 搜尋或從推薦加入輪替站點…",
        disabled: rotStops.length >= 12,
        activeSet: new Set(rotStops.map((s) => s.mapId)),
      });

      const rotDet = el("details", { class: "qc-details", open: Boolean(qstate.openDetails.mapRotation) }, [
        el("summary", { onClick: () => { qstate.openDetails.mapRotation = !rotDet.open; } }, [
          `官方地圖輪替站點與規則（${rot?.enabled ? "啟用中" : "已關閉"} · ${rotStops.length}/12 站）`,
          el("span", { style: "font-size:11px;color:var(--dim)" }, ["展開 ▾"]),
        ]),
        el("div", { class: "qc-details-body" }, [
          el("div", { class: "qc-row" }, [
            makeCheckboxRow("啟用官方地圖輪替", Boolean(rot?.enabled), (v) => updateDraft((cfg) => {
              M.ensureMapRotation(cfg).enabled = v;
            }, true)),
            el("button", {
              class: "btn tiny",
              type: "button",
              disabled: !d.lockMap || rotStops.length >= 12,
              onClick: () => updateDraft((cfg) => { M.addRotationStop(cfg, d.lockMap, 10); }, true),
            }, ["+ 加目前圖"]),
          ]),
          rotAddPicker,
          ...rotStops.map((st, idx) => el("div", { class: "qc-rule-row" }, [
            el("span", { class: "qc-rule-name", title: mapLabel(st.mapId) }, [`${idx + 1}. ${catalogs.mapById.get(st.mapId)?.name || st.mapId}`]),
            el("span", { class: "qc-num-unit" }, [
              makeNumInput(st.minutes || 10, 1, 1440, (v) => updateDraft((cfg) => { cfg.mapRotation.maps[idx].minutes = v; })),
              "分",
            ]),
            el("button", { class: "btn tiny", type: "button", disabled: idx === 0, onClick: () => updateDraft((cfg) => { cfg.mapRotation.maps = M.moveItem(cfg.mapRotation.maps, idx, idx - 1); }, true) }, ["↑"]),
            el("button", { class: "btn tiny", type: "button", disabled: idx === rotStops.length - 1, onClick: () => updateDraft((cfg) => { cfg.mapRotation.maps = M.moveItem(cfg.mapRotation.maps, idx, idx + 1); }, true) }, ["↓"]),
            el("button", { class: "qc-chip-x", type: "button", onClick: () => updateDraft((cfg) => { cfg.mapRotation.maps.splice(idx, 1); }, true) }, ["×"]),
          ])),
          el("div", { class: "qc-row" }, [
            makeCheckboxRow("打王延長", rot?.bossWait !== false, (v) => updateDraft((cfg) => { M.ensureMapRotation(cfg).bossWait = v; })),
            el("span", { class: "qc-num-unit" }, ["最多", makeNumInput(rot?.bossWaitMin || 10, 1, 60, (v) => updateDraft((cfg) => { M.ensureMapRotation(cfg).bossWaitMin = v; })), "分"]),
          ]),
          el("div", { class: "qc-row" }, [
            makeCheckboxRow("MVP 活著留打", Boolean(rot?.stayForMvp), (v) => updateDraft((cfg) => { M.ensureMapRotation(cfg).stayForMvp = v; })),
            el("span", { class: "qc-num-unit" }, ["最多", makeNumInput(rot?.stayForMvpMin || 10, 1, 60, (v) => updateDraft((cfg) => { M.ensureMapRotation(cfg).stayForMvpMin = v; })), "分"]),
          ]),
          el("div", { class: "qc-row-wrap" }, [
            makeCheckboxRow("打倒 MVP 就換圖", Boolean(rot?.leaveAfterMvp), (v) => updateDraft((cfg) => { M.ensureMapRotation(cfg).leaveAfterMvp = v; })),
            makeCheckboxRow("重生中地圖直接跳過", Boolean(rot?.skipMvpDown), (v) => updateDraft((cfg) => { M.ensureMapRotation(cfg).skipMvpDown = v; })),
          ]),
        ]),
      ]);

      const mapCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, [
          "掛機地圖與官方輪替",
          el("button", {
            class: "btn tiny",
            type: "button",
            disabled: !d.lockMap || qstate.busy,
            onClick: () => runInstantCommand({ type: "selectMap", mapId: d.lockMap }, `切換地圖至 ${mapLabel(d.lockMap)}`),
          }, ["立即切圖"]),
        ]),
        smartMapPicker,
        quickMapBar,
        rotDet,
      ]);

      // 2. Targets (minLv/maxLv/lureCount/whitelist/blacklist)
      const wlDet = el("details", { class: "qc-details", open: Boolean(qstate.openDetails.whitelist) }, [
        el("summary", { onClick: () => { qstate.openDetails.whitelist = !wlDet.open; } }, ["白名單（只打這些怪）", el("span", { class: "qc-pill-tag" }, [`${d.targets.whitelist.length}`])]),
        el("div", { class: "qc-details-body" }, buildMonsterListPicker(
          d.targets.whitelist,
          qstate.targetSearch.whitelist,
          (v) => { qstate.targetSearch.whitelist = v; },
          (id) => updateDraft((cfg) => { cfg.targets.whitelist = M.toggleIdInList(cfg.targets.whitelist, id); }, true),
          "搜尋怪物加入白名單…"
        )),
      ]);
      const blDet = el("details", { class: "qc-details", open: Boolean(qstate.openDetails.blacklist) }, [
        el("summary", { onClick: () => { qstate.openDetails.blacklist = !blDet.open; } }, ["黑名單（略過這些怪）", el("span", { class: "qc-pill-tag" }, [`${d.targets.blacklist.length}`])]),
        el("div", { class: "qc-details-body" }, buildMonsterListPicker(
          d.targets.blacklist,
          qstate.targetSearch.blacklist,
          (v) => { qstate.targetSearch.blacklist = v; },
          (id) => updateDraft((cfg) => { cfg.targets.blacklist = M.toggleIdInList(cfg.targets.blacklist, id); }, true),
          "搜尋怪物加入黑名單…"
        )),
      ]);

      const targetsCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, ["選怪過濾與引怪數量"]),
        el("div", { class: "qc-row" }, [
          makeCheckboxRow("略過主動怪", d.targets.avoidAggressive, (v) => updateDraft((cfg) => { cfg.targets.avoidAggressive = v; })),
          makeSelect([["arrival", "先到先打"], ["exp", "高經驗優先"], ["loot", "掉落優先"]], d.targets.priority, (v) => updateDraft((cfg) => { cfg.targets.priority = v; })),
        ]),
        el("div", { class: "qc-grid-2" }, [
          el("label", { class: "qc-field" }, [
            "怪物最低 Lv（0=不限）",
            makeNumInput(d.targets.minLv, 0, 99, (v) => updateDraft((cfg) => { cfg.targets.minLv = v; })),
          ]),
          el("label", { class: "qc-field" }, [
            "怪物最高 Lv（0=不限）",
            makeNumInput(d.targets.maxLv, 0, 99, (v) => updateDraft((cfg) => { cfg.targets.maxLv = v; })),
          ]),
        ]),
        el("div", { class: "qc-row" }, [
          "引怪聚怪數量（lureCount，2～20）",
          makeNumInput(d.lureCount ?? 3, 2, 20, (v) => updateDraft((cfg) => { cfg.lureCount = v; })),
        ]),
        wlDet,
        blDet,
      ]);

      // 3. Pill-Based Monster Control Panel (Enhanced Helper Style)
      const mc = qstate.mc;
      const activeMapId = mc.mapId || d.lockMap || "";
      const activeMap = catalogs.mapById.get(activeMapId);
      const isMapScope = mc.scope === "mapOverride";

      const getActiveRules = (cfg = d) => (isMapScope ? M.getMapOverrideMonsterRules(cfg, activeMapId) : (cfg.monsterRules || []));
      const writeActiveRules = (cfg, nextRules) => {
        if (isMapScope) M.setMapOverrideMonsterRules(cfg, activeMapId, nextRules);
        else cfg.monsterRules = nextRules;
      };

      const MC_ACTIONS = [
        ["", "預設"],
        ["attack", "主動"],
        ["priority", "優先"],
        ["defend", "不主動"],
        ["lure", "引怪"],
      ];
      const MC_ESCAPES = [
        ["", "不逃"],
        ["sight", "見面逃"],
        ["attacked", "被打逃"],
        ["afterTarget", "打完再逃"],
      ];

      const mapMonIds = new Set((activeMap?.monsters || []).map((m) => Number(m.id)));
      const buildCandidatePool = () => {
        const curRules = getActiveRules(d);
        const ruleById = new Map(curRules.map((r) => [Number(r.monsterId), r]));
        const out = [];
        const seen = new Set();
        const pushMon = (id, mapEntry = null) => {
          const nid = Number(id);
          if (!nid || seen.has(nid)) return;
          seen.add(nid);
          const meta = catalogs.monsterMetaById.get(nid);
          const boss = meta?.boss || (mapEntry?.kind === "mvp" || mapEntry?.kind === "boss" ? mapEntry.kind : "");
          out.push({
            id: nid,
            name: meta?.name || mapEntry?.name || monsterName(nid),
            lv: meta?.lv || 0,
            aggro: Boolean(meta?.aggro),
            boss,
            onMap: mapMonIds.has(nid),
            rule: ruleById.get(nid) || null,
          });
        };

        if (mc.searchAll) {
          // Put current-map & configured monsters first, then remaining server catalog
          (activeMap?.monsters || []).forEach((m) => pushMon(m.id, m));
          curRules.forEach((r) => pushMon(r.monsterId));
          catalogs.monsters.forEach((m) => pushMon(m.id));
        } else {
          // Configured rules first (including other maps), followed by remaining monsters on selected map
          curRules.forEach((r) => pushMon(r.monsterId));
          (activeMap?.monsters || []).forEach((m) => pushMon(m.id, m));
        }
        return out;
      };

      const filterCandidates = (pool) => {
        const kw = String(mc.query || "").trim();
        const filtered = [];
        for (const item of pool) {
          if (mc.filter === "map" && !item.onMap) continue;
          if (mc.filter === "configured" && !item.rule) continue;
          if (mc.filter === "boss" && !item.boss) continue;
          if (mc.filter === "aggro" && !item.aggro) continue;
          if (kw) {
            const sc = S
              ? S.scoreTextMatch(kw, item.name, [String(item.id), item.boss])
              : (item.name.toLowerCase().includes(kw.toLowerCase()) || String(item.id).includes(kw) ? 60 : 0);
            if (sc <= 0) continue;
          }
          filtered.push(item);
        }
        return filtered;
      };

      const countPill = el("span", { class: "qc-pill-tag" });
      const shownCountEl = el("span", { style: "font-size:11.5px;color:var(--dim);font-weight:600" });
      const listContainer = el("div", { class: "qc-mc-list" });

      let lastVisibleItems = [];

      function rebuildMcList() {
        const curRules = getActiveRules(d);
        countPill.textContent = `已設 ${curRules.length} 隻`;
        const pool = buildCandidatePool();
        const filtered = filterCandidates(pool);
        lastVisibleItems = filtered;
        const limit = mc.searchAll && !mc.query.trim() ? 60 : 120;
        const shown = filtered.slice(0, limit);
        shownCountEl.textContent = `顯示 ${shown.length} / ${filtered.length} 隻`;

        listContainer.replaceChildren();
        if (!shown.length) {
          listContainer.append(el("span", { class: "qc-hint" }, [
            mc.searchAll ? "找不到符合條件的怪物" : "目前範圍無符合怪物，可切換地圖或勾選「全伺服器」搜尋",
          ]));
          return;
        }

        for (const item of shown) {
          const r = item.rule;
          const curAct = r ? r.action : "";
          const curEsc = r?.escape || "";
          const curWeight = r?.weight ?? 1;
          const advKey = `mc_adv_${isMapScope ? activeMapId : "g"}_${item.id}`;
          const hasAdv = Boolean(r && (r.minBaseLv || r.hpAbove || r.spAbove));
          const advOpen = Boolean(qstate.openDetails[advKey]);

          const patchThis = (patch) => {
            updateDraft((cfg) => {
              const next = M.applyMonsterControlPatch(getActiveRules(cfg), item.id, patch);
              writeActiveRules(cfg, next);
            }, false);
            rebuildMcList();
          };

          const rowEl = el("div", { class: `qc-mc-row${r ? " is-configured" : ""}` }, [
            el("div", { class: "qc-mc-head" }, [
              el("div", { class: "qc-mc-title" }, [
                el("span", { class: "qc-mc-name", title: `${item.name} (#${item.id})` }, [item.name]),
                item.lv ? el("span", { class: "qc-mc-lv" }, [`Lv.${item.lv}`]) : null,
                item.boss === "mvp" ? el("span", { class: "qc-mc-tag is-mvp" }, ["MVP"]) : null,
                item.boss === "boss" ? el("span", { class: "qc-mc-tag is-boss" }, ["Boss"]) : null,
                item.aggro ? el("span", { class: "qc-mc-tag is-aggro" }, ["主動"]) : null,
                !item.onMap && activeMap ? el("span", { class: "qc-mc-tag is-other" }, ["他圖"]) : null,
              ]),
              el("div", { class: "qc-mc-right" }, [
                el("span", { style: "font-size:10.5px;color:var(--dim)" }, ["重"]),
                el("input", {
                  type: "number",
                  step: "0.5",
                  min: 0,
                  max: 10,
                  class: "qc-mc-weight",
                  title: "圍攻權重（預設 1）",
                  value: curWeight,
                  onChange: (e) => {
                    const n = Number(e.target.value);
                    if (Number.isFinite(n)) patchThis({ weight: n });
                  },
                }),
                el("button", {
                  type: "button",
                  class: `qc-mc-adv-btn${hasAdv ? " has-adv" : ""}`,
                  title: "設定最低等級／HP／SP 門檻",
                  onClick: () => {
                    qstate.openDetails[advKey] = !qstate.openDetails[advKey];
                    rebuildMcList();
                  },
                }, [hasAdv ? "門檻●" : "進階"]),
              ]),
            ]),
            el("div", { class: "qc-mc-pill-line" }, [
              el("span", { class: "qc-mc-pill-lbl" }, ["打法"]),
              el("div", { class: "qc-mc-pills" }, MC_ACTIONS.map(([val, label]) => el("button", {
                type: "button",
                class: `qc-mc-pill${curAct === val ? (val === "" ? " is-active is-default" : " is-active") : ""}`,
                onClick: () => patchThis({ action: val }),
              }, [label]))),
            ]),
            el("div", { class: "qc-mc-pill-line" }, [
              el("span", { class: "qc-mc-pill-lbl" }, ["逃生"]),
              el("div", { class: "qc-mc-pills" }, MC_ESCAPES.map(([val, label]) => el("button", {
                type: "button",
                class: `qc-mc-pill${curEsc === val ? (val === "" ? " is-active is-default" : " is-active is-escape") : ""}`,
                onClick: () => patchThis({ escape: val }),
              }, [label]))),
            ]),
            advOpen ? el("div", { class: "qc-mc-adv-box" }, [
              el("div", { class: "qc-grid-2" }, [
                el("label", { class: "qc-field" }, [
                  "最低 Base Lv 才打",
                  makeNumInput(r?.minBaseLv || 0, 0, 99, (v) => updateDraft((cfg) => {
                    writeActiveRules(cfg, M.applyMonsterControlPatch(getActiveRules(cfg), item.id, { minBaseLv: v }));
                  })),
                ]),
                el("label", { class: "qc-field" }, [
                  "HP ≥ % 才主動打",
                  makeNumInput(r?.hpAbove || 0, 0, 100, (v) => updateDraft((cfg) => {
                    writeActiveRules(cfg, M.applyMonsterControlPatch(getActiveRules(cfg), item.id, { hpAbove: v }));
                  })),
                ]),
                el("label", { class: "qc-field" }, [
                  "SP ≥ % 才主動打",
                  makeNumInput(r?.spAbove || 0, 0, 100, (v) => updateDraft((cfg) => {
                    writeActiveRules(cfg, M.applyMonsterControlPatch(getActiveRules(cfg), item.id, { spAbove: v }));
                  })),
                ]),
              ]),
            ]) : null,
          ]);
          listContainer.append(rowEl);
        }

        if (filtered.length > shown.length) {
          listContainer.append(el("p", { class: "qc-hint" }, [`僅顯示前 ${shown.length} 隻，請輸入怪物名稱或 ID 精準篩選。`]));
        }
      }

      const runMcBatch = (preset) => {
        if (isMapScope && !activeMapId) return;
        const targets = lastVisibleItems;
        updateDraft((cfg) => {
          const next = M.applyBatchMonsterPreset(getActiveRules(cfg), targets, preset);
          writeActiveRules(cfg, next);
        }, false);
        rebuildMcList();
      };

      const mcMapPicker = buildSmartMapPicker(activeMapId, (mid) => {
        mc.mapId = mid;
        render();
      }, { emptyLabel: "選擇要檢視／設定的地圖…" });

      const monCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, [
          "怪物控制面板",
          countPill,
        ]),
        el("div", { class: "qc-mc-scope" }, [
          el("button", {
            type: "button",
            class: `qc-mc-scope-btn${!isMapScope ? " is-active" : ""}`,
            onClick: () => { mc.scope = "global"; render(); },
          }, [`${!isMapScope ? "◉" : "○"} 全域怪物控制`]),
          el("button", {
            type: "button",
            class: `qc-mc-scope-btn${isMapScope ? " is-active" : ""}`,
            onClick: () => { mc.scope = "mapOverride"; if (!mc.mapId) mc.mapId = d.lockMap || ""; render(); },
          }, [`${isMapScope ? "◉" : "○"} 依地圖另外設定`]),
        ]),
        mcMapPicker,
        isMapScope && !activeMapId
          ? el("p", { class: "qc-hint", style: "color:var(--danger)" }, ["請先從上方選擇一張地圖，即可單獨設定該地圖的怪物控制（mapOverrides）。"])
          : null,
        el("div", { class: "qc-mc-filter-row" }, [
          el("input", {
            type: "search",
            class: "qc-search",
            placeholder: "搜尋怪物名稱或 ID…",
            value: mc.query,
            onInput: (e) => { mc.query = e.target.value; rebuildMcList(); },
          }),
          makeSelect([
            ["all", "全部怪物"],
            ["map", "僅本圖"],
            ["configured", "僅已設"],
            ["boss", "MVP / Boss"],
            ["aggro", "主動怪"],
          ], mc.filter, (v) => { mc.filter = v; rebuildMcList(); }),
        ]),
        el("div", { class: "qc-row" }, [
          makeCheckboxRow(`搜尋全伺服器怪物（${catalogs.monsters.length} 隻）`, mc.searchAll, (v) => { mc.searchAll = v; rebuildMcList(); }),
          shownCountEl,
        ]),
        el("div", { class: "qc-mc-batch" }, [
          el("button", { type: "button", class: "qc-mc-batch-btn", onClick: () => runMcBatch("mvp_escape") }, ["MVP/Mini 見面逃"]),
          el("button", { type: "button", class: "qc-mc-batch-btn", onClick: () => runMcBatch("mvp_skip") }, ["跳過 MVP/Mini"]),
          el("button", { type: "button", class: "qc-mc-batch-btn", onClick: () => runMcBatch("all_priority") }, ["全部優先打"]),
          el("button", { type: "button", class: "qc-mc-batch-btn", onClick: () => runMcBatch("all_defend") }, ["全部不主動打"]),
          el("button", { type: "button", class: "qc-mc-batch-btn is-danger", onClick: () => runMcBatch("clear") }, ["清除"]),
        ]),
        listContainer,
      ].filter(Boolean));
      rebuildMcList();

      // 4. Map Overrides (mapOverrides)
      const moCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, [
          "依地圖覆寫（mapOverrides）",
          el("button", {
            class: "btn tiny",
            type: "button",
            disabled: d.mapOverrides.length >= 12 || !d.lockMap,
            onClick: () => updateDraft((cfg) => {
              cfg.mapOverrides.push({ maps: [d.lockMap], lootPriority: { rare: true, items: [] } });
            }, true),
          }, ["+ 加入目前地圖"]),
        ]),
        el("p", { class: "qc-hint" }, ["指定地圖可單獨覆寫撿取清單／優先撿／必撿／怪物控制，不影響其他地圖。"]),
      ]);
      d.mapOverrides.forEach((mo, idx) => {
        const moMaps = Array.isArray(mo.maps) ? mo.maps : [];
        const moRare = Array.isArray(mo.rarePickup) ? mo.rarePickup : [];
        const moMapAdd = buildSmartMapPicker("", (mid) => {
          if (!mid) return;
          updateDraft((cfg) => {
            const cur = Array.isArray(cfg.mapOverrides[idx].maps) ? cfg.mapOverrides[idx].maps : [];
            if (!cur.includes(mid)) cfg.mapOverrides[idx].maps = [...cur, mid];
          }, true);
        }, { actionLabel: "+ 加入", emptyLabel: "+ 搜尋新增套用地圖…", activeSet: new Set(moMaps) });
        const moRareAdd = buildSmartItemSinglePicker(0, "rare", (iid) => {
          if (!iid) return;
          updateDraft((cfg) => {
            const cur = Array.isArray(cfg.mapOverrides[idx].rarePickup) ? cfg.mapOverrides[idx].rarePickup : [];
            cfg.mapOverrides[idx].rarePickup = M.toggleIdInList(cur, iid);
          }, true);
        }, { actionLabel: "+ 必撿", emptyLabel: "+ 搜尋新增該地圖專屬必撿道具…", activeSet: new Set(moRare) });

        moCard.append(el("div", { class: "qc-rule-row" }, [
          el("div", { class: "qc-rule-head" }, [
            el("span", { class: "qc-rule-name" }, [moMaps.map((id) => catalogs.mapById.get(id)?.name || id).join("、") || "未指定地圖"]),
            el("button", { class: "qc-chip-x", type: "button", onClick: () => updateDraft((cfg) => { cfg.mapOverrides.splice(idx, 1); }, true) }, ["×"]),
          ]),
          el("div", { class: "qc-chips", style: "width:100%" }, moMaps.map((mid) => el("span", { class: "qc-chip is-active" }, [
            catalogs.mapById.get(mid)?.name || mid,
            el("button", {
              class: "qc-chip-x",
              type: "button",
              onClick: () => updateDraft((cfg) => {
                cfg.mapOverrides[idx].maps = cfg.mapOverrides[idx].maps.filter((x) => x !== mid);
              }, true),
            }, ["×"]),
          ]))),
          moMapAdd,
          el("div", { class: "qc-row-wrap" }, [
            makeCheckboxRow("覆寫稀有優先撿", Boolean(mo.lootPriority?.rare), (v) => updateDraft((cfg) => {
              const prev = cfg.mapOverrides[idx].lootPriority || { items: [] };
              cfg.mapOverrides[idx].lootPriority = { ...prev, rare: v };
            })),
          ]),
          el("span", { style: "font-size:11.5px;color:var(--dim);width:100%" }, ["該地圖專屬必撿道具（留空=沿用全域必撿）"]),
          moRare.length ? el("div", { class: "qc-chips", style: "width:100%" }, moRare.map((iid) => el("span", { class: "qc-chip is-active" }, [
            itemName(iid),
            el("button", {
              class: "qc-chip-x",
              type: "button",
              onClick: () => updateDraft((cfg) => {
                const next = (cfg.mapOverrides[idx].rarePickup || []).filter((x) => x !== iid);
                if (next.length) cfg.mapOverrides[idx].rarePickup = next;
                else delete cfg.mapOverrides[idx].rarePickup;
              }, true),
            }, ["×"]),
          ]))) : null,
          moRareAdd,
        ]));
      });

      return [mapCard, targetsCard, monCard, moCard];
    }

    // ========================================================================
    // TAB 2: Recovery (HP/SP/Buff/CureItems/Sit) + Escape
    // ========================================================================
    function buildQuickPotionChips(activeList, presetIds, onToggle) {
      const set = new Set(activeList);
      return el("div", { class: "qc-chips" }, presetIds.map((id) => {
        const on = set.has(id);
        return el("button", { type: "button", class: `qc-chip ${on ? "is-active" : ""}`, onClick: () => onToggle(id) }, [`${on ? "✓ " : "+ "}${itemName(id)}`]);
      }));
    }

    function buildRecoveryAndEscapeTab() {
      const d = qstate.draft;
      const esc = d.escape;
      const toggleHp = (id) => updateDraft((cfg) => { cfg.hpPotion.items = M.toggleIdInList(cfg.hpPotion.items, id); }, true);
      const toggleSp = (id) => updateDraft((cfg) => { cfg.spPotion.items = M.toggleIdInList(cfg.spPotion.items, id); }, true);
      const toggleBuff = (id) => updateDraft((cfg) => { cfg.buffPotion.items = M.toggleIdInList(cfg.buffPotion.items, id); }, true);

      const potionCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, ["自動喝水與增益藥水"]),
        el("div", { class: "qc-row" }, [
          makeCheckboxRow("HP 藥水", d.hpPotion.enabled, (v) => updateDraft((cfg) => { cfg.hpPotion.enabled = v; })),
          el("span", { class: "qc-num-unit" }, ["低於", makeNumInput(d.hpPotion.belowPercent, 1, 99, (v) => updateDraft((cfg) => { cfg.hpPotion.belowPercent = v; })), "%"]),
        ]),
        ...buildItemChipsAndSearch(d.hpPotion.items, "hp", ["hp", "hpsp"], toggleHp, "搜尋其他 HP 藥水…", "hp"),
        el("div", { class: "qc-row", style: "margin-top:4px;padding-top:5px;border-top:1px solid var(--line)" }, [
          makeCheckboxRow("SP 藥水", d.spPotion.enabled, (v) => updateDraft((cfg) => { cfg.spPotion.enabled = v; })),
          el("span", { class: "qc-num-unit" }, ["低於", makeNumInput(d.spPotion.belowPercent, 1, 99, (v) => updateDraft((cfg) => { cfg.spPotion.belowPercent = v; })), "%"]),
        ]),
        ...buildItemChipsAndSearch(d.spPotion.items, "sp", ["sp", "hpsp"], toggleSp, "搜尋其他 SP 藥水…", "sp"),
        el("div", { class: "qc-row", style: "margin-top:4px;padding-top:5px;border-top:1px solid var(--line)" }, [
          makeCheckboxRow("增益／攻速藥水", d.buffPotion.enabled, (v) => updateDraft((cfg) => { cfg.buffPotion.enabled = v; })),
        ]),
        ...buildItemChipsAndSearch(d.buffPotion.items, "buff", ["buff"], toggleBuff, "搜尋其他增益藥水…", "buff"),
      ]);

      // Cure items (undefined=auto, []=off, [...]=custom)
      const cureMode = d.cureItems === undefined ? "auto" : d.cureItems.length === 0 ? "off" : "custom";
      const cureCard = el("div", { class: "qc-card" }, [
        el("div", { class: "qc-row" }, [
          el("strong", { style: "font-size:12.5px" }, ["解除異常狀態道具（cureItems）"]),
          makeSelect([["auto", "自動用背包解藥"], ["custom", "僅用指定清單"], ["off", "停用解異常道具"]], cureMode, (v) => updateDraft((cfg) => {
            if (v === "auto") delete cfg.cureItems;
            else if (v === "off") cfg.cureItems = [];
            else cfg.cureItems = cfg.cureItems?.length ? cfg.cureItems : [506, 525];
          }, true)),
        ]),
        ...(cureMode === "custom" ? [
          ...buildItemChipsAndSearch(d.cureItems, "cure", ["consumable", "hpsp"], (id) => updateDraft((cfg) => {
            cfg.cureItems = M.toggleIdInList(cfg.cureItems, id);
          }, true), "搜尋解異常道具（綠藥水／萬能藥…）…", "cure"),
        ] : []),
      ]);

      const sitCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, ["坐下回復與回復先後"]),
        makeCheckboxRow("啟用坐下休息", d.sit.enabled, (v) => updateDraft((cfg) => { cfg.sit.enabled = v; })),
        el("div", { class: "qc-grid-2" }, [
          el("label", { class: "qc-field" }, ["HP 低於 % 坐下", makeNumInput(d.sit.hpBelow, 0, 99, (v) => updateDraft((cfg) => { cfg.sit.hpBelow = v; }))]),
          el("label", { class: "qc-field" }, ["HP 回到 % 起身", makeNumInput(d.sit.hpUntil, 1, 100, (v) => updateDraft((cfg) => { cfg.sit.hpUntil = v; }))]),
          el("label", { class: "qc-field" }, ["SP 低於 % 坐下", makeNumInput(d.sit.spBelow, 0, 99, (v) => updateDraft((cfg) => { cfg.sit.spBelow = v; }))]),
          el("label", { class: "qc-field" }, ["SP 回到 % 起身", makeNumInput(d.sit.spUntil, 0, 100, (v) => updateDraft((cfg) => { cfg.sit.spUntil = v; }))]),
        ]),
        el("div", { class: "qc-row" }, [
          "回復先後",
          makeSelect([["itemFirst", "先喝藥水"], ["skillFirst", "先放回復技"]], d.recovery.order, (v) => updateDraft((cfg) => { cfg.recovery.order = v; })),
          el("span", { class: "qc-num-unit" }, ["遲滯", makeNumInput(d.recovery.hysteresis, 0, 50, (v) => updateDraft((cfg) => { cfg.recovery.hysteresis = v; })), "%"]),
        ]),
      ]);

      const escapeCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, ["逃生與安全防護"]),
        el("div", { class: "qc-row" }, [
          el("span", { class: "qc-num-unit" }, ["低 HP", makeNumInput(esc.lowHp.belowPercent, 1, 99, (v) => updateDraft((cfg) => { cfg.escape.lowHp.belowPercent = v; })), "%"]),
          makeSelect(ESCAPE_ACTIONS, esc.lowHp.action, (v) => updateDraft((cfg) => { cfg.escape.lowHp.action = v; })),
        ]),
        el("div", { class: "qc-row" }, [
          el("span", { class: "qc-num-unit" }, ["被圍攻", makeNumInput(d.siegeThreshold, 1, 20, (v) => updateDraft((cfg) => { cfg.siegeThreshold = v; })), "隻"]),
          makeSelect(ESCAPE_ACTIONS, esc.siege, (v) => updateDraft((cfg) => { cfg.escape.siege = v; })),
        ]),
        el("div", { class: "qc-row" }, [
          el("span", {}, ["危險怪動作"]),
          makeSelect(DANGER_ACTIONS, esc.danger, (v) => updateDraft((cfg) => { cfg.escape.danger = v; })),
        ]),
        el("div", { class: "qc-row-wrap" }, [
          makeCheckboxRow("避開 MVP（當危險怪）", esc.avoidMvp, (v) => updateDraft((cfg) => { cfg.escape.avoidMvp = v; })),
          makeCheckboxRow("蝴蝶回城自動回掛機圖", d.autoReturnAfterWing, (v) => updateDraft((cfg) => { cfg.autoReturnAfterWing = v; })),
        ]),
        el("div", { class: "qc-grid-2" }, [
          el("label", { class: "qc-field" }, ["危險等級差（0=關）", makeNumInput(esc.dangerLvGap, 0, 99, (v) => updateDraft((cfg) => { cfg.escape.dangerLvGap = v; }))]),
          el("label", { class: "qc-field" }, ["危險怪先撿秒數", makeNumInput(esc.lootFirstSec, 0, 60, (v) => updateDraft((cfg) => { cfg.escape.lootFirstSec = v; }))]),
        ]),
        el("div", { class: "qc-row" }, [
          el("span", { class: "qc-num-unit" }, ["找不到怪", makeNumInput(esc.searchTimeoutSec, 1, 300, (v) => updateDraft((cfg) => { cfg.escape.searchTimeoutSec = v; })), "秒"]),
          makeSelect(ESCAPE_ACTIONS, esc.noTarget, (v) => updateDraft((cfg) => { cfg.escape.noTarget = v; })),
        ]),
        el("div", { class: "qc-row" }, [
          el("span", { class: "qc-num-unit" }, ["交戰低 SP", makeNumInput(esc.lowSp?.belowPercent || 10, 1, 99, (v) => updateDraft((cfg) => { cfg.escape.lowSp = { action: cfg.escape.lowSp?.action || "none", belowPercent: v }; })), "%"]),
          makeSelect(ESCAPE_ACTIONS, esc.lowSp?.action || "none", (v) => updateDraft((cfg) => {
            if (v === "none") delete cfg.escape.lowSp; else cfg.escape.lowSp = { action: v, belowPercent: cfg.escape.lowSp?.belowPercent || 10 };
          })),
        ]),
        el("div", { class: "qc-row" }, [
          el("span", { class: "qc-num-unit" }, ["單次重擊 ≥", makeNumInput(esc.bigHit?.damage || 3000, 1, 999999, (v) => updateDraft((cfg) => { cfg.escape.bigHit = { action: cfg.escape.bigHit?.action || "none", damage: v }; }), true)]),
          makeSelect(ESCAPE_ACTIONS, esc.bigHit?.action || "none", (v) => updateDraft((cfg) => {
            if (v === "none") delete cfg.escape.bigHit; else cfg.escape.bigHit = { action: v, damage: cfg.escape.bigHit?.damage || 3000 };
          })),
        ]),
        el("div", { class: "qc-row" }, [
          el("span", { class: "qc-num-unit" }, ["連 Miss ≥", makeNumInput(esc.missStreak?.count || 5, 1, 99, (v) => updateDraft((cfg) => { cfg.escape.missStreak = { action: cfg.escape.missStreak?.action || "none", count: v }; })), "次"]),
          makeSelect(ESCAPE_ACTIONS, esc.missStreak?.action || "none", (v) => updateDraft((cfg) => {
            if (v === "none") delete cfg.escape.missStreak; else cfg.escape.missStreak = { action: v, count: cfg.escape.missStreak?.count || 5 };
          })),
        ]),
      ]);

      return [potionCard, cureCard, sitCard, escapeCard];
    }

    // ========================================================================
    // TAB 3: Items, LootFilter, LootPriority, Storage+Keep, TownBuy, Restock, Gems, BuyPotions
    // ========================================================================
    function buildRestockEditor(listKey, title, searchKey, recMode = "") {
      const rules = qstate.draft[listKey] || [];
      const body = el("div", { class: "qc-details-body" });
      if (!rules.length) body.append(el("span", { class: "qc-hint" }, ["尚未設定項目，可直接點下方推薦或搜尋加入"]));
      else rules.forEach((r) => {
        body.append(el("div", { class: "qc-rule-row" }, [
          el("div", { class: "qc-rule-head" }, [
            el("span", { class: "qc-rule-name", title: itemName(r.itemId) }, [itemName(r.itemId)]),
            el("button", { class: "qc-chip-x", type: "button", title: "移除", onClick: () => updateDraft((cfg) => { cfg[listKey] = M.removeRestockRule(cfg[listKey], r.itemId); }, true) }, ["×"]),
          ]),
          el("div", { class: "qc-row-wrap" }, [
            el("span", { class: "qc-num-unit" }, ["少於", makeNumInput(r.below, 1, 30000, (v) => updateDraft((cfg) => { cfg[listKey] = M.upsertRestockRule(cfg[listKey], r.itemId, v, Math.max(v, r.qty)); }))]),
            el("span", { class: "qc-num-unit" }, ["補到", makeNumInput(r.qty, 1, 30000, (v) => updateDraft((cfg) => { cfg[listKey] = M.upsertRestockRule(cfg[listKey], r.itemId, r.below, v); }))]),
          ]),
        ]));
      });
      const resBox = el("div", { class: "qc-picker-results", hidden: !(qstate.itemSearch[searchKey] || "").trim() });
      const onTog = (id) => updateDraft((cfg) => {
        const exists = (cfg[listKey] || []).some((x) => Number(x.itemId) === id);
        cfg[listKey] = exists ? M.removeRestockRule(cfg[listKey], id) : M.upsertRestockRule(cfg[listKey], id, 50, 300);
      }, true);
      const recBar = buildSmartRecItemChips(rules.map((r) => r.itemId), recMode, onTog);
      const searchInput = el("input", {
        type: "search",
        class: "qc-search",
        placeholder: "輸入道具名或 ID 搜尋加入（銀箭矢、白水、蒼蠅翅膀）…",
        value: qstate.itemSearch[searchKey] || "",
        onInput: (e) => { qstate.itemSearch[searchKey] = e.target.value; rebuildPickerList(resBox, e.target.value, rules.map((r) => r.itemId), null, onTog); },
      });
      rebuildPickerList(resBox, qstate.itemSearch[searchKey] || "", rules.map((r) => r.itemId), null, onTog);
      if (recBar) body.append(recBar);
      body.append(searchInput, resBox);
      const det = el("details", { class: "qc-details", open: Boolean(qstate.openDetails[listKey]) }, [
        el("summary", { onClick: () => { qstate.openDetails[listKey] = !det.open; } }, [title, el("span", { class: "qc-pill-tag" }, [`${rules.length} 項`])]),
        body,
      ]);
      return det;
    }

    function buildIdListEditor(detailKey, title, getList, setList, searchKey, recMode = "") {
      const list = getList();
      const body = el("div", { class: "qc-details-body" }, buildItemChipsAndSearch(
        list,
        searchKey,
        null,
        (id) => updateDraft((cfg) => { setList(cfg, M.toggleIdInList(getList(), id)); }, true),
        "輸入道具名稱或 ID 搜尋加入…",
        recMode
      ));
      const det = el("details", { class: "qc-details", open: Boolean(qstate.openDetails[detailKey]) }, [
        el("summary", { onClick: () => { qstate.openDetails[detailKey] = !det.open; } }, [title, el("span", { class: "qc-pill-tag" }, [`${list.length} 項`])]),
        body,
      ]);
      return det;
    }

    function buildItemsTab() {
      const d = qstate.draft;
      const coreCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, ["撿取・存倉・修裝・補給開關"]),
        el("div", { class: "qc-row-wrap" }, [
          makeCheckboxRow("自動撿取", d.autoLoot, (v) => updateDraft((cfg) => { cfg.autoLoot = v; })),
          makeCheckboxRow("自動鑑定", d.autoIdentify, (v) => updateDraft((cfg) => { cfg.autoIdentify = v; })),
          makeCheckboxRow("放大鏡即買", d.autoBuy.glass, (v) => updateDraft((cfg) => { cfg.autoBuy.glass = v; })),
          makeCheckboxRow("翅膀即買", d.autoBuy.wings, (v) => updateDraft((cfg) => { cfg.autoBuy.wings = v; })),
        ]),
        el("div", { class: "qc-row" }, [
          makeCheckboxRow("負重自動存倉", d.autoStorage.enabled, (v) => updateDraft((cfg) => { cfg.autoStorage.enabled = v; })),
          el("span", { class: "qc-num-unit" }, ["≥", makeNumInput(d.autoStorage.abovePercent, 10, 89, (v) => updateDraft((cfg) => { cfg.autoStorage.abovePercent = v; })), "%"]),
        ]),
        el("div", { class: "qc-row" }, [
          makeCheckboxRow("回城順便存倉", d.autoStorage.onReturn, (v) => updateDraft((cfg) => { cfg.autoStorage.onReturn = v; })),
          el("span", { class: "qc-num-unit" }, ["回城賣負重", makeNumInput(d.supplyWeightPercent, 10, 89, (v) => updateDraft((cfg) => { cfg.supplyWeightPercent = v; })), "%"]),
        ]),
        el("div", { class: "qc-row" }, [
          "壞裝自動修理",
          makeSelect(REPAIR_MODES, d.autoRepair || "", (v) => updateDraft((cfg) => { if (v) cfg.autoRepair = v; else delete cfg.autoRepair; })),
        ]),
      ]);

      // Storage items + per-item keep quantity
      const stoItems = d.autoStorage.items || [];
      const stoKeep = d.autoStorage.keep || {};
      const stoBody = el("div", { class: "qc-details-body" });
      if (!stoItems.length) stoBody.append(el("span", { class: "qc-hint" }, ["尚未設定存倉項目"]));
      else stoItems.forEach((id) => {
        stoBody.append(el("div", { class: "qc-rule-row" }, [
          el("span", { class: "qc-rule-name", title: itemName(id) }, [itemName(id)]),
          el("span", { class: "qc-num-unit" }, [
            "背包留",
            makeNumInput(stoKeep[id] || 0, 0, 30000, (v) => updateDraft((cfg) => {
              const nextKeep = M.setStorageKeep(cfg.autoStorage.keep, id, v);
              if (nextKeep) cfg.autoStorage.keep = nextKeep; else delete cfg.autoStorage.keep;
            })),
          ]),
          el("button", {
            class: "qc-chip-x",
            type: "button",
            onClick: () => updateDraft((cfg) => {
              cfg.autoStorage.items = cfg.autoStorage.items.filter((x) => x !== id);
              const nextKeep = M.setStorageKeep(cfg.autoStorage.keep, id, 0);
              if (nextKeep) cfg.autoStorage.keep = nextKeep; else delete cfg.autoStorage.keep;
            }, true),
          }, ["×"]),
        ]));
      });
      const stoResBox = el("div", { class: "qc-picker-results", hidden: !(qstate.itemSearch.store || "").trim() });
      const onStoTog = (id) => updateDraft((cfg) => { cfg.autoStorage.items = M.toggleIdInList(cfg.autoStorage.items, id); }, true);
      const stoRecBar = buildSmartRecItemChips(stoItems, "store", onStoTog);
      if (stoRecBar) stoBody.append(stoRecBar);
      stoBody.append(
        el("input", {
          type: "search",
          class: "qc-search",
          placeholder: "搜尋道具加入自動存倉…",
          value: qstate.itemSearch.store || "",
          onInput: (e) => { qstate.itemSearch.store = e.target.value; rebuildPickerList(stoResBox, e.target.value, stoItems, null, onStoTog); },
        }),
        stoResBox
      );
      rebuildPickerList(stoResBox, qstate.itemSearch.store || "", stoItems, null, onStoTog);
      const stoDet = el("details", { class: "qc-details", open: Boolean(qstate.openDetails.autoStorageItems) }, [
        el("summary", { onClick: () => { qstate.openDetails.autoStorageItems = !stoDet.open; } }, ["自動存倉清單（含背包保留量 keep）", el("span", { class: "qc-pill-tag" }, [`${stoItems.length} 項`])]),
        stoBody,
      ]);

      // Loot filter & Loot priority
      const lf = d.lootFilter;
      const lfMode = lf ? lf.mode : "";
      const lfDet = el("details", { class: "qc-details", open: Boolean(qstate.openDetails.lootFilter) }, [
        el("summary", { onClick: () => { qstate.openDetails.lootFilter = !lfDet.open; } }, [
          `撿取過濾（${lfMode === "only" ? "只撿清單" : lfMode === "except" ? "不撿清單" : "全撿"}）`,
          el("span", { class: "qc-pill-tag" }, [`${lf?.items?.length || 0} 項`]),
        ]),
        el("div", { class: "qc-details-body" }, [
          el("div", { class: "qc-row" }, [
            "過濾模式",
            makeSelect([["", "全部都撿（未啟用）"], ["except", "不撿清單裡的"], ["only", "只撿清單裡的"]], lfMode, (v) => updateDraft((cfg) => {
              if (!v) delete cfg.lootFilter;
              else cfg.lootFilter = { mode: v, items: cfg.lootFilter?.items || [], ...(cfg.lootFilter?.skipRare ? { skipRare: true } : {}) };
            }, true)),
          ]),
          ...(lfMode ? [
            makeCheckboxRow("連稀有掉落（卡片等）也套用過濾（skipRare）", Boolean(lf.skipRare), (v) => updateDraft((cfg) => {
              if (v) cfg.lootFilter.skipRare = true; else delete cfg.lootFilter.skipRare;
            })),
            ...buildItemChipsAndSearch(lf.items || [], "lootFilter", null, (id) => updateDraft((cfg) => {
              cfg.lootFilter.items = M.toggleIdInList(cfg.lootFilter.items, id);
            }, true), "搜尋道具加入撿取過濾…", lfMode === "except" ? "sell" : "loot"),
          ] : []),
        ]),
      ]);

      const lp = d.lootPriority || { rare: false, items: [] };
      const lpDet = el("details", { class: "qc-details", open: Boolean(qstate.openDetails.lootPriority) }, [
        el("summary", { onClick: () => { qstate.openDetails.lootPriority = !lpDet.open; } }, [
          `優先撿取（${lp.rare ? "稀有優先＋" : ""}${lp.items?.length || 0} 項）`,
          el("span", { class: "qc-pill-tag" }, [lp.rare || lp.items?.length ? "已啟用" : "未設"]),
        ]),
        el("div", { class: "qc-details-body" }, [
          makeCheckboxRow("優先撿取稀有掉落（卡片等，遇危險怪也先撿）", Boolean(lp.rare), (v) => updateDraft((cfg) => {
            const items = cfg.lootPriority?.items || [];
            if (!v && !items.length) delete cfg.lootPriority;
            else cfg.lootPriority = { ...(v ? { rare: true } : {}), items };
          }, true)),
          ...buildItemChipsAndSearch(lp.items || [], "lootPriority", null, (id) => updateDraft((cfg) => {
            const nextItems = M.toggleIdInList(cfg.lootPriority?.items || [], id);
            const rare = Boolean(cfg.lootPriority?.rare);
            if (!rare && !nextItems.length) delete cfg.lootPriority;
            else cfg.lootPriority = { ...(rare ? { rare: true } : {}), items: nextItems };
          }, true), "搜尋必搶優先撿道具…", "loot"),
        ]),
      ]);

      // Quivers, Gemstones, Instant-buy Potions, Budget
      const gems = d.autoBuy.gems || [];
      const quiverGemCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, ["箭矢筒・魔力礦石・購買預算"]),
        el("div", { class: "qc-row" }, [
          "箭矢少於此數開筒（0=用完開）",
          makeNumInput(d.autoBuy.quiverBelow, 0, 30000, (v) => updateDraft((cfg) => { cfg.autoBuy.quiverBelow = v; }), true),
        ]),
        el("div", { class: "qc-chips" }, M.QUIVER_ARROWS.map((a) => {
          const on = d.autoBuy.quivers.includes(a.id);
          return el("button", { type: "button", class: `qc-chip ${on ? "is-active" : ""}`, onClick: () => updateDraft((cfg) => { cfg.autoBuy.quivers = M.toggleIdInList(cfg.autoBuy.quivers, a.id); }, true) }, [`${on ? "✓ " : ""}${a.name}`]);
        })),
        el("strong", { style: "font-size:11.5px;margin-top:2px" }, ["魔力礦石自動補貨（gems）"]),
        ...M.GEMSTONE_ITEMS.map((gDef) => {
          const cur = gems.find((x) => x.itemId === gDef.id);
          return el("div", { class: "qc-rule-row" }, [
            makeCheckboxRow(gDef.name, Boolean(cur), (on) => updateDraft((cfg) => {
              cfg.autoBuy.gems = on ? M.upsertGemRule(cfg.autoBuy.gems, gDef.id, 20, 100) : M.removeGemRule(cfg.autoBuy.gems, gDef.id);
            }, true)),
            ...(cur ? [
              el("span", { class: "qc-num-unit" }, ["<", makeNumInput(cur.below, 1, 30000, (v) => updateDraft((cfg) => { cfg.autoBuy.gems = M.upsertGemRule(cfg.autoBuy.gems, gDef.id, v, Math.max(v, cur.upTo)); }))]),
              el("span", { class: "qc-num-unit" }, ["補至", makeNumInput(cur.upTo, 1, 30000, (v) => updateDraft((cfg) => { cfg.autoBuy.gems = M.upsertGemRule(cfg.autoBuy.gems, gDef.id, cur.below, v); }))]),
            ] : []),
          ]);
        }),
        el("div", { class: "qc-grid-2" }, [
          el("label", { class: "qc-field" }, ["保留 Zeny（不花）", makeNumInput(d.autoBuy.reserveZeny, 0, 2000000000, (v) => updateDraft((cfg) => { cfg.autoBuy.reserveZeny = v; }), true)]),
          el("label", { class: "qc-field" }, ["本次預算（0=不限）", makeNumInput(d.autoBuy.budget, 0, 2000000000, (v) => updateDraft((cfg) => { cfg.autoBuy.budget = v; }), true)]),
        ]),
        makeCheckboxRow("買不到關鍵補給時停止掛機", d.autoBuy.stopOnShortage, (v) => updateDraft((cfg) => { cfg.autoBuy.stopOnShortage = v; })),
      ]);

      const listCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, ["道具與撿取清單（全部細項）"]),
        buildIdListEditor("autoSell", "回城自動賣出清單", () => d.autoSell, (cfg, v) => { cfg.autoSell = v; }, "sell", "sell"),
        stoDet,
        buildRestockEditor("townBuy", "回城商店補貨（箭矢／藥水／翅膀）", "townBuy", "townBuy"),
        buildRestockEditor("restock", "倉庫自動補給（聖水／藍礦／箭筒）", "restock", "restock"),
        lfDet,
        lpDet,
        buildIdListEditor("rarePickup", "必撿清單（無視負重直入背包）", () => d.rarePickup, (cfg, v) => { cfg.rarePickup = v; }, "rare", "rare"),
        buildIdListEditor("buyPotions", "藥水即買即用清單（autoBuy.potions）", () => d.autoBuy.potions, (cfg, v) => { cfg.autoBuy.potions = v; }, "buyPotions", "hp"),
      ]);

      return [coreCard, quiverGemCard, listCard];
    }

    function buildSaveBar() {
      if (!qstate.baseConfig || !qstate.draft || !qstate.snapshot) return null;
      const diff = M.diffConfigPaths(qstate.baseConfig, qstate.draft);
      if (diff.dirtyCount === 0) return null;

      const profiles = Array.isArray(qstate.snapshot.profiles) ? qstate.snapshot.profiles : [];
      const numeric = M.listNumericProfiles(profiles);
      const syncOptions = [["live", "僅套用目前即時設定"]];
      if (qstate.snapshot.activeProfile && profiles.some((p) => p.name === qstate.snapshot.activeProfile)) {
        syncOptions.push(["active", `同步覆寫目前配置「${qstate.snapshot.activeProfile}」`]);
      }
      if (numeric.length >= 2) {
        syncOptions.push(["numeric", `同步覆寫全部巡迴配置（${numeric[0].name}～${numeric[numeric.length - 1].name}，共 ${numeric.length} 份）`]);
      }
      if (profiles.length >= 1) {
        syncOptions.push(["all", `同步覆寫全部已存配置（共 ${profiles.length} 份）`]);
      }
      if (!syncOptions.some(([v]) => v === qstate.syncMode)) qstate.syncMode = syncOptions[0][0];

      return el("footer", { class: "qc-savebar" }, [
        el("div", { class: "qc-savebar-top" }, [
          el("span", { class: "qc-dirty-badge" }, [`已改 ${diff.dirtyCount} 項`]),
          makeSelect(syncOptions, qstate.syncMode, (v) => { qstate.syncMode = v; }, "qc-sync-select"),
        ]),
        el("div", { class: "qc-savebar-actions" }, [
          el("button", { class: "btn tiny", type: "button", disabled: qstate.busy, onClick: () => { qstate.draft = M.clone(qstate.baseConfig); render(); } }, ["還原"]),
          el("button", { class: "btn tiny primary", type: "button", disabled: qstate.busy, onClick: applyDraftChanges }, [qstate.busy ? "寫入中…" : `套用設定（${diff.dirtyCount}）`]),
        ]),
      ]);
    }

    function render() {
      if (!container || !qstate.open) return;
      const prevBody = container.querySelector(".qc-body");
      const savedScroll = prevBody ? prevBody.scrollTop : 0;

      container.replaceChildren();
      container.append(buildTopBar());

      const statusBox = el("p", {
        id: "qc-status-box",
        class: "qc-status",
        "data-tone": qstate.statusTone || "",
        hidden: !qstate.status,
      }, [qstate.status]);

      if (!qstate.draft) {
        container.append(el("div", { class: "qc-body" }, [
          statusBox,
          !qstate.loadingChar ? el("div", { class: "qc-card" }, [
            el("p", { class: "qc-hint" }, ["請確認瀏覽器已開啟並登入 playpq.com，再點擊右上角 ↻ 重新同步。"]),
          ]) : null,
        ]));
        return;
      }

      container.append(buildTabs());

      const bodyChildren = [statusBox];
      const batch = buildBatchPanel();
      if (batch) bodyChildren.push(batch);

      const panelCtx = {
        el, qstate, catalogs, updateDraft, render,
        runInstantCommand, loadCharacter, setStatus,
        itemName, monsterName, skillName, mapLabel,
        makeNumInput, makeSelect, makeCheckboxRow,
        buildSmartMapPicker, buildSmartSkillPicker, buildSmartItemSinglePicker,
        buildMonsterListPicker, getTeammateSuggestions,
      };
      const Panels = root.QuickConfigPanels;

      if (qstate.tab === "map") bodyChildren.push(...buildMapTab());
      else if (qstate.tab === "recovery") bodyChildren.push(...buildRecoveryAndEscapeTab());
      else if (qstate.tab === "items") bodyChildren.push(...buildItemsTab());
      else if (qstate.tab === "skills" && Panels) bodyChildren.push(...Panels.buildSkillsAndEquipTab(panelCtx));
      else if (qstate.tab === "party" && Panels) bodyChildren.push(...Panels.buildPartyPetStatsTab(panelCtx));
      else if (qstate.tab === "macros" && Panels) bodyChildren.push(...Panels.buildMacrosAndProfilesTab(panelCtx));

      const bodyEl = el("div", { class: "qc-body" }, bodyChildren);
      container.append(bodyEl);
      if (savedScroll > 0) bodyEl.scrollTop = savedScroll;

      const saveSlot = el("div", { id: "qc-savebar-slot" });
      const bar = buildSaveBar();
      if (bar) saveSlot.append(bar);
      container.append(saveSlot);
    }

    return { openForCharacter, close, isOpen: () => qstate.open };
  }

  root.QuickConfigUI = { createQuickConfigController };
})(typeof globalThis !== "undefined" ? globalThis : this);
