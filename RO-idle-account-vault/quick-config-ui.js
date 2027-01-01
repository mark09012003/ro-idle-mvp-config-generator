(function (root) {
  const M = root.QuickConfigModel;
  const S = root.QuickConfigSmart;

  const ESCAPE_ACTION_BASE = [
    ["none", "不逃"],
    ["fly", "隨機瞬移", 601],
    ["butterfly", "返回城鎮", 602],
  ];
  const DANGER_ACTION_BASE = [
    ["none", "不逃"],
    ["fly", "隨機瞬移", 601],
    ["butterfly", "返回城鎮", 602],
    ["teleport", "瞬間移動"],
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
      mapDrops: {},
      dropCatalog: null,
      items: [],
      itemById: new Map(),
      monsters: [],
      monsterById: new Map(),
      monsterMetaById: new Map(),
      skills: {},
      worldSwitches: {
        stage: M.DEFAULT_WORLD_STAGE ?? 7,
        mapRegions: {},
        source: "default", // default | cache | live
        bundleUrl: "",
        checkedAt: 0,
      },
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
      editingProfile: "",
      syncMode: "live",
      status: "",
      statusTone: "",
      openDetails: {},
      mc: {
        scope: "mapOverride", // default to Single-Map mode!
        mapId: "",
        query: "",
        filter: "all", // all | map | configured | boss | aggro
        searchAll: false,
        msg: "",
        msgTone: "",
      },
      itemsSubTab: "drops", // drops | supply
      loot: {
        scope: "mapOverride", // default to Single-Map mode!
        mapId: "",
        query: "",
        source: "map", // map | rotation | all | configured
        cat: "all", // all | card | equipment | material | consumable | ammo | etc
        stateFilter: "all", // all | unset | rarePickup | priority | storage | sell | skip | discard
        sort: "rate", // rate | sell | name
        msg: "",
        msgTone: "",
      },
      supply: {
        msg: "",
        msgTone: "",
      },
      teamOps: {
        open: false,
        scope: "currentAccount", // currentAccount | vaultTeam
        teamName: "",
        profileName: "",
        busy: false,
        log: "",
      },
      batchOpen: false,
      batchMode: "delta", // delta | preset | custom | clipboard
      batchPreset: "current_tab",
      batchApplySelf: true,
      batchChars: new Set(),
      batchSections: new Set(["recovery.potions", "escape", "items.sell"]),
      batchSyncMode: "active",
      profileChoices: new Map(),
      profileTargets: new Map(),
      batchBusy: false,
      batchLog: "",
      clipChars: new Set(),
      syncClipboard: null,
      clearOpen: false,
      clearScope: "self", // self | batch
      clearChars: new Set(),
      clearSections: new Set(),
      clearSyncMode: "active",
      clearBusy: false,
      clearLog: "",
      lastSavedChange: null,
      showClosedMaps: false,
      detectingStage: false,
      mapStash: [],
      mapStashQuery: "",
      mapStashSwapId: "",
    };

    const WORLD_STAGE_STORAGE_KEY = "pq_live_world_switches_v1";
    const SYNC_CLIPBOARD_STORAGE_KEY = "pq_cross_account_sync_clip_v1";
    const MAP_OVERRIDE_STASH_KEY = M.MAP_OVERRIDE_STASH_KEY || "pq_map_override_stash_v1";

    async function loadMapOverrideStash() {
      if (root.chrome?.storage?.local?.get) {
        try {
          const got = await root.chrome.storage.local.get(MAP_OVERRIDE_STASH_KEY);
          qstate.mapStash = M.normalizeMapOverrideStash(got?.[MAP_OVERRIDE_STASH_KEY]);
          return qstate.mapStash;
        } catch {}
      }
      return qstate.mapStash;
    }

    async function persistMapOverrideStash(nextList) {
      qstate.mapStash = M.normalizeMapOverrideStash(nextList);
      if (root.chrome?.storage?.local?.set) {
        try {
          await root.chrome.storage.local.set({ [MAP_OVERRIDE_STASH_KEY]: qstate.mapStash });
        } catch {}
      }
      render();
    }

    async function loadSyncClipboard() {
      if (root.chrome?.storage?.local?.get) {
        try {
          const got = await root.chrome.storage.local.get(SYNC_CLIPBOARD_STORAGE_KEY);
          qstate.syncClipboard = M.validateSyncClipboard(got?.[SYNC_CLIPBOARD_STORAGE_KEY]);
          return qstate.syncClipboard;
        } catch {}
      }
      return qstate.syncClipboard;
    }

    async function persistSyncClipboard(payload) {
      const previous = qstate.syncClipboard;
      qstate.syncClipboard = payload ? M.validateSyncClipboard(payload) : null;
      if (root.chrome?.storage?.local) {
        try {
          if (qstate.syncClipboard) {
            await root.chrome.storage.local.set({ [SYNC_CLIPBOARD_STORAGE_KEY]: qstate.syncClipboard });
          } else {
            await root.chrome.storage.local.remove(SYNC_CLIPBOARD_STORAGE_KEY);
          }
        } catch {
          qstate.syncClipboard = previous;
          setStatus('無法儲存跨帳號記憶。', 'error');
          return false;
        }
      }
      render();
    }

    if (root.chrome?.storage?.onChanged) {
      root.chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && Object.prototype.hasOwnProperty.call(changes, SYNC_CLIPBOARD_STORAGE_KEY)) {
          qstate.syncClipboard = M.validateSyncClipboard(changes[SYNC_CLIPBOARD_STORAGE_KEY]?.newValue);
          if (qstate.open) render();
        }
        if (area === "local" && Object.prototype.hasOwnProperty.call(changes, MAP_OVERRIDE_STASH_KEY)) {
          qstate.mapStash = M.normalizeMapOverrideStash(changes[MAP_OVERRIDE_STASH_KEY]?.newValue);
          if (qstate.open) render();
        }
      });
    }
    void loadSyncClipboard();
    void loadMapOverrideStash();

    async function detectLiveWorldSwitches(force = false) {
      if (qstate.detectingStage) return catalogs.worldSwitches;
      qstate.detectingStage = true;
      try {
        let cached = null;
        if (root.chrome?.storage?.local?.get) {
          try {
            const got = await root.chrome.storage.local.get(WORLD_STAGE_STORAGE_KEY);
            cached = got?.[WORLD_STAGE_STORAGE_KEY] || null;
          } catch {}
        }
        if (cached && typeof cached === "object" && (cached.stage === null || Number.isInteger(cached.stage))) {
          catalogs.worldSwitches = {
            stage: cached.stage,
            mapRegions: cached.mapRegions || {},
            source: cached.source || "cache",
            bundleUrl: cached.bundleUrl || "",
            checkedAt: cached.checkedAt || 0,
          };
        }
        // Skip network check if checked within last 10 minutes unless forced
        const stale = !cached?.checkedAt || (Date.now() - cached.checkedAt > 10 * 60 * 1000);
        if (!force && !stale) return catalogs.worldSwitches;

        const siteBase = (root.AccountVault && root.AccountVault.SITE) || "https://playpq.com/";
        const htmlRes = await fetch(siteBase, { cache: "no-store", signal: AbortSignal.timeout(6000) });
        if (!htmlRes.ok) return catalogs.worldSwitches;
        const html = await htmlRes.text();
        const bundleMatch = html.match(/["']\/?(assets\/gameplay-[A-Za-z0-9_-]+\.js)["']/);
        if (!bundleMatch) return catalogs.worldSwitches;
        const bundleUrl = bundleMatch[1];

        let parsed = null;
        if (!force && cached && cached.bundleUrl === bundleUrl && (cached.stage === null || Number.isInteger(cached.stage))) {
          parsed = { stage: cached.stage, mapRegions: cached.mapRegions || {} };
        } else {
          const jsRes = await fetch(`${siteBase}${bundleUrl}`, { cache: "default", signal: AbortSignal.timeout(8000) });
          if (!jsRes.ok) return catalogs.worldSwitches;
          const jsText = await jsRes.text();
          parsed = M.parseWorldSwitchesFromBundle(jsText);
        }
        if (parsed) {
          catalogs.worldSwitches = {
            stage: parsed.stage,
            mapRegions: parsed.mapRegions || {},
            source: "live",
            bundleUrl,
            checkedAt: Date.now(),
          };
          if (root.chrome?.storage?.local?.set) {
            try { await root.chrome.storage.local.set({ [WORLD_STAGE_STORAGE_KEY]: catalogs.worldSwitches }); } catch {}
          }
          if (qstate.open) render();
        }
      } catch {
        // Offline or preview mode: keep cached/default stage silently
      } finally {
        qstate.detectingStage = false;
      }
      return catalogs.worldSwitches;
    }

    if (root.chrome?.storage?.onChanged) {
      root.chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && changes.pq_cat_meta_v1) {
          catalogs.loaded = false;
          catalogs.loading = null;
          void ensureCatalogs().then(() => {
            if (qstate.open) render();
          }).catch(() => {});
        }
      });
    }

    async function ensureCatalogs() {
      if (catalogs.loaded) return;
      if (catalogs.loading) return catalogs.loading;
      catalogs.loading = (async () => {
        const res = await root.chrome?.runtime?.sendMessage?.({
          type: "ro-vault:get-catalogs",
          keys: ["roCatalog", "mapDrops", "dropCatalog", "itemLabels", "monsterLabels", "monsterMeta", "skillLabels", "jobLabels", "homunLabels", "worldMeta"],
        }).catch(() => null);
        const data = res?.ok && res.catalogs ? res.catalogs : {};
        const maps = Array.isArray(data.roCatalog) ? data.roCatalog : [];
        const mapDrops = data.mapDrops && typeof data.mapDrops === "object" ? data.mapDrops : {};
        const dropCatalog = data.dropCatalog && typeof data.dropCatalog === "object" ? data.dropCatalog : null;
        const items = Array.isArray(data.itemLabels) ? data.itemLabels : [];
        const monstersObj = data.monsterLabels && typeof data.monsterLabels === "object" ? data.monsterLabels : {};
        const monsterMetaObj = data.monsterMeta && typeof data.monsterMeta === "object" ? data.monsterMeta : {};
        const skills = data.skillLabels && typeof data.skillLabels === "object" ? data.skillLabels : {};
        catalogs.jobLabels = data.jobLabels && typeof data.jobLabels === "object" ? data.jobLabels : {};
        catalogs.homunLabels = data.homunLabels && typeof data.homunLabels === "object" ? data.homunLabels : {};
        catalogs.worldMeta = data.worldMeta && typeof data.worldMeta === "object" ? data.worldMeta : null;
        if (Object.keys(catalogs.jobLabels).length && root.AccountVault?.setJobLabels) {
          root.AccountVault.setJobLabels(catalogs.jobLabels);
        }
        if (catalogs.worldMeta && M.setWorldMeta) {
          M.setWorldMeta(catalogs.worldMeta);
          if (catalogs.worldMeta.defaultSwitches && catalogs.worldSwitches.source === "default") {
            catalogs.worldSwitches = {
              stage: catalogs.worldMeta.defaultSwitches.stage,
              mapRegions: {},
              mapRegionsHashed: catalogs.worldMeta.defaultSwitches.mapRegionsHashed || {},
              source: "catalog",
              bundleUrl: "",
              checkedAt: Date.now(),
            };
          }
        }
        catalogs.maps = Array.isArray(maps) ? maps : [];
        catalogs.mapById = new Map(catalogs.maps.map((m) => [m.id, m]));
        catalogs.mapDrops = mapDrops && typeof mapDrops === "object" ? mapDrops : {};
        catalogs.dropCatalog = dropCatalog && typeof dropCatalog === "object" ? dropCatalog : null;
        catalogs.items = Array.isArray(items) ? items.slice() : [];
        catalogs.itemById = new Map(catalogs.items.map((it) => [it[0], { id: it[0], name: it[1], cat: it[2] }]));
        if (catalogs.dropCatalog?.items) {
          for (const [idStr, info] of Object.entries(catalogs.dropCatalog.items)) {
            const id = Number(idStr);
            if (!id || !Array.isArray(info)) continue;
            const sell = Number(info[2]) || 0;
            const weight = Number(info[3]) || 0;
            const existing = catalogs.itemById.get(id);
            if (existing) {
              existing.sell = sell;
              existing.weight = weight;
              existing.dropCat = String(info[1] || existing.cat || "etc");
            } else {
              const cat = String(info[1] || "etc");
              catalogs.items.push([id, String(info[0] || id), cat]);
              catalogs.itemById.set(id, { id, name: String(info[0] || id), cat, dropCat: cat, sell, weight });
            }
          }
        }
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
        // Fire-and-forget live world stage detection (updates from cache immediately, refreshes from playpq.com if bundle changed)
        void detectLiveWorldSwitches(false);
      })();
      return catalogs.loading;
    }

    function resolveActionOptions(baseList) {
      return baseList.map(([val, fallback, itemId]) => {
        if (!itemId) return [val, fallback];
        const entry = catalogs.itemById.get(itemId);
        const name = entry?.name || "";
        return [val, name && !/^#[0-9A-Z]{6,}$/.test(name) ? name : fallback];
      });
    }

    function itemName(id) {
      const entry = catalogs.itemById.get(Number(id));
      if (entry) return entry.name;
      const pet = M.petSupply(qstate.snapshot?.petMob, catalogs);
      return pet?.id === Number(id) ? pet.label : `#${id}`;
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

    const msgTimers = new Map();

    function scheduleMsgAutoClear(key, tone, clearFn) {
      const prev = msgTimers.get(key);
      if (prev) clearTimeout(prev);
      msgTimers.delete(key);
      if (tone === "ok" || tone === "warn") {
        const ms = tone === "warn" ? 4500 : 3000;
        msgTimers.set(key, setTimeout(() => {
          msgTimers.delete(key);
          clearFn();
        }, ms));
      }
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
      if (qstate.status) {
        scheduleMsgAutoClear("status", tone, () => setStatus("", ""));
      } else {
        scheduleMsgAutoClear("status", "", () => {});
      }
    }

    function characterJob(ch) {
      const live = root.AccountVault?.jobName?.(ch?.job);
      if (live) return live;
      return ch?.jobLabel || "";
    }

    function liveCharacters() {
      return (bridge.getLiveCharacters && bridge.getLiveCharacters()) || [];
    }

    async function loadCharacter(charId, charNameHint) {
      qstate.overrideSyncMode = "";
      qstate.editingProfile = "";
      qstate.profileChoices = new Map();
      qstate.profileTargets.clear();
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
        qstate.loot.mapId = normalized.lockMap || "";
        qstate.loot.query = "";
        if (!qstate.teamOps.teamName && bridge.getVaultTeams) {
          const vt = bridge.getVaultTeams();
          qstate.teamOps.teamName = vt?.viewTeam || vt?.teams?.[0] || "__ALL__";
        }
        if (qstate.lastSavedChange && String(qstate.lastSavedChange.charId) !== String(qstate.charId)) {
          qstate.lastSavedChange = null;
        }
        qstate.quickStat = { cmd: "", targets: {}, busy: false, msg: "", msgTone: "" };
        qstate.batchOpen = false;
        qstate.batchLog = "";
        qstate.clearOpen = false;
        qstate.clearLog = "";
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

    async function openForCharacter(character, opts = {}) {
      const chars = liveCharacters();
      let chosen = character;
      if (!chosen || !chosen.id) {
        chosen = bridge.getDefaultCharacter ? bridge.getDefaultCharacter() : chars[0];
      }
      qstate.open = true;
      qstate.teamOps.open = Boolean(opts.openTeamOps);
      qstate.teamOps.log = "";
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
        if (!window.confirm(`尚有 ${diff.dirtyCount} 項未套用的掛機設定修改，確定要返回帳號櫃嗎？`)) return;
      }
      qstate.open = false;
      qstate.batchOpen = false;
      qstate.clearOpen = false;
      qstate.teamOps.open = false;
      qstate.snapshot = null;
      qstate.baseConfig = null;
      qstate.draft = null;
      qstate.lastSavedChange = null;
      for (const timer of msgTimers.values()) clearTimeout(timer);
      msgTimers.clear();
      if (container) {
        container.hidden = true;
        container.replaceChildren();
      }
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
        return true;
      } catch (err) {
        setStatus(`${label}失敗：${err?.message || String(err)}`, "error");
      } finally {
        qstate.busy = false;
        render();
      }
    }

    async function detectRotationParty(charId) {
      return M.rotationPartySize(await bridge.readRotationParty(charId), charId);
    }

    const leaderRouteKey = "pq_leader_route_v1";
    let leaderRouteMemory = null;

    async function copyLeaderRotation() {
      try {
        const memory = M.copyLeaderRoute(qstate.snapshot, qstate.charName);
        await root.chrome?.storage?.session?.set({ [leaderRouteKey]: memory });
        leaderRouteMemory = memory;
        setStatus("已複製「" + memory.sourceName + "」已套用的輪替，共 " + memory.count + " 站。", "ok");
      } catch (err) { setStatus(err.message, "error"); }
    }

    async function pasteLeaderRotation() {
      const current = qstate.draft;
      try {
        const stored = await root.chrome?.storage?.session?.get(leaderRouteKey);
        const memory = stored?.[leaderRouteKey] || leaderRouteMemory;
        if (!memory) throw new Error("請先在原隊長複製輪替。");
        if (qstate.draft !== current || qstate.busy) return;
        if (M.diffConfigPaths(qstate.baseConfig, current).dirtyCount) throw new Error("請先儲存或還原目前修改。");
        if (memory.rotations.length > 1) return await applyChain(current, 0, memory);
        updateDraft(cfg => {
          cfg.mapRotation = M.clone(memory.rotations[0]);
          cfg.lockMap = cfg.mapRotation.maps[0].mapId;
          cfg.macros = cfg.macros.filter(m => !M.isHandoff(m));
          qstate.syncMode = "live";
          setStatus("已貼上「" + memory.sourceName + "」的 " + memory.count + " 站輪替，請確認後套用設定。", "ok");
        }, true);
      } catch (err) { setStatus(err.message, "error"); }
    }

    async function applyChain(draft, manualSize, transfer = null) {
      if (qstate.editingProfile) return setStatus("串接會啟用 01，請切回即時設定後操作。", "error");
      qstate.busy = true;
      render();
      let saved = 0;
      try {
        const charId = qstate.charId;
        const fresh = await bridge.readCharacter(charId, qstate.charName);
        if (charId !== qstate.charId) return;
        if (!fresh?.ok || !Array.isArray(fresh.profiles)) throw new Error("無法確認角色配置格位");
        const config = M.mergeConfigChanges(qstate.baseConfig, draft, fresh.config);
        config.mapRotation = M.clone(draft.mapRotation);
        const partySize = manualSize || await detectRotationParty(charId);
        if (charId !== qstate.charId) return;
        const plan = transfer ? M.leaderTransferPlan(transfer, fresh, partySize) : M.rotationPlan(config, fresh.profiles, partySize);
        if (!M.deepEqual(qstate.baseConfig.mapOverrides, draft.mapOverrides)) {
          const active = plan.commands.find(c => c.type === "profileSave" && c.name === qstate.snapshot.activeProfile);
          if (!active) throw new Error("請先儲存單圖覆寫再串接，以免遺失草稿。");
          active.config.mapOverrides = M.clone(draft.mapOverrides);
        }
        const waitText = partySize > 1 ? "隊伍 " + partySize + " 人，交接時等待 " + (partySize - 1) + " 位隊友同圖。" : "單人巡迴，不等待隊友。";
        const source = transfer ? "從「" + transfer.sourceName + "」複製 " + transfer.count + " 站到「" + qstate.charName + "」，保留各檔其他設定，並啟用 01。\n" : "";
        if (!window.confirm(source + waitText + "\n將以目前設定建立 " + plan.names.join(" → ") + " → 01 的循環。各段保留原有單圖覆寫，新檔沿用目前設定，起點為第一站。\n更新配置：" + (plan.overwritten.join("、") || "無") + "。其他配置保留。確定套用？")) return;
        for (const cmd of plan.commands) {
          setStatus((cmd.type === "profileSave" ? "寫入配置 " : "啟用配置 ") + cmd.name);
          const res = await bridge.sendCommand(charId, cmd);
          if (!res?.ok) throw new Error(res?.error || "配置寫入失敗");
          if (cmd.type === "profileSave") {
            saved++;
            await new Promise(resolve => setTimeout(resolve, 110));
          }
        }
        if (charId !== qstate.charId) return;
        await loadCharacter(charId, qstate.charName);
        if (qstate.snapshot) setStatus("已串接 " + saved + " 份配置並啟用 01。", "ok");
        return true;
      } catch (err) {
        setStatus("已寫入 " + saved + " 份。" + err.message, "error");
      } finally {
        qstate.busy = false;
        render();
      }
    }

    function saveMode(diff) {
      if (!diff.changedKeys.includes("mapOverrides")) return qstate.syncMode;
      if (qstate.overrideSyncMode) return qstate.overrideSyncMode;
      return ["numeric", "all"].includes(qstate.syncMode)
        ? M.recommendSyncMode(qstate.snapshot, diff)
        : qstate.syncMode;
    }

    function confirmMapSync(mode, hasOverrides) {
      return !hasOverrides || !["numeric", "all"].includes(mode) ||
        window.confirm("這次會把單圖覆寫同步到" + (mode === "numeric" ? "所有編號巡迴檔" : "全部配置檔") +
          "，可能覆蓋各檔原有的怪控和掉落規則。確定繼續？");
    }

    async function applyDraftChanges() {
      if (qstate.busy || !qstate.snapshot || !qstate.baseConfig || !qstate.draft) return;
      if (M.needsChain(qstate.draft)) return setStatus("請使用輪替產生器套用長路線或重複地圖。", "error");
      const diff = M.diffConfigPaths(qstate.baseConfig, qstate.draft);
      const mode = saveMode(diff);
      if (!confirmMapSync(mode, diff.changedKeys.includes("mapOverrides"))) return;
      const plan = M.buildSaveCommands(qstate.snapshot, qstate.baseConfig, qstate.draft, {
        syncMode: mode,
      });
      if (!plan.commands.length) return;

      qstate.busy = true;
      render();
      try {
        for (let i = 0; i < plan.commands.length; i += 1) {
          const cmd = plan.commands[i];
          setStatus(cmd.type === "updateConfig"
            ? `套用「${qstate.charName}」即時掛機設定…`
            : `同步覆寫配置檔「${cmd.name}」（${i}/${plan.commands.length - 1}）…`);
          const res = await bridge.sendCommand(qstate.charId, cmd);
          if (!res || !res.ok) throw new Error(res?.error || "寫入設定失敗");
          if (i < plan.commands.length - 1) await new Promise((r) => setTimeout(r, 110));
        }
        qstate.overrideSyncMode = "";
        const prevBase = M.clone(qstate.baseConfig);
        const prevDraft = M.clone(qstate.draft);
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
        qstate.lastSavedChange = {
          charId: qstate.charId,
          baseConfig: prevBase,
          editedConfig: prevDraft,
          diff: plan.diff,
        };
        const profNote = plan.syncedProfiles.length ? `，並已同步覆寫配置檔：${plan.syncedProfiles.join("、")}` : "";
        setStatus(`✓ 已套用 ${plan.diff.dirtyCount} 項修改${profNote}`, "ok");
        if (bridge.onToast) bridge.onToast(`「${qstate.charName}」設定已儲存${profNote}`);
      } catch (err) {
        setStatus(`儲存失敗：${err?.message || String(err)}`, "error");
      } finally {
        qstate.busy = false;
        render();
      }
    }

    async function runTeamOps(action) {
      if (qstate.teamOps.busy || !bridge.runTeamProfileOp) return;
      const tOps = qstate.teamOps;
      const profName = String(tOps.profileName || "").trim();
      if (action === "switchProfile" && !profName) {
        tOps.log = "請先選擇或輸入要切換的配置檔名稱（如 01、練功、掛王）。";
        render();
        return;
      }
      if (action === "deleteProfile" && !profName) {
        tOps.log = "請先選擇或輸入要刪除的配置檔名稱（如 01、練功、掛王）。";
        render();
        return;
      }
      if (action === "deleteProfile") {
        const scopeText = tOps.scope === "vaultTeam" ? "帳號櫃整隊（跨帳號）" : "目前帳號全角色";
        if (!window.confirm(`確定要從「${scopeText}」刪除配置檔「${profName}」？（沒有此配置檔的角色會自動略過）`)) return;
      }
      tOps.busy = true;
      tOps.log = action === "switchProfile"
        ? `正在執行全隊切換至「${profName}」…`
        : action === "deleteProfile"
          ? `正在執行全隊刪除「${profName}」…`
          : action === "startAll"
            ? "正在執行全隊開始掛機…"
            : action === "stopAll"
              ? "正在執行全隊停止掛機…"
              : "正在執行全隊存當前配置…";
      render();
      try {
        const res = await bridge.runTeamProfileOp({
          scope: tOps.scope,
          teamName: tOps.teamName,
          action,
          profileName: profName,
          onProgress: (msg) => {
            tOps.log = msg;
            const logEl = container?.querySelector("#qc-team-ops-log");
            if (logEl) logEl.textContent = msg;
          },
        });
        const lines = Array.isArray(res?.results) ? res.results.join(" · ") : "";
        tOps.log = `✓ ${res?.summary || "完成"}${lines ? `：${lines}` : ""}`;
        if (bridge.onToast) bridge.onToast(res?.summary || "全隊操作完成");
        if (qstate.charId && ["switchProfile", "deleteProfile", "startAll", "stopAll"].includes(action)) {
          await loadCharacter(qstate.charId, qstate.charName);
        }
      } catch (err) {
        tOps.log = `✕ ${err?.message || String(err)}`;
      } finally {
        tOps.busy = false;
        render();
      }
    }

    function getActiveDeltaChange() {
      if (qstate.baseConfig && qstate.draft) {
        const liveDiff = M.diffConfigPaths(qstate.baseConfig, qstate.draft);
        if (liveDiff.dirtyCount > 0) {
          return {
            kind: "unsaved",
            baseConfig: qstate.baseConfig,
            editedConfig: qstate.draft,
            diff: liveDiff,
          };
        }
      }
      if (qstate.lastSavedChange && String(qstate.lastSavedChange.charId) === String(qstate.charId)) {
        return { kind: "saved", ...qstate.lastSavedChange };
      }
      return null;
    }

    async function loadProfileChoices() {
      const choices = qstate.profileChoices;
      const clip = qstate.batchMode === "clipboard";
      if (qstate.batchSyncMode !== "named" || (clip && qstate.syncClipboard?.mode === "follower")) return;
      const selected = clip ? qstate.clipChars : qstate.batchChars;
      for (const char of liveCharacters()) {
        const id = String(char.id);
        if (choices !== qstate.profileChoices || qstate.batchSyncMode !== "named" || !qstate.batchOpen) return;
        if ((!clip && id === String(qstate.charId)) || !selected.has(id) || choices.has(id)) continue;
        choices.set(id, null);
        try {
          const snap = await bridge.readCharacter(id, char.name);
          if (choices !== qstate.profileChoices) return;
          if (!snap?.ok || !Array.isArray(snap.profiles)) throw new Error("讀取失敗");
          const names = snap.profiles.filter(p => p?.name && p.config).map(p => p.name);
          choices.set(id, { names, active: snap.activeProfile });
          if (!names.includes(qstate.profileTargets.get(id))) qstate.profileTargets.delete(id);
        } catch {
          if (choices !== qstate.profileChoices) return;
          choices.set(id, { names: [], error: true });
          qstate.profileTargets.delete(id);
        }
        render();
      }
    }

    function openBatchPanel(preferredMode = "") {
      if (M.needsChain(qstate.draft)) return setStatus("多配置巡迴請使用「套用設定」逐一寫入角色。", "error");
      const allChars = liveCharacters();
      const others = allChars.filter((c) => String(c.id) !== String(qstate.charId));
      qstate.batchOpen = true;
      qstate.clearOpen = false;
      qstate.teamOps.open = false;
      qstate.batchLog = "";
      if (qstate.batchChars.size === 0) {
        others.forEach((c) => qstate.batchChars.add(String(c.id)));
      }
      // Refresh clipboard target checkboxes to current account characters (default all, including self)
      const curIds = new Set(allChars.map((c) => String(c.id)));
      const validClip = [...qstate.clipChars].filter((id) => curIds.has(id));
      qstate.clipChars = new Set(validClip.length ? validClip : [...curIds]);

      const delta = getActiveDeltaChange();
      const acct = bridge.getCurrentAccount ? bridge.getCurrentAccount() : { id: "", name: "" };
      const clip = qstate.syncClipboard;
      const clipFromOtherAccount = Boolean(
        clip
        && ((clip.sourceAccountId && acct.id && clip.sourceAccountId !== acct.id)
          || (clip.sourceAccountName && acct.name && clip.sourceAccountName !== acct.name))
      );

      if (preferredMode) {
        qstate.batchMode = preferredMode;
      } else if (clip && (!delta || clipFromOtherAccount || others.length === 0)) {
        qstate.batchMode = "clipboard";
      } else {
        qstate.batchMode = delta ? "delta" : "preset";
      }
      if (delta && delta.diff?.changedSections?.length) {
        qstate.batchSections = new Set(delta.diff.changedSections);
      }
      render();
      void loadProfileChoices();
      const bodyEl = container?.querySelector(".qc-body");
      if (bodyEl) bodyEl.scrollTop = 0;
    }

    async function rememberCurrentSyncForCrossAccount() {
      if (M.needsChain(qstate.draft)) return setStatus("多配置巡迴請使用「套用設定」逐一寫入角色。", "error");
      if (!qstate.draft) return;
      const mode = qstate.batchMode || "delta";
      const acct = bridge.getCurrentAccount ? bridge.getCurrentAccount() : { id: "", name: "" };
      const mapNameOnly = (mid) => catalogs.mapById.get(mid)?.name || mid;
      let payload = null;
      if (mode === "delta") {
        const delta = getActiveDeltaChange();
        if (!delta) {
          qstate.batchLog = "目前沒有可記憶的修改差異，請先修改設定，或切到「常用組合／自訂區塊」記憶。";
          render();
          return;
        }
        const badges = M.describeConfigDiff(delta.baseConfig, delta.editedConfig, { mapLabel: mapNameOnly });
        payload = M.buildSyncClipboardPayload({
          mode: "delta",
          sourceAccountId: acct.id,
          sourceAccountName: acct.name,
          sourceCharName: qstate.charName,
          label: `剛改的差異（${badges.length} 項）`,
          changeBadges: badges,
          baseConfig: delta.baseConfig,
          editedConfig: delta.editedConfig,
        });
      } else if (mode === "preset") {
        const sectionIds = M.getSyncPresetSections(qstate.batchPreset, qstate.tab);
        const tabLabel = M.TAB_SECTION_MAP?.[qstate.tab]?.label || "目前頁籤";
        const activePreset = (M.SYNC_PRESETS || []).find((p) => p.id === qstate.batchPreset);
        const label = activePreset?.id === "current_tab" ? `目前分頁：${tabLabel}` : (activePreset?.label || "常用組合");
        payload = M.buildSyncClipboardPayload({
          mode: "sections",
          sourceAccountId: acct.id,
          sourceAccountName: acct.name,
          sourceCharName: qstate.charName,
          label,
          sectionIds,
          sourceConfig: qstate.draft,
        });
      } else if (mode === "custom") {
        const sectionIds = [...qstate.batchSections];
        if (!sectionIds.length) {
          qstate.batchLog = "請先勾選至少 1 個要記憶的自訂子區塊。";
          render();
          return;
        }
        payload = M.buildSyncClipboardPayload({
          mode: "sections",
          sourceAccountId: acct.id,
          sourceAccountName: acct.name,
          sourceCharName: qstate.charName,
          label: `自訂 ${sectionIds.length} 個區塊`,
          sectionIds,
          sourceConfig: qstate.draft,
        });
      }
      if (!payload) {
        qstate.batchLog = "找不到可記憶的設定內容。";
        render();
        return;
      }
      if (await persistSyncClipboard(payload) === false) return;
      qstate.batchLog = `✓ 已記住「${payload.label}」— 換帳號後打開「⇄ 同步 → 📌 跨帳號」即可一鍵套用！`;
      if (bridge.onToast) bridge.onToast(`已記住跨帳號設定：${payload.label}`);
      render();
    }

    async function runClipboardApply() {
      if (qstate.batchBusy || !qstate.syncClipboard) return;
      const memory = qstate.syncClipboard;
      const follower = memory.mode === "follower";
      const accountId = bridge.getCurrentAccount?.()?.id;
      const allChars = liveCharacters();
      const targetIds = [...qstate.clipChars].filter((id) => allChars.some((c) => String(c.id) === String(id)));
      if (!targetIds.length) {
        qstate.batchLog = "請先勾選至少 1 隻目標角色。";
        render();
        return;
      }

      const separateFile = !follower && qstate.batchSyncMode === "named" &&
        qstate.profileTargets.get(String(qstate.charId)) !== qstate.editingProfile;
      if (!separateFile && qstate.editingProfile && targetIds.some(id => String(id) === String(qstate.charId))) {
        qstate.batchLog = "套用記憶到本角前，請切回即時設定。";
        return render();
      }
      qstate.batchBusy = true;
      qstate.batchLog = `正在套用已記憶設定至 ${targetIds.length} 隻角色…`;
      render();
      try {
        const entries = [];
        for (const cid of targetIds) {
          const ch = allChars.find((c) => String(c.id) === String(cid));
          const cname = ch?.name || cid;
          if (!follower && qstate.batchSyncMode !== "named" && String(cid) === String(qstate.charId) && qstate.snapshot) {
            entries.push({ charId: String(cid), charName: cname, snapshot: qstate.snapshot });
          } else {
            qstate.batchLog = `讀取「${cname}」設定中…`;
            render();
            const snap = await bridge.readCharacter(String(cid), cname);
            entries.push({ charId: String(cid), charName: cname, snapshot: snap?.ok ? snap : null });
          }
        }
        if (!follower && !confirmMapSync(qstate.batchSyncMode, memory.mode === "delta"
          ? !M.deepEqual(memory.baseConfig.mapOverrides, memory.editedConfig.mapOverrides)
          : M.expandSectionIds(memory.sectionIds).includes("map.overrides"))) return;
        const plans = M.buildClipboardApplyPlan(memory, entries.map(e => ({ ...e, accountId, profileName: qstate.profileTargets.get(e.charId) })), qstate.batchSyncMode);
        if (follower && plans.some(p => p.commands.length)) {
          const preview = plans.map(p => p.charName + "：" + (p.skippedReason ||
            "覆寫 " + (p.overwritten.join("、") || "無"))).join("\n");
          if (!window.confirm("建立隊員配置 " + memory.segments.map(s => s.name).join(" → ") +
            " → 01，關閉自身輪替並啟用 01。保留各檔其他設定，新檔沿用隊員即時設定。\n" + preview)) {
            qstate.batchLog = "已取消，未寫入。";
            return;
          }
        }
        const results = [];
        for (const plan of plans) {
          if (plan.skippedReason || !plan.commands.length) {
            results.push(`— ${plan.charName}（${plan.skippedReason || "無變更"}）`);
            continue;
          }
          qstate.batchLog = `套用至「${plan.charName}」中…`;
          render();
          let ok = true;
          let errMsg = "";
          for (let i = 0; i < plan.commands.length; i += 1) {
            const cmd = plan.commands[i];
            if (follower && bridge.getCurrentAccount?.()?.id !== accountId) throw new Error("帳號已切換，停止寫入");
            const r = await bridge.sendCommand(plan.charId, cmd);
            if (!r || !r.ok) { ok = false; errMsg = r?.error || "寫入失敗"; break; }
            if (i < plan.commands.length - 1) await new Promise((res) => setTimeout(res, 110));
          }
          if (ok) {
            results.push(`✓ ${plan.charName}${plan.commands[0]?.type === "profileSave" && !plan.overwritten ? " → " + plan.commands[0].name : ""}`);
            if (String(plan.charId) === String(qstate.charId) && qstate.snapshot) {
              if (follower) {
                const saved = plan.commands.filter(c => c.type === "profileSave");
                qstate.snapshot = { ...qstate.snapshot, activeProfile: "01", config: M.clone(saved[0].config),
                  profiles: [...entries.find(e => e.charId === plan.charId).snapshot.profiles.filter(p =>
                    !saved.some(c => c.name === p.name)), ...saved.map(({ name, config }) => ({ name, config }))] };
                qstate.baseConfig = M.ensureDraftShape(saved[0].config);
                qstate.draft = M.clone(qstate.baseConfig);
                qstate.lastSavedChange = null;
                continue;
              }
              if (qstate.batchSyncMode === "named") {
                const saved = plan.commands[0];
                qstate.snapshot.profiles = qstate.snapshot.profiles.map(p => p.name === saved.name ? { ...p, config: saved.config } : p);
                continue;
              }
              const updatedLive = plan.commands[0]?.config;
              if (updatedLive) {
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
              }
            }
          } else {
            results.push(`✕ ${plan.charName}（${errMsg}）`);
          }
        }
        qstate.batchLog = `${results.join(" · ")}（記憶仍保留，可繼續切其他帳號套用）`;
        if (bridge.onToast) bridge.onToast(`跨帳號套用完成（${targetIds.length} 隻）`);
      } catch (err) {
        qstate.batchLog = `套用失敗：${err?.message || String(err)}`;
      } finally {
        qstate.batchBusy = false;
        render();
      }
    }

    async function runBatchSync() {
      if (M.needsChain(qstate.draft)) return setStatus("多配置巡迴請使用「套用設定」逐一寫入角色。", "error");
      if (qstate.batchBusy || !qstate.draft) return;
      const targetIds = liveCharacters().map(c => String(c.id)).filter(id => id !== String(qstate.charId) && qstate.batchChars.has(id));
      if (!targetIds.length) { qstate.batchLog = "請先勾選至少 1 隻目標角色。"; render(); return; }

      const mode = qstate.batchMode || "delta";
      const delta = mode === "delta" ? getActiveDeltaChange() : null;
      let sectionIds = [];
      if (mode === "delta") {
        if (!delta) {
          qstate.batchLog = "目前沒有偵測到最近修改，請先調整設定，或切換到「常用組合」。";
          render();
          return;
        }
      } else if (mode === "preset") {
        sectionIds = M.getSyncPresetSections(qstate.batchPreset, qstate.tab);
        if (!sectionIds.length) { qstate.batchLog = "請先選擇一個同步組合。"; render(); return; }
      } else {
        sectionIds = [...qstate.batchSections];
        if (!sectionIds.length) { qstate.batchLog = "請先勾選至少 1 個要同步的子區塊。"; render(); return; }
      }

      const includesOverrides = delta ? delta.diff.changedKeys.includes("mapOverrides")
        : M.expandSectionIds(sectionIds).includes("map.overrides");
      if (!confirmMapSync(qstate.batchSyncMode, includesOverrides)) return;
      qstate.batchBusy = true;
      qstate.batchLog = `正在準備同步至 ${targetIds.length} 隻角色…`;
      render();
      try {
        const results = [];
        // In delta mode with unsaved changes, optionally apply to current character first!
        if (mode === "delta" && delta.kind === "unsaved" && qstate.batchSyncMode !== "named" && !qstate.editingProfile && qstate.batchApplySelf && qstate.snapshot) {
          qstate.batchLog = `套用目前角色「${qstate.charName}」設定中…`;
          render();
          if (!confirmMapSync(saveMode(delta.diff), includesOverrides)) return;
          const selfPlan = M.buildSaveCommands(qstate.snapshot, qstate.baseConfig, qstate.draft, {
            syncMode: saveMode(delta.diff),
          });
          let selfOk = true;
          let selfErr = "";
          for (let i = 0; i < selfPlan.commands.length; i += 1) {
            const cmd = selfPlan.commands[i];
            const r = await bridge.sendCommand(qstate.charId, cmd);
            if (!r || !r.ok) { selfOk = false; selfErr = r?.error || "寫入失敗"; break; }
            if (i < selfPlan.commands.length - 1) await new Promise((res) => setTimeout(res, 110));
          }
          if (selfOk && selfPlan.commands.length) {
            const prevBase = M.clone(qstate.baseConfig);
            const prevDraft = M.clone(qstate.draft);
            const updatedLive = selfPlan.commands[0].config;
            qstate.snapshot = {
              ...qstate.snapshot,
              config: M.clone(updatedLive),
              profiles: (qstate.snapshot.profiles || []).map((p) => {
                const saved = selfPlan.commands.find((c) => c.type === "profileSave" && c.name === p.name);
                return saved ? { ...p, config: M.clone(saved.config) } : p;
              }),
            };
            const normalized = M.ensureDraftShape(updatedLive);
            qstate.baseConfig = M.clone(normalized);
            qstate.draft = M.clone(normalized);
            qstate.lastSavedChange = {
              charId: qstate.charId,
              baseConfig: prevBase,
              editedConfig: prevDraft,
              diff: selfPlan.diff,
            };
            results.push(`✓ ${qstate.charName}（本角）`);
          } else if (!selfOk) {
            results.push(`✕ ${qstate.charName}（${selfErr}）`);
          }
        }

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
        for (const entry of entries) entry.profileName = qstate.profileTargets.get(entry.charId);
        const plans = mode === "delta"
          ? M.buildDeltaBatchSyncPlan(delta.baseConfig, delta.editedConfig, entries, qstate.batchSyncMode)
          : M.buildBatchSyncPlan(qstate.draft, entries, sectionIds, qstate.batchSyncMode);
        for (const plan of plans) {
          if (plan.skippedReason || !plan.commands.length) {
            results.push(`✕ ${plan.charName}（${plan.skippedReason || "無變更"}）`);
            continue;
          }
          let ok = true;
          let errMsg = "";
          for (let i = 0; i < plan.commands.length; i += 1) {
            const cmd = plan.commands[i];
            const r = await bridge.sendCommand(plan.charId, cmd);
            if (!r || !r.ok) { ok = false; errMsg = r?.error || "寫入失敗"; break; }
            if (i < plan.commands.length - 1) await new Promise((res) => setTimeout(res, 110));
          }
          if (ok) results.push(`✓ ${plan.charName}${plan.commands[0]?.type === "profileSave" && !plan.overwritten ? " → " + plan.commands[0].name : ""}`);
          else results.push(`✕ ${plan.charName}（${errMsg}）`);
        }
        qstate.batchLog = results.join(" · ");
        const toastLabel = mode === "delta" ? "變更同步完成" : "多角色同步完成";
        if (bridge.onToast) bridge.onToast(`${toastLabel}（${targetIds.length} 隻）`);
      } catch (err) {
        qstate.batchLog = `同步失敗：${err?.message || String(err)}`;
      } finally {
        qstate.batchBusy = false;
        render();
      }
    }

    function openClearPanel() {
      qstate.clearOpen = true;
      qstate.batchOpen = false;
      qstate.teamOps.open = false;
      qstate.clearLog = "";
      qstate.clearSyncMode = M.recommendSyncMode(qstate.snapshot, { changedKeys: ["mapOverrides"] });
      if (qstate.clearChars.size === 0) {
        liveCharacters().forEach((c) => qstate.clearChars.add(String(c.id)));
      }
      render();
      const bodyEl = container?.querySelector(".qc-body");
      if (bodyEl) bodyEl.scrollTop = 0;
    }

    function applyClearToDraftOnly() {
      if (qstate.clearBusy || !qstate.draft) return;
      const sectionIds = [...qstate.clearSections];
      if (!sectionIds.length) {
        qstate.clearLog = "請先勾選至少 1 個要清空的區塊。";
        render();
        return;
      }
      const next = M.clearConfigSections(qstate.draft, sectionIds);
      qstate.draft = M.ensureDraftShape(next);
      const names = sectionIds
        .map((id) => M.CLEAR_SECTIONS.find((s) => s.id === id)?.label || id)
        .join("、");
      qstate.clearLog = qstate.editingProfile ? "已清空配置草稿中的所選區塊，請按儲存配置。" : `已於草稿清空：${names}（請檢視下方「套用設定」按鈕送出，或按「還原」取消）。`;
      render();
    }

    async function runClearSections() {
      if (qstate.editingProfile) return applyClearToDraftOnly();
      if (qstate.clearBusy || !qstate.draft) return;
      const sectionIds = [...qstate.clearSections];
      if (!sectionIds.length) {
        qstate.clearLog = "請先勾選至少 1 個要清空的區塊。";
        render();
        return;
      }
      const allChars = liveCharacters();
      const isBatch = qstate.clearScope === "batch" && allChars.length > 1;
      const targetIds = isBatch
        ? [...qstate.clearChars].filter((id) => allChars.some((c) => String(c.id) === String(id)))
        : [String(qstate.charId)];
      if (!targetIds.length) {
        qstate.clearLog = "請先勾選至少 1 隻目標角色。";
        render();
        return;
      }

      const secNames = sectionIds
        .map((id) => M.CLEAR_SECTIONS.find((s) => s.id === id)?.label || id)
        .join("、");
      const targetNames = targetIds
        .map((cid) => allChars.find((c) => String(c.id) === String(cid))?.name || cid)
        .join("、");
      const modeMap = {
        live: "僅即時設定",
        active: "即時 + 目前配置檔",
        numeric: "即時 + 巡迴檔 (01~10)",
        all: "即時 + 全部配置檔",
      };
      const syncMode = isBatch ? qstate.clearSyncMode : (qstate.clearSyncMode || qstate.syncMode || "live");
      const okConfirm = window.confirm(
        `確定要清空以下區塊並立即寫入伺服器？\n\n`
        + `• 清空區塊（${sectionIds.length}）：${secNames}\n`
        + `• 目標角色（${targetIds.length}）：${targetNames}\n`
        + `• 寫入範圍：${modeMap[syncMode] || syncMode}\n\n`
        + `此動作不會影響未勾選的其他區塊。`
      );
      if (!okConfirm) return;

      qstate.clearBusy = true;
      qstate.clearLog = `正在準備清空 ${targetIds.length} 隻角色…`;
      render();
      try {
        const entries = [];
        for (const cid of targetIds) {
          const ch = allChars.find((c) => String(c.id) === String(cid));
          const cname = ch?.name || cid;
          if (String(cid) === String(qstate.charId) && qstate.snapshot) {
            entries.push({ charId: String(cid), charName: cname, snapshot: qstate.snapshot });
          } else {
            qstate.clearLog = `讀取「${cname}」設定中…`;
            render();
            const snap = await bridge.readCharacter(String(cid), cname);
            entries.push({ charId: String(cid), charName: cname, snapshot: snap?.ok ? snap : null });
          }
        }
        const plans = M.buildBatchClearPlan(entries, sectionIds, syncMode);
        const results = [];
        let clearedSelf = false;
        for (const plan of plans) {
          if (plan.skippedReason || !plan.commands.length) {
            results.push(`— ${plan.charName}（${plan.skippedReason || "無變更"}）`);
            continue;
          }
          qstate.clearLog = `正在清空「${plan.charName}」…`;
          render();
          let ok = true;
          let errMsg = "";
          for (let i = 0; i < plan.commands.length; i += 1) {
            const cmd = plan.commands[i];
            const r = await bridge.sendCommand(plan.charId, cmd);
            if (!r || !r.ok) { ok = false; errMsg = r?.error || "寫入失敗"; break; }
            if (i < plan.commands.length - 1) await new Promise((res) => setTimeout(res, 100));
          }
          if (ok) {
            results.push(`✓ ${plan.charName}${plan.syncedProfiles?.length ? `(+${plan.syncedProfiles.length}檔)` : ""}`);
            if (String(plan.charId) === String(qstate.charId)) {
              clearedSelf = true;
              const updatedLive = plan.clearedLiveConfig;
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
            }
          } else {
            results.push(`✕ ${plan.charName}（${errMsg}）`);
          }
        }
        qstate.clearLog = results.join(" · ");
        if (clearedSelf) setStatus(`已清空所選 ${sectionIds.length} 個區塊`, "ok");
        if (bridge.onToast) bridge.onToast(`已清空區塊（${targetIds.length} 隻）`);
      } catch (err) {
        qstate.clearLog = `清空失敗：${err?.message || String(err)}`;
      } finally {
        qstate.clearBusy = false;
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

    // 1-line Smart Combobox builders (zero chip clouds outside the popup!)
    function buildSmartMapPicker(currentMapId, onPick, extraOpts = {}) {
      if (!S) return el("span", { class: "qc-hint" }, [mapLabel(currentMapId)]);
      const options = S.buildMapOptions({
        catalogs,
        snapshot: qstate.snapshot,
        draft: qstate.draft,
        recentIds: S.loadRecent("map"),
        worldSwitches: catalogs.worldSwitches,
        includeClosed: Boolean(qstate.showClosedMaps),
      });
      return S.createSmartCombobox(el, {
        options,
        value: currentMapId || "",
        placeholder: "輸入地圖名、代碼或怪物名（如 古城、gl_knt02）…",
        emptyLabel: extraOpts.emptyLabel || "選擇地圖…",
        filters: [
          { id: "all", label: qstate.showClosedMaps ? "全部" : "已開放" },
          { id: "rec", label: "★ 推薦" },
          { id: "mvp", label: "MVP" },
          { id: "boss", label: "Boss" },
        ],
        defaultFilter: extraOpts.defaultFilter || "all",
        maxShown: 45,
        compact: true,
        ...extraOpts,
        onSelect: (val, opt) => { if (val) S.recordRecent("map", val); onPick(val, opt); },
      });
    }

    function buildSmartSkillPicker(currentSkillId, onPick, extraOpts = {}) {
      if (!S) return el("span", { class: "qc-hint" }, [skillName(currentSkillId)]);
      const baseOpts = S.buildSkillOptions({ catalogs, snapshot: qstate.snapshot, draft: qstate.draft, recentIds: S.loadRecent("skill") });
      const options = extraOpts.allowEmpty
        ? [{ value: "", label: extraOpts.emptyLabel || "無", subtitle: "不設定", recommended: false, recScore: 999, tags: ["learned", "all"], searchFields: ["none", "無"] }, ...baseOpts]
        : baseOpts;
      const learnedActive = baseOpts.filter((o) => o.tags?.includes("learned"));
      const hasLearnedActive = learnedActive.length > 0;
      const sourceForCats = hasLearnedActive ? learnedActive : baseOpts.filter((o) => o.category !== "passive");
      const presentCats = new Set(sourceForCats.map((o) => o.category).filter(Boolean));
      const catFilters = (S.SKILL_CATEGORIES || [])
        .filter((c) => c.id !== "passive" && presentCats.has(c.id))
        .map((c) => ({ id: `cat:${c.id}`, label: c.label }));
      const filters = [
        ...(hasLearnedActive ? [{ id: "learned", label: "已學主動" }] : []),
        ...catFilters,
        { id: "all", label: "全部" },
      ];
      const resolvedDefault = extraOpts.defaultFilter || (hasLearnedActive ? "learned" : "all");
      return S.createSmartCombobox(el, {
        options,
        value: currentSkillId || "",
        placeholder: "輸入技能名稱、代碼或類型（如 獨奏、合奏、領域、附加）…",
        emptyLabel: extraOpts.emptyLabel || "選擇技能…",
        filters,
        defaultFilter: resolvedDefault,
        groupByCategory: true,
        maxShown: 400,
        compact: true,
        ...extraOpts,
        onSelect: (val, opt) => { if (val) S.recordRecent("skill", val); onPick(val, opt); },
      });
    }

    function buildSmartItemSinglePicker(currentItemId, mode, onPick, extraOpts = {}) {
      if (!S) return el("span", { class: "qc-hint" }, [itemName(currentItemId)]);
      const recs = S.recommendItemsForContext({ mode: mode || "general", catalogs, snapshot: qstate.snapshot, recentIds: S.loadRecent("item") });
      const recMap = new Map(recs.map((r) => [r.id, r]));
      const allowedCats = extraOpts.filterCats ? new Set(extraOpts.filterCats) : null;
      const predicate = typeof extraOpts.predicate === "function" ? extraOpts.predicate : null;
      const bagQtyById = new Map();
      for (const it of (qstate.snapshot?.inventory || [])) {
        if (it?.itemId) bagQtyById.set(Number(it.itemId), (bagQtyById.get(Number(it.itemId)) || 0) + (Number(it.qty) || 1));
      }
      const options = [];
      for (const [id, name, cat] of catalogs.items) {
        if (allowedCats && !allowedCats.has(cat)) continue;
        if (predicate && !predicate(id, name, cat)) continue;
        const rec = recMap.get(id);
        const qty = rec?.qty ?? bagQtyById.get(id) ?? 0;
        const isQuiver = Boolean(M.QUIVER_TO_ARROW?.[id]);
        const isPotion = ["hp", "sp", "hpsp", "buff"].includes(cat) || (id >= 501 && id <= 506) || id === 547 || id === 645 || id === 656 || id === 657;
        const isWingGem = [601, 602, 611, 715, 716, 717].includes(id);
        options.push({
          value: String(id),
          label: name,
          subtitle: `#${id}${qty ? ` · 背包×${qty}` : ""}`,
          badge: isQuiver ? "箭筒" : cat === "ammo" ? "箭矢" : cat === "card" ? "卡" : "",
          reason: rec ? rec.reason : "",
          recommended: Boolean(rec),
          recScore: rec ? rec.score : (isQuiver || isWingGem ? 10 : 0),
          tags: [rec ? "rec" : "", qty ? "bag" : "", isPotion ? "potion" : "", isWingGem ? "winggem" : "", isQuiver ? "quiver" : "", cat === "ammo" ? "ammo" : "", "all"].filter(Boolean),
          searchFields: [String(id)],
        });
      }
      options.sort((a, b) => (b.recScore - a.recScore) || Number(a.value) - Number(b.value));
      return S.createSmartCombobox(el, {
        options,
        value: currentItemId ? String(currentItemId) : "",
        placeholder: "輸入道具名稱或 ID 搜尋…",
        emptyLabel: extraOpts.emptyLabel || "+ 搜尋加入道具…",
        filters: [
          { id: "all", label: "全部" },
          { id: "rec", label: "★ 推薦" },
          { id: "bag", label: "背包持有" },
        ],
        defaultFilter: "all",
        maxShown: 45,
        compact: true,
        ...extraOpts,
        onSelect: (val, opt) => { if (val) S.recordRecent("item", Number(val)); onPick(Number(val), opt); },
      });
    }

    function buildSmartTeammatePicker(activeNames, onToggle, emptyLabel) {
      if (!S) return null;
      const vaultNames = bridge.getVaultCharacterNames ? bridge.getVaultCharacterNames() : [];
      const opts = S.buildTeammateOptions({ liveChars: liveCharacters(), vaultNames, selfName: qstate.charName, activeNames });
      return S.createSmartCombobox(el, {
        options: opts,
        value: "",
        placeholder: "搜尋或直接輸入隊友角色名…",
        emptyLabel: emptyLabel || "+ 選擇或輸入隊友…",
        actionLabel: "+ 加",
        activeSet: new Set(activeNames || []),
        allowFreeText: true,
        compact: true,
        onSelect: (nm) => { if (nm) onToggle(String(nm).trim()); },
      });
    }

    function buildSelectedItemPills(list, onRemove) {
      if (!list.length) return null;
      return el("div", { class: "qc-sel-pills" }, list.map((id) => el("span", { class: "qc-sel-pill" }, [
        itemName(id),
        el("button", { class: "qc-chip-x", type: "button", title: "移除", onClick: () => onRemove(id) }, ["×"]),
      ])));
    }

    function buildSelectedMonsterPills(list, onRemove) {
      if (!list.length) return null;
      return el("div", { class: "qc-sel-pills" }, list.map((id) => el("span", { class: "qc-sel-pill" }, [
        monsterName(id),
        el("button", { class: "qc-chip-x", type: "button", title: "移除", onClick: () => onRemove(id) }, ["×"]),
      ])));
    }

    function buildMonsterListPicker(activeIds, onToggle, emptyLabel) {
      const opts = S ? S.buildMonsterOptions({ catalogs, draft: qstate.draft, recentIds: S.loadRecent("monster") }) : [];
      return [
        buildSelectedMonsterPills(activeIds, onToggle),
        S ? S.createSmartCombobox(el, {
          options: opts,
          value: "",
          placeholder: "搜尋怪物名稱或 ID…",
          emptyLabel: emptyLabel || "+ 搜尋加入怪物…",
          actionLabel: "+ 加",
          activeSet: new Set(activeIds.map(String)),
          compact: true,
          onSelect: (midStr) => { const mid = Number(midStr); if (mid) { S.recordRecent("monster", mid); onToggle(mid); } },
        }) : null,
      ].filter(Boolean);
    }

    // ========================================================================
    // Topbar & Team Ops Drawer (全隊存當前 / 全隊切換)
    // ========================================================================
    function mayLeaveDraft() {
      return !qstate.draft || !qstate.baseConfig || !M.diffConfigPaths(qstate.baseConfig, qstate.draft).dirtyCount ||
        window.confirm("尚有未儲存的修改，確定放棄並切換嗎？");
    }

    function selectProfileDraft(name) {
      if (!mayLeaveDraft()) return render();
      const raw = name ? qstate.snapshot.profiles.find(p => p.name === name)?.config : qstate.snapshot.config;
      if (!raw || typeof raw !== "object") {
        setStatus("讀不到配置內容，請重新整理。", "error");
        return render();
      }
      qstate.overrideSyncMode = "";
      qstate.editingProfile = name;
      qstate.baseConfig = M.ensureDraftShape(raw);
      qstate.draft = M.clone(qstate.baseConfig);
      qstate.mc.mapId = qstate.loot.mapId = qstate.draft.lockMap || "";
      qstate.mc.query = qstate.loot.query = "";
      qstate.batchOpen = qstate.clearOpen = qstate.teamOps.open = false;
      qstate.openDetails = {};
      qstate.lastSavedChange = null;
      qstate.status = "";
      render();
    }

    async function saveProfileDraft() {
      if (qstate.busy || !qstate.editingProfile) return;
      const name = qstate.editingProfile;
      const edited = M.clone(qstate.draft);
      const cmd = M.profileDraftCommand(qstate.snapshot, name, qstate.baseConfig, edited);
      container.inert = true;
      try {
        await runInstantCommand(cmd, "儲存配置「" + name + "」", () => {
          const target = qstate.snapshot.profiles.find(p => p.name === name);
          target.config = cmd.config;
          qstate.lastSavedChange = {
            charId: qstate.charId, baseConfig: qstate.baseConfig, editedConfig: M.clone(edited),
            diff: M.diffConfigPaths(qstate.baseConfig, edited),
          };
          qstate.baseConfig = edited;
        });
      } finally { container.inert = false; }
    }

    function buildTopBar() {
      const chars = liveCharacters();
      const charSelect = el("select", {
        class: "qc-char-select",
        "aria-label": "選擇角色",
        disabled: qstate.busy || qstate.loadingChar,
        onChange: (e) => {
          if (!mayLeaveDraft()) return render();
          const id = e.target.value;
          const ch = chars.find((c) => String(c.id) === String(id));
          loadCharacter(id, ch?.name || "");
        },
      });
      chars.forEach((ch) => {
        const prefix = ch.running ? "● " : "○ ";
        const job = characterJob(ch);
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
      }, [qstate.running ? "⏹ 停" : "▶ 掛"]);

      const reloadBtn = el("button", {
        class: "icon-btn live-refresh",
        type: "button",
        title: "重新讀取伺服器設定",
        disabled: qstate.busy || qstate.loadingChar,
        onClick: () => { if (mayLeaveDraft()) loadCharacter(qstate.charId, qstate.charName); },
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
        "aria-label": "選擇要編輯的配置檔",
        onChange: e => selectProfileDraft(e.target.value),
        disabled: qstate.busy || qstate.loadingChar || qstate.batchBusy || qstate.clearBusy || !profiles.length,
      });
      profSelect.append(el("option", { value: "" }, ["即時設定"]));
      profiles.forEach((p) => {
        const isCur = p.name === qstate.snapshot?.activeProfile;
        const opt = el("option", { value: p.name }, [`${p.name}${isCur ? "（目前）" : ""}`]);
        if (p.name === qstate.editingProfile) opt.selected = true;
        profSelect.append(opt);
      });

      const applyProfBtn = el("button", {
        class: "btn tiny",
        type: "button",
        disabled: qstate.busy || qstate.loadingChar || !qstate.editingProfile,
        onClick: async () => {
          const name = profSelect.value;
          if (!name) return;
          if (M.diffConfigPaths(qstate.baseConfig, qstate.draft).dirtyCount) {
            if (!window.confirm("要先儲存修改，再套用配置「" + name + "」嗎？")) return;
            await saveProfileDraft();
            if (M.diffConfigPaths(qstate.baseConfig, qstate.draft).dirtyCount) return;
          }
          if (!await runInstantCommand({ type: "profileApply", name }, `切換配置「${name}」`)) return;
          await loadCharacter(qstate.charId, qstate.charName);
        },
      }, ["套用"]);

      const delProfBtn = el("button", {
        class: "btn tiny danger qc-prof-del-btn",
        type: "button",
        title: "刪除此角色所選配置檔",
        "aria-label": "刪除所選配置檔",
        disabled: qstate.busy || qstate.loadingChar || !qstate.editingProfile,
        onClick: async () => {
          const name = profSelect.value;
          if (!name) return;
          if (!window.confirm(`確定要刪除「${qstate.charName}」的配置檔「${name}」？`)) return;
          await runInstantCommand({ type: "profileDelete", name }, `刪除配置「${name}」`);
          await loadCharacter(qstate.charId, qstate.charName);
        },
      }, ["刪"]);

      const teamBtn = el("button", {
        class: `btn tiny ${qstate.teamOps.open ? "primary" : ""}`,
        type: "button",
        title: "全隊開始／停止掛機、存檔／切換／刪除配置",
        onClick: () => {
          qstate.teamOps.open = !qstate.teamOps.open;
          if (qstate.teamOps.open) {
            qstate.batchOpen = false;
            qstate.clearOpen = false;
          }
          render();
        },
      }, ["⚡ 全隊"]);

      const hasClip = Boolean(qstate.syncClipboard);
      const batchBtn = el("button", {
        class: `btn tiny ${qstate.batchOpen ? "primary" : ""}`,
        type: "button",
        disabled: qstate.busy || qstate.loadingChar || !qstate.draft,
        title: hasClip
          ? `已有記憶的跨帳號設定（${qstate.syncClipboard.label}），點擊開啟套用或同步`
          : "把設定同步給同帳號其他角色，或先記憶起來換帳號後再套用",
        onClick: () => {
          if (qstate.batchOpen) {
            qstate.batchOpen = false;
            render();
          } else {
            openBatchPanel();
          }
        },
      }, [hasClip ? "⇄ 同步📌" : "⇄ 同步"]);

      const clearBtn = el("button", {
        class: `btn tiny ${qstate.clearOpen ? "danger" : ""}`,
        type: "button",
        disabled: qstate.busy || qstate.loadingChar || !qstate.draft,
        title: "快速清空指定區塊設定（支援本角或批次同帳號多角色）",
        onClick: () => {
          if (qstate.clearOpen) {
            qstate.clearOpen = false;
            render();
          } else {
            openClearPanel();
          }
        },
      }, ["🧹 清空"]);

      return el("header", { class: "qc-topbar" }, [
        topRow,
        el("div", { class: "qc-profile-row" }, [el("span", { class: "qc-profile-label" }, ["配置"]), profSelect, applyProfBtn, delProfBtn, teamBtn, batchBtn, clearBtn]),
      ]);
    }

    function buildTeamOpsPanel() {
      if (!qstate.teamOps.open) return null;
      const tOps = qstate.teamOps;
      const vault = bridge.getVaultTeams ? bridge.getVaultTeams() : { teams: [], viewTeam: "", profiles: [] };
      const profiles = Array.isArray(qstate.snapshot?.profiles) ? qstate.snapshot.profiles : [];
      const profOpts = [];
      const seenProf = new Set();
      for (const p of profiles) {
        if (p?.name && !seenProf.has(p.name)) { seenProf.add(p.name); profOpts.push({ value: p.name, label: p.name, subtitle: p.name === qstate.snapshot?.activeProfile ? "目前使用中" : "已存配置", tags: ["all"] }); }
      }
      ["01", "02", "03", "練功", "掛王", "引怪"].forEach((nm) => {
        if (!seenProf.has(nm)) profOpts.push({ value: nm, label: nm, subtitle: "常用名稱", tags: ["all"] });
      });

      const teamSelOpts = [
        ...(vault.teams || []).map((t) => [t, `隊伍：${t}`]),
        ["__ALL__", "全部已存帳號"],
      ];
      if (!teamSelOpts.some(([v]) => v === tOps.teamName)) tOps.teamName = teamSelOpts[0]?.[0] || "__ALL__";

      const targetAcctCount = (vault.profiles || []).filter((p) => {
        if (tOps.teamName === "__ALL__") return true;
        return p.team === tOps.teamName;
      }).length;

      const leader = bridge.getPartyLeader ? bridge.getPartyLeader() : null;
      const partyShareRow = leader ? el("div", { class: "qc-party-share-row" }, [
        el("span", {
          class: "live-party-tag",
          title: `隊伍「${leader.partyName || "目前隊伍"}」・隊長：${leader.leaderName || "本帳號角色"}`,
        }, ["★ 隊伍"]),
        el("span", { class: "live-party-group" }, [
          el("span", { class: "live-party-lbl" }, ["經驗"]),
          el("span", { class: "qc-seg" }, [["even", "均分"], ["each", "各自"]].map(([val, label]) =>
            el("button", {
              type: "button",
              class: `qc-seg-btn${leader.expShare === val ? " is-active" : ""}`,
              disabled: tOps.busy,
              onClick: async () => {
                if (leader.expShare === val || !bridge.updatePartyShare) return;
                await bridge.updatePartyShare({ expShare: val });
                render();
              },
            }, [label])
          )),
        ]),
        el("span", { class: "live-party-group" }, [
          el("span", { class: "live-party-lbl" }, ["掉落"]),
          el("span", { class: "qc-seg" }, [["random", "隨機"], ["each", "各自"]].map(([val, label]) =>
            el("button", {
              type: "button",
              class: `qc-seg-btn${leader.itemShare === val ? " is-active" : ""}`,
              disabled: tOps.busy,
              onClick: async () => {
                if (leader.itemShare === val || !bridge.updatePartyShare) return;
                await bridge.updatePartyShare({ itemShare: val });
                render();
              },
            }, [label])
          )),
        ]),
      ]) : null;

      return el("section", { class: "qc-batch-panel qc-team-panel" }, [
        el("div", { class: "qc-card-title" }, [
          "⚡ 全隊掛機與配置操作",
          el("button", { class: "qc-ico-btn", type: "button", onClick: () => { tOps.open = false; render(); } }, ["×"]),
        ]),
        el("div", { class: "qc-mc-scope" }, [
          el("button", {
            type: "button",
            class: `qc-mc-scope-btn${tOps.scope === "currentAccount" ? " is-active" : ""}`,
            disabled: tOps.busy,
            onClick: () => { tOps.scope = "currentAccount"; render(); },
          }, [`目前帳號（${liveCharacters().length} 隻）`]),
          el("button", {
            type: "button",
            class: `qc-mc-scope-btn${tOps.scope === "vaultTeam" ? " is-active" : ""}`,
            disabled: tOps.busy,
            onClick: () => { tOps.scope = "vaultTeam"; render(); },
          }, [`帳號櫃整隊（跨帳號）`]),
        ]),
        tOps.scope === "vaultTeam" ? el("div", { class: "qc-row" }, [
          el("span", { style: "font-size:11.5px;color:var(--dim)" }, [`目標隊伍（${targetAcctCount} 帳）`]),
          makeSelect(teamSelOpts, tOps.teamName, (v) => { tOps.teamName = v; render(); }),
        ]) : null,
        el("div", { class: "qc-team-run-actions" }, [
          el("button", {
            type: "button",
            class: "btn tiny qc-run-btn is-stopped",
            disabled: tOps.busy,
            onClick: () => runTeamOps("startAll"),
          }, [tOps.busy ? "執行中…" : "▶ 全隊開始掛機"]),
          el("button", {
            type: "button",
            class: "btn tiny qc-run-btn is-running",
            disabled: tOps.busy,
            onClick: () => runTeamOps("stopAll"),
          }, [tOps.busy ? "執行中…" : "⏹ 全隊停止掛機"]),
        ]),
        partyShareRow,
        el("div", { class: "qc-field" }, [
          "目標配置檔名（存檔留空＝覆寫各角目前檔；切換／刪除必填）",
          S ? S.createSmartCombobox(el, {
            options: profOpts,
            value: tOps.profileName,
            placeholder: "選擇或輸入配置名稱（如 01、練功、掛王）…",
            emptyLabel: "留空＝各自目前配置檔",
            allowFreeText: true,
            compact: true,
            onSelect: (val) => { tOps.profileName = String(val || "").trim(); render(); },
          }) : null,
        ]),
        el("div", { class: "qc-team-actions" }, [
          el("button", {
            type: "button",
            class: "btn tiny primary",
            title: "全隊存當前配置",
            disabled: tOps.busy,
            onClick: () => runTeamOps("saveCurrent"),
          }, [tOps.busy ? "執行中…" : "💾 全隊存檔"]),
          el("button", {
            type: "button",
            class: "btn tiny",
            title: "全隊同時切換配置",
            disabled: tOps.busy,
            onClick: () => runTeamOps("switchProfile"),
          }, [tOps.busy ? "執行中…" : "🔀 全隊切換"]),
          el("button", {
            type: "button",
            class: "btn tiny danger",
            title: "全隊批次刪除指定配置檔",
            disabled: tOps.busy,
            onClick: () => runTeamOps("deleteProfile"),
          }, [tOps.busy ? "執行中…" : "🗑 全隊刪除"]),
        ]),
        tOps.log ? el("p", { id: "qc-team-ops-log", class: "qc-hint", style: "color:var(--title);font-weight:600" }, [tOps.log]) : el("p", { id: "qc-team-ops-log", class: "qc-hint" }, ["跨帳號執行完會自動切回原登入帳號（跳過 Google 帳號）。"]),
      ]);
    }

    function buildTabs() {
      const tabs = [
        ["map", "地圖與怪控"],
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

    function formatRelativeTime(ts) {
      if (!ts) return "";
      const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
      if (sec < 60) return "剛剛";
      const min = Math.floor(sec / 60);
      if (min < 60) return `${min} 分鐘前`;
      const hr = Math.floor(min / 60);
      if (hr < 24) return `${hr} 小時前`;
      return `${Math.floor(hr / 24)} 天前`;
    }

    function buildBatchPanel() {
      if (!qstate.batchOpen || !qstate.draft) return null;
      const allChars = liveCharacters();
      const others = allChars.filter((c) => String(c.id) !== String(qstate.charId));
      const delta = getActiveDeltaChange();
      const dirtySectionsSet = new Set(delta?.diff?.changedSections || []);
      const mapNameOnly = (mid) => catalogs.mapById.get(mid)?.name || mid;
      const changeBadges = delta ? M.describeConfigDiff(delta.baseConfig, delta.editedConfig, { mapLabel: mapNameOnly }) : [];
      const clip = qstate.syncClipboard;
      const isClipboardMode = qstate.batchMode === "clipboard";
      const targetPool = isClipboardMode ? allChars : others;
      const targetSet = isClipboardMode ? qstate.clipChars : qstate.batchChars;
      const named = qstate.batchSyncMode === "named" && !(isClipboardMode && clip?.mode === "follower");
      const selectedCharCount = targetPool.filter((c) => targetSet.has(String(c.id))).length;

      const modeTabs = el("div", { class: "qc-subtabs", role: "tablist" }, [
        ["delta", delta ? `✨ 剛改的 (${changeBadges.length})` : "✨ 剛改的"],
        ["preset", "📦 常用組合"],
        ["custom", "⚙ 自訂區塊"],
        ["clipboard", clip ? "📌 跨帳號 ●" : "📌 跨帳號"],
      ].map(([mId, lbl]) => el("button", {
        type: "button",
        class: `qc-subtab${qstate.batchMode === mId ? " is-active" : ""}`,
        role: "tab",
        "aria-selected": String(qstate.batchMode === mId),
        disabled: qstate.batchBusy,
        onClick: () => {
          qstate.batchMode = mId;
          qstate.batchLog = "";
          if (mId === "clipboard") {
            const curIds = new Set(allChars.map((c) => String(c.id)));
            const valid = [...qstate.clipChars].filter((id) => curIds.has(id));
            if (!valid.length) qstate.clipChars = new Set([...curIds]);
          }
          render();
          void loadProfileChoices();
        },
      }, [lbl])));

      const selectedTargets = targetPool.filter(c => targetSet.has(String(c.id)));
      const profilePicker = named ? el("div", { class: "qc-card" }, [
        el("div", { class: "qc-row" }, [
          "只儲存指定檔，不切換掛機",
          el("button", { type: "button", class: "btn tiny", disabled: qstate.batchBusy, onClick: () => {
            qstate.profileChoices = new Map();
            render();
            void loadProfileChoices();
          } }, ["重讀"]),
        ]),
        ...selectedTargets.map(c => {
          const id = String(c.id);
          const list = qstate.profileChoices.get(id);
          const hint = !list ? "讀取中…" : list.error ? "讀取失敗" : list.names.length ? "選擇配置" : "尚無配置";
          const select = makeSelect([["", hint], ...(list?.names || []).map(n => [n, n === list.active ? n + "（目前）" : n])],
            qstate.profileTargets.get(id) || "", value => {
              qstate.profileTargets.set(id, value);
              render();
            });
          select.disabled = qstate.batchBusy || !list?.names.length;
          select.setAttribute("aria-label", c.name + " 的目標配置");
          select.style.cssText = "width:48%;min-width:0";
          return el("label", { class: "qc-row" }, [el("span", { class: "qc-sk-name" }, [c.name]), select]);
        }),
      ]) : null;
      const charChecks = targetPool.length
        ? el("div", { class: "qc-batch-list" }, targetPool.map((c) => {
            const cid = String(c.id);
            const isSelf = cid === String(qstate.charId);
            const job = characterJob(c);
            return el("label", { class: "qc-check" }, [
              el("input", {
                type: "checkbox",
                checked: targetSet.has(cid),
                disabled: qstate.batchBusy,
                onChange: (e) => {
                  if (e.target.checked) targetSet.add(cid);
                  else targetSet.delete(cid);
                  render();
                  void loadProfileChoices();
                },
              }),
              el("span", { class: "qc-sync-name" }, [`${c.running ? "● " : "○ "}${c.name}${isClipboardMode && isSelf ? "（本角）" : ""}`]),
              job ? el("span", { class: "qc-sync-job" }, [job]) : null,
            ]);
          }))
        : el("p", { class: "qc-hint", style: "margin:0" }, ["目前帳號沒有其他角色；可直接按下方「📌 記住（跨帳號用）」，換帳號後再套用。"]);

      const targetHeader = el("div", { class: "qc-row" }, [
        el("strong", { style: "font-size:11.5px" }, [`目標角色（已選 ${selectedCharCount}/${targetPool.length}）`]),
        targetPool.length
          ? el("div", { class: "qc-row-wrap" }, [
              el("button", { class: "btn tiny", type: "button", disabled: qstate.batchBusy, onClick: () => { targetPool.forEach((c) => targetSet.add(String(c.id))); render(); void loadProfileChoices(); } }, ["全選"]),
              el("button", { class: "btn tiny", type: "button", disabled: qstate.batchBusy, onClick: () => { targetSet.clear(); render(); } }, ["全不選"]),
            ])
          : null,
      ]);

      let modeBody = null;
      let actionBtnLabel = `開始同步（${selectedCharCount} 隻）`;
      let actionDisabled = qstate.batchBusy || selectedCharCount === 0;
      let canRemember = true;
      let rememberLabel = "📌 記住（跨帳號用）";

      if (qstate.batchMode === "delta") {
        if (delta && changeBadges.length) {
          const sourceHint = delta.kind === "unsaved"
            ? "已自動偵測你剛改動的設定（只同步以下差異，保留各角原有其他設定）："
            : "已記住你剛儲存的設定變更（只同步以下差異，保留各角原有其他設定）：";
          modeBody = el("div", { class: "qc-sync-summary" }, [
            el("p", { class: "qc-hint", style: "margin:0;color:var(--title);font-weight:600" }, [sourceHint]),
            el("div", { class: "qc-sync-chips" }, changeBadges.map((txt) => el("span", { class: "qc-pill-tag" }, [txt]))),
            delta.kind === "unsaved" && qstate.batchSyncMode !== "named" && !qstate.editingProfile && others.length > 0
              ? makeCheckboxRow(`連同目前角色「${qstate.charName}」一起套用`, qstate.batchApplySelf, (v) => { qstate.batchApplySelf = v; render(); })
              : null,
          ]);
          actionBtnLabel = delta.kind === "unsaved" && qstate.batchSyncMode !== "named" && !qstate.editingProfile && qstate.batchApplySelf
            ? `套用本角並同步給 ${selectedCharCount} 隻角色`
            : `只同步剛改的項目給 ${selectedCharCount} 隻角色`;
          rememberLabel = "📌 記住變更（跨帳號用）";
        } else {
          modeBody = el("div", { class: "qc-sync-summary is-empty" }, [
            el("p", { class: "qc-hint", style: "margin:0" }, ["目前還沒改動任何設定。你可以直接改完再點「⇄ 同步」，或切到「常用組合」直接複製／記憶整套設定。"]),
            el("button", {
              type: "button",
              class: "btn tiny primary",
              onClick: () => { qstate.batchMode = "preset"; render(); },
            }, ["切到 📦 常用組合"]),
          ]);
          actionDisabled = true;
          canRemember = false;
          actionBtnLabel = "尚無可同步的變更";
        }
      } else if (qstate.batchMode === "preset") {
        const tabLabel = M.TAB_SECTION_MAP?.[qstate.tab]?.label || "目前頁籤";
        const presets = M.SYNC_PRESETS || [];
        const activePreset = presets.find((p) => p.id === qstate.batchPreset) || presets[0];
        const activePresetTitle = activePreset?.id === "current_tab" ? `目前分頁：${tabLabel}` : (activePreset?.label || "所選組合");
        modeBody = el("div", { class: "qc-sync-preset-list" }, presets.map((p) => {
          const isCur = p.id === qstate.batchPreset;
          const title = p.id === "current_tab" ? `目前分頁（${tabLabel}）` : p.label;
          return el("button", {
            type: "button",
            class: `qc-sync-preset-card${isCur ? " is-active" : ""}`,
            disabled: qstate.batchBusy,
            onClick: () => { qstate.batchPreset = p.id; render(); },
          }, [
            el("div", { class: "qc-sync-preset-head" }, [
              el("strong", {}, [`${isCur ? "◉ " : "○ "}${title}`]),
            ]),
            el("span", { class: "qc-sync-preset-desc" }, [p.desc]),
          ]);
        }));
        actionBtnLabel = `同步「${activePresetTitle}」給 ${selectedCharCount} 隻角色`;
        rememberLabel = "📌 記住此組合（跨帳號用）";
      } else if (qstate.batchMode === "custom") {
        const secChecks = el("div", { class: "qc-sel-pills" }, M.SYNC_SECTIONS.map((sec) => {
          const active = qstate.batchSections.has(sec.id);
          const isDirty = dirtySectionsSet.has(sec.id);
          return el("button", {
            type: "button",
            class: `qc-mc-pill${active ? " is-active" : ""}${isDirty ? " is-dirty" : ""}`,
            disabled: qstate.batchBusy,
            title: isDirty ? "此區塊有最近修改" : "",
            onClick: () => {
              if (qstate.batchSections.has(sec.id)) qstate.batchSections.delete(sec.id);
              else qstate.batchSections.add(sec.id);
              render();
            },
          }, [isDirty ? `● ${sec.label}` : sec.label]);
        }));
        modeBody = el("div", { style: "display:flex;flex-direction:column;gap:5px" }, [
          el("div", { class: "qc-row" }, [
            el("strong", { style: "font-size:11.5px" }, [`自訂子區塊（已選 ${qstate.batchSections.size}）`]),
            el("div", { class: "qc-row-wrap" }, [
              dirtySectionsSet.size
                ? el("button", { class: "btn tiny primary", type: "button", onClick: () => { qstate.batchSections = new Set(dirtySectionsSet); render(); } }, ["只選剛改的"])
                : null,
              el("button", { class: "btn tiny", type: "button", onClick: () => { qstate.batchSections = new Set(M.SYNC_SECTIONS.map((s) => s.id)); render(); } }, ["全選"]),
              el("button", { class: "btn tiny", type: "button", onClick: () => { qstate.batchSections.clear(); render(); } }, ["清空"]),
            ]),
          ]),
          secChecks,
        ]);
        actionBtnLabel = `同步已選 ${qstate.batchSections.size} 區塊給 ${selectedCharCount} 隻角色`;
        rememberLabel = `📌 記住 ${qstate.batchSections.size} 區塊（跨帳號用）`;
        if (qstate.batchSections.size === 0) {
          actionDisabled = true;
          canRemember = false;
        }
      } else {
        // clipboard mode: cross-account apply
        canRemember = false;
        if (clip) {
          const fromParts = [];
          if (clip.sourceCharName) fromParts.push(clip.sourceCharName);
          if (clip.sourceAccountName) fromParts.push(clip.sourceAccountName);
          const ageTxt = formatRelativeTime(clip.savedAt);
          const badges = clip.mode === "delta" ? (clip.changeBadges || []) : (clip.sectionLabels || []);
          const modeTag = clip.mode === "follower" ? "關閉自身輪替，依隊長分段自動產生交接巨集，套用 01" : clip.mode === "delta" ? "僅套用差異（不覆蓋他角其他設定）" : "覆蓋所選區塊";
          modeBody = el("div", { class: "qc-clip-card" }, [
            el("div", { class: "qc-clip-head" }, [
              el("strong", { style: "font-size:12px" }, [`📌 ${clip.label}`]),
              el("button", {
                type: "button",
                class: "btn tiny danger",
                disabled: qstate.batchBusy,
                onClick: async () => {
                  if (await persistSyncClipboard(null) === false) return;
                  qstate.batchLog = "已清除跨帳號記憶設定。";
                  render();
                },
              }, ["清除記憶"]),
            ]),
            el("div", { class: "qc-clip-meta" }, [
              `來源：${fromParts.join(" · ") || "已記憶設定"}${ageTxt ? `（${ageTxt}）` : ""}｜${modeTag}`,
            ]),
            badges.length
              ? el("div", { class: "qc-sync-chips" }, badges.map((txt) => el("span", { class: "qc-pill-tag" }, [txt])))
              : null,
          ]);
          actionBtnLabel = `📋 套用已記憶設定給 ${selectedCharCount} 隻角色`;
        } else {
          modeBody = el("div", { class: "qc-sync-summary is-empty" }, [
            el("p", { class: "qc-hint", style: "margin:0" }, [
              "尚未記憶跨帳號設定。先在任一帳號的「剛改的／常用組合／自訂區塊」點「📌 記住（跨帳號用）」，切到其他帳號後再回來這裡一鍵套用。",
            ]),
            el("div", { class: "qc-row-wrap" }, [
              el("button", { type: "button", class: "btn tiny primary", onClick: () => { qstate.batchMode = delta ? "delta" : "preset"; render(); } }, ["前往選擇要記憶的設定"]),
            ]),
          ]);
          actionDisabled = true;
          actionBtnLabel = "尚無已記憶設定";
        }
      }

      const modeSel = makeSelect([
        ["live", "僅套用各角即時設定"],
        ["active", "同步覆寫各角目前檔"],
        ["named", "指定各角色配置檔"],
        ["numeric", "同步覆寫巡迴檔 (01~10)"],
        ["all", "同步覆寫全部配置檔"],
      ], qstate.batchSyncMode, (v) => {
        qstate.batchSyncMode = v;
        qstate.batchLog = "";
        render();
        void loadProfileChoices();
      });
      modeSel.disabled = qstate.batchBusy;
      if (named && selectedTargets.some(c => {
        const id = String(c.id);
        return !qstate.profileChoices.get(id)?.names.includes(qstate.profileTargets.get(id));
      })) actionDisabled = true;

      const actionsRow = isClipboardMode
        ? el("button", {
            class: "btn tiny primary",
            type: "button",
            disabled: actionDisabled,
            onClick: runClipboardApply,
          }, [qstate.batchBusy ? "套用中…" : actionBtnLabel])
        : el("div", { class: "qc-batch-actions-row" }, [
            el("button", {
              class: "btn tiny",
              type: "button",
              disabled: qstate.batchBusy || !canRemember,
              title: "記住目前選擇的變更／區塊，切換到其他帳號（含 Google 帳號）後再到「📌 跨帳號」一鍵套用",
              onClick: rememberCurrentSyncForCrossAccount,
            }, [rememberLabel]),
            others.length > 0
              ? el("button", {
                  class: "btn tiny primary",
                  type: "button",
                  disabled: actionDisabled,
                  onClick: runBatchSync,
                }, [qstate.batchBusy ? "同步中…" : actionBtnLabel])
              : null,
          ]);

      return el("section", { class: "qc-batch-panel" }, [
        el("div", { class: "qc-card-title" }, [
          isClipboardMode ? "📌 跨帳號套用已記憶設定" : "⇄ 同步設定（同帳號／跨帳號）",
          el("button", { class: "qc-ico-btn", type: "button", onClick: () => { qstate.batchOpen = false; render(); } }, ["×"]),
        ]),
        modeTabs,
        modeBody,
        (!isClipboardMode || clip) ? targetHeader : null,
        (!isClipboardMode || clip) ? charChecks : null,
        (!isClipboardMode || (clip && clip.mode !== "follower")) ? el("div", { class: "qc-row" }, [el("span", { style: "font-size:11.5px;color:var(--dim)" }, ["寫入"]), modeSel]) : null,
        profilePicker,
        actionsRow,
        qstate.batchLog ? el("p", { class: "qc-hint", style: "color:var(--title);font-weight:600" }, [qstate.batchLog]) : null,
      ]);
    }

    function buildClearPanel() {
      if (!qstate.clearOpen || !qstate.draft) return null;
      const allChars = qstate.editingProfile ? [] : liveCharacters();
      const summary = M.summarizeClearSections(qstate.draft);
      const tabOrder = [
        ["map", "地圖與怪控"],
        ["recovery", "喝水與逃生"],
        ["items", "補給與撿取"],
        ["skills", "技能與換裝"],
        ["party", "組隊・寵・點"],
        ["macros", "巨集與配置"],
      ];
      const currentTabSections = M.CLEAR_SECTIONS.filter((s) => s.tab === qstate.tab);
      const nonEmptySectionIds = M.CLEAR_SECTIONS.filter((s) => summary[s.id]?.hasContent).map((s) => s.id);
      const selectedCount = qstate.clearSections.size;
      const isBatch = qstate.clearScope === "batch" && allChars.length > 1;
      const selectedCharCount = isBatch
        ? allChars.filter((c) => qstate.clearChars.has(String(c.id))).length
        : 1;

      const scopeTabs = allChars.length > 1
        ? el("div", { class: "qc-mc-scope" }, [
            el("button", {
              type: "button",
              class: `qc-mc-scope-btn${!isBatch ? " is-active" : ""}`,
              disabled: qstate.clearBusy,
              onClick: () => { qstate.clearScope = "self"; render(); },
            }, [`僅本角（${qstate.charName}）`]),
            el("button", {
              type: "button",
              class: `qc-mc-scope-btn${isBatch ? " is-active" : ""}`,
              disabled: qstate.clearBusy,
              onClick: () => { qstate.clearScope = "batch"; render(); },
            }, [`批次多角色（${allChars.length} 隻）`]),
          ])
        : null;

      const quickBar = el("div", { class: "qc-row" }, [
        el("strong", { style: "font-size:11.5px" }, [`選擇要清空的區塊（已選 ${selectedCount}）`]),
        el("div", { class: "qc-row-wrap" }, [
          el("button", {
            class: "btn tiny",
            type: "button",
            disabled: qstate.clearBusy,
            title: "選取目前所在分頁的區塊",
            onClick: () => {
              const tabNonEmpty = currentTabSections.filter((s) => summary[s.id]?.hasContent);
              const pick = tabNonEmpty.length ? tabNonEmpty : currentTabSections;
              qstate.clearSections = new Set(pick.map((s) => s.id));
              render();
            },
          }, ["目前分頁"]),
          nonEmptySectionIds.length
            ? el("button", {
                class: "btn tiny",
                type: "button",
                disabled: qstate.clearBusy,
                onClick: () => { qstate.clearSections = new Set(nonEmptySectionIds); render(); },
              }, [`有設定的 (${nonEmptySectionIds.length})`])
            : null,
          el("button", {
            class: "btn tiny",
            type: "button",
            disabled: qstate.clearBusy,
            onClick: () => { qstate.clearSections.clear(); render(); },
          }, ["取消全選"]),
        ]),
      ]);

      const groupEls = tabOrder.map(([tabId, tabLabel]) => {
        const secs = M.CLEAR_SECTIONS.filter((s) => s.tab === tabId);
        return el("div", { class: "qc-clear-group" }, [
          el("span", { class: "qc-clear-group-title" }, [tabLabel]),
          el("div", { class: "qc-sel-pills" }, secs.map((sec) => {
            const active = qstate.clearSections.has(sec.id);
            const info = summary[sec.id] || { hasContent: false, badge: "" };
            const label = info.badge ? `${sec.label} · ${info.badge}` : sec.label;
            return el("button", {
              type: "button",
              class: `qc-mc-pill is-danger-active${active ? " is-active" : ""}${!info.hasContent ? " is-empty-sec" : ""}`,
              disabled: qstate.clearBusy,
              title: info.hasContent ? `目前有設定（${info.badge}），點擊勾選清空` : "目前本角此區塊為預設空值（批次清空仍可清除他角或配置檔）",
              onClick: () => {
                if (qstate.clearSections.has(sec.id)) qstate.clearSections.delete(sec.id);
                else qstate.clearSections.add(sec.id);
                render();
              },
            }, [label]);
          })),
        ]);
      });

      const batchCharSection = isBatch
        ? [
            el("div", { class: "qc-row" }, [
              el("strong", { style: "font-size:11.5px" }, [`目標角色（已選 ${selectedCharCount}/${allChars.length}）`]),
              el("div", { class: "qc-row-wrap" }, [
                el("button", { class: "btn tiny", type: "button", disabled: qstate.clearBusy, onClick: () => { allChars.forEach((c) => qstate.clearChars.add(String(c.id))); render(); } }, ["全選"]),
                el("button", { class: "btn tiny", type: "button", disabled: qstate.clearBusy, onClick: () => { qstate.clearChars.clear(); render(); } }, ["全不選"]),
              ]),
            ]),
            el("div", { class: "qc-batch-list" }, allChars.map((c) => {
              const cid = String(c.id);
              const isSelf = cid === String(qstate.charId);
              return el("label", { class: "qc-check" }, [
                el("input", {
                  type: "checkbox",
                  checked: qstate.clearChars.has(cid),
                  disabled: qstate.clearBusy,
                  onChange: (e) => {
                    if (e.target.checked) qstate.clearChars.add(cid);
                    else qstate.clearChars.delete(cid);
                    render();
                  },
                }),
                `${c.running ? "● " : "○ "}${c.name}${isSelf ? "（本角）" : ""}`,
              ]);
            })),
          ]
        : [];

      const modeSel = makeSelect([
        ["live", "僅清空即時設定"],
        ["active", "清空即時 + 目前配置檔"],
        ["numeric", "清空即時 + 巡迴檔 (01~10)"],
        ["all", "清空即時 + 全部配置檔"],
      ], qstate.clearSyncMode, (v) => { qstate.clearSyncMode = v; });

      const actionRow = el("div", { class: "qc-row-wrap" }, [
        !isBatch
          ? el("button", {
              class: "btn tiny",
              type: "button",
              disabled: qstate.clearBusy || selectedCount === 0,
              title: "只清空目前草稿，不立刻寫入伺服器（可先預覽或按還原）",
              onClick: applyClearToDraftOnly,
            }, ["先清空草稿"])
          : null,
        !qstate.editingProfile && el("button", {
          class: "btn tiny danger",
          type: "button",
          disabled: qstate.clearBusy || selectedCount === 0 || selectedCharCount === 0,
          onClick: runClearSections,
        }, [
          qstate.clearBusy
            ? "清空中…"
            : isBatch
              ? `清空所選 ${selectedCount} 區塊（${selectedCharCount} 隻）`
              : `清空並寫入（${selectedCount} 區塊）`,
        ]),
      ]);

      return el("section", { class: "qc-batch-panel qc-clear-panel" }, [
        el("div", { class: "qc-card-title" }, [
          "🧹 清空指定區塊設定",
          el("button", { class: "qc-ico-btn", type: "button", onClick: () => { qstate.clearOpen = false; render(); } }, ["×"]),
        ]),
        scopeTabs,
        quickBar,
        ...groupEls,
        ...batchCharSection,
        !qstate.editingProfile && el("div", { class: "qc-row" }, [el("span", { style: "font-size:11.5px;color:var(--dim)" }, ["範圍"]), modeSel]),
        actionRow,
        qstate.clearLog
          ? el("p", { class: "qc-hint", style: "color:var(--title);font-weight:600" }, [qstate.clearLog])
          : el("p", { class: "qc-hint" }, ["只會將勾選區塊重設為空白／預設值，未勾選的其他區塊完全不受影響。"]),
      ]);
    }

    // Shared helper: amber 12/12 cap warning box with 1-click stash+release, release, and switch to global
    function buildMapOverrideCapBox(d, activeMapId, onSwitchGlobal, onAfterRelease) {
      const list = Array.isArray(d.mapOverrides) ? d.mapOverrides : [];
      if (list.length < 12) return null;
      if (activeMapId && M.getMapOverrideEntry(d, activeMapId)) return null;
      const rows = [];
      list.forEach((entry) => {
        (entry.maps || []).forEach((mid) => {
          const label = catalogs.mapById.get(mid)?.name || mid;
          const flags = [];
          if (entry.monsterRules?.length) flags.push(`怪${entry.monsterRules.length}`);
          if (entry.lootFilter || entry.lootPriority || entry.rarePickup) flags.push("掉落");
          rows.push(el("div", { class: "qc-sk-bar" }, [
            el("span", { class: "qc-sk-name", title: mapLabel(mid) }, [label]),
            flags.length ? el("span", { class: "qc-sk-meta" }, [flags.join("・")]) : null,
            el("button", {
              type: "button",
              class: "btn tiny primary",
              title: `將「${label}」暫存到小助手並釋出此空位`,
              onClick: async () => {
                let stashedRes = null;
                updateDraft((cfg) => {
                  stashedRes = M.stashAndReleaseMapOverride(cfg, mid, qstate.mapStash, {
                    label,
                    charName: qstate.charName || "",
                    wholeGroup: (entry.maps || []).length > 1,
                  });
                }, false);
                if (stashedRes?.ok) {
                  await persistMapOverrideStash(stashedRes.list);
                  onAfterRelease(mid, label, true);
                } else {
                  onAfterRelease(mid, label, false);
                }
              },
            }, ["暫存釋出"]),
            el("button", {
              type: "button",
              class: "btn tiny",
              title: `直接移除「${label}」不暫存`,
              onClick: () => {
                updateDraft((cfg) => { M.removeMapOverrideForMap(cfg, mid); }, false);
                onAfterRelease(mid, label, false);
              },
            }, ["釋出"]),
          ]));
        });
      });
      return el("div", { class: "qc-mc-cap-box" }, [
        el("div", { class: "qc-row" }, [
          el("strong", { style: "font-size:11.5px;color:#8a5200" }, ["單一地圖覆寫已滿 12/12 筆"]),
          el("button", { type: "button", class: "btn tiny primary", onClick: onSwitchGlobal }, ["改切全域設定"]),
        ]),
        el("p", { class: "qc-hint", style: "color:#8a5200" }, ["可按「暫存釋出」將舊圖先存到小助手日後抽換，或改切全域規則。"]),
        el("details", { class: "qc-details", open: true }, [
          el("summary", {}, [`已佔用地圖（${rows.length} 張）`, el("span", { style: "font-size:11px;color:var(--dim)" }, ["▾"])]),
          el("div", { class: "qc-details-body" }, rows),
        ]),
      ]);
    }

    function buildMapOverrideStashBox(d, activeMapId, onPickMap, onMsg) {
      const list = Array.isArray(d.mapOverrides) ? d.mapOverrides : [];
      const overrideCount = list.length;
      const activeEntry = activeMapId ? M.extractMapOverrideForStash(d, activeMapId) : null;
      const activeMapName = activeMapId ? (catalogs.mapById.get(activeMapId)?.name || activeMapId) : "";
      const activeMapSet = new Set(list.flatMap((o) => (Array.isArray(o?.maps) ? o.maps : [])));
      const mapNameOf = (mid) => catalogs.mapById.get(mid)?.name || mid;
      const stash = Array.isArray(qstate.mapStash) ? qstate.mapStash : [];

      const kw = String(qstate.mapStashQuery || "").trim().toLowerCase();
      const filtered = stash.filter((item) => {
        if (!kw) return true;
        const sum = M.summarizeMapOverrideEntry(item.entry, mapNameOf);
        const hay = [
          item.customLabel || "",
          item.label || "",
          item.charName || "",
          ...sum.maps,
          ...sum.mapNames,
        ].join(" ").toLowerCase();
        return hay.includes(kw);
      });

      const doApplyStash = async (item, swapOutIndex = -1) => {
        let applyRes = null;
        updateDraft((cfg) => {
          applyRes = M.applyStashedMapOverride(cfg, item, { swapOutIndex });
        }, false);
        if (!applyRes?.ok) {
          if (applyRes?.reason === "limit_reached") {
            qstate.mapStashSwapId = item.id;
            onMsg("目前配置已滿 12/12，請選擇要換出並自動暫存的舊圖", "warn");
            render();
            return;
          }
          onMsg("載入單圖暫存失敗", "error");
          render();
          return;
        }
        qstate.mapStashSwapId = "";
        let swappedMsg = "";
        if (applyRes.displacedEntry) {
          const dispSum = M.summarizeMapOverrideEntry(applyRes.displacedEntry, mapNameOf);
          const dispLabel = dispSum.mapNames.join("、");
          const up = M.upsertMapOverrideStash(qstate.mapStash, applyRes.displacedEntry, {
            label: dispLabel,
            charName: qstate.charName || "",
            replaceSameMaps: true,
          });
          if (up.ok) await persistMapOverrideStash(up.list);
          swappedMsg = `，並已自動暫存「${dispLabel}」`;
        }
        const sum = M.summarizeMapOverrideEntry(item.entry, mapNameOf);
        const targetLabel = item.customLabel ? `${item.customLabel}（${sum.mapNames.join("、")}）` : sum.mapNames.join("、");
        if (sum.maps[0] && typeof onPickMap === "function") onPickMap(sum.maps[0]);
        onMsg(`✓ 已載入「${targetLabel}」${swappedMsg}（記得按儲存套用）`, "ok");
        render();
      };

      const rows = filtered.map((item) => {
        const sum = M.summarizeMapOverrideEntry(item.entry, mapNameOf);
        const mapTitle = sum.mapNames.join("、") || item.label || item.maps.join("、");
        const overlapsActive = sum.maps.some((m) => activeMapSet.has(m));
        const allInActive = sum.maps.length > 0 && sum.maps.every((m) => activeMapSet.has(m));
        const isFullNeedSwap = overrideCount >= 12 && !overlapsActive;
        const swapOpen = qstate.mapStashSwapId === item.id && isFullNeedSwap;

        const swapPicker = swapOpen ? el("div", { class: "qc-stash-swap-box" }, [
          el("div", { class: "qc-stash-swap-head" }, [
            el("span", {}, ["選擇要換出的舊圖（會自動存入暫存庫）："]),
            el("button", {
              type: "button",
              class: "btn tiny",
              onClick: () => { qstate.mapStashSwapId = ""; render(); },
            }, ["取消"]),
          ]),
          el("div", { class: "qc-stash-swap-list" }, list.map((ov, ovIdx) => {
            const ovSum = M.summarizeMapOverrideEntry(ov, mapNameOf);
            const ovTitle = ovSum.mapNames.join("、");
            return el("button", {
              type: "button",
              class: "qc-stash-swap-opt",
              title: `將「${ovTitle}」自動暫存，換入「${mapTitle}」`,
              onClick: () => void doApplyStash(item, ovIdx),
            }, [
              el("span", { class: "qc-stash-swap-name" }, [ovTitle]),
              ovSum.tags.length ? el("span", { class: "qc-stash-meta-tag" }, [ovSum.tags.join("・")]) : null,
            ]);
          })),
        ]) : null;

        return el("div", { class: `qc-stash-item${allInActive ? " is-loaded" : ""}` }, [
          el("div", { class: "qc-stash-row" }, [
            el("div", { class: "qc-stash-info" }, [
              el("div", { class: "qc-stash-title", title: `${mapTitle} (${sum.maps.join(", ")})` }, [
                el("span", { class: "qc-stash-name" }, [mapTitle]),
                item.customLabel ? el("span", { class: "qc-stash-tag" }, [item.customLabel]) : null,
                allInActive ? el("span", { class: "qc-stash-in-badge" }, ["已在配置"]) : null,
              ]),
              el("div", { class: "qc-stash-sub" }, [
                sum.tags.length ? sum.tags.join("・") : "空規則",
                item.charName ? ` · 來自 ${item.charName}` : "",
              ]),
            ]),
            el("div", { class: "qc-stash-acts" }, [
              el("button", {
                type: "button",
                class: `btn tiny${isFullNeedSwap ? " primary" : ""}`,
                title: isFullNeedSwap
                  ? "目前配置已滿 12/12，點擊挑選要換出並自動暫存的舊圖"
                  : overlapsActive
                    ? `覆蓋目前配置中的「${mapTitle}」`
                    : `載入「${mapTitle}」到目前配置`,
                onClick: () => {
                  if (isFullNeedSwap) {
                    qstate.mapStashSwapId = swapOpen ? "" : item.id;
                    render();
                  } else {
                    void doApplyStash(item, -1);
                  }
                },
              }, [isFullNeedSwap ? "⇄ 抽換" : (overlapsActive ? "覆蓋" : "載入")]),
              el("button", {
                type: "button",
                class: "qc-ico-btn",
                title: "編輯備註標籤",
                onClick: async () => {
                  const nextLbl = window.prompt(`為「${mapTitle}」設定備註標籤（例如：打寶／衝等，留空清除）：`, item.customLabel || "");
                  if (nextLbl === null) return;
                  const res = M.renameMapOverrideStash(qstate.mapStash, item.id, nextLbl);
                  if (res.ok) await persistMapOverrideStash(res.list);
                },
              }, ["✎"]),
              el("button", {
                type: "button",
                class: "qc-ico-btn",
                title: "從暫存庫刪除",
                onClick: async () => {
                  if (!window.confirm(`確定從暫存庫刪除「${mapTitle}」？`)) return;
                  if (qstate.mapStashSwapId === item.id) qstate.mapStashSwapId = "";
                  const res = M.removeFromMapOverrideStash(qstate.mapStash, item.id);
                  if (res.ok) {
                    await persistMapOverrideStash(res.list);
                    onMsg(`已刪除暫存「${mapTitle}」`, "ok");
                  }
                },
              }, ["×"]),
            ]),
          ]),
          swapPicker,
        ]);
      });

      const stashDet = el("details", {
        class: "qc-details qc-stash-det",
        open: Boolean(qstate.openDetails.mapStash || qstate.mapStashSwapId),
      }, [
        el("summary", {
          onClick: () => { qstate.openDetails.mapStash = !stashDet.open; },
        }, [
          `📦 單圖暫存庫（${stash.length} 筆 · 配置 ${overrideCount}/12）`,
          el("span", { style: "font-size:11px;color:var(--dim)" }, ["▾"]),
        ]),
        el("div", { class: "qc-details-body" }, [
          el("div", { class: "qc-stash-toolbar" }, [
            el("button", {
              type: "button",
              class: "qc-mc-batch-btn is-accent",
              disabled: !activeEntry,
              title: activeEntry ? `備份「${activeMapName}」到小助手暫存庫（不移除配置）` : "目前選擇的地圖尚未設定單圖覆寫",
              onClick: async () => {
                if (!activeEntry) return;
                const up = M.upsertMapOverrideStash(qstate.mapStash, activeEntry, {
                  label: activeMapName,
                  charName: qstate.charName || "",
                  replaceSameMaps: true,
                });
                if (up.ok) {
                  qstate.openDetails.mapStash = true;
                  await persistMapOverrideStash(up.list);
                  onMsg(`✓ 已暫存「${activeMapName}」${up.updated ? "（已更新原暫存）" : ""}`, "ok");
                }
              },
            }, ["暫存目前圖"]),
            el("button", {
              type: "button",
              class: "qc-mc-batch-btn",
              disabled: !activeEntry,
              title: activeEntry ? `將「${activeMapName}」暫存到小助手並釋出目前配置的 1 格空位` : "目前選擇的地圖尚未設定單圖覆寫",
              onClick: async () => {
                if (!activeMapId || !activeEntry) return;
                let stashedRes = null;
                updateDraft((cfg) => {
                  stashedRes = M.stashAndReleaseMapOverride(cfg, activeMapId, qstate.mapStash, {
                    label: activeMapName,
                    charName: qstate.charName || "",
                  });
                }, false);
                if (stashedRes?.ok) {
                  qstate.openDetails.mapStash = true;
                  await persistMapOverrideStash(stashedRes.list);
                  onMsg(`✓ 已暫存「${activeMapName}」並釋出 1 格空位`, "ok");
                }
              },
            }, ["暫存並釋出"]),
            el("button", {
              type: "button",
              class: "qc-mc-batch-btn",
              disabled: overrideCount === 0,
              title: "將目前配置中全部單圖覆寫一次備份到暫存庫",
              onClick: async () => {
                const res = M.stashAllMapOverrides(d, qstate.mapStash, {
                  charName: qstate.charName || "",
                  labelFor: (entry) => M.summarizeMapOverrideEntry(entry, mapNameOf).mapNames.join("、"),
                });
                if (res.ok) {
                  qstate.openDetails.mapStash = true;
                  await persistMapOverrideStash(res.list);
                  onMsg(`✓ 已備份全部 ${res.count} 筆單圖覆寫到暫存庫`, "ok");
                }
              },
            }, [`備份全部 (${overrideCount})`]),
          ]),
          stash.length > 0 ? el("input", {
            type: "search",
            class: "qc-search",
            placeholder: "搜尋暫存地圖名稱、ID 或備註…",
            value: qstate.mapStashQuery,
            onInput: (e) => {
              qstate.mapStashQuery = e.target.value;
              const start = e.target.selectionStart;
              render();
              const nextInp = container?.querySelector(".qc-stash-det input[type='search']");
              if (nextInp) {
                nextInp.focus();
                if (typeof start === "number") nextInp.setSelectionRange(start, start);
              }
            },
          }) : null,
          rows.length
            ? el("div", { class: "qc-stash-list" }, rows)
            : el("p", { class: "qc-hint" }, [
              stash.length
                ? "找不到符合搜尋條件的暫存地圖。"
                : "尚無暫存單圖。可按上方「暫存目前圖」或「備份全部」先存在擴充功能裡，之後超過 12 筆上限時隨時一鍵抽換（也會隨跨電腦備份一併匯出）。",
            ]),
        ]),
      ]);
      return stashDet;
    }

    function buildMapOverridesQuickBar(d, activeMapId, mode, onPickMap, onMsg) {
      const items = M.listConfiguredMapOverrides ? M.listConfiguredMapOverrides(d) : [];
      if (!items.length) return null;
      const isMonsters = mode === "monsters";
      const primaryItems = items.filter((it) => (isMonsters ? it.hasMonsters : it.hasLoot));
      const secondaryItems = items.filter((it) => !(isMonsters ? it.hasMonsters : it.hasLoot));
      const ordered = [...primaryItems, ...secondaryItems];
      const titleText = primaryItems.length
        ? (isMonsters ? `已設單圖怪控（${primaryItems.length} 張）` : `已設單圖掉落（${primaryItems.length} 張）`)
        : `已佔用單圖覆寫（${items.length} 張）`;

      const clearAllLabel = primaryItems.length
        ? (isMonsters ? "清除全部怪控" : "清除全部掉落")
        : "清除全部單圖";

      const chips = ordered.map((it) => {
        const name = catalogs.mapById.get(it.mapId)?.name || it.mapId;
        const isCurrent = it.mapId === activeMapId;
        const isPrimary = isMonsters ? it.hasMonsters : it.hasLoot;
        const tags = [];
        if (it.hasMonsters) tags.push(`怪${it.monsterCount}`);
        if (it.hasLoot) tags.push(`掉${it.lootCount || ""}`);
        const clearSection = isPrimary ? mode : "all";
        const clearTitle = isPrimary
          ? (isMonsters
              ? (it.hasLoot ? `清除「${name}」單圖怪控（保留掉落覆寫）` : `清除「${name}」單圖怪控`)
              : (it.hasMonsters ? `清除「${name}」單圖掉落（保留怪控覆寫）` : `清除「${name}」單圖掉落`))
          : `移除「${name}」單圖覆寫`;
        return el("span", {
          class: `qc-ov-chip${isCurrent ? " is-current" : ""}${!isPrimary ? " is-secondary" : ""}`,
        }, [
          el("button", {
            type: "button",
            class: "qc-ov-chip-go",
            title: `點擊切到「${name}」（${it.mapId}）`,
            onClick: () => onPickMap(it.mapId),
          }, [name, tags.length ? el("span", { class: "qc-ov-chip-meta" }, [tags.join("・")]) : null]),
          el("button", {
            type: "button",
            class: "qc-ov-chip-x",
            title: clearTitle,
            "aria-label": clearTitle,
            onClick: (e) => {
              e.stopPropagation();
              let res = null;
              updateDraft((cfg) => { res = M.clearMapOverrideSection(cfg, it.mapId, clearSection); }, false);
              if (res && res.ok === false && res.reason === "limit_reached") {
                onMsg("單圖覆寫已滿 12 筆，無法拆出共用群組，請改用「清除全部」或先釋出舊圖", "error");
              } else {
                const suffix = isPrimary
                  ? (isMonsters
                      ? (it.hasLoot ? "單圖怪控（已保留掉落）" : "單圖怪控")
                      : (it.hasMonsters ? "單圖掉落（已保留怪控）" : "單圖掉落"))
                  : "單圖覆寫";
                onMsg(`✓ 已清除「${name}」${suffix}`, "ok");
              }
              render();
            },
          }, ["×"]),
        ]);
      });

      return el("div", { class: "qc-ov-bar" }, [
        el("div", { class: "qc-row" }, [
          el("span", { class: "qc-ov-bar-title" }, [titleText]),
          el("button", {
            type: "button",
            class: "qc-mc-batch-btn is-danger",
            onClick: () => {
              const targetSection = primaryItems.length ? mode : "all";
              const count = primaryItems.length || items.length;
              const desc = targetSection === "monsters"
                ? `全部 ${count} 張地圖的單圖怪物控制（會保留單圖掉落覆寫）`
                : targetSection === "loot"
                  ? `全部 ${count} 張地圖的單圖掉落覆寫（會保留單圖怪控）`
                  : `全部 ${count} 張單一地圖覆寫`;
              if (!window.confirm(`確定清除${desc}？`)) return;
              let cleared = 0;
              updateDraft((cfg) => { cleared = M.clearAllMapOverrideSections(cfg, targetSection); }, false);
              onMsg(`✓ 已清除 ${cleared} 張地圖的${targetSection === "monsters" ? "單圖怪控" : targetSection === "loot" ? "單圖掉落" : "單圖覆寫"}`, "ok");
              render();
            },
          }, [clearAllLabel]),
        ]),
        el("div", { class: "qc-ov-chips" }, chips),
      ]);
    }

    // ========================================================================
    // TAB 1: Compact Map + Collapsible Rotation/Targets + Single-Map Monster Control
    // ========================================================================
    function rotationFields(d, change, generator = false) {
      const rot = d.mapRotation;
      const rotStops = rot?.maps || [];
      const limit = generator ? 110 : 12;
      const addStop = generator ? M.addGeneratorStop : M.addRotationStop;
      const picker = generator?.picker || buildSmartMapPicker("", mapId => {
        if (!generator && rotStops.some(s => s.mapId === mapId)) return setStatus("重複地圖請使用輪替產生器。", "error");
        if (mapId) change(cfg => { addStop(cfg, mapId, 10); }, true);
      }, {
        actionLabel: "+ 加站", repeatLabel: generator ? "再加一站" : "",
        keepOpenOnSelect: Boolean(generator), emptyLabel: "+ 搜尋新增輪替站點…",
        disabled: rotStops.length >= limit, activeSet: new Set(rotStops.map(s => s.mapId)),
      });
      if (generator) generator.picker = picker;
      return [
          el("div", { class: "qc-row" }, [
            makeCheckboxRow("啟用輪替", Boolean(rot?.enabled), (v) => change((cfg) => { M.ensureMapRotation(cfg).enabled = v; }, true)),
            el("button", { class: "btn tiny", type: "button", disabled: !d.lockMap || (!generator && rotStops.some(s => s.mapId === d.lockMap)) || rotStops.length >= limit, onClick: () => change((cfg) => { addStop(cfg, d.lockMap, 10); }, true) }, ["+ 加目前圖"]),
          ]),
          picker,
          ...(generator && rotStops.length ? [el("small", { class: "qc-hint" }, ["可連續選圖，拖曳地圖名稱排序，按 ＋ 複製到末站。相鄰站（含首尾）不可同圖。"])] : []),
          ...rotStops.map((st, idx) => el("div", { class: "qc-sk-bar" }, [
            el("span", { class: generator ? "qc-sk-name qc-drag-stop" : "qc-sk-name", title: mapLabel(st.mapId) }, [`${idx + 1}. ${catalogs.mapById.get(st.mapId)?.name || st.mapId}`]),
            el("span", { class: "qc-num-unit" }, [makeNumInput(st.minutes || 10, 1, 1440, (v) => change((cfg) => { cfg.mapRotation.maps[idx].minutes = v; })), "分"]),
            generator && el("button", {
              class: "qc-ico-btn", type: "button", title: "同圖再加一站", "aria-label": "將第 " + (idx + 1) + " 站複製到末站",
              disabled: rotStops.length >= limit || st.mapId === rotStops.at(-1).mapId,
              onClick: () => change(cfg => { addStop(cfg, st.mapId, st.minutes); }, true),
            }, ["＋"]),
            el("button", { class: "qc-ico-btn", type: "button", disabled: idx === 0, onClick: () => change((cfg) => { cfg.mapRotation.maps = M.moveItem(cfg.mapRotation.maps, idx, idx - 1); }, true) }, ["↑"]),
            el("button", { class: "qc-ico-btn", type: "button", disabled: idx === rotStops.length - 1, onClick: () => change((cfg) => { cfg.mapRotation.maps = M.moveItem(cfg.mapRotation.maps, idx, idx + 1); }, true) }, ["↓"]),
            el("button", { class: "qc-ico-btn", type: "button", onClick: () => change((cfg) => { cfg.mapRotation.maps.splice(idx, 1); }, true) }, ["×"]),
          ])),
          el("div", { class: "qc-row" }, [
            makeCheckboxRow("打王延長", rot?.bossWait !== false, (v) => change((cfg) => { M.ensureMapRotation(cfg).bossWait = v; })),
            el("span", { class: "qc-num-unit" }, ["最多", makeNumInput(rot?.bossWaitMin || 10, 1, 60, (v) => change((cfg) => { M.ensureMapRotation(cfg).bossWaitMin = v; })), "分"]),
          ]),
          el("div", { class: "qc-row" }, [
            makeCheckboxRow("MVP 活著留打", Boolean(rot?.stayForMvp), (v) => change((cfg) => { M.ensureMapRotation(cfg).stayForMvp = v; })),
            el("span", { class: "qc-num-unit" }, ["最多", makeNumInput(rot?.stayForMvpMin || 10, 1, 60, (v) => change((cfg) => { M.ensureMapRotation(cfg).stayForMvpMin = v; })), "分"]),
          ]),
          el("div", { class: "qc-row-wrap" }, [
            makeCheckboxRow("打倒 MVP 就換圖", Boolean(rot?.leaveAfterMvp), (v) => change((cfg) => { M.ensureMapRotation(cfg).leaveAfterMvp = v; })),
            makeCheckboxRow("重生中直接跳過", Boolean(rot?.skipMvpDown), (v) => change((cfg) => { M.ensureMapRotation(cfg).skipMvpDown = v; })),
          ]),
      ];
    }

    function openRotationGenerator() {
      const draft = M.clone(qstate.draft);
      const charId = qstate.charId;
      const rot = M.ensureMapRotation(draft);
      const fullRoute = !qstate.editingProfile && M.readChain(qstate.snapshot);
      if (fullRoute) rot.maps = M.clone(fullRoute);
      rot.enabled = true;
      const dialog = el("dialog", { class: "qc-generator", "aria-label": "輪替產生器" });
      const body = el("div", { class: "qc-details-body" });
      const message = el("small", { role: "status" });
      const title = el("strong");
      const cancel = el("button", { type: "button", class: "btn tiny", onClick: () => dialog.close() }, ["取消"]);
      const apply = el("button", { type: "button", class: "btn tiny primary", onClick: async () => {
        if (charId !== qstate.charId || !qstate.open) return dialog.close();
        if (!M.needsChain(draft)) {
          if (fullRoute) {
            qstate.draft.macros = qstate.draft.macros.filter(m => !M.isHandoff(m));
            qstate.draft.lockMap = rot.maps[0].mapId;
            qstate.syncMode = "live";
          }
          qstate.draft.mapRotation = M.clone(rot);
          qstate.openDetails.mapRotation = true;
          dialog.close();
          render();
          return;
        }
        body.inert = partySelect.disabled = apply.disabled = cancel.disabled = true;
        message.textContent = "正在準備串接配置…";
        try {
          if (await applyChain(draft, manualSize)) dialog.close();
          else message.textContent = qstate.statusTone === "error" ? qstate.status : "未套用，路線仍保留。";
        } finally {
          body.inert = partySelect.disabled = apply.disabled = cancel.disabled = false;
        }
      } });
      let manualSize = 0;
      const partyHint = el("small", { class: "qc-hint" });
      const partySelect = makeSelect([["0", "自動偵測"], ...Array.from({ length: 12 }, (_, i) =>
        [String(i + 1), (i + 1) + " 人"])], "0", value => {
          manualSize = Number(value);
          refreshParty();
        });
      let request = 0;
      async function refreshParty() {
        const current = ++request;
        partyHint.textContent = "讀取隊伍名單中…";
        try {
          const count = manualSize || await detectRotationParty(charId);
          if (request !== current) return;
          partyHint.textContent = count > 1 ? count + " 人隊伍，交接需 " + (count - 1) + " 位隊友同圖。" : "單人巡迴，不等待隊友。";
        } catch (err) {
          if (request === current) partyHint.textContent = err.message + "，可手動選人數。";
        }
      }
      const partyBox = el("div", {}, [el("label", { class: "qc-row" }, ["交接人數（含隊長）", partySelect]), partyHint]);
      const generator = {};
      const rows = el("div", { class: "qc-generator-rows" });
      rows.addEventListener("pointerdown", event => {
        const handle = event.target.closest(".qc-drag-stop");
        if (!handle || event.button !== 0 || !event.isPrimary) return;
        event.preventDefault();
        const items = [...rows.querySelectorAll(".qc-sk-bar")];
        const row = handle.closest(".qc-sk-bar");
        const from = items.indexOf(row);
        if (items.length < 2 || from < 0) return;
        const tops = items.map(item => item.getBoundingClientRect().top);
        const scroll = body.scrollTop;
        const bounds = body.getBoundingClientRect();
        const startY = event.clientY;
        let y = startY, to = from, frame;
        const events = new AbortController();
        const options = { signal: events.signal };
        handle.setPointerCapture(event.pointerId);
        row.classList.add("is-dragging");
        function position() {
          const top = Math.max(tops[0], Math.min(tops.at(-1), tops[from] + y - startY + body.scrollTop - scroll));
          row.style.transform = "translateY(" + (top - tops[from]) + "px)";
          let next = 0;
          while (next + 1 < tops.length && top >= (tops[next] + tops[next + 1]) / 2) next++;
          if (next === to) return;
          to = next;
          items.forEach((item, i) => {
            if (i === from) return;
            const slot = i > from && i <= to ? i - 1 : i < from && i >= to ? i + 1 : i;
            item.style.transform = "translateY(" + (tops[slot] - tops[i]) + "px)";
          });
        }
        function tick() {
          const speed = Math.max(-14, Math.min(14, y < bounds.top + 40 ? (y - bounds.top - 40) / 3 :
            y > bounds.bottom - 40 ? (y - bounds.bottom + 40) / 3 : 0));
          if (speed) { body.scrollTop += speed; position(); }
          frame = requestAnimationFrame(tick);
        }
        function finish(e) {
          if (e.pointerId !== event.pointerId) return;
          events.abort();
          cancelAnimationFrame(frame);
          if (e.type === "pointerup") {
            y = e.clientY;
            position();
            rot.maps = M.moveItem(rot.maps, from, to);
          }
          draw();
        }
        handle.addEventListener("pointermove", e => {
          if (e.pointerId === event.pointerId) { y = e.clientY; position(); }
        }, options);
        for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) handle.addEventListener(type, finish, options);
        dialog.addEventListener("close", () => { events.abort(); cancelAnimationFrame(frame); }, options);
        frame = requestAnimationFrame(tick);
      });
      const topControls = el("div");
      function change(mutator, redraw) {
        mutator(draft);
        if (redraw) draw();
      }
      function draw() {
        const scroll = body.scrollTop;
        const chained = M.needsChain(draft);
        title.textContent = "輪替產生器 · " + rot.maps.length + "/110 站";
        apply.textContent = chained ? "套用串接配置" : "帶回地圖輪替";
        apply.disabled = !rot.maps.length;
        message.textContent = "12 站內可帶回面板，重複地圖或超過 12 站會串接。";
        partyBox.hidden = !chained;
        let segments = [];
        if (chained) {
          try {
            const plan = M.rotationPlan(draft, qstate.snapshot.profiles);
            segments = plan.commands.slice(0, -1);
            message.textContent = "串接 " + plan.names.length + " 份（各段 " +
              segments.map(c => c.config.mapRotation.maps.length - 1).join("、") + " 站），末段回到 01。";
          } catch (err) { message.textContent = err.message; apply.disabled = true; }
        }
        if (chained && qstate.editingProfile) { apply.disabled = true; message.textContent = "串接會啟用 01，請從即時設定開啟產生器。"; }
        const [controls, picker, ...fields] = rotationFields(draft, change, generator);
        if (!body.contains(picker)) body.append(topControls, picker, rows);
        picker.refreshStops?.(rot.maps.map(s => s.mapId), rot.maps.length >= 110);
        topControls.replaceChildren(controls);
        rows.replaceChildren(...fields);
        if (segments.length) {
          const stops = rows.querySelectorAll(".qc-sk-bar");
          let start = 0;
          for (const [index, segment] of segments.entries()) {
            // The last map is shared with the next profile and appears only once in the editor.
            const end = start + segment.config.mapRotation.maps.length - 1;
            const range = end === start + 1 ? String(end) : (start + 1) + "–" + end;
            const next = segments[(index + 1) % segments.length].name;
            stops[start].before(el("div", { class: "qc-rotation-split" }, [
              el("strong", {}, ["配置 " + segment.name]),
              el("span", {}, ["第 " + range + " 站"]),
              el("span", {}, [end === stops.length ? "回到 " + next : "交接至 " + next]),
            ]));
            start = end;
          }
        }
        if (fullRoute) topControls.prepend(el("button", { class: "btn tiny", type: "button", onClick: () => {
          rot.maps = M.clone(fullRoute);
          rot.enabled = true;
          draw();
        } }, ["還原完整巡迴（" + fullRoute.length + " 站）"]));
        body.scrollTop = scroll;
      }
      dialog.append(title, partyBox, body, message, el("div", { class: "qc-row" }, [cancel, apply]));
      dialog.addEventListener("cancel", e => { if (cancel.disabled) e.preventDefault(); });
      dialog.addEventListener("close", () => dialog.remove(), { once: true });
      document.body.append(dialog);
      draw();
      dialog.showModal();
      void refreshParty();
    }

    function buildMapTab() {
      const d = qstate.draft;
      const rot = d.mapRotation;
      const rotStops = rot?.maps || [];

      const fullRoute = M.readChain(qstate.snapshot);
      const rotDet = el("details", { class: "qc-details", open: Boolean(qstate.openDetails.mapRotation) }, [
        el("summary", { onClick: () => { qstate.openDetails.mapRotation = !rotDet.open; } }, [
          "地圖輪替（" + (rot?.enabled ? "啟用" : "關閉") + " · " + rotStops.length + "/12 站）",
          el("span", { style: "font-size:11px;color:var(--dim)" }, ["▾"]),
        ]),
        el("div", { class: "qc-details-body" }, [
          el("button", { class: "btn tiny primary", type: "button", disabled: qstate.busy || qstate.batchBusy,
            onClick: openRotationGenerator }, ["輪替產生器（最多 110 站）"]),
          !qstate.editingProfile && el("div", { class: "qc-row-wrap" }, [
            el("button", { class: "btn tiny", type: "button", disabled: qstate.busy || qstate.batchBusy,
              title: "複製目前已套用的完整巡迴，不包含尚未儲存的草稿", onClick: copyLeaderRotation }, ["複製隊長輪替"]),
            el("button", { class: "btn tiny", type: "button", disabled: qstate.busy || qstate.batchBusy,
              onClick: pasteLeaderRotation }, ["貼上隊長輪替"]),
          ]),
          ...(fullRoute && !M.needsChain(d) ? [el("button", {
            class: "btn tiny", type: "button", disabled: qstate.busy || qstate.batchBusy,
            onClick: async () => {
              const memory = M.followerMemory(qstate.snapshot, bridge.getCurrentAccount?.(), qstate.charId, qstate.charName);
              if (!memory) return setStatus("請先套用從 01 依序串接的隊長巡迴。", "error");
              if (qstate.syncClipboard && !window.confirm("以已儲存的隊長巡迴取代目前的跨帳號記憶？")) return;
              if (await persistSyncClipboard(memory) === false) return;
              openBatchPanel("clipboard");
              qstate.clipChars.delete(String(qstate.charId));
              qstate.batchLog = "已記住隊員巡迴，可勾選隊員或換帳號後從同步套用。";
              render();
            },
          }, ["📌 記住隊員巡迴"])] : []),
          ...rotationFields(d, updateDraft),
        ]),
      ]);

      const targetsDet = el("details", { class: "qc-details", open: Boolean(qstate.openDetails.targetsCard) }, [
        el("summary", { onClick: () => { qstate.openDetails.targetsCard = !targetsDet.open; } }, [
          `選怪過濾・白黑名單・引怪數（引 ${d.lureCount ?? 3} 隻）`,
          el("span", { style: "font-size:11px;color:var(--dim)" }, ["▾"]),
        ]),
        el("div", { class: "qc-details-body" }, [
          el("div", { class: "qc-row" }, [
            makeCheckboxRow("略過主動怪", d.targets.avoidAggressive, (v) => updateDraft((cfg) => { cfg.targets.avoidAggressive = v; })),
            makeSelect([["arrival", "先到先打"], ["exp", "高經驗優先"], ["loot", "掉落優先"]], d.targets.priority, (v) => updateDraft((cfg) => { cfg.targets.priority = v; })),
          ]),
          el("div", { class: "qc-grid-2" }, [
            el("label", { class: "qc-field" }, ["怪物最低 Lv", makeNumInput(d.targets.minLv, 0, 99, (v) => updateDraft((cfg) => { cfg.targets.minLv = v; }))]),
            el("label", { class: "qc-field" }, ["怪物最高 Lv", makeNumInput(d.targets.maxLv, 0, 99, (v) => updateDraft((cfg) => { cfg.targets.maxLv = v; }))]),
          ]),
          el("div", { class: "qc-row" }, ["引怪聚怪數 (2~20)", makeNumInput(d.lureCount ?? 3, 2, 20, (v) => updateDraft((cfg) => { cfg.lureCount = v; }))]),
          el("div", { class: "qc-field" }, [
            `白名單（只打這些怪 · ${d.targets.whitelist.length}）`,
            ...buildMonsterListPicker(d.targets.whitelist, (id) => updateDraft((cfg) => { cfg.targets.whitelist = M.toggleIdInList(cfg.targets.whitelist, id); }, true), "+ 加入白名單怪物…"),
          ]),
          el("div", { class: "qc-field" }, [
            `黑名單（略過這些怪 · ${d.targets.blacklist.length}）`,
            ...buildMonsterListPicker(d.targets.blacklist, (id) => updateDraft((cfg) => { cfg.targets.blacklist = M.toggleIdInList(cfg.targets.blacklist, id); }, true), "+ 加入黑名單怪物…"),
          ]),
        ]),
      ]);

      const sw = catalogs.worldSwitches;
      const openMapCount = catalogs.maps.filter((m) => M.isMapOpenInWorld(m.id, sw)).length;
      const closedSelected = [];
      if (d.lockMap && !M.isMapOpenInWorld(d.lockMap, sw)) closedSelected.push(catalogs.mapById.get(d.lockMap)?.name || d.lockMap);
      for (const st of rotStops) {
        if (st?.mapId && !M.isMapOpenInWorld(st.mapId, sw)) {
          const nm = catalogs.mapById.get(st.mapId)?.name || st.mapId;
          if (!closedSelected.includes(nm)) closedSelected.push(nm);
        }
      }

      const mapCard = el("div", { class: "qc-card" }, [
        el("div", { class: "qc-card-title" }, [
          "掛機地圖",
          el("button", { class: "btn tiny", type: "button", disabled: !d.lockMap || qstate.busy, onClick: () => runInstantCommand({ type: "selectMap", mapId: d.lockMap }, `切換地圖至 ${mapLabel(d.lockMap)}`) }, ["立即切圖"]),
        ]),
        buildSmartMapPicker(d.lockMap, (mapId) => updateDraft((cfg) => {
          cfg.lockMap = mapId;
          qstate.mc.mapId = mapId;
          qstate.loot.mapId = mapId;
        }, true), { emptyLabel: "選擇掛機地圖…", compact: false }),
        el("div", { class: "qc-stage-bar" }, [
          el("span", {
            class: "qc-stage-info",
            title: sw.source === "live" ? "已從 playpq.com 即時偵測目前開放階段" : "使用本機快取／預設開放階段（點右側 ↻ 可立即重抓）",
          }, [`🌐 ${M.getStageLabel(sw.stage)} · ${openMapCount}/${catalogs.maps.length} 張`]),
          el("div", { class: "qc-row-wrap" }, [
            makeCheckboxRow("顯示未開放", qstate.showClosedMaps, (v) => { qstate.showClosedMaps = v; render(); }),
            el("button", {
              type: "button",
              class: "qc-ico-btn",
              title: "立即從 playpq.com 重新偵測目前開放地圖",
              disabled: qstate.detectingStage,
              onClick: async () => {
                await detectLiveWorldSwitches(true);
                setStatus(`✓ 已更新開放地圖狀態：${M.getStageLabel(catalogs.worldSwitches.stage)}`, "ok");
                render();
              },
            }, ["↻"]),
          ]),
        ]),
        closedSelected.length
          ? el("p", { class: "qc-discard-warn" }, [`⚠ 設定包含目前尚未開放的地圖：${closedSelected.join("、")}（伺服器可能拒絕存檔）`])
          : null,
        rotDet,
        targetsDet,
      ]);

      // Pill-Based Monster Control Panel (Defaults to SINGLE-MAP mapOverrides!)
      const mc = qstate.mc;
      const activeMapId = mc.mapId || d.lockMap || "";
      const activeMap = catalogs.mapById.get(activeMapId);
      const isMapScope = mc.scope === "mapOverride";
      const overrideCount = Array.isArray(d.mapOverrides) ? d.mapOverrides.length : 0;
      const getActiveRules = (cfg = d) => (isMapScope ? M.getMapOverrideMonsterRules(cfg, activeMapId) : (cfg.monsterRules || []));
      const writeActiveRules = (cfg, nextRules) => {
        if (isMapScope) return M.setMapOverrideMonsterRules(cfg, activeMapId, nextRules);
        cfg.monsterRules = nextRules;
        return { ok: true };
      };

      const MC_ACTIONS = [["", "預設"], ["attack", "主動"], ["priority", "優先"], ["defend", "不主動"], ["lure", "引怪"]];
      const MC_ESCAPES = [["", "不逃", "不逃"], ["sight", "見面", "見面逃"], ["attacked", "被打", "被打逃"], ["afterTarget", "打完", "打完再逃"]];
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
          const boss = S?.isFlyKing(id) ? "mvp" : meta?.boss || (mapEntry?.kind === "mvp" || mapEntry?.kind === "boss" ? mapEntry.kind : "");
          out.push({ id: nid, name: meta?.name || mapEntry?.name || monsterName(nid), lv: meta?.lv || 0, aggro: Boolean(meta?.aggro), boss, onMap: mapMonIds.has(nid), rule: ruleById.get(nid) || null });
        };
        if (mc.searchAll) {
          (activeMap?.monsters || []).forEach((m) => pushMon(m.id, m));
          curRules.forEach((r) => pushMon(r.monsterId));
          catalogs.monsters.forEach((m) => pushMon(m.id));
        } else {
          curRules.forEach((r) => pushMon(r.monsterId));
          (activeMap?.monsters || []).forEach((m) => pushMon(m.id, m));
        }
        return out;
      };

      const filterCandidates = (pool) => {
        const kw = String(mc.query || "").trim();
        return pool.filter((item) => {
          if (mc.filter === "map" && !item.onMap) return false;
          if (mc.filter === "configured" && !item.rule) return false;
          if (mc.filter === "boss" && !item.boss) return false;
          if (mc.filter === "aggro" && !item.aggro) return false;
          if (kw) {
            const sc = S ? S.scoreTextMatch(kw, item.name, [String(item.id), item.boss]) : (item.name.includes(kw) || String(item.id).includes(kw) ? 60 : 0);
            if (sc <= 0) return false;
          }
          return true;
        });
      };

      const countPill = el("span", { class: "qc-pill-tag" });
      const shownCountEl = el("span", { style: "font-size:11px;color:var(--dim);font-weight:600" });
      const mcMsgEl = el("p", { class: "qc-mc-inline-msg", "data-tone": mc.msgTone || "", hidden: !mc.msg }, [mc.msg]);
      const setMcMsg = (text, tone = "ok") => {
        mc.msg = text || "";
        mc.msgTone = tone || "";
        const liveEl = container?.querySelector("#qc-mc-msg") || mcMsgEl;
        if (liveEl) {
          liveEl.textContent = mc.msg;
          liveEl.dataset.tone = mc.msgTone;
          liveEl.hidden = !mc.msg;
        }
        if (mc.msg) scheduleMsgAutoClear("mc", tone, () => setMcMsg("", ""));
        else scheduleMsgAutoClear("mc", "", () => {});
      };
      mcMsgEl.id = "qc-mc-msg";
      mcMsgEl.title = "點擊關閉提示";
      mcMsgEl.style.cursor = "pointer";
      mcMsgEl.addEventListener("click", () => setMcMsg("", ""));
      const listContainer = el("div", { class: "qc-mc-table" });
      let lastVisibleItems = [];

      function rebuildMcList() {
        const curRules = getActiveRules(d);
        countPill.textContent = isMapScope ? `本圖已設 ${curRules.length}` : `全域已設 ${curRules.length}`;
        const filtered = filterCandidates(buildCandidatePool());
        lastVisibleItems = filtered;
        const limit = mc.searchAll && !mc.query.trim() ? 60 : 120;
        const shown = filtered.slice(0, limit);
        shownCountEl.textContent = `${shown.length}/${filtered.length}`;
        listContainer.replaceChildren();
        if (!shown.length) {
          listContainer.append(el("div", { class: "qc-mc-empty" }, ["無符合怪物，可切換地圖或勾選搜尋全伺服器"]));
          return;
        }
        for (const item of shown) {
          const r = item.rule;
          const curAct = r ? r.action : "";
          const curEsc = r?.escape || "";
          const curWeight = r?.weight ?? 1;
          const advKey = `mc_adv_${isMapScope ? activeMapId : "g"}_${item.id}`;
          const hasAdv = Boolean(r && ((r.weight !== undefined && r.weight !== 1) || r.minBaseLv || r.hpAbove || r.spAbove));
          const advOpen = Boolean(qstate.openDetails[advKey]);
          const patchThis = (patch) => {
            let writeRes = { ok: true };
            updateDraft((cfg) => {
              writeRes = writeActiveRules(cfg, M.applyMonsterControlPatch(getActiveRules(cfg), item.id, patch));
            }, false);
            if (!writeRes?.ok) {
              setMcMsg("單圖覆寫已達 12 筆上限，請先釋出舊圖或改切全域", "error");
              setStatus("單圖覆寫已達 12 筆上限，請先釋出舊圖或改切全域", "error");
              render();
              return;
            }
            const scopeTag = isMapScope ? `本圖` : `全域`;
            if (patch.action !== undefined) {
              const actTxt = (MC_ACTIONS.find((x) => x[0] === patch.action) || ["", "預設"])[1];
              setMcMsg(`✓ ${item.name} 已設為「${actTxt}」（${scopeTag}）`, "ok");
            } else if (patch.escape !== undefined) {
              const escTxt = (MC_ESCAPES.find((x) => x[0] === patch.escape) || ["", "不逃", "不逃"])[2];
              setMcMsg(`✓ ${item.name} 逃生已設為「${escTxt}」（${scopeTag}）`, "ok");
            }
            rebuildMcList();
          };
          listContainer.append(el("div", { class: `qc-mc-tr${r ? " is-configured" : ""}` }, [
            el("div", { class: "qc-mc-r1" }, [
              el("div", { class: "qc-mc-title" }, [
                el("span", { class: "qc-mc-name", title: `${item.name} (#${item.id})` }, [item.name]),
                item.lv ? el("span", { class: "qc-mc-lv" }, [`${item.lv}`]) : null,
                item.boss === "mvp" ? el("span", { class: "qc-mc-tag is-mvp" }, ["MVP"]) : null,
                item.boss === "boss" ? el("span", { class: "qc-mc-tag is-boss" }, ["Boss"]) : null,
                item.aggro ? el("span", { class: "qc-mc-tag is-aggro", title: "主動怪" }, ["主"]) : null,
                !item.onMap && activeMap ? el("span", { class: "qc-mc-tag is-other", title: "他圖怪物" }, ["他"]) : null,
              ]),
              el("div", { class: "qc-mc-r1-right" }, [
                el("div", { class: "qc-seg is-esc" }, MC_ESCAPES.map(([val, shortLbl, fullLbl]) => el("button", {
                  type: "button",
                  title: `逃生：${fullLbl}`,
                  class: `qc-seg-btn${curEsc === val ? (val === "" ? " is-active is-default" : " is-active is-escape") : ""}`,
                  onClick: () => patchThis({ escape: val }),
                }, [shortLbl]))),
                el("button", {
                  type: "button",
                  class: `qc-mc-wt-btn${hasAdv ? " has-adv" : ""}${advOpen ? " is-open" : ""}`,
                  title: "設定圍攻權重與進階門檻（Lv / HP / SP）",
                  onClick: () => { qstate.openDetails[advKey] = !advOpen; rebuildMcList(); },
                }, [`重${curWeight}${hasAdv ? "●" : ""}`]),
              ]),
            ]),
            el("div", { class: "qc-seg is-full" }, MC_ACTIONS.map(([val, label]) => el("button", {
              type: "button",
              class: `qc-seg-btn${curAct === val ? (val === "" ? " is-active is-default" : " is-active") : ""}`,
              onClick: () => patchThis({ action: val }),
            }, [label]))),
            advOpen ? el("div", { class: "qc-mc-adv-box" }, [
              el("div", { class: "qc-grid-2" }, [
                el("label", { class: "qc-field" }, [
                  "圍攻權重（預設 1）",
                  el("input", {
                    type: "number", step: "0.5", min: 0, max: 10, class: "qc-input-num", value: curWeight,
                    onChange: (e) => { const n = Number(e.target.value); if (Number.isFinite(n)) patchThis({ weight: n }); },
                  }),
                ]),
                el("label", { class: "qc-field" }, ["最低 Base Lv", makeNumInput(r?.minBaseLv || 0, 0, 99, (v) => updateDraft((cfg) => { writeActiveRules(cfg, M.applyMonsterControlPatch(getActiveRules(cfg), item.id, { minBaseLv: v })); }))]),
                el("label", { class: "qc-field" }, ["HP ≥ %", makeNumInput(r?.hpAbove || 0, 0, 100, (v) => updateDraft((cfg) => { writeActiveRules(cfg, M.applyMonsterControlPatch(getActiveRules(cfg), item.id, { hpAbove: v })); }))]),
                el("label", { class: "qc-field" }, ["SP ≥ %", makeNumInput(r?.spAbove || 0, 0, 100, (v) => updateDraft((cfg) => { writeActiveRules(cfg, M.applyMonsterControlPatch(getActiveRules(cfg), item.id, { spAbove: v })); }))]),
              ]),
            ]) : null,
          ]));
        }
      }

      const runMcBatch = (preset) => {
        if (isMapScope && !activeMapId) {
          setMcMsg("請先選擇一張地圖再套用單圖覆寫", "warn");
          return;
        }
        if (!lastVisibleItems.length) {
          setMcMsg("目前篩選沒有可套用的怪物", "warn");
          return;
        }
        if (preset === "mvp_escape" || preset === "mvp_skip") {
          const bossCount = lastVisibleItems.filter((m) => m.boss === "mvp" || m.boss === "boss").length;
          if (!bossCount) {
            setMcMsg("目前顯示的怪物中沒有 MVP／Boss（無須設定）", "warn");
            return;
          }
        }
        if (preset !== "clear") {
          const ids = new Set(getActiveRules(d).map(r => Number(r.monsterId)));
          for (const m of lastVisibleItems) {
            const boss = [m.boss, m.kind].some(k => k === "mvp" || k === "boss");
            if (preset === "lure_mode" && boss) continue;
            if ((preset === "mvp_skip" || preset === "mvp_escape") && !boss) continue;
            ids.add(Number(m.id));
          }
          if (ids.size > 200) {
            setMcMsg("套用後將超過 200 筆規則上限，請縮小篩選範圍", "warn");
            return;
          }
        }
        let writeRes = { ok: true };
        updateDraft((cfg) => {
          writeRes = writeActiveRules(cfg, M.applyBatchMonsterPreset(getActiveRules(cfg), lastVisibleItems, preset));
          if (writeRes?.ok) {
            if (preset === "assist_only") cfg.partyAssist = true;
            if (preset === "lure_mode") cfg.lureCount = Math.max(3, cfg.lureCount || 3);
          }
        }, false);
        if (!writeRes?.ok) {
          setMcMsg("單圖覆寫已達 12 筆上限，請先釋出舊圖或改切全域", "error");
          setStatus("單圖覆寫已達 12 筆上限，請先釋出舊圖或改切全域", "error");
          render();
          return;
        }
        const scopeLabel = isMapScope ? `本圖` : "全域";
        const count = lastVisibleItems.length;
        if (preset === "lure_mode") {
          const nonBoss = lastVisibleItems.filter((m) => m.boss !== "mvp" && m.boss !== "boss").length;
          setMcMsg(`✓ 已將${scopeLabel} ${nonBoss} 隻怪物設為「引怪」`, "ok");
          setStatus(`✓ 已對${scopeLabel}套用引怪模式（非王怪 ${nonBoss} 隻設為引怪）`, "ok");
        } else if (preset === "assist_only") {
          setMcMsg(`✓ 已將${scopeLabel} ${count} 隻怪物設為「不主動（只協助）」`, "ok");
          setStatus(`✓ 已對${scopeLabel}套用只協助不主動打怪（已開啟組隊協助）`, "ok");
        } else if (preset === "all_sight") {
          setMcMsg(`✓ 已將${scopeLabel} ${count} 隻怪物設為「見面逃」`, "ok");
        } else if (preset === "mvp_escape") {
          const bc = lastVisibleItems.filter((m) => m.boss === "mvp" || m.boss === "boss").length;
          setMcMsg(`✓ 已將${scopeLabel} ${bc} 隻 MVP／Boss 設為「見面逃」`, "ok");
        } else if (preset === "mvp_skip") {
          const bc = lastVisibleItems.filter((m) => m.boss === "mvp" || m.boss === "boss").length;
          setMcMsg(`✓ 已將${scopeLabel} ${bc} 隻 MVP／Boss 設為「跳過（不主動／不逃）」`, "ok");
        } else if (preset === "all_priority") {
          setMcMsg(`✓ 已將${scopeLabel} ${count} 隻怪物設為「優先」`, "ok");
        } else if (preset === "clear") {
          setMcMsg(`✓ 已清除${scopeLabel} ${count} 隻怪物規則`, "ok");
        }
        rebuildMcList();
      };

      const mcCapBox = isMapScope ? buildMapOverrideCapBox(
        d,
        activeMapId,
        () => { mc.scope = "global"; setMcMsg("已切換至全域怪物控制", "ok"); render(); },
        (_mid, lbl, stashed) => { setMcMsg(stashed ? `✓ 已將「${lbl}」暫存並釋出，現在可設定本圖` : `✓ 已釋出「${lbl}」，現在可設定本圖`, "ok"); render(); }
      ) : null;

      const mcOvBar = isMapScope ? buildMapOverridesQuickBar(
        d,
        activeMapId,
        "monsters",
        (mid) => { mc.mapId = mid; mc.msg = ""; render(); },
        (txt, tone) => setMcMsg(txt, tone)
      ) : null;

      const mcStashBox = isMapScope ? buildMapOverrideStashBox(
        d,
        activeMapId,
        (mid) => { mc.mapId = mid; },
        (txt, tone) => setMcMsg(txt, tone)
      ) : null;

      const monCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, ["怪物控制面板", countPill]),
        el("div", { class: "qc-mc-scope" }, [
          el("button", { type: "button", class: `qc-mc-scope-btn${isMapScope ? " is-active" : ""}`, onClick: () => { mc.scope = "mapOverride"; if (!mc.mapId) mc.mapId = d.lockMap || ""; mc.msg = ""; render(); } }, [`${isMapScope ? "◉" : "○"} 單圖覆寫 (${overrideCount}/12)`]),
          el("button", { type: "button", class: `qc-mc-scope-btn${!isMapScope ? " is-active" : ""}`, onClick: () => { mc.scope = "global"; mc.msg = ""; render(); } }, [`${!isMapScope ? "◉" : "○"} 全域怪物控制`]),
        ]),
        buildSmartMapPicker(activeMapId, (mid) => { mc.mapId = mid; mc.msg = ""; render(); }, { emptyLabel: "選擇單一地圖…" }),
        mcOvBar,
        mcCapBox,
        mcStashBox,
        el("div", { class: "qc-mc-filter-row" }, [
          el("input", { type: "search", class: "qc-search", placeholder: "搜尋怪物名稱或 ID…", value: mc.query, onInput: (e) => { mc.query = e.target.value; rebuildMcList(); } }),
          makeSelect([["all", "全部"], ["map", "本圖"], ["configured", "已設"], ["boss", "王/MVP"], ["aggro", "主動"]], mc.filter, (v) => { mc.filter = v; rebuildMcList(); }),
        ]),
        el("div", { class: "qc-row" }, [
          makeCheckboxRow(`全伺服器（${catalogs.monsters.length}）`, mc.searchAll, (v) => { mc.searchAll = v; rebuildMcList(); }),
          shownCountEl,
        ]),
        el("div", { class: "qc-mc-batch qc-monster-presets" }, [
          el("button", { type: "button", class: "qc-mc-batch-btn is-accent", onClick: () => runMcBatch("lure_mode") }, ["一鍵引怪"]),
          el("button", { type: "button", class: "qc-mc-batch-btn is-accent", onClick: () => runMcBatch("assist_only") }, ["一鍵只協助"]),
          el("button", { type: "button", class: "qc-mc-batch-btn", onClick: () => runMcBatch("all_sight") }, ["見面逃"]),
          el("button", { type: "button", class: "qc-mc-batch-btn", onClick: () => runMcBatch("mvp_escape") }, ["王見面逃"]),
          el("button", { type: "button", class: "qc-mc-batch-btn", onClick: () => runMcBatch("mvp_skip") }, ["跳過王"]),
          el("button", { type: "button", class: "qc-mc-batch-btn", onClick: () => runMcBatch("all_priority") }, ["全優先"]),
          el("button", { type: "button", class: "qc-mc-batch-btn is-danger", onClick: () => runMcBatch("clear") }, ["清除"]),
        ]),
        mcMsgEl,
        listContainer,
      ]);
      rebuildMcList();

      return [mapCard, monCard];
    }

    // ========================================================================
    // TAB 2: Compact Recovery & Escape (Zero chip clouds!)
    // ========================================================================
    function buildRecoveryAndEscapeTab() {
      const d = qstate.draft;
      const esc = d.escape;

      const makePotionRow = (title, obj, filterCats, recMode, key) => el("div", { class: "qc-field" }, [
        el("div", { class: "qc-row" }, [
          makeCheckboxRow(title, obj.enabled, (v) => updateDraft((cfg) => { cfg[key].enabled = v; })),
          key !== "buffPotion" ? el("span", { class: "qc-num-unit" }, ["<", makeNumInput(obj.belowPercent, 1, 99, (v) => updateDraft((cfg) => { cfg[key].belowPercent = v; })), "%"]) : null,
        ]),
        buildSelectedItemPills(obj.items, (id) => updateDraft((cfg) => { cfg[key].items = M.toggleIdInList(cfg[key].items, id); }, true)),
        buildSmartItemSinglePicker(0, recMode, (id) => updateDraft((cfg) => { cfg[key].items = M.toggleIdInList(cfg[key].items, id); }, true), { filterCats, actionLabel: "+ 加", emptyLabel: `+ 搜尋新增${title}…`, activeSet: new Set(obj.items.map(String)) }),
      ]);

      const potionCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, ["自動喝水與增益藥水"]),
        makePotionRow("HP 藥水", d.hpPotion, ["hp", "hpsp"], "hp", "hpPotion"),
        makePotionRow("SP 藥水", d.spPotion, ["sp", "hpsp"], "sp", "spPotion"),
        makePotionRow("增益藥水", d.buffPotion, ["buff"], "buff", "buffPotion"),
      ]);

      const cureMode = d.cureItems === undefined ? "auto" : d.cureItems.length === 0 ? "off" : "custom";
      const cureCard = el("div", { class: "qc-card" }, [
        el("div", { class: "qc-row" }, [
          el("strong", { style: "font-size:12px" }, ["解除異常狀態道具"]),
          makeSelect([["auto", "自動用背包"], ["custom", "僅用清單"], ["off", "停用"]], cureMode, (v) => updateDraft((cfg) => {
            if (v === "auto") delete cfg.cureItems;
            else if (v === "off") cfg.cureItems = [];
            else cfg.cureItems = cfg.cureItems?.length ? cfg.cureItems : [506, 525];
          }, true)),
        ]),
        ...(cureMode === "custom" ? [
          buildSelectedItemPills(d.cureItems, (id) => updateDraft((cfg) => { cfg.cureItems = M.toggleIdInList(cfg.cureItems, id); }, true)),
          buildSmartItemSinglePicker(0, "cure", (id) => updateDraft((cfg) => { cfg.cureItems = M.toggleIdInList(cfg.cureItems, id); }, true), { filterCats: ["consumable", "hpsp"], actionLabel: "+ 加", emptyLabel: "+ 搜尋解異常道具…", activeSet: new Set(d.cureItems.map(String)) }),
        ] : []),
      ]);

      const sitDet = el("details", { class: "qc-details", open: Boolean(qstate.openDetails.sitCard) }, [
        el("summary", { onClick: () => { qstate.openDetails.sitCard = !sitDet.open; } }, [`坐下回復（${d.sit.enabled ? "啟用" : "關閉"}）`, el("span", { style: "font-size:11px;color:var(--dim)" }, ["▾"])]),
        el("div", { class: "qc-details-body" }, [
          makeCheckboxRow("啟用坐下休息", d.sit.enabled, (v) => updateDraft((cfg) => { cfg.sit.enabled = v; })),
          el("div", { class: "qc-grid-2" }, [
            el("label", { class: "qc-field" }, ["HP < % 坐下", makeNumInput(d.sit.hpBelow, 0, 99, (v) => updateDraft((cfg) => { cfg.sit.hpBelow = v; }))]),
            el("label", { class: "qc-field" }, ["HP ≥ % 起身", makeNumInput(d.sit.hpUntil, 1, 100, (v) => updateDraft((cfg) => { cfg.sit.hpUntil = v; }))]),
            el("label", { class: "qc-field" }, ["SP < % 坐下", makeNumInput(d.sit.spBelow, 0, 99, (v) => updateDraft((cfg) => { cfg.sit.spBelow = v; }))]),
            el("label", { class: "qc-field" }, ["SP ≥ % 起身", makeNumInput(d.sit.spUntil, 0, 100, (v) => updateDraft((cfg) => { cfg.sit.spUntil = v; }))]),
          ]),
          el("div", { class: "qc-row" }, [
            "順序", makeSelect([["itemFirst", "先喝藥水"], ["skillFirst", "先放回復技"]], d.recovery.order, (v) => updateDraft((cfg) => { cfg.recovery.order = v; })),
            el("span", { class: "qc-num-unit" }, ["遲滯", makeNumInput(d.recovery.hysteresis, 0, 50, (v) => updateDraft((cfg) => { cfg.recovery.hysteresis = v; })), "%"]),
          ]),
        ]),
      ]);

      const escapeActions = resolveActionOptions(ESCAPE_ACTION_BASE);
      const dangerActions = resolveActionOptions(DANGER_ACTION_BASE);
      const escapeCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, ["逃生與安全防護"]),
        el("div", { class: "qc-row" }, [el("span", { class: "qc-num-unit" }, ["低 HP", makeNumInput(esc.lowHp.belowPercent, 1, 99, (v) => updateDraft((cfg) => { cfg.escape.lowHp.belowPercent = v; })), "%"]), makeSelect(escapeActions, esc.lowHp.action, (v) => updateDraft((cfg) => { cfg.escape.lowHp.action = v; }))]),
        el("div", { class: "qc-row" }, [el("span", { class: "qc-num-unit" }, ["被圍攻", makeNumInput(d.siegeThreshold, 1, 20, (v) => updateDraft((cfg) => { cfg.siegeThreshold = v; })), "隻"]), makeSelect(escapeActions, esc.siege, (v) => updateDraft((cfg) => { cfg.escape.siege = v; }))]),
        el("div", { class: "qc-row" }, ["危險怪", makeSelect(dangerActions, esc.danger, (v) => updateDraft((cfg) => { cfg.escape.danger = v; }))]),
        el("div", { class: "qc-row-wrap" }, [
          makeCheckboxRow("避開 MVP", esc.avoidMvp, (v) => updateDraft((cfg) => { cfg.escape.avoidMvp = v; })),
          makeCheckboxRow("回城逃生自動重返", d.autoReturnAfterWing, (v) => updateDraft((cfg) => { cfg.autoReturnAfterWing = v; })),
        ]),
        el("details", { class: "qc-details", open: Boolean(qstate.openDetails.escAdv) }, [
          el("summary", { onClick: (e) => { qstate.openDetails.escAdv = !e.currentTarget.parentElement.open; } }, ["進階逃生（等級差／低 SP／重擊／連 Miss）", el("span", { style: "font-size:11px;color:var(--dim)" }, ["▾"])]),
          el("div", { class: "qc-details-body" }, [
            el("div", { class: "qc-grid-2" }, [
              el("label", { class: "qc-field" }, ["危險等級差", makeNumInput(esc.dangerLvGap, 0, 99, (v) => updateDraft((cfg) => { cfg.escape.dangerLvGap = v; }))]),
              el("label", { class: "qc-field" }, ["先撿秒數", makeNumInput(esc.lootFirstSec, 0, 60, (v) => updateDraft((cfg) => { cfg.escape.lootFirstSec = v; }))]),
            ]),
            el("div", { class: "qc-row" }, [el("span", { class: "qc-num-unit" }, ["無怪", makeNumInput(esc.searchTimeoutSec, 1, 300, (v) => updateDraft((cfg) => { cfg.escape.searchTimeoutSec = v; })), "秒"]), makeSelect(escapeActions, esc.noTarget, (v) => updateDraft((cfg) => { cfg.escape.noTarget = v; }))]),
            el("div", { class: "qc-row" }, [el("span", { class: "qc-num-unit" }, ["低 SP", makeNumInput(esc.lowSp?.belowPercent || 10, 1, 99, (v) => updateDraft((cfg) => { cfg.escape.lowSp = { action: cfg.escape.lowSp?.action || "none", belowPercent: v }; })), "%"]), makeSelect(escapeActions, esc.lowSp?.action || "none", (v) => updateDraft((cfg) => { if (v === "none") delete cfg.escape.lowSp; else cfg.escape.lowSp = { action: v, belowPercent: cfg.escape.lowSp?.belowPercent || 10 }; }))]),
            el("div", { class: "qc-row" }, [el("span", { class: "qc-num-unit" }, ["重擊 ≥", makeNumInput(esc.bigHit?.damage || 3000, 1, 999999, (v) => updateDraft((cfg) => { cfg.escape.bigHit = { action: cfg.escape.bigHit?.action || "none", damage: v }; }), true)]), makeSelect(escapeActions, esc.bigHit?.action || "none", (v) => updateDraft((cfg) => { if (v === "none") delete cfg.escape.bigHit; else cfg.escape.bigHit = { action: v, damage: cfg.escape.bigHit?.damage || 3000 }; }))]),
            el("div", { class: "qc-row" }, [el("span", { class: "qc-num-unit" }, ["連 Miss ≥", makeNumInput(esc.missStreak?.count || 5, 1, 99, (v) => updateDraft((cfg) => { cfg.escape.missStreak = { action: cfg.escape.missStreak?.action || "none", count: v }; })), "次"]), makeSelect(escapeActions, esc.missStreak?.action || "none", (v) => updateDraft((cfg) => { if (v === "none") delete cfg.escape.missStreak; else cfg.escape.missStreak = { action: v, count: cfg.escape.missStreak?.count || 5 }; }))]),
          ]),
        ]),
      ]);

      return [potionCard, cureCard, sitDet, escapeCard];
    }

    // ========================================================================
    // TAB 3: Enhanced Drop Manager (Tampermonkey parity) + Optimized Supply Tab
    // ========================================================================
    function buildItemsTab() {
      const d = qstate.draft;
      const lt = qstate.loot;
      const sup = qstate.supply;
      const subTabs = el("div", { class: "qc-subtabs", role: "tablist" }, [
        el("button", {
          type: "button",
          class: `qc-subtab${qstate.itemsSubTab === "drops" ? " is-active" : ""}`,
          role: "tab",
          "aria-selected": String(qstate.itemsSubTab === "drops"),
          onClick: () => { qstate.itemsSubTab = "drops"; render(); },
        }, ["📦 掉落物管理"]),
        el("button", {
          type: "button",
          class: `qc-subtab${qstate.itemsSubTab === "supply" ? " is-active" : ""}`,
          role: "tab",
          "aria-selected": String(qstate.itemsSubTab === "supply"),
          onClick: () => { qstate.itemsSubTab = "supply"; render(); },
        }, ["🎒 補給與存倉"]),
      ]);

      if (qstate.itemsSubTab === "supply") {
        return [subTabs, ...buildSupplySubTab(d, sup)];
      }
      return [subTabs, ...buildDropsSubTab(d, lt)];
    }

    function buildDropsSubTab(d, lt) {
      const activeMapId = lt.mapId || d.lockMap || "";
      const isMapScope = lt.scope === "mapOverride";
      const scopeMapId = isMapScope ? activeMapId : "";
      const overrideCount = Array.isArray(d.mapOverrides) ? d.mapOverrides.length : 0;

      const dropCatalog = catalogs.dropCatalog;
      const getRotMapIds = () => {
        const list = (d.mapRotation?.maps || []).map((s) => (typeof s === "string" ? s : s?.mapId)).filter(Boolean);
        return list.length ? [...new Set(list)] : (activeMapId ? [activeMapId] : []);
      };

      // Build drop lookup map for the currently selected single map (needed for map-scoped gating)
      const activeMapDrops = activeMapId && dropCatalog
        ? M.buildDropItemsForMaps(dropCatalog, [activeMapId])
        : (catalogs.mapDrops[activeMapId] || []).map(([id, pct, isCard]) => {
            const meta = catalogs.itemById.get(Number(id));
            return {
              id: Number(id),
              name: meta?.name || String(id),
              cat: isCard ? "card" : (meta?.dropCat || meta?.cat || "etc"),
              sell: meta?.sell || 0,
              isCard: Boolean(isCard),
              maxRate: Math.round((Number(pct) || 0) * 100),
              sources: [],
            };
          });
      const activeDropIds = new Set(activeMapDrops.map((r) => r.id));

      const makeItemRowById = (id, byIdMap = null) => {
        if (byIdMap && byIdMap.has(id)) return byIdMap.get(id);
        const meta = catalogs.itemById.get(id);
        const info = dropCatalog?.items?.[String(id)];
        return {
          id,
          name: String(info?.[0] || meta?.name || `道具 #${id}`),
          cat: String(info?.[1] || meta?.dropCat || meta?.cat || "etc"),
          sell: Number(info?.[2] ?? meta?.sell ?? 0),
          cardSlots: Number(info?.[4]) || 0,
          isCard: (id >= 4001 && id <= 4600) || info?.[1] === "card",
          maxRate: 0,
          sources: [],
        };
      };

      const collectSourceItems = (includeAllConfigured = false) => {
        const byId = new Map(activeMapDrops.map((x) => [x.id, x]));
        if (lt.source === "map") {
          const base = [...activeMapDrops];
          if (includeAllConfigured) {
            for (const id of M.collectAllConfiguredLootIds(d)) {
              if (!id || byId.has(id)) continue;
              base.push({ ...makeItemRowById(id), fromOtherConfigured: true });
            }
          }
          return base;
        }
        if (lt.source === "rotation" && dropCatalog) {
          const rotDrops = M.buildDropItemsForMaps(dropCatalog, getRotMapIds());
          if (includeAllConfigured) {
            const rotIds = new Set(rotDrops.map((x) => x.id));
            for (const id of M.collectAllConfiguredLootIds(d)) {
              if (!id || rotIds.has(id)) continue;
              rotDrops.push({ ...makeItemRowById(id, byId), fromOtherConfigured: true });
            }
          }
          return rotDrops;
        }
        if (lt.source === "all" && dropCatalog?.items) {
          for (const [idStr, info] of Object.entries(dropCatalog.items)) {
            const id = Number(idStr);
            if (!id || byId.has(id) || !Array.isArray(info)) continue;
            byId.set(id, {
              id,
              name: String(info[0] || id),
              cat: String(info[1] || "etc"),
              sell: Number(info[2]) || 0,
              cardSlots: Number(info[4]) || 0,
              isCard: info[1] === "card" || (id >= 4001 && id <= 4600),
              maxRate: 0,
              sources: [],
            });
          }
          for (const id of M.collectAllConfiguredLootIds(d)) {
            if (!id || byId.has(id)) continue;
            byId.set(id, makeItemRowById(id));
          }
          return [...byId.values()];
        }
        // "configured" or fallback: ALL items configured in global OR ANY mapOverrides!
        const cfgIds = M.collectAllConfiguredLootIds(d);
        return cfgIds.filter(Boolean).map((id) => makeItemRowById(id, byId));
      };

      const dropListContainer = el("div", { class: "qc-mc-table" });
      const dropStatsEl = el("div", { class: "qc-drop-stats" });
      const discardWarnEl = el("p", { class: "qc-discard-warn", hidden: true });
      const dropShownEl = el("span", { style: "font-size:10.5px;color:var(--dim);font-weight:700;white-space:nowrap" });
      const lootMsgEl = el("p", { class: "qc-mc-inline-msg", "data-tone": lt.msgTone || "", hidden: !lt.msg }, [lt.msg]);
      const setLootMsg = (text, tone = "ok") => {
        lt.msg = text || "";
        lt.msgTone = tone || "";
        const liveEl = container?.querySelector("#qc-loot-msg") || lootMsgEl;
        if (liveEl) {
          liveEl.textContent = lt.msg;
          liveEl.dataset.tone = lt.msgTone;
          liveEl.hidden = !lt.msg;
        }
        if (lt.msg) scheduleMsgAutoClear("loot", tone, () => setLootMsg("", ""));
        else scheduleMsgAutoClear("loot", "", () => {});
      };
      lootMsgEl.id = "qc-loot-msg";
      lootMsgEl.title = "點擊關閉提示";
      lootMsgEl.style.cursor = "pointer";
      lootMsgEl.addEventListener("click", () => setLootMsg("", ""));

      let lastFilteredIds = [];

      const normalizeCat = (row) => {
        if (row.isCard || row.cat === "card") return "card";
        if (row.cat === "equipment" || row.cat === "weapon" || row.cat === "armor") return "equipment";
        if (row.cat === "ammo") return "ammo";
        if (row.cat === "material") return "material";
        if (["consumable", "hp", "sp", "hpsp", "buff"].includes(row.cat)) return "consumable";
        return "etc";
      };

      function rebuildDropList() {
        const flags = M.getLootFlags(d, scopeMapId);
        const kw = String(lt.query || "").trim();
        const exactId = /^#[1-9]\d*$/.test(kw) ? Number(kw.slice(1)) : 0;
        const sourceItems = exactId && lt.source === "all" && catalogs.itemById.has(exactId)
          ? [makeItemRowById(exactId, new Map(activeMapDrops.map(row => [row.id, row])))]
          : collectSourceItems(Boolean(kw));
        const mapNameOnly = (mid) => catalogs.mapById.get(mid)?.name || mid;
        const summaryCache = new Map();
        const getSummary = (id) => {
          if (!summaryCache.has(id)) {
            summaryCache.set(id, M.summarizeItemLootRules(d, id, { mapLabel: mapNameOnly, dropCatalog }));
          }
          return summaryCache.get(id);
        };

        const filtered = sourceItems.filter((row) => {
          const cat = normalizeCat(row);
          if (lt.cat !== "all" && cat !== lt.cat) return false;
          const isRare = flags.rareSet.has(row.id);
          const isPrio = flags.prioSet.has(row.id);
          const isStore = flags.storageSet.has(row.id);
          const isSell = flags.sellSet.has(row.id);
          const isDiscard = flags.discardSet.has(row.id);
          const isSkip = flags.isSkipped(row.id);
          const isAny = isRare || isPrio || isStore || isSell || isDiscard || isSkip;
          if (lt.stateFilter === "unset") {
            const sum = getSummary(row.id);
            if (isAny || sum.hasAny) return false;
          }
          if (lt.stateFilter === "rarePickup") {
            const sum = getSummary(row.id);
            if (!isRare && !(lt.source === "configured" && (sum.global.rarePickup || sum.mapOverrides.some((o) => o.rarePickup)))) return false;
          }
          if (lt.stateFilter === "priority") {
            const sum = getSummary(row.id);
            if (!isPrio && !(lt.source === "configured" && (sum.global.priority || sum.mapOverrides.some((o) => o.priority)))) return false;
          }
          if (lt.stateFilter === "storage" && !isStore) return false;
          if (lt.stateFilter === "sell" && !isSell) return false;
          if (lt.stateFilter === "discard" && !isDiscard) return false;
          if (lt.stateFilter === "skip") {
            const sum = getSummary(row.id);
            if (!isSkip && !(lt.source === "configured" && (sum.global.skip || sum.mapOverrides.some((o) => o.skip)))) return false;
          }
          if (exactId) return row.id === exactId;
          if (kw) {
            const sum = getSummary(row.id);
            const mapNames = sum.mapOverrides.map((o) => o.mapName);
            const sc = S
              ? S.scoreTextMatch(kw, row.name, [String(row.id), ...(row.sources || []), ...mapNames])
              : (row.name.includes(kw) || String(row.id).includes(kw) ? 60 : 0);
            if (sc <= 0) return false;
          }
          return true;
        });

        filtered.sort((a, b) => {
          if (kw) {
            // When searching, show configured items first so rules are immediately visible!
            const ca = getSummary(a.id).hasAny ? 1 : 0;
            const cb = getSummary(b.id).hasAny ? 1 : 0;
            if (cb !== ca) return cb - ca;
          }
          if (lt.sort === "sell") return (b.sell - a.sell) || (b.maxRate - a.maxRate) || (a.id - b.id);
          if (lt.sort === "name") return a.name.localeCompare(b.name, "zh-Hant") || (a.id - b.id);
          return (b.maxRate - a.maxRate) || (b.sell - a.sell) || (a.id - b.id);
        });

        lastFilteredIds = filtered.map((x) => x.id);

        if (isMapScope) {
          dropStatsEl.textContent = `必撿 ${flags.rareSet.size}/${M.OVERRIDE_PICK_MAX} · 優先 ${flags.prioSet.size}/${M.OVERRIDE_PICK_MAX} · 存倉 ${flags.storageSet.size} · 賣出 ${flags.sellSet.size} · 丟棄 ${flags.discardSet.size}`;
        } else {
          dropStatsEl.textContent = `存倉 ${flags.storageSet.size} · 賣出 ${flags.sellSet.size} · 丟棄 ${flags.discardSet.size} · 必撿進包 ${flags.rareSet.size} · 優先 ${flags.prioSet.size}`;
        }

        const warnedDiscardIds = M.findDiscardWarnings([...flags.discardSet], dropCatalog);
        if (warnedDiscardIds.length) {
          const names = warnedDiscardIds.slice(0, 6).map((id) => itemName(id)).join("、");
          discardWarnEl.textContent = `⚠ 丟棄清單含卡片或有洞裝備，偷到／撿到也會直接丟掉：${names}${warnedDiscardIds.length > 6 ? ` 等 ${warnedDiscardIds.length} 項` : ""}`;
          discardWarnEl.hidden = false;
        } else {
          discardWarnEl.textContent = "";
          discardWarnEl.hidden = true;
        }

        const shown = filtered.slice(0, 80);
        dropShownEl.textContent = `${shown.length}/${filtered.length} 項`;
        dropListContainer.replaceChildren();
        if (!shown.length) {
          dropListContainer.append(el("div", { class: "qc-mc-empty", style: "display:flex;flex-direction:column;align-items:center;gap:6px" }, [
            el("span", {}, [kw ? `目前範圍找不到符合「${kw}」的掉落物或已設定項目` : "沒有符合篩選條件的掉落物"]),
            kw && lt.source !== "all"
              ? el("button", {
                  type: "button",
                  class: "btn tiny primary",
                  onClick: () => { lt.source = "all"; render(); },
                }, [`在「全部道具」搜尋「${kw}」`])
              : null,
          ]));
          return;
        }

        const ACTION_BTNS = [
          ["rarePickup", "必撿", "is-must", "必撿進包（直進背包）"],
          ["priority", "優先", "is-prio", "優先撿"],
          ["skip", "不撿", "is-danger", "不撿（僅不撿地上掉落，偷竊仍會進包）"],
          ["discard", "丟棄", "is-discard", "丟棄清單（全圖共用；掛機中偷到、撿到直接丟掉）"],
          ["storage", "存倉", "is-store", "自動存倉（全圖共用）"],
          ["sell", "賣出", "is-sell", "回城自動賣出（全圖共用）"],
        ];

        for (const row of shown) {
          const cat = normalizeCat(row);
          const catLbl = M.ITEM_CAT_LABELS[cat] || "其他";
          const rateText = row.maxRate > 0 ? `${(row.maxRate / 100).toFixed(row.maxRate < 100 ? 2 : 1)}%` : "—";
          const isRare = flags.rareSet.has(row.id);
          const isPrio = flags.prioSet.has(row.id);
          const isSkip = flags.isSkipped(row.id);
          const isDiscard = flags.discardSet.has(row.id);
          const isStore = flags.storageSet.has(row.id);
          const isSell = flags.sellSet.has(row.id);
          const activeMap = { rarePickup: isRare, priority: isPrio, skip: isSkip, discard: isDiscard, storage: isStore, sell: isSell };
          const summary = getSummary(row.id);
          const anySet = isRare || isPrio || isSkip || isDiscard || isStore || isSell || summary.hasAny;

          const hasOtherScopeRule = summary.mapOverrides.some((o) => !isMapScope || o.mapId !== activeMapId)
            || (isMapScope && (summary.global.rarePickup || summary.global.priority || summary.global.skip || summary.global.onlyPick));
          const showRuleStrip = Boolean(kw || lt.source === "configured" || hasOtherScopeRule);

          let rulesStrip = null;
          if (showRuleStrip) {
            const ruleChips = [];
            if (summary.global.labels.length) {
              ruleChips.push(el("button", {
                type: "button",
                class: `qc-rule-chip${!isMapScope ? " is-current" : ""}`,
                title: "點擊切到全域設定編輯此道具",
                onClick: () => {
                  lt.scope = "global";
                  render();
                },
              }, [`全域：${summary.global.labels.join("・")}`]));
            }
            for (const ov of summary.mapOverrides) {
              const isCurMap = isMapScope && ov.mapId === activeMapId;
              ruleChips.push(el("button", {
                type: "button",
                class: `qc-rule-chip is-map${isCurMap ? " is-current" : ""}`,
                title: `點擊切到單圖覆寫「${ov.mapName}」編輯此道具`,
                onClick: () => {
                  lt.scope = "mapOverride";
                  lt.mapId = ov.mapId;
                  render();
                },
              }, [`${ov.mapName}：${ov.labels.join("・")}`]));
            }
            if (!ruleChips.length && kw) {
              ruleChips.push(el("span", { class: "qc-rule-empty" }, ["尚未設定任何處理方式"]));
            }
            if (ruleChips.length) {
              rulesStrip = el("div", { class: "qc-drop-rules" }, ruleChips);
            }
          }

          dropListContainer.append(el("div", { class: `qc-drop-card-tr${anySet ? " is-configured" : ""}` }, [
            el("div", { class: "qc-mc-r1" }, [
              el("div", { class: "qc-mc-title" }, [
                el("span", { class: "qc-mc-name", title: `${row.name} (#${row.id})` }, [row.name]),
                row.isCard ? el("span", { class: "qc-mc-tag is-mvp" }, ["卡"]) : null,
                row.fromOtherConfigured ? el("span", { class: "qc-mc-tag is-other-cfg", title: "此道具非目前選擇地圖的掉落物，但在全域或其他單圖有設定" }, ["已設"]) : null,
                el("span", { class: "qc-mc-lv" }, [`#${row.id}·${catLbl}${row.cardSlots ? ` [${row.cardSlots}]` : ""}`]),
              ]),
              el("div", { class: "qc-drop-meta-right" }, [
                el("span", {}, [rateText]),
                el("span", { class: "qc-drop-price" }, [row.sell ? `${row.sell}z` : "—"]),
              ]),
            ]),
            row.sources?.length ? el("div", { class: "qc-drop-src", title: `來源：${row.sources.join("、")}` }, [
              `來源：${row.sources.slice(0, 4).join("、")}${row.sources.length > 4 ? "…" : ""}`,
            ]) : null,
            rulesStrip,
            el("div", { class: "qc-seg is-full-6" }, ACTION_BTNS.map(([kind, lbl, activeCls, tip]) => {
              const disabled = isMapScope && M.isMapLootAction(kind) && !activeDropIds.has(row.id);
              return el("button", {
                type: "button",
                class: `qc-seg-btn${activeMap[kind] ? ` is-active ${activeCls}` : ""}`,
                title: disabled ? "非此地圖掉落物（請切全域或選該地圖）" : tip,
                disabled,
                onClick: () => {
                  let res = { ok: true };
                  updateDraft((cfg) => { res = M.toggleSingleLootAction(cfg, row.id, kind, scopeMapId, activeDropIds); }, false);
                  if (!res?.ok) {
                    setLootMsg("單圖覆寫已達 12 筆上限，請先釋出舊圖或改切全域", "error");
                    render();
                    return;
                  }
                  const stateTxt = res.active ? `已設「${lbl}」` : `已取消「${lbl}」`;
                  setLootMsg(`✓ ${row.name} ${stateTxt}${res.note ? `（${res.note}）` : ""}`, "ok");
                  rebuildDropList();
                },
              }, [lbl]);
            })),
          ]));
        }
      }

      const runBulk = (action, label) => {
        if (!lastFilteredIds.length) {
          setLootMsg("目前篩選沒有可套用的道具", "warn");
          return;
        }
        if (action === "discard") {
          const risky = M.findDiscardWarnings(lastFilteredIds, dropCatalog);
          if (risky.length) {
            const sample = risky.slice(0, 5).map((id) => itemName(id)).join("、");
            const ok = window.confirm(`目前篩選結果包含 ${risky.length} 項卡片或有洞裝備（${sample}${risky.length > 5 ? " 等" : ""}）。\n加入丟棄清單後，掛機偷到或撿到會直接消失拿不回來，確定仍要全部加入？`);
            if (!ok) return;
          }
        }
        let res = { ok: true };
        updateDraft((cfg) => { res = M.applyBulkLootAction(cfg, lastFilteredIds, action, scopeMapId, activeDropIds); }, false);
        if (!res?.ok) {
          setLootMsg("單圖覆寫已達 12 筆上限，請先釋出舊圖或改切全域", "error");
          render();
          return;
        }
        setLootMsg(`✓ ${label}（${res.changed} 項）${res.note ? `・${res.note}` : ""}`, "ok");
        rebuildDropList();
      };

      const lootCapBox = isMapScope ? buildMapOverrideCapBox(
        d,
        activeMapId,
        () => { lt.scope = "global"; setLootMsg("已切換至全域掉落設定", "ok"); render(); },
        (_mid, lbl, stashed) => { setLootMsg(stashed ? `✓ 已將「${lbl}」暫存並釋出，現在可設定本圖` : `✓ 已釋出「${lbl}」，現在可設定本圖`, "ok"); render(); }
      ) : null;

      const lootOvBar = isMapScope ? buildMapOverridesQuickBar(
        d,
        activeMapId,
        "loot",
        (mid) => { lt.mapId = mid; lt.source = "map"; lt.msg = ""; render(); },
        (txt, tone) => setLootMsg(txt, tone)
      ) : null;

      const lootStashBox = isMapScope ? buildMapOverrideStashBox(
        d,
        activeMapId,
        (mid) => { lt.mapId = mid; lt.source = "map"; },
        (txt, tone) => setLootMsg(txt, tone)
      ) : null;

      const catOpts = Object.entries(M.ITEM_CAT_LABELS || { all: "全部分類" });
      const lootCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, ["掉落物管理", dropShownEl]),
        el("div", { class: "qc-mc-scope" }, [
          el("button", { type: "button", class: `qc-mc-scope-btn${isMapScope ? " is-active" : ""}`, onClick: () => { lt.scope = "mapOverride"; lt.source = "map"; if (!lt.mapId) lt.mapId = d.lockMap || ""; lt.msg = ""; render(); } }, [`${isMapScope ? "◉" : "○"} 單圖覆寫 (${overrideCount}/12)`]),
          el("button", { type: "button", class: `qc-mc-scope-btn${!isMapScope ? " is-active" : ""}`, onClick: () => { lt.scope = "global"; lt.msg = ""; render(); } }, [`${!isMapScope ? "◉" : "○"} 全域設定`]),
        ]),
        buildSmartMapPicker(activeMapId, (mid) => { lt.mapId = mid; lt.msg = ""; render(); }, { emptyLabel: "選擇單一地圖…" }),
        lootOvBar,
        dropStatsEl,
        discardWarnEl,
        lootCapBox,
        lootStashBox,
        el("div", { class: "qc-mc-filter-row" }, [
          el("input", { type: "search", class: "qc-search", placeholder: "搜尋道具名稱、ID 或怪物…", value: lt.query, onInput: (e) => { lt.query = e.target.value; rebuildDropList(); } }),
          makeSelect([["map", "此地圖掉落物"], ["rotation", "全部巡迴掉落"], ["all", "全部道具"], ["configured", "僅已設定項目"]], lt.source, (v) => { lt.source = v; rebuildDropList(); }),
        ]),
        el("div", { class: "qc-drop-filter-3" }, [
          makeSelect(catOpts, lt.cat, (v) => { lt.cat = v; rebuildDropList(); }),
          makeSelect([["all", "全部狀態"], ["unset", "未設定"], ["rarePickup", "必撿進包"], ["priority", "優先撿"], ["storage", "存倉"], ["sell", "賣出"], ["skip", "不撿"], ["discard", "丟棄清單"]], lt.stateFilter, (v) => { lt.stateFilter = v; rebuildDropList(); }),
          makeSelect([["rate", "掉落率優先"], ["sell", "賣價高→低"], ["name", "依名稱"]], lt.sort, (v) => { lt.sort = v; rebuildDropList(); }),
        ]),
        el("div", { class: "qc-mc-batch" }, [
          el("button", {
            type: "button",
            class: "qc-mc-batch-btn is-accent",
            onClick: () => {
              if (!dropCatalog) { setLootMsg("掉落目錄尚未載入", "warn"); return; }
              let res = null;
              updateDraft((cfg) => { res = M.applyRotationRarePickupByMap(cfg, dropCatalog); }, false);
              if (!res?.ok) {
                setLootMsg(res?.reason === "no_rotation" ? "目前未啟用巡迴地圖，請先到「地圖與怪控」啟用輪替" : "單圖覆寫已達 12 筆上限，請先釋出舊圖", "error");
                render();
                return;
              }
              lt.scope = "mapOverride";
              setLootMsg(`✓ 已將 ${res.mapCount} 張巡迴圖掉落物設必撿${res.truncatedMaps ? `（${res.truncatedMaps} 張取前 50 項）` : ""}`, "ok");
              render();
            },
          }, ["巡迴各圖必撿"]),
          el("button", { type: "button", class: "qc-mc-batch-btn", onClick: () => runBulk("rarePickup", "全部必撿進包") }, ["全必撿"]),
          el("button", { type: "button", class: "qc-mc-batch-btn", onClick: () => runBulk("priority", "全部優先撿") }, ["全優先"]),
          el("button", { type: "button", class: "qc-mc-batch-btn", onClick: () => runBulk("storage", "全部存倉") }, ["全存倉"]),
          el("button", { type: "button", class: "qc-mc-batch-btn", onClick: () => runBulk("sell", "全部賣出") }, ["全賣出"]),
          el("button", { type: "button", class: "qc-mc-batch-btn is-danger", onClick: () => runBulk("skip", "全部不撿") }, ["全不撿"]),
          el("button", { type: "button", class: "qc-mc-batch-btn is-discard", onClick: () => runBulk("discard", "全部加入丟棄清單") }, ["全丟棄"]),
          el("button", { type: "button", class: "qc-mc-batch-btn", onClick: () => runBulk("clear", "清除篩選設定") }, ["清除"]),
        ]),
        lootMsgEl,
        dropListContainer,
      ]);
      rebuildDropList();
      return [lootCard];
    }

    function buildSupplySubTab(d, sup) {
      const msgEl = el("p", { class: "qc-mc-inline-msg", "data-tone": sup.msgTone || "", hidden: !sup.msg }, [sup.msg]);
      const setSupMsg = (text, tone = "ok") => {
        sup.msg = text || "";
        sup.msgTone = tone || "";
        const liveEl = container?.querySelector("#qc-sup-msg") || msgEl;
        if (liveEl) {
          liveEl.textContent = sup.msg;
          liveEl.dataset.tone = sup.msgTone;
          liveEl.hidden = !sup.msg;
        }
        if (sup.msg) scheduleMsgAutoClear("supply", tone, () => setSupMsg("", ""));
        else scheduleMsgAutoClear("supply", "", () => {});
      };
      msgEl.id = "qc-sup-msg";
      msgEl.title = "點擊關閉提示";
      msgEl.style.cursor = "pointer";
      msgEl.addEventListener("click", () => setSupMsg("", ""));

      const isArrowOrQuiver = (id) => {
        const nid = Number(id);
        if (M.QUIVER_TO_ARROW?.[nid]) return true;
        const meta = catalogs.itemById.get(nid);
        return meta?.cat === "ammo" || meta?.dropCat === "ammo" || (nid >= 1750 && nid <= 1772);
      };

      const mergedAll = M.listMergedSupplyRules(d);
      const configuredIds = new Set(mergedAll.map((r) => r.itemId));
      const arrowRules = mergedAll.filter((r) => isArrowOrQuiver(r.itemId));
      const pet = M.petSupply(qstate.snapshot?.petMob, catalogs);
      const petRule = pet && mergedAll.find(r => r.itemId === pet.id);
      const generalRules = mergedAll.filter((r) => !isArrowOrQuiver(r.itemId) && r.itemId !== pet?.id);
      const SOURCE_BTNS = [["townBuy", "商店"], ["restock", "倉庫"], ["both", "雙補"]];
      const jobCode = String(qstate.snapshot?.job || "").toLowerCase();
      const isArcherJob = /archer|hunter|sniper|bard|clown|dancer|gypsy|rogue|stalker|gunslinger|ninja/.test(jobCode);

      const renderSupplyRow = (rule) => {
        const notSoldInShop = (rule.source === "townBuy" || rule.source === "both") && !M.isShopBuyableItem(rule.itemId);
        const belowInput = el("input", {
          type: "number",
          class: "qc-input-num",
          min: 1,
          max: 30000,
          value: rule.below,
          "aria-label": `${itemName(rule.itemId)} 少於數量`,
        });
        const qtyInput = el("input", {
          type: "number",
          class: "qc-input-num wide",
          min: 1,
          max: 30000,
          value: rule.qty,
          "aria-label": `${itemName(rule.itemId)} 補到數量`,
        });
        const commitNumbers = (normalizeInputs = false) => {
          const rawB = belowInput.value.trim();
          const rawQ = qtyInput.value.trim();
          if (rawB === "" || rawQ === "") return;
          const b = Number(rawB);
          const q = Number(rawQ);
          if (!Number.isFinite(b) || !Number.isFinite(q) || b < 1 || q < 1) return;
          const cleanB = M.clampInt(b, 1, 30000, rule.below);
          const cleanQ = M.clampInt(q, 1, 30000, rule.qty);
          let finalRes = null;
          // Only enforce qty >= below on blur/change so user can freely type digits like "5" -> "500"
          const appliedQ = normalizeInputs ? Math.max(cleanB, cleanQ) : cleanQ;
          updateDraft((cfg) => {
            finalRes = M.setSupplyRule(cfg, rule.itemId, { below: cleanB, qty: appliedQ });
          }, false);
          if (normalizeInputs && finalRes) {
            belowInput.value = String(finalRes.below);
            qtyInput.value = String(finalRes.qty);
          }
        };
        belowInput.addEventListener("input", () => commitNumbers(false));
        belowInput.addEventListener("change", () => commitNumbers(true));
        qtyInput.addEventListener("input", () => commitNumbers(false));
        qtyInput.addEventListener("change", () => commitNumbers(true));

        const canPackQuiver = (rule.source === "townBuy" || rule.source === "both") && M.hasArrowQuiver?.(rule.itemId);
        const packEnabled = canPackQuiver && rule.pack !== undefined;
        let packRow = null;
        if (canPackQuiver) {
          const packInput = packEnabled ? el("input", {
            type: "number",
            class: "qc-input-num",
            min: 0,
            max: 30000,
            value: rule.pack,
            title: "買回來的箭矢散裝只留這麼多支，其餘每 500 支做成箭矢筒（0 = 盡量全部做成筒）",
            "aria-label": `${itemName(rule.itemId)} 散裝保留數量`,
          }) : null;
          if (packInput) {
            const commitPack = (normalize = false) => {
              const rawP = packInput.value.trim();
              if (rawP === "") return;
              const p = Number(rawP);
              if (!Number.isFinite(p) || p < 0) return;
              const cleanP = M.clampInt(p, 0, 30000, rule.pack);
              updateDraft((cfg) => { M.setSupplyRule(cfg, rule.itemId, { pack: cleanP }); }, false);
              if (normalize) packInput.value = String(cleanP);
            };
            packInput.addEventListener("input", () => commitPack(false));
            packInput.addEventListener("change", () => commitPack(true));
          }
          packRow = el("div", { class: "qc-supply-pack-row" }, [
            makeCheckboxRow("買完自動做成筒", packEnabled, (on) => {
              let res = null;
              updateDraft((cfg) => {
                res = M.setSupplyRule(cfg, rule.itemId, { pack: on ? 500 : null });
              }, true);
              if (on) {
                setSupMsg(`✓ ${itemName(rule.itemId)} 已開啟自動做成筒（散裝留 500 支，其餘每 500 支成筒）${res?.autoLinkedArrow ? "，並自動勾選開筒" : ""}`, "ok");
              } else {
                setSupMsg(`已關閉 ${itemName(rule.itemId)} 自動做成筒`, "ok");
              }
            }),
            packInput ? el("span", { class: "qc-num-unit" }, ["散裝留", packInput, "支"]) : null,
          ]);
        }

        return el("div", { class: "qc-supply-tr" }, [
          el("div", { class: "qc-supply-r1" }, [
            el("span", { class: "qc-mc-name", title: `${itemName(rule.itemId)} (#${rule.itemId})` }, [
              itemName(rule.itemId),
              M.QUIVER_TO_ARROW?.[rule.itemId] ? el("span", { class: "qc-mc-lv", style: "margin-left:3px" }, ["(箭筒)"]) : null,
              packEnabled ? el("span", { class: "qc-mc-tag is-other-cfg", style: "margin-left:4px", title: `回城買完散裝留 ${rule.pack} 支，其餘每 500 支做成箭矢筒（下限與補到含筒計算）` }, ["自動成筒"]) : null,
            ]),
            el("div", { class: "qc-mc-r1-right" }, [
              el("span", { class: "qc-seg" }, SOURCE_BTNS.map(([sv, sl]) => el("button", {
                type: "button",
                class: `qc-seg-btn${rule.source === sv ? " is-active" : ""}`,
                title: sv === "townBuy" ? "回城向商店買" : sv === "restock" ? "回城從倉庫領" : "商店＋倉庫兩邊都補",
                onClick: () => {
                  updateDraft((cfg) => { M.setSupplyRule(cfg, rule.itemId, { source: sv }); }, true);
                  setSupMsg(`✓ ${itemName(rule.itemId)} 改為「${sl}」補給`, "ok");
                },
              }, [sl]))),
              el("button", {
                class: "qc-ico-btn",
                type: "button",
                title: "移除此補給規則",
                onClick: () => updateDraft((cfg) => { M.setSupplyRule(cfg, rule.itemId, { source: "remove" }); }, true),
              }, ["×"]),
            ]),
          ]),
          el("div", { class: "qc-supply-r2" }, [
            el("span", { class: "qc-num-unit" }, ["少於", belowInput]),
            el("span", { class: "qc-num-unit" }, ["補到", qtyInput]),
            notSoldInShop
              ? el("button", {
                  type: "button",
                  class: "qc-supply-warn-btn",
                  title: "一般道具商店沒有販售此道具，建議改為「倉庫」補給",
                  onClick: () => {
                    updateDraft((cfg) => { M.setSupplyRule(cfg, rule.itemId, { source: "restock" }); }, true);
                    setSupMsg(`✓ 已將 ${itemName(rule.itemId)} 改為「倉庫」補給`, "ok");
                  },
                }, ["⚠ 改倉庫"])
              : null,
          ]),
          packRow,
        ]);
      };

      const renderQuickChips = (presets) => el("div", { class: "qc-sel-pills" }, presets.map((p) => {
        const active = configuredIds.has(p.id);
        const srcLbl = p.source === "townBuy" ? "商店" : "倉庫";
        const chipLabel = itemName(p.id);
        return el("button", {
          type: "button",
          class: `qc-mc-pill${active ? " is-active" : ""}`,
          title: active ? `點擊移除「${chipLabel}」補給` : `一鍵加入：${srcLbl} 少於 ${p.below} 補到 ${p.qty}`,
          onClick: () => {
            if (active) {
              updateDraft((cfg) => { M.setSupplyRule(cfg, p.id, { source: "remove" }); }, true);
              setSupMsg(`已移除 ${chipLabel} 補給`, "ok");
            } else {
              let linked = null;
              updateDraft((cfg) => { linked = M.setSupplyRule(cfg, p.id, { source: p.source, below: p.below, qty: p.qty }).autoLinkedArrow; }, true);
              setSupMsg(`✓ 已加入 ${chipLabel}（${srcLbl} <${p.below}→${p.qty}）${linked ? `，並自動勾選開「${itemName(linked)}」筒` : ""}`, "ok");
            }
          },
        }, [active ? `✓ ${chipLabel}` : `+ ${chipLabel}`]);
      }));

      // Card 1: Unified Potions / Wings / Gems / Consumables Supply (Always First!)
      const itemCatMap = new Map([...catalogs.itemById.entries()].map(([id, m]) => [id, m.cat]));
      const generalCard = el("div", { class: "qc-card" }, [
        el("div", { class: "qc-card-title" }, [
          "🧪 藥水・翅膀・道具補給",
          el("div", { class: "qc-row-wrap" }, [
            el("button", {
              type: "button",
              class: "qc-mc-batch-btn is-accent",
              title: "從「喝水與逃生」分頁自動帶入已設定的 HP / SP / 輔助藥水",
              onClick: () => {
                let added = 0;
                updateDraft((cfg) => { added = M.importPotionsToSupply(cfg, itemCatMap); }, true);
                setSupMsg(added > 0 ? `✓ 已從喝水設定帶入 ${added} 項藥水補給` : "喝水設定的藥水皆已在補給表中", added > 0 ? "ok" : "warn");
              },
            }, ["+ 帶入喝水"]),
            el("button", {
              type: "button",
              class: "qc-mc-batch-btn",
              title: "掃描目前角色背包裡的常用藥水、翅膀、礦石與箭矢筒一鍵加入補給",
              onClick: () => {
                const inv = qstate.snapshot?.inventory || [];
                let added = 0;
                updateDraft((cfg) => { added = M.importInventorySupplies(cfg, inv, itemCatMap); }, true);
                setSupMsg(added > 0 ? `✓ 已從背包帶入 ${added} 項補給道具` : "背包內的常用補給皆已在清單中", added > 0 ? "ok" : "warn");
              },
            }, ["+ 帶入背包"]),
          ]),
        ]),
        msgEl,
        el("div", { class: "qc-supply-quick-wrap" }, [
          el("span", { class: "qc-supply-quick-lbl" }, ["常用一鍵加入（點一下開／關）："]),
          renderQuickChips(M.QUICK_SUPPLY_ITEMS || []),
        ]),
        generalRules.length
          ? el("div", { class: "qc-mc-table" }, generalRules.map((r) => renderSupplyRow(r)))
          : el("p", { class: "qc-hint" }, ["尚無藥水或道具補給，直接點上方常用標籤，或搜尋任意道具新增。"]),
        buildSmartItemSinglePicker(0, "hp", (id) => {
          const meta = catalogs.itemById.get(id);
          const def = M.defaultSupplyQtyForItem(id, meta?.cat || "");
          updateDraft((cfg) => { M.setSupplyRule(cfg, id, { source: def.source, below: def.below, qty: def.qty }); }, true);
          setSupMsg(`✓ 已加入 ${itemName(id)}（${def.source === "townBuy" ? "商店" : "倉庫"} <${def.below}→${def.qty}）`, "ok");
        }, {
          predicate: (id) => !isArrowOrQuiver(id),
          filters: [{ id: "all", label: "全部" }, { id: "potion", label: "藥水" }, { id: "winggem", label: "翅膀礦石" }, { id: "bag", label: "背包持有" }],
          emptyLabel: "+ 搜尋新增其他補給道具…",
          actionLabel: "+ 加",
        }),
      ]);

      // Card 2: Arrows & Quivers (expanded for archers/existing rules, collapsible for melee/casters)
      const arrowInner = [
        el("div", { class: "qc-supply-quick-wrap" }, [
          el("span", { class: "qc-supply-quick-lbl" }, ["常用箭矢／箭筒（選箭筒會自動勾選開筒）："]),
          renderQuickChips(M.QUICK_ARROW_ITEMS || []),
        ]),
        arrowRules.length
          ? el("div", { class: "qc-mc-table" }, arrowRules.map((r) => renderSupplyRow(r)))
          : el("p", { class: "qc-hint" }, ["尚未設定箭矢或箭筒補給。"]),
        buildSmartItemSinglePicker(0, "townBuy", (id) => {
          const meta = catalogs.itemById.get(id);
          const def = M.defaultSupplyQtyForItem(id, meta?.cat || "");
          let linked = null;
          updateDraft((cfg) => { linked = M.setSupplyRule(cfg, id, { source: def.source, below: def.below, qty: def.qty }).autoLinkedArrow; }, true);
          setSupMsg(`✓ 已加入 ${itemName(id)}（${def.source === "townBuy" ? "商店" : "倉庫"} <${def.below}→${def.qty}）${linked ? `，並自動勾選開啟「${itemName(linked)}」` : ""}`, "ok");
        }, {
          predicate: (id) => isArrowOrQuiver(id),
          filters: [{ id: "all", label: "全部" }, { id: "quiver", label: "箭矢筒" }, { id: "ammo", label: "箭矢" }],
          emptyLabel: "+ 搜尋新增其他箭矢／箭筒…",
          actionLabel: "+ 加",
        }),
        el("div", { class: "qc-row" }, [
          el("span", { class: "qc-num-unit" }, ["箭少於", makeNumInput(d.autoBuy.quiverBelow, 0, 30000, (v) => updateDraft((cfg) => { cfg.autoBuy.quiverBelow = v; }), true), "自動開筒"]),
        ]),
        el("details", { class: "qc-details", open: Boolean(qstate.openDetails.quiverTypes) }, [
          el("summary", { onClick: (e) => { qstate.openDetails.quiverTypes = !e.currentTarget.parentElement.open; } }, [
            "自動開筒箭矢種類",
            el("span", { class: "qc-pill-tag" }, [`已勾 ${(d.autoBuy.quivers || []).length}`]),
          ]),
          el("div", { class: "qc-details-body" }, [
            el("div", { class: "qc-sel-pills" }, M.QUIVER_ARROWS.map((a) => {
              const on = (d.autoBuy.quivers || []).includes(a.id);
              return el("button", { type: "button", class: `qc-mc-pill${on ? " is-active" : ""}`, onClick: () => updateDraft((cfg) => { cfg.autoBuy.quivers = M.toggleIdInList(cfg.autoBuy.quivers, a.id); }, true) }, [itemName(a.id)]);
            })),
          ]),
        ]),
      ];

      const showArrowsExpanded = isArcherJob || arrowRules.length > 0 || Boolean(d.autoBuy.quivers?.length);
      const arrowSection = showArrowsExpanded
        ? el("div", { class: "qc-card" }, [
            el("h3", { class: "qc-card-title" }, ["🎯 箭矢與箭筒補給", el("span", { class: "qc-pill-tag" }, [`${arrowRules.length} 項`])]),
            ...arrowInner,
          ])
        : el("details", { class: "qc-details", open: Boolean(qstate.openDetails.arrowSupply) }, [
            el("summary", { onClick: (e) => { qstate.openDetails.arrowSupply = !e.currentTarget.parentElement.open; } }, [
              "🎯 箭矢與箭筒補給",
              el("span", { class: "qc-pill-tag" }, [`${arrowRules.length} 項`]),
            ]),
            el("div", { class: "qc-details-body" }, arrowInner),
          ]);

      // Card 3: Storage & Return Weight Settings
      const stoItems = d.autoStorage.items || [];
      const stoKeep = d.autoStorage.keep || {};
      const STO_PAGE_SIZE = 50;
      let stoFilter = "";
      let stoLimit = STO_PAGE_SIZE;
      const stoListHost = el("div", { class: "qc-sto-list-host" });
      const renderStoListRows = () => {
        stoListHost.replaceChildren();
        if (!stoDet.open) return;
        const rowsBox = el("div");
        const renderStoRowsInto = (target) => {
          target.replaceChildren();
          const curKw = stoFilter.trim().toLowerCase();
          const list = curKw
            ? stoItems.filter((id) => String(id).includes(curKw) || itemName(id).toLowerCase().includes(curKw))
            : stoItems;
          const slice = list.slice(0, stoLimit);
          for (const id of slice) {
            target.append(el("div", { class: "qc-sk-bar" }, [
              el("span", { class: "qc-sk-name", title: `${itemName(id)} (#${id})` }, [itemName(id)]),
              el("span", { class: "qc-num-unit" }, ["留", makeNumInput(stoKeep[id] || 0, 0, 30000, (v) => updateDraft((cfg) => {
                const nk = M.setStorageKeep(cfg.autoStorage.keep, id, v);
                if (nk) cfg.autoStorage.keep = nk; else delete cfg.autoStorage.keep;
              }))]),
              el("button", { class: "qc-ico-btn", type: "button", onClick: () => updateDraft((cfg) => {
                cfg.autoStorage.items = cfg.autoStorage.items.filter((x) => x !== id);
                const nk = M.setStorageKeep(cfg.autoStorage.keep, id, 0);
                if (nk) cfg.autoStorage.keep = nk; else delete cfg.autoStorage.keep;
              }, true) }, ["×"]),
            ]));
          }
          if (list.length > slice.length) {
            target.append(el("div", { class: "qc-row" }, [
              el("button", {
                type: "button",
                class: "qc-mc-batch-btn",
                onClick: () => {
                  stoLimit += STO_PAGE_SIZE;
                  renderStoRowsInto(target);
                },
              }, [`顯示更多（已顯示 ${slice.length} / ${list.length} 項）`]),
            ]));
          }
        };
        if (stoItems.length > 20) {
          const filterIn = el("input", {
            type: "search",
            class: "qc-search",
            placeholder: `篩選已存倉道具（共 ${stoItems.length} 項，輸入名稱或 ID）…`,
            value: stoFilter,
          });
          filterIn.addEventListener("input", () => {
            stoFilter = filterIn.value;
            stoLimit = STO_PAGE_SIZE;
            renderStoRowsInto(rowsBox);
          });
          stoListHost.append(el("div", { class: "qc-row", style: "gap:6px" }, [
            filterIn,
            el("button", {
              type: "button",
              class: "qc-mc-batch-btn is-danger",
              onClick: () => {
                if (!window.confirm(`確定清空全部 ${stoItems.length} 項自動存倉清單？`)) return;
                updateDraft((cfg) => {
                  cfg.autoStorage.items = [];
                  delete cfg.autoStorage.keep;
                }, true);
              },
            }, [`清空 (${stoItems.length})`]),
          ]));
        }
        renderStoRowsInto(rowsBox);
        stoListHost.append(rowsBox);
      };
      const stoDet = el("details", { class: "qc-details", open: Boolean(qstate.openDetails.autoStorageItems) }, [
        el("summary", { onClick: () => { qstate.openDetails.autoStorageItems = !stoDet.open; } }, ["📦 自動存倉・負重門檻與保留量", el("span", { class: "qc-pill-tag" }, [`存倉 ${stoItems.length}`])]),
        el("div", { class: "qc-details-body" }, [
          el("div", { class: "qc-row-wrap" }, [
            makeCheckboxRow("自動撿取", d.autoLoot, (v) => updateDraft((cfg) => { cfg.autoLoot = v; })),
          ]),
          el("div", { class: "qc-row" }, [makeCheckboxRow("負重自動存倉", d.autoStorage.enabled, (v) => updateDraft((cfg) => { cfg.autoStorage.enabled = v; })), el("span", { class: "qc-num-unit" }, ["≥", makeNumInput(d.autoStorage.abovePercent, 10, 89, (v) => updateDraft((cfg) => { cfg.autoStorage.abovePercent = v; })), "%"])]),
          el("div", { class: "qc-row" }, [makeCheckboxRow("回城順便存倉", d.autoStorage.onReturn, (v) => updateDraft((cfg) => { cfg.autoStorage.onReturn = v; })), el("span", { class: "qc-num-unit" }, ["回城賣／買≥", makeNumInput(d.supplyWeightPercent, 10, 89, (v) => updateDraft((cfg) => { cfg.supplyWeightPercent = v; })), "%"])]),
          stoListHost,
          buildSmartItemSinglePicker(0, "store", (id) => updateDraft((cfg) => { cfg.autoStorage.items = M.toggleIdInList(cfg.autoStorage.items, id); }, true), { actionLabel: "+ 加", emptyLabel: "+ 搜尋新增存倉道具…", activeSet: new Set(stoItems.map(String)) }),
        ]),
      ]);
      stoDet.addEventListener("toggle", () => {
        qstate.openDetails.autoStorageItems = stoDet.open;
        renderStoListRows();
      });
      if (stoDet.open) renderStoListRows();

      // Card 4: AutoDiscard List
      const discardItems = Array.isArray(d.autoDiscard) ? d.autoDiscard : [];
      const discardWarned = M.findDiscardWarnings(discardItems, catalogs.dropCatalog);
      const discardDet = el("details", { class: "qc-details", open: Boolean(qstate.openDetails.autoDiscardItems) }, [
        el("summary", { onClick: () => { qstate.openDetails.autoDiscardItems = !discardDet.open; } }, [
          "🗑 丟棄清單（偷到／撿到直接丟掉）",
          el("span", { class: "qc-pill-tag" }, [`丟棄 ${discardItems.length}/${M.GLOBAL_LOOT_MAX || 500}`]),
        ]),
        el("div", { class: "qc-details-body" }, [
          el("p", { class: "qc-hint" }, ["掛機中偷到、撿到清單裡的道具會直接丟掉（拿不回來），不進背包；背包裡原本有的不動。必撿、優先撿清單裡的道具不會丟（全圖共用）。"]),
          discardWarned.length
            ? el("p", { class: "qc-discard-warn" }, [
                `⚠ 注意：清單含卡片或有洞裝備，拿到也會丟掉：${discardWarned.slice(0, 6).map((id) => itemName(id)).join("、")}${discardWarned.length > 6 ? ` 等 ${discardWarned.length} 項` : ""}`,
              ])
            : null,
          ...discardItems.map((id) => el("div", { class: "qc-sk-bar" }, [
            el("span", { class: "qc-sk-name", title: `${itemName(id)} (#${id})` }, [itemName(id)]),
            el("span", { class: "qc-mc-lv" }, [`#${id}`]),
            el("button", {
              class: "qc-ico-btn",
              type: "button",
              title: `從丟棄清單移除 ${itemName(id)}`,
              onClick: () => updateDraft((cfg) => { M.toggleSingleLootAction(cfg, id, "discard"); }, true),
            }, ["×"]),
          ])),
          discardItems.length
            ? el("div", { class: "qc-row" }, [
                el("button", {
                  type: "button",
                  class: "qc-mc-batch-btn is-danger",
                  onClick: () => {
                    if (!window.confirm(`確定清空全部 ${discardItems.length} 項丟棄清單？`)) return;
                    updateDraft((cfg) => { delete cfg.autoDiscard; }, true);
                  },
                }, [`清空丟棄清單（${discardItems.length}）`]),
              ])
            : null,
          buildSmartItemSinglePicker(0, "sell", (id) => updateDraft((cfg) => {
            M.applyBulkLootAction(cfg, [id], "discard");
          }, true), {
            actionLabel: "+ 丟棄",
            emptyLabel: "+ 搜尋新增丟棄道具…",
            activeSet: new Set(discardItems.map(String)),
          }),
        ]),
      ]);

      // Card 5: Advanced Repair, Budget & Legacy Options
      const advDet = el("details", { class: "qc-details", open: Boolean(qstate.openDetails.itemCore) }, [
        el("summary", { onClick: () => { qstate.openDetails.itemCore = !advDet.open; } }, ["⚙ 壞裝修理・購買預算與進階選項", el("span", { style: "font-size:11px;color:var(--dim)" }, ["▾"])]),
        el("div", { class: "qc-details-body" }, [
          el("div", { class: "qc-row" }, [
            "壞裝修理",
            makeSelect(REPAIR_MODES, d.autoRepair || "", (v) => updateDraft((cfg) => { if (v) cfg.autoRepair = v; else delete cfg.autoRepair; })),
          ]),
          el("div", { class: "qc-row-wrap" }, [
            makeCheckboxRow("缺貨停止掛機", d.autoBuy.stopOnShortage, (v) => updateDraft((cfg) => { cfg.autoBuy.stopOnShortage = v; })),
            makeCheckboxRow("翅膀自動買", d.autoBuy.wings, (v) => updateDraft((cfg) => { cfg.autoBuy.wings = v; })),
          ]),
          el("div", { class: "qc-grid-2" }, [
            el("label", { class: "qc-field" }, ["保留 Zeny", makeNumInput(d.autoBuy.reserveZeny, 0, 2000000000, (v) => updateDraft((cfg) => { cfg.autoBuy.reserveZeny = v; }), true)]),
            el("label", { class: "qc-field" }, ["本次預算", makeNumInput(d.autoBuy.budget, 0, 2000000000, (v) => updateDraft((cfg) => { cfg.autoBuy.budget = v; }), true)]),
          ]),
          el("div", { class: "qc-arrow-toggle-bar" }, [
            makeCheckboxRow("箭矢用完自動買基礎箭", Boolean(d.autoBuy.arrows?.enabled), (v) => updateDraft((cfg) => { cfg.autoBuy.arrows = { enabled: v, qty: cfg.autoBuy.arrows?.qty || 500 }; }, true)),
            el("span", { class: "qc-num-unit" }, ["買", makeNumInput(d.autoBuy.arrows?.qty || 500, 100, 30000, (v) => updateDraft((cfg) => { cfg.autoBuy.arrows = { enabled: Boolean(cfg.autoBuy.arrows?.enabled), qty: v }; }), true)]),
          ]),
        ]),
      ]);

      const petCard = el("div", { class: "qc-card" }, [
        el("h3", { class: "qc-card-title" }, [
          "🐾 寵物補給",
          pet ? el("span", { class: "qc-pill-tag" }, [pet.name]) : null,
        ]),
        petRule
          ? el("div", { class: "qc-mc-table" }, [renderSupplyRow(petRule)])
          : pet
            ? el("div", { class: "qc-row-wrap" }, [
                renderQuickChips([pet]),
                el("span", { class: "qc-hint" }, [`${pet.source === "townBuy" ? "商店" : "倉庫"} · 少於 ${pet.below} 補到 ${pet.qty}`]),
              ])
            : el("p", { class: "qc-hint" }, [qstate.snapshot?.petMob
                ? "尚無這隻寵物的食物資料，可在道具補給中手動新增。"
                : "目前未攜帶寵物。帶出寵物後重新讀取角色即可偵測食物。"]),
      ]);
      return [generalCard, petCard, arrowSection, stoDet, discardDet, advDet];
    }

    function buildSaveBar() {
      if (!qstate.baseConfig || !qstate.draft || !qstate.snapshot) return null;
      const diff = M.diffConfigPaths(qstate.baseConfig, qstate.draft);
      if (diff.dirtyCount === 0) return null;
      if (qstate.editingProfile) return el("footer", { class: "qc-savebar" }, [
        el("div", { class: "qc-savebar-actions" }, [
          el("span", { class: "qc-dirty-badge" }, ["已改 " + diff.dirtyCount]),
          el("button", { class: "btn tiny", type: "button", disabled: qstate.busy,
            onClick: () => { qstate.draft = M.clone(qstate.baseConfig); render(); } }, ["還原"]),
          el("button", { class: "btn tiny primary", type: "button", disabled: qstate.busy,
            onClick: saveProfileDraft }, ["儲存配置 " + qstate.editingProfile]),
        ]),
      ]);

      const profiles = Array.isArray(qstate.snapshot.profiles) ? qstate.snapshot.profiles : [];
      const numeric = M.listNumericProfiles(profiles);
      const syncOptions = [["live", "僅套用目前即時設定"]];
      if (qstate.snapshot.activeProfile && profiles.some((p) => p.name === qstate.snapshot.activeProfile)) {
        syncOptions.push(["active", `同步覆寫目前檔「${qstate.snapshot.activeProfile}」`]);
      }
      if (numeric.length >= 2) {
        syncOptions.push(["numeric", `同步覆寫巡迴檔 (${numeric[0].name}~${numeric[numeric.length - 1].name}，${numeric.length}份)`]);
      }
      if (profiles.length >= 1) syncOptions.push(["all", `同步覆寫全部配置 (${profiles.length}份)`]);
      if (!syncOptions.some(([v]) => v === qstate.syncMode)) qstate.syncMode = syncOptions[0][0];

      const otherCount = liveCharacters().filter((c) => String(c.id) !== String(qstate.charId)).length;
      return el("footer", { class: "qc-savebar" }, [
        el("div", { class: "qc-savebar-top" }, [
          el("span", { class: "qc-dirty-badge" }, [`已改 ${diff.dirtyCount}`]),
          M.needsChain(qstate.draft) ? el("span", {}, ["自動串接巡迴配置"]) : makeSelect(syncOptions, saveMode(diff), (v) => {
            if (diff.changedKeys.includes("mapOverrides")) qstate.overrideSyncMode = v;
            else qstate.syncMode = v;
          }, "qc-sync-select"),
        ]),
        el("div", { class: "qc-savebar-actions" }, [
          el("button", { class: "btn tiny", type: "button", disabled: qstate.busy, onClick: () => { qstate.draft = M.clone(qstate.baseConfig); render(); } }, ["還原"]),
          el("button", {
            class: "btn tiny",
            type: "button",
            disabled: qstate.busy,
            title: "同步給同帳號其他角色，或記住這次改動、換帳號後再套用",
            onClick: () => openBatchPanel("delta"),
          }, [otherCount > 0 ? "⇄ 同步／跨帳" : "📌 記住跨帳"]),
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
        title: "點擊關閉提示",
        style: "cursor:pointer",
        onClick: () => setStatus("", ""),
      }, [qstate.status]);

      if (!qstate.draft) {
        container.append(el("div", { class: "qc-body" }, [
          statusBox,
          buildTeamOpsPanel(),
          !qstate.loadingChar ? el("div", { class: "qc-card" }, [el("p", { class: "qc-hint" }, ["請確認瀏覽器已開啟並登入 playpq.com，再點擊右上角 ↻ 重新同步。"])]) : null,
        ].filter(Boolean)));
        return;
      }

      container.append(buildTabs());

      const bodyChildren = [statusBox];
      if (qstate.editingProfile) bodyChildren.push(el("div", { class: "qc-hint" }, [
        "編輯配置「" + qstate.editingProfile + "」 · 儲存不會切換掛機設定",
      ]));
      const teamPanel = buildTeamOpsPanel();
      if (teamPanel) bodyChildren.push(teamPanel);
      const batch = buildBatchPanel();
      if (batch) bodyChildren.push(batch);
      const clearPanel = buildClearPanel();
      if (clearPanel) bodyChildren.push(clearPanel);

      const panelCtx = {
        el, qstate, catalogs, updateDraft, render,
        runInstantCommand, loadCharacter, setStatus,
        sendCommand: bridge.sendCommand,
        itemName, monsterName, skillName, mapLabel,
        makeNumInput, makeSelect, makeCheckboxRow,
        buildSmartMapPicker, buildSmartSkillPicker, buildSmartItemSinglePicker,
        buildMonsterListPicker, buildSmartTeammatePicker,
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

    async function openItem(character, itemId) {
      if (qstate.busy || qstate.loadingChar || qstate.batchBusy || qstate.clearBusy || qstate.teamOps.busy) {
        throw new Error("請等目前操作完成再開啟進階設定。");
      }
      const dirty = qstate.open && qstate.draft && qstate.baseConfig &&
        M.diffConfigPaths(qstate.baseConfig, qstate.draft).dirtyCount > 0;
      if (dirty && String(qstate.charId) !== String(character.id)) {
        throw new Error("請先套用或關閉目前角色未儲存的設定。");
      }
      if (!dirty) await openForCharacter(character);
      if (!qstate.draft || !qstate.open || String(qstate.charId) !== String(character.id)) return;
      qstate.teamOps.open = qstate.batchOpen = qstate.clearOpen = false;
      qstate.tab = "items";
      qstate.itemsSubTab = "drops";
      Object.assign(qstate.loot, {scope: "global", source: "all", cat: "all", stateFilter: "all",
        query: "#" + itemId, msg: ""});
      render();
      const body = container.querySelector(".qc-body");
      if (body) body.scrollTop = 0;
    }

    return { openForCharacter, openItem, close, isOpen: () => qstate.open };
  }

  root.QuickConfigUI = { createQuickConfigController };
})(typeof globalThis !== "undefined" ? globalThis : this);
