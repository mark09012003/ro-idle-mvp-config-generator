(function (root) {
  const M = root.QuickConfigModel;
  const RETRYABLE_CODES = new Set(["BUSY_CATCHING_UP", "SERVER_BUSY", "RATE_LIMITED", "REVISION_CONFLICT"]);

  function findMapOverridesGroup(doc = typeof document !== "undefined" ? document : null) {
    if (!doc) return null;
    const legends = doc.querySelectorAll(".xp-group > .legend, fieldset > legend");
    for (const leg of legends) {
      const text = (leg.textContent || "").trim();
      if (text === "依地圖另外設定" || text.startsWith("依地圖另外設定")) {
        const group = leg.parentElement;
        if (group && group.querySelector('button')) {
          return group;
        }
      }
    }
    return null;
  }

  function detectEditedCharIdFromDom(groupEl, activeCharId) {
    const scope = groupEl?.closest?.(".grid.gap-2") || document;
    const sel = scope?.querySelector?.('select[aria-label="編輯哪隻角色的掛機設定"]')
      || document.querySelector('select[aria-label="編輯哪隻角色的掛機設定"]');
    if (sel && sel.value && /^\d+$/.test(String(sel.value).trim())) {
      return String(sel.value).trim();
    }
    return activeCharId ? String(activeCharId) : "";
  }

  function hasUnsavedConfigEdits(groupEl) {
    const rootEl = groupEl?.closest?.(".grid.gap-2") || document;
    const buttons = [...(rootEl?.querySelectorAll?.("button") || [])];
    return buttons.some((b) => !b.disabled && /^(?:還原修改|放棄修改)$/.test((b.textContent || "").trim()));
  }

  const exported = {
    findMapOverridesGroup,
    detectEditedCharIdFromDom,
    hasUnsavedConfigEdits,
  };

  root.PQMapOverrideStashEnhancer = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }

  if (typeof document === "undefined" || typeof window === "undefined" || !root.chrome?.runtime?.getURL || !M) {
    return;
  }
  if (!/^https:\/\/playpq\.com$/i.test(window.location.origin)) {
    return;
  }

  const STASH_KEY = M.MAP_OVERRIDE_STASH_KEY || "pq_map_override_stash_v1";
  const state = {
    open: false,
    busy: false,
    stash: [],
    query: "",
    swapItemId: "",
    msg: "",
    msgTone: "",
    activeCharId: "",
    targetCharId: "",
    charNameById: new Map(),
    snapById: new Map(),
    mapNameById: new Map(),
    catalogLoaded: false,
    mountedGroup: null,
    boxEl: null,
    searchInputEl: null,
    bodyOuterEl: null,
    bodyHostEl: null,
    headCountEl: null,
    headCapEl: null,
    toggleBtnEl: null,
    backupAllBtnEl: null,
    msgEl: null,
  };

  const mapNameOf = (mid) => state.mapNameById.get(mid) || mid;

  function setMsg(text, tone = "ok") {
    state.msg = text || "";
    state.msgTone = tone || "";
    if (state.msgEl) {
      state.msgEl.textContent = state.msg;
      state.msgEl.dataset.tone = state.msgTone;
      state.msgEl.hidden = !state.msg;
    }
  }

  async function loadCatalogMapNames() {
    if (state.catalogLoaded) return;
    state.catalogLoaded = true;
    try {
      const res = await chrome.runtime.sendMessage({
        type: "ro-vault:get-catalogs",
        keys: ["roCatalog", "marketTowns"],
      });
      const cats = res?.ok && res.catalogs ? res.catalogs : {};
      const roMaps = Array.isArray(cats.roCatalog) ? cats.roCatalog : (Array.isArray(cats.roCatalog?.maps) ? cats.roCatalog.maps : []);
      for (const m of roMaps) {
        if (m?.id && m?.name) state.mapNameById.set(String(m.id), String(m.name));
      }
      if (cats.marketTowns && typeof cats.marketTowns === "object") {
        for (const [id, name] of Object.entries(cats.marketTowns)) {
          if (id && name && !state.mapNameById.has(id)) state.mapNameById.set(id, String(name));
        }
      }
      if (state.boxEl?.isConnected) renderBody();
    } catch {}
  }

  async function loadStash() {
    try {
      const got = await chrome.storage.local.get(STASH_KEY);
      state.stash = M.normalizeMapOverrideStash(got?.[STASH_KEY]);
    } catch {
      state.stash = [];
    }
    if (state.boxEl?.isConnected) renderBody();
  }

  async function saveStash(nextList) {
    state.stash = M.normalizeMapOverrideStash(nextList);
    try {
      await chrome.storage.local.set({ [STASH_KEY]: state.stash });
    } catch {}
    if (state.boxEl?.isConnected) renderBody();
  }

  async function resolveCharId(groupEl) {
    const domId = detectEditedCharIdFromDom(groupEl, state.activeCharId);
    if (domId) return domId;
    try {
      const res = await fetch("/api/characters", { credentials: "same-origin", signal: AbortSignal.timeout(8000) });
      if (res.ok) {
        const data = await res.json();
        const chars = Array.isArray(data?.characters) ? data.characters : [];
        for (const c of chars) {
          if (c?.id != null) state.charNameById.set(String(c.id), String(c.name || c.id));
        }
        if (chars.length === 1) return String(chars[0].id);
      }
    } catch {}
    return state.activeCharId || "";
  }

  async function fetchSnapshot(charId, { force = false } = {}) {
    const cid = String(charId || "");
    if (!cid) throw new Error("無法確認目前角色 ID");
    const cached = state.snapById.get(cid);
    if (!force && cached && Date.now() - cached.at < 8000) return cached.snap;
    const res = await fetch(`/api/characters/${encodeURIComponent(cid)}?deferCatchup=1`, {
      credentials: "same-origin",
      signal: AbortSignal.timeout(12000),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.error?.message || `讀取角色設定失敗（HTTP ${res.status}）`);
    const snap = body?.view?.snapshot || body?.snapshot;
    if (!snap || typeof snap !== "object" || !snap.config) throw new Error("未取得角色設定資料");
    state.snapById.set(cid, { snap, at: Date.now() });
    if (snap.character?.name) state.charNameById.set(cid, String(snap.character.name));
    return snap;
  }

  async function sendUpdateConfig(charId, nextConfig) {
    const cid = String(charId || "");
    if (!cid) throw new Error("無法確認目前角色 ID");
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const commandId = globalThis.crypto?.randomUUID
        ? globalThis.crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const res = await fetch(`/api/characters/${encodeURIComponent(cid)}/commands`, {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "content-type": "application/json",
          "x-ro-client": "1",
          "x-ro-config-level": "11",
        },
        body: JSON.stringify({ commandId, command: { type: "updateConfig", config: nextConfig } }),
        signal: AbortSignal.timeout(20000),
      });
      const text = await res.text();
      let body = {};
      try { body = text ? JSON.parse(text) : {}; } catch {}
      if (res.ok) {
        const view = body?.view && typeof body.view === "object" ? body.view : null;
        const snap = view?.snapshot || body?.snapshot || null;
        if (snap && typeof snap === "object") {
          state.snapById.set(cid, { snap, at: Date.now() });
          try {
            window.postMessage({
              source: "ro-vault-cmd-view",
              characterId: cid,
              view: view?.snapshot ? view : { snapshot: snap },
            }, window.location.origin);
          } catch {}
        }
        return snap;
      }
      const code = body?.error?.code || `HTTP_${res.status}`;
      const message = body?.error?.message || `HTTP ${res.status}`;
      if (attempt < 2 && (RETRYABLE_CODES.has(code) || [429, 502, 503, 504].includes(res.status))) {
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
        continue;
      }
      throw new Error(message);
    }
    throw new Error("伺服器忙碌，請稍後再試");
  }

  function confirmIfDirty() {
    if (!hasUnsavedConfigEdits(state.mountedGroup)) return true;
    return window.confirm(
      "掛機設定頁目前有尚未按「套用設定」的修改。\n執行暫存釋出／抽換會以伺服器目前設定寫入單圖覆寫，建議先按「套用設定」再操作。\n確定要直接繼續嗎？"
    );
  }

  async function runConfigMutation(mutator) {
    if (state.busy) return;
    if (!confirmIfDirty()) return;
    state.busy = true;
    renderBody();
    try {
      const cid = await resolveCharId(state.mountedGroup);
      state.targetCharId = cid;
      const snap = await fetchSnapshot(cid, { force: true });
      const nextCfg = M.clone(snap.config);
      const outcome = await mutator(nextCfg, snap, cid);
      if (outcome && outcome.writeConfig) {
        await sendUpdateConfig(cid, nextCfg);
      }
      if (outcome?.message) setMsg(outcome.message, outcome.tone || "ok");
    } catch (err) {
      setMsg(`操作失敗：${err?.message || String(err)}`, "error");
    } finally {
      state.busy = false;
      renderBody();
    }
  }

  function buildButton(text, className, onClick, { disabled = false, title = "" } = {}) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = className;
    btn.textContent = text;
    btn.disabled = Boolean(disabled);
    if (title) btn.title = title;
    btn.addEventListener("click", onClick);
    return btn;
  }

  function renderBody() {
    if (!state.boxEl || !state.boxEl.isConnected) return;
    const cid = detectEditedCharIdFromDom(state.mountedGroup, state.activeCharId) || state.targetCharId;
    if (cid && cid !== state.targetCharId) {
      state.targetCharId = cid;
      if (!state.snapById.has(cid)) {
        void fetchSnapshot(cid).then(() => renderBody()).catch(() => {});
      }
    }
    const snap = cid ? state.snapById.get(cid)?.snap : null;
    const activeList = Array.isArray(snap?.config?.mapOverrides) ? snap.config.mapOverrides : [];
    const overrideCount = activeList.length;
    const activeMapSet = new Set(activeList.flatMap((o) => (Array.isArray(o?.maps) ? o.maps : [])));

    if (state.headCountEl) state.headCountEl.textContent = `已暫存 ${state.stash.length} 筆`;
    if (state.headCapEl) {
      state.headCapEl.textContent = `目前配置 ${overrideCount}/12`;
      state.headCapEl.classList.toggle("is-full", overrideCount >= 12);
    }
    if (state.toggleBtnEl) {
      state.toggleBtnEl.textContent = state.open ? "收合 ▴" : "展開暫存／抽換 ▾";
    }
    if (state.backupAllBtnEl) {
      state.backupAllBtnEl.textContent = `備份全部 (${overrideCount})`;
      state.backupAllBtnEl.disabled = state.busy || overrideCount === 0;
    }

    if (state.bodyOuterEl) state.bodyOuterEl.hidden = !state.open;
    if (!state.bodyHostEl) return;
    if (!state.open) return;

    state.bodyHostEl.replaceChildren();

    // 1. Active mapOverrides strip (1-click Stash & Release)
    if (activeList.length > 0) {
      const secTitle = document.createElement("div");
      secTitle.className = "pq-mov-section-title";
      secTitle.textContent = `目前配置中的單圖（${overrideCount}/12，點「暫存釋出」可騰出空位）：`;
      state.bodyHostEl.append(secTitle);

      const chips = document.createElement("div");
      chips.className = "pq-mov-active-chips";
      activeList.forEach((ov, ovIdx) => {
        const sum = M.summarizeMapOverrideEntry(ov, mapNameOf);
        const title = sum.mapNames.join("、") || `第 ${ovIdx + 1} 筆`;
        const chip = document.createElement("span");
        chip.className = "pq-mov-active-chip";
        const nm = document.createElement("span");
        nm.className = "pq-mov-chip-name";
        nm.textContent = title;
        nm.title = `${title} (${sum.maps.join(", ")})`;
        chip.append(nm);
        if (sum.tags.length) {
          const mt = document.createElement("span");
          mt.className = "pq-mov-chip-meta";
          mt.textContent = sum.tags.join("・");
          chip.append(mt);
        }
        chip.append(buildButton("暫存釋出", "xp-btn small", () => {
          void runConfigMutation(async (nextCfg, liveSnap) => {
            const targetMap = ov.maps?.[0];
            if (!targetMap) return { writeConfig: false, message: "此筆沒有地圖，無法暫存", tone: "warn" };
            const res = M.stashAndReleaseMapOverride(nextCfg, targetMap, state.stash, {
              label: title,
              charName: liveSnap?.character?.name || "",
              wholeGroup: true,
            });
            if (!res.ok) return { writeConfig: false, message: "此筆沒有設定規則，略過暫存", tone: "warn" };
            await saveStash(res.list);
            return { writeConfig: true, message: `✓ 已將「${title}」暫存並釋出 1 格空位`, tone: "ok" };
          });
        }, { disabled: state.busy, title: `將「${title}」存入擴充暫存庫並自目前配置移除` }));
        chips.append(chip);
      });
      state.bodyHostEl.append(chips);
    }

    // 2. Stashed entries list (filtered by persistent search input)
    const stashHead = document.createElement("div");
    stashHead.className = "pq-mov-section-title";
    stashHead.textContent = `擴充暫存庫（${state.stash.length} 筆，與側邊欄即時共用）：`;
    state.bodyHostEl.append(stashHead);

    const kw = String(state.query || "").trim().toLowerCase();
    const filtered = state.stash.filter((item) => {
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

    if (!filtered.length) {
      const empty = document.createElement("div");
      empty.className = "pq-mov-empty";
      empty.textContent = state.stash.length
        ? "找不到符合搜尋條件的暫存地圖。"
        : "尚無暫存單圖。可按上方「備份全部」或單筆「暫存釋出」存到小助手，滿 12 筆時可隨時一鍵抽換。";
      state.bodyHostEl.append(empty);
      return;
    }

    const listEl = document.createElement("div");
    listEl.className = "pq-mov-list";

    const applyStashItem = (item, swapOutIndex = -1) => {
      void runConfigMutation(async (nextCfg, liveSnap) => {
        const res = M.applyStashedMapOverride(nextCfg, item, { swapOutIndex });
        if (!res.ok) {
          if (res.reason === "limit_reached") {
            state.swapItemId = item.id;
            return { writeConfig: false, message: "目前配置已滿 12/12，請選擇要換出並自動暫存的舊圖", tone: "warn" };
          }
          return { writeConfig: false, message: "載入暫存設定失敗", tone: "error" };
        }
        state.swapItemId = "";
        let extra = "";
        if (res.displacedEntry) {
          const dSum = M.summarizeMapOverrideEntry(res.displacedEntry, mapNameOf);
          const dTitle = dSum.mapNames.join("、");
          const up = M.upsertMapOverrideStash(state.stash, res.displacedEntry, {
            label: dTitle,
            charName: liveSnap?.character?.name || "",
            replaceSameMaps: true,
          });
          if (up.ok) await saveStash(up.list);
          extra = `，並自動暫存「${dTitle}」`;
        }
        const sum = M.summarizeMapOverrideEntry(item.entry, mapNameOf);
        const title = item.customLabel ? `${item.customLabel}（${sum.mapNames.join("、")}）` : sum.mapNames.join("、");
        return { writeConfig: true, message: `✓ 已套用「${title}」${extra}`, tone: "ok" };
      });
    };

    for (const item of filtered) {
      const sum = M.summarizeMapOverrideEntry(item.entry, mapNameOf);
      const mapTitle = sum.mapNames.join("、") || item.label || item.maps.join("、");
      const overlaps = sum.maps.some((m) => activeMapSet.has(m));
      const allLoaded = sum.maps.length > 0 && sum.maps.every((m) => activeMapSet.has(m));
      const needSwap = overrideCount >= 12 && !overlaps;
      const swapOpen = state.swapItemId === item.id && needSwap;

      const card = document.createElement("div");
      card.className = `pq-mov-item${allLoaded ? " is-loaded" : ""}`;

      const row = document.createElement("div");
      row.className = "pq-mov-row";

      const info = document.createElement("div");
      info.className = "pq-mov-info";

      const nameLine = document.createElement("div");
      nameLine.className = "pq-mov-name-line";
      const nm = document.createElement("span");
      nm.textContent = mapTitle;
      nameLine.append(nm);
      if (item.customLabel) {
        const tg = document.createElement("span");
        tg.className = "pq-mov-tag";
        tg.textContent = item.customLabel;
        nameLine.append(tg);
      }
      if (allLoaded) {
        const badge = document.createElement("span");
        badge.className = "pq-mov-in-badge";
        badge.textContent = "已在配置";
        nameLine.append(badge);
      }

      const sub = document.createElement("div");
      sub.className = "pq-mov-sub";
      sub.textContent = `${sum.tags.length ? sum.tags.join("・") : "空規則"}${item.charName ? ` · 來自 ${item.charName}` : ""}`;
      info.append(nameLine, sub);

      const btns = document.createElement("div");
      btns.className = "pq-mov-btns";
      btns.append(
        buildButton(needSwap ? "⇄ 抽換" : (overlaps ? "覆蓋" : "載入"), "xp-btn small", () => {
          if (needSwap) {
            state.swapItemId = swapOpen ? "" : item.id;
            renderBody();
          } else {
            applyStashItem(item, -1);
          }
        }, { disabled: state.busy }),
        buildButton("✎", "xp-btn small", async () => {
          const next = window.prompt(`為「${mapTitle}」設定備註標籤（留空清除）：`, item.customLabel || "");
          if (next === null) return;
          const r = M.renameMapOverrideStash(state.stash, item.id, next);
          if (r.ok) await saveStash(r.list);
        }, { disabled: state.busy, title: "編輯備註標籤" }),
        buildButton("×", "xp-btn small", async () => {
          if (!window.confirm(`確定從暫存庫刪除「${mapTitle}」？`)) return;
          if (state.swapItemId === item.id) state.swapItemId = "";
          const r = M.removeFromMapOverrideStash(state.stash, item.id);
          if (r.ok) {
            await saveStash(r.list);
            setMsg(`已刪除暫存「${mapTitle}」`, "ok");
          }
        }, { disabled: state.busy, title: "從暫存庫刪除" })
      );

      row.append(info, btns);
      card.append(row);

      if (swapOpen) {
        const swapBox = document.createElement("div");
        swapBox.className = "pq-mov-swap-box";
        const swapHead = document.createElement("div");
        swapHead.className = "pq-mov-swap-head";
        const sp = document.createElement("span");
        sp.textContent = "選擇要換出的舊圖（會自動存入暫存庫）：";
        swapHead.append(sp, buildButton("取消", "xp-btn small", () => {
          state.swapItemId = "";
          renderBody();
        }));
        const swapList = document.createElement("div");
        swapList.className = "pq-mov-swap-list";
        activeList.forEach((ov, ovIdx) => {
          const ovSum = M.summarizeMapOverrideEntry(ov, mapNameOf);
          const ovTitle = ovSum.mapNames.join("、") || `第 ${ovIdx + 1} 筆`;
          swapList.append(buildButton(
            `${ovTitle}${ovSum.tags.length ? ` (${ovSum.tags.join("・")})` : ""}`,
            "xp-btn small",
            () => applyStashItem(item, ovIdx),
            { disabled: state.busy, title: `自動暫存「${ovTitle}」並換入「${mapTitle}」` }
          ));
        });
        swapBox.append(swapHead, swapList);
        card.append(swapBox);
      }

      listEl.append(card);
    }

    state.bodyHostEl.append(listEl);
  }

  function ensureMounted() {
    const group = findMapOverridesGroup(document);
    if (!group) return;
    if (state.mountedGroup === group && state.boxEl?.isConnected) return;

    const existing = group.querySelector("[data-pq-mov-stash]");
    if (existing) existing.remove();

    const box = document.createElement("div");
    box.className = "pq-mov-box";
    box.setAttribute("data-pq-mov-stash", "1");

    const head = document.createElement("div");
    head.className = "pq-mov-head";

    const titleWrap = document.createElement("div");
    titleWrap.className = "pq-mov-title-wrap";
    const title = document.createElement("span");
    title.className = "pq-mov-title";
    title.textContent = "📦 單圖暫存庫（PQ小助手）";
    const countPill = document.createElement("span");
    countPill.className = "pq-mov-pill";
    const capPill = document.createElement("span");
    capPill.className = "pq-mov-pill";
    titleWrap.append(title, countPill, capPill);

    const acts = document.createElement("div");
    acts.className = "pq-mov-acts";
    const backupBtn = buildButton("備份全部 (0)", "xp-btn small", () => {
      void runConfigMutation(async (nextCfg, liveSnap) => {
        const res = M.stashAllMapOverrides(nextCfg, state.stash, {
          charName: liveSnap?.character?.name || "",
          labelFor: (entry) => M.summarizeMapOverrideEntry(entry, mapNameOf).mapNames.join("、"),
        });
        if (!res.ok) return { writeConfig: false, message: "目前沒有可備份的單圖設定", tone: "warn" };
        state.open = true;
        await saveStash(res.list);
        return { writeConfig: false, message: `✓ 已備份全部 ${res.count} 筆單圖到暫存庫`, tone: "ok" };
      });
    }, { title: "將目前配置中的單圖覆寫全部備份到小助手暫存庫" });

    const refreshBtn = buildButton("↻", "xp-btn small", async () => {
      try {
        const cid = await resolveCharId(group);
        state.targetCharId = cid;
        await fetchSnapshot(cid, { force: true });
        await loadStash();
        setMsg("✓ 已同步最新角色設定與暫存庫", "ok");
      } catch (err) {
        setMsg(err?.message || "重整失敗", "error");
      }
    }, { title: "重新讀取角色設定" });

    const toggleBtn = buildButton("展開暫存／抽換 ▾", "xp-btn small", () => {
      state.open = !state.open;
      renderBody();
      if (state.open) {
        void resolveCharId(group).then((cid) => cid && fetchSnapshot(cid)).then(() => renderBody()).catch(() => {});
      }
    });
    acts.append(backupBtn, refreshBtn, toggleBtn);
    head.append(titleWrap, acts);

    const msgEl = document.createElement("div");
    msgEl.className = "pq-mov-msg";
    msgEl.hidden = !state.msg;
    msgEl.textContent = state.msg;
    msgEl.dataset.tone = state.msgTone;

    const searchRow = document.createElement("div");
    searchRow.className = "pq-mov-search-row";
    const searchInput = document.createElement("input");
    searchInput.type = "search";
    searchInput.className = "xp-input pq-mov-search";
    searchInput.placeholder = "搜尋暫存地圖名稱、ID 或備註…";
    searchInput.value = state.query;
    searchInput.addEventListener("input", () => {
      state.query = searchInput.value;
      renderBody();
    });
    searchRow.append(searchInput);

    const bodyHost = document.createElement("div");
    bodyHost.style.display = "grid";
    bodyHost.style.gridTemplateColumns = "minmax(0, 1fr)";
    bodyHost.style.gap = "6px";

    // Keep persistent search input outside replaced bodyHost so IME/focus is never lost
    const bodyOuter = document.createElement("div");
    bodyOuter.className = "pq-mov-body";
    bodyOuter.hidden = !state.open;
    bodyOuter.append(searchRow, bodyHost);

    box.append(head, msgEl, bodyOuter);

    const legend = group.querySelector(":scope > .legend, :scope > legend");
    if (legend && legend.nextSibling) {
      group.insertBefore(box, legend.nextSibling);
    } else {
      group.prepend(box);
    }

    state.mountedGroup = group;
    state.boxEl = box;
    state.searchInputEl = searchInput;
    state.bodyOuterEl = bodyOuter;
    state.bodyHostEl = bodyHost;
    state.headCountEl = countPill;
    state.headCapEl = capPill;
    state.toggleBtnEl = toggleBtn;
    state.backupAllBtnEl = backupBtn;
    state.msgEl = msgEl;

    void loadCatalogMapNames();
    void loadStash();
    void resolveCharId(group).then((cid) => {
      if (!cid) return;
      state.targetCharId = cid;
      return fetchSnapshot(cid);
    }).then(() => renderBody()).catch(() => renderBody());
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || msg.source !== "ro-vault-log-stream") return;
    if (msg.type === "snapshot" && msg.snapshot && msg.characterId) {
      const cid = String(msg.characterId);
      state.activeCharId = cid;
      if (msg.snapshot.config) {
        state.snapById.set(cid, { snap: msg.snapshot, at: Date.now() });
        if (state.boxEl?.isConnected) renderBody();
      }
    } else if (msg.type === "characters" && Array.isArray(msg.characters)) {
      for (const c of msg.characters) {
        if (c?.id != null) state.charNameById.set(String(c.id), String(c.name || c.id));
      }
    }
  });

  if (chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && Object.prototype.hasOwnProperty.call(changes, STASH_KEY)) {
        state.stash = M.normalizeMapOverrideStash(changes[STASH_KEY]?.newValue);
        if (state.boxEl?.isConnected) renderBody();
      }
    });
  }

  let scheduled = false;
  function scheduleMount() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      ensureMounted();
    });
  }

  const mo = new MutationObserver(() => scheduleMount());
  if (document.documentElement) {
    mo.observe(document.documentElement, { childList: true, subtree: true });
    scheduleMount();
  }
  try {
    window.postMessage({ source: "ro-vault-ctx-req", type: "sync" }, window.location.origin);
  } catch {}
})(typeof globalThis !== "undefined" ? globalThis : this);
