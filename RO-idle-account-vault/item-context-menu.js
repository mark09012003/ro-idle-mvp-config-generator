(function (root) {
  const M = root.QuickConfigModel;
  const IMG_ID_RE = /\/(?:item|card|collection)\/(\d+)\.(?:png|webp|jpg|gif)(?:[?#]|$)/i;
  const RETRYABLE_CODES = new Set(["BUSY_CATCHING_UP", "SERVER_BUSY", "RATE_LIMITED", "REVISION_CONFLICT"]);
  const TOWN_MAP_IDS = new Set([
    "alberta", "aldebaran", "amatsu", "ayothaya", "comodo", "einbech", "einbroch",
    "geffen", "gonryun", "hugel", "izlude", "lighthalzen", "louyang", "moc_ruins",
    "morocc", "niflheim", "pay_arche", "payon", "prontera", "rachel", "umbala",
    "xmas", "yuno",
  ]);
  const DEFAULT_AUTO_GUARD = ["refined", "carded", "forged", "egg"];
  const GUARD_LABELS = {
    card: "卡片",
    refined: "精煉過",
    slotted: "有洞",
    carded: "插了卡",
    forged: "鍛造",
    egg: "寵物蛋",
  };
  const EQUIP_SLOT_ORDER = [
    "weapon", "shield", "headTop", "headMid", "headLow",
    "armor", "garment", "shoes", "accessory1", "accessory2", "ammo",
  ];
  const EQUIP_SLOT_LABELS = {
    headTop: "頭上",
    headMid: "頭中",
    headLow: "頭下",
    weapon: "武器",
    shield: "盾牌/副手",
    armor: "鎧甲",
    garment: "披肩",
    shoes: "鞋子",
    accessory1: "飾品1",
    accessory2: "飾品2",
    ammo: "彈藥",
  };
  const DUAL_WIELD_WEAPON_TYPES = new Set(["dagger", "1hSword", "1hAxe"]);

  function isEquippableItem(item) {
    return Boolean(item && (item.cat === "equipment" || item.cat === "ammo"));
  }

  function canCharacterEquip(character, item, equipReq = null) {
    if (!isEquippableItem(item)) return { canEquip: false, dualWield: false, reason: "not_equipment" };
    if (item.cat === "ammo") return { canEquip: true, dualWield: false, reason: "" };
    const req = equipReq?.items?.[String(item.id)];
    if (!Array.isArray(req) || !character || typeof character !== "object") {
      return { canEquip: true, dualWield: false, reason: "" };
    }
    const [equipLevel, jobSetIdx, weaponType] = req;
    const baseLv = Number(character.baseLv || 0);
    if (equipLevel && baseLv > 0 && baseLv < equipLevel) {
      return { canEquip: false, dualWield: false, reason: "level" };
    }
    const job = String(character.job || "");
    if (jobSetIdx >= 0 && job) {
      const allowed = equipReq?.jobSets?.[jobSetIdx];
      if (Array.isArray(allowed) && !allowed.includes(job)) {
        return { canEquip: false, dualWield: false, reason: "job" };
      }
    }
    const isDualWielder = job === "assassin" || job === "assassin_cross" || Number(character.skills?.AS_LEFT || 0) > 0;
    const dualWield = Boolean(isDualWielder && weaponType && DUAL_WIELD_WEAPON_TYPES.has(weaponType));
    return { canEquip: true, dualWield, reason: "" };
  }

  function planEquipActions(snapshot, item, { equipReq = null, contextHint = null } = {}) {
    if (!snapshot || typeof snapshot !== "object" || !isEquippableItem(item)) return [];
    const id = Number(item.id);
    const inv = Array.isArray(snapshot.inventory) ? snapshot.inventory : [];
    const byUid = new Map();
    for (const st of inv) {
      if (st && st.uid != null) byUid.set(st.uid, st);
    }
    const equipMap = snapshot.equipment && typeof snapshot.equipment === "object" ? snapshot.equipment : {};
    const equippedUids = new Set();
    const wornMatches = [];
    for (const slot of EQUIP_SLOT_ORDER) {
      const uid = equipMap[slot];
      if (uid == null) continue;
      equippedUids.add(uid);
      const st = byUid.get(uid);
      if (st && Number(st.itemId) === id) {
        wornMatches.push({
          slot,
          slotLabel: EQUIP_SLOT_LABELS[slot] || slot,
          uid,
          stack: st,
        });
      }
    }

    const unwornMatches = inv.filter((st) => (
      st
      && Number(st.itemId) === id
      && st.uid != null
      && !equippedUids.has(st.uid)
      && !st.unidentified
      && !st.broken
      && (Number(st.qty) || 0) > 0
    ));

    const hint = contextHint && typeof contextHint === "object" ? contextHint : {};
    const pickBestWorn = () => {
      if (!wornMatches.length) return null;
      if (hint.slotHint) {
        const bySlot = wornMatches.find((w) => w.slot === hint.slotHint);
        if (bySlot) return bySlot;
      }
      if (hint.refine != null) {
        const byRef = wornMatches.find((w) => (Number(w.stack.refine) || 0) === hint.refine);
        if (byRef) return byRef;
      }
      return wornMatches[0];
    };
    const pickBestUnworn = () => {
      if (!unwornMatches.length) return null;
      if (hint.refine != null) {
        const byRef = unwornMatches.find((st) => (Number(st.refine) || 0) === hint.refine);
        if (byRef) return byRef;
      }
      return [...unwornMatches].sort((a, b) => (Number(b.refine) || 0) - (Number(a.refine) || 0))[0];
    };

    const bestWorn = pickBestWorn();
    const bestUnworn = pickBestUnworn();
    const isAmmo = item.cat === "ammo";
    const actions = [];

    if (hint.isEquippedRow && bestWorn) {
      actions.push({
        kind: "unequip",
        icon: "📤",
        label: isAmmo
          ? "卸下箭矢"
          : wornMatches.length > 1
            ? `卸下裝備（${bestWorn.slotLabel}）`
            : "卸下裝備",
        command: { type: "unequip", slot: bestWorn.slot },
      });
      return actions;
    }

    if (bestUnworn) {
      const check = canCharacterEquip(snapshot.character, item, equipReq);
      if (check.canEquip) {
        const refTag = (Number(bestUnworn.refine) || 0) > 0 ? `（+${bestUnworn.refine}）` : "";
        actions.push({
          kind: "equip",
          icon: isAmmo ? "🏹" : "⚔",
          label: isAmmo ? "裝進箭矢欄" : `穿上裝備${refTag}`,
          command: { type: "equip", uid: bestUnworn.uid },
        });
        if (check.dualWield) {
          actions.push({
            kind: "equipLeft",
            icon: "🗡",
            label: `裝備到左手${refTag}`,
            command: { type: "equip", uid: bestUnworn.uid, hand: "left" },
          });
        }
      }
    }

    if (bestWorn) {
      actions.push({
        kind: "unequip",
        icon: "📤",
        label: isAmmo
          ? "卸下箭矢"
          : wornMatches.length > 1
            ? `卸下裝備（${bestWorn.slotLabel}）`
            : "卸下裝備",
        command: { type: "unequip", slot: bestWorn.slot },
      });
    }

    return actions;
  }

  function isTownMap(mapId) {
    return TOWN_MAP_IDS.has(String(mapId || "").trim().toLowerCase());
  }

  function checkItemGuard(guard, stack, itemMeta = {}) {
    if (!stack || typeof stack !== "object") return null;
    if (stack.locked) return "手動上鎖";
    const g = guard && typeof guard === "object" ? guard : {};
    const itemId = Number(stack.itemId);
    if (Array.isArray(g.lock) && g.lock.includes(itemId)) return "手動上鎖";
    if (Array.isArray(g.fav) && g.fav.includes(itemId)) return "★ 收藏";
    const isOn = (key) => {
      if (Array.isArray(g.off) && g.off.includes(key)) return false;
      return (Array.isArray(g.on) && g.on.includes(key)) || DEFAULT_AUTO_GUARD.includes(key);
    };
    const isCard = Boolean(itemMeta.isCard) || itemMeta.cat === "card" || (itemId >= 4001 && itemId <= 4600);
    if (isCard && isOn("card")) return `自動保護：${GUARD_LABELS.card}`;
    if ((Number(stack.refine) || 0) >= 1 && isOn("refined")) return `自動保護：${GUARD_LABELS.refined}`;
    if (Array.isArray(stack.cards) && stack.cards.some((c) => Number(c) > 0) && isOn("carded")) {
      return `自動保護：${GUARD_LABELS.carded}`;
    }
    if (stack.forged && isOn("forged")) return `自動保護：${GUARD_LABELS.forged}`;
    if ((Number(itemMeta.cardSlots) || 0) > 0 && isOn("slotted")) return `自動保護：${GUARD_LABELS.slotted}`;
    if (stack.pet && isOn("egg")) return `自動保護：${GUARD_LABELS.egg}`;
    const name = String(itemMeta.name || "");
    if (name && Array.isArray(g.words)) {
      const hitWord = g.words.find((w) => typeof w === "string" && w && name.includes(w));
      if (hitWord) return `關鍵字「${hitWord}」`;
    }
    return null;
  }

  function extractRowContextHint(target) {
    const el = target && target.nodeType === Node.ELEMENT_NODE ? target : target?.parentElement;
    if (!el) return {};
    const row = el.closest("tr, li, .border-b, [role='row']") || el.closest("button") || el;
    const text = (row.textContent || "").trim();
    const unequipBtn = row.querySelector?.('button[aria-label^="卸下"]');
    const hasUnequipText = [...(row.querySelectorAll?.("button") || [])].some((b) => b.textContent.trim() === "卸下");
    const isEquippedRow = /\[E\]/i.test(text) || Boolean(unequipBtn) || hasUnequipText;
    const refMatch = text.match(/(?:^|\s)\+(\d{1,2})\s/);
    const refine = refMatch ? Number(refMatch[1]) : null;
    let slotHint = null;
    const aria = unequipBtn?.getAttribute("aria-label") || text;
    for (const [slot, label] of Object.entries(EQUIP_SLOT_LABELS)) {
      if (aria.includes(label)) {
        slotHint = slot;
        break;
      }
    }
    return { isEquippedRow, refine, slotHint };
  }

  function planInventoryBulkAction(snapshot, itemId, kind, { guard = null, itemMeta = {} } = {}) {
    const id = Number(itemId);
    if (!snapshot || typeof snapshot !== "object" || !Number.isInteger(id) || id <= 0) {
      return { ok: false, reason: "invalid", inTown: false, eligible: [], skipped: [], totalQty: 0, commands: [] };
    }
    const inTown = isTownMap(snapshot.mapId);
    const inv = Array.isArray(snapshot.inventory) ? snapshot.inventory : [];
    const equip = snapshot.equipment && typeof snapshot.equipment === "object" ? snapshot.equipment : {};
    const equippedUids = new Set(Object.values(equip).filter((uid) => uid != null));

    const eligible = [];
    const skipped = [];
    for (const st of inv) {
      if (!st || Number(st.itemId) !== id || st.uid == null) continue;
      const qty = Math.max(0, Math.floor(Number(st.qty) || 0));
      if (qty <= 0) continue;
      if (equippedUids.has(st.uid)) {
        skipped.push({ uid: st.uid, qty, reason: "裝備中" });
        continue;
      }
      if (st.bound) {
        skipped.push({ uid: st.uid, qty, reason: "帳號綁定" });
        continue;
      }
      const guardReason = checkItemGuard(guard, st, itemMeta);
      if (guardReason) {
        skipped.push({ uid: st.uid, qty, reason: guardReason });
        continue;
      }
      eligible.push({ uid: st.uid, qty });
    }

    const totalQty = eligible.reduce((sum, s) => sum + s.qty, 0);
    if (kind === "sellAll" && !inTown) {
      return { ok: false, reason: "need_town", inTown, eligible, skipped, totalQty, commands: [] };
    }
    if (eligible.length === 0) {
      return {
        ok: false,
        reason: skipped.length > 0 ? "all_protected" : "empty",
        inTown,
        eligible,
        skipped,
        totalQty: 0,
        commands: [],
      };
    }

    const commands = [];
    if (kind === "discardAll") {
      for (const st of eligible) {
        commands.push({ type: "discard", uid: st.uid, qty: st.qty });
      }
    } else if (kind === "sellAll") {
      if (eligible.length === 1) {
        commands.push({ type: "sell", uid: eligible[0].uid, qty: eligible[0].qty });
      } else {
        const CHUNK = 100;
        for (let i = 0; i < eligible.length; i += CHUNK) {
          commands.push({ type: "sellBatch", uids: eligible.slice(i, i + CHUNK).map((s) => s.uid) });
        }
      }
    }
    return { ok: true, reason: "", inTown, eligible, skipped, totalQty, commands };
  }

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

  function extractRowContextHint(target) {
    const el = target && target.nodeType === Node.ELEMENT_NODE ? target : target?.parentElement;
    if (!el) return {};
    const row = el.closest("tr, li, .border-b, [role='row']") || el.closest("button") || el;
    const text = (row.textContent || "").trim();
    const unequipBtn = row.querySelector?.('button[aria-label^="卸下"]');
    const hasUnequipText = [...(row.querySelectorAll?.("button") || [])].some((b) => b.textContent.trim() === "卸下");
    const isEquippedRow = /\[E\]/i.test(text) || Boolean(unequipBtn) || hasUnequipText;
    const refMatch = text.match(/(?:^|\s)\+(\d{1,2})\s/);
    const refine = refMatch ? Number(refMatch[1]) : null;
    let slotHint = null;
    const aria = unequipBtn?.getAttribute("aria-label") || text;
    for (const [slot, label] of Object.entries(EQUIP_SLOT_LABELS)) {
      if (aria.includes(label)) {
        slotHint = slot;
        break;
      }
    }
    return { isEquippedRow, refine, slotHint };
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
    TOWN_MAP_IDS,
    isTownMap,
    isEquippableItem,
    canCharacterEquip,
    planEquipActions,
    checkItemGuard,
    planInventoryBulkAction,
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
    clear: "全部處理規則",
  };

  let lookupIndex = null;
  let dropCatalogCache = null;
  let equipReqCache = null;
  let catalogLoading = null;
  let menuEl = null;
  let toastEl = null;
  let toastTimer = null;
  let busy = false;

  // Fast in-memory caches populated from live game SSE/fetch traffic + API calls
  const CACHE_CHARS_TTL_MS = 60000;
  const CACHE_GUARD_TTL_MS = 60000;
  const CACHE_SNAP_FRESH_MS = 5000;
  const CACHE_SNAP_STALE_MS = 15000;
  let charsCache = null; // { list, withParty, at }
  let guardCache = null; // { guard, at }
  const snapCacheById = new Map(); // charId -> { snap, at }
  const charIdByName = new Map(); // name -> charId
  const inflightSnap = new Map(); // charId -> Promise

  function recordLiveSnapshot(charId, snap) {
    if (!snap || typeof snap !== "object") return;
    const cid = String(charId || snap.character?.id || "");
    if (!cid) return;
    snapCacheById.set(cid, { snap, at: Date.now() });
    const nm = String(snap.character?.name || "").trim();
    if (nm) charIdByName.set(nm, cid);
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || msg.source !== "ro-vault-log-stream") return;
    if (msg.type === "snapshot" && msg.snapshot) {
      recordLiveSnapshot(msg.characterId, msg.snapshot);
    } else if (msg.type === "guard" && msg.guard && typeof msg.guard === "object") {
      guardCache = { guard: msg.guard, at: Date.now() };
    } else if (msg.type === "characters" && Array.isArray(msg.characters)) {
      const list = [];
      for (const ch of msg.characters) {
        if (ch && ch.id != null) {
          const item = { id: String(ch.id), name: String(ch.name || ch.id) };
          list.push(item);
          charIdByName.set(item.name, item.id);
        }
      }
      if (list.length) charsCache = { list, withParty: false, at: Date.now() };
    }
  });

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
      const [labels, dc, eqReq] = await Promise.all([
        fetchExtJson("item-labels.json", []),
        fetchExtJson("data/ro-drop-catalog.json", null),
        fetchExtJson("data/ro-equip-req.json", null),
      ]);
      dropCatalogCache = dc;
      equipReqCache = eqReq;
      lookupIndex = buildItemLookupIndex(labels, dc);
      return lookupIndex;
    })();
    return catalogLoading;
  }

  // Preload catalog immediately at document_idle and request cached live snapshot from logs-stream.js
  void ensureIndex();
  try {
    window.postMessage({ source: "ro-vault-ctx-req", type: "sync" }, window.location.origin);
  } catch {}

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

  function extractRowContextHint(target) {
    const el = target && target.nodeType === Node.ELEMENT_NODE ? target : target?.parentElement;
    if (!el) return {};
    const row = el.closest("tr, li, .border-b, [role='row']") || el.closest("button") || el;
    const text = (row.textContent || "").trim();
    const unequipBtn = row.querySelector?.('button[aria-label^="卸下"]');
    const hasUnequipText = [...(row.querySelectorAll?.("button") || [])].some((b) => b.textContent.trim() === "卸下");
    const isEquippedRow = /\[E\]/i.test(text) || Boolean(unequipBtn) || hasUnequipText;
    const refMatch = text.match(/(?:^|\s)\+(\d{1,2})\s/);
    const refine = refMatch ? Number(refMatch[1]) : null;
    let slotHint = null;
    const aria = unequipBtn?.getAttribute("aria-label") || text;
    for (const [slot, label] of Object.entries(EQUIP_SLOT_LABELS)) {
      if (aria.includes(label)) {
        slotHint = slot;
        break;
      }
    }
    return { isEquippedRow, refine, slotHint };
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

  async function fetchAccountCharacters({ includeParty = false, force = false } = {}) {
    const now = Date.now();
    if (
      !force
      && charsCache
      && now - charsCache.at < CACHE_CHARS_TTL_MS
      && (!includeParty || charsCache.withParty)
    ) {
      return charsCache.list;
    }
    const res = await fetch("/api/characters", { credentials: "same-origin", signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`無法讀取角色清單（HTTP ${res.status}）`);
    const data = await res.json();
    const primary = Array.isArray(data?.characters) ? data.characters : [];
    const byId = new Map();
    const addChar = (ch) => {
      if (ch && ch.id != null && !byId.has(String(ch.id))) {
        const rec = { id: String(ch.id), name: String(ch.name || ch.id) };
        byId.set(rec.id, rec);
        charIdByName.set(rec.name, rec.id);
      }
    };
    primary.forEach(addChar);
    if (includeParty) {
      const seed = primary.find((ch) => ch && ch.id != null);
      if (seed) {
        try {
          const partyRes = await fetch(`/api/characters/${encodeURIComponent(seed.id)}/party`, {
            credentials: "same-origin",
            signal: AbortSignal.timeout(6000),
          });
          if (partyRes.ok) {
            const partyData = await partyRes.json();
            if (Array.isArray(partyData?.own)) partyData.own.forEach(addChar);
          }
        } catch {}
      }
    }
    const list = [...byId.values()];
    charsCache = { list, withParty: includeParty, at: Date.now() };
    return list;
  }

  async function resolveCurrentChar(curName) {
    if (curName && charIdByName.has(curName)) {
      return { id: charIdByName.get(curName), name: curName };
    }
    const allChars = await fetchAccountCharacters({ includeParty: false });
    if (!allChars.length) throw new Error("找不到角色，請確認已登入遊戲");
    const hit = curName ? allChars.find((c) => c.name === curName) : allChars[0];
    if (!hit) throw new Error(`找不到目前角色「${curName}」`);
    return hit;
  }

  async function fetchCharacterSnapshot(charId, { maxAgeMs = 0 } = {}) {
    const cid = String(charId);
    const cached = snapCacheById.get(cid);
    if (maxAgeMs > 0 && cached && Date.now() - cached.at <= maxAgeMs) {
      return cached.snap;
    }
    if (inflightSnap.has(cid)) return inflightSnap.get(cid);
    const promise = (async () => {
      const res = await fetch(`/api/characters/${encodeURIComponent(cid)}?deferCatchup=1`, {
        credentials: "same-origin",
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(`讀取角色設定失敗（HTTP ${res.status}）`);
      const data = await res.json();
      if (!data?.snapshot || typeof data.snapshot !== "object") {
        throw new Error("伺服器未回傳角色快照");
      }
      recordLiveSnapshot(cid, data.snapshot);
      return data.snapshot;
    })();
    inflightSnap.set(cid, promise);
    try {
      return await promise;
    } finally {
      inflightSnap.delete(cid);
    }
  }

  async function fetchItemGuard({ force = false } = {}) {
    if (!force && guardCache && Date.now() - guardCache.at < CACHE_GUARD_TTL_MS) {
      return guardCache.guard;
    }
    try {
      const res = await fetch("/api/account/item-guard", {
        credentials: "same-origin",
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return guardCache?.guard || {};
      const data = await res.json();
      const g = data?.guard && typeof data.guard === "object" ? data.guard : {};
      guardCache = { guard: g, at: Date.now() };
      return g;
    } catch {
      return guardCache?.guard || {};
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
          if (body?.snapshot && typeof body.snapshot === "object") {
            recordLiveSnapshot(charId, body.snapshot);
          } else {
            snapCacheById.delete(String(charId));
          }
          return { ok: true, snapshot: body?.snapshot || null };
        }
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

  async function runAction({ item, action, scope, currentlyActive, prefetchedChar = null, prefetchedSnap = null }) {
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
      let targets;
      if (scope === "self") {
        const curName = detectCurrentCharName();
        const hit = prefetchedChar || await resolveCurrentChar(curName);
        targets = [hit];
      } else {
        const allChars = await fetchAccountCharacters({ includeParty: true });
        if (!allChars.length) throw new Error("找不到角色，請確認已登入遊戲");
        targets = allChars;
      }

      const mode = action === "clear" ? "clear" : scope === "self" ? "toggle" : "add";
      let okCount = 0;
      let lastActive = true;
      const errs = [];

      // Fetch snapshots in parallel when syncing multiple characters
      const snapPairs = await Promise.all(targets.map(async (ch) => {
        try {
          if (scope === "self" && prefetchedSnap) return { ch, snap: prefetchedSnap, err: null };
          const snap = await fetchCharacterSnapshot(ch.id, { maxAgeMs: scope === "self" ? CACHE_SNAP_FRESH_MS : 0 });
          return { ch, snap, err: null };
        } catch (err) {
          return { ch, snap: null, err: err?.message || String(err) };
        }
      }));

      for (let i = 0; i < snapPairs.length; i += 1) {
        const { ch, snap, err } = snapPairs[i];
        if (err || !snap) {
          errs.push(`${ch.name}(${err || "無法讀取"})`);
          continue;
        }
        if (targets.length > 1) {
          showToast(`同步中 (${i + 1}/${targets.length})：${ch.name}…`, "busy");
        }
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
          if (j < plan.commands.length - 1) await new Promise((res) => setTimeout(res, 80));
        }
        if (charOk) okCount += 1;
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

  async function runInventoryBulk({ item, kind, prefetchedChar = null, prefetchedSnap = null, prefetchedGuard = null }) {
    if (busy) return;
    const isDiscard = kind === "discardAll";
    const verb = isDiscard ? "丟棄" : "賣出";
    busy = true;
    closeMenu();

    try {
      const curName = detectCurrentCharName();
      const hit = prefetchedChar || await resolveCurrentChar(curName);
      const snap = prefetchedSnap || await fetchCharacterSnapshot(hit.id, { maxAgeMs: CACHE_SNAP_FRESH_MS });
      const guard = prefetchedGuard || await fetchItemGuard();
      const plan = planInventoryBulkAction(snap, item.id, kind, { guard, itemMeta: item });
      if (!plan.ok) {
        if (plan.reason === "need_town") {
          showToast("需在城鎮才能手動賣出道具", "error");
        } else if (plan.reason === "all_protected") {
          const reasons = [...new Set(plan.skipped.map((s) => s.reason))].join("、");
          showToast(`背包中的「${item.name}」均受保護（${reasons}），已略過`, "error");
        } else {
          showToast(`背包裡目前沒有可${verb}的「${item.name}」`, "error");
        }
        return;
      }

      const skipNote = plan.skipped.length
        ? `\n（已自動略過 ${plan.skipped.length} 件受保護/裝備中/綁定物品）`
        : "";
      const isRisky = item.isCard || item.cardSlots > 0;
      if (isDiscard) {
        const warnPrefix = isRisky ? "⚠ 這是卡片或有洞裝備！\n" : "";
        const ok = window.confirm(
          `${warnPrefix}確定要全部丟棄背包中的「${item.name}」共 ×${plan.totalQty}（${plan.eligible.length} 格）嗎？\n丟棄後無法復原。${skipNote}`
        );
        if (!ok) {
          if (toastEl) toastEl.hidden = true;
          return;
        }
      } else if (isRisky) {
        const ok = window.confirm(
          `⚠ 「${item.name}」是卡片或有洞裝備！\n確定要全部賣出背包中的 ×${plan.totalQty}（${plan.eligible.length} 格）嗎？${skipNote}`
        );
        if (!ok) {
          if (toastEl) toastEl.hidden = true;
          return;
        }
      }

      showToast(`正在${verb}「${item.name}」×${plan.totalQty}…`, "busy");
      for (let i = 0; i < plan.commands.length; i += 1) {
        if (plan.commands.length > 1) {
          showToast(`正在${verb}「${item.name}」(${i + 1}/${plan.commands.length})…`, "busy");
        }
        const r = await sendCharacterCommand(hit.id, plan.commands[i]);
        if (!r.ok) {
          throw new Error(r.error || `${verb}失敗`);
        }
        if (i < plan.commands.length - 1) await new Promise((res) => setTimeout(res, 70));
      }

      const skippedMsg = plan.skipped.length ? `（已略過 ${plan.skipped.length} 件受保護）` : "";
      showToast(`✓ 已全部${verb} ${item.name} ×${plan.totalQty}${skippedMsg}`, "ok");
    } catch (err) {
      showToast(`全部${verb}失敗：${err?.message || String(err)}`, "error");
    } finally {
      busy = false;
    }
  }

  async function runEquipAction({ item, charId, action }) {
    if (busy || !charId || !action?.command) return;
    busy = true;
    closeMenu();
    showToast(`正在${action.label}「${item.name}」…`, "busy");
    try {
      const r = await sendCharacterCommand(charId, action.command);
      if (!r.ok) throw new Error(r.error || `${action.label}失敗`);
      const doneVerb = action.kind === "unequip" ? "已卸下" : "已裝備";
      showToast(`✓ ${doneVerb} ${item.name}`, "ok");
    } catch (err) {
      showToast(`${action.label}失敗：${err?.message || String(err)}`, "error");
    } finally {
      busy = false;
    }
  }

  function openMenu(item, x, y, contextHint = null) {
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
    const selfFlags = { discard: false, sell: false, storage: false };
    let equipOpsWrap = null;
    let bagOpsWrap = null;
    let hydratedChar = null;
    let hydratedSnap = null;
    let hydratedGuard = null;

    const addSectionTitle = (text) => {
      const sec = document.createElement("div");
      sec.className = "pq-ctx-sec";
      sec.textContent = text;
      menu.append(sec);
    };

    const addBtn = ({ icon, label, action, scope, danger = false, parent = menu, onClick = null }) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `pq-ctx-btn${danger ? " is-danger" : ""}`;
      btn.setAttribute("role", "menuitem");
      btn.textContent = `${icon} ${label}`;
      btn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (onClick) {
          onClick();
        } else {
          void runAction({
            item,
            action,
            scope,
            currentlyActive: Boolean(selfFlags[action]),
            prefetchedChar: scope === "self" ? hydratedChar : null,
            prefetchedSnap: scope === "self" ? hydratedSnap : null,
          });
        }
      });
      parent.append(btn);
      return btn;
    };

    if (curName) {
      addSectionTitle(`本角（${curName}）`);
      equipOpsWrap = document.createElement("div");
      menu.append(equipOpsWrap);
      selfButtons.set("discard", addBtn({ icon: "🗑", label: "加入「丟棄清單」", action: "discard", scope: "self", danger: true }));
      bagOpsWrap = document.createElement("div");
      menu.append(bagOpsWrap);
    }

    addSectionTitle("同步同帳號全部角色");
    addBtn({ icon: "🗑", label: "加入「丟棄清單」→ 全角色", action: "discard", scope: "all", danger: true });
    addBtn({ icon: "💰", label: "加入「回城賣出」→ 全角色", action: "sell", scope: "all" });
    addBtn({ icon: "📦", label: "加入「自動存倉」→ 全角色", action: "storage", scope: "all" });
    addBtn({ icon: "🧹", label: "從全角色清除此道具設定", action: "clear", scope: "all" });

    const foot = document.createElement("div");
    foot.className = "pq-ctx-foot";
    foot.textContent = "按住 Shift + 右鍵可開啟瀏覽器原選單";
    menu.append(foot);

    const clampMenu = () => {
      if (!menuEl || menuEl !== menu) return;
      const curLeft = parseFloat(menu.style.left) || x;
      const curTop = parseFloat(menu.style.top) || y;
      const rect = menu.getBoundingClientRect();
      const maxX = Math.max(6, window.innerWidth - rect.width - 8);
      const maxY = Math.max(6, window.innerHeight - rect.height - 8);
      menu.style.left = `${Math.min(curLeft, maxX)}px`;
      menu.style.top = `${Math.min(curTop, maxY)}px`;
    };

    const renderHydrated = (charObj, snap, guard) => {
      if (menuEl !== menu || !snap || !M) return;
      hydratedChar = charObj;
      hydratedSnap = snap;
      hydratedGuard = guard || {};
      const flags = M.getLootFlags(snap.config || {});
      selfFlags.discard = flags.discardSet.has(item.id);
      selfFlags.sell = flags.sellSet.has(item.id);
      selfFlags.storage = flags.storageSet.has(item.id);

      const activeLabels = [];
      const updateBtn = (key, icon, name) => {
        if (selfFlags[key]) activeLabels.push(name);
        const b = selfButtons.get(key);
        if (!b) return;
        if (selfFlags[key]) {
          b.classList.add("is-active");
          b.textContent = `✓ 移出「${name}」`;
        } else {
          b.classList.remove("is-active");
          b.textContent = `${icon} 加入「${name}」`;
        }
      };
      updateBtn("discard", "🗑", "丟棄清單");
      updateBtn("sell", "💰", "回城賣出");
      updateBtn("storage", "📦", "自動存倉");
      statusLine.textContent = activeLabels.length
        ? `本角目前：${activeLabels.join("・")}`
        : "本角目前：尚未設定";

      if (equipOpsWrap) {
        const equipActs = planEquipActions(snap, item, { equipReq: equipReqCache, contextHint });
        equipOpsWrap.replaceChildren();
        for (const act of equipActs) {
          addBtn({
            icon: act.icon,
            label: act.label,
            parent: equipOpsWrap,
            onClick: () => void runEquipAction({ item, charId: charObj.id, action: act }),
          });
        }
      }

      if (bagOpsWrap) {
        const discardPlan = planInventoryBulkAction(snap, item.id, "discardAll", { guard: hydratedGuard, itemMeta: item });
        const sellPlan = planInventoryBulkAction(snap, item.id, "sellAll", { guard: hydratedGuard, itemMeta: item });
        bagOpsWrap.replaceChildren();
        if (discardPlan.ok) {
          addBtn({
            icon: "💥",
            label: `全部丟棄（背包 ×${discardPlan.totalQty}）`,
            danger: true,
            parent: bagOpsWrap,
            onClick: () => void runInventoryBulk({
              item,
              kind: "discardAll",
              prefetchedChar: hydratedChar,
              prefetchedSnap: hydratedSnap,
              prefetchedGuard: hydratedGuard,
            }),
          });
        }
        if (sellPlan.ok && sellPlan.inTown) {
          addBtn({
            icon: "💵",
            label: `全部賣出（背包 ×${sellPlan.totalQty}）`,
            parent: bagOpsWrap,
            onClick: () => void runInventoryBulk({
              item,
              kind: "sellAll",
              prefetchedChar: hydratedChar,
              prefetchedSnap: hydratedSnap,
              prefetchedGuard: hydratedGuard,
            }),
          });
        }
      }
      clampMenu();
    };

    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    document.body.append(menu);
    menuEl = menu;

    // Instant render from live SSE / cached snapshot when available (0ms lag!)
    let cachedAge = Infinity;
    if (curName && M && charIdByName.has(curName)) {
      const cid = charIdByName.get(curName);
      const cached = snapCacheById.get(cid);
      if (cached && Date.now() - cached.at < CACHE_SNAP_STALE_MS) {
        cachedAge = Date.now() - cached.at;
        renderHydrated({ id: cid, name: curName }, cached.snap, guardCache?.guard || {});
      }
    }
    clampMenu();

    // Refresh silently only if cache is missing or older than CACHE_SNAP_FRESH_MS
    if (curName && M && (cachedAge > CACHE_SNAP_FRESH_MS || !guardCache)) {
      void (async () => {
        try {
          const hit = await resolveCurrentChar(curName);
          if (menuEl !== menu) return;
          const [snap, guard] = await Promise.all([
            fetchCharacterSnapshot(hit.id, { maxAgeMs: CACHE_SNAP_FRESH_MS }),
            fetchItemGuard(),
          ]);
          renderHydrated(hit, snap, guard);
        } catch {
          if (menuEl === menu && !hydratedSnap) statusLine.textContent = "PQ小助手快捷選單";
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
    const contextHint = extractRowContextHint(e.target);
    e.preventDefault();
    e.stopPropagation();
    openMenu(item, e.clientX, e.clientY, contextHint);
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
