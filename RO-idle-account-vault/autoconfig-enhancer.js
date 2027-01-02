// PQ小助手：網頁本體「掛機設定」強化版介面（Phase 1：框架＋全域搜尋＋底部儲存列＋總覽／生存補給／掉落清包）
/* global chrome */
(function (root) {
  "use strict";

  const M = root.QuickConfigModel;
  const RETRYABLE_CODES = new Set(["BUSY_CATCHING_UP", "SERVER_BUSY", "RATE_LIMITED", "REVISION_CONFLICT"]);

  const TABS = [
    { id: "overview", label: "總覽與掛機", phase: 1, nativeTab: "掛機地圖" },
    { id: "monsters", label: "怪物與單圖", phase: 2, nativeTab: "選怪與怪控" },
    { id: "survival", label: "生存與補給", phase: 1, nativeTab: "藥水與補給" },
    { id: "loot", label: "掉落與清包", phase: 1, nativeTab: "道具與補給" },
    { id: "skills", label: "技能與換裝", phase: 2, nativeTab: "技能與換裝" },
    { id: "advanced", label: "配置與進階", phase: 3, nativeTab: "配置檔" },
  ];

  const ESCAPE_ACTIONS = [
    ["none", "不逃生"],
    ["fly", "蒼蠅翅膀"],
    ["teleport", "瞬間移動"],
    ["butterfly", "蝴蝶翅膀回城"],
  ];

  const UNAVAILABLE_ACTIONS = [
    ["recover", "原地等待回復"],
    ["fly", "蒼蠅翅膀瞬移"],
    ["teleport", "瞬間移動"],
    ["butterfly", "蝴蝶翅膀回城"],
  ];

  const MEAL_ITEMS = [
    { id: 12043, fallback: "爆炸牛排", effect: "STR +3" },
    { id: 12048, fallback: "藥草蜂蜜茶", effect: "INT +3" },
    { id: 12053, fallback: "蛤蜊湯", effect: "VIT +3" },
    { id: 12058, fallback: "觸鬚起士湯", effect: "AGI +3" },
    { id: 12065, fallback: "綠色沙拉", effect: "DEX +5" },
    { id: 12063, fallback: "水果刨冰", effect: "DEX +3" },
    { id: 12069, fallback: "人魚料理", effect: "LUK +4" },
    { id: 12033, fallback: "陽光的箱子", effect: "真實視野 30 秒" },
  ];

  const CURE_ITEMS = [
    { id: 506, fallback: "綠色藥水", effect: "解毒・沉默・黑暗・混亂" },
    { id: 525, fallback: "萬能藥", effect: "解毒・沉默・黑暗・詛咒・混亂" },
    { id: 511, fallback: "綠色藥草", effect: "解毒" },
    { id: 523, fallback: "聖水", effect: "解詛咒・不死屬性" },
    { id: 605, fallback: "曼特療傷藥", effect: "解混亂・沉默・黑暗" },
  ];

  const SEARCH_CARDS = [
    { id: "lockMap", tab: "overview", title: "固定掛機地圖", keywords: ["掛機地圖", "地圖", "練功", "lockMap", "map"] },
    { id: "mapRotation", tab: "overview", title: "地圖輪替", keywords: ["輪替", "巡王", "MVP", "換圖", "mapRotation", "bossWait", "stayForMvp"] },
    { id: "combat", tab: "overview", title: "攻擊方式與狂怒", keywords: ["普攻", "只用技能", "狂怒", "combat", "skillOnly", "autoBerserk"] },
    { id: "party", tab: "overview", title: "組隊協助與輔助", keywords: ["組隊", "隊友", "協助", "輔助", "partyAssist", "partySupport"] },
    { id: "stop", tab: "overview", title: "復掛與停止條件", keywords: ["死亡", "復掛", "超重", "停掛", "等級", "deathLimit", "stopAtLv", "stopOnOverweight"] },
    { id: "targets", tab: "monsters", title: "選怪白黑名單與等級", keywords: ["選怪", "白名單", "黑名單", "主動怪", "targets", "whitelist", "blacklist"] },
    { id: "monsterRules", tab: "monsters", title: "全域怪物控制", keywords: ["怪控", "拉怪", "引怪", "跳過", "優先打", "mon_control", "monsterRules", "lureCount"] },
    { id: "mapOverrides", tab: "monsters", title: "單一地圖覆寫與 12 格暫存", keywords: ["單圖", "覆寫", "暫存庫", "12格", "mapOverrides"] },
    { id: "potions", tab: "survival", title: "HP／SP／增益藥水", keywords: ["喝水", "紅水", "白水", "藍水", "藥水", "順位", "hpPotion", "spPotion", "buffPotion"] },
    { id: "cureMeals", tab: "survival", title: "解異常與自動料理", keywords: ["解毒", "綠水", "萬能藥", "料理", "陽光箱子", "cureItems", "gearRules", "meals"] },
    { id: "sit", tab: "survival", title: "坐下與回復順序", keywords: ["坐下", "休息", "回血", "回魔", "遲滯", "sit", "recovery", "sitAuto"] },
    { id: "escape", tab: "survival", title: "逃生與安全防護", keywords: ["逃生", "蒼蠅翅膀", "瞬移", "蝴蝶翅膀", "被圍攻", "危險怪", "escape", "siege", "teleportAuto"] },
    { id: "supply", tab: "survival", title: "藥水・箭矢・消耗品補給", keywords: ["補給", "補貨", "倉庫補給", "回城購買", "原地買", "箭矢", "箭筒", "魔力礦石", "restock", "townBuy", "autoBuy"] },
    { id: "pickup", tab: "loot", title: "撿取・必撿・優先・過濾", keywords: ["撿取", "必撿", "優先撿", "不撿", "只撿", "過濾", "autoLoot", "rarePickup", "lootFilter", "lootPriority", "pickupitems"] },
    { id: "autoSell", tab: "loot", title: "回城賣出清單", keywords: ["回城賣", "賣店", "自動賣", "autoSell", "items_control"] },
    { id: "autoStorage", tab: "loot", title: "自動存倉與保留量", keywords: ["存倉", "倉庫", "保留", "autoStorage", "storageAuto"] },
    { id: "autoDiscard", tab: "loot", title: "丟棄清單", keywords: ["丟棄", "直接丟", "偷竊丟棄", "autoDiscard"] },
    { id: "bagMisc", tab: "loot", title: "負重門檻・修裝・鑑定", keywords: ["負重", "修裝", "鑑定", "放大鏡", "supplyWeightPercent", "autoRepair", "autoIdentify"] },
    { id: "skills", tab: "skills", title: "掛機與切磋技能", keywords: ["技能", "輔助", "攻擊技能", "切磋", "條件", "skills", "duel", "attackSkillSlot"] },
    { id: "equip", tab: "skills", title: "依怪物自動換裝", keywords: ["換裝", "武器", "裝備", "屬性", "equipRules", "equipAuto"] },
    { id: "petHomunStats", tab: "skills", title: "寵物・生命體・自動配點", keywords: ["寵物", "餵食", "生命體", "配點", "六圍", "pet", "homun", "statsAddAuto"] },
    { id: "profiles", tab: "advanced", title: "配置檔與自動切換", keywords: ["配置檔", "01", "10", "自動切", "profiles", "profileSwitch"] },
    { id: "macros", tab: "advanced", title: "事件巨集與匯入匯出", keywords: ["巨集", "事件", "匯入", "匯出", "OpenKore", "macros"] },
  ];

  // ── Pure Exported Helpers ─────────────────────────────────────────────────
  function searchConfigCards(query) {
    const raw = String(query || "").trim().toLowerCase();
    if (!raw) return [];
    const tokens = raw.split(/\s+/).filter(Boolean);
    const hits = [];
    for (const card of SEARCH_CARDS) {
      const hay = `${card.title} ${card.id} ${card.keywords.join(" ")}`.toLowerCase();
      if (!tokens.every((tk) => hay.includes(tk))) continue;
      let score = 0;
      if (card.title.toLowerCase().includes(raw)) score += 3;
      if (card.keywords.some((k) => k.toLowerCase() === raw)) score += 4;
      if (card.id.toLowerCase() === raw) score += 5;
      hits.push({ ...card, score });
    }
    hits.sort((a, b) => b.score - a.score);
    return hits;
  }

  function paginateList(items, { query = "", page = 1, pageSize = 50, nameOf = (x) => String(x) } = {}) {
    const list = Array.isArray(items) ? items : [];
    const kw = String(query || "").trim().toLowerCase();
    const filtered = kw
      ? list.filter((it) => {
        const s = String(typeof it === "object" && it !== null ? (it.itemId ?? it.id ?? "") : it);
        const nm = String(nameOf(it) || "").toLowerCase();
        return s.includes(kw) || nm.includes(kw);
      })
      : list;
    const size = Math.max(1, Math.floor(Number(pageSize) || 50));
    const totalPages = Math.max(1, Math.ceil(filtered.length / size));
    const curPage = Math.max(1, Math.min(totalPages, Math.floor(Number(page) || 1)));
    const start = (curPage - 1) * size;
    return {
      total: list.length,
      filteredTotal: filtered.length,
      page: curPage,
      totalPages,
      slice: filtered.slice(start, start + size),
    };
  }

  function summarizeCard(cardId, draft, helpers = {}) {
    const d = draft && typeof draft === "object" ? draft : {};
    const mapName = helpers.mapName || ((id) => id || "未設定");
    const itemName = helpers.itemName || ((id) => `#${id}`);
    switch (cardId) {
      case "lockMap":
        return d.lockMap ? `目前：${mapName(d.lockMap)}` : "未指定固定掛機地圖";
      case "mapRotation": {
        const mr = d.mapRotation;
        const cnt = Array.isArray(mr?.maps) ? mr.maps.length : 0;
        if (!mr?.enabled) return cnt ? `已停用（已存 ${cnt} 站）` : "未啟用";
        return `啟用中 · ${cnt} 張地圖${mr.skipMvpDown ? " · 跳過已死王" : ""}`;
      }
      case "combat":
        return `${d.combat?.skillOnly ? "只用技能" : "技能＋普攻"}${d.autoBerserk ? " · 自動狂怒" : ""}`;
      case "party": {
        const parts = [];
        if (d.partyAssist) parts.push("協助隊友");
        if (d.partySupport) parts.push("隊伍輔助");
        if (Array.isArray(d.partyAssistNames) && d.partyAssistNames.length) parts.push(`指定 ${d.partyAssistNames.length} 人`);
        return parts.length ? parts.join(" · ") : "皆停用";
      }
      case "stop": {
        const parts = [];
        parts.push(d.autoResumeAfterDeath ? `死後復掛（上限 ${d.deathLimit ?? 3} 次）` : "死後停掛");
        if (d.stopOnOverweight) parts.push("超重停");
        if (d.stopAtLv?.base) parts.push(`Base ${d.stopAtLv.base} 停`);
        if (d.stopAtLv?.job) parts.push(`Job ${d.stopAtLv.job} 停`);
        return parts.join(" · ");
      }
      case "potions": {
        const p = [];
        if (d.hpPotion?.enabled) p.push(`HP<${d.hpPotion.belowPercent}% (${(d.hpPotion.items || []).slice(0, 2).map(itemName).join("→") || "未選"})`);
        if (d.spPotion?.enabled) p.push(`SP<${d.spPotion.belowPercent}% (${(d.spPotion.items || []).slice(0, 2).map(itemName).join("→") || "未選"})`);
        if (d.buffPotion?.enabled) p.push(`增益 ${(d.buffPotion.items || []).length} 種`);
        return p.length ? p.join(" · ") : "尚未啟用自動喝水";
      }
      case "cureMeals": {
        const cLen = Array.isArray(d.cureItems) ? d.cureItems.length : 0;
        const mLen = Array.isArray(d.gearRules?.meals) ? d.gearRules.meals.length : 0;
        return `解異常 ${cLen} 種 · 料理／箱子 ${mLen} 種`;
      }
      case "sit":
        return d.sit?.enabled
          ? `HP<${d.sit.hpBelow}%→${d.sit.hpUntil}%${d.sit.spBelow > 0 ? ` · SP<${d.sit.spBelow}%→${d.sit.spUntil}%` : ""}`
          : `不自動坐下 · ${d.recovery?.order === "skillFirst" ? "技能優先" : "道具優先"}`;
      case "escape": {
        const esc = d.escape || {};
        const p = [];
        if (esc.lowHp?.action && esc.lowHp.action !== "none") p.push(`HP<${esc.lowHp.belowPercent}%`);
        if (esc.siege && esc.siege !== "none") p.push(`圍攻≥${d.siegeThreshold ?? 4}隻`);
        if (esc.danger && esc.danger !== "none") p.push("遇危險怪逃");
        if (esc.avoidMvp) p.push("避開 MVP");
        return p.length ? p.join(" · ") : "未設逃生條件";
      }
      case "supply": {
        const rs = Array.isArray(d.restock) ? d.restock.length : 0;
        const tb = Array.isArray(d.townBuy) ? d.townBuy.length : 0;
        const ab = d.autoBuy || {};
        const inst = (ab.potions?.length || 0) + (ab.gems?.length || 0) + (ab.arrows?.enabled ? 1 : 0) + (ab.wings ? 1 : 0) + (ab.glass ? 1 : 0);
        return `倉庫補 ${rs} 項 · 回城買 ${tb} 項 · 原地即買 ${inst} 項`;
      }
      case "pickup": {
        const rare = Array.isArray(d.rarePickup) ? d.rarePickup.length : 0;
        const prio = Array.isArray(d.lootPriority?.items) ? d.lootPriority.items.length : 0;
        const lf = d.lootFilter;
        const lfTxt = lf?.mode === "only"
          ? `只撿 ${lf.items?.length || 0} 項`
          : lf?.items?.length ? `不撿 ${lf.items.length} 項` : "不限過濾";
        return `${d.autoLoot === false ? "停用自動撿取" : "自動撿取"} · 必撿 ${rare} · 優先 ${prio} · ${lfTxt}`;
      }
      case "autoSell":
        return `已設 ${Array.isArray(d.autoSell) ? d.autoSell.length : 0} 項回城賣給商店`;
      case "autoStorage": {
        const st = d.autoStorage || {};
        const cnt = Array.isArray(st.items) ? st.items.length : 0;
        return `${st.enabled ? `負重 ≥${st.abovePercent ?? 70}% 存倉` : "未啟用負重存倉"}${st.onReturn ? " · 回城順便存" : ""} · ${cnt} 項`;
      }
      case "autoDiscard":
        return `已設 ${Array.isArray(d.autoDiscard) ? d.autoDiscard.length : 0} 項撿到直接丟棄`;
      case "bagMisc":
        return `回城賣／買負重 ≥${d.supplyWeightPercent ?? 50}%${d.autoRepair ? " · 自動修裝" : ""}${d.autoIdentify ? " · 自動鑑定" : ""}`;
      case "targets": {
        const wl = d.targets?.whitelist?.length || 0;
        const bl = d.targets?.blacklist?.length || 0;
        return `白名單 ${wl} · 黑名單 ${bl}${d.targets?.avoidAggressive ? " · 避開主動怪" : ""}`;
      }
      case "monsterRules":
        return `已設 ${Array.isArray(d.monsterRules) ? d.monsterRules.length : 0} 隻怪物控制規則`;
      case "mapOverrides":
        return `已設 ${Array.isArray(d.mapOverrides) ? d.mapOverrides.length : 0} / 12 張單圖覆寫`;
      case "skills":
        return `掛機技能 ${Array.isArray(d.skills) ? d.skills.length : 0} 條 · 切磋 ${Array.isArray(d.duel?.skills) ? d.duel.skills.length : 0} 條`;
      case "equip":
        return `已設 ${Array.isArray(d.equipRules) ? d.equipRules.length : 0} 條依怪物換裝規則`;
      case "petHomunStats":
        return `寵物${d.pet?.autoFeed !== false ? `自動餵(<${d.pet?.feedBelow ?? 75}%)` : "手動"} · 配點${d.statsAddAuto?.enabled ? `自動(${d.statsAddAuto.list?.length || 0}條)` : "關閉"}`;
      case "profiles":
        return `自動切換條件 ${Array.isArray(d.profileSwitch) ? d.profileSwitch.length : 0} 條`;
      case "macros":
        return `事件巨集 ${Array.isArray(d.macros) ? d.macros.length : 0} 條`;
      default:
        return "";
    }
  }

  function findAutoConfigPageRoot(doc) {
    if (!doc?.querySelector) return null;
    // Look for unique AutoConfig markers outside dialogs and outside our shell
    const markers = [
      doc.querySelector('nav[aria-label="設定分類"]'),
      doc.querySelector('[role="tablist"][aria-label="OpenKore 設定檔"]'),
      doc.querySelector('select[aria-label="編輯哪隻角色的掛機設定"]'),
    ].filter((el) => el && !el.closest?.('[data-pq-ac-shell], [role="dialog"]'));

    let anchor = markers[0] || null;
    if (!anchor) {
      for (const b of doc.querySelectorAll("button")) {
        if (b.closest?.('[data-pq-ac-shell], [role="dialog"]')) continue;
        if ((b.textContent || "").trim() === "設定健檢") {
          anchor = b;
          break;
        }
      }
    }
    if (!anchor) return null;

    // Walk up to the outer AutoConfig `.grid.gap-2` container that holds HS (設定健檢/回報) and $S (config form)
    let cur = anchor;
    let best = null;
    for (let depth = 0; cur && depth < 10; depth += 1) {
      const cls = typeof cur.className === "string" ? cur.className : "";
      if (/\bgrid\b/.test(cls) && /\bgap-2\b/.test(cls)) {
        const hasCheckup = [...(cur.querySelectorAll?.("button") || [])]
          .some((b) => (b.textContent || "").trim() === "回報卡住");
        const hasNavOrEdit = Boolean(
          cur.querySelector?.('nav[aria-label="設定分類"], [role="tablist"][aria-label="OpenKore 設定檔"], select[aria-label="編輯哪隻角色的掛機設定"]')
        );
        if (hasCheckup || hasNavOrEdit) best = cur;
      }
      cur = cur.parentElement;
    }
    if (!best) return null;
    // Identify native HS bar child (contains 回報卡住 / 設定健檢) for inline checkup reuse
    let nativeHsEl = null;
    for (const ch of best.children || []) {
      if (ch.hasAttribute?.("data-pq-ac-shell")) continue;
      if ([...(ch.querySelectorAll?.("button") || [])].some((b) => (b.textContent || "").trim() === "設定健檢")) {
        nativeHsEl = ch;
        break;
      }
    }
    return { container: best, nativeHsEl };
  }

  function filterPickerItems(catalogs, snapshot, draft, {
    source = "map", // "map" | "bag" | "all"
    query = "",
    category = "all", // "all" | "hp" | "sp" | "buff" | "consumable" | "ammo" | "card" | "equipment" | "material" | "etc"
  } = {}) {
    const dcItems = catalogs?.dropCatalog?.items || {};
    const supplyMeta = catalogs?.itemSupplyMeta || {};
    const idSet = new Set();

    if (source === "map") {
      const maps = new Set();
      if (draft?.lockMap) maps.add(String(draft.lockMap));
      for (const s of (draft?.mapRotation?.maps || [])) {
        if (s?.mapId) maps.add(String(s.mapId));
        else if (typeof s === "string" && s) maps.add(s);
      }
      if (!maps.size && snapshot?.mapId) maps.add(String(snapshot.mapId));
      const dcMaps = Array.isArray(catalogs?.dropCatalog?.maps) ? catalogs.dropCatalog.maps : [];
      const dcMons = catalogs?.dropCatalog?.monsters || {};
      for (const row of dcMaps) {
        if (!Array.isArray(row) || !maps.has(String(row[0]))) continue;
        for (const monId of (Array.isArray(row[2]) ? row[2] : [])) {
          const mon = dcMons[String(monId)];
          if (!Array.isArray(mon) || !Array.isArray(mon[7])) continue;
          for (const drop of mon[7]) {
            const iid = Number(drop?.[0]);
            if (Number.isInteger(iid) && iid > 0) idSet.add(iid);
          }
        }
      }
    } else if (source === "bag") {
      for (const st of (Array.isArray(snapshot?.inventory) ? snapshot.inventory : [])) {
        const iid = Number(st?.itemId);
        if (Number.isInteger(iid) && iid > 0 && Number(st.qty) > 0) idSet.add(iid);
      }
    } else {
      for (const k of Object.keys(dcItems)) {
        const iid = Number(k);
        if (Number.isInteger(iid) && iid > 0) idSet.add(iid);
      }
      for (const k of Object.keys(supplyMeta)) {
        const iid = Number(k);
        if (Number.isInteger(iid) && iid > 0) idSet.add(iid);
      }
    }

    const kw = String(query || "").trim().toLowerCase();
    const out = [];
    for (const id of idSet) {
      const k = String(id);
      const dc = dcItems[k];
      const sm = supplyMeta[k];
      const name = String(sm?.n || dc?.[0] || `#${id}`);
      const cat = String(sm?.c || dc?.[1] || "etc");
      const uses = Array.isArray(sm?.u) ? sm.u : [];
      const shopBuyable = Boolean(sm?.s);
      const sell = Number(dc?.[2] || 0);
      const weight = Number(dc?.[3] || 0);

      if (category === "hp" && !uses.includes("hp")) continue;
      if (category === "sp" && !uses.includes("sp")) continue;
      if (category === "buff" && !uses.includes("buff")) continue;
      if (category !== "all" && category !== "hp" && category !== "sp" && category !== "buff" && cat !== category) continue;

      if (kw && !name.toLowerCase().includes(kw) && !k.includes(kw)) continue;
      out.push({ id, name, cat, uses, shopBuyable, sell, weight });
    }
    out.sort((a, b) => a.id - b.id);
    return out;
  }

  function filterMapEntries(catalogs, query = "", { mvpOnly = false } = {}) {
    const dcMaps = Array.isArray(catalogs?.dropCatalog?.maps) ? catalogs.dropCatalog.maps : [];
    const dcMons = catalogs?.dropCatalog?.monsters || {};
    const dcItems = catalogs?.dropCatalog?.items || {};
    const kw = String(query || "").trim().toLowerCase();
    const out = [];

    for (const row of dcMaps) {
      if (!Array.isArray(row) || !row[0]) continue;
      const id = String(row[0]);
      const name = String(row[1] || id);
      const monIds = Array.isArray(row[2]) ? row[2] : [];
      const monNames = [];
      let minLv = Infinity;
      let maxLv = 0;
      let hasMvp = false;
      let dropMatch = false;

      for (const mid of monIds) {
        const m = dcMons[String(mid)];
        if (!Array.isArray(m)) continue;
        const mName = String(m[0] || "");
        const mLv = Number(m[1] || 0);
        if (mName) monNames.push(mName);
        if (mLv > 0) {
          if (mLv < minLv) minLv = mLv;
          if (mLv > maxLv) maxLv = mLv;
        }
        if (m[2]) hasMvp = true;
        if (kw && !dropMatch && Array.isArray(m[7])) {
          for (const dr of m[7]) {
            const it = dcItems[String(dr?.[0])];
            if (it && String(it[0] || "").toLowerCase().includes(kw)) {
              dropMatch = true;
              break;
            }
          }
        }
      }

      if (mvpOnly && !hasMvp) continue;
      if (kw) {
        const hitBase = id.toLowerCase().includes(kw)
          || name.toLowerCase().includes(kw)
          || monNames.some((mn) => mn.toLowerCase().includes(kw));
        if (!hitBase && !dropMatch) continue;
      }

      out.push({
        id,
        name,
        hasMvp,
        minLv: Number.isFinite(minLv) ? minLv : 0,
        maxLv,
        monPreview: monNames.slice(0, 4).join("、"),
        monCount: monIds.length,
        dropMatch,
      });
    }
    out.sort((a, b) => (a.minLv || 999) - (b.minLv || 999) || a.name.localeCompare(b.name, "zh-Hant"));
    return out;
  }

  const exported = {
    TABS,
    SEARCH_CARDS,
    ESCAPE_ACTIONS,
    UNAVAILABLE_ACTIONS,
    MEAL_ITEMS,
    CURE_ITEMS,
    searchConfigCards,
    paginateList,
    summarizeCard,
    findAutoConfigPageRoot,
    filterPickerItems,
    filterMapEntries,
  };

  root.PQAutoConfigEnhancer = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }

  if (typeof document === "undefined" || typeof window === "undefined" || !root.chrome?.runtime?.getURL || !M) {
    return;
  }
  if (!/^https:\/\/playpq\.com$/i.test(window.location.origin)) {
    return;
  }

  // =========================================================================
  // Live Browser Runtime
  // =========================================================================
  const LS_ACTIVE_TAB = "pq_ac_tab_v1";
  const LS_USE_NATIVE = "pq_ac_native_v1";

  function readLs(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v == null ? fallback : v;
    } catch { return fallback; }
  }
  function writeLs(key, val) {
    try { localStorage.setItem(key, String(val)); } catch {}
  }

  const state = {
    activeCharId: "",
    editCharId: "",
    characters: [],
    snapshotByChar: new Map(),
    baseConfig: null,
    draft: null,
    syncMode: "active", // "active" | "numeric" | "none"
    catalogs: null,
    catalogPromise: null,
    mapNameById: new Map(),
    itemNameById: new Map(),
    monsterNameById: new Map(),
    skillNameById: new Map(),

    useNativeView: readLs(LS_USE_NATIVE, "0") === "1",
    showNativeCheckup: false,
    activeTab: TABS.some((t) => t.id === readLs(LS_ACTIVE_TAB, "overview")) ? readLs(LS_ACTIVE_TAB, "overview") : "overview",
    openCards: new Set(["lockMap", "potions", "autoStorage", "pickup"]),
    highlightCardId: "",
    searchQuery: "",

    // Pagination & filter state for large lists (autoStorage, autoSell, rarePickup, autoDiscard, lootFilter)
    listUi: {
      autoStorage: { q: "", page: 1 },
      autoSell: { q: "", page: 1 },
      rarePickup: { q: "", page: 1 },
      lootPriority: { q: "", page: 1 },
      lootFilter: { q: "", page: 1 },
      autoDiscard: { q: "", page: 1 },
    },

    // Drawers / Modals
    mapPicker: null, // { mode: "lockMap" | "rotation", query, mvpOnly }
    itemPicker: null, // { target, title, multi, source, category, query, page, selected: Set }
    diffModalOpen: false,

    // Save & status
    saving: false,
    loadingChar: false,
    notice: null, // { tone: "ok"|"warn"|"error", text }

    // Mounted DOM
    mountedContainer: null,
    nativeHsEl: null,
    mountedShell: null,
    enhancing: false,
    observer: null,
  };

  function currentEditCharId() {
    return String(state.editCharId || state.activeCharId || "");
  }

  function currentSnapshot() {
    return state.snapshotByChar.get(currentEditCharId()) || null;
  }

  function mapNameOf(id) {
    if (!id) return "未設定";
    return state.mapNameById.get(String(id)) || String(id);
  }

  function itemNameOf(id) {
    const k = String(Number(id));
    return state.itemNameById.get(k) || `#${id}`;
  }

  function monsterNameOf(id) {
    return state.monsterNameById.get(String(Number(id))) || `#${id}`;
  }

  function skillNameOf(id) {
    return state.skillNameById.get(String(id)) || String(id);
  }

  function isDirty() {
    if (!state.baseConfig || !state.draft) return false;
    return M.diffConfigPaths(state.baseConfig, state.draft).dirtyCount > 0;
  }

  function mutateDraft(fn, { rerender = true } = {}) {
    if (!state.draft) return;
    fn(state.draft);
    state.notice = null;
    if (rerender) renderMountedShell();
    else updateSaveBarInPlace();
  }

  function rebuildCatalogMaps() {
    state.mapNameById.clear();
    state.itemNameById.clear();
    state.monsterNameById.clear();
    state.skillNameById.clear();
    const cats = state.catalogs || {};
    for (const row of (Array.isArray(cats.dropCatalog?.maps) ? cats.dropCatalog.maps : [])) {
      if (Array.isArray(row) && row[0]) state.mapNameById.set(String(row[0]), String(row[1] || row[0]));
    }
    if (cats.marketTowns && typeof cats.marketTowns === "object") {
      for (const [id, nm] of Object.entries(cats.marketTowns)) {
        if (!state.mapNameById.has(id)) state.mapNameById.set(id, String(nm));
      }
    }
    if (cats.dropCatalog?.items) {
      for (const [id, row] of Object.entries(cats.dropCatalog.items)) {
        if (Array.isArray(row) && row[0]) state.itemNameById.set(String(id), String(row[0]));
      }
    }
    if (cats.itemSupplyMeta) {
      for (const [id, info] of Object.entries(cats.itemSupplyMeta)) {
        if (info?.n) state.itemNameById.set(String(id), String(info.n));
      }
    }
    if (cats.dropCatalog?.monsters) {
      for (const [id, row] of Object.entries(cats.dropCatalog.monsters)) {
        if (Array.isArray(row) && row[0]) state.monsterNameById.set(String(id), String(row[0]));
      }
    }
    if (cats.skillLabels && typeof cats.skillLabels === "object") {
      for (const [id, nm] of Object.entries(cats.skillLabels)) {
        state.skillNameById.set(String(id), String(nm));
      }
    }
  }

  async function ensureCatalogs() {
    if (state.catalogs?.dropCatalog?.items) return state.catalogs;
    if (state.catalogPromise) return state.catalogPromise;
    state.catalogPromise = (async () => {
      try {
        const res = await chrome.runtime.sendMessage({
          type: "ro-vault:get-catalogs",
          keys: ["dropCatalog", "itemSupplyMeta", "marketTowns", "skillLabels", "worldMeta"],
        });
        if (res?.ok && res.catalogs) {
          state.catalogs = res.catalogs;
          if (res.catalogs.worldMeta) M.setWorldMeta(res.catalogs.worldMeta);
          rebuildCatalogMaps();
        }
      } catch {}
      return state.catalogs;
    })().finally(() => {
      state.catalogPromise = null;
      if (state.mountedShell?.isConnected && !state.useNativeView) renderMountedShell();
    });
    return state.catalogPromise;
  }

  function hydrateDraftFromSnapshot(snap, { force = false } = {}) {
    if (!snap?.config) return;
    if (!force && state.draft && isDirty()) return;
    state.baseConfig = M.ensureDraftShape(snap.config);
    state.draft = M.clone(state.baseConfig);
    state.syncMode = M.recommendSyncMode(snap) || "active";
  }

  async function fetchCharactersList() {
    try {
      const res = await fetch("/api/characters", { credentials: "same-origin", signal: AbortSignal.timeout(8000) });
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      const list = Array.isArray(data?.characters) ? data.characters : [];
      state.characters = list.filter((c) => c && c.id != null && !c.frozen && c.deleteAfterMs == null);
      if (!state.activeCharId && state.characters[0]?.id != null) {
        state.activeCharId = String(state.characters[0].id);
      }
      if (!state.editCharId) state.editCharId = state.activeCharId;
    } catch {}
  }

  async function fetchCharacterSnapshot(charId, { forceDraft = false } = {}) {
    const cid = String(charId || currentEditCharId());
    if (!cid) return null;
    state.loadingChar = true;
    try {
      const res = await fetch(`/api/characters/${encodeURIComponent(cid)}?deferCatchup=1`, {
        credentials: "same-origin",
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json().catch(() => ({}));
      const snap = data?.view?.snapshot || data?.snapshot || null;
      if (snap?.config) {
        state.snapshotByChar.set(cid, snap);
        if (cid === currentEditCharId()) {
          hydrateDraftFromSnapshot(snap, { force: forceDraft });
        }
      }
      return snap;
    } catch (err) {
      state.notice = { tone: "error", text: `讀取角色掛機設定失敗：${err?.message || String(err)}` };
      return null;
    } finally {
      state.loadingChar = false;
      if (state.mountedShell?.isConnected && !state.useNativeView) renderMountedShell();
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
          const snap = view?.snapshot || body?.snapshot || null;
          if (snap?.config) {
            state.snapshotByChar.set(String(charId), snap);
            if (String(charId) === String(state.activeCharId)) {
              try {
                window.postMessage({
                  source: "ro-vault-cmd-view",
                  characterId: String(charId),
                  view: view?.snapshot ? view : { snapshot: snap },
                }, window.location.origin);
              } catch {}
            }
          }
          return { ok: true, snapshot: snap };
        }
        const code = body?.error?.code || `HTTP_${res.status}`;
        const msg = body?.error?.message || `HTTP ${res.status}`;
        if (attempt + 1 < 4 && (RETRYABLE_CODES.has(code) || [429, 502, 503, 504].includes(res.status))) {
          await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
          continue;
        }
        return { ok: false, error: msg };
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

  async function applyDraftChanges() {
    if (state.saving || !state.baseConfig || !state.draft) return;
    const cid = currentEditCharId();
    if (!cid) return;
    const diff = M.diffConfigPaths(state.baseConfig, state.draft);
    if (diff.dirtyCount === 0) {
      state.notice = { tone: "ok", text: "目前沒有未套用的變更。" };
      renderMountedShell();
      return;
    }

    state.saving = true;
    state.notice = { tone: "warn", text: "正在套用掛機設定…" };
    renderMountedShell();
    try {
      const freshSnap = (await fetchCharacterSnapshot(cid, { forceDraft: false })) || currentSnapshot();
      if (!freshSnap?.config) throw new Error("無法讀取最新角色設定");
      const effectiveSync = state.syncMode === "none" ? "active" : state.syncMode;
      const plan = state.syncMode === "none"
        ? {
          commands: [{ type: "updateConfig", config: M.mergeConfigChanges(state.baseConfig, state.draft, freshSnap.config) }],
          syncedProfiles: [],
        }
        : M.buildSaveCommands(freshSnap, state.baseConfig, state.draft, { syncMode: effectiveSync });

      if (!plan.commands.length) {
        hydrateDraftFromSnapshot(freshSnap, { force: true });
        state.notice = { tone: "ok", text: "設定已是最新狀態。" };
        return;
      }

      let lastSnap = null;
      for (let i = 0; i < plan.commands.length; i += 1) {
        const r = await sendCharacterCommand(cid, plan.commands[i]);
        if (!r.ok) throw new Error(r.error || "套用失敗");
        if (r.snapshot?.config) lastSnap = r.snapshot;
        if (i < plan.commands.length - 1) await new Promise((res) => setTimeout(res, 70));
      }
      const finalSnap = lastSnap || (await fetchCharacterSnapshot(cid, { forceDraft: true }));
      if (finalSnap?.config) hydrateDraftFromSnapshot(finalSnap, { force: true });
      const syncTxt = plan.syncedProfiles?.length ? `（已同步配置檔：${plan.syncedProfiles.join("、")}）` : "";
      const timeTxt = new Date().toLocaleTimeString("zh-TW", { hour12: false });
      state.notice = { tone: "ok", text: `✓ 已套用 ${diff.dirtyCount} 項設定變更${syncTxt}（${timeTxt}）` };
    } catch (err) {
      state.notice = { tone: "error", text: `套用失敗：${err?.message || String(err)}` };
    } finally {
      state.saving = false;
      state.diffModalOpen = false;
      renderMountedShell();
    }
  }

  function revertDraft() {
    if (!state.baseConfig) return;
    state.draft = M.clone(state.baseConfig);
    state.notice = { tone: "ok", text: "已還原所有尚未套用的修改。" };
    renderMountedShell();
  }

  function jumpToCard(cardId) {
    const def = SEARCH_CARDS.find((c) => c.id === cardId);
    if (!def) return;
    state.activeTab = def.tab;
    writeLs(LS_ACTIVE_TAB, def.tab);
    state.openCards.add(cardId);
    state.highlightCardId = cardId;
    state.searchQuery = "";
    renderMountedShell();
    window.setTimeout(() => {
      const cardEl = state.mountedShell?.querySelector(`[data-pq-ac-card="${cardId}"]`);
      if (cardEl) {
        try { cardEl.scrollIntoView({ behavior: "smooth", block: "center" }); } catch {}
      }
    }, 30);
    window.setTimeout(() => {
      if (state.highlightCardId === cardId) {
        state.highlightCardId = "";
        state.mountedShell?.querySelector(`[data-pq-ac-card="${cardId}"]`)?.classList.remove("is-highlight");
      }
    }, 2200);
  }

  function switchToNativeSection(nativeTabHint = "") {
    state.useNativeView = true;
    writeLs(LS_USE_NATIVE, "1");
    syncNativeVisibility();
    renderMountedShell();
    if (!nativeTabHint || !state.mountedContainer) return;
    window.setTimeout(() => {
      const btns = [...state.mountedContainer.querySelectorAll('nav[aria-label="設定分類"] button, [role="tablist"][aria-label="OpenKore 設定檔"] [role="tab"]')];
      const hit = btns.find((b) => (b.textContent || "").includes(nativeTabHint));
      if (hit) hit.click();
    }, 40);
  }

  function triggerNativeCheckup() {
    if (!state.nativeHsEl?.isConnected) {
      switchToNativeSection();
      return;
    }
    state.showNativeCheckup = !state.showNativeCheckup;
    syncNativeVisibility();
    if (state.showNativeCheckup) {
      const btn = [...state.nativeHsEl.querySelectorAll("button")].find((b) => (b.textContent || "").trim() === "設定健檢");
      if (btn && btn.getAttribute("aria-expanded") !== "true") btn.click();
    }
    renderMountedShell();
  }

  // ── Reusable Mobile-First UI Primitives ──────────────────────────────────
  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === "className") node.className = v;
      else if (k === "text") node.textContent = String(v);
      else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === "dataset" && typeof v === "object") {
        for (const [dk, dv] of Object.entries(v)) node.dataset[dk] = String(dv);
      } else if (k in node && k !== "list" && k !== "type") {
        node[k] = v;
      } else {
        node.setAttribute(k, String(v));
      }
    }
    for (const c of (Array.isArray(children) ? children : [children])) {
      if (c === undefined || c === null || c === false) continue;
      node.append(typeof c === "string" || typeof c === "number" ? document.createTextNode(String(c)) : c);
    }
    return node;
  }

  function buildToggleSwitch(label, checked, onChange, { hint = "", disabled = false } = {}) {
    const input = el("input", { type: "checkbox", checked: Boolean(checked), disabled });
    input.addEventListener("change", () => onChange(input.checked));
    const sw = el("span", { className: "pq-ac-switch" }, [input, el("span", { className: "pq-ac-switch-track" })]);
    const txt = el("span", { className: "pq-ac-switch-text" }, [
      el("span", { className: "pq-ac-lbl", text: label }),
      hint ? el("span", { className: "pq-ac-hint", text: hint }) : null,
    ]);
    return el("label", { className: "pq-ac-switch-row" }, [txt, sw]);
  }

  function buildSliderField(label, value, { min = 0, max = 100, step = 1, unit = "%", presets = [], onChange, disabled = false, hint = "" } = {}) {
    const curVal = M.clampInt(value, min, max, min);
    const valEl = el("span", { className: "pq-ac-slider-val", text: `${curVal}${unit}` });
    const range = el("input", {
      type: "range",
      className: "pq-ac-range",
      min: String(min),
      max: String(max),
      step: String(step),
      value: String(curVal),
      disabled,
      "aria-label": label,
    });
    range.addEventListener("input", () => {
      const nv = M.clampInt(range.value, min, max, curVal);
      valEl.textContent = `${nv}${unit}`;
      onChange(nv, { live: true });
    });
    range.addEventListener("change", () => {
      const nv = M.clampInt(range.value, min, max, curVal);
      onChange(nv, { live: false });
    });

    const presetRow = presets.length
      ? el("div", { className: "pq-ac-presets" }, presets.map((p) => {
        const b = el("button", {
          type: "button",
          className: `pq-ac-chip${curVal === p ? " is-active" : ""}`,
          text: `${p}${unit}`,
          disabled,
          onClick: () => onChange(p, { live: false }),
        });
        return b;
      }))
      : null;

    return el("div", { className: "pq-ac-slider-box" }, [
      el("div", { className: "pq-ac-slider-head" }, [
        el("span", { className: "pq-ac-lbl", text: label }),
        valEl,
      ]),
      range,
      presetRow,
      hint ? el("span", { className: "pq-ac-hint", text: hint }) : null,
    ]);
  }

  function buildStepper(value, { min = 0, max = 30000, step = 1, unit = "", ariaLabel = "數值", onChange, disabled = false } = {}) {
    const cur = M.clampInt(value, min, max, min);
    const inp = el("input", {
      type: "number",
      className: "pq-ac-num-in",
      min: String(min),
      max: String(max),
      step: String(step),
      value: String(cur),
      disabled,
      "aria-label": ariaLabel,
    });
    inp.addEventListener("change", () => {
      const nv = M.clampInt(inp.value, min, max, cur);
      inp.value = String(nv);
      onChange(nv);
    });
    const minus = el("button", {
      type: "button",
      className: "pq-ac-step-btn",
      text: "−",
      disabled: disabled || cur <= min,
      "aria-label": `減少 ${ariaLabel}`,
      onClick: () => onChange(M.clampInt(cur - step, min, max, min)),
    });
    const plus = el("button", {
      type: "button",
      className: "pq-ac-step-btn",
      text: "+",
      disabled: disabled || cur >= max,
      "aria-label": `增加 ${ariaLabel}`,
      onClick: () => onChange(M.clampInt(cur + step, min, max, max)),
    });
    return el("div", { className: "pq-ac-stepper" }, [
      minus,
      inp,
      plus,
      unit ? el("span", { className: "pq-ac-hint", text: unit }) : null,
    ]);
  }

  function buildSelect(value, options, onChange, { ariaLabel = "", disabled = false } = {}) {
    const sel = el("select", { className: "pq-ac-select", disabled, "aria-label": ariaLabel });
    for (const [val, lbl] of options) {
      const opt = el("option", { value: String(val), text: lbl });
      if (String(value) === String(val)) opt.selected = true;
      sel.append(opt);
    }
    sel.addEventListener("change", () => onChange(sel.value));
    return sel;
  }

  function buildCollapsibleCard(cardId, { title, summary = "", badge = "", badgeTone = "", renderBody } = {}) {
    const isOpen = state.openCards.has(cardId);
    const isHl = state.highlightCardId === cardId;
    const card = el("section", {
      className: `pq-ac-card${isHl ? " is-highlight" : ""}`,
      dataset: { pqAcCard: cardId },
    });

    const headBtn = el("button", {
      type: "button",
      className: "pq-ac-card-head",
      "aria-expanded": isOpen ? "true" : "false",
      onClick: () => {
        if (state.openCards.has(cardId)) state.openCards.delete(cardId);
        else state.openCards.add(cardId);
        renderMountedShell();
      },
    }, [
      el("div", { className: "pq-ac-card-hl" }, [
        el("div", { className: "pq-ac-card-title-row" }, [
          el("span", { className: "pq-ac-card-title", text: title }),
          badge ? el("span", { className: `pq-ac-pill${badgeTone ? ` is-${badgeTone}` : ""}`, text: badge }) : null,
        ]),
        summary ? el("span", { className: "pq-ac-card-summary", text: summary }) : null,
      ]),
      el("span", { className: "pq-ac-card-chev", text: isOpen ? "▾" : "▸" }),
    ]);

    card.append(headBtn);
    if (isOpen && typeof renderBody === "function") {
      const body = el("div", { className: "pq-ac-card-body" });
      renderBody(body);
      card.append(body);
    }
    return card;
  }

  // Reusable paginated searchable item list (keeps 2,000+ autoStorage lists instant!)
  function buildPaginatedItemList(listKey, ids, {
    emptyText = "目前沒有設定項目。",
    renderExtra = null,
    onRemove,
    onClearAll,
    addLabel = "＋挑選道具",
    onOpenPicker,
  } = {}) {
    const ui = state.listUi[listKey] || (state.listUi[listKey] = { q: "", page: 1 });
    const paged = paginateList(ids, { query: ui.q, page: ui.page, pageSize: 50, nameOf: itemNameOf });
    ui.page = paged.page;

    const wrap = el("div", { className: "pq-ac-list" });
    const toolRow = el("div", { className: "pq-ac-field-row" }, [
      el("div", { className: "pq-ac-item-acts" }, [
        onOpenPicker ? el("button", { type: "button", className: "pq-ac-btn is-sm is-primary", text: addLabel, onClick: onOpenPicker }) : null,
        ids.length > 0 && onClearAll
          ? el("button", {
            type: "button",
            className: "pq-ac-btn is-sm is-danger",
            text: `清空全部 (${ids.length})`,
            onClick: () => {
              if (ids.length > 5 && !window.confirm(`確定清空全部 ${ids.length} 項？`)) return;
              onClearAll();
            },
          })
          : null,
      ]),
      ids.length > 12
        ? (() => {
          const inp = el("input", {
            type: "search",
            className: "pq-ac-text-in",
            placeholder: `篩選清單（共 ${ids.length} 項）…`,
            value: ui.q,
            dataset: { pqAcFocus: `list-q-${listKey}` },
          });
          inp.addEventListener("input", () => {
            ui.q = inp.value;
            ui.page = 1;
            renderMountedShell({ preserveFocusKey: `list-q-${listKey}` });
          });
          return inp;
        })()
        : null,
    ]);
    wrap.append(toolRow);

    if (paged.filteredTotal === 0) {
      wrap.append(el("div", { className: "pq-ac-hint", text: ui.q ? `找不到符合「${ui.q}」的項目。` : emptyText }));
      return wrap;
    }

    for (const id of paged.slice) {
      const row = el("div", { className: "pq-ac-item-row" }, [
        el("div", { className: "pq-ac-item-main" }, [
          el("span", { className: "pq-ac-item-name", text: itemNameOf(id), title: `${itemNameOf(id)} (#${id})` }),
          el("span", { className: "pq-ac-item-sub", text: `#${id}` }),
        ]),
        el("div", { className: "pq-ac-item-acts" }, [
          typeof renderExtra === "function" ? renderExtra(id) : null,
          el("button", {
            type: "button",
            className: "pq-ac-btn is-sm is-danger",
            text: "移除",
            onClick: () => onRemove(id),
          }),
        ]),
      ]);
      wrap.append(row);
    }

    if (paged.totalPages > 1) {
      wrap.append(el("div", { className: "pq-ac-field-row" }, [
        el("span", { className: "pq-ac-hint", text: `第 ${paged.page} / ${paged.totalPages} 頁（共 ${paged.filteredTotal} 項）` }),
        el("div", { className: "pq-ac-item-acts" }, [
          el("button", {
            type: "button",
            className: "pq-ac-btn is-sm",
            text: "上一頁",
            disabled: paged.page <= 1,
            onClick: () => { ui.page = Math.max(1, paged.page - 1); renderMountedShell(); },
          }),
          el("button", {
            type: "button",
            className: "pq-ac-btn is-sm",
            text: "下一頁",
            disabled: paged.page >= paged.totalPages,
            onClick: () => { ui.page = Math.min(paged.totalPages, paged.page + 1); renderMountedShell(); },
          }),
        ]),
      ]));
    }
    return wrap;
  }

  // ── Tab 1: 總覽與掛機 (Overview) ─────────────────────────────────────────
  function renderOverviewTab(host, d, snap) {
    const sumHelpers = { mapName: mapNameOf, itemName: itemNameOf };

    // 1. Lock Map
    host.append(buildCollapsibleCard("lockMap", {
      title: "固定掛機地圖",
      summary: summarizeCard("lockMap", d, sumHelpers),
      badge: d.lockMap ? "已設定" : "未設定",
      badgeTone: d.lockMap ? "ok" : "",
      renderBody: (body) => {
        const mapEntry = d.lockMap ? filterMapEntries(state.catalogs, "").find((m) => m.id === d.lockMap) : null;
        body.append(el("div", { className: "pq-ac-item-row" }, [
          el("div", { className: "pq-ac-item-main" }, [
            el("div", { className: "pq-ac-pick-info" }, [
              el("span", { className: "pq-ac-item-name", text: d.lockMap ? mapNameOf(d.lockMap) : "尚未指定固定掛機地圖" }),
              el("span", {
                className: "pq-ac-hint",
                text: mapEntry
                  ? `ID: ${mapEntry.id}${mapEntry.minLv ? ` · Lv.${mapEntry.minLv}–${mapEntry.maxLv}` : ""}${mapEntry.hasMvp ? " · 含 MVP" : ""}${mapEntry.monPreview ? ` · ${mapEntry.monPreview}` : ""}`
                  : (d.lockMap ? `ID: ${d.lockMap}` : "點擊右側按鈕用圖鑑搜尋地圖、怪物或掉落物"),
              }),
            ]),
          ]),
          el("div", { className: "pq-ac-item-acts" }, [
            el("button", {
              type: "button",
              className: "pq-ac-btn is-sm is-primary",
              text: "圖鑑選圖",
              onClick: () => {
                state.mapPicker = { mode: "lockMap", query: "", mvpOnly: false };
                renderMountedShell();
              },
            }),
            snap?.mapId && snap.mapId !== d.lockMap
              ? el("button", {
                type: "button",
                className: "pq-ac-btn is-sm",
                text: `設為目前地圖`,
                onClick: () => mutateDraft((cfg) => { cfg.lockMap = String(snap.mapId); }),
              })
              : null,
            d.lockMap
              ? el("button", {
                type: "button",
                className: "pq-ac-btn is-sm is-danger",
                text: "清除",
                onClick: () => mutateDraft((cfg) => { cfg.lockMap = ""; }),
              })
              : null,
          ]),
        ]));
      },
    }));

    // 2. Map Rotation
    const mr = d.mapRotation || { enabled: false, maps: [], bossWait: true, bossWaitMin: 10, stayForMvp: false, stayForMvpMin: 10, leaveAfterMvp: false, skipMvpDown: false };
    host.append(buildCollapsibleCard("mapRotation", {
      title: "地圖輪替",
      summary: summarizeCard("mapRotation", d, sumHelpers),
      badge: mr.enabled ? `${mr.maps.length} 站` : "停用",
      badgeTone: mr.enabled ? "accent" : "",
      renderBody: (body) => {
        const ensureMr = (cfg) => {
          if (!cfg.mapRotation) {
            cfg.mapRotation = { enabled: false, maps: [], bossWait: true, bossWaitMin: 10, stayForMvp: false, stayForMvpMin: 10, leaveAfterMvp: false, skipMvpDown: false };
          }
          return cfg.mapRotation;
        };
        body.append(buildToggleSwitch("啟用地圖輪替", Boolean(mr.enabled), (v) => mutateDraft((cfg) => { ensureMr(cfg).enabled = v; }), {
          hint: "依序在多張地圖間定時切換掛機（隊長啟用時隊員可自動跟隨）",
        }));

        const list = el("div", { className: "pq-ac-list" });
        (mr.maps || []).forEach((stop, idx) => {
          const mid = typeof stop === "string" ? stop : String(stop?.mapId || "");
          const mins = typeof stop === "object" && stop ? M.clampInt(stop.minutes ?? stop.durationMin ?? 30, 1, 1440, 30) : 30;
          list.append(el("div", { className: "pq-ac-item-row" }, [
            el("div", { className: "pq-ac-item-main" }, [
              el("span", { className: "pq-ac-item-rank", text: String(idx + 1) }),
              el("span", { className: "pq-ac-item-name", text: mapNameOf(mid), title: `${mapNameOf(mid)} (${mid})` }),
            ]),
            el("div", { className: "pq-ac-item-acts" }, [
              buildStepper(mins, {
                min: 1, max: 1440, step: 5, unit: "分", ariaLabel: `${mapNameOf(mid)}停留分鐘`,
                onChange: (nv) => mutateDraft((cfg) => {
                  const arr = ensureMr(cfg).maps.slice();
                  arr[idx] = typeof arr[idx] === "object" && arr[idx] ? { ...arr[idx], minutes: nv } : { mapId: mid, minutes: nv };
                  cfg.mapRotation.maps = arr;
                }),
              }),
              el("button", {
                type: "button", className: "pq-ac-btn is-sm", text: "▲", disabled: idx === 0,
                onClick: () => mutateDraft((cfg) => { ensureMr(cfg).maps = M.moveItem(cfg.mapRotation.maps, idx, idx - 1); }),
              }),
              el("button", {
                type: "button", className: "pq-ac-btn is-sm", text: "▼", disabled: idx >= mr.maps.length - 1,
                onClick: () => mutateDraft((cfg) => { ensureMr(cfg).maps = M.moveItem(cfg.mapRotation.maps, idx, idx + 1); }),
              }),
              el("button", {
                type: "button", className: "pq-ac-btn is-sm is-danger", text: "×",
                onClick: () => mutateDraft((cfg) => { ensureMr(cfg).maps = cfg.mapRotation.maps.filter((_, i) => i !== idx); }),
              }),
            ]),
          ]));
        });
        body.append(list);

        body.append(el("div", { className: "pq-ac-field-row" }, [
          el("button", {
            type: "button",
            className: "pq-ac-btn is-sm is-primary",
            text: "＋新增輪替地圖",
            onClick: () => { state.mapPicker = { mode: "rotation", query: "", mvpOnly: false }; renderMountedShell(); },
          }),
          mr.maps.length > 0
            ? el("button", {
              type: "button",
              className: "pq-ac-btn is-sm is-danger",
              text: `清空輪替 (${mr.maps.length})`,
              onClick: () => {
                if (!window.confirm("確定清空所有輪替地圖？")) return;
                mutateDraft((cfg) => { ensureMr(cfg).maps = []; cfg.mapRotation.enabled = false; });
              },
            })
            : null,
        ]));

        body.append(el("div", { className: "pq-ac-grid-2" }, [
          buildToggleSwitch("跳過 MVP 重生中的地圖", Boolean(mr.skipMvpDown), (v) => mutateDraft((cfg) => { ensureMr(cfg).skipMvpDown = v; })),
          buildToggleSwitch("擊殺 MVP 後立刻換下一張", Boolean(mr.leaveAfterMvp), (v) => mutateDraft((cfg) => { ensureMr(cfg).leaveAfterMvp = v; })),
          buildToggleSwitch("交戰中打完 MVP 再換圖", mr.bossWait !== false, (v) => mutateDraft((cfg) => { ensureMr(cfg).bossWait = v; })),
          buildToggleSwitch("MVP 即將重生時多等一下", Boolean(mr.stayForMvp), (v) => mutateDraft((cfg) => { ensureMr(cfg).stayForMvp = v; })),
        ]));
      },
    }));

    // 3. Combat & Auto Berserk
    host.append(buildCollapsibleCard("combat", {
      title: "攻擊方式與狂怒",
      summary: summarizeCard("combat", d, sumHelpers),
      renderBody: (body) => {
        body.append(buildToggleSwitch("只用技能攻擊（不普攻）", Boolean(d.combat?.skillOnly), (v) => mutateDraft((cfg) => { cfg.combat.skillOnly = v; })));
        body.append(el("div", { className: "pq-ac-field-row" }, [
          el("span", { className: "pq-ac-lbl", text: "技能暫時不能放時" }),
          buildSelect(d.combat?.unavailable || "recover", UNAVAILABLE_ACTIONS, (v) => mutateDraft((cfg) => { cfg.combat.unavailable = v; }), { ariaLabel: "技能不可用時行為" }),
        ]));
        body.append(buildToggleSwitch("HP 低於 25% 自動觸發狂怒（劍士系）", d.autoBerserk !== false, (v) => mutateDraft((cfg) => { cfg.autoBerserk = v; })));
      },
    }));

    // 4. Party Assist & Support
    host.append(buildCollapsibleCard("party", {
      title: "組隊協助與輔助",
      summary: summarizeCard("party", d, sumHelpers),
      renderBody: (body) => {
        body.append(buildToggleSwitch("自動協助同圖隊友打怪", d.partyAssist !== false, (v) => mutateDraft((cfg) => { cfg.partyAssist = v; })));
        body.append(buildToggleSwitch("同圖隊友交戰中時不主動逃生", Boolean(d.partyAssistSkipEscape), (v) => mutateDraft((cfg) => { cfg.partyAssistSkipEscape = v; })));
        body.append(buildToggleSwitch("啟用對隊友施放輔助／補血技能", d.partySupport !== false, (v) => mutateDraft((cfg) => { cfg.partySupport = v; })));
        const namesVal = Array.isArray(d.partyAssistNames) ? d.partyAssistNames.join("、") : "";
        const inp = el("input", {
          type: "text",
          className: "pq-ac-text-in",
          value: namesVal,
          placeholder: "留空代表協助全部隊友；可輸入多個角色名並以逗號或頓號分隔",
          "aria-label": "指定優先協助的隊友名稱",
        });
        inp.addEventListener("change", () => {
          const parsed = inp.value.split(/[,，、\s]+/).map((s) => s.trim()).filter(Boolean);
          mutateDraft((cfg) => {
            if (parsed.length) cfg.partyAssistNames = [...new Set(parsed)];
            else delete cfg.partyAssistNames;
          });
        });
        body.append(el("div", { className: "pq-ac-field" }, [
          el("span", { className: "pq-ac-lbl", text: "僅協助指定隊友（選填）" }),
          inp,
        ]));
      },
    }));

    // 5. Resume & Stop Conditions
    host.append(buildCollapsibleCard("stop", {
      title: "復掛與停止條件",
      summary: summarizeCard("stop", d, sumHelpers),
      renderBody: (body) => {
        body.append(buildToggleSwitch("死亡後自動回掛機圖繼續掛機", d.autoResumeAfterDeath !== false, (v) => mutateDraft((cfg) => { cfg.autoResumeAfterDeath = v; })));
        body.append(el("div", { className: "pq-ac-field-row" }, [
          el("span", { className: "pq-ac-lbl", text: "連續死亡上限（0＝不限）" }),
          buildStepper(d.deathLimit ?? 3, { min: 0, max: 99, step: 1, unit: "次", ariaLabel: "死亡上限", onChange: (nv) => mutateDraft((cfg) => { cfg.deathLimit = nv; }) }),
        ]));
        body.append(el("div", { className: "pq-ac-grid-2" }, [
          buildToggleSwitch("負重滿時停止掛機", Boolean(d.stopOnOverweight), (v) => mutateDraft((cfg) => { cfg.stopOnOverweight = v; })),
          buildToggleSwitch("無經驗／無收入時停止", Boolean(d.stopOnNoIncome), (v) => mutateDraft((cfg) => { cfg.stopOnNoIncome = v; })),
        ]));
        body.append(el("div", { className: "pq-ac-grid-2" }, [
          el("div", { className: "pq-ac-field-row" }, [
            el("span", { className: "pq-ac-lbl", text: "達 Base Lv 停止（0＝不限）" }),
            buildStepper(d.stopAtLv?.base || 0, {
              min: 0, max: 99, step: 1, ariaLabel: "Base停止等級",
              onChange: (nv) => mutateDraft((cfg) => {
                const cur = { ...(cfg.stopAtLv || {}) };
                if (nv > 0) cur.base = nv; else delete cur.base;
                if (Object.keys(cur).length) cfg.stopAtLv = cur; else delete cfg.stopAtLv;
              }),
            }),
          ]),
          el("div", { className: "pq-ac-field-row" }, [
            el("span", { className: "pq-ac-lbl", text: "達 Job Lv 停止（0＝不限）" }),
            buildStepper(d.stopAtLv?.job || 0, {
              min: 0, max: 70, step: 1, ariaLabel: "Job停止等級",
              onChange: (nv) => mutateDraft((cfg) => {
                const cur = { ...(cfg.stopAtLv || {}) };
                if (nv > 0) cur.job = nv; else delete cur.job;
                if (Object.keys(cur).length) cfg.stopAtLv = cur; else delete cfg.stopAtLv;
              }),
            }),
          ]),
        ]));
      },
    }));
  }

  // ── Tab 3: 生存與補給 (Survival & Supply) ────────────────────────────────
  function renderSurvivalTab(host, d) {
    const sumHelpers = { mapName: mapNameOf, itemName: itemNameOf };

    // 1. HP / SP / Buff Potions
    host.append(buildCollapsibleCard("potions", {
      title: "HP／SP／增益藥水",
      summary: summarizeCard("potions", d, sumHelpers),
      badge: (d.hpPotion?.enabled || d.spPotion?.enabled || d.buffPotion?.enabled) ? "已啟用" : "未啟用",
      badgeTone: (d.hpPotion?.enabled || d.spPotion?.enabled) ? "ok" : "",
      renderBody: (body) => {
        const slots = [
          { key: "hpPotion", title: "HP 補血藥水", cat: "hp", hasPct: true, presets: [30, 45, 55, 70, 85] },
          { key: "spPotion", title: "SP 補魔藥水", cat: "sp", hasPct: true, presets: [15, 25, 35, 50, 70] },
          { key: "buffPotion", title: "增益藥水（覺醒／波色克等）", cat: "buff", hasPct: false, presets: [] },
        ];
        for (const s of slots) {
          const rule = d[s.key] || { enabled: false, belowPercent: 50, items: [] };
          const sub = el("div", { className: "pq-ac-subsec" });
          sub.append(buildToggleSwitch(s.title, Boolean(rule.enabled), (v) => mutateDraft((cfg) => { cfg[s.key].enabled = v; })));
          if (s.hasPct) {
            sub.append(buildSliderField("低於多少 % 時飲用", rule.belowPercent, {
              min: 1, max: 99, unit: "%", presets: s.presets,
              onChange: (nv, { live }) => mutateDraft((cfg) => { cfg[s.key].belowPercent = nv; }, { rerender: !live }),
            }));
          }
          const items = Array.isArray(rule.items) ? rule.items : [];
          const list = el("div", { className: "pq-ac-list" });
          items.forEach((iid, idx) => {
            list.append(el("div", { className: "pq-ac-item-row" }, [
              el("div", { className: "pq-ac-item-main" }, [
                el("span", { className: "pq-ac-item-rank", text: String(idx + 1) }),
                el("span", { className: "pq-ac-item-name", text: itemNameOf(iid) }),
              ]),
              el("div", { className: "pq-ac-item-acts" }, [
                el("button", {
                  type: "button", className: "pq-ac-btn is-sm", text: "▲", disabled: idx === 0,
                  onClick: () => mutateDraft((cfg) => { cfg[s.key].items = M.moveItem(cfg[s.key].items, idx, idx - 1); }),
                }),
                el("button", {
                  type: "button", className: "pq-ac-btn is-sm", text: "▼", disabled: idx >= items.length - 1,
                  onClick: () => mutateDraft((cfg) => { cfg[s.key].items = M.moveItem(cfg[s.key].items, idx, idx + 1); }),
                }),
                el("button", {
                  type: "button", className: "pq-ac-btn is-sm is-danger", text: "×",
                  onClick: () => mutateDraft((cfg) => { cfg[s.key].items = cfg[s.key].items.filter((x) => Number(x) !== Number(iid)); }),
                }),
              ]),
            ]));
          });
          sub.append(list);
          sub.append(el("button", {
            type: "button",
            className: "pq-ac-btn is-sm is-primary",
            text: `＋挑選${s.title.split("（")[0]}`,
            onClick: () => {
              state.itemPicker = {
                target: s.key,
                title: `挑選${s.title}`,
                multi: true,
                source: "all",
                category: s.cat,
                query: "",
                page: 1,
                selected: new Set(items.map(Number)),
              };
              renderMountedShell();
            },
          }));
          body.append(sub);
        }
      },
    }));

    // 2. Cure Items & Auto Meals / Sunlight Box
    host.append(buildCollapsibleCard("cureMeals", {
      title: "解異常與自動料理",
      summary: summarizeCard("cureMeals", d, sumHelpers),
      renderBody: (body) => {
        const curCures = new Set((d.cureItems || []).map(Number));
        body.append(el("div", { className: "pq-ac-subsec" }, [
          el("div", { className: "pq-ac-subsec-hd", text: "異常狀態自動使用道具" }),
          el("div", { className: "pq-ac-grid-2" }, CURE_ITEMS.map((c) => buildToggleSwitch(
            `${itemNameOf(c.id) !== `#${c.id}` ? itemNameOf(c.id) : c.fallback}`,
            curCures.has(c.id),
            (on) => mutateDraft((cfg) => {
              const next = (cfg.cureItems || []).map(Number).filter((x) => x !== c.id);
              if (on) next.push(c.id);
              if (next.length) cfg.cureItems = next; else delete cfg.cureItems;
            }),
            { hint: c.effect }
          ))),
        ]));

        const curMeals = new Set((d.gearRules?.meals || []).map(Number));
        body.append(el("div", { className: "pq-ac-subsec" }, [
          el("div", { className: "pq-ac-subsec-hd", text: "自動使用料理與陽光的箱子（獨立於增益藥水開關）" }),
          el("div", { className: "pq-ac-grid-2" }, MEAL_ITEMS.map((m) => buildToggleSwitch(
            `${itemNameOf(m.id) !== `#${m.id}` ? itemNameOf(m.id) : m.fallback}`,
            curMeals.has(m.id),
            (on) => mutateDraft((cfg) => {
              const gr = { ...(cfg.gearRules || {}) };
              const next = MEAL_ITEMS.map((x) => x.id).filter((id) => (id === m.id ? on : curMeals.has(id)));
              if (next.length) gr.meals = next; else delete gr.meals;
              if (Object.keys(gr).length) cfg.gearRules = gr; else delete cfg.gearRules;
            }),
            { hint: m.effect }
          ))),
        ]));
      },
    }));

    // 3. Sit & Recovery Order
    host.append(buildCollapsibleCard("sit", {
      title: "坐下與回復順序",
      summary: summarizeCard("sit", d, sumHelpers),
      renderBody: (body) => {
        body.append(buildToggleSwitch("非交戰時血／魔過低自動坐下回復", Boolean(d.sit?.enabled), (v) => mutateDraft((cfg) => { cfg.sit.enabled = v; })));
        body.append(el("div", { className: "pq-ac-grid-2" }, [
          buildSliderField("HP 低於此 % 坐下", d.sit?.hpBelow ?? 40, {
            min: 0, max: 99, presets: [0, 30, 50, 70],
            onChange: (nv, { live }) => mutateDraft((cfg) => { cfg.sit.hpBelow = nv; }, { rerender: !live }),
          }),
          buildSliderField("HP 回滿到此 % 站起", d.sit?.hpUntil ?? 90, {
            min: 1, max: 100, presets: [70, 85, 95, 100],
            onChange: (nv, { live }) => mutateDraft((cfg) => { cfg.sit.hpUntil = nv; }, { rerender: !live }),
          }),
          buildSliderField("SP 低於此 % 坐下（0＝不看）", d.sit?.spBelow ?? 0, {
            min: 0, max: 99, presets: [0, 20, 40, 60],
            onChange: (nv, { live }) => mutateDraft((cfg) => { cfg.sit.spBelow = nv; }, { rerender: !live }),
          }),
          buildSliderField("SP 回滿到此 % 站起", d.sit?.spUntil ?? 90, {
            min: 0, max: 100, presets: [60, 80, 95, 100],
            onChange: (nv, { live }) => mutateDraft((cfg) => { cfg.sit.spUntil = nv; }, { rerender: !live }),
          }),
        ]));
        body.append(el("div", { className: "pq-ac-field-row" }, [
          el("span", { className: "pq-ac-lbl", text: "同時觸發時回復優先順序" }),
          buildSelect(d.recovery?.order || "itemFirst", [["itemFirst", "道具（藥水）優先"], ["skillFirst", "補血技能優先"]], (v) => mutateDraft((cfg) => { cfg.recovery.order = v; }), { ariaLabel: "回復順序" }),
        ]));
        body.append(el("div", { className: "pq-ac-field-row" }, [
          el("span", { className: "pq-ac-lbl", text: "防抖動遲滯區間（%）" }),
          buildStepper(d.recovery?.hysteresis ?? 5, { min: 0, max: 50, step: 1, unit: "%", ariaLabel: "回復遲滯", onChange: (nv) => mutateDraft((cfg) => { cfg.recovery.hysteresis = nv; }) }),
        ]));
      },
    }));

    // 4. Escape & Safety
    host.append(buildCollapsibleCard("escape", {
      title: "逃生與安全防護",
      summary: summarizeCard("escape", d, sumHelpers),
      renderBody: (body) => {
        const esc = d.escape || {};
        body.append(el("div", { className: "pq-ac-subsec" }, [
          el("div", { className: "pq-ac-field-row" }, [
            el("span", { className: "pq-ac-lbl", text: "低 HP 緊急逃生" }),
            buildSelect(esc.lowHp?.action || "none", ESCAPE_ACTIONS, (v) => mutateDraft((cfg) => { cfg.escape.lowHp.action = v; }), { ariaLabel: "低HP逃生方式" }),
          ]),
          buildSliderField("低 HP 逃生門檻", esc.lowHp?.belowPercent ?? 25, {
            min: 1, max: 99, presets: [15, 25, 35, 50],
            onChange: (nv, { live }) => mutateDraft((cfg) => { cfg.escape.lowHp.belowPercent = nv; }, { rerender: !live }),
          }),
        ]));

        body.append(el("div", { className: "pq-ac-grid-2" }, [
          el("div", { className: "pq-ac-subsec" }, [
            el("div", { className: "pq-ac-field-row" }, [
              el("span", { className: "pq-ac-lbl", text: "被圍攻逃生" }),
              buildSelect(esc.siege || "none", ESCAPE_ACTIONS, (v) => mutateDraft((cfg) => { cfg.escape.siege = v; }), { ariaLabel: "被圍攻逃生" }),
            ]),
            el("div", { className: "pq-ac-field-row" }, [
              el("span", { className: "pq-ac-hint", text: "同時幾隻以上算被圍攻" }),
              buildStepper(d.siegeThreshold ?? 4, { min: 1, max: 20, step: 1, unit: "隻", ariaLabel: "被圍攻隻數", onChange: (nv) => mutateDraft((cfg) => { cfg.siegeThreshold = nv; }) }),
            ]),
          ]),
          el("div", { className: "pq-ac-subsec" }, [
            el("div", { className: "pq-ac-field-row" }, [
              el("span", { className: "pq-ac-lbl", text: "遇到危險怪逃生" }),
              buildSelect(esc.danger || "none", ESCAPE_ACTIONS, (v) => mutateDraft((cfg) => { cfg.escape.danger = v; }), { ariaLabel: "危險怪逃生" }),
            ]),
            el("div", { className: "pq-ac-field-row" }, [
              el("span", { className: "pq-ac-hint", text: "高於自身幾等視為危險怪（0＝停用）" }),
              buildStepper(esc.dangerLvGap ?? 0, { min: 0, max: 99, step: 1, unit: "等", ariaLabel: "危險怪等級差", onChange: (nv) => mutateDraft((cfg) => { cfg.escape.dangerLvGap = nv; }) }),
            ]),
          ]),
          el("div", { className: "pq-ac-subsec" }, [
            el("div", { className: "pq-ac-field-row" }, [
              el("span", { className: "pq-ac-lbl", text: "找不到怪時行為" }),
              buildSelect(esc.noTarget || "none", ESCAPE_ACTIONS, (v) => mutateDraft((cfg) => { cfg.escape.noTarget = v; }), { ariaLabel: "找不到怪逃生" }),
            ]),
            el("div", { className: "pq-ac-field-row" }, [
              el("span", { className: "pq-ac-hint", text: "連續幾秒找不到目標" }),
              buildStepper(esc.searchTimeoutSec ?? 15, { min: 1, max: 300, step: 5, unit: "秒", ariaLabel: "尋怪超時秒數", onChange: (nv) => mutateDraft((cfg) => { cfg.escape.searchTimeoutSec = nv; }) }),
            ]),
          ]),
          el("div", { className: "pq-ac-subsec" }, [
            buildToggleSwitch("避開 MVP（不主動招惹）", Boolean(esc.avoidMvp), (v) => mutateDraft((cfg) => { cfg.escape.avoidMvp = v; })),
            buildToggleSwitch("用蝴蝶翅膀回城後自動回掛機圖", d.autoReturnAfterWing !== false, (v) => mutateDraft((cfg) => { cfg.autoReturnAfterWing = v; })),
          ]),
        ]));
      },
    }));

    // 5. Restock, TownBuy & Instant AutoBuy
    host.append(buildCollapsibleCard("supply", {
      title: "藥水・箭矢・消耗品補給",
      summary: summarizeCard("supply", d, sumHelpers),
      renderBody: (body) => {
        const merged = M.listMergedSupplyRules ? M.listMergedSupplyRules(d) : [];
        const supplySec = el("div", { className: "pq-ac-subsec" }, [
          el("div", { className: "pq-ac-subsec-hd" }, [
            el("span", { text: "回城倉庫補給／商店購買清單" }),
            el("button", {
              type: "button",
              className: "pq-ac-btn is-sm is-primary",
              text: "＋新增補給道具",
              onClick: () => {
                state.itemPicker = {
                  target: "supply",
                  title: "挑選要回城補給的道具",
                  multi: true,
                  source: "bag",
                  category: "all",
                  query: "",
                  page: 1,
                  selected: new Set(merged.map((r) => Number(r.itemId))),
                };
                renderMountedShell();
              },
            }),
          ]),
        ]);

        if (!merged.length) {
          supplySec.append(el("div", { className: "pq-ac-hint", text: "尚未設定回城補給或購買規則。點擊右上角「＋新增補給道具」從背包或全圖鑑快速挑選。" }));
        } else {
          const list = el("div", { className: "pq-ac-list" });
          for (const rule of merged) {
            const iid = Number(rule.itemId);
            const hasRs = Boolean(rule.restock);
            const hasTb = Boolean(rule.townBuy);
            const curBelow = Number(rule.townBuy?.below ?? rule.restock?.below ?? 20);
            const curQty = Number(rule.townBuy?.qty ?? rule.restock?.qty ?? 100);
            const shopBuyable = Boolean(state.catalogs?.itemSupplyMeta?.[String(iid)]?.s);

            list.append(el("div", { className: "pq-ac-item-row" }, [
              el("div", { className: "pq-ac-item-main" }, [
                el("span", { className: "pq-ac-item-name", text: itemNameOf(iid) }),
                hasRs ? el("span", { className: "pq-ac-pill is-accent", text: "倉補" }) : null,
                hasTb ? el("span", { className: "pq-ac-pill is-ok", text: "城買" }) : null,
              ]),
              el("div", { className: "pq-ac-item-acts" }, [
                el("span", { className: "pq-ac-hint", text: "少於" }),
                buildStepper(curBelow, {
                  min: 1, max: 30000, step: 10, ariaLabel: `${itemNameOf(iid)}觸發下限`,
                  onChange: (nv) => mutateDraft((cfg) => {
                    const nextQty = Math.max(nv, curQty);
                    if (hasRs) cfg.restock = M.upsertRestockRule(cfg.restock, iid, nv, nextQty);
                    if (hasTb) cfg.townBuy = M.upsertRestockRule(cfg.townBuy, iid, nv, nextQty);
                  }),
                }),
                el("span", { className: "pq-ac-hint", text: "補到" }),
                buildStepper(curQty, {
                  min: 1, max: 30000, step: 20, ariaLabel: `${itemNameOf(iid)}補貨目標`,
                  onChange: (nv) => mutateDraft((cfg) => {
                    const nextBelow = Math.min(curBelow, nv);
                    if (hasRs) cfg.restock = M.upsertRestockRule(cfg.restock, iid, nextBelow, nv);
                    if (hasTb) cfg.townBuy = M.upsertRestockRule(cfg.townBuy, iid, nextBelow, nv);
                  }),
                }),
                el("button", {
                  type: "button",
                  className: `pq-ac-btn is-sm${hasRs ? " is-active" : ""}`,
                  text: "倉補",
                  onClick: () => mutateDraft((cfg) => {
                    if (hasRs) cfg.restock = M.removeRestockRule(cfg.restock, iid);
                    else cfg.restock = M.upsertRestockRule(cfg.restock, iid, curBelow, curQty);
                  }),
                }),
                shopBuyable
                  ? el("button", {
                    type: "button",
                    className: `pq-ac-btn is-sm${hasTb ? " is-active" : ""}`,
                    text: "城買",
                    onClick: () => mutateDraft((cfg) => {
                      if (hasTb) cfg.townBuy = M.removeRestockRule(cfg.townBuy, iid);
                      else cfg.townBuy = M.upsertRestockRule(cfg.townBuy, iid, curBelow, curQty);
                    }),
                  })
                  : null,
                el("button", {
                  type: "button",
                  className: "pq-ac-btn is-sm is-danger",
                  text: "×",
                  onClick: () => mutateDraft((cfg) => {
                    cfg.restock = M.removeRestockRule(cfg.restock, iid);
                    cfg.townBuy = M.removeRestockRule(cfg.townBuy, iid);
                  }),
                }),
              ]),
            ]));
          }
          supplySec.append(list);
        }
        body.append(supplySec);

        // Instant autoBuy (wings, glass, gems, reserveZeny, budget)
        const ab = d.autoBuy || {};
        const instSec = el("div", { className: "pq-ac-subsec" }, [
          el("div", { className: "pq-ac-subsec-hd", text: "原地通用商店即買與預算" }),
          el("div", { className: "pq-ac-grid-2" }, [
            buildToggleSwitch("原地自動買翅膀（蒼蠅／蝴蝶）", Boolean(ab.wings), (v) => mutateDraft((cfg) => { cfg.autoBuy.wings = v; })),
            buildToggleSwitch("原地自動買放大鏡", Boolean(ab.glass), (v) => mutateDraft((cfg) => { cfg.autoBuy.glass = v; })),
            buildToggleSwitch("資金不足時停止掛機", Boolean(ab.stopOnShortage), (v) => mutateDraft((cfg) => { cfg.autoBuy.stopOnShortage = v; })),
            el("div", { className: "pq-ac-field-row" }, [
              el("span", { className: "pq-ac-lbl", text: "身上保留 Zeny" }),
              buildStepper(ab.reserveZeny || 0, { min: 0, max: 2000000000, step: 10000, unit: "z", ariaLabel: "保留Zeny", onChange: (nv) => mutateDraft((cfg) => { cfg.autoBuy.reserveZeny = nv; }) }),
            ]),
          ]),
        ]);

        // Gemstones quick rows
        const gemList = Array.isArray(ab.gems) ? ab.gems : [];
        for (const gDef of M.GEMSTONE_ITEMS) {
          const hit = gemList.find((g) => Number(g.itemId) === gDef.id);
          instSec.append(el("div", { className: "pq-ac-item-row" }, [
            el("div", { className: "pq-ac-item-main" }, [
              buildToggleSwitch(`自動買 ${itemNameOf(gDef.id)}`, Boolean(hit), (on) => mutateDraft((cfg) => {
                if (on) cfg.autoBuy.gems = M.upsertGemRule(cfg.autoBuy.gems, gDef.id, 20, 100);
                else cfg.autoBuy.gems = (cfg.autoBuy.gems || []).filter((x) => Number(x.itemId) !== gDef.id);
              })),
            ]),
            hit
              ? el("div", { className: "pq-ac-item-acts" }, [
                el("span", { className: "pq-ac-hint", text: "<" }),
                buildStepper(hit.below, {
                  min: 1, max: 30000, step: 5, ariaLabel: `${itemNameOf(gDef.id)}下限`,
                  onChange: (nv) => mutateDraft((cfg) => { cfg.autoBuy.gems = M.upsertGemRule(cfg.autoBuy.gems, gDef.id, nv, Math.max(nv, hit.upTo)); }),
                }),
                el("span", { className: "pq-ac-hint", text: "補至" }),
                buildStepper(hit.upTo, {
                  min: 1, max: 30000, step: 10, ariaLabel: `${itemNameOf(gDef.id)}目標`,
                  onChange: (nv) => mutateDraft((cfg) => { cfg.autoBuy.gems = M.upsertGemRule(cfg.autoBuy.gems, gDef.id, Math.min(hit.below, nv), nv); }),
                }),
              ])
              : null,
          ]));
        }
        body.append(instSec);
      },
    }));
  }

  // ── Tab 4: 掉落與清包 (Loot & Cleanup) ───────────────────────────────────
  function renderLootTab(host, d) {
    const sumHelpers = { mapName: mapNameOf, itemName: itemNameOf };

    const openLootPicker = (target, title, existingIds) => {
      state.itemPicker = {
        target,
        title,
        multi: true,
        source: "map",
        category: "all",
        query: "",
        page: 1,
        selected: new Set((existingIds || []).map(Number)),
      };
      renderMountedShell();
    };

    // 1. Pickup / Rare / Priority / Filter
    host.append(buildCollapsibleCard("pickup", {
      title: "撿取・必撿・優先・過濾",
      summary: summarizeCard("pickup", d, sumHelpers),
      badge: d.autoLoot === false ? "停用撿取" : "自動撿取",
      badgeTone: d.autoLoot === false ? "warn" : "ok",
      renderBody: (body) => {
        body.append(buildToggleSwitch("戰鬥後自動撿取掉落物", d.autoLoot !== false, (v) => mutateDraft((cfg) => { cfg.autoLoot = v; })));

        // Rare Pickup
        const rareIds = Array.isArray(d.rarePickup) ? d.rarePickup : [];
        body.append(el("div", { className: "pq-ac-subsec" }, [
          el("div", { className: "pq-ac-subsec-hd" }, [
            el("span", { text: `必撿清單（${rareIds.length} / ${M.GLOBAL_PICK_MAX}）` }),
            el("span", { className: "pq-ac-hint", text: "就算負重或丟棄規則也會優先撿取" }),
          ]),
          buildPaginatedItemList("rarePickup", rareIds, {
            emptyText: "尚未設定必撿道具。",
            addLabel: "＋挑選必撿道具",
            onOpenPicker: () => openLootPicker("rarePickup", "挑選必撿道具", rareIds),
            onRemove: (id) => mutateDraft((cfg) => { cfg.rarePickup = (cfg.rarePickup || []).filter((x) => Number(x) !== Number(id)); }),
            onClearAll: () => mutateDraft((cfg) => { cfg.rarePickup = []; }),
          }),
        ]));

        // Loot Priority
        const prioIds = Array.isArray(d.lootPriority?.items) ? d.lootPriority.items : [];
        body.append(el("div", { className: "pq-ac-subsec" }, [
          el("div", { className: "pq-ac-subsec-hd", text: `優先撿取（${prioIds.length} / ${M.GLOBAL_PICK_MAX}）` }),
          buildToggleSwitch("優先撿取稀有掉落（卡片／裝備）", Boolean(d.lootPriority?.rare), (v) => mutateDraft((cfg) => {
            const cur = { ...(cfg.lootPriority || {}), items: prioIds.slice() };
            if (v) cur.rare = true; else delete cur.rare;
            if (cur.rare || cur.items.length) cfg.lootPriority = cur; else delete cfg.lootPriority;
          })),
          buildPaginatedItemList("lootPriority", prioIds, {
            emptyText: "尚未指定優先撿取清單。",
            addLabel: "＋挑選優先撿",
            onOpenPicker: () => openLootPicker("lootPriority", "挑選優先撿取道具", prioIds),
            onRemove: (id) => mutateDraft((cfg) => {
              const next = (cfg.lootPriority?.items || []).filter((x) => Number(x) !== Number(id));
              if (next.length || cfg.lootPriority?.rare) cfg.lootPriority = { ...(cfg.lootPriority || {}), items: next };
              else delete cfg.lootPriority;
            }),
            onClearAll: () => mutateDraft((cfg) => {
              if (cfg.lootPriority?.rare) cfg.lootPriority = { rare: true, items: [] };
              else delete cfg.lootPriority;
            }),
          }),
        ]));

        // Loot Filter
        const lfMode = d.lootFilter?.mode || "none";
        const lfIds = Array.isArray(d.lootFilter?.items) ? d.lootFilter.items : [];
        body.append(el("div", { className: "pq-ac-subsec" }, [
          el("div", { className: "pq-ac-field-row" }, [
            el("span", { className: "pq-ac-lbl", text: "撿取過濾模式" }),
            el("div", { className: "pq-ac-seg" }, [
              ["none", "全部都撿"],
              ["except", "排除清單（不撿）"],
              ["only", "白名單（只撿）"],
            ].map(([mId, mLbl]) => el("button", {
              type: "button",
              className: `pq-ac-btn is-sm${lfMode === mId ? " is-active" : ""}`,
              text: mLbl,
              onClick: () => mutateDraft((cfg) => {
                if (mId === "none") delete cfg.lootFilter;
                else cfg.lootFilter = { ...(cfg.lootFilter || {}), mode: mId, items: lfIds.slice() };
              }),
            }))),
          ]),
          lfMode !== "none"
            ? buildPaginatedItemList("lootFilter", lfIds, {
              emptyText: lfMode === "only" ? "白名單為空：目前什麼都不會撿（必撿除外）。" : "排除清單為空。",
              addLabel: lfMode === "only" ? "＋挑選只撿道具" : "＋挑選不撿道具",
              onOpenPicker: () => openLootPicker("lootFilter", lfMode === "only" ? "挑選只撿道具" : "挑選不撿道具", lfIds),
              onRemove: (id) => mutateDraft((cfg) => {
                if (!cfg.lootFilter) return;
                cfg.lootFilter.items = (cfg.lootFilter.items || []).filter((x) => Number(x) !== Number(id));
              }),
              onClearAll: () => mutateDraft((cfg) => { if (cfg.lootFilter) cfg.lootFilter.items = []; }),
            })
            : null,
        ]));
      },
    }));

    // 2. Auto Storage (paginated + keep stepper, safe for 2,000+ items!)
    const sto = d.autoStorage || { enabled: false, abovePercent: 70, onReturn: false, items: [], keep: {} };
    const stoItems = Array.isArray(sto.items) ? sto.items : [];
    host.append(buildCollapsibleCard("autoStorage", {
      title: "自動存倉與保留量",
      summary: summarizeCard("autoStorage", d, sumHelpers),
      badge: `${stoItems.length} 項`,
      badgeTone: sto.enabled ? "accent" : "",
      renderBody: (body) => {
        body.append(el("div", { className: "pq-ac-grid-2" }, [
          buildToggleSwitch("負重達門檻自動回城存倉", Boolean(sto.enabled), (v) => mutateDraft((cfg) => { cfg.autoStorage.enabled = v; })),
          buildToggleSwitch("回城補給時順便存倉", Boolean(sto.onReturn), (v) => mutateDraft((cfg) => { cfg.autoStorage.onReturn = v; })),
        ]));
        body.append(buildSliderField("負重自動存倉門檻", sto.abovePercent ?? 70, {
          min: 10, max: 89, presets: [45, 60, 70, 80, 88],
          onChange: (nv, { live }) => mutateDraft((cfg) => { cfg.autoStorage.abovePercent = nv; }, { rerender: !live }),
        }));
        if (stoItems.length >= 200) {
          body.append(el("div", { className: "pq-ac-notice is-warn", text: `提示：存倉清單已達 ${stoItems.length} 項，建議只保留常刷地圖的掉落物以保持遊戲載入流暢（已自動啟用分頁顯示）。` }));
        }
        body.append(buildPaginatedItemList("autoStorage", stoItems, {
          emptyText: "尚未設定自動存倉道具。",
          addLabel: "＋挑選存倉道具",
          onOpenPicker: () => openLootPicker("autoStorage", "挑選自動存倉道具", stoItems),
          renderExtra: (id) => buildStepper(Number(sto.keep?.[id] ?? sto.keep?.[String(id)] ?? 0), {
            min: 0, max: 30000, step: 1, unit: "留", ariaLabel: `${itemNameOf(id)}身上保留量`,
            onChange: (nv) => mutateDraft((cfg) => {
              const nk = M.setStorageKeep(cfg.autoStorage.keep, id, nv);
              if (nk) cfg.autoStorage.keep = nk; else delete cfg.autoStorage.keep;
            }),
          }),
          onRemove: (id) => mutateDraft((cfg) => {
            cfg.autoStorage.items = (cfg.autoStorage.items || []).filter((x) => Number(x) !== Number(id));
            const nk = M.setStorageKeep(cfg.autoStorage.keep, id, 0);
            if (nk) cfg.autoStorage.keep = nk; else delete cfg.autoStorage.keep;
          }),
          onClearAll: () => mutateDraft((cfg) => {
            cfg.autoStorage.items = [];
            delete cfg.autoStorage.keep;
          }),
        }));
      },
    }));

    // 3. Auto Sell
    const sellIds = Array.isArray(d.autoSell) ? d.autoSell : [];
    host.append(buildCollapsibleCard("autoSell", {
      title: "回城賣出清單",
      summary: summarizeCard("autoSell", d, sumHelpers),
      badge: `${sellIds.length} 項`,
      renderBody: (body) => {
        body.append(buildPaginatedItemList("autoSell", sellIds, {
          emptyText: "尚未設定回城賣出道具。",
          addLabel: "＋挑選回城賣道具",
          onOpenPicker: () => openLootPicker("autoSell", "挑選回城賣出道具", sellIds),
          onRemove: (id) => mutateDraft((cfg) => { cfg.autoSell = (cfg.autoSell || []).filter((x) => Number(x) !== Number(id)); }),
          onClearAll: () => mutateDraft((cfg) => { cfg.autoSell = []; }),
        }));
      },
    }));

    // 4. Auto Discard
    const discIds = Array.isArray(d.autoDiscard) ? d.autoDiscard : [];
    const discWarns = M.findDiscardWarnings(discIds, state.catalogs?.dropCatalog);
    host.append(buildCollapsibleCard("autoDiscard", {
      title: "丟棄清單（撿到直接丟掉）",
      summary: summarizeCard("autoDiscard", d, sumHelpers),
      badge: `${discIds.length} / ${M.GLOBAL_LOOT_MAX}`,
      badgeTone: discWarns.length ? "danger" : "",
      renderBody: (body) => {
        if (discWarns.length) {
          body.append(el("div", {
            className: "pq-ac-notice is-error",
            text: `⚠ 注意：丟棄清單包含卡片或有洞裝備：${discWarns.slice(0, 5).map(itemNameOf).join("、")}${discWarns.length > 5 ? ` 等 ${discWarns.length} 項` : ""}`,
          }));
        }
        body.append(buildPaginatedItemList("autoDiscard", discIds, {
          emptyText: "尚未設定自動丟棄道具。",
          addLabel: "＋挑選丟棄道具",
          onOpenPicker: () => openLootPicker("autoDiscard", "挑選丟棄清單道具", discIds),
          onRemove: (id) => mutateDraft((cfg) => {
            const next = (cfg.autoDiscard || []).filter((x) => Number(x) !== Number(id));
            if (next.length) cfg.autoDiscard = next; else delete cfg.autoDiscard;
          }),
          onClearAll: () => mutateDraft((cfg) => { delete cfg.autoDiscard; }),
        }));
      },
    }));

    // 5. Weight / Repair / Identify
    host.append(buildCollapsibleCard("bagMisc", {
      title: "負重門檻・修裝・鑑定",
      summary: summarizeCard("bagMisc", d, sumHelpers),
      renderBody: (body) => {
        body.append(buildSliderField("回城賣出／購買觸發負重門檻", d.supplyWeightPercent ?? 50, {
          min: 10, max: 89, presets: [45, 50, 65, 75, 85],
          onChange: (nv, { live }) => mutateDraft((cfg) => { cfg.supplyWeightPercent = nv; }, { rerender: !live }),
        }));
        body.append(el("div", { className: "pq-ac-grid-2" }, [
          buildToggleSwitch("回城自動修理損壞裝備", Boolean(d.autoRepair), (v) => mutateDraft((cfg) => { cfg.autoRepair = v; })),
          buildToggleSwitch("自動鑑定未鑑定裝備", Boolean(d.autoIdentify), (v) => mutateDraft((cfg) => { cfg.autoIdentify = v; })),
        ]));
      },
    }));
  }

  // ── Phase 2 & 3 Preview Tabs (Summary + 1-Click Native Jump) ─────────────
  function renderPhasePlaceholderTab(host, tabId, d) {
    const sumHelpers = { mapName: mapNameOf, itemName: itemNameOf };
    const cards = SEARCH_CARDS.filter((c) => c.tab === tabId);
    const tabDef = TABS.find((t) => t.id === tabId);
    host.append(el("div", { className: "pq-ac-phase-placeholder" }, [
      el("div", { className: "pq-ac-lbl", text: `「${tabDef?.label}」強化編輯抽屜預計於 Phase ${tabDef?.phase} 上線` }),
      el("div", { className: "pq-ac-hint", text: "下方可先檢視此分類目前的設定摘要；若現在需要修改，點右側按鈕即可一鍵切到原版該分頁編輯，隨時可切回強化介面。" }),
      el("div", { className: "pq-ac-item-acts" }, [
        el("button", {
          type: "button",
          className: "pq-ac-btn is-primary",
          text: `暫切原版編輯「${tabDef?.label}」`,
          onClick: () => switchToNativeSection(tabDef?.nativeTab || ""),
        }),
      ]),
    ]));

    for (const c of cards) {
      host.append(el("div", { className: "pq-ac-card", dataset: { pqAcCard: c.id } }, [
        el("div", { className: "pq-ac-card-head" }, [
          el("div", { className: "pq-ac-card-hl" }, [
            el("span", { className: "pq-ac-card-title", text: c.title }),
            el("span", { className: "pq-ac-card-summary", text: summarizeCard(c.id, d, sumHelpers) }),
          ]),
          el("button", {
            type: "button",
            className: "pq-ac-btn is-sm",
            text: "開原版修改",
            onClick: () => switchToNativeSection(tabDef?.nativeTab || ""),
          }),
        ]),
      ]));
    }
  }

  // ── Drawers / Modals (Map Picker, Visual Item Picker, Diff Preview) ──────
  function renderModalsInto(shell) {
    // 1. Map Picker Drawer
    if (state.mapPicker) {
      const mp = state.mapPicker;
      const entries = filterMapEntries(state.catalogs, mp.query, { mvpOnly: mp.mvpOnly });
      const bd = el("div", {
        className: "pq-ac-modal-bd",
        onClick: (e) => { if (e.target === bd) { state.mapPicker = null; renderMountedShell(); } },
      });
      const searchIn = el("input", {
        type: "search",
        className: "pq-ac-search-in",
        placeholder: "搜尋地圖名稱、代碼、怪物名稱或掉落物（如：古城、巴風特、鋁）…",
        value: mp.query,
        dataset: { pqAcFocus: "map-picker-q" },
      });
      searchIn.addEventListener("input", () => {
        mp.query = searchIn.value;
        renderMountedShell({ preserveFocusKey: "map-picker-q" });
      });
      const body = el("div", { className: "pq-ac-modal-body" });
      if (!entries.length) {
        body.append(el("div", { className: "pq-ac-hint", text: "找不到符合條件的地圖。" }));
      } else {
        for (const m of entries.slice(0, 80)) {
          body.append(el("button", {
            type: "button",
            className: `pq-ac-pick-row${mp.mode === "lockMap" && state.draft?.lockMap === m.id ? " is-selected" : ""}`,
            onClick: () => {
              if (mp.mode === "lockMap") {
                mutateDraft((cfg) => { cfg.lockMap = m.id; });
                state.mapPicker = null;
                renderMountedShell();
              } else {
                mutateDraft((cfg) => {
                  if (!cfg.mapRotation) cfg.mapRotation = { enabled: true, maps: [], bossWait: true, bossWaitMin: 10, stayForMvp: false, stayForMvpMin: 10, leaveAfterMvp: false, skipMvpDown: false };
                  cfg.mapRotation.maps = [...(cfg.mapRotation.maps || []), { mapId: m.id, minutes: 30 }];
                });
                state.mapPicker = null;
                renderMountedShell();
              }
            },
          }, [
            el("div", { className: "pq-ac-pick-info" }, [
              el("span", { className: "pq-ac-pick-name", text: m.name }),
              el("span", {
                className: "pq-ac-pick-meta",
                text: `${m.id}${m.minLv ? ` · Lv.${m.minLv}–${m.maxLv}` : ""}${m.monPreview ? ` · ${m.monPreview}` : ""}`,
              }),
            ]),
            m.hasMvp ? el("span", { className: "pq-ac-pill is-warn", text: "MVP" }) : null,
            m.dropMatch ? el("span", { className: "pq-ac-pill is-ok", text: "掉落吻合" }) : null,
          ]));
        }
        if (entries.length > 80) {
          body.append(el("div", { className: "pq-ac-hint", text: `僅顯示前 80 張地圖（共 ${entries.length} 張），請輸入關鍵字進一步縮小範圍。` }));
        }
      }
      const modal = el("div", { className: "pq-ac-modal", role: "dialog", "aria-label": "圖鑑選圖" }, [
        el("div", { className: "pq-ac-modal-hd" }, [
          el("strong", { text: mp.mode === "lockMap" ? "選擇固定掛機地圖" : "新增輪替地圖" }),
          el("button", { type: "button", className: "pq-ac-btn is-sm", text: "關閉 ×", onClick: () => { state.mapPicker = null; renderMountedShell(); } }),
        ]),
        el("div", { className: "pq-ac-modal-tools" }, [
          searchIn,
          el("div", { className: "pq-ac-item-acts" }, [
            el("button", {
              type: "button",
              className: `pq-ac-btn is-sm${mp.mvpOnly ? " is-active" : ""}`,
              text: "只看有 MVP 的地圖",
              onClick: () => { mp.mvpOnly = !mp.mvpOnly; renderMountedShell(); },
            }),
            el("span", { className: "pq-ac-hint", text: `符合 ${entries.length} 張` }),
          ]),
        ]),
        body,
      ]);
      bd.append(modal);
      shell.append(bd);
    }

    // 2. Visual Item Picker Drawer
    if (state.itemPicker) {
      const ip = state.itemPicker;
      const items = filterPickerItems(state.catalogs, currentSnapshot(), state.draft, {
        source: ip.source,
        query: ip.query,
        category: ip.category,
      });
      const paged = paginateList(items, { page: ip.page, pageSize: 50, nameOf: (x) => x.name });
      ip.page = paged.page;

      const bd = el("div", {
        className: "pq-ac-modal-bd",
        onClick: (e) => { if (e.target === bd) { state.itemPicker = null; renderMountedShell(); } },
      });
      const searchIn = el("input", {
        type: "search",
        className: "pq-ac-search-in",
        placeholder: "搜尋道具名稱或 ID…",
        value: ip.query,
        dataset: { pqAcFocus: "item-picker-q" },
      });
      searchIn.addEventListener("input", () => {
        ip.query = searchIn.value;
        ip.page = 1;
        renderMountedShell({ preserveFocusKey: "item-picker-q" });
      });

      const body = el("div", { className: "pq-ac-modal-body" });
      if (!paged.slice.length) {
        body.append(el("div", { className: "pq-ac-hint", text: ip.source === "map" ? "目前掛機地圖沒有符合的掉落物，可切到「身上背包」或「全圖鑑」。" : "找不到符合條件的道具。" }));
      } else {
        for (const it of paged.slice) {
          const checked = ip.selected.has(it.id);
          const cb = el("input", { type: "checkbox", checked });
          const toggle = () => {
            if (ip.selected.has(it.id)) ip.selected.delete(it.id);
            else ip.selected.add(it.id);
            renderMountedShell();
          };
          cb.addEventListener("click", (e) => { e.stopPropagation(); toggle(); });
          body.append(el("div", {
            className: `pq-ac-pick-row${checked ? " is-selected" : ""}`,
            onClick: toggle,
          }, [
            cb,
            el("div", { className: "pq-ac-pick-info" }, [
              el("span", { className: "pq-ac-pick-name", text: it.name }),
              el("span", { className: "pq-ac-pick-meta", text: `#${it.id} · 重 ${it.weight}${it.sell ? ` · 賣 ${it.sell}z` : ""}${it.shopBuyable ? " · 商店有售" : ""}` }),
            ]),
            it.shopBuyable ? el("span", { className: "pq-ac-pill is-ok", text: "商店" }) : null,
          ]));
        }
      }

      const applyPickerSelection = () => {
        const picked = [...ip.selected];
        mutateDraft((cfg) => {
          if (ip.target === "hpPotion" || ip.target === "spPotion" || ip.target === "buffPotion") {
            cfg[ip.target].items = picked.slice(0, 20);
            if (picked.length) cfg[ip.target].enabled = true;
          } else if (ip.target === "supply") {
            const pickSet = new Set(picked);
            cfg.restock = (cfg.restock || []).filter((r) => pickSet.has(Number(r.itemId)));
            cfg.townBuy = (cfg.townBuy || []).filter((r) => pickSet.has(Number(r.itemId)));
            for (const id of picked) {
              const hasRs = (cfg.restock || []).some((r) => Number(r.itemId) === id);
              const hasTb = (cfg.townBuy || []).some((r) => Number(r.itemId) === id);
              if (!hasRs && !hasTb) {
                const shopBuyable = Boolean(state.catalogs?.itemSupplyMeta?.[String(id)]?.s);
                const defQty = M.defaultSupplyQtyForItem ? M.defaultSupplyQtyForItem(id, state.catalogs?.itemSupplyMeta?.[String(id)]) : { below: 20, qty: 100 };
                if (shopBuyable) cfg.townBuy = M.upsertRestockRule(cfg.townBuy, id, defQty.below, defQty.qty);
                else cfg.restock = M.upsertRestockRule(cfg.restock, id, defQty.below, defQty.qty);
              }
            }
          } else if (ip.target === "autoStorage") {
            cfg.autoStorage.items = picked;
            if (picked.length) cfg.autoStorage.enabled = true;
            const pSet = new Set(picked);
            cfg.autoSell = (cfg.autoSell || []).filter((x) => !pSet.has(Number(x)));
          } else if (ip.target === "autoSell") {
            cfg.autoSell = picked;
            const pSet = new Set(picked);
            cfg.autoStorage.items = (cfg.autoStorage.items || []).filter((x) => !pSet.has(Number(x)));
          } else if (ip.target === "rarePickup") {
            cfg.rarePickup = picked.slice(0, M.GLOBAL_PICK_MAX);
          } else if (ip.target === "lootPriority") {
            const sliced = picked.slice(0, M.GLOBAL_PICK_MAX);
            if (sliced.length || cfg.lootPriority?.rare) cfg.lootPriority = { ...(cfg.lootPriority || {}), items: sliced };
            else delete cfg.lootPriority;
          } else if (ip.target === "lootFilter") {
            if (!cfg.lootFilter) cfg.lootFilter = { mode: "except", items: [] };
            cfg.lootFilter.items = picked.slice(0, M.GLOBAL_LOOT_MAX);
          } else if (ip.target === "autoDiscard") {
            const sliced = picked.slice(0, M.GLOBAL_LOOT_MAX);
            if (sliced.length) cfg.autoDiscard = sliced; else delete cfg.autoDiscard;
          }
        });
        state.itemPicker = null;
        renderMountedShell();
      };

      const isPotionTarget = ip.target === "hpPotion" || ip.target === "spPotion" || ip.target === "buffPotion";
      const modal = el("div", { className: "pq-ac-modal", role: "dialog", "aria-label": ip.title }, [
        el("div", { className: "pq-ac-modal-hd" }, [
          el("strong", { text: ip.title }),
          el("button", { type: "button", className: "pq-ac-btn is-sm", text: "關閉 ×", onClick: () => { state.itemPicker = null; renderMountedShell(); } }),
        ]),
        el("div", { className: "pq-ac-modal-tools" }, [
          el("div", { className: "pq-ac-seg" }, [
            ["map", "本圖掉落"],
            ["bag", "身上背包"],
            ["all", "全圖鑑"],
          ].map(([sId, sLbl]) => el("button", {
            type: "button",
            className: `pq-ac-btn is-sm${ip.source === sId ? " is-active" : ""}`,
            text: sLbl,
            onClick: () => { ip.source = sId; ip.page = 1; renderMountedShell(); },
          }))),
          !isPotionTarget
            ? el("div", { className: "pq-ac-seg" }, [
              ["all", "全部"],
              ["card", "卡片"],
              ["equipment", "裝備"],
              ["consumable", "消耗品"],
              ["material", "材料"],
              ["ammo", "箭矢"],
              ["etc", "其他"],
            ].map(([cId, cLbl]) => el("button", {
              type: "button",
              className: `pq-ac-chip${ip.category === cId ? " is-active" : ""}`,
              text: cLbl,
              onClick: () => { ip.category = cId; ip.page = 1; renderMountedShell(); },
            })))
            : null,
          searchIn,
        ]),
        body,
        el("div", { className: "pq-ac-modal-ft" }, [
          el("div", { className: "pq-ac-item-acts" }, [
            el("span", { className: "pq-ac-hint", text: `已勾選 ${ip.selected.size} 項（共 ${paged.filteredTotal} 項）` }),
            paged.totalPages > 1
              ? el("button", {
                type: "button", className: "pq-ac-btn is-sm", text: "◀", disabled: paged.page <= 1,
                onClick: () => { ip.page = Math.max(1, paged.page - 1); renderMountedShell(); },
              })
              : null,
            paged.totalPages > 1
              ? el("span", { className: "pq-ac-hint", text: `${paged.page}/${paged.totalPages}` })
              : null,
            paged.totalPages > 1
              ? el("button", {
                type: "button", className: "pq-ac-btn is-sm", text: "▶", disabled: paged.page >= paged.totalPages,
                onClick: () => { ip.page = Math.min(paged.totalPages, paged.page + 1); renderMountedShell(); },
              })
              : null,
          ]),
          el("div", { className: "pq-ac-item-acts" }, [
            el("button", { type: "button", className: "pq-ac-btn is-sm", text: "取消", onClick: () => { state.itemPicker = null; renderMountedShell(); } }),
            el("button", { type: "button", className: "pq-ac-btn is-sm is-primary", text: `套用勾選 (${ip.selected.size})`, onClick: applyPickerSelection }),
          ]),
        ]),
      ]);
      bd.append(modal);
      shell.append(bd);
    }

    // 3. Diff Preview Modal
    if (state.diffModalOpen && state.baseConfig && state.draft) {
      const diff = M.diffConfigPaths(state.baseConfig, state.draft);
      const lines = M.describeConfigDiff
        ? M.describeConfigDiff(state.baseConfig, state.draft, {
          mapName: mapNameOf,
          itemName: itemNameOf,
          monsterName: monsterNameOf,
          skillName: skillNameOf,
        })
        : diff.paths;
      const bd = el("div", {
        className: "pq-ac-modal-bd",
        onClick: (e) => { if (e.target === bd) { state.diffModalOpen = false; renderMountedShell(); } },
      });
      const body = el("div", { className: "pq-ac-modal-body" });
      if (!lines.length) {
        body.append(el("div", { className: "pq-ac-hint", text: "目前沒有任何變更。" }));
      } else {
        for (const ln of lines) {
          body.append(el("div", { className: "pq-ac-item-row", text: typeof ln === "string" ? ln : (ln.label || ln.text || JSON.stringify(ln)) }));
        }
      }
      const modal = el("div", { className: "pq-ac-modal", role: "dialog", "aria-label": "變更差異預覽" }, [
        el("div", { className: "pq-ac-modal-hd" }, [
          el("strong", { text: `尚未套用的變更（${diff.dirtyCount} 項）` }),
          el("button", { type: "button", className: "pq-ac-btn is-sm", text: "關閉 ×", onClick: () => { state.diffModalOpen = false; renderMountedShell(); } }),
        ]),
        body,
        el("div", { className: "pq-ac-modal-ft" }, [
          el("button", { type: "button", className: "pq-ac-btn is-sm is-danger", text: "還原全部修改", onClick: () => { state.diffModalOpen = false; revertDraft(); } }),
          el("button", { type: "button", className: "pq-ac-btn is-sm is-primary", text: "立即套用設定", disabled: state.saving || !diff.dirtyCount, onClick: () => void applyDraftChanges() }),
        ]),
      ]);
      bd.append(modal);
      shell.append(bd);
    }
  }

  // ── Sticky Save Bar Update (fast path for live slider drag!) ─────────────
  function updateSaveBarInPlace() {
    const bar = state.mountedShell?.querySelector('[data-pq-ac-savebar="1"]');
    if (!bar || !state.baseConfig || !state.draft) return;
    const diff = M.diffConfigPaths(state.baseConfig, state.draft);
    bar.classList.toggle("is-dirty", diff.dirtyCount > 0);
    const lbl = bar.querySelector('[data-pq-ac-dirty-lbl="1"]');
    if (lbl) {
      lbl.textContent = diff.dirtyCount > 0 ? `尚未套用 ${diff.dirtyCount} 項變更` : "✓ 設定已同步（Ctrl+S 可快速套用）";
    }
    const applyBtn = bar.querySelector('[data-pq-ac-apply="1"]');
    if (applyBtn) applyBtn.disabled = state.saving || diff.dirtyCount === 0;
    const revertBtn = bar.querySelector('[data-pq-ac-revert="1"]');
    if (revertBtn) revertBtn.disabled = state.saving || diff.dirtyCount === 0;
  }

  // ── Main Shell Renderer ──────────────────────────────────────────────────
  function renderShell(shell) {
    shell.replaceChildren();
    shell.classList.toggle("is-native-mode", state.useNativeView);

    if (state.useNativeView) {
      shell.append(el("div", { className: "pq-ac-restore-bar" }, [
        el("span", { text: "目前已切回遊戲原版掛機設定介面" }),
        el("button", {
          type: "button",
          className: "pq-ac-btn is-sm is-primary",
          text: "切回強化掛機設定",
          onClick: () => {
            state.useNativeView = false;
            writeLs(LS_USE_NATIVE, "0");
            syncNativeVisibility();
            void fetchCharacterSnapshot(currentEditCharId(), { forceDraft: !isDirty() });
            renderMountedShell();
          },
        }),
      ]));
      return;
    }

    const snap = currentSnapshot();
    const d = state.draft;
    const diff = state.baseConfig && d ? M.diffConfigPaths(state.baseConfig, d) : { dirtyCount: 0, changedSections: [] };

    // 1. Header + Cross-Char Selector + Global Search
    const headL = el("div", { className: "pq-ac-head-l" }, [
      el("strong", { className: "pq-ac-title", text: "掛機設定" }),
    ]);
    if (state.characters.length > 1) {
      const charSel = el("select", { className: "pq-ac-char-sel", "aria-label": "選擇要編輯的角色" });
      for (const ch of state.characters) {
        const cid = String(ch.id);
        const opt = el("option", {
          value: cid,
          text: `${ch.name}${cid === state.activeCharId ? "（目前角色）" : ch.running ? "（掛機中）" : ""}`,
        });
        if (cid === currentEditCharId()) opt.selected = true;
        charSel.append(opt);
      }
      charSel.addEventListener("change", () => {
        if (isDirty() && !window.confirm("目前角色尚有未套用的修改，切換角色將捨棄草稿，確定繼續？")) {
          charSel.value = currentEditCharId();
          return;
        }
        state.editCharId = charSel.value;
        state.baseConfig = null;
        state.draft = null;
        state.notice = null;
        void fetchCharacterSnapshot(state.editCharId, { forceDraft: true });
        renderMountedShell();
      });
      headL.append(charSel);
    } else if (snap?.character?.name) {
      headL.append(el("span", { className: "pq-ac-pill is-accent", text: snap.character.name }));
    }
    if (state.editCharId && state.activeCharId && state.editCharId !== state.activeCharId) {
      headL.append(el("span", { className: "pq-ac-pill is-warn", text: "遠端編輯他角" }));
    }

    const headR = el("div", { className: "pq-ac-head-r" }, [
      el("button", {
        type: "button",
        className: `pq-ac-btn is-sm${state.showNativeCheckup ? " is-active" : ""}`,
        text: "設定健檢",
        title: "展開或收合遊戲原生的設定健檢與回報卡住工具",
        onClick: triggerNativeCheckup,
      }),
      el("button", {
        type: "button",
        className: "pq-ac-btn is-sm",
        text: "↻ 重整",
        disabled: state.loadingChar || state.saving,
        onClick: () => void fetchCharacterSnapshot(currentEditCharId(), { forceDraft: !isDirty() }),
      }),
      el("button", {
        type: "button",
        className: "pq-ac-btn is-sm",
        text: "原版介面",
        onClick: () => switchToNativeSection(),
      }),
    ]);

    const searchIn = el("input", {
      type: "search",
      className: "pq-ac-search-in",
      placeholder: "全域搜尋設定（例如：存倉、喝水、輪替、逃生、lockMap、autoStorage）…",
      value: state.searchQuery,
      dataset: { pqAcFocus: "global-search" },
    });
    searchIn.addEventListener("input", () => {
      state.searchQuery = searchIn.value;
      renderMountedShell({ preserveFocusKey: "global-search" });
    });
    const searchWrap = el("div", { className: "pq-ac-search-wrap" }, [
      searchIn,
      state.searchQuery
        ? el("button", {
          type: "button",
          className: "pq-ac-search-clr",
          text: "×",
          "aria-label": "清除搜尋",
          onClick: () => { state.searchQuery = ""; renderMountedShell({ preserveFocusKey: "global-search" }); },
        })
        : null,
    ]);

    const header = el("header", { className: "pq-ac-header" }, [
      el("div", { className: "pq-ac-head-top" }, [headL, headR]),
      searchWrap,
    ]);

    if (state.searchQuery.trim()) {
      const hits = searchConfigCards(state.searchQuery);
      const resBox = el("div", { className: "pq-ac-search-results" });
      if (!hits.length) {
        resBox.append(el("div", { className: "pq-ac-hint", text: `找不到包含「${state.searchQuery}」的設定區塊。` }));
      } else {
        for (const h of hits) {
          const tabDef = TABS.find((t) => t.id === h.tab);
          resBox.append(el("button", {
            type: "button",
            className: "pq-ac-search-hit",
            onClick: () => jumpToCard(h.id),
          }, [
            el("span", { text: `${tabDef?.label || ""} › ${h.title}` }),
            el("span", { className: "pq-ac-search-hit-sub", text: d ? summarizeCard(h.id, d, { mapName: mapNameOf, itemName: itemNameOf }) : "" }),
          ]));
        }
      }
      header.append(resBox);
    }
    shell.append(header);

    if (state.notice?.text) {
      shell.append(el("div", { className: `pq-ac-notice is-${state.notice.tone || "ok"}`, text: state.notice.text }));
    }

    if (!d) {
      shell.append(el("div", { className: "pq-ac-notice", text: state.loadingChar ? "正在讀取角色掛機設定…" : "尚未取得角色掛機設定，請稍候或按右上角「重整」。" }));
      return;
    }

    // 2. Navigation Tabs + Main Content
    const nav = el("nav", { className: "pq-ac-nav", "aria-label": "強化掛機設定分頁" });
    const tabSectionCounts = {
      overview: (d.lockMap ? 1 : 0) + (d.mapRotation?.enabled ? 1 : 0),
      monsters: (d.monsterRules?.length || 0) + (d.mapOverrides?.length || 0),
      survival: (d.restock?.length || 0) + (d.townBuy?.length || 0) + (d.hpPotion?.enabled ? 1 : 0) + (d.spPotion?.enabled ? 1 : 0),
      loot: (d.autoStorage?.items?.length || 0) + (d.autoSell?.length || 0) + (d.rarePickup?.length || 0),
      skills: (d.skills?.length || 0) + (d.equipRules?.length || 0),
      advanced: (d.macros?.length || 0) + (d.profileSwitch?.length || 0),
    };

    for (const tab of TABS) {
      const cnt = tabSectionCounts[tab.id] || 0;
      nav.append(el("button", {
        type: "button",
        className: `pq-ac-tab${state.activeTab === tab.id ? " is-active" : ""}`,
        "aria-current": state.activeTab === tab.id ? "page" : undefined,
        onClick: () => {
          state.activeTab = tab.id;
          writeLs(LS_ACTIVE_TAB, tab.id);
          renderMountedShell();
        },
      }, [
        el("span", { text: tab.label }),
        cnt > 0 ? el("span", { className: "pq-ac-tab-badge", text: String(cnt) }) : null,
      ]));
    }

    const content = el("main", { className: "pq-ac-content" });
    if (state.activeTab === "overview") renderOverviewTab(content, d, snap);
    else if (state.activeTab === "survival") renderSurvivalTab(content, d);
    else if (state.activeTab === "loot") renderLootTab(content, d);
    else renderPhasePlaceholderTab(content, state.activeTab, d);

    shell.append(el("div", { className: "pq-ac-body" }, [nav, content]));

    // 3. Sticky Bottom Save Bar
    const numericProfiles = M.listNumericProfiles(snap?.profiles || []);
    const syncOpts = [
      ["none", "僅套用到目前設定"],
      ["active", "同步到目前使用中的配置檔"],
      ...(numericProfiles.length ? [["numeric", `同步到全部 01–10 配置檔（${numericProfiles.length} 組）`]] : []),
    ];
    const saveBar = el("div", {
      className: `pq-ac-savebar${diff.dirtyCount > 0 ? " is-dirty" : ""}`,
      dataset: { pqAcSavebar: "1" },
    }, [
      el("div", { className: "pq-ac-savebar-l" }, [
        el("span", {
          className: diff.dirtyCount > 0 ? "pq-ac-pill is-warn" : "pq-ac-pill is-ok",
          dataset: { pqAcDirtyLbl: "1" },
          text: diff.dirtyCount > 0 ? `尚未套用 ${diff.dirtyCount} 項變更` : "✓ 設定已同步（Ctrl+S 可快速套用）",
        }),
        diff.dirtyCount > 0
          ? el("button", {
            type: "button",
            className: "pq-ac-btn is-sm",
            text: "檢視差異",
            onClick: () => { state.diffModalOpen = true; renderMountedShell(); },
          })
          : null,
      ]),
      el("div", { className: "pq-ac-savebar-r" }, [
        buildSelect(state.syncMode, syncOpts, (v) => { state.syncMode = v; renderMountedShell(); }, { ariaLabel: "配置檔同步方式", disabled: state.saving }),
        el("button", {
          type: "button",
          className: "pq-ac-btn is-sm",
          text: "還原修改",
          disabled: state.saving || diff.dirtyCount === 0,
          dataset: { pqAcRevert: "1" },
          onClick: revertDraft,
        }),
        el("button", {
          type: "button",
          className: "pq-ac-btn is-sm is-primary",
          text: state.saving ? "套用中…" : "套用設定",
          disabled: state.saving || diff.dirtyCount === 0,
          dataset: { pqAcApply: "1" },
          onClick: () => void applyDraftChanges(),
        }),
      ]),
    ]);
    shell.append(saveBar);

    // 4. Drawers / Modals
    renderModalsInto(shell);
  }

  function syncNativeVisibility() {
    if (!state.mountedContainer?.isConnected) return;
    for (const ch of state.mountedContainer.children) {
      if (ch.hasAttribute?.("data-pq-ac-shell")) continue;
      if (ch === state.nativeHsEl && !state.useNativeView && state.showNativeCheckup) {
        ch.classList.remove("pq-ac-native-hidden");
        ch.classList.add("pq-ac-native-hs-visible");
      } else {
        ch.classList.remove("pq-ac-native-hs-visible");
        ch.classList.toggle("pq-ac-native-hidden", !state.useNativeView);
      }
    }
  }

  function renderMountedShell({ preserveFocusKey = "" } = {}) {
    if (state.enhancing || !state.mountedShell?.isConnected) return;
    const active = document.activeElement;
    const focusKey = preserveFocusKey || active?.dataset?.pqAcFocus || "";
    const selStart = active && typeof active.selectionStart === "number" ? active.selectionStart : null;
    const selEnd = active && typeof active.selectionEnd === "number" ? active.selectionEnd : null;

    state.enhancing = true;
    try {
      renderShell(state.mountedShell);
      if (focusKey) {
        const nextFocus = state.mountedShell.querySelector(`[data-pq-ac-focus="${focusKey}"]`);
        if (nextFocus && typeof nextFocus.focus === "function") {
          nextFocus.focus({ preventScroll: true });
          if (selStart != null && typeof nextFocus.setSelectionRange === "function") {
            try { nextFocus.setSelectionRange(selStart, selEnd ?? selStart); } catch {}
          }
        }
      }
    } finally {
      if (state.observer) state.observer.takeRecords();
      state.enhancing = false;
    }
  }

  function mountIfPresentSync() {
    if (state.enhancing) return;
    const found = findAutoConfigPageRoot(document);
    if (found) {
      const { container, nativeHsEl } = found;
      state.nativeHsEl = nativeHsEl || null;
      if (state.mountedContainer !== container || !state.mountedShell?.isConnected) {
        state.enhancing = true;
        try {
          const old = container.querySelector(":scope > [data-pq-ac-shell]");
          if (old) old.remove();
          const shell = document.createElement("div");
          shell.className = "pq-ac-shell";
          shell.dataset.pqAcShell = "1";
          container.prepend(shell);
          state.mountedContainer = container;
          state.mountedShell = shell;
          syncNativeVisibility();
          renderShell(shell);
        } finally {
          if (state.observer) state.observer.takeRecords();
          state.enhancing = false;
        }
        void ensureCatalogs();
        void fetchCharactersList().then(() => {
          if (!state.draft) return fetchCharacterSnapshot(currentEditCharId(), { forceDraft: true });
          renderMountedShell();
        });
      } else {
        syncNativeVisibility();
      }
    } else if (state.mountedContainer && !state.mountedContainer.isConnected) {
      state.mountedContainer = null;
      state.mountedShell = null;
      state.nativeHsEl = null;
    }
  }

  // Keyboard shortcut Ctrl+S / Cmd+S to apply draft when enhanced AutoConfig is mounted
  window.addEventListener("keydown", (e) => {
    if (!state.mountedShell?.isConnected || state.useNativeView) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && String(e.key || "").toLowerCase() === "s") {
      e.preventDefault();
      if (isDirty() && !state.saving) void applyDraftChanges();
    }
  });

  // Listen to SSE snapshots & character list from logs-stream.js
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || msg.source !== "ro-vault-log-stream") return;
    if (msg.type === "characters" && Array.isArray(msg.characters)) {
      state.characters = msg.characters.filter((c) => c && c.id != null && !c.frozen && c.deleteAfterMs == null);
      if (state.mountedShell?.isConnected && !state.useNativeView) renderMountedShell();
      return;
    }
    if (msg.type === "snapshot" && msg.snapshot && typeof msg.snapshot === "object") {
      const incomingId = msg.characterId ?? msg.snapshot.character?.id ?? null;
      if (incomingId == null) return;
      const cid = String(incomingId);
      const charSwitched = Boolean(state.activeCharId && state.activeCharId !== cid);
      state.activeCharId = cid;
      if (!state.editCharId || charSwitched) state.editCharId = cid;

      const prev = state.snapshotByChar.get(cid);
      let nextSnap = msg.snapshot;
      if (prev && !charSwitched) {
        for (const k of ["config", "profiles", "stats"]) {
          if (nextSnap[k] === undefined && prev[k] !== undefined) {
            if (nextSnap === msg.snapshot) nextSnap = { ...nextSnap };
            nextSnap[k] = prev[k];
          }
        }
      }
      state.snapshotByChar.set(cid, nextSnap);
      if (cid === currentEditCharId() && nextSnap.config) {
        const hadDraft = Boolean(state.draft);
        hydrateDraftFromSnapshot(nextSnap, { force: charSwitched || !hadDraft });
        if ((!hadDraft || charSwitched) && state.mountedShell?.isConnected && !state.useNativeView) {
          renderMountedShell();
        }
      }
    }
  });

  try {
    window.postMessage({ source: "ro-vault-ctx-req", type: "sync" }, window.location.origin);
  } catch {}

  if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.pq_cat_meta_v1) {
        state.catalogs = null;
        void ensureCatalogs();
      }
    });
  }

  state.observer = new MutationObserver((mutations) => {
    if (state.enhancing) return;
    if (state.mountedShell?.isConnected && state.mountedContainer?.isConnected) {
      let containerChanged = false;
      for (const m of mutations) {
        if (m.target === state.mountedContainer) {
          containerChanged = true;
          break;
        }
      }
      if (!containerChanged) return;
      syncNativeVisibility();
      return;
    }
    let relevant = false;
    for (const m of mutations) {
      const t = m.target?.nodeType === 1 ? m.target : m.target?.parentElement;
      if (t?.closest?.("[data-pq-ac-shell]")) continue;
      relevant = true;
      break;
    }
    if (!relevant) return;
    mountIfPresentSync();
  });

  state.observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true,
  });

  void ensureCatalogs();
  mountIfPresentSync();
})(typeof globalThis !== "undefined" ? globalThis : this);
