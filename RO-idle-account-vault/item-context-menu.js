(function (root) {
  const M = root.QuickConfigModel;
  const IMG_ID_RE = /\/(?:item|card|collection)\/(\d+)\.(?:png|webp|jpg|gif)(?:[?#]|$)/i;
  const RETRYABLE_CODES = new Set(["BUSY_CATCHING_UP", "SERVER_BUSY", "RATE_LIMITED", "REVISION_CONFLICT"]);

  function extractItemIdFromImgSrc(src) {
    const m = String(src || "").match(IMG_ID_RE);
    if (!m) return 0;
    const id = Number(m[1]);
    return Number.isInteger(id) && id > 0 ? id : 0;
  }

  function cleanCandidateText(raw) {
    return String(raw || "")
      .replace(/\[(?:E|壞|損壞)\]/gi, " ")
      .replace(/[🔒🔓★☆◆◇•·]/g, " ")
      .replace(/\+\d+\s*/g, "")
      .replace(/\s*\[\d+\]/g, "")
      .replace(/\s*[×xX]\s*\d[\d,]*/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function buildItemLookupIndex(itemLabels = [], dropCatalog = null) {
    const byId = new Map();
    const exactByName = new Map();
    const register = (id, name, cat = "etc", cardSlots = 0) => {
      const nid = Number(id);
      const cleanName = String(name || "").trim();
      if (!Number.isInteger(nid) || nid <= 0 || !cleanName) return;
      const existing = byId.get(nid);
      const isCard = cat === "card" || (nid >= 4001 && nid <= 4600);
      const rec = {
        id: nid,
        name: cleanName,
        cat: existing?.cat && existing.cat !== "etc" ? existing.cat : cat,
        cardSlots: Math.max(Number(cardSlots) || 0, Number(existing?.cardSlots) || 0),
        isCard: isCard || Boolean(existing?.isCard),
      };
      byId.set(nid, rec);
      // Prefer lower ID or slotted/card-neutral primary name if duplicate
      if (!exactByName.has(cleanName)) exactByName.set(cleanName, nid);
    };

    if (dropCatalog && dropCatalog.items && typeof dropCatalog.items === "object") {
      for (const [idStr, info] of Object.entries(dropCatalog.items)) {
        if (!Array.isArray(info)) continue;
        register(Number(idStr), info[0], String(info[1] || "etc"), Number(info[4]) || 0);
      }
    }
    if (Array.isArray(itemLabels)) {
      for (const entry of itemLabels) {
        if (Array.isArray(entry)) {
          register(entry[0], entry[1], String(entry[2] || "etc"), 0);
        } else if (entry && typeof entry === "object") {
          register(entry.id, entry.name, String(entry.cat || "etc"), Number(entry.cardSlots) || 0);
        }
      }
    }

    // Sorted longest-first for substring matching inside combat logs / drop lines
    const namesLongestFirst = [...exactByName.entries()]
      .filter(([nm]) => nm.length >= 2)
      .sort((a, b) => b[0].length - a[0].length);

    return { byId, exactByName, namesLongestFirst };
  }

  function matchItemNameFromText(rawText, index) {
    if (!index || !rawText) return null;
    const raw = String(rawText).trim();
    if (!raw || raw.length > 260) return null;
    const cleaned = cleanCandidateText(raw);
    if (!cleaned) return null;

    if (index.exactByName.has(cleaned)) {
      return index.byId.get(index.exactByName.get(cleaned)) || null;
    }
    // Strip trailing parenthetical notes like "傑勒比結晶（持有 5）" or "神之金屬 (存倉)"
    const beforeParen = cleaned.replace(/\s*[（(].*$/, "").trim();
    if (beforeParen && index.exactByName.has(beforeParen)) {
      return index.byId.get(index.exactByName.get(beforeParen)) || null;
    }
    // Match known item name inside log/drop sentences like "掉落了 傑勒比結晶 ×2。" or "偷到 紅色藥水"
    if (cleaned.length <= 140) {
      for (const [name, id] of index.namesLongestFirst) {
        if (cleaned.includes(name)) {
          return index.byId.get(id) || null;
        }
      }
    }
    return null;
  }

  function applyItemMenuActionToSnapshot(model, snapshot, itemId, action, mode = "add") {
    if (!model || !snapshot || typeof snapshot !== "object" || !snapshot.config) {
      return { ok: false, commands: [], changed: false, active: false, note: "缺少角色設定" };
    }
    const id = Number(itemId);
    if (!Number.isInteger(id) || id <= 0) {
      return { ok: false, commands: [], changed: false, active: false, note: "無效道具 ID" };
    }
    const baseConfig = model.ensureDraftShape(snapshot.config);
    const draft = model.clone(baseConfig);
    let actionRes = { ok: true, changed: 0, active: false, note: "" };

    if (mode === "clear" || action === "clear") {
      actionRes = model.applyBulkLootAction(draft, [id], "clear");
    } else if (mode === "toggle") {
      actionRes = model.toggleSingleLootAction(draft, id, action);
    } else {
      // mode === "add": ensure enabled globally
      actionRes = { ...model.applyBulkLootAction(draft, [id], action), active: true };
    }

    if (!actionRes || !actionRes.ok) {
      return { ok: false, commands: [], changed: false, active: false, note: actionRes?.note || "套用失敗" };
    }

    const syncMode = model.recommendSyncMode(snapshot);
    const savePlan = model.buildSaveCommands(snapshot, baseConfig, draft, { syncMode });
    return {
      ok: true,
      commands: savePlan.commands,
      changed: savePlan.commands.length > 0,
      active: Boolean(actionRes.active),
      syncedProfiles: savePlan.syncedProfiles || [],
      note: actionRes.note || "",
    };
  }

  const exported = {
    extractItemIdFromImgSrc,
    cleanCandidateText,
    buildItemLookupIndex,
    matchItemNameFromText,
    applyItemMenuActionToSnapshot,
  };

  root.PQItemContextMenu = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }

  // Only attach browser UI listeners when running inside a playpq.com web page
  if (typeof document === "undefined" || typeof window === "undefined" || !root.chrome?.runtime?.getURL) {
    return;
  }
  if (!/^https:\/\/playpq\.com$/i.test(window.location.origin)) {
    return;
  }

  const ACTION_LABELS = {
    discard: "丟棄清單",
    sell: "回城賣出",
    storage: "自動存倉",
    rarePickup: "必撿進包",
    skip: "不撿",
    clear: "全部處理規則",
  };

  let lookupIndex = null;
  let dropCatalogCache = null;
  let catalogLoading = null;
  let menuEl = null;
  let toastEl = null;
  let toastTimer = null;
  let busy = false;

  async function ensureIndex() {
    if (lookupIndex) return lookupIndex;
    if (catalogLoading) return catalogLoading;
    catalogLoading = (async () => {
      const fetchExtJson = async (relPath, fallback) => {
        try {
          const url = chrome.runtime.getURL(relPath);
          const r = await fetch(url);
          if (!r.ok) return fallback;
          return await r.json();
        } catch {
          return fallback;
        }
      };
      const [labels, dc] = await Promise.all([
        fetchExtJson("item-labels.json", []),
        fetchExtJson("data/ro-drop-catalog.json", null),
      ]);
      dropCatalogCache = dc;
      lookupIndex = buildItemLookupIndex(labels, dc);
      return lookupIndex;
    })();
    return catalogLoading;
  }

  // Preload catalog immediately at document_idle so first right-click is instant
  void ensureIndex();

  function detectCurrentCharName() {
    const classicName = [...document.querySelectorAll(".xp-title .caption")]
      .map((caption) => caption.textContent.trim().match(/^(?:RO放置仙境|北歐神話[:：]諾倫放置|P文字冒險Q) - \[(.+)\] .+ Lv\.\d+ \/ Job \d+$/)?.[1])
      .find(Boolean);
    if (classicName) return classicName;
    const nameNode = document.querySelector(
      '.ui2-avatar + div > b:first-child, .ui2-mstatus button[aria-label="打開完整狀態"] > b:first-child, b[class*="text-[var(--ink-name"]'
    );
    if (!nameNode) return "";
    return [...nameNode.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent)
      .join("")
      .trim();
  }

  function detectItemAtTarget(target, index) {
    if (!target || !index) return null;
    const el = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
    if (!el || el.closest("#pq-ctx-menu, #pq-ctx-toast")) return null;
    if (el.closest("input, textarea, select, [contenteditable='true']")) return null;

    // 1. Direct or nearby item/card/collection icon image -> exact itemId
    if (el.tagName === "IMG") {
      const id = extractItemIdFromImgSrc(el.getAttribute("src") || el.src);
      if (id) return index.byId.get(id) || { id, name: `道具 #${id}`, cat: "etc", cardSlots: 0, isCard: id >= 4001 && id <= 4600 };
    }
    const containerSelectors = ["tr", "li", "button", ".border-b", "[role='row']", ".chat-item-link"];
    for (const sel of containerSelectors) {
      const box = el.closest(sel);
      if (!box) continue;
      // Avoid broad wrapper elements that contain multiple item icons
      const imgs = box.querySelectorAll('img[src*="/item/"], img[src*="/card/"], img[src*="/collection/"]');
      if (imgs.length === 1) {
        const id = extractItemIdFromImgSrc(imgs[0].getAttribute("src") || imgs[0].src);
        if (id) return index.byId.get(id) || { id, name: `道具 #${id}`, cat: "etc", cardSlots: 0, isCard: id >= 4001 && id <= 4600 };
      }
    }

    // 2. Text fallback: exact element text first, then nearest compact inline/row wrapper
    const candidates = [el];
    let cur = el.parentElement;
    for (let depth = 0; depth < 3 && cur; depth += 1) {
      if (cur.matches("button, b, strong, span, td, li, a, p, div")) {
        candidates.push(cur);
      }
      cur = cur.parentElement;
    }
    for (const node of candidates) {
      const txt = (node.textContent || "").trim();
      if (!txt || txt.length > 180) continue;
      const hit = matchItemNameFromText(txt, index);
      if (hit) return hit;
    }
    return null;
  }

  function showToast(text, tone = "ok") {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.id = "pq-ctx-toast";
      toastEl.className = "pq-ctx-toast";
      toastEl.title = "點擊關閉";
      toastEl.addEventListener("click", () => {
        if (toastTimer) clearTimeout(toastTimer);
        toastEl.hidden = true;
      });
      document.body.append(toastEl);
    }
    toastEl.textContent = text;
    toastEl.dataset.tone = tone;
    toastEl.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    if (tone !== "busy") {
      toastTimer = setTimeout(() => {
        if (toastEl) toastEl.hidden = true;
      }, tone === "error" ? 5000 : 3500);
    }
  }

  function closeMenu() {
    if (menuEl) {
      menuEl.remove();
      menuEl = null;
    }
  }

  async function fetchAccountCharacters() {
    const res = await fetch("/api/characters", { credentials: "same-origin", signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`無法讀取角色清單（HTTP ${res.status}）`);
    const data = await res.json();
    const primary = Array.isArray(data?.characters) ? data.characters : [];
    const byId = new Map();
    const addChar = (ch) => {
      if (ch && ch.id != null && !byId.has(String(ch.id))) {
        byId.set(String(ch.id), { id: String(ch.id), name: String(ch.name || ch.id) });
      }
    };
    primary.forEach(addChar);
    const seed = primary.find((ch) => ch && ch.id != null);
    if (seed) {
      try {
        const partyRes = await fetch(`/api/characters/${encodeURIComponent(seed.id)}/party`, {
          credentials: "same-origin",
          signal: AbortSignal.timeout(8000),
        });
        if (partyRes.ok) {
          const partyData = await partyRes.json();
          if (Array.isArray(partyData?.own)) partyData.own.forEach(addChar);
        }
      } catch {}
    }
    return [...byId.values()];
  }

  async function fetchCharacterSnapshot(charId) {
    const res = await fetch(`/api/characters/${encodeURIComponent(charId)}?deferCatchup=1`, {
      credentials: "same-origin",
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error(`讀取角色設定失敗（HTTP ${res.status}）`);
    const data = await res.json();
    if (!data?.snapshot || typeof data.snapshot !== "object") {
      throw new Error("伺服器未回傳角色快照");
    }
    return data.snapshot;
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
        if (res.ok) return { ok: true };
        const code = body?.error?.code || `HTTP_${res.status}`;
        const message = body?.error?.message || `HTTP ${res.status}`;
        if (attempt < 3 && (RETRYABLE_CODES.has(code) || [429, 502, 503, 504].includes(res.status))) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          continue;
        }
        return { ok: false, error: message };
      } catch (err) {
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
          continue;
        }
        return { ok: false, error: err?.message || String(err) };
      }
    }
    return { ok: false, error: "伺服器忙碌，重試後仍未成功" };
  }

  async function runAction({ item, action, scope, currentlyActive }) {
    if (busy || !M) return;
    const isRiskyDiscard = action === "discard"
      && !(scope === "self" && currentlyActive)
      && (item.isCard || item.cardSlots > 0 || M.findDiscardWarnings([item.id], dropCatalogCache).length > 0);
    if (isRiskyDiscard) {
      const targetTxt = scope === "all" ? "同帳號全部角色" : "目前角色";
      if (!window.confirm(`⚠ 「${item.name}」是卡片或有洞裝備！\n加入「丟棄清單」後，掛機偷到或撿到會直接消失拿不回來。\n確定要套用到${targetTxt}嗎？`)) {
        return;
      }
    }

    busy = true;
    closeMenu();
    const actionLbl = ACTION_LABELS[action] || action;
    showToast(`正在更新「${item.name}」→ ${actionLbl}…`, "busy");

    try {
      const allChars = await fetchAccountCharacters();
      if (!allChars.length) throw new Error("找不到角色，請確認已登入遊戲");

      let targets = allChars;
      if (scope === "self") {
        const curName = detectCurrentCharName();
        const hit = curName ? allChars.find((c) => c.name === curName) : allChars[0];
        if (!hit) throw new Error(`找不到目前角色「${curName}」`);
        targets = [hit];
      }

      const mode = action === "clear" ? "clear" : scope === "self" ? "toggle" : "add";
      let okCount = 0;
      let lastActive = true;
      const errs = [];

      for (let i = 0; i < targets.length; i += 1) {
        const ch = targets[i];
        if (targets.length > 1) {
          showToast(`同步中 (${i + 1}/${targets.length})：${ch.name}…`, "busy");
        }
        try {
          const snap = await fetchCharacterSnapshot(ch.id);
          const plan = applyItemMenuActionToSnapshot(M, snap, item.id, action, mode);
          if (!plan.ok) {
            errs.push(`${ch.name}(${plan.note})`);
            continue;
          }
          lastActive = plan.active;
          if (!plan.changed) {
            okCount += 1;
            continue;
          }
          let charOk = true;
          for (let j = 0; j < plan.commands.length; j += 1) {
            const r = await sendCharacterCommand(ch.id, plan.commands[j]);
            if (!r.ok) {
              charOk = false;
              errs.push(`${ch.name}(${r.error})`);
              break;
            }
            if (j < plan.commands.length - 1) await new Promise((res) => setTimeout(res, 100));
          }
          if (charOk) okCount += 1;
        } catch (err) {
          errs.push(`${ch.name}(${err?.message || String(err)})`);
        }
      }

      if (errs.length === 0) {
        if (scope === "self") {
          const verb = action === "clear" ? "已清除全部設定" : lastActive ? `已加入「${actionLbl}」` : `已移出「${actionLbl}」`;
          showToast(`✓ ${item.name} ${verb}（${targets[0].name}）`, "ok");
        } else {
          const verb = action === "clear" ? "已清除全部設定" : `已加入「${actionLbl}」`;
          showToast(`✓ ${item.name} ${verb}，已同步 ${okCount}/${targets.length} 隻角色`, "ok");
        }
      } else {
        showToast(`部分完成 (${okCount}/${targets.length})：${errs.slice(0, 2).join("、")}`, "error");
      }
    } catch (err) {
      showToast(`操作失敗：${err?.message || String(err)}`, "error");
    } finally {
      busy = false;
    }
  }

  function openMenu(item, x, y) {
    closeMenu();
    const curName = detectCurrentCharName();
    const isRisky = item.isCard || item.cardSlots > 0;
    const menu = document.createElement("div");
    menu.id = "pq-ctx-menu";
    menu.className = "pq-ctx-menu";
    menu.setAttribute("role", "menu");

    const head = document.createElement("div");
    head.className = "pq-ctx-head";
    const title = document.createElement("strong");
    title.className = "pq-ctx-title";
    title.textContent = `${item.name}`;
    const idBadge = document.createElement("span");
    idBadge.className = "pq-ctx-id";
    idBadge.textContent = `#${item.id}${item.cardSlots ? ` [${item.cardSlots}]` : ""}`;
    head.append(title, idBadge);
    if (isRisky) {
      const warn = document.createElement("span");
      warn.className = "pq-ctx-warn";
      warn.textContent = item.isCard ? "卡片" : "有洞";
      head.append(warn);
    }
    menu.append(head);

    const statusLine = document.createElement("div");
    statusLine.className = "pq-ctx-sub";
    statusLine.textContent = curName ? `讀取「${curName}」目前設定…` : "PQ小助手快捷選單";
    menu.append(statusLine);

    const selfButtons = new Map();
    const selfFlags = { discard: false, sell: false, storage: false, rarePickup: false, skip: false };

    const addSectionTitle = (text) => {
      const sec = document.createElement("div");
      sec.className = "pq-ctx-sec";
      sec.textContent = text;
      menu.append(sec);
    };

    const addBtn = ({ icon, label, action, scope, danger = false }) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `pq-ctx-btn${danger ? " is-danger" : ""}`;
      btn.setAttribute("role", "menuitem");
      btn.textContent = `${icon} ${label}`;
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        void runAction({ item, action, scope, currentlyActive: Boolean(selfFlags[action]) });
      });
      menu.append(btn);
      return btn;
    };

    if (curName) {
      addSectionTitle(`本角（${curName}）`);
      selfButtons.set("discard", addBtn({ icon: "🗑", label: "加入「丟棄清單」", action: "discard", scope: "self", danger: true }));
      selfButtons.set("sell", addBtn({ icon: "💰", label: "加入「回城賣出」", action: "sell", scope: "self" }));
      selfButtons.set("storage", addBtn({ icon: "📦", label: "加入「自動存倉」", action: "storage", scope: "self" }));
      selfButtons.set("rarePickup", addBtn({ icon: "⭐", label: "加入「必撿進包」", action: "rarePickup", scope: "self" }));
      selfButtons.set("skip", addBtn({ icon: "🚫", label: "加入「不撿」", action: "skip", scope: "self" }));
    }

    addSectionTitle("同步同帳號全部角色");
    addBtn({ icon: "🗑", label: "加入「丟棄清單」→ 全角色", action: "discard", scope: "all", danger: true });
    addBtn({ icon: "💰", label: "加入「回城賣出」→ 全角色", action: "sell", scope: "all" });
    addBtn({ icon: "📦", label: "加入「自動存倉」→ 全角色", action: "storage", scope: "all" });
    addBtn({ icon: "⭐", label: "加入「必撿進包」→ 全角色", action: "rarePickup", scope: "all" });
    addBtn({ icon: "🚫", label: "加入「不撿」→ 全角色", action: "skip", scope: "all" });
    addBtn({ icon: "🧹", label: "從全角色清除此道具設定", action: "clear", scope: "all" });

    const foot = document.createElement("div");
    foot.className = "pq-ctx-foot";
    foot.textContent = "按住 Shift + 右鍵可開啟瀏覽器原選單";
    menu.append(foot);

    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    document.body.append(menu);
    menuEl = menu;

    // Clamp inside viewport
    const rect = menu.getBoundingClientRect();
    const maxX = Math.max(6, window.innerWidth - rect.width - 8);
    const maxY = Math.max(6, window.innerHeight - rect.height - 8);
    menu.style.left = `${Math.min(x, maxX)}px`;
    menu.style.top = `${Math.min(y, maxY)}px`;

    // Async hydrate live flags for current character
    if (curName && M) {
      void (async () => {
        try {
          const allChars = await fetchAccountCharacters();
          const hit = allChars.find((c) => c.name === curName);
          if (!hit || menuEl !== menu) return;
          const snap = await fetchCharacterSnapshot(hit.id);
          if (menuEl !== menu) return;
          const flags = M.getLootFlags(snap.config || {});
          selfFlags.discard = flags.discardSet.has(item.id);
          selfFlags.sell = flags.sellSet.has(item.id);
          selfFlags.storage = flags.storageSet.has(item.id);
          selfFlags.rarePickup = flags.rareSet.has(item.id);
          selfFlags.skip = flags.isSkipped(item.id);

          const activeLabels = [];
          const updateBtn = (key, icon, name) => {
            const b = selfButtons.get(key);
            if (!b) return;
            if (selfFlags[key]) {
              activeLabels.push(name);
              b.classList.add("is-active");
              b.textContent = `✓ 移出「${name}」`;
            } else {
              b.textContent = `${icon} 加入「${name}」`;
            }
          };
          updateBtn("discard", "🗑", "丟棄清單");
          updateBtn("sell", "💰", "回城賣出");
          updateBtn("storage", "📦", "自動存倉");
          updateBtn("rarePickup", "⭐", "必撿進包");
          updateBtn("skip", "🚫", "不撿");
          statusLine.textContent = activeLabels.length
            ? `本角目前：${activeLabels.join("・")}`
            : "本角目前：尚未設定";
        } catch {
          if (menuEl === menu) statusLine.textContent = "PQ小助手快捷選單";
        }
      })();
    }
  }

  document.addEventListener("contextmenu", (e) => {
    if (e.shiftKey || e.ctrlKey || e.metaKey) return;
    if (!lookupIndex) {
      void ensureIndex();
      return;
    }
    const item = detectItemAtTarget(e.target, lookupIndex);
    if (!item) return;
    e.preventDefault();
    e.stopPropagation();
    openMenu(item, e.clientX, e.clientY);
  }, true);

  document.addEventListener("mousedown", (e) => {
    if (menuEl && !menuEl.contains(e.target)) closeMenu();
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeMenu();
  }, true);
  window.addEventListener("blur", closeMenu);
  window.addEventListener("resize", closeMenu);
})(typeof globalThis !== "undefined" ? globalThis : this);
