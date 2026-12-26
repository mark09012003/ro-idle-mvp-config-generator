(function (root) {
  const M = root.QuickConfigModel;
  const RETRYABLE_CODES = new Set(["BUSY_CATCHING_UP", "SERVER_BUSY", "RATE_LIMITED", "REVISION_CONFLICT"]);
  const PRESETS = [
    { id: "light", label: "輕量", below: 5, qty: 30 },
    { id: "normal", label: "標準", below: 10, qty: 60 },
    { id: "long", label: "長掛", below: 20, qty: 120 },
  ];

  function estimatePetFeedsPerHour(petDef) {
    if (!petDef || !(Number(petDef.fullness) > 0) || !(Number(petDef.hungryDelayMs) > 0)) return null;
    const fullness = Number(petDef.fullness);
    const delayMs = Number(petDef.hungryDelayMs);
    const gain = Number(petDef.hungerIncrease) > 0 ? Number(petDef.hungerIncrease) : 20;
    const feedEveryMin = (gain / fullness) * (delayMs / 60000);
    if (!(feedEveryMin > 0)) return null;
    const perHour = 60 / feedEveryMin;
    return {
      feedEveryMin: Math.round(feedEveryMin * 10) / 10,
      feedsPerHour: Math.round(perHour * 10) / 10,
    };
  }

  function readPetFoodSupplyState(snapshot, foodId) {
    const id = Number(foodId);
    const cfg = snapshot?.config && typeof snapshot.config === "object" ? snapshot.config : {};
    const inv = Array.isArray(snapshot?.inventory) ? snapshot.inventory : [];
    const bagQty = inv
      .filter((st) => st && Number(st.itemId) === id && !st.locked && Number(st.qty) > 0)
      .reduce((sum, st) => sum + Math.floor(Number(st.qty) || 0), 0);

    const restockRule = (Array.isArray(cfg.restock) ? cfg.restock : []).find((r) => r && Number(r.itemId) === id) || null;
    const townBuyRule = (Array.isArray(cfg.townBuy) ? cfg.townBuy : []).find((r) => r && Number(r.itemId) === id) || null;
    const activeRule = townBuyRule || restockRule;

    const conflicts = [];
    if (Array.isArray(cfg.autoSell) && cfg.autoSell.some((v) => Number(v) === id)) conflicts.push("回城賣出");
    if (Array.isArray(cfg.autoDiscard) && cfg.autoDiscard.some((v) => Number(v) === id)) conflicts.push("丟棄清單");
    if (Array.isArray(cfg.autoStorage?.items) && cfg.autoStorage.items.some((v) => Number(v) === id)) conflicts.push("自動存倉");

    return {
      foodId: id,
      bagQty,
      useRestock: Boolean(restockRule),
      useTownBuy: Boolean(townBuyRule),
      below: Number.isFinite(Number(activeRule?.below)) && Number(activeRule?.below) > 0 ? Math.floor(Number(activeRule.below)) : 10,
      qty: Number.isFinite(Number(activeRule?.qty)) && Number(activeRule?.qty) > 0 ? Math.floor(Number(activeRule.qty)) : 60,
      conflicts,
    };
  }

  function buildPetFoodSupplyPlan(model, snapshot, foodId, {
    useRestock = false,
    useTownBuy = false,
    below = 10,
    qty = 60,
    shopBuyable = true,
  } = {}) {
    const id = Number(foodId);
    if (!model || !snapshot || typeof snapshot !== "object" || !snapshot.config || !Number.isInteger(id) || id <= 0) {
      return { ok: false, changed: false, commands: [], syncedProfiles: [], cleanedConflicts: [], note: "缺少角色設定或無效飼料 ID" };
    }
    const wantRestock = Boolean(useRestock);
    const wantTownBuy = Boolean(useTownBuy) && Boolean(shopBuyable);
    const cleanBelow = Math.max(1, Math.min(9999, Math.floor(Number(below) || 0)));
    const cleanQty = Math.max(1, Math.min(9999, Math.floor(Number(qty) || 0)));

    if ((wantRestock || wantTownBuy) && cleanQty < cleanBelow) {
      return {
        ok: false,
        changed: false,
        commands: [],
        syncedProfiles: [],
        cleanedConflicts: [],
        note: "補貨目標數量不可小於觸發門檻",
      };
    }

    const baseConfig = model.ensureDraftShape(snapshot.config);
    const draft = model.clone(baseConfig);

    // Preserve any existing condition on the rule if present
    const prevRestock = (draft.restock || []).find((r) => r && Number(r.itemId) === id);
    const prevTownBuy = (draft.townBuy || []).find((r) => r && Number(r.itemId) === id);
    const existingCond = prevTownBuy?.cond || prevRestock?.cond || null;
    const extra = existingCond ? { cond: existingCond } : null;

    if (wantRestock) {
      draft.restock = model.upsertRestockRule(draft.restock, id, cleanBelow, cleanQty, extra);
    } else {
      draft.restock = model.removeRestockRule(draft.restock, id);
    }

    if (wantTownBuy) {
      draft.townBuy = model.upsertRestockRule(draft.townBuy, id, cleanBelow, cleanQty, extra);
    } else {
      draft.townBuy = model.removeRestockRule(draft.townBuy, id);
    }

    const cleanedConflicts = [];
    if (wantRestock || wantTownBuy) {
      if (Array.isArray(draft.autoSell) && draft.autoSell.some((v) => Number(v) === id)) {
        draft.autoSell = draft.autoSell.filter((v) => Number(v) !== id);
        cleanedConflicts.push("回城賣出");
      }
      if (Array.isArray(draft.autoDiscard) && draft.autoDiscard.some((v) => Number(v) === id)) {
        draft.autoDiscard = draft.autoDiscard.filter((v) => Number(v) !== id);
        cleanedConflicts.push("丟棄清單");
      }
      if (Array.isArray(draft.autoStorage?.items) && draft.autoStorage.items.some((v) => Number(v) === id)) {
        draft.autoStorage.items = draft.autoStorage.items.filter((v) => Number(v) !== id);
        cleanedConflicts.push("自動存倉");
      }
    }

    const syncMode = model.recommendSyncMode(snapshot);
    const savePlan = model.buildSaveCommands(snapshot, baseConfig, draft, { syncMode });
    return {
      ok: true,
      changed: savePlan.commands.length > 0,
      commands: savePlan.commands,
      syncedProfiles: savePlan.syncedProfiles || [],
      cleanedConflicts,
      note: "",
    };
  }

  function resolvePetTargetsFromSnapshot(snapshot, petCatalog) {
    if (!petCatalog || typeof petCatalog !== "object") return [];
    const out = [];
    const seenMob = new Set();
    if (snapshot?.pet && snapshot.pet.mob != null) {
      const def = petCatalog[String(snapshot.pet.mob)];
      if (def) {
        seenMob.add(def.mob);
        out.push({ ...def, active: true, petName: snapshot.pet.name || def.name });
      }
    }
    const byEgg = new Map();
    for (const def of Object.values(petCatalog)) {
      if (def && def.egg > 0) byEgg.set(def.egg, def);
    }
    for (const st of Array.isArray(snapshot?.inventory) ? snapshot.inventory : []) {
      if (!st || !st.itemId || !(Number(st.qty) > 0)) continue;
      const def = byEgg.get(Number(st.itemId));
      if (def && !seenMob.has(def.mob)) {
        seenMob.add(def.mob);
        out.push({ ...def, active: false, petName: st.pet?.name || def.name });
      }
    }
    return out;
  }

  const exported = {
    PRESETS,
    estimatePetFeedsPerHour,
    readPetFoodSupplyState,
    buildPetFoodSupplyPlan,
    resolvePetTargetsFromSnapshot,
  };

  root.PQPetSupplyEnhancer = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }

  if (typeof document === "undefined" || typeof window === "undefined" || !root.chrome?.runtime?.getURL) {
    return;
  }
  if (!/^https:\/\/playpq\.com$/i.test(window.location.origin)) {
    return;
  }

  let petCatalogCache = null;
  let catalogLoading = null;
  let catalogForceTried = false;
  let liveSnapshot = null;
  let liveCharId = null;
  const charIdByName = new Map();
  let snapshotFetchInflight = null;
  let enhancing = false;
  let saving = false;
  let scheduleTimer = 0;
  let selectedMobId = null;
  let formDraft = null; // { key, useRestock, useTownBuy, below, qty, dirty }
  let statusNotice = null; // { tone: "ok" | "error" | "busy", text }
  const itemIconUrls = new Map();
  const itemIconChecked = new Set();
  let itemIconLoading = false;
  let itemIconEpoch = 0;

  async function ensureCatalog() {
    if (petCatalogCache && Object.keys(petCatalogCache).length > 0) return true;
    if (catalogLoading) return catalogLoading;
    catalogLoading = (async () => {
      try {
        let res = await chrome.runtime.sendMessage({
          type: "ro-vault:get-catalogs",
          keys: ["petCatalog"],
        });
        let cat = res?.ok && res.catalogs?.petCatalog && typeof res.catalogs.petCatalog === "object"
          ? res.catalogs.petCatalog
          : null;
        if ((!cat || Object.keys(cat).length === 0) && !catalogForceTried) {
          catalogForceTried = true;
          res = await chrome.runtime.sendMessage({
            type: "ro-vault:get-catalogs",
            keys: ["petCatalog"],
            forceRefresh: true,
          });
          cat = res?.ok && res.catalogs?.petCatalog && typeof res.catalogs.petCatalog === "object"
            ? res.catalogs.petCatalog
            : cat;
        }
        if (cat && Object.keys(cat).length > 0) {
          petCatalogCache = cat;
        }
      } catch {}
      return Boolean(petCatalogCache && Object.keys(petCatalogCache).length > 0);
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
    if (!res.ok) throw new Error(`無法讀取角色設定（HTTP ${res.status}）`);
    const data = await res.json();
    const snap = data?.view?.snapshot || data?.snapshot || null;
    if (!snap?.config) throw new Error("伺服器未回傳完整角色設定");
    liveSnapshot = snap;
    liveCharId = String(charId);
    return snap;
  }

  async function ensureFallbackSnapshot() {
    if ((liveSnapshot?.config && liveCharId) || snapshotFetchInflight) return;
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

  async function loadItemIcons(itemIds) {
    if (itemIconLoading || typeof indexedDB === "undefined") return;
    const missing = [...new Set(itemIds.map(Number).filter((n) => Number.isInteger(n) && n > 0 && !itemIconChecked.has(n)))];
    if (!missing.length) return;
    itemIconLoading = true;
    try {
      if (typeof indexedDB.databases === "function") {
        const dbs = await indexedDB.databases().catch(() => null);
        if (Array.isArray(dbs) && !dbs.some((d) => d && d.name === "norn-resource-pack")) {
          for (const id of missing) itemIconChecked.add(id);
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
      for (const id of missing) itemIconChecked.add(id);
      if (!cur || cur.enabled === false) return;
      const fileMap = cur.files instanceof Map ? cur.files : (cur.data instanceof Map ? cur.data : null);
      if (!fileMap) return;
      let loadedAny = false;
      for (const id of missing) {
        const raw = fileMap.get(`client/item/${id}.png`);
        if (!raw) continue;
        const blob = raw instanceof Blob
          ? raw
          : (raw instanceof Uint8Array || raw instanceof ArrayBuffer || ArrayBuffer.isView(raw))
            ? new Blob([raw], { type: "image/png" })
            : null;
        if (!blob || !blob.size) continue;
        itemIconUrls.set(id, URL.createObjectURL(blob));
        loadedAny = true;
      }
      if (loadedAny) {
        itemIconEpoch += 1;
        scheduleEnhance();
      }
    } catch {
      for (const id of missing) itemIconChecked.add(id);
    } finally {
      itemIconLoading = false;
    }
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
          if (snapshot?.config) {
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

  if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.pq_cat_meta_v1) {
        petCatalogCache = null;
        itemIconChecked.clear();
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
    if (msg.type === "snapshot" && msg.snapshot && typeof msg.snapshot === "object") {
      const ch = msg.snapshot.character;
      const incomingId = msg.characterId ?? ch?.id ?? null;
      const nextId = incomingId != null ? String(incomingId) : liveCharId;
      if (nextId && ch?.name) charIdByName.set(String(ch.name), nextId);
      const charChanged = liveCharId && nextId && String(liveCharId) !== String(nextId);
      const prevPetMob = liveSnapshot?.pet?.mob ?? null;
      const nextPetMob = msg.snapshot.pet?.mob ?? null;
      if (msg.snapshot.config && typeof msg.snapshot.config === "object") {
        liveSnapshot = msg.snapshot;
      } else if (liveSnapshot) {
        liveSnapshot = { ...liveSnapshot, ...msg.snapshot };
      } else {
        liveSnapshot = msg.snapshot;
      }
      if (nextId) liveCharId = nextId;
      if (charChanged || prevPetMob !== nextPetMob) {
        formDraft = null;
        selectedMobId = null;
        statusNotice = null;
      }
      if (findPetGrid()) scheduleEnhance();
    }
  });

  try {
    window.postMessage({ source: "ro-vault-ctx-req", type: "sync" }, window.location.origin);
  } catch {}

  function findPetGrid() {
    // Active pet card (NC) has button "餵食" + "回到蛋裡"; unhatched pet page (IC) has "攜帶用孵蛋器" or "寵物蛋" + sibling 說明 (LC)
    const buttons = document.querySelectorAll("button");
    for (const btn of buttons) {
      const txt = btn.textContent.trim();
      if (txt === "回到蛋裡" || txt === "孵化") {
        const group = btn.closest(".xp-group");
        const grid = group?.parentElement;
        if (grid && grid.classList.contains("grid")) {
          return { grid, primaryCard: group };
        }
      }
    }
    // Fallback: unhatched page with no eggs yet — match 說明 card mentioning 攜帶用孵蛋器
    for (const grp of document.querySelectorAll(".xp-group")) {
      const legend = grp.querySelector(":scope > .legend")?.textContent?.trim();
      if (legend === "說明" && grp.textContent.includes("攜帶用孵蛋器") && grp.textContent.includes("親密度")) {
        const grid = grp.parentElement;
        if (grid && grid.classList.contains("grid")) {
          const primaryCard = grid.querySelector(':scope > .xp-group:not([data-pq-pet])');
          return { grid, primaryCard };
        }
      }
    }
    return null;
  }

  async function runSaveSupply(targetDef, override = null) {
    if (saving || !M || !targetDef) return;
    saving = true;
    statusNotice = { tone: "busy", text: "儲存寵物食品補給中…" };
    await enhancePetPage(true);

    try {
      const charId = await resolveActiveCharId();
      if (!charId) throw new Error("無法確認目前角色 ID，請稍後再試");
      const freshSnap = await fetchFreshSnapshot(charId);

      const opts = override || {
        useRestock: Boolean(formDraft?.useRestock),
        useTownBuy: Boolean(formDraft?.useTownBuy),
        below: formDraft?.below ?? 10,
        qty: formDraft?.qty ?? 60,
        shopBuyable: targetDef.shopBuyable,
      };
      const plan = buildPetFoodSupplyPlan(M, freshSnap, targetDef.foodId, opts);
      if (!plan.ok) throw new Error(plan.note || "設定無效");

      if (!plan.changed) {
        formDraft = null;
        statusNotice = { tone: "ok", text: "設定未變更（已是最新狀態）" };
        return;
      }

      let lastSnap = null;
      for (let i = 0; i < plan.commands.length; i += 1) {
        const r = await sendCharacterCommand(charId, plan.commands[i]);
        if (!r.ok) throw new Error(r.error || "儲存失敗");
        if (r.snapshot?.config) lastSnap = r.snapshot;
        if (i < plan.commands.length - 1) await new Promise((res) => setTimeout(res, 70));
      }
      if (!lastSnap?.config) {
        try { await fetchFreshSnapshot(charId); } catch {}
      }

      formDraft = null;
      const removed = !opts.useRestock && !opts.useTownBuy;
      const syncNote = plan.syncedProfiles.length ? `（已同步配置 ${plan.syncedProfiles.join("、")}）` : "";
      const cleanNote = plan.cleanedConflicts.length ? `；已自動移出「${plan.cleanedConflicts.join("、")}」` : "";
      statusNotice = {
        tone: "ok",
        text: removed
          ? `✓ 已移除「${targetDef.foodName}」補給設定${syncNote}`
          : `✓ 已儲存「${targetDef.foodName}」補給（<${opts.below} 補至 ${opts.qty}）${syncNote}${cleanNote}`,
      };
    } catch (err) {
      statusNotice = { tone: "error", text: `儲存失敗：${err?.message || String(err)}` };
    } finally {
      saving = false;
      await enhancePetPage(true);
    }
  }

  function renderSupplyCard(gridInfo, targets) {
    const { grid } = gridInfo;
    grid.classList.add("pq-pet-grid");

    let card = grid.querySelector(':scope > .pq-pet-supply-card[data-pq-pet="card"]');
    if (!card) {
      card = document.createElement("div");
      card.className = "xp-group pq-pet-supply-card";
      card.dataset.pqPet = "card";
      grid.append(card);
    }

    const activeTarget = (selectedMobId != null && targets.find((t) => t.mob === selectedMobId))
      || targets[0]
      || null;

    if (!activeTarget) {
      const hasUnknownActivePet = Boolean(liveSnapshot?.pet && liveSnapshot.pet.mob != null);
      const emptySig = JSON.stringify(["empty", Boolean(liveSnapshot?.config), hasUnknownActivePet]);
      if (card.dataset.pqPetSig === emptySig) return;
      card.dataset.pqPetSig = emptySig;
      card.replaceChildren();

      const legend = document.createElement("div");
      legend.className = "legend";
      legend.textContent = "寵物食品補給（快速設定）";
      const body = document.createElement("div");
      body.className = "pq-pet-body";
      const p = document.createElement("p");
      p.className = "pq-pet-muted";
      p.textContent = !liveSnapshot?.config
        ? "讀取角色寵物資料中…"
        : hasUnknownActivePet
          ? "正在同步最新寵物目錄資料，請稍候或重新整理頁面…"
          : "目前沒有攜帶中的寵物或背包內的寵物蛋；孵化寵物後即可在此一鍵設定飼料補給。";
      body.append(p);
      card.append(legend, body);
      return;
    }

    void loadItemIcons([activeTarget.foodId]);
    const state = readPetFoodSupplyState(liveSnapshot, activeTarget.foodId);
    const draftKey = `${liveCharId || ""}:${activeTarget.mob}:${activeTarget.foodId}`;
    if (!formDraft || formDraft.key !== draftKey) {
      const hasAny = state.useRestock || state.useTownBuy;
      formDraft = {
        key: draftKey,
        useRestock: hasAny ? state.useRestock : true,
        useTownBuy: hasAny ? state.useTownBuy : Boolean(activeTarget.shopBuyable),
        below: state.below,
        qty: state.qty,
        dirty: false,
      };
    }

    const sig = JSON.stringify([
      draftKey,
      targets.map((t) => t.mob),
      state,
      formDraft,
      saving,
      statusNotice,
      itemIconEpoch,
    ]);
    if (card.dataset.pqPetSig === sig && card.firstElementChild) return;
    card.dataset.pqPetSig = sig;
    card.replaceChildren();

    const legend = document.createElement("div");
    legend.className = "legend";
    legend.textContent = "寵物食品補給（快速設定）";
    card.append(legend);

    const body = document.createElement("div");
    body.className = "pq-pet-body";

    // Optional selector when multiple eggs/pets exist
    if (targets.length > 1) {
      const picker = document.createElement("div");
      picker.className = "pq-pet-row";
      const lbl = document.createElement("span");
      lbl.className = "pq-pet-lbl";
      lbl.textContent = "目標寵物：";
      const sel = document.createElement("select");
      sel.className = "xp-input pq-pet-select";
      for (const t of targets) {
        const opt = document.createElement("option");
        opt.value = String(t.mob);
        opt.textContent = `${t.petName}${t.active ? "（攜帶中）" : "（背包蛋）"} · ${t.foodName}`;
        if (t.mob === activeTarget.mob) opt.selected = true;
        sel.append(opt);
      }
      sel.addEventListener("change", () => {
        selectedMobId = Number(sel.value);
        formDraft = null;
        statusNotice = null;
        void enhancePetPage(true);
      });
      picker.append(lbl, sel);
      body.append(picker);
    }

    // Food summary header with icon + bag qty + hourly burn rate
    const head = document.createElement("div");
    head.className = "pq-pet-food-head";
    const iconUrl = itemIconUrls.get(activeTarget.foodId);
    if (iconUrl) {
      const img = document.createElement("img");
      img.className = "pq-pet-food-icon";
      img.src = iconUrl;
      img.alt = "";
      img.width = 24;
      img.height = 24;
      head.append(img);
    }
    const foodInfo = document.createElement("div");
    foodInfo.className = "pq-pet-food-info";
    const foodTitle = document.createElement("div");
    foodTitle.className = "pq-pet-food-name";
    foodTitle.textContent = `${activeTarget.foodName} `;
    const idTag = document.createElement("span");
    idTag.className = "pq-pet-id";
    idTag.textContent = `#${activeTarget.foodId}`;
    foodTitle.append(idTag);

    const rate = estimatePetFeedsPerHour(activeTarget);
    const meta = document.createElement("div");
    meta.className = "pq-pet-food-meta";
    const bagSpan = document.createElement("span");
    bagSpan.className = `pq-pet-bag${state.bagQty < 1 ? " is-empty" : ""}`;
    bagSpan.textContent = `背包 ${state.bagQty} 個`;
    meta.append(bagSpan);
    if (rate) {
      const rateSpan = document.createElement("span");
      rateSpan.textContent = `約 ${rate.feedsPerHour} 個／小時`;
      meta.append(rateSpan);
    }
    const statusPill = document.createElement("span");
    const activeSources = [state.useRestock && "倉庫", state.useTownBuy && "商店"].filter(Boolean);
    statusPill.className = `pq-pet-status-pill ${activeSources.length ? "is-on" : "is-off"}`;
    statusPill.textContent = activeSources.length
      ? `目前：${activeSources.join("＋")}（<${state.below}→${state.qty}）`
      : "目前：未設定補給";
    meta.append(statusPill);

    foodInfo.append(foodTitle, meta);
    head.append(foodInfo);
    body.append(head);

    // Quick preset pills
    const presetsRow = document.createElement("div");
    presetsRow.className = "pq-pet-presets";
    const presetLbl = document.createElement("span");
    presetLbl.className = "pq-pet-lbl";
    presetLbl.textContent = "快速套用：";
    presetsRow.append(presetLbl);
    for (const p of PRESETS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "xp-btn small pq-pet-preset-btn";
      btn.textContent = `${p.label} ${p.below}→${p.qty}`;
      btn.disabled = saving;
      if (formDraft.below === p.below && formDraft.qty === p.qty) btn.classList.add("is-active");
      btn.addEventListener("click", () => {
        formDraft = { ...formDraft, below: p.below, qty: p.qty, dirty: true };
        statusNotice = null;
        void enhancePetPage(true);
      });
      presetsRow.append(btn);
    }
    body.append(presetsRow);

    // Source checkboxes (restock + townBuy)
    const checks = document.createElement("div");
    checks.className = "pq-pet-checks";

    const mkCheck = (checked, disabled, labelText, onChange) => {
      const lbl = document.createElement("label");
      lbl.className = `pq-pet-check${disabled ? " is-disabled" : ""}`;
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = checked;
      cb.disabled = disabled || saving;
      cb.addEventListener("change", () => onChange(cb.checked));
      lbl.append(cb, document.createTextNode(labelText));
      return lbl;
    };

    checks.append(
      mkCheck(formDraft.useRestock, false, "倉庫補給（回城先從倉庫領取）", (v) => {
        formDraft = { ...formDraft, useRestock: v, dirty: true };
        statusNotice = null;
        void enhancePetPage(true);
      }),
      mkCheck(
        activeTarget.shopBuyable ? formDraft.useTownBuy : false,
        !activeTarget.shopBuyable,
        activeTarget.shopBuyable
          ? `回城購買（商店不夠自動買${activeTarget.shopPrice != null ? ` · ${activeTarget.shopPrice} Zeny` : ""}）`
          : "回城購買（此飼料商店無販售，請先放入倉庫）",
        (v) => {
          formDraft = { ...formDraft, useTownBuy: v, dirty: true };
          statusNotice = null;
          void enhancePetPage(true);
        }
      )
    );
    body.append(checks);

    // Below / Qty numeric inputs
    const nums = document.createElement("div");
    nums.className = "pq-pet-nums";
    const belowInput = document.createElement("input");
    belowInput.type = "number";
    belowInput.min = "1";
    belowInput.max = "9999";
    belowInput.className = "xp-input pq-pet-num-input";
    belowInput.value = String(formDraft.below);
    belowInput.disabled = saving;
    belowInput.setAttribute("aria-label", "寵物飼料補給觸發數量");
    belowInput.addEventListener("input", () => {
      formDraft = { ...formDraft, below: Number(belowInput.value) || 0, dirty: true };
    });

    const qtyInput = document.createElement("input");
    qtyInput.type = "number";
    qtyInput.min = "1";
    qtyInput.max = "9999";
    qtyInput.className = "xp-input pq-pet-num-input";
    qtyInput.value = String(formDraft.qty);
    qtyInput.disabled = saving;
    qtyInput.setAttribute("aria-label", "寵物飼料補貨目標數量");
    qtyInput.addEventListener("input", () => {
      formDraft = { ...formDraft, qty: Number(qtyInput.value) || 0, dirty: true };
    });

    nums.append(
      document.createTextNode("背包低於 "),
      belowInput,
      document.createTextNode(" 個時，補到 "),
      qtyInput,
      document.createTextNode(" 個")
    );
    body.append(nums);

    if (state.conflicts.length > 0 && (formDraft.useRestock || formDraft.useTownBuy)) {
      const warn = document.createElement("div");
      warn.className = "pq-pet-warn";
      warn.textContent = `⚠ 此飼料目前在「${state.conflicts.join("、")}」清單中，按儲存將自動移出以免衝突。`;
      body.append(warn);
    }

    // Action buttons
    const actions = document.createElement("div");
    actions.className = "pq-pet-actions";

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "xp-btn small pq-pet-save-btn";
    saveBtn.disabled = saving;
    saveBtn.textContent = saving ? "儲存中…" : "儲存補給設定";
    saveBtn.addEventListener("click", () => {
      void runSaveSupply(activeTarget);
    });
    actions.append(saveBtn);

    if (state.useRestock || state.useTownBuy) {
      const rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.className = "xp-btn small pq-pet-remove-btn";
      rmBtn.disabled = saving;
      rmBtn.textContent = "關閉此飼料補給";
      rmBtn.addEventListener("click", () => {
        void runSaveSupply(activeTarget, {
          useRestock: false,
          useTownBuy: false,
          below: formDraft.below,
          qty: formDraft.qty,
          shopBuyable: activeTarget.shopBuyable,
        });
      });
      actions.append(rmBtn);
    }
    body.append(actions);

    if (statusNotice?.text) {
      const msg = document.createElement("div");
      msg.className = `pq-pet-notice is-${statusNotice.tone || "ok"}`;
      msg.textContent = statusNotice.text;
      body.append(msg);
    }

    card.append(body);
  }

  let observer = null;

  async function enhancePetPage(force = false) {
    if (enhancing) return;
    const gridInfo = findPetGrid();
    if (!gridInfo) return;

    const ok = await ensureCatalog();
    if (!ok || !petCatalogCache) return;
    if (!liveSnapshot?.config || !liveCharId) void ensureFallbackSnapshot();

    const freshGrid = findPetGrid();
    if (!freshGrid) return;

    enhancing = true;
    try {
      const targets = resolvePetTargetsFromSnapshot(liveSnapshot, petCatalogCache);
      // Do not clobber user's unsaved form edits on background snapshot ticks unless forced
      if (!force && formDraft?.dirty) {
        const card = freshGrid.grid.querySelector(':scope > .pq-pet-supply-card[data-pq-pet="card"]');
        if (card) return;
      }
      renderSupplyCard(freshGrid, targets);
    } finally {
      if (observer) observer.takeRecords();
      enhancing = false;
    }
  }

  function scheduleEnhance() {
    if (enhancing || saving) return;
    if (scheduleTimer) return;
    scheduleTimer = window.setTimeout(() => {
      scheduleTimer = 0;
      void enhancePetPage(false);
    }, 40);
  }

  observer = new MutationObserver((mutations) => {
    if (enhancing || saving) return;
    const gridInfo = findPetGrid();
    if (!gridInfo) return;
    const existing = gridInfo.grid.querySelector(':scope > .pq-pet-supply-card[data-pq-pet="card"]');
    if (!existing) {
      scheduleEnhance();
      return;
    }
    for (const m of mutations) {
      const t = m.target;
      if (!t || t.nodeType !== 1) continue;
      if (t.closest?.('[data-pq-pet], [data-pq-sk], #pq-ctx-menu, #pq-ctx-toast')) continue;
      if (m.type === "childList") {
        const nodes = [...m.addedNodes, ...m.removedNodes];
        if (nodes.length > 0 && nodes.every((n) => n.nodeType === 1 && n.hasAttribute?.("data-pq-pet"))) continue;
      }
      if (gridInfo.grid.contains(t)) {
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

  if (findPetGrid()) {
    scheduleEnhance();
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
