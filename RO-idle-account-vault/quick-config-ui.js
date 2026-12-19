(function (root) {
  const M = root.QuickConfigModel;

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
  const SKILL_USE_LABELS = {
    attack: "攻擊",
    buff: "輔助",
    heal: "回復",
    escape: "逃生",
  };
  const REPAIR_MODES = [
    ["", "不自動修"],
    ["onReturn", "回城順便修"],
    ["trip", "壞了專程修"],
  ];
  const UNAVAILABLE_MODES = [
    ["recover", "安全回復"],
    ["fly", "蒼蠅瞬移"],
    ["butterfly", "蝴蝶回城"],
    ["teleport", "瞬移技能"],
  ];

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "onClick") node.addEventListener("click", v);
      else if (k === "onChange") node.addEventListener("change", v);
      else if (k === "onInput") node.addEventListener("input", v);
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
      skills: {},
    };

    const qstate = {
      open: false,
      busy: false,
      loadingChar: false,
      tab: "basic", // basic | recovery | escape | items | skills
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
      itemSearch: { hp: "", sp: "", buff: "", sell: "", store: "", townBuy: "", restock: "", rare: "" },
      openDetails: {},
      monsterSearch: "",
      batchOpen: false,
      batchChars: new Set(),
      batchSections: new Set(["recovery", "escape", "items"]),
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
        const [maps, items, monstersObj, skills] = await Promise.all([
          loadJson("ro-catalog.json", []),
          loadJson("item-labels.json", []),
          loadJson("monster-labels.json", {}),
          loadJson("skill-labels.json", {}),
        ]);
        catalogs.maps = Array.isArray(maps) ? maps : [];
        catalogs.mapById = new Map(catalogs.maps.map((m) => [m.id, m]));
        catalogs.items = Array.isArray(items) ? items : [];
        catalogs.itemById = new Map(catalogs.items.map((it) => [it[0], { id: it[0], name: it[1], cat: it[2] }]));
        catalogs.monsterById = new Map();
        const mons = [];
        for (const [idStr, name] of Object.entries(monstersObj || {})) {
          const id = Number(idStr);
          if (id > 0 && name) {
            catalogs.monsterById.set(id, name);
            mons.push({ id, name });
          }
        }
        // Also collect any monsters present in ro-catalog.json maps
        for (const mp of catalogs.maps) {
          for (const mon of (mp.monsters || [])) {
            if (mon && mon.id && !catalogs.monsterById.has(mon.id)) {
              catalogs.monsterById.set(mon.id, mon.name);
              mons.push({ id: mon.id, name: mon.name });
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
      renderTopAndSave();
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
        // Refresh local snapshot state after save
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
      if (!targetIds.length) {
        qstate.batchLog = "請先勾選至少 1 隻目標角色。";
        render();
        return;
      }
      if (!sectionIds.length) {
        qstate.batchLog = "請先勾選至少 1 個要同步的區塊。";
        render();
        return;
      }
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
            if (!r || !r.ok) {
              ok = false;
              errMsg = r?.error || "寫入失敗";
              break;
            }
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
        if (bridge.onToast) bridge.onToast(`多角色同步完成（${targetIds.length} 隻）`);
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

    function renderTopAndSave() {
      renderSaveBarOnly();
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
      if (!chars.length) {
        charSelect.append(el("option", { value: "" }, [qstate.charName || "無可用角色"]));
      }

      const runBtn = el("button", {
        class: `btn tiny qc-run-btn ${qstate.running ? "is-running" : "is-stopped"}`,
        type: "button",
        disabled: qstate.busy || qstate.loadingChar || !qstate.snapshot,
        title: qstate.running ? "立即停止掛機" : "立即開始掛機",
        onClick: () => {
          const nextRun = !qstate.running;
          runInstantCommand(
            { type: nextRun ? "start" : "stop" },
            nextRun ? "開始掛機" : "停止掛機",
            () => { qstate.running = nextRun; }
          );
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
        el("button", {
          class: "btn tiny qc-back-btn",
          type: "button",
          onClick: close,
        }, ["← 返回"]),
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
      if (!profiles.length) {
        profSelect.append(el("option", { value: "" }, ["尚無已存配置檔"]));
      } else {
        profiles.forEach((p) => {
          const isCur = p.name === qstate.snapshot?.activeProfile;
          const opt = el("option", { value: p.name }, [`${p.name}${isCur ? "（目前）" : ""}`]);
          if (isCur) opt.selected = true;
          profSelect.append(opt);
        });
      }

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
        title: otherCount ? "將目前勾選的設定區塊批次同步到同帳號其他角色" : "同帳號沒有其他角色可同步",
        onClick: () => {
          qstate.batchOpen = !qstate.batchOpen;
          if (qstate.batchOpen && qstate.batchChars.size === 0) {
            chars.filter((c) => String(c.id) !== String(qstate.charId)).forEach((c) => qstate.batchChars.add(String(c.id)));
          }
          render();
        },
      }, ["⇄ 同步多角"]);

      const profRow = el("div", { class: "qc-profile-row" }, [
        el("span", { class: "qc-profile-label" }, ["配置"]),
        profSelect,
        applyProfBtn,
        batchBtn,
      ]);

      return el("header", { class: "qc-topbar" }, [topRow, profRow]);
    }

    function buildTabs() {
      const tabs = [
        ["basic", "基本"],
        ["recovery", "喝水"],
        ["escape", "逃生"],
        ["items", "補給"],
        ["skills", "技能/怪"],
      ];
      return el("nav", { class: "qc-tabs", role: "tablist" }, tabs.map(([id, label]) =>
        el("button", {
          class: `qc-tab ${qstate.tab === id ? "is-active" : ""}`,
          type: "button",
          role: "tab",
          "aria-selected": String(qstate.tab === id),
          onClick: () => {
            qstate.tab = id;
            render();
          },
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
            onChange: (e) => {
              if (e.target.checked) qstate.batchChars.add(cid);
              else qstate.batchChars.delete(cid);
            },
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

      const modeSel = el("select", {
        class: "qc-select",
        disabled: qstate.batchBusy,
        onChange: (e) => { qstate.batchSyncMode = e.target.value; },
      }, [
        ["live", "僅套用各角色目前即時設定"],
        ["active", "同步覆寫各角色目前配置檔"],
        ["numeric", "同步覆寫各角色全部巡迴配置（01～10）"],
        ["all", "同步覆寫各角色全部配置檔"],
      ].map(([v, t]) => {
        const opt = el("option", { value: v }, [t]);
        if (qstate.batchSyncMode === v) opt.selected = true;
        return opt;
      }));

      return el("section", { class: "qc-batch-panel" }, [
        el("div", { class: "qc-card-title" }, [
          "⇄ 同帳號多角色批次同步",
          el("button", { class: "btn tiny", type: "button", onClick: () => { qstate.batchOpen = false; render(); } }, ["關閉"]),
        ]),
        el("p", { class: "qc-hint" }, [`將「${qstate.charName}」目前畫面上勾選的區塊，安全合併寫入所選角色（未勾選的區塊完整保留）。`]),
        el("div", { class: "qc-row" }, [
          el("strong", { style: "font-size:12px" }, ["1. 目標角色"]),
          el("div", { class: "qc-row-wrap" }, [
            el("button", { class: "btn tiny", type: "button", onClick: () => { others.forEach((c) => qstate.batchChars.add(String(c.id))); render(); } }, ["全選"]),
            el("button", { class: "btn tiny", type: "button", onClick: () => { qstate.batchChars.clear(); render(); } }, ["清除"]),
          ]),
        ]),
        charChecks,
        el("strong", { style: "font-size:12px" }, ["2. 要同步的區塊"]),
        secChecks,
        el("div", { class: "qc-row" }, [
          el("span", { style: "font-size:12px;color:var(--dim)" }, ["寫入方式"]),
          modeSel,
        ]),
        el("div", { class: "qc-row" }, [
          el("button", {
            class: "btn tiny primary",
            type: "button",
            disabled: qstate.batchBusy,
            onClick: runBatchSync,
          }, [qstate.batchBusy ? "同步中…" : "開始批次同步"]),
        ]),
        qstate.batchLog ? el("p", { class: "qc-hint", style: "color:var(--title);font-weight:600" }, [qstate.batchLog]) : null,
      ]);
    }

    function makeCheckboxRow(label, checkedVal, onToggle) {
      return el("label", { class: "qc-check" }, [
        el("input", {
          type: "checkbox",
          checked: Boolean(checkedVal),
          onChange: (e) => onToggle(e.target.checked),
        }),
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

    function buildBasicTab() {
      const d = qstate.draft;
      const q = qstate.mapSearch.trim().toLowerCase();
      const filteredMaps = catalogs.maps.filter((m) =>
        !q || m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q) || (m.region || "").toLowerCase().includes(q)
      ).slice(0, 60);

      const mapSelect = el("select", {
        class: "qc-select",
        style: "width:100%",
        onChange: (e) => updateDraft((cfg) => { cfg.lockMap = e.target.value; }, true),
      });
      if (d.lockMap && !filteredMaps.some((m) => m.id === d.lockMap)) {
        mapSelect.append(el("option", { value: d.lockMap }, [mapLabel(d.lockMap)]));
      }
      filteredMaps.forEach((m) => {
        const opt = el("option", { value: m.id }, [`${m.name} (${m.id})`]);
        if (m.id === d.lockMap) opt.selected = true;
        mapSelect.append(opt);
      });

      const mapCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, [
          "掛機地圖與官方輪替",
          el("button", {
            class: "btn tiny",
            type: "button",
            disabled: !d.lockMap || qstate.busy,
            title: "直接讓角色移動到這張地圖",
            onClick: () => runInstantCommand({ type: "selectMap", mapId: d.lockMap }, `切換地圖至 ${mapLabel(d.lockMap)}`),
          }, ["立即切圖"]),
        ]),
        el("input", {
          type: "search",
          class: "qc-search",
          placeholder: "搜尋地圖名稱、區域或代碼（如 古城、gl_knt02）…",
          value: qstate.mapSearch,
          onInput: (e) => { qstate.mapSearch = e.target.value; render(); },
        }),
        mapSelect,
      ]);

      if (d.mapRotation && Array.isArray(d.mapRotation.maps) && d.mapRotation.maps.length) {
        const rot = d.mapRotation;
        mapCard.append(
          el("div", { class: "qc-details", style: "margin-top:2px" }, [
            el("div", { class: "qc-row" }, [
              makeCheckboxRow(`啟用官方地圖輪替（${rot.maps.length} 站）`, rot.enabled, (v) =>
                updateDraft((cfg) => { cfg.mapRotation.enabled = v; }, true)
              ),
            ]),
            el("div", { class: "qc-row-wrap", style: "margin-top:4px" }, [
              makeCheckboxRow("打倒 MVP 就換圖", rot.leaveAfterMvp, (v) => updateDraft((cfg) => { cfg.mapRotation.leaveAfterMvp = v; })),
              makeCheckboxRow("重生中地圖直接跳過", rot.skipMvpDown, (v) => updateDraft((cfg) => { cfg.mapRotation.skipMvpDown = v; })),
              makeCheckboxRow("打王延長", rot.bossWait, (v) => updateDraft((cfg) => { cfg.mapRotation.bossWait = v; })),
            ]),
            el("p", { class: "qc-hint", style: "margin-top:3px" }, [
              `站點：${rot.maps.slice(0, 6).map((x) => `${catalogs.mapById.get(x.mapId)?.name || x.mapId}(${x.minutes}分)`).join(" → ")}${rot.maps.length > 6 ? " …" : ""}`,
            ]),
          ])
        );
      }

      const combatCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, ["戰鬥與組隊行為"]),
        el("div", { class: "qc-row" }, [
          makeCheckboxRow("只用技能（不普攻）", d.combat.skillOnly, (v) => updateDraft((cfg) => { cfg.combat.skillOnly = v; })),
          makeSelect(UNAVAILABLE_MODES, d.combat.unavailable, (v) => updateDraft((cfg) => { cfg.combat.unavailable = v; })),
        ]),
        el("div", { class: "qc-row-wrap" }, [
          makeCheckboxRow("組隊主動協助打怪", d.partyAssist, (v) => updateDraft((cfg) => { cfg.partyAssist = v; })),
          makeCheckboxRow("協助時不打逃生怪", Boolean(d.partyAssistSkipEscape), (v) => updateDraft((cfg) => {
            if (v) cfg.partyAssistSkipEscape = true;
            else delete cfg.partyAssistSkipEscape;
          })),
          makeCheckboxRow("組隊自動輔助／補血", d.partySupport, (v) => updateDraft((cfg) => { cfg.partySupport = v; })),
          makeCheckboxRow("狂暴狀態自動開啟", d.autoBerserk, (v) => updateDraft((cfg) => { cfg.autoBerserk = v; })),
        ]),
      ]);

      const stopCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, ["復掛與停止條件"]),
        el("div", { class: "qc-row" }, [
          makeCheckboxRow("死後自動復掛", d.autoResumeAfterDeath, (v) => updateDraft((cfg) => { cfg.autoResumeAfterDeath = v; })),
          el("span", { class: "qc-row-wrap" }, [
            "連死上限",
            makeNumInput(d.deathLimit, 0, 99, (v) => updateDraft((cfg) => { cfg.deathLimit = v; })),
            "次(0=不限)",
          ]),
        ]),
        el("div", { class: "qc-row-wrap" }, [
          makeCheckboxRow("負重 90% 停掛", d.stopOnOverweight, (v) => updateDraft((cfg) => { cfg.stopOnOverweight = v; })),
          makeCheckboxRow("無收益狀態停掛", d.stopOnNoIncome, (v) => updateDraft((cfg) => { cfg.stopOnNoIncome = v; })),
        ]),
        el("div", { class: "qc-grid-2" }, [
          el("label", { class: "qc-field" }, [
            "達 Base Lv 停掛（0=不限）",
            makeNumInput(d.stopAtLv?.base || 0, 0, 99, (v) => updateDraft((cfg) => {
              const next = { ...(cfg.stopAtLv || {}) };
              if (v > 0) next.base = v; else delete next.base;
              if (Object.keys(next).length) cfg.stopAtLv = next; else delete cfg.stopAtLv;
            })),
          ]),
          el("label", { class: "qc-field" }, [
            "達 Job Lv 停掛（0=不限）",
            makeNumInput(d.stopAtLv?.job || 0, 0, 70, (v) => updateDraft((cfg) => {
              const next = { ...(cfg.stopAtLv || {}) };
              if (v > 0) next.job = v; else delete next.job;
              if (Object.keys(next).length) cfg.stopAtLv = next; else delete cfg.stopAtLv;
            })),
          ]),
        ]),
      ]);

      return [mapCard, combatCard, stopCard];
    }

    function buildItemChipsAndSearch(list, searchKey, filterCats, onToggle, placeholder) {
      const q = (qstate.itemSearch[searchKey] || "").trim().toLowerCase();
      const chips = el("div", { class: "qc-chips" }, list.length
        ? list.map((id) => el("span", { class: "qc-chip is-active" }, [
            itemName(id),
            el("button", {
              class: "qc-chip-x",
              type: "button",
              title: "移除",
              onClick: () => onToggle(id),
            }, ["×"]),
          ]))
        : [el("span", { class: "qc-hint" }, ["（尚未設定）"])]
      );

      const searchInput = el("input", {
        type: "search",
        class: "qc-search",
        placeholder: placeholder || "搜尋道具名稱或 ID 加入…",
        value: qstate.itemSearch[searchKey] || "",
        onInput: (e) => {
          qstate.itemSearch[searchKey] = e.target.value;
          const box = e.target.nextSibling;
          if (box) rebuildPickerList(box, e.target.value, list, filterCats, onToggle);
        },
      });

      const resultBox = el("div", { class: "qc-picker-results" });
      rebuildPickerList(resultBox, q, list, filterCats, onToggle);
      return [chips, searchInput, resultBox];
    }

    function rebuildPickerList(box, query, activeList, filterCats, onToggle) {
      box.replaceChildren();
      const q = String(query || "").trim().toLowerCase();
      if (!q) {
        box.hidden = true;
        return;
      }
      const allowedCats = filterCats ? new Set(filterCats) : null;
      const matches = [];
      for (const [id, name, cat] of catalogs.items) {
        if (allowedCats && !allowedCats.has(cat)) continue;
        if (!name.toLowerCase().includes(q) && !String(id).includes(q)) continue;
        matches.push([id, name]);
        if (matches.length >= 25) break;
      }
      box.hidden = false;
      if (!matches.length) {
        box.append(el("span", { class: "qc-hint" }, ["找不到符合的道具"]));
        return;
      }
      const set = new Set(activeList);
      matches.forEach(([id, name]) => {
        const added = set.has(id);
        box.append(el("div", { class: "qc-picker-item" }, [
          el("span", { class: "qc-picker-name", title: `${name} (#${id})` }, [`${name} `, el("small", { style: "color:var(--dim)" }, [`#${id}`])]),
          el("button", {
            class: `btn tiny ${added ? "" : "primary"}`,
            type: "button",
            onClick: () => onToggle(id),
          }, [added ? "移除" : "+ 加入"]),
        ]));
      });
    }

    function buildQuickPotionChips(activeList, presetIds, onToggle) {
      const set = new Set(activeList);
      return el("div", { class: "qc-chips" }, presetIds.map((id) => {
        const on = set.has(id);
        return el("button", {
          type: "button",
          class: `qc-chip ${on ? "is-active" : ""}`,
          onClick: () => onToggle(id),
        }, [`${on ? "✓ " : "+ "}${itemName(id)}`]);
      }));
    }

    function buildRecoveryTab() {
      const d = qstate.draft;
      const toggleHp = (id) => updateDraft((cfg) => { cfg.hpPotion.items = M.toggleIdInList(cfg.hpPotion.items, id); }, true);
      const toggleSp = (id) => updateDraft((cfg) => { cfg.spPotion.items = M.toggleIdInList(cfg.spPotion.items, id); }, true);
      const toggleBuff = (id) => updateDraft((cfg) => { cfg.buffPotion.items = M.toggleIdInList(cfg.buffPotion.items, id); }, true);

      const hpCard = el("div", { class: "qc-card" }, [
        el("div", { class: "qc-row" }, [
          makeCheckboxRow("自動喝 HP 藥水", d.hpPotion.enabled, (v) => updateDraft((cfg) => { cfg.hpPotion.enabled = v; })),
          el("span", { class: "qc-num-unit" }, [
            "低於",
            makeNumInput(d.hpPotion.belowPercent, 1, 99, (v) => updateDraft((cfg) => { cfg.hpPotion.belowPercent = v; })),
            "%",
          ]),
        ]),
        buildQuickPotionChips(d.hpPotion.items, [547, 504, 546, 522, 526], toggleHp),
        ...buildItemChipsAndSearch(d.hpPotion.items, "hp", ["hp", "hpsp"], toggleHp, "搜尋其他 HP 藥水（名稱或 ID）…"),
      ]);

      const spCard = el("div", { class: "qc-card" }, [
        el("div", { class: "qc-row" }, [
          makeCheckboxRow("自動喝 SP 藥水", d.spPotion.enabled, (v) => updateDraft((cfg) => { cfg.spPotion.enabled = v; })),
          el("span", { class: "qc-num-unit" }, [
            "低於",
            makeNumInput(d.spPotion.belowPercent, 1, 99, (v) => updateDraft((cfg) => { cfg.spPotion.belowPercent = v; })),
            "%",
          ]),
        ]),
        buildQuickPotionChips(d.spPotion.items, [505, 578, 518, 526], toggleSp),
        ...buildItemChipsAndSearch(d.spPotion.items, "sp", ["sp", "hpsp"], toggleSp, "搜尋其他 SP 藥水（名稱或 ID）…"),
      ]);

      const buffCard = el("div", { class: "qc-card" }, [
        el("div", { class: "qc-row" }, [
          makeCheckboxRow("自動喝增益／攻速藥水", d.buffPotion.enabled, (v) => updateDraft((cfg) => { cfg.buffPotion.enabled = v; })),
        ]),
        buildQuickPotionChips(d.buffPotion.items, [645, 656, 657, 678], toggleBuff),
        ...buildItemChipsAndSearch(d.buffPotion.items, "buff", ["buff"], toggleBuff, "搜尋其他增益藥水（名稱或 ID）…"),
      ]);

      const sitCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, ["坐下回復與回復順序"]),
        makeCheckboxRow("啟用坐下休息", d.sit.enabled, (v) => updateDraft((cfg) => { cfg.sit.enabled = v; })),
        el("div", { class: "qc-grid-2" }, [
          el("label", { class: "qc-field" }, [
            "HP 低於 % 坐下",
            makeNumInput(d.sit.hpBelow, 0, 99, (v) => updateDraft((cfg) => { cfg.sit.hpBelow = v; })),
          ]),
          el("label", { class: "qc-field" }, [
            "HP 回到 % 起身",
            makeNumInput(d.sit.hpUntil, 1, 100, (v) => updateDraft((cfg) => { cfg.sit.hpUntil = v; })),
          ]),
          el("label", { class: "qc-field" }, [
            "SP 低於 % 坐下（0=略過）",
            makeNumInput(d.sit.spBelow, 0, 99, (v) => updateDraft((cfg) => { cfg.sit.spBelow = v; })),
          ]),
          el("label", { class: "qc-field" }, [
            "SP 回到 % 起身",
            makeNumInput(d.sit.spUntil, 0, 100, (v) => updateDraft((cfg) => { cfg.sit.spUntil = v; })),
          ]),
        ]),
        el("div", { class: "qc-row" }, [
          "回復先後",
          makeSelect([["itemFirst", "先喝藥水"], ["skillFirst", "先放回復技"]], d.recovery.order, (v) =>
            updateDraft((cfg) => { cfg.recovery.order = v; })
          ),
          "遲滯",
          makeNumInput(d.recovery.hysteresis, 0, 50, (v) => updateDraft((cfg) => { cfg.recovery.hysteresis = v; })),
          "%",
        ]),
      ]);

      return [hpCard, spCard, buffCard, sitCard];
    }

    function buildEscapeTab() {
      const d = qstate.draft;
      const esc = d.escape;

      const coreCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, ["核心逃生規則"]),
        el("div", { class: "qc-row" }, [
          el("span", { class: "qc-num-unit" }, [
            "低 HP",
            makeNumInput(esc.lowHp.belowPercent, 1, 99, (v) => updateDraft((cfg) => { cfg.escape.lowHp.belowPercent = v; })),
            "%",
          ]),
          makeSelect(ESCAPE_ACTIONS, esc.lowHp.action, (v) => updateDraft((cfg) => { cfg.escape.lowHp.action = v; })),
        ]),
        el("div", { class: "qc-row" }, [
          el("span", { class: "qc-num-unit" }, [
            "被圍攻",
            makeNumInput(d.siegeThreshold, 1, 20, (v) => updateDraft((cfg) => { cfg.siegeThreshold = v; })),
            "隻",
          ]),
          makeSelect(ESCAPE_ACTIONS, esc.siege, (v) => updateDraft((cfg) => { cfg.escape.siege = v; })),
        ]),
        el("div", { class: "qc-row" }, [
          el("span", {}, ["危險怪動作"]),
          makeSelect(DANGER_ACTIONS, esc.danger, (v) => updateDraft((cfg) => { cfg.escape.danger = v; })),
        ]),
        el("div", { class: "qc-row-wrap" }, [
          makeCheckboxRow("避開 MVP（當危險怪逃）", esc.avoidMvp, (v) => updateDraft((cfg) => { cfg.escape.avoidMvp = v; })),
          makeCheckboxRow("蝴蝶回城自動返回掛機圖", d.autoReturnAfterWing, (v) => updateDraft((cfg) => { cfg.autoReturnAfterWing = v; })),
        ]),
        el("div", { class: "qc-grid-2" }, [
          el("label", { class: "qc-field" }, [
            "危險等級差（0=關閉）",
            makeNumInput(esc.dangerLvGap, 0, 99, (v) => updateDraft((cfg) => { cfg.escape.dangerLvGap = v; })),
          ]),
          el("label", { class: "qc-field" }, [
            "危險怪先撿秒數（0=即逃）",
            makeNumInput(esc.lootFirstSec, 0, 60, (v) => updateDraft((cfg) => { cfg.escape.lootFirstSec = v; })),
          ]),
        ]),
      ]);

      const extraCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, ["進階逃生觸發"]),
        el("div", { class: "qc-row" }, [
          el("span", { class: "qc-num-unit" }, [
            "找不到怪",
            makeNumInput(esc.searchTimeoutSec, 1, 300, (v) => updateDraft((cfg) => { cfg.escape.searchTimeoutSec = v; })),
            "秒",
          ]),
          makeSelect(ESCAPE_ACTIONS, esc.noTarget, (v) => updateDraft((cfg) => { cfg.escape.noTarget = v; })),
        ]),
        el("div", { class: "qc-row" }, [
          el("span", { class: "qc-num-unit" }, [
            "交戰低 SP",
            makeNumInput(esc.lowSp?.belowPercent || 10, 1, 99, (v) => updateDraft((cfg) => {
              cfg.escape.lowSp = { action: cfg.escape.lowSp?.action || "none", belowPercent: v };
            })),
            "%",
          ]),
          makeSelect(ESCAPE_ACTIONS, esc.lowSp?.action || "none", (v) => updateDraft((cfg) => {
            if (v === "none") delete cfg.escape.lowSp;
            else cfg.escape.lowSp = { action: v, belowPercent: cfg.escape.lowSp?.belowPercent || 10 };
          })),
        ]),
        el("div", { class: "qc-row" }, [
          el("span", { class: "qc-num-unit" }, [
            "單次重擊 ≥",
            makeNumInput(esc.bigHit?.damage || 3000, 1, 999999, (v) => updateDraft((cfg) => {
              cfg.escape.bigHit = { action: cfg.escape.bigHit?.action || "none", damage: v };
            }), true),
          ]),
          makeSelect(ESCAPE_ACTIONS, esc.bigHit?.action || "none", (v) => updateDraft((cfg) => {
            if (v === "none") delete cfg.escape.bigHit;
            else cfg.escape.bigHit = { action: v, damage: cfg.escape.bigHit?.damage || 3000 };
          })),
        ]),
        el("div", { class: "qc-row" }, [
          el("span", { class: "qc-num-unit" }, [
            "連 Miss ≥",
            makeNumInput(esc.missStreak?.count || 5, 1, 99, (v) => updateDraft((cfg) => {
              cfg.escape.missStreak = { action: cfg.escape.missStreak?.action || "none", count: v };
            })),
            "次",
          ]),
          makeSelect(ESCAPE_ACTIONS, esc.missStreak?.action || "none", (v) => updateDraft((cfg) => {
            if (v === "none") delete cfg.escape.missStreak;
            else cfg.escape.missStreak = { action: v, count: cfg.escape.missStreak?.count || 5 };
          })),
        ]),
      ]);

      return [coreCard, extraCard];
    }

    function buildRestockEditor(listKey, title, searchKey) {
      const rules = qstate.draft[listKey] || [];
      const isOpen = Boolean(qstate.openDetails[listKey]);
      const body = el("div", { class: "qc-details-body" });

      if (!rules.length) {
        body.append(el("span", { class: "qc-hint" }, ["尚未設定項目，在下方搜尋加入"]));
      } else {
        rules.forEach((r) => {
          body.append(el("div", { class: "qc-rule-row" }, [
            el("div", { class: "qc-rule-head" }, [
              el("span", { class: "qc-rule-name", title: itemName(r.itemId) }, [itemName(r.itemId)]),
              el("button", {
                class: "qc-chip-x",
                type: "button",
                title: "移除",
                onClick: () => updateDraft((cfg) => { cfg[listKey] = M.removeRestockRule(cfg[listKey], r.itemId); }, true),
              }, ["×"]),
            ]),
            el("div", { class: "qc-row-wrap" }, [
              el("span", { class: "qc-num-unit" }, [
                "少於",
                makeNumInput(r.below, 1, 30000, (v) => updateDraft((cfg) => {
                  cfg[listKey] = M.upsertRestockRule(cfg[listKey], r.itemId, v, Math.max(v, r.qty));
                })),
              ]),
              el("span", { class: "qc-num-unit" }, [
                "補到",
                makeNumInput(r.qty, 1, 30000, (v) => updateDraft((cfg) => {
                  cfg[listKey] = M.upsertRestockRule(cfg[listKey], r.itemId, r.below, v);
                })),
              ]),
            ]),
          ]));
        });
      }

      const searchInput = el("input", {
        type: "search",
        class: "qc-search",
        placeholder: "輸入道具名或 ID 搜尋加入（如 銀箭矢、白水、蒼蠅翅膀）…",
        value: qstate.itemSearch[searchKey] || "",
        onInput: (e) => {
          qstate.itemSearch[searchKey] = e.target.value;
          rebuildPickerList(resBox, e.target.value, rules.map((r) => r.itemId), null, (id) => {
            updateDraft((cfg) => {
              const exists = (cfg[listKey] || []).some((x) => Number(x.itemId) === id);
              cfg[listKey] = exists
                ? M.removeRestockRule(cfg[listKey], id)
                : M.upsertRestockRule(cfg[listKey], id, 50, 300);
            }, true);
          });
        },
      });
      const resBox = el("div", { class: "qc-picker-results" });
      rebuildPickerList(resBox, qstate.itemSearch[searchKey] || "", rules.map((r) => r.itemId), null, (id) => {
        updateDraft((cfg) => {
          const exists = (cfg[listKey] || []).some((x) => Number(x.itemId) === id);
          cfg[listKey] = exists
            ? M.removeRestockRule(cfg[listKey], id)
            : M.upsertRestockRule(cfg[listKey], id, 50, 300);
        }, true);
      });
      body.append(searchInput, resBox);

      const det = el("details", { class: "qc-details", open: isOpen }, [
        el("summary", {
          onClick: () => { qstate.openDetails[listKey] = !det.open; },
        }, [title, el("span", { class: "qc-pill-tag" }, [`${rules.length} 項`])]),
        body,
      ]);
      return det;
    }

    function buildIdListEditor(detailKey, title, getList, setList, searchKey) {
      const list = getList();
      const isOpen = Boolean(qstate.openDetails[detailKey]);
      const body = el("div", { class: "qc-details-body" }, buildItemChipsAndSearch(
        list,
        searchKey,
        null,
        (id) => updateDraft((cfg) => { setList(cfg, M.toggleIdInList(getList(), id)); }, true),
        "輸入道具名稱或 ID 搜尋加入…"
      ));
      const det = el("details", { class: "qc-details", open: isOpen }, [
        el("summary", {
          onClick: () => { qstate.openDetails[detailKey] = !det.open; },
        }, [title, el("span", { class: "qc-pill-tag" }, [`${list.length} 項`])]),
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
          makeCheckboxRow("自動鑑定裝備", d.autoIdentify, (v) => updateDraft((cfg) => { cfg.autoIdentify = v; })),
          makeCheckboxRow("放大鏡即買", d.autoBuy.glass, (v) => updateDraft((cfg) => { cfg.autoBuy.glass = v; })),
          makeCheckboxRow("翅膀即買即用", d.autoBuy.wings, (v) => updateDraft((cfg) => { cfg.autoBuy.wings = v; })),
        ]),
        el("div", { class: "qc-row" }, [
          makeCheckboxRow("負重自動存倉", d.autoStorage.enabled, (v) => updateDraft((cfg) => { cfg.autoStorage.enabled = v; })),
          el("span", { class: "qc-row-wrap" }, [
            "≥",
            makeNumInput(d.autoStorage.abovePercent, 10, 89, (v) => updateDraft((cfg) => { cfg.autoStorage.abovePercent = v; })),
            "%",
          ]),
        ]),
        el("div", { class: "qc-row" }, [
          makeCheckboxRow("回城時順便存倉", d.autoStorage.onReturn, (v) => updateDraft((cfg) => { cfg.autoStorage.onReturn = v; })),
          el("span", { class: "qc-row-wrap" }, [
            "回城賣負重",
            makeNumInput(d.supplyWeightPercent, 10, 89, (v) => updateDraft((cfg) => { cfg.supplyWeightPercent = v; })),
            "%",
          ]),
        ]),
        el("div", { class: "qc-row" }, [
          "壞裝自動修理",
          makeSelect(REPAIR_MODES, d.autoRepair || "", (v) => updateDraft((cfg) => {
            if (v) cfg.autoRepair = v;
            else delete cfg.autoRepair;
          })),
        ]),
      ]);

      const quiverCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, ["箭矢筒自動開與購買預算"]),
        el("div", { class: "qc-row" }, [
          "箭矢少於此數開筒（0=用完開）",
          makeNumInput(d.autoBuy.quiverBelow, 0, 30000, (v) => updateDraft((cfg) => { cfg.autoBuy.quiverBelow = v; }), true),
        ]),
        el("div", { class: "qc-chips" }, M.QUIVER_ARROWS.map((a) => {
          const on = d.autoBuy.quivers.includes(a.id);
          return el("button", {
            type: "button",
            class: `qc-chip ${on ? "is-active" : ""}`,
            onClick: () => updateDraft((cfg) => { cfg.autoBuy.quivers = M.toggleIdInList(cfg.autoBuy.quivers, a.id); }, true),
          }, [`${on ? "✓ " : ""}${a.name}`]);
        })),
        el("div", { class: "qc-grid-2" }, [
          el("label", { class: "qc-field" }, [
            "保留 Zeny（不花）",
            makeNumInput(d.autoBuy.reserveZeny, 0, 2000000000, (v) => updateDraft((cfg) => { cfg.autoBuy.reserveZeny = v; }), true),
          ]),
          el("label", { class: "qc-field" }, [
            "本次預算（0=不限）",
            makeNumInput(d.autoBuy.budget, 0, 2000000000, (v) => updateDraft((cfg) => { cfg.autoBuy.budget = v; }), true),
          ]),
        ]),
        makeCheckboxRow("買不到關鍵補給時停止掛機", d.autoBuy.stopOnShortage, (v) => updateDraft((cfg) => { cfg.autoBuy.stopOnShortage = v; })),
      ]);

      const listCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, ["清單搜尋編輯（T2）"]),
        buildIdListEditor("autoSell", "回城自動賣出清單", () => d.autoSell, (cfg, v) => { cfg.autoSell = v; }, "sell"),
        buildIdListEditor("autoStorageItems", "自動存倉清單", () => d.autoStorage.items, (cfg, v) => { cfg.autoStorage.items = v; }, "store"),
        buildRestockEditor("townBuy", "回城商店補貨（箭矢／藥水／翅膀）", "townBuy"),
        buildRestockEditor("restock", "倉庫自動補給（聖水／藍礦／箭筒）", "restock"),
        buildIdListEditor("rarePickup", "必撿清單（無視負重直入背包）", () => d.rarePickup, (cfg, v) => { cfg.rarePickup = v; }, "rare"),
      ]);

      return [coreCard, quiverCard, listCard];
    }

    function buildSkillsAndMonstersTab() {
      const d = qstate.draft;
      // 1. Skills quick toggle & level/percent tweak
      const skillCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, [
          "掛機技能快速開關與微調",
          el("span", { class: "qc-pill-tag" }, [`${d.skills.length} 筆`]),
        ]),
        el("p", { class: "qc-hint" }, ["修改開關、等級與門檻時會 100% 保留該招原本設定的進階條件積木。"]),
      ]);
      if (!d.skills.length) {
        skillCard.append(el("span", { class: "qc-hint" }, ["此角色尚未設定任何掛機技能規則。"]));
      } else {
        d.skills.forEach((sk, idx) => {
          const enabled = sk.enabled !== false;
          const hasCond = Boolean(sk.cond && Object.keys(sk.cond).length);
          const pctLabel = sk.use === "attack" ? "SP≥" : sk.use === "heal" || sk.use === "escape" ? "HP<" : "";
          skillCard.append(el("div", { class: `qc-rule-row${enabled ? "" : " is-off"}` }, [
            el("input", {
              type: "checkbox",
              checked: enabled,
              title: "啟用／停用此技能規則",
              onChange: (e) => updateDraft((cfg) => {
                if (e.target.checked) delete cfg.skills[idx].enabled;
                else cfg.skills[idx].enabled = false;
              }, true),
            }),
            el("span", { class: "qc-rule-name", title: `${skillName(sk.skill)} (${sk.skill})` }, [skillName(sk.skill)]),
            el("span", { class: "qc-pill-tag" }, [SKILL_USE_LABELS[sk.use] || sk.use]),
            hasCond ? el("span", { class: "qc-pill-tag warn", title: "已保留進階條件積木" }, ["含條件"]) : null,
            "Lv",
            makeNumInput(sk.lv || 1, 1, 10, (v) => updateDraft((cfg) => { cfg.skills[idx].lv = v; })),
            pctLabel ? el("span", { class: "qc-row-wrap" }, [
              pctLabel,
              makeNumInput(sk.percent ?? 0, 0, 100, (v) => updateDraft((cfg) => { cfg.skills[idx].percent = v; })),
              "%",
            ]) : null,
          ]));
        });
      }

      // 2. Equip rules quick toggle
      const equipCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, [
          "自動換裝規則開關",
          el("span", { class: "qc-pill-tag" }, [`${d.equipRules.length} 筆`]),
        ]),
      ]);
      if (!d.equipRules.length) {
        equipCard.append(el("span", { class: "qc-hint" }, ["此角色尚未設定依怪物換裝規則。"]));
      } else {
        d.equipRules.forEach((eq, idx) => {
          const enabled = eq.enabled !== false;
          const descParts = [];
          if (eq.whileSitting) descParts.push("坐下時");
          if (eq.monsters?.length) descParts.push(eq.monsters.slice(0, 2).map(monsterName).join("、") + (eq.monsters.length > 2 ? "…" : ""));
          if (eq.elements?.length) descParts.push(`屬性:${eq.elements.join("/")}`);
          if (eq.races?.length) descParts.push(`種族:${eq.races.join("/")}`);
          if (eq.sizes?.length) descParts.push(`體型:${eq.sizes.join("/")}`);
          if (!descParts.length) descParts.push("預設裝備（全部怪物）");
          equipCard.append(el("div", { class: `qc-rule-row${enabled ? "" : " is-off"}` }, [
            el("input", {
              type: "checkbox",
              checked: enabled,
              onChange: (e) => updateDraft((cfg) => {
                if (e.target.checked) delete cfg.equipRules[idx].enabled;
                else cfg.equipRules[idx].enabled = false;
              }, true),
            }),
            el("span", { class: "qc-rule-name", title: descParts.join(" · ") }, [`#${idx + 1} ${descParts.join(" · ")}`]),
          ]));
        });
      }

      // 3. Monster control rules (T2)
      const curMap = catalogs.mapById.get(d.lockMap);
      const monCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, [
          "選怪與怪物控制表（T2）",
          el("span", { class: "qc-pill-tag" }, [`${d.monsterRules.length} 筆`]),
        ]),
        el("div", { class: "qc-row" }, [
          makeCheckboxRow("略過主動怪", d.targets.avoidAggressive, (v) => updateDraft((cfg) => { cfg.targets.avoidAggressive = v; })),
          makeSelect([["arrival", "先到先打"], ["exp", "高經驗優先"], ["loot", "掉落優先"]], d.targets.priority, (v) =>
            updateDraft((cfg) => { cfg.targets.priority = v; })
          ),
        ]),
      ]);

      if (curMap && Array.isArray(curMap.monsters) && curMap.monsters.length) {
        const curIds = new Set(d.monsterRules.map((r) => Number(r.monsterId)));
        monCard.append(
          el("p", { class: "qc-hint" }, [`點擊加入目前地圖「${curMap.name}」怪物：`]),
          el("div", { class: "qc-chips" }, curMap.monsters.map((m) => {
            const added = curIds.has(m.id);
            return el("button", {
              type: "button",
              class: `qc-chip ${added ? "is-active" : ""}`,
              onClick: () => updateDraft((cfg) => {
                cfg.monsterRules = added
                  ? M.removeMonsterRule(cfg.monsterRules, m.id)
                  : M.upsertMonsterRule(cfg.monsterRules, { monsterId: m.id, action: m.kind === "mvp" || m.kind === "boss" ? "priority" : "defend" });
              }, true),
            }, [`${added ? "✓ " : "+ "}${m.name}${m.kind === "mvp" ? " [MVP]" : m.kind === "boss" ? " [Boss]" : ""}`]);
          }))
        );
      }

      if (d.monsterRules.length) {
        d.monsterRules.forEach((r) => {
          monCard.append(el("div", { class: "qc-rule-row" }, [
            el("span", { class: "qc-rule-name", title: `${monsterName(r.monsterId)} (#${r.monsterId})` }, [monsterName(r.monsterId)]),
            makeSelect(MONSTER_ACTIONS, r.action, (v) => updateDraft((cfg) => {
              cfg.monsterRules = M.upsertMonsterRule(cfg.monsterRules, { ...r, action: v });
            })),
            makeSelect(MONSTER_ESCAPES, r.escape || "", (v) => updateDraft((cfg) => {
              cfg.monsterRules = M.upsertMonsterRule(cfg.monsterRules, { ...r, escape: v || undefined });
            })),
            el("button", {
              class: "qc-chip-x",
              type: "button",
              title: "移除",
              onClick: () => updateDraft((cfg) => { cfg.monsterRules = M.removeMonsterRule(cfg.monsterRules, r.monsterId); }, true),
            }, ["×"]),
          ]));
        });
      }

      const monResBox = el("div", { class: "qc-picker-results", hidden: !qstate.monsterSearch.trim() });
      const rebuildMonSearch = (q) => {
        monResBox.replaceChildren();
        const kw = String(q || "").trim().toLowerCase();
        if (!kw) { monResBox.hidden = true; return; }
        monResBox.hidden = false;
        const matches = catalogs.monsters.filter((m) => m.name.toLowerCase().includes(kw) || String(m.id).includes(kw)).slice(0, 20);
        if (!matches.length) { monResBox.append(el("span", { class: "qc-hint" }, ["找不到符合的怪物"])); return; }
        const curIds = new Set(d.monsterRules.map((r) => Number(r.monsterId)));
        matches.forEach((m) => {
          const added = curIds.has(m.id);
          monResBox.append(el("div", { class: "qc-picker-item" }, [
            el("span", { class: "qc-picker-name" }, [`${m.name} `, el("small", { style: "color:var(--dim)" }, [`#${m.id}`])]),
            el("button", {
              class: `btn tiny ${added ? "" : "primary"}`,
              type: "button",
              onClick: () => updateDraft((cfg) => {
                cfg.monsterRules = added
                  ? M.removeMonsterRule(cfg.monsterRules, m.id)
                  : M.upsertMonsterRule(cfg.monsterRules, { monsterId: m.id, action: "defend", escape: "sight" });
              }, true),
            }, [added ? "移除" : "+ 加入"]),
          ]));
        });
      };
      const monSearchInput = el("input", {
        type: "search",
        class: "qc-search",
        placeholder: "搜尋全怪物名稱或 ID 加入控制表…",
        value: qstate.monsterSearch,
        onInput: (e) => {
          qstate.monsterSearch = e.target.value;
          rebuildMonSearch(e.target.value);
        },
      });
      rebuildMonSearch(qstate.monsterSearch);
      monCard.append(monSearchInput, monResBox);

      return [skillCard, equipCard, monCard];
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
      if (!syncOptions.some(([v]) => v === qstate.syncMode)) {
        qstate.syncMode = syncOptions[0][0];
      }

      const syncSelect = makeSelect(syncOptions, qstate.syncMode, (v) => { qstate.syncMode = v; }, "qc-sync-select");

      return el("footer", { class: "qc-savebar" }, [
        el("div", { class: "qc-savebar-top" }, [
          el("span", { class: "qc-dirty-badge" }, [`已改 ${diff.dirtyCount} 項`]),
          syncSelect,
        ]),
        el("div", { class: "qc-savebar-actions" }, [
          el("button", {
            class: "btn tiny",
            type: "button",
            disabled: qstate.busy,
            onClick: () => {
              qstate.draft = M.clone(qstate.baseConfig);
              render();
            },
          }, ["還原"]),
          el("button", {
            class: "btn tiny primary",
            type: "button",
            disabled: qstate.busy,
            onClick: applyDraftChanges,
          }, [qstate.busy ? "寫入中…" : `套用設定（${diff.dirtyCount}）`]),
        ]),
      ]);
    }

    function render() {
      if (!container || !qstate.open) return;
      container.replaceChildren();
      container.append(buildTopBar());

      const statusBox = el("p", {
        id: "qc-status-box",
        class: "qc-status",
        "data-tone": qstate.statusTone || "",
        hidden: !qstate.status,
      }, [qstate.status]);

      if (!qstate.draft) {
        const body = el("div", { class: "qc-body" }, [
          statusBox,
          !qstate.loadingChar ? el("div", { class: "qc-card" }, [
            el("p", { class: "qc-hint" }, ["請確認瀏覽器已開啟並登入 playpq.com，再點擊右上角 ↻ 重新同步。"]),
          ]) : null,
        ]);
        container.append(body);
        return;
      }

      container.append(buildTabs());

      const bodyChildren = [statusBox];
      const batch = buildBatchPanel();
      if (batch) bodyChildren.push(batch);

      if (qstate.tab === "basic") bodyChildren.push(...buildBasicTab());
      else if (qstate.tab === "recovery") bodyChildren.push(...buildRecoveryTab());
      else if (qstate.tab === "escape") bodyChildren.push(...buildEscapeTab());
      else if (qstate.tab === "items") bodyChildren.push(...buildItemsTab());
      else if (qstate.tab === "skills") bodyChildren.push(...buildSkillsAndMonstersTab());

      container.append(el("div", { class: "qc-body" }, bodyChildren));

      const saveSlot = el("div", { id: "qc-savebar-slot" });
      const bar = buildSaveBar();
      if (bar) saveSlot.append(bar);
      container.append(saveSlot);
    }

    return {
      openForCharacter,
      close,
      isOpen: () => qstate.open,
    };
  }

  root.QuickConfigUI = { createQuickConfigController };
})(typeof globalThis !== "undefined" ? globalThis : this);
