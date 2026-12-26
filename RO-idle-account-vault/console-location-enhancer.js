(function (root) {
  const BLUE_GEMSTONE_ID = 717;
  const WARP_PORTAL_SKILL = "AL_WARP";
  const RETRYABLE_CODES = new Set(["BUSY_CATCHING_UP", "SERVER_BUSY", "RATE_LIMITED", "REVISION_CONFLICT"]);

  function formatCompactMinutes(totalMins) {
    const m = Math.max(1, Math.round(Number(totalMins) || 0));
    if (m < 60) return `${m}分`;
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r > 0 ? `${h}h${r}m` : `${h}h`;
  }

  function parseMvpStatusLine(line) {
    const text = String(line || "").trim();
    if (!text) return null;
    if (text === "這張圖沒有 MVP") {
      return { state: "none", names: [], mins: null, raw: text };
    }
    const aliveMatch = text.match(/^MVP\s*活著[（(](.+)[）)]$/);
    if (aliveMatch) {
      const inner = aliveMatch[1].trim();
      const firstPart = inner.split(/[；;]/)[0].replace(/^\d+\s*隻輪流出現[:：]\s*/, "").trim();
      const names = firstPart.split(/[、,，]/).map((s) => s.trim()).filter(Boolean);
      return { state: "alive", names, mins: 0, raw: text };
    }
    const respawnMatch = text.match(/^MVP\s*重生中.*?約\s*(\d+)\s*分鐘[（(](.+)[）)]$/);
    if (respawnMatch) {
      const mins = Number(respawnMatch[1]);
      const inner = respawnMatch[2].trim().replace(/^\d+\s*隻輪流出現[:：]\s*/, "");
      const names = inner.split(/[、,，]/).map((s) => s.trim()).filter(Boolean);
      return { state: "respawn", names, mins: Number.isFinite(mins) ? mins : null, raw: text };
    }
    const unknownMatch = text.match(/^MVP\s*還沒開始計時.*[（(](.+)[）)]$/);
    if (unknownMatch) {
      const inner = unknownMatch[1].trim().replace(/^\d+\s*隻輪流出現[:：]\s*/, "");
      const names = inner.split(/[、,，]/).map((s) => s.trim()).filter(Boolean);
      return { state: "unknown", names, mins: null, raw: text };
    }
    return { state: "unknown", names: [], mins: null, raw: text };
  }

  function summarizeMapMvpEntries(lines) {
    const parsed = (Array.isArray(lines) ? lines : [])
      .map(parseMvpStatusLine)
      .filter(Boolean);
    if (!parsed.length) {
      return { state: "none", pillText: "—", tooltip: "", aliveCount: 0, respawnCount: 0 };
    }
    const alive = parsed.filter((p) => p.state === "alive");
    const respawning = parsed.filter((p) => p.state === "respawn");
    const unknown = parsed.filter((p) => p.state === "unknown");
    const tooltip = parsed.map((p) => p.raw).join("\n");

    if (alive.length > 0) {
      const firstName = alive[0].names[0] || "MVP";
      const pillText = alive.length > 1
        ? `● ${firstName} +${alive.length - 1}`
        : `● ${firstName}`;
      return { state: "alive", pillText, tooltip, aliveCount: alive.length, respawnCount: respawning.length };
    }
    if (respawning.length > 0) {
      const soonest = respawning.slice().sort((a, b) => (a.mins ?? 99999) - (b.mins ?? 99999))[0];
      const timeStr = soonest.mins !== null ? formatCompactMinutes(soonest.mins) : "重生中";
      const bossName = soonest.names[0] || "";
      const pillText = bossName ? `⏳ ${timeStr} · ${bossName}` : `⏳ ${timeStr}`;
      return { state: "respawn", pillText, tooltip, aliveCount: 0, respawnCount: respawning.length };
    }
    if (unknown.length > 0) {
      return { state: "unknown", pillText: "未計時", tooltip, aliveCount: 0, respawnCount: 0 };
    }
    return { state: "none", pillText: "—", tooltip: "這張圖沒有 MVP", aliveCount: 0, respawnCount: 0 };
  }

  function buildWarpMemoViewModel(snapshot, mapNameFn = (id) => id) {
    if (!snapshot || typeof snapshot !== "object") return null;
    const rawLv = Number(snapshot.character?.skills?.[WARP_PORTAL_SKILL] ?? 0);
    const lv = Math.max(0, Math.min(4, Math.floor(rawLv)));
    if (lv < 1) return null;
    const slotCount = Math.max(0, Math.min(3, lv - 1));
    const curMapId = String(snapshot.mapId || "");
    const dead = snapshot.activity === "dead";
    const memoArr = Array.isArray(snapshot.warpMemo) ? snapshot.warpMemo : [];
    const gems = (Array.isArray(snapshot.inventory) ? snapshot.inventory : [])
      .filter((st) => Number(st?.itemId) === BLUE_GEMSTONE_ID)
      .reduce((acc, st) => acc + (Number(st?.qty) || 0), 0);
    const slots = [];
    for (let i = 0; i < slotCount; i += 1) {
      const mid = memoArr[i] ? String(memoArr[i]) : null;
      slots.push({
        index: i,
        mapId: mid,
        mapName: mid ? String(mapNameFn(mid) || mid) : "",
        isHere: Boolean(mid && mid === curMapId),
        canWarp: Boolean(mid && mid !== curMapId && !dead),
      });
    }
    return { lv, slotCount, curMapId, dead, gems, slots };
  }

  function findLocationPanel(doc = typeof document !== "undefined" ? document : null) {
    if (!doc) return null;
    // Classic: <Group title="地點與戰況"> (.xp-group > .legend)
    const legends = doc.querySelectorAll(".xp-group > .legend");
    for (const leg of legends) {
      if ((leg.textContent || "").trim() === "地點與戰況") {
        const grp = leg.parentElement;
        const inner = grp?.querySelector(":scope > .grid.gap-1") || grp;
        if (inner) return { kind: "classic", panel: grp, body: inner };
      }
    }
    // UI2: <XpWindow title="地點與目標">
    const captions = doc.querySelectorAll(".xp-title .caption, .xp-title");
    for (const cap of captions) {
      if ((cap.textContent || "").trim() === "地點與目標") {
        const win = cap.closest(".xp-window") || cap.parentElement?.parentElement;
        const body = win?.querySelector(".grid.gap-1") || null;
        if (win && body) return { kind: "ui2", panel: win, body };
      }
    }
    return null;
  }

  function findNativeWarpMemoContainer(bodyEl) {
    if (!bodyEl) return null;
    for (const child of bodyEl.children) {
      if (child.hasAttribute?.("data-pq-loc-memo") || child.hasAttribute?.("data-pq-loc-rot")) continue;
      const firstDiv = child.querySelector?.(":scope > div");
      const text = (firstDiv?.textContent || child.textContent || "").trim();
      if (text.startsWith("傳送之陣：") || text.startsWith("傳送之陣:")) {
        return child;
      }
    }
    return null;
  }

  function findNativeActionBar(bodyEl) {
    if (!bodyEl) return null;
    for (const child of bodyEl.children) {
      if (child.hasAttribute?.("data-pq-loc-memo") || child.hasAttribute?.("data-pq-loc-rot")) continue;
      const btns = [...(child.querySelectorAll?.("button") || [])];
      if (btns.some((b) => /^(?:前往其他地圖|收起)$/.test((b.textContent || "").trim()))) {
        return child;
      }
    }
    return null;
  }

  const exported = {
    formatCompactMinutes,
    parseMvpStatusLine,
    summarizeMapMvpEntries,
    buildWarpMemoViewModel,
    findLocationPanel,
    findNativeWarpMemoContainer,
    findNativeActionBar,
  };

  root.PQConsoleLocationEnhancer = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }

  if (typeof document === "undefined" || typeof window === "undefined" || !root.chrome?.runtime?.getURL) {
    return;
  }
  if (!/^https:\/\/playpq\.com$/i.test(window.location.origin)) {
    return;
  }

  const LS_MVP_OPEN_KEY = "pq_loc_mvp_open_v1";
  const LS_MVP_ALIVE_ONLY_KEY = "pq_loc_mvp_alive_only_v1";

  function readBoolPref(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      if (v === "1") return true;
      if (v === "0") return false;
    } catch {}
    return fallback;
  }

  const state = {
    charId: "",
    snapshot: null,
    mapNameById: new Map(),
    mapIdByName: new Map(),
    catalogLoaded: false,
    bootFetched: false,
    busy: false,
    feedback: "",
    feedbackTone: "",
    feedbackTimer: 0,
    mvpOpen: readBoolPref(LS_MVP_OPEN_KEY, true),
    mvpAliveOnly: readBoolPref(LS_MVP_ALIVE_ONLY_KEY, false),
  };

  const mapNameOf = (mid) => state.mapNameById.get(mid) || mid;

  function detectCurrentCharName() {
    const classicName = [...document.querySelectorAll(".xp-title .caption")]
      .map((c) => {
        const t = (c.textContent || "").trim();
        return t.match(/^.+? - \[([^\]]+)\]\s+.+?\s+Lv\.\d+\s*\/\s*Job\s+\d+$/)?.[1]
          || t.match(/^P文字冒險Q - \[([^\]]+)\]/)?.[1];
      })
      .find(Boolean);
    if (classicName) return classicName;
    const ui2Name = document.querySelector(
      '.ui2-avatar + div > b:first-child, .ui2-mstatus button[aria-label="打開完整狀態"] > b:first-child, b[class*="text-[var(--ink-name"]'
    );
    return (ui2Name?.textContent || "").replace(/^[★☆✦✧✪✫✬✭✮✯]\s*/, "").trim();
  }

  async function ensureInitialSnapshot() {
    if (state.snapshot || state.bootFetched) return;
    state.bootFetched = true;
    try {
      const cid = await resolveCharId();
      if (!cid || state.snapshot) return;
      const res = await fetch(`/api/characters/${encodeURIComponent(cid)}?deferCatchup=1`, {
        credentials: "same-origin",
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      const snap = data?.view?.snapshot || data?.snapshot;
      if (snap && typeof snap === "object" && !state.snapshot) {
        state.snapshot = snap;
        scheduleSync();
      }
    } catch {}
  }

  function setFeedback(text, tone = "ok") {
    state.feedback = text || "";
    state.feedbackTone = tone || "";
    clearTimeout(state.feedbackTimer);
    if (state.feedback) {
      state.feedbackTimer = setTimeout(() => {
        state.feedback = "";
        state.feedbackTone = "";
        scheduleSync();
      }, 3600);
    }
    scheduleSync();
  }

  async function loadMapCatalog() {
    if (state.catalogLoaded) return;
    state.catalogLoaded = true;
    try {
      const res = await chrome.runtime.sendMessage({
        type: "ro-vault:get-catalogs",
        keys: ["roCatalog", "marketTowns"],
      });
      const cats = res?.ok && res.catalogs ? res.catalogs : {};
      if (Array.isArray(cats.roCatalog?.maps)) {
        for (const m of cats.roCatalog.maps) {
          if (m?.id && m?.name) {
            const id = String(m.id);
            const name = String(m.name);
            state.mapNameById.set(id, name);
            if (!state.mapIdByName.has(name)) state.mapIdByName.set(name, id);
          }
        }
      }
      if (cats.marketTowns && typeof cats.marketTowns === "object") {
        for (const [id, name] of Object.entries(cats.marketTowns)) {
          if (id && name) {
            const nm = String(name);
            if (!state.mapNameById.has(id)) state.mapNameById.set(id, nm);
            if (!state.mapIdByName.has(nm)) state.mapIdByName.set(nm, id);
          }
        }
      }
      scheduleSync();
    } catch {}
  }

  async function resolveCharId() {
    if (state.charId) return state.charId;
    try {
      const res = await fetch("/api/characters", { credentials: "same-origin", signal: AbortSignal.timeout(8000) });
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data?.characters) ? data.characters : [];
        const curName = detectCurrentCharName();
        const hit = (curName ? list.find((c) => String(c?.name || "").trim() === curName) : null)
          || (list.length === 1 ? list[0] : null);
        if (hit?.id != null) {
          state.charId = String(hit.id);
          return state.charId;
        }
      }
    } catch {}
    return state.charId || "";
  }

  async function sendCommand(command) {
    if (state.busy) return false;
    state.busy = true;
    scheduleSync();
    try {
      const cid = await resolveCharId();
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
          body: JSON.stringify({ commandId, command }),
          signal: AbortSignal.timeout(15000),
        });
        const text = await res.text();
        let body = {};
        try { body = text ? JSON.parse(text) : {}; } catch {}
        if (res.ok) {
          const view = body?.view && typeof body.view === "object" ? body.view : null;
          const snap = view?.snapshot || body?.snapshot || null;
          if (snap && typeof snap === "object") {
            state.snapshot = snap;
            try {
              window.postMessage({
                source: "ro-vault-cmd-view",
                characterId: cid,
                view: view?.snapshot ? view : { snapshot: snap },
              }, window.location.origin);
            } catch {}
          }
          return true;
        }
        const code = body?.error?.code || `HTTP_${res.status}`;
        const message = body?.error?.message || `HTTP ${res.status}`;
        if (attempt < 2 && (RETRYABLE_CODES.has(code) || [429, 502, 503, 504].includes(res.status))) {
          await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
          continue;
        }
        throw new Error(message);
      }
      throw new Error("伺服器忙碌，請稍後再試");
    } catch (err) {
      setFeedback(`操作失敗：${err?.message || String(err)}`, "error");
      return false;
    } finally {
      state.busy = false;
      scheduleSync();
    }
  }

  async function warpToMap(mapId, label) {
    if (!mapId || state.busy) return;
    if (state.snapshot?.activity === "dead") {
      setFeedback("死亡狀態無法傳送", "error");
      return;
    }
    if (state.snapshot?.mapId === mapId) return;
    const ok = await sendCommand({ type: "selectMap", mapId });
    if (ok) setFeedback(`✓ 已前往 ${label || mapNameOf(mapId)}`, "ok");
  }

  function parseNativeMemoRows(nativeMemoEl) {
    const headerText = (nativeMemoEl?.querySelector(":scope > div")?.textContent || "").trim();
    const canRecord = headerText.includes("這裡可以記錄");
    const lv1Only = headerText.includes("Lv1");
    const statusText = headerText.replace(/^傳送之陣[:：]\s*/, "");
    const hintText = (nativeMemoEl?.querySelector(":scope > p")?.textContent || "").trim();
    const rowEls = [...(nativeMemoEl?.querySelectorAll(":scope > div.flex") || [])];
    const nativeSlots = rowEls.map((rowEl, idx) => {
      const spanText = (rowEl.querySelector("span")?.textContent || "").trim();
      const mapLabel = spanText.replace(/^第\s*\d+\s*格[:：]\s*/, "").trim();
      const btns = [...rowEl.querySelectorAll("button")];
      const recordBtn = btns.find((b) => (b.textContent || "").trim() === "記錄這裡") || null;
      const clearBtn = btns.find((b) => (b.textContent || "").trim() === "清掉") || null;
      return {
        index: idx,
        label: mapLabel === "（空）" ? "" : mapLabel,
        recordBtn,
        clearBtn,
      };
    });
    return { canRecord, lv1Only, statusText, hintText, nativeSlots };
  }

  function renderWarpMemoCard(bodyEl, nativeMemoEl) {
    let card = bodyEl.querySelector(":scope > [data-pq-loc-memo]");
    if (!nativeMemoEl) {
      if (card) card.remove();
      return;
    }
    nativeMemoEl.classList.add("pq-loc-native-hidden");
    if (!card) {
      card = document.createElement("div");
      card.className = "pq-loc-card";
      card.setAttribute("data-pq-loc-memo", "1");
      nativeMemoEl.insertAdjacentElement("afterend", card);
    }

    const parsed = parseNativeMemoRows(nativeMemoEl);
    const vm = buildWarpMemoViewModel(state.snapshot, mapNameOf);
    const slotCount = vm ? vm.slotCount : parsed.nativeSlots.length;
    const dead = Boolean(vm?.dead);

    const frag = document.createDocumentFragment();

    // Header
    const head = document.createElement("div");
    head.className = "pq-loc-head";
    const headL = document.createElement("div");
    headL.className = "pq-loc-head-left";
    const title = document.createElement("span");
    title.className = "pq-loc-head-title";
    title.textContent = "🌀 傳送之陣";
    const statusBadge = document.createElement("span");
    statusBadge.className = `pq-loc-badge${parsed.canRecord ? " is-ok" : ""}`;
    statusBadge.textContent = parsed.lv1Only ? "Lv1 僅儲存點" : parsed.canRecord ? "可記錄" : "不可記";
    statusBadge.title = parsed.statusText || "";
    headL.append(title, statusBadge);

    const headR = document.createElement("div");
    headR.className = "pq-loc-head-right";
    if (vm && slotCount > 0) {
      const gemBadge = document.createElement("span");
      gemBadge.className = `pq-loc-badge${vm.gems > 0 ? " is-accent" : " is-danger"}`;
      gemBadge.textContent = `💎 ${vm.gems}`;
      gemBadge.title = `身上藍色魔力礦石：${vm.gems} 顆`;
      headR.append(gemBadge);
    }
    if (parsed.hintText || parsed.statusText) {
      const infoIco = document.createElement("span");
      infoIco.className = "pq-loc-info-ico";
      infoIco.textContent = "i";
      infoIco.title = [parsed.statusText, parsed.hintText].filter(Boolean).join("\n");
      headR.append(infoIco);
    }
    head.append(headL, headR);
    frag.append(head);

    // Memo slot rows
    if (slotCount > 0) {
      const listEl = document.createElement("div");
      listEl.className = "pq-loc-memo-list";

      for (let i = 0; i < slotCount; i += 1) {
        const vmSlot = vm?.slots?.[i] || null;
        const domSlot = parsed.nativeSlots[i] || null;
        const displayLabel = domSlot?.label || vmSlot?.mapName || "";
        const mapId = vmSlot?.mapId || (displayLabel ? state.mapIdByName.get(displayLabel) || null : null);
        const isHere = Boolean(vmSlot?.isHere || (domSlot?.recordBtn?.disabled && displayLabel));

        const row = document.createElement("div");
        row.className = `pq-loc-memo-row${isHere ? " is-here" : ""}`;
        row.dataset.slot = String(i);

        const num = document.createElement("span");
        num.className = "pq-loc-slot-num";
        num.textContent = String(i + 1);
        row.append(num);

        if (displayLabel || mapId) {
          const goBtn = document.createElement("button");
          goBtn.type = "button";
          goBtn.className = "pq-loc-memo-go";
          const canGo = Boolean(mapId && !isHere && !dead && !state.busy);
          goBtn.disabled = !canGo;
          goBtn.title = isHere
            ? `目前已位於「${displayLabel}」`
            : dead
              ? "死亡狀態無法傳送"
              : mapId
                ? `點擊立即前往「${displayLabel}」（符合條件時自動施放傳送之陣）`
                : `${displayLabel}（等待角色快照同步後可一鍵前往）`;
          if (!isHere && mapId) {
            const ico = document.createElement("span");
            ico.className = "pq-loc-memo-go-icon";
            ico.textContent = "▶";
            goBtn.append(ico);
          }
          const nm = document.createElement("span");
          nm.className = "pq-loc-memo-name";
          nm.textContent = displayLabel || mapNameOf(mapId);
          goBtn.append(nm);
          if (isHere) {
            const hereTag = document.createElement("span");
            hereTag.className = "pq-loc-badge is-accent";
            hereTag.textContent = "在此";
            goBtn.append(hereTag);
          }
          if (canGo) {
            goBtn.addEventListener("click", () => void warpToMap(mapId, displayLabel));
          }
          row.append(goBtn);
        } else {
          const empty = document.createElement("span");
          empty.className = "pq-loc-memo-empty";
          empty.textContent = "（空）";
          row.append(empty);
        }

        const acts = document.createElement("div");
        acts.className = "pq-loc-memo-acts";
        if (parsed.canRecord && (!isHere)) {
          const recBtn = document.createElement("button");
          recBtn.type = "button";
          recBtn.className = "pq-loc-mini-btn";
          recBtn.disabled = Boolean(state.busy || domSlot?.recordBtn?.disabled);
          recBtn.textContent = displayLabel ? "覆寫" : "記此圖";
          recBtn.title = `將目前所在地圖記錄到第 ${i + 1} 格`;
          recBtn.addEventListener("click", () => {
            if (domSlot?.recordBtn?.isConnected && !domSlot.recordBtn.disabled) {
              domSlot.recordBtn.click();
            } else {
              void sendCommand({ type: "warpMemo", slot: i });
            }
          });
          acts.append(recBtn);
        }
        if (displayLabel || mapId) {
          const clrBtn = document.createElement("button");
          clrBtn.type = "button";
          clrBtn.className = "pq-loc-mini-btn is-danger";
          clrBtn.disabled = Boolean(state.busy);
          clrBtn.textContent = "✕";
          clrBtn.title = `清除第 ${i + 1} 格記錄`;
          clrBtn.addEventListener("click", () => {
            if (domSlot?.clearBtn?.isConnected) {
              domSlot.clearBtn.click();
            } else {
              void sendCommand({ type: "warpMemo", slot: i, clear: true });
            }
          });
          acts.append(clrBtn);
        }
        row.append(acts);
        listEl.append(row);
      }
      frag.append(listEl);
    }

    if (state.feedback) {
      const fb = document.createElement("div");
      fb.className = "pq-loc-feedback";
      fb.dataset.tone = state.feedbackTone || "ok";
      fb.textContent = state.feedback;
      frag.append(fb);
    }

    card.replaceChildren(frag);
  }

  function renderRotationCard(bodyEl, nativeRotEl) {
    let card = bodyEl.querySelector(":scope > [data-pq-loc-rot]");
    if (!nativeRotEl) {
      if (card) card.remove();
      return;
    }
    nativeRotEl.classList.add("pq-loc-native-hidden");
    if (!card) {
      card = document.createElement("div");
      card.className = "pq-loc-card";
      card.setAttribute("data-pq-loc-rot", "1");
      nativeRotEl.insertAdjacentElement("afterend", card);
    }

    const headRow = nativeRotEl.querySelector(":scope > div");
    const statusRaw = (headRow?.querySelectorAll("span")?.[1]?.textContent || "").trim();
    const rotSnap = state.snapshot?.mapRotation || null;
    const snapMaps = Array.isArray(rotSnap?.maps) ? rotSnap.maps : [];
    const curMapId = String(state.snapshot?.mapId || rotSnap?.map || "");
    const nextMapId = rotSnap?.next ? String(rotSnap.next) : "";
    const dead = state.snapshot?.activity === "dead";

    const liEls = [...nativeRotEl.querySelectorAll("details ul > li")];
    const items = liEls.map((li, idx) => {
      const nameSpan = li.querySelector(":scope > span");
      const rawName = (nameSpan?.textContent || "").trim();
      const isCurrent = rawName.endsWith("（目前）");
      const mapLabel = rawName.replace(/（目前）$/, "").trim();
      const mapId = snapMaps[idx] ? String(snapMaps[idx]) : (state.mapIdByName.get(mapLabel) || "");
      const mvpLines = [...li.querySelectorAll("div > div")].map((d) => (d.textContent || "").trim()).filter(Boolean);
      const mvp = summarizeMapMvpEntries(mvpLines);
      return { index: idx, mapId, mapLabel, isCurrent: isCurrent || Boolean(mapId && mapId === curMapId), mvp };
    });

    const aliveTotal = items.filter((it) => it.mvp.state === "alive").length;
    const respawnTotal = items.filter((it) => it.mvp.state === "respawn").length;

    const frag = document.createDocumentFragment();

    // Header
    const head = document.createElement("div");
    head.className = "pq-loc-head";
    const headL = document.createElement("div");
    headL.className = "pq-loc-head-left";
    const title = document.createElement("span");
    title.className = "pq-loc-head-title";
    title.textContent = "🔄 地圖輪替";
    headL.append(title);
    if (items.length) {
      const cnt = document.createElement("span");
      cnt.className = "pq-loc-badge";
      cnt.textContent = `${items.length} 站`;
      headL.append(cnt);
    }
    const headR = document.createElement("div");
    headR.className = "pq-loc-head-right";
    if (statusRaw) {
      const shortStatus = statusRaw.split("，下一張")[0].trim();
      const pill = document.createElement("span");
      pill.className = `pq-loc-badge${shortStatus.includes("暫停") ? " is-warn" : " is-accent"}`;
      pill.textContent = shortStatus.replace(/^這張還剩\s*/, "剩 ");
      pill.title = statusRaw;
      headR.append(pill);
    }
    head.append(headL, headR);
    frag.append(head);

    // Next map row
    const nextMatch = statusRaw.match(/下一張\s+(.+)$/);
    const nextLabel = nextMatch ? nextMatch[1].trim() : (nextMapId ? mapNameOf(nextMapId) : "");
    if (nextLabel) {
      const subRow = document.createElement("div");
      subRow.className = "pq-loc-rot-status";
      const lbl = document.createElement("span");
      lbl.className = "pq-loc-rot-text";
      lbl.textContent = "下一張";
      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "pq-loc-rot-next";
      nextBtn.textContent = `→ ${nextLabel}`;
      nextBtn.disabled = !nextMapId || dead || state.busy || nextMapId === curMapId;
      nextBtn.title = nextMapId ? `點擊直接前往下一張「${nextLabel}」` : nextLabel;
      if (nextMapId && !nextBtn.disabled) {
        nextBtn.addEventListener("click", () => void warpToMap(nextMapId, nextLabel));
      }
      subRow.append(lbl, nextBtn);
      frag.append(subRow);
    }

    // MVP summary & collapsible compact list
    if (items.length > 0) {
      const mvpBar = document.createElement("div");
      mvpBar.className = "pq-loc-mvp-bar";

      const toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "pq-loc-mvp-toggle";
      toggleBtn.textContent = `${state.mvpOpen ? "▾" : "▸"} 清單 MVP`;
      toggleBtn.addEventListener("click", () => {
        state.mvpOpen = !state.mvpOpen;
        try { localStorage.setItem(LS_MVP_OPEN_KEY, state.mvpOpen ? "1" : "0"); } catch {}
        scheduleSync();
      });

      const summary = document.createElement("div");
      summary.className = "pq-loc-mvp-summary";
      if (aliveTotal > 0) {
        const b = document.createElement("span");
        b.className = "pq-loc-badge is-ok";
        b.textContent = `活 ${aliveTotal}`;
        summary.append(b);
      }
      if (respawnTotal > 0) {
        const b = document.createElement("span");
        b.className = "pq-loc-badge is-warn";
        b.textContent = `重生 ${respawnTotal}`;
        summary.append(b);
      }
      if (state.mvpOpen && aliveTotal > 0 && aliveTotal < items.length) {
        const filterBtn = document.createElement("button");
        filterBtn.type = "button";
        filterBtn.className = `pq-loc-mini-btn${state.mvpAliveOnly ? " is-active" : ""}`;
        filterBtn.textContent = "只看活著";
        filterBtn.addEventListener("click", () => {
          state.mvpAliveOnly = !state.mvpAliveOnly;
          try { localStorage.setItem(LS_MVP_ALIVE_ONLY_KEY, state.mvpAliveOnly ? "1" : "0"); } catch {}
          scheduleSync();
        });
        summary.append(filterBtn);
      }

      mvpBar.append(toggleBtn, summary);
      frag.append(mvpBar);

      if (state.mvpOpen) {
        const shown = state.mvpAliveOnly ? items.filter((it) => it.mvp.state === "alive" || it.isCurrent) : items;
        const listEl = document.createElement("div");
        listEl.className = "pq-loc-mvp-list";

        for (const it of shown) {
          const row = document.createElement("div");
          row.className = `pq-loc-mvp-row${it.isCurrent ? " is-current" : ""}${it.mvp.state === "alive" ? " is-alive" : ""}`;

          const mapBtn = document.createElement("button");
          mapBtn.type = "button";
          mapBtn.className = "pq-loc-mvp-map-btn";
          const canGo = Boolean(it.mapId && !it.isCurrent && !dead && !state.busy);
          mapBtn.disabled = !canGo;
          mapBtn.title = [
            it.isCurrent ? `${it.mapLabel}（目前所在）` : (it.mapId ? `點擊直接前往「${it.mapLabel}」` : it.mapLabel),
            it.mvp.tooltip,
          ].filter(Boolean).join("\n");
          if (it.isCurrent) {
            const dot = document.createElement("span");
            dot.className = "pq-loc-mvp-cur-dot";
            mapBtn.append(dot);
          }
          const nm = document.createElement("span");
          nm.className = "pq-loc-mvp-map-name";
          nm.textContent = it.mapLabel;
          mapBtn.append(nm);
          if (canGo) {
            mapBtn.addEventListener("click", () => void warpToMap(it.mapId, it.mapLabel));
          }

          const pill = document.createElement("span");
          pill.className = `pq-loc-mvp-pill is-${it.mvp.state}`;
          pill.textContent = it.mvp.pillText;
          pill.title = it.mvp.tooltip || it.mvp.pillText;

          row.append(mapBtn, pill);
          listEl.append(row);
        }
        frag.append(listEl);
      }
    }

    if (state.feedback && !bodyEl.querySelector(":scope > [data-pq-loc-memo]")) {
      const fb = document.createElement("div");
      fb.className = "pq-loc-feedback";
      fb.dataset.tone = state.feedbackTone || "ok";
      fb.textContent = state.feedback;
      frag.append(fb);
    }

    card.replaceChildren(frag);
  }

  function syncPanel() {
    const found = findLocationPanel(document);
    if (!found) return;
    if (!state.snapshot) void ensureInitialSnapshot();
    found.panel.classList.add("pq-loc-panel");
    const actionBar = findNativeActionBar(found.body);
    if (actionBar) actionBar.classList.add("pq-loc-action-bar");

    const nativeMemo = findNativeWarpMemoContainer(found.body);
    renderWarpMemoCard(found.body, nativeMemo);

    const nativeRot = found.body.querySelector(':scope > [aria-label="地圖輪替"]');
    renderRotationCard(found.body, nativeRot);
  }

  let rafPending = false;
  function scheduleSync() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      syncPanel();
    });
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || msg.source !== "ro-vault-log-stream") return;
    if (msg.type === "snapshot" && msg.snapshot) {
      if (msg.characterId) state.charId = String(msg.characterId);
      state.snapshot = msg.snapshot;
      scheduleSync();
    }
  });

  const mo = new MutationObserver((records) => {
    // Ignore mutations purely inside our own sibling cards to avoid observer loops
    const external = records.some((r) => {
      const el = r.target?.nodeType === 1 ? r.target : r.target?.parentElement;
      return !el?.closest?.("[data-pq-loc-memo], [data-pq-loc-rot]");
    });
    if (external) scheduleSync();
  });

  if (document.documentElement) {
    mo.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    void loadMapCatalog();
    scheduleSync();
  }
  try {
    window.postMessage({ source: "ro-vault-ctx-req", type: "sync" }, window.location.origin);
  } catch {}
})(typeof globalThis !== "undefined" ? globalThis : this);
