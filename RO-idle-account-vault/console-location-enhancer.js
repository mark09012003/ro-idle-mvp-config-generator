(function (root) {
  const BLUE_GEMSTONE_ID = 717;
  const BLUE_GEMSTONE_PRICE = 600;
  const WARP_FEE_TOWN = 1000;
  const WARP_FEE_FREE_MAX_LV = 50;
  const WARP_FEE_FREE_MAP_LV = 30;
  const WARP_PORTAL_SKILL = "AL_WARP";
  const RETRYABLE_CODES = new Set(["BUSY_CATCHING_UP", "SERVER_BUSY", "RATE_LIMITED", "REVISION_CONFLICT"]);
  const MAP_THUMB_PATH_RE = /^client\/(?:map\/[^/]+\.png|backdrop\/map\/[^/]+\.jpg|monster\/\d+\.png|item\/\d+\.png)$/;

  const ELEMENTS_ORDER = ["neutral", "water", "earth", "fire", "wind", "poison", "holy", "dark", "ghost", "undead"];
  const ELEMENT_NAMES = {
    neutral: "無", water: "水", earth: "地", fire: "火", wind: "風",
    poison: "毒", holy: "聖", dark: "暗", ghost: "念", undead: "不死",
  };
  const RACE_NAMES = {
    formless: "無形", undead: "不死", brute: "動物", plant: "植物", insect: "昆蟲",
    fish: "魚貝", demon: "惡魔", demihuman: "人形", angel: "天使", dragon: "龍族",
  };
  const SIZE_NAMES = { small: "小型", medium: "中型", large: "大型" };
  const CATEGORY_NAMES = {
    consumable: "消耗品", equipment: "裝備", ammo: "箭矢與彈藥", card: "卡片", material: "材料", etc: "其他",
  };
  const EQUIP_SLOT_NAMES = {
    weapon: "武器", shield: "盾牌", armor: "鎧甲", garment: "披肩", shoes: "鞋子",
    headTop: "頭上", headMid: "頭中", headLow: "頭下", accessory1: "飾品", accessory2: "飾品",
  };
  const CARD_SLOT_NAMES = {
    weapon: "武器", armor: "鎧甲", shield: "盾牌", garment: "披肩", shoes: "鞋子",
    headgear: "頭飾", accessory: "飾品", any: "任意裝備",
  };
  const WEAPON_NAMES = {
    fist: "空手", dagger: "短劍", "1hSword": "單手劍", "2hSword": "雙手劍",
    "1hSpear": "單手矛", "2hSpear": "雙手矛", "1hAxe": "單手斧", "2hAxe": "雙手斧",
    mace: "鈍器", "2hMace": "雙手鈍器", staff: "手杖", "2hStaff": "雙手杖",
    bow: "弓", knuckle: "拳套", instrument: "樂器", whip: "鞭子", book: "書", katar: "拳刃",
    revolver: "左輪手槍", rifle: "來福槍", shotgun: "霰彈槍",
    gatling: "格林機關槍", grenade: "榴彈發射器", huuma: "風魔飛鏢",
  };
  // Pre-Renewal attribute table: [defLv - 1][atkIdx][defIdx]
  const ATTRIBUTE_TABLE = [
    [
      [100, 100, 100, 100, 100, 100, 100, 100, 25, 100],
      [100, 25, 100, 150, 50, 100, 75, 100, 100, 100],
      [100, 100, 100, 50, 150, 100, 75, 100, 100, 100],
      [100, 50, 150, 25, 100, 100, 75, 100, 100, 125],
      [100, 175, 50, 100, 25, 100, 75, 100, 100, 100],
      [100, 100, 125, 125, 125, 0, 75, 50, 100, -25],
      [100, 100, 100, 100, 100, 100, 0, 125, 100, 150],
      [100, 100, 100, 100, 100, 50, 125, 0, 100, -25],
      [25, 100, 100, 100, 100, 100, 75, 75, 125, 100],
      [100, 100, 100, 100, 100, 50, 100, 0, 100, 0],
    ],
    [
      [100, 100, 100, 100, 100, 100, 100, 100, 25, 100],
      [100, 0, 100, 175, 25, 100, 50, 75, 100, 100],
      [100, 100, 50, 25, 175, 100, 50, 75, 100, 100],
      [100, 25, 175, 0, 100, 100, 50, 75, 100, 150],
      [100, 175, 25, 100, 0, 100, 50, 75, 100, 100],
      [100, 75, 125, 125, 125, 0, 50, 25, 75, -50],
      [100, 100, 100, 100, 100, 100, -25, 150, 100, 175],
      [100, 100, 100, 100, 100, 25, 150, -25, 100, -50],
      [0, 75, 75, 75, 75, 75, 50, 50, 150, 125],
      [100, 75, 75, 75, 75, 25, 125, 0, 100, 0],
    ],
    [
      [100, 100, 100, 100, 100, 100, 100, 100, 0, 100],
      [100, -25, 100, 200, 0, 100, 25, 50, 100, 125],
      [100, 100, 0, 0, 200, 100, 25, 50, 100, 75],
      [100, 0, 200, -25, 100, 100, 25, 50, 100, 175],
      [100, 200, 0, 100, -25, 100, 25, 50, 100, 100],
      [100, 50, 100, 100, 100, 0, 25, 0, 50, -75],
      [100, 100, 100, 100, 100, 125, -50, 175, 100, 200],
      [100, 100, 100, 100, 100, 0, 175, -50, 100, -75],
      [0, 50, 50, 50, 50, 50, 25, 25, 175, 150],
      [100, 50, 50, 50, 50, 0, 150, 0, 100, 0],
    ],
    [
      [100, 100, 100, 100, 100, 100, 100, 100, 0, 100],
      [100, -50, 100, 200, 0, 75, 0, 25, 100, 150],
      [100, 100, -25, 0, 200, 75, 0, 25, 100, 50],
      [100, 0, 200, -50, 100, 75, 0, 25, 100, 200],
      [100, 200, 0, 100, -50, 75, 0, 25, 100, 100],
      [100, 25, 75, 75, 75, 0, 0, -25, 25, -100],
      [100, 75, 75, 75, 75, 125, -100, 200, 100, 200],
      [100, 75, 75, 75, 75, -25, 200, -100, 100, -100],
      [0, 25, 25, 25, 25, 25, 0, 0, 200, 175],
      [100, 25, 25, 25, 25, -25, 175, 0, 100, 0],
    ],
  ];

  function shouldShowAliveFilterButton({ mvpOpen = false, mvpAliveOnly = false, aliveTotal = 0, total = 0 } = {}) {
    if (!mvpOpen || total <= 0) return false;
    if (mvpAliveOnly) return true;
    return aliveTotal > 0 && aliveTotal < total;
  }

  function classifyRotationStatus(rawStatus) {
    const raw = String(rawStatus || "").trim();
    if (!raw) return { pillText: "", bannerText: "", isWarn: false };
    const lead = raw.split("，下一張")[0].trim();
    const shortLead = lead.replace(/^這張還剩\s*/, "剩 ").trim();
    if (!shortLead) return { pillText: "", bannerText: "", isWarn: false };
    const isWarn = shortLead.includes("暫停");
    if (shortLead.length > 9 || /隊長|跟隨|輪替/.test(shortLead)) {
      return { pillText: "", bannerText: shortLead, isWarn };
    }
    return { pillText: shortLead, bannerText: "", isWarn };
  }

  function formatDropRate(rate) {
    const pct = (Number(rate) || 0) / 100;
    if (pct <= 0) return "0%";
    return `${+pct.toFixed(2)}%`;
  }

  function formatRespawnDuration(sec, varSec = 0) {
    const fmt = (s) => {
      if (s >= 3600) return `${+(s / 3600).toFixed(2)} 小時`;
      if (s >= 60) return `${+(s / 60).toFixed(1)} 分`;
      return `${s} 秒`;
    };
    const base = Math.max(0, Number(sec) || 0);
    const v = Math.max(0, Number(varSec) || 0);
    if (!base) return "";
    return v > 0 ? `${fmt(base)}～${fmt(base + v)}` : fmt(base);
  }

  function getElementModifiers(defElement, defLv = 1) {
    const defIdx = ELEMENTS_ORDER.indexOf(String(defElement || "neutral"));
    if (defIdx < 0) return [];
    const lv = Math.min(4, Math.max(1, Number(defLv) || 1));
    const table = ATTRIBUTE_TABLE[lv - 1];
    return ELEMENTS_ORDER.map((atk, i) => ({
      element: atk,
      label: ELEMENT_NAMES[atk] || atk,
      pct: table[i][defIdx],
    }));
  }

  function buildMonsterDetailModel(monId, catalogs = {}) {
    const id = Number(monId);
    if (!Number.isFinite(id) || id <= 0) return null;
    const idStr = String(id);
    const dropMob = catalogs.dropCatalog?.monsters?.[idStr] || null;
    const meta = catalogs.monsterMeta?.[idStr] || null;
    const det = catalogs.monsterDetails?.[idStr] || null;
    if (!dropMob && !meta && !det) return null;

    const itemById = new Map();
    if (catalogs.dropCatalog?.items) {
      for (const [iid, row] of Object.entries(catalogs.dropCatalog.items)) {
        if (Array.isArray(row)) itemById.set(Number(iid), String(row[0] || `#${iid}`));
      }
    }
    if (Array.isArray(catalogs.itemLabels)) {
      for (const row of catalogs.itemLabels) {
        if (Array.isArray(row) && row.length >= 2 && !itemById.has(Number(row[0]))) {
          itemById.set(Number(row[0]), String(row[1] || `#${row[0]}`));
        }
      }
    }

    const name = String(dropMob?.[0] || meta?.[0] || `#${id}`);
    const lv = Number(dropMob?.[1] ?? meta?.[1] ?? 1);
    const bossCode = dropMob ? Number(dropMob[2] || 0) : (meta?.[3] === "mvp" ? 2 : meta?.[3] === "boss" ? 1 : 0);
    const kind = bossCode === 2 ? "mvp" : bossCode === 1 ? "boss" : "normal";
    const aggro = Boolean(dropMob ? dropMob[3] : meta?.[2]);
    const element = String(dropMob?.[4] || "neutral");
    const race = String(dropMob?.[5] || "formless");
    const size = String(dropMob?.[6] || "medium");
    const elementLv = Number(det?.[5] || 1);

    const rawDrops = Array.isArray(dropMob?.[7]) ? dropMob[7] : [];
    const drops = [];
    const mvpDrops = [];
    for (const d of rawDrops) {
      if (!Array.isArray(d) || !d[0]) continue;
      const itemId = Number(d[0]);
      const rate = Number(d[1] || 0);
      const dKind = Number(d[2] || 0); // 0=normal, 1=card, 2=mvp
      const entry = {
        id: itemId,
        name: itemById.get(itemId) || `#${itemId}`,
        rate,
        rateText: formatDropRate(rate),
        isCard: dKind === 1,
        isMvpDrop: dKind === 2,
      };
      if (dKind === 2) mvpDrops.push(entry);
      else drops.push(entry);
    }
    drops.sort((a, b) => (b.isCard ? 1 : 0) - (a.isCard ? 1 : 0) || b.rate - a.rate || a.id - b.id);

    const maps = [];
    const rawMaps = Array.isArray(catalogs.roCatalog) ? catalogs.roCatalog : (Array.isArray(catalogs.roCatalog?.maps) ? catalogs.roCatalog.maps : []);
    for (const m of rawMaps) {
      const hit = (Array.isArray(m?.monsters) ? m.monsters : []).find((x) => Number(x?.id) === id);
      if (!hit) continue;
      const respawnText = Array.isArray(hit.respawn) ? formatRespawnDuration(hit.respawn[0], hit.respawn[1]) : "";
      maps.push({
        id: String(m.id || ""),
        name: String(m.name || m.id || ""),
        region: String(m.region || ""),
        respawnText,
      });
    }

    return {
      id,
      name,
      lv,
      kind,
      aggro,
      stationary: Boolean(det?.[14]),
      element,
      elementLabel: ELEMENT_NAMES[element] || element,
      elementLv,
      race,
      raceLabel: RACE_NAMES[race] || race,
      size,
      sizeLabel: SIZE_NAMES[size] || size,
      hp: det ? Number(det[0] || 0) : null,
      atkMin: det ? Number(det[1] || 0) : null,
      atkMax: det ? Number(det[2] || 0) : null,
      def: det ? Number(det[3] || 0) : null,
      mdef: det ? Number(det[4] || 0) : null,
      baseExp: det ? Number(det[6] || 0) : null,
      jobExp: det ? Number(det[7] || 0) : null,
      mvpExp: det ? Number(det[8] || 0) : 0,
      hit: det ? Number(det[9] || 0) : null,
      flee: det ? Number(det[10] || 0) : null,
      range: det ? Number(det[11] || 1) : null,
      attackDelay: det ? Number(det[12] || 0) : null,
      walkSpeed: det ? Number(det[13] || 0) : null,
      stats: Array.isArray(det?.[15]) ? det[15] : null,
      elementMods: getElementModifiers(element, elementLv),
      drops,
      mvpDrops,
      maps,
    };
  }

  function buildItemDetailModel(itemId, catalogs = {}) {
    const id = Number(itemId);
    if (!Number.isFinite(id) || id <= 0) return null;
    const idStr = String(id);
    const dropItem = catalogs.dropCatalog?.items?.[idStr] || null;
    const det = catalogs.itemDetails?.[idStr] || null;
    let labelRow = null;
    if (Array.isArray(catalogs.itemLabels)) {
      labelRow = catalogs.itemLabels.find((r) => Array.isArray(r) && Number(r[0]) === id) || null;
    }
    if (!dropItem && !det && !labelRow) return null;

    const name = String(dropItem?.[0] || labelRow?.[1] || `#${id}`);
    const category = String(dropItem?.[1] || (labelRow?.[2] === "card" ? "card" : "etc"));
    const sell = Number(dropItem?.[2] || 0);
    const weight = Number(dropItem?.[3] || 0);
    const cardSlots = Number(dropItem?.[4] || 0);

    const eqRow = catalogs.equipReq?.items?.[idStr] || null;
    const equipLv = eqRow ? Number(eqRow[0] || 0) : 0;
    const jobIdx = eqRow ? Number(eqRow[1]) : -1;
    const weaponType = eqRow?.[2] ? String(eqRow[2]) : "";
    const jobLabels = catalogs.jobLabels && typeof catalogs.jobLabels === "object" ? catalogs.jobLabels : {};
    let jobsLabel = "";
    if (category === "equipment") {
      if (jobIdx < 0) jobsLabel = "全職業";
      else {
        const list = catalogs.equipReq?.jobSets?.[jobIdx];
        jobsLabel = Array.isArray(list) && list.length
          ? list.map((j) => jobLabels[j] || j).join("、")
          : "無可用職業";
      }
    }

    const slots = Array.isArray(det?.slots) ? det.slots : [];
    const slotLabels = [...new Set(slots.map((s) => EQUIP_SLOT_NAMES[s] || s))];
    const slotType = det?.slotType ? String(det.slotType) : "";
    const ele = det?.ele ? String(det.ele) : "";

    // Build reverse drop sources (which monsters drop this item + their spawn maps)
    const mapsByMobId = new Map();
    const rawMaps = Array.isArray(catalogs.roCatalog) ? catalogs.roCatalog : (Array.isArray(catalogs.roCatalog?.maps) ? catalogs.roCatalog.maps : []);
    for (const m of rawMaps) {
      for (const mon of (Array.isArray(m?.monsters) ? m.monsters : [])) {
        const mid = Number(mon?.id || 0);
        if (!mid) continue;
        if (!mapsByMobId.has(mid)) mapsByMobId.set(mid, []);
        mapsByMobId.get(mid).push({ id: String(m.id || ""), name: String(m.name || m.id || "") });
      }
    }

    const sources = [];
    if (catalogs.dropCatalog?.monsters) {
      for (const [midStr, mRow] of Object.entries(catalogs.dropCatalog.monsters)) {
        if (!Array.isArray(mRow) || !Array.isArray(mRow[7])) continue;
        const mId = Number(midStr);
        for (const d of mRow[7]) {
          if (!Array.isArray(d) || Number(d[0]) !== id) continue;
          const rate = Number(d[1] || 0);
          const dKind = Number(d[2] || 0);
          const bossCode = Number(mRow[2] || 0);
          sources.push({
            monsterId: mId,
            monsterName: String(mRow[0] || `#${mId}`),
            monsterLv: Number(mRow[1] || 1),
            monsterKind: bossCode === 2 ? "mvp" : bossCode === 1 ? "boss" : "normal",
            rate,
            rateText: formatDropRate(rate),
            isCard: dKind === 1,
            isMvpDrop: dKind === 2,
            maps: mapsByMobId.get(mId) || [],
          });
        }
      }
    }
    sources.sort((a, b) => b.rate - a.rate || a.monsterLv - b.monsterLv || a.monsterId - b.monsterId);

    return {
      id,
      name,
      category,
      categoryLabel: CATEGORY_NAMES[category] || category,
      desc: det?.desc ? String(det.desc) : "",
      sell,
      buy: det?.buy ? Number(det.buy) : 0,
      weight,
      cardSlots,
      noSell: Boolean(det?.noSell),
      noTrade: Boolean(det?.noTrade),
      refineable: Boolean(det?.refineable),
      atk: det?.atk != null ? Number(det.atk) : null,
      def: det?.def != null ? Number(det.def) : null,
      wLv: det?.wLv ? Number(det.wLv) : 0,
      equipLv,
      useLv: det?.useLv ? Number(det.useLv) : 0,
      slots,
      slotLabels,
      slotType,
      slotTypeLabel: slotType ? (CARD_SLOT_NAMES[slotType] || slotType) : "",
      ele,
      eleLabel: ele ? (ELEMENT_NAMES[ele] || ele) : "",
      weaponType,
      weaponTypeLabel: weaponType ? (WEAPON_NAMES[weaponType] || weaponType) : "",
      jobsLabel,
      sources,
    };
  }

  function toAssetBlob(raw, mimeType = "image/png") {
    if (!raw) return null;
    if (typeof Blob !== "undefined" && raw instanceof Blob) {
      return raw.type ? raw : raw.slice(0, raw.size, mimeType);
    }
    if (raw instanceof Uint8Array || raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) {
      return typeof Blob !== "undefined" ? new Blob([raw], { type: mimeType }) : null;
    }
    if (typeof raw === "object") {
      if (typeof Blob !== "undefined" && raw.blob instanceof Blob) {
        return raw.blob.type ? raw.blob : raw.blob.slice(0, raw.blob.size, mimeType);
      }
      if (raw.bytes) {
        return typeof Blob !== "undefined" ? new Blob([raw.bytes], { type: raw.type || mimeType }) : null;
      }
    }
    return null;
  }

  function collectMapThumbEntriesFromPack({ baseRecord = null, watchEntries = [] } = {}) {
    const entries = new Map();
    if (baseRecord && baseRecord.enabled !== false) {
      const fileMap = baseRecord.files instanceof Map
        ? baseRecord.files
        : (baseRecord.data instanceof Map ? baseRecord.data : null);
      if (fileMap) {
        for (const [p, raw] of fileMap.entries()) {
          if (typeof p !== "string" || !MAP_THUMB_PATH_RE.test(p)) continue;
          const mime = p.endsWith(".jpg") ? "image/jpeg" : "image/png";
          entries.set(p, () => toAssetBlob(raw, mime));
        }
      }
    }
    const sortedWatch = (Array.isArray(watchEntries) ? watchEntries : [])
      .slice()
      .sort((a, b) => String(a?.group || "").localeCompare(String(b?.group || "")));
    for (const w of sortedWatch) {
      const archive = w?.archive;
      const table = w?.indexTable;
      if (!archive || typeof archive.slice !== "function" || !table || typeof table !== "object") continue;
      for (const [p, range] of Object.entries(table)) {
        if (entries.has(p) || !MAP_THUMB_PATH_RE.test(p)) continue;
        if (!Array.isArray(range) || range.length < 2) continue;
        const start = Number(range[0]);
        const size = Number(range[1]);
        if (!Number.isFinite(start) || !Number.isFinite(size) || start < 0 || size <= 0) continue;
        const mime = p.endsWith(".jpg") ? "image/jpeg" : "image/png";
        entries.set(p, () => archive.slice(start, start + size, mime));
      }
    }
    return entries;
  }

  function resolveMapThumbCandidate(mapId, lookupFn) {
    const id = String(mapId || "").trim();
    if (!id || typeof lookupFn !== "function") return null;
    const miniPath = `client/map/${id}.png`;
    const miniBlob = lookupFn(miniPath);
    if (miniBlob) return { path: miniPath, isScene: false, blob: miniBlob };
    const scenePath = `client/backdrop/map/${id}.jpg`;
    const sceneBlob = lookupFn(scenePath);
    if (sceneBlob) return { path: scenePath, isScene: true, blob: sceneBlob };
    return null;
  }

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
      const pillText = bossName ? `${timeStr} · ${bossName}` : timeStr;
      return { state: "respawn", pillText, tooltip, aliveCount: 0, respawnCount: respawning.length };
    }
    if (unknown.length > 0) {
      return { state: "unknown", pillText: "未計時", tooltip, aliveCount: 0, respawnCount: 0 };
    }
    return { state: "none", pillText: "—", tooltip: "這張圖沒有 MVP", aliveCount: 0, respawnCount: 0 };
  }

  function parseBuffLine(line) {
    const raw = String(line || "").trim();
    if (!raw || raw === "（沒有）") return null;
    const body = raw.replace(/^▲\s*/, "");
    // Match trailing "（..., 剩 X）"
    const m = body.match(/^(.*?)[（(]([^）()]+?)[，,]\s*剩\s*([^）()]+?)[）)]$/);
    if (m) {
      const name = m[1].replace(/[（(]效果給同圖的隊友[^）)]*[）)]/g, "").trim();
      const kind = m[2].trim();
      const remain = m[3].replace(/\s*的掛機時間$/, "").replace(/\s+/g, "").trim();
      return { name: name || body, kind, remain, raw };
    }
    return { name: body, kind: "", remain: "", raw };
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
    const legends = doc.querySelectorAll(".xp-group > .legend");
    for (const leg of legends) {
      if ((leg.textContent || "").trim() === "地點與戰況") {
        const grp = leg.parentElement;
        const inner = grp?.querySelector(":scope > .grid.gap-1") || grp;
        if (inner) return { kind: "classic", panel: grp, body: inner };
      }
    }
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

  function isNativeMapPickerDrawer(el) {
    if (!el || !el.classList?.contains("xp-sunken")) return false;
    const btns = [...(el.querySelectorAll?.("button") || [])];
    return btns.some((b) => (b.textContent || "").trim() === "前往");
  }

  // Outward geographic order starting from Prontera (for towns & region tie-breaking)
  const TOWN_OUTWARD_ORDER = [
    "prontera",
    "izlude",
    "payon",
    "pay_arche",
    "geffen",
    "morocc",
    "moc_ruins",
    "alberta",
    "aldebaran",
    "xmas",
    "comodo",
    "umbala",
    "niflheim",
    "ayothaya",
    "gonryun",
    "amatsu",
    "louyang",
    "moscovia",
    "yuno",
    "einbroch",
    "einbech",
    "hugel",
    "lighthalzen",
    "rachel",
    "veins",
    "manuk",
  ];
  const TOWN_OUTWARD_RANK = new Map(TOWN_OUTWARD_ORDER.map((id, idx) => [id, idx]));

  // Canonical outward ring order from Prontera (matched by unmasked map ID so it works even with masked packs)
  const REGION_OUTWARD_RULES = [
    /^(prontera|prt_)/,
    /^(izlude|iz_)/,
    /^(payon|pay_(?!fild04$))/,
    /^(geffen|gef_|orcsdun)/,
    /^(morocc|moc_|in_sphinx|anthell|pay_fild04$)/,
    /^(mjolnir_|mjo_dun)/,
    /^(alberta|treasure|tur_dun)/,
    /^(aldebaran|alde_|c_tower)/,
    /^xmas/,
    /^(comodo|cmd_|beach_dun)/,
    /^(umbala|um_|yggdrasil)/,
    /^(glast_|gl_)/,
    /^(niflheim|nif_)/,
    /^(ayothaya|ayo_)/,
    /^(gonryun|gon_)/,
    /^(amatsu|ama_)/,
    /^(louyang|lou_)/,
    /^(moscovia|mosk_)/,
    /^(yuno|mag_dun|kh_dun)/,
    /^(einbroch|einbech|ein_)/,
    /^(hugel|hu_|abyss_|odin_)/,
    /^(lighthalzen|lhz_)/,
    /^(juperos|jupe_)/,
    /^(rachel|ra_|ice_dun)/,
    /^(veins|ve_|thor_)/,
    /^(nameless|abbey)/,
    /^(manuk|man_)/,
  ];

  function getMapOutwardRank(mapId) {
    const id = String(mapId || "");
    for (let i = 0; i < REGION_OUTWARD_RULES.length; i += 1) {
      if (REGION_OUTWARD_RULES[i].test(id)) return i;
    }
    return REGION_OUTWARD_RULES.length;
  }

  function isFieldMapId(mapId) {
    const id = String(mapId || "");
    return /_fild\d*$/i.test(id)
      || /^mjolnir_\d+$/i.test(id)
      || id === "glast_01"
      || id === "nameless_n"
      || id === "yggdrasil01";
  }

  function compareMapIdNumeric(aId, bId) {
    const aParts = String(aId || "").toLowerCase().split(/(\d+)/);
    const bParts = String(bId || "").toLowerCase().split(/(\d+)/);
    const len = Math.max(aParts.length, bParts.length);
    for (let i = 0; i < len; i += 1) {
      const ap = aParts[i];
      const bp = bParts[i];
      if (ap === bp) continue;
      if (ap === undefined) return -1;
      if (bp === undefined) return 1;
      const aNum = /^\d+$/.test(ap);
      const bNum = /^\d+$/.test(bp);
      if (aNum && bNum) {
        const diff = Number(ap) - Number(bp);
        if (diff !== 0) return diff;
        if (ap.length !== bp.length) return ap.length - bp.length;
      } else {
        const cmp = ap.localeCompare(bp, "en");
        if (cmp !== 0) return cmp;
      }
    }
    return 0;
  }

  function buildMapPickerCatalog({ roCatalog, marketTowns, monsterMeta, mapDrops, itemLabels } = {}) {
    const monMeta = monsterMeta && typeof monsterMeta === "object" ? monsterMeta : {};
    const dropsByMap = mapDrops && typeof mapDrops === "object" ? mapDrops : {};
    const itemNameById = new Map();
    if (Array.isArray(itemLabels)) {
      for (const row of itemLabels) {
        if (Array.isArray(row) && row.length >= 2) {
          itemNameById.set(Number(row[0]), String(row[1] || ""));
        }
      }
    }

    const entries = [];
    const seen = new Set();

    // 1. Towns from marketTowns
    if (marketTowns && typeof marketTowns === "object") {
      for (const [id, name] of Object.entries(marketTowns)) {
        const mid = String(id || "").trim();
        const nm = String(name || mid).trim();
        if (!mid || seen.has(mid)) continue;
        seen.add(mid);
        entries.push({
          id: mid,
          name: nm,
          region: "城鎮",
          isTown: true,
          monsters: [],
          minLv: 0,
          maxLv: 0,
          feeLv: 0,
          hasMvp: false,
          mvpNames: [],
          drops: [],
          searchHay: `${nm} ${mid} 城鎮`.toLowerCase(),
        });
      }
    }

    // 2. Hunting / Dungeon maps from roCatalog (array or { maps: [] })
    const rawMaps = Array.isArray(roCatalog) ? roCatalog : (Array.isArray(roCatalog?.maps) ? roCatalog.maps : []);
    for (const m of rawMaps) {
      const mid = String(m?.id || "").trim();
      if (!mid || seen.has(mid)) continue;
      seen.add(mid);
      const nm = String(m.name || mid).trim();
      const region = String(m.region || "其他").trim() || "其他";
      const rawMons = Array.isArray(m.monsters) ? m.monsters : [];
      let minLv = Infinity;
      let maxLv = 0;
      let normalMaxLv = 0;
      let allMaxLv = 0;
      const mvpNames = [];
      const monsters = [];

      for (const mon of rawMons) {
        const monId = Number(mon?.id || 0);
        const meta = monMeta[String(monId)];
        const lv = Array.isArray(meta) ? Number(meta[1] || 0) : Number(mon?.lv || 0);
        const bossMeta = Array.isArray(meta) ? String(meta[3] || "") : "";
        const kind = mon?.kind || (bossMeta === "mvp" ? "mvp" : bossMeta === "boss" ? "boss" : "normal");
        const mName = String(mon?.name || (Array.isArray(meta) ? meta[0] : "") || `#${monId}`);
        if (lv > 0) {
          if (lv < minLv) minLv = lv;
          if (lv > maxLv) maxLv = lv;
          allMaxLv = Math.max(allMaxLv, lv);
          if (kind === "normal") normalMaxLv = Math.max(normalMaxLv, lv);
        }
        if (kind === "mvp") mvpNames.push(mName);
        monsters.push({ id: monId, name: mName, lv, kind });
      }
      monsters.sort((a, b) => {
        const rank = (k) => (k === "mvp" ? 0 : k === "boss" ? 1 : 2);
        return rank(a.kind) - rank(b.kind) || b.lv - a.lv;
      });

      const rawDrops = Array.isArray(dropsByMap[mid]) ? dropsByMap[mid] : [];
      const drops = rawDrops.map((d) => {
        const itemId = Number(Array.isArray(d) ? d[0] : 0);
        const isCard = Boolean(Array.isArray(d) ? d[2] : false);
        const rate = Number(Array.isArray(d) ? d[1] : 0);
        return {
          id: itemId,
          name: itemNameById.get(itemId) || `#${itemId}`,
          isCard,
          rate,
        };
      });

      const isTown = monsters.length === 0 && region === "城鎮";
      const feeLv = isTown ? 0 : (normalMaxLv || allMaxLv);
      entries.push({
        id: mid,
        name: nm,
        region,
        isTown,
        monsters,
        minLv: Number.isFinite(minLv) ? minLv : 0,
        maxLv,
        feeLv,
        hasMvp: mvpNames.length > 0,
        mvpNames,
        drops,
        searchHay: [nm, mid, region, ...monsters.map((x) => x.name), ...drops.map((d) => d.name)].join(" ").toLowerCase(),
      });
    }

    // Compute region-level progression stats (Prontera first -> outward low-to-high level -> intra-region numeric ID)
    const regionStats = new Map();
    for (const e of entries) {
      if (e.isTown) continue;
      let st = regionStats.get(e.region);
      if (!st) {
        st = { isProntera: false, outwardRank: Infinity, lvs: [], minLv: Infinity, maxLv: 0 };
        regionStats.set(e.region, st);
      }
      const rank = getMapOutwardRank(e.id);
      if (rank === 0) st.isProntera = true;
      if (rank < st.outwardRank) st.outwardRank = rank;
      const repLv = e.feeLv > 0 ? e.feeLv : (e.maxLv > 0 ? e.maxLv : e.minLv);
      if (repLv > 0) st.lvs.push(repLv);
      if (e.minLv > 0 && e.minLv < st.minLv) st.minLv = e.minLv;
      if (e.maxLv > st.maxLv) st.maxLv = e.maxLv;
    }
    for (const st of regionStats.values()) {
      const sortedLvs = st.lvs.slice().sort((x, y) => x - y);
      st.medLv = sortedLvs.length ? sortedLvs[Math.floor(sortedLvs.length / 2)] : 9999;
      st.avgLv = sortedLvs.length ? sortedLvs.reduce((acc, v) => acc + v, 0) / sortedLvs.length : 9999;
      st.minLv = Number.isFinite(st.minLv) ? st.minLv : 0;
    }

    entries.sort((a, b) => {
      if (a.isTown !== b.isTown) return a.isTown ? -1 : 1;
      if (a.isTown && b.isTown) {
        const ra = TOWN_OUTWARD_RANK.has(a.id) ? TOWN_OUTWARD_RANK.get(a.id) : 999;
        const rb = TOWN_OUTWARD_RANK.has(b.id) ? TOWN_OUTWARD_RANK.get(b.id) : 999;
        return ra - rb || compareMapIdNumeric(a.id, b.id);
      }
      if (a.region !== b.region) {
        const sa = regionStats.get(a.region);
        const sb = regionStats.get(b.region);
        if (sa.isProntera !== sb.isProntera) return sa.isProntera ? -1 : 1;
        if (sa.medLv !== sb.medLv) return sa.medLv - sb.medLv;
        if (Math.abs(sa.avgLv - sb.avgLv) > 1e-6) return sa.avgLv - sb.avgLv;
        if (sa.outwardRank !== sb.outwardRank) return sa.outwardRank - sb.outwardRank;
        return a.region.localeCompare(b.region, "zh-Hant");
      }
      const fa = isFieldMapId(a.id) ? 0 : 1;
      const fb = isFieldMapId(b.id) ? 0 : 1;
      if (fa !== fb) return fa - fb;
      return compareMapIdNumeric(a.id, b.id);
    });
    return entries;
  }

  function computeMapWarpFee(mapEntry, snapshot) {
    const mapId = String(mapEntry?.id || "");
    const baseLv = Number(snapshot?.character?.baseLv || 0);
    const saveMap = String(snapshot?.saveMap || "");
    const zeny = Number(snapshot?.character?.zeny ?? Infinity);
    const dead = snapshot?.activity === "dead";

    let rawFee = 0;
    if (mapEntry?.isTown || !(mapEntry?.feeLv > 0)) {
      rawFee = WARP_FEE_TOWN;
    } else if (mapEntry.feeLv <= WARP_FEE_FREE_MAP_LV) {
      rawFee = 0;
    } else {
      rawFee = Math.floor(mapEntry.feeLv * mapEntry.feeLv * 1.5) + mapEntry.feeLv * 10;
    }

    const isSave = Boolean(saveMap && saveMap === mapId);
    const fee = (baseLv > 0 && baseLv <= WARP_FEE_FREE_MAX_LV) || isSave ? 0 : rawFee;

    const lv = Math.min(4, Math.floor(Number(snapshot?.character?.skills?.[WARP_PORTAL_SKILL] ?? 0)));
    const slotCount = Math.max(0, Math.min(3, lv - 1));
    const usableMemo = (Array.isArray(snapshot?.warpMemo) ? snapshot.warpMemo : []).slice(0, slotCount).filter(Boolean);
    const gems = (Array.isArray(snapshot?.inventory) ? snapshot.inventory : [])
      .filter((st) => Number(st?.itemId) === BLUE_GEMSTONE_ID)
      .reduce((acc, st) => acc + (Number(st?.qty) || 0), 0);
    const portalReady = fee > BLUE_GEMSTONE_PRICE
      && snapshot?.config?.autoWarpPortal !== false
      && !dead
      && lv >= 2
      && usableMemo.includes(mapId)
      && gems > 0;

    const shortZeny = !portalReady && Number.isFinite(zeny) && fee > zeny ? fee - zeny : 0;
    const label = portalReady
      ? "傳送之陣"
      : fee <= 0
        ? (isSave ? "免費（儲存點）" : "免費")
        : `${fee.toLocaleString()} z`;

    return { fee, portalReady, shortZeny, label, isMemo: usableMemo.includes(mapId) };
  }

  function findMatchedDrops(entry, query) {
    const kw = String(query || "").trim().toLowerCase();
    if (!kw || !Array.isArray(entry?.drops) || entry.drops.length === 0) return [];
    const tokens = kw.split(/\s+/).filter(Boolean);
    if (!tokens.length) return [];
    const allMatch = entry.drops.filter((d) => {
      const nm = String(d?.name || "").toLowerCase();
      return tokens.every((tk) => nm.includes(tk));
    });
    const hits = allMatch.length
      ? allMatch
      : entry.drops.filter((d) => {
        const nm = String(d?.name || "").toLowerCase();
        return tokens.some((tk) => nm.includes(tk));
      });
    return hits.slice().sort((a, b) => {
      const aExact = String(a.name || "").toLowerCase() === kw ? 1 : 0;
      const bExact = String(b.name || "").toLowerCase() === kw ? 1 : 0;
      return bExact - aExact || (b.rate || 0) - (a.rate || 0) || (b.isCard ? 1 : 0) - (a.isCard ? 1 : 0);
    });
  }

  function filterMapPickerEntries(entries, {
    tab = "all",
    region = "",
    query = "",
    favSet = new Set(),
    quickSet = new Set(),
  } = {}) {
    const kw = String(query || "").trim().toLowerCase();
    const tokens = kw ? kw.split(/\s+/).filter(Boolean) : [];
    const matched = (Array.isArray(entries) ? entries : []).filter((m) => {
      if (tab === "quick" && !favSet.has(m.id) && !quickSet.has(m.id)) return false;
      if (tab === "town" && !m.isTown) return false;
      if (tab === "hunt" && m.isTown) return false;
      if (tab === "mvp" && !m.hasMvp) return false;
      if (region && m.region !== region) return false;
      if (tokens.length && !tokens.every((tk) => m.searchHay.includes(tk))) return false;
      return true;
    });
    if (!tokens.length) return matched;
    // Rank search hits: direct map/id match -> monster match -> drop match sorted by highest drop rate!
    return matched.slice().sort((a, b) => {
      const scoreOf = (m) => {
        const nameId = `${m.name} ${m.id}`.toLowerCase();
        if (tokens.every((tk) => nameId.includes(tk))) return [0, 0];
        const monHay = m.monsters.map((x) => x.name).join(" ").toLowerCase();
        if (tokens.every((tk) => monHay.includes(tk))) return [1, 0];
        const dropHits = findMatchedDrops(m, kw);
        const topRate = dropHits.length ? (dropHits[0].rate || 0) : 0;
        return [2, -topRate];
      };
      const [ra, pa] = scoreOf(a);
      const [rb, pb] = scoreOf(b);
      return ra - rb || pa - pb || a.minLv - b.minLv || a.name.localeCompare(b.name, "zh-Hant");
    });
  }

  const exported = {
    formatCompactMinutes,
    parseMvpStatusLine,
    summarizeMapMvpEntries,
    parseBuffLine,
    buildWarpMemoViewModel,
    buildMapPickerCatalog,
    computeMapWarpFee,
    findMatchedDrops,
    filterMapPickerEntries,
    findLocationPanel,
    isNativeMapPickerDrawer,
    toAssetBlob,
    collectMapThumbEntriesFromPack,
    resolveMapThumbCandidate,
    classifyRotationStatus,
    shouldShowAliveFilterButton,
    formatDropRate,
    getElementModifiers,
    buildMonsterDetailModel,
    buildItemDetailModel,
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
  const LS_BUFF_OPEN_KEY = "pq_loc_buff_open_v1";
  const LS_MAP_FAVS_KEY = "pq_loc_map_favs_v1";
  const LS_MAP_RECENT_KEY = "pq_loc_map_recent_v1";

  function readBoolPref(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      if (v === "1") return true;
      if (v === "0") return false;
    } catch {}
    return fallback;
  }

  function readStrListPref(key) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || "[]");
      if (Array.isArray(parsed)) return parsed.map((x) => String(x || "").trim()).filter(Boolean);
    } catch {}
    return [];
  }

  function writeStrListPref(key, list) {
    try {
      localStorage.setItem(key, JSON.stringify(list));
    } catch {}
  }

  const state = {
    charId: "",
    snapshot: null,
    mapNameById: new Map(),
    mapIdByName: new Map(),
    mapEntries: [],
    mapEntryById: new Map(),
    population: {},
    popFetchedAt: 0,
    favMaps: new Set(readStrListPref(LS_MAP_FAVS_KEY)),
    recentMaps: readStrListPref(LS_MAP_RECENT_KEY).slice(0, 8),
    watchManifest: {},
    thumbPackPromise: null,
    thumbPackManifestKey: "",
    thumbUrlCache: new Map(),
    assetUrlCache: new Map(),
    rawCatalogs: {},
    detailCatalogsLoaded: false,
    detailCatalogsPromise: null,
    modal: {
      open: false,
      mode: "picker", // "picker" | "info"
      mobileView: "list", // "list" | "detail" (used at <= 680px)
      tab: "all",
      region: "",
      query: "",
      selectedId: "",
      detailStack: [],
      showAllDrops: false,
      detailRenderSeq: 0,
      backdropEl: null,
      dialogEl: null,
      mobileListBtnEl: null,
      mobileDetailBtnEl: null,
      listEl: null,
      detailEl: null,
      footInfoEl: null,
      goBtnEl: null,
      regionSelEl: null,
      tabBtns: new Map(),
      searchEl: null,
    },
    catalogLoaded: false,
    bootFetched: false,
    busy: false,
    feedback: "",
    feedbackTone: "",
    feedbackTimer: 0,
    mvpOpen: readBoolPref(LS_MVP_OPEN_KEY, true),
    mvpAliveOnly: readBoolPref(LS_MVP_ALIVE_ONLY_KEY, false),
    buffOpen: readBoolPref(LS_BUFF_OPEN_KEY, true),
    mountedBody: null,
    panelObserver: null,
    shell: null,
    sigs: {},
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

  async function loadMapCatalog({ force = false } = {}) {
    if (state.catalogLoaded && !force && state.mapEntries.length > 0) return;
    state.catalogLoaded = true;
    try {
      const res = await chrome.runtime.sendMessage({
        type: "ro-vault:get-catalogs",
        keys: ["roCatalog", "marketTowns", "monsterMeta", "mapDrops", "itemLabels"],
      });
      const cats = res?.ok && res.catalogs ? res.catalogs : {};
      state.rawCatalogs = { ...state.rawCatalogs, ...cats };
      const nextWatchManifest = res?.meta?.watchManifest && typeof res.meta.watchManifest === "object"
        ? res.meta.watchManifest
        : null;
      if (nextWatchManifest) {
        const nextKey = Object.keys(nextWatchManifest).sort().join(",");
        if (nextKey !== state.thumbPackManifestKey) {
          state.watchManifest = nextWatchManifest;
          state.thumbPackPromise = null;
          clearThumbUrlCache();
        }
      }
      const entries = buildMapPickerCatalog(cats);
      state.mapEntries = entries;
      state.mapEntryById.clear();
      for (const e of entries) {
        state.mapEntryById.set(e.id, e);
        state.mapNameById.set(e.id, e.name);
        if (!state.mapIdByName.has(e.name)) state.mapIdByName.set(e.name, e.id);
      }
      scheduleSync();
      if (state.modal.open) {
        if (state.modal.mode === "picker") renderMapModalBody();
        else renderMapInfoBody();
      }
    } catch {}
  }

  async function ensureDetailCatalogs() {
    if (state.detailCatalogsLoaded) return state.rawCatalogs;
    if (state.detailCatalogsPromise) return state.detailCatalogsPromise;
    state.detailCatalogsPromise = (async () => {
      try {
        const res = await chrome.runtime.sendMessage({
          type: "ro-vault:get-catalogs",
          keys: ["dropCatalog", "monsterDetails", "itemDetails", "equipReq", "jobLabels"],
        });
        if (res?.ok && res.catalogs) {
          state.rawCatalogs = { ...state.rawCatalogs, ...res.catalogs };
          state.detailCatalogsLoaded = true;
        }
      } catch {}
      return state.rawCatalogs;
    })().finally(() => {
      state.detailCatalogsPromise = null;
    });
    return state.detailCatalogsPromise;
  }

  async function refreshMapPopulation() {
    if (Date.now() - state.popFetchedAt < 30000) return;
    state.popFetchedAt = Date.now();
    try {
      const res = await fetch("/api/maps/population", { credentials: "same-origin", signal: AbortSignal.timeout(8000) });
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      if (data?.maps && typeof data.maps === "object") {
        state.population = data.maps;
        if (state.modal.open) {
          if (state.modal.mode === "picker") renderMapModalBody();
          else renderMapInfoBody();
        }
      }
    } catch {}
  }

  function recordRecentMap(mapId) {
    const mid = String(mapId || "").trim();
    if (!mid) return;
    state.recentMaps = [mid, ...state.recentMaps.filter((x) => x !== mid)].slice(0, 8);
    writeStrListPref(LS_MAP_RECENT_KEY, state.recentMaps);
  }

  function toggleFavMap(mapId) {
    const mid = String(mapId || "").trim();
    if (!mid) return;
    if (state.favMaps.has(mid)) state.favMaps.delete(mid);
    else state.favMaps.add(mid);
    writeStrListPref(LS_MAP_FAVS_KEY, [...state.favMaps]);
    if (state.modal.open) renderMapModalBody();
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

  async function warpToMap(mapId, label, { confirm = false } = {}) {
    if (!mapId || state.busy) return;
    if (state.snapshot?.activity === "dead") {
      setFeedback("死亡狀態無法傳送", "error");
      return;
    }
    if (state.snapshot?.mapId === mapId) return;
    const targetName = label || mapNameOf(mapId);
    if (confirm && !window.confirm(`確定要立即前往「${targetName}」嗎？\n（會中斷目前戰鬥並可能支付傳送費）`)) {
      return;
    }
    const ok = await sendCommand({ type: "selectMap", mapId });
    if (ok) {
      recordRecentMap(mapId);
      setFeedback(`✓ 已前往 ${targetName}`, "ok");
    }
    return ok;
  }

  // =========================================================================
  // Modal Map Picker (🗺 選擇前往地圖)
  // =========================================================================
  function closeMapModal() {
    state.modal.open = false;
    state.modal.detailStack = [];
    state.modal.showAllDrops = false;
    state.modal.mobileView = "list";
    if (state.modal.backdropEl) {
      state.modal.backdropEl.remove();
      state.modal.backdropEl = null;
    }
    state.modal.dialogEl = null;
    state.modal.mobileListBtnEl = null;
    state.modal.mobileDetailBtnEl = null;
    document.removeEventListener("keydown", onModalKeyDown, true);
    scheduleSync();
  }

  function isNarrowViewport() {
    return typeof window !== "undefined" && Boolean(window.matchMedia?.("(max-width: 680px)")?.matches);
  }

  function setModalMobileView(view) {
    state.modal.mobileView = view === "detail" ? "detail" : "list";
    if (state.modal.dialogEl) {
      state.modal.dialogEl.dataset.mobileView = state.modal.mobileView;
    }
    if (state.modal.mobileListBtnEl) {
      state.modal.mobileListBtnEl.classList.toggle("is-active", state.modal.mobileView === "list");
    }
    if (state.modal.mobileDetailBtnEl) {
      state.modal.mobileDetailBtnEl.classList.toggle("is-active", state.modal.mobileView === "detail");
    }
  }

  function updateMobileSwitcherLabels(filteredCount) {
    if (state.modal.mobileListBtnEl && Number.isFinite(filteredCount)) {
      state.modal.mobileListBtnEl.textContent = `地圖清單 (${filteredCount})`;
    }
    if (state.modal.mobileDetailBtnEl) {
      const sel = state.mapEntryById.get(state.modal.selectedId);
      state.modal.mobileDetailBtnEl.textContent = sel ? `詳情：${sel.name}` : "地圖詳情";
    }
  }

  function onModalKeyDown(e) {
    if (!state.modal.open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (state.modal.detailStack.length > 0) {
        state.modal.detailStack.pop();
        renderActiveDetail();
      } else {
        closeMapModal();
      }
    }
  }

  async function executeModalWarp(entry) {
    if (!entry || state.busy) return;
    if (entry.id === state.snapshot?.mapId) return;
    const ok = await warpToMap(entry.id, entry.name);
    if (ok) closeMapModal();
    else if (state.modal.open) {
      if (state.modal.mode === "picker") renderMapModalBody();
      else renderMapInfoBody();
    }
  }

  function getQuickMapSet() {
    const s = state.snapshot;
    const set = new Set(state.recentMaps);
    if (s?.saveMap) set.add(String(s.saveMap));
    for (const m of (Array.isArray(s?.warpMemo) ? s.warpMemo : [])) {
      if (m) set.add(String(m));
    }
    for (const m of (Array.isArray(s?.mapRotation?.maps) ? s.mapRotation.maps : [])) {
      if (m) set.add(String(m));
    }
    return set;
  }

  function clearThumbUrlCache() {
    for (const item of state.thumbUrlCache.values()) {
      if (item?.url) {
        try { URL.revokeObjectURL(item.url); } catch {}
      }
    }
    state.thumbUrlCache.clear();
    for (const url of state.assetUrlCache.values()) {
      if (url) {
        try { URL.revokeObjectURL(url); } catch {}
      }
    }
    state.assetUrlCache.clear();
  }

  async function loadLocalMapThumbPack() {
    const manifestKey = Object.keys(state.watchManifest || {}).sort().join(",");
    if (state.thumbPackPromise && state.thumbPackManifestKey === manifestKey) {
      return state.thumbPackPromise;
    }
    state.thumbPackManifestKey = manifestKey;
    const promise = (async () => {
      if (typeof indexedDB === "undefined") return new Map();
      try {
        if (typeof indexedDB.databases === "function") {
          const dbs = await indexedDB.databases().catch(() => null);
          if (Array.isArray(dbs) && !dbs.some((d) => d && d.name === "norn-resource-pack")) {
            return new Map();
          }
        }
        const records = await new Promise((resolve) => {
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
              const store = tx.objectStore("packs");
              const keysReq = store.getAllKeys();
              const valsReq = store.getAll();
              tx.oncomplete = () => {
                db.close();
                const keys = keysReq.result || [];
                const vals = valsReq.result || [];
                const map = new Map();
                for (let i = 0; i < keys.length; i += 1) map.set(String(keys[i]), vals[i]);
                resolve(map);
              };
              tx.onerror = () => { db.close(); resolve(null); };
              tx.onabort = () => { db.close(); resolve(null); };
            } catch {
              db.close();
              resolve(null);
            }
          };
        });
        if (!records || records.size === 0) return new Map();

        const baseRecord = records.get("current") || null;
        const watchEntries = [];
        const wm = state.watchManifest && typeof state.watchManifest === "object" ? state.watchManifest : {};
        const watchKeys = [...records.keys()].filter((k) => k.startsWith("watch:")).sort();
        for (const wk of watchKeys) {
          const entry = records.get(wk);
          if (!entry || typeof entry !== "object") continue;
          const group = String(entry.group || wk.slice(6));
          const meta = wm[group];
          const archive = entry.archive instanceof Blob
            ? entry.archive
            : (entry.bytes ? new Blob([entry.bytes], { type: "application/zip" }) : null);
          if (!archive || !meta || !Number.isFinite(meta.offset) || !Number.isFinite(meta.length)) continue;
          if (archive.size < meta.offset + meta.length) continue;
          try {
            const indexTable = JSON.parse(await archive.slice(meta.offset, meta.offset + meta.length).text());
            if (indexTable && typeof indexTable === "object") {
              watchEntries.push({ group, archive, indexTable });
            }
          } catch {}
        }
        return collectMapThumbEntriesFromPack({ baseRecord, watchEntries });
      } catch {
        return new Map();
      }
    })();

    state.thumbPackPromise = promise;
    const result = await promise;
    if (result.size === 0 && state.thumbPackPromise === promise) {
      // Allow retrying on next modal open if user installs a resource pack later
      state.thumbPackPromise = null;
    }
    return result;
  }

  async function resolveMapThumbUrl(mapId) {
    const id = String(mapId || "").trim();
    if (!id) return null;
    if (state.thumbUrlCache.has(id)) return state.thumbUrlCache.get(id);
    const packEntries = await loadLocalMapThumbPack();
    if (!packEntries || packEntries.size === 0) return null;
    const hit = resolveMapThumbCandidate(id, (p) => {
      const getter = packEntries.get(p);
      return typeof getter === "function" ? getter() : null;
    });
    if (!hit || !hit.blob) {
      state.thumbUrlCache.set(id, null);
      return null;
    }
    if (state.thumbUrlCache.size >= 100) clearThumbUrlCache();
    const url = URL.createObjectURL(hit.blob);
    const val = { url, isScene: hit.isScene };
    state.thumbUrlCache.set(id, val);
    return val;
  }

  async function resolveLocalPackAssetUrl(relPath) {
    const p = String(relPath || "").trim();
    if (!p) return "";
    if (state.assetUrlCache.has(p)) return state.assetUrlCache.get(p) || "";
    const packEntries = await loadLocalMapThumbPack();
    if (!packEntries || packEntries.size === 0) return "";
    const getter = packEntries.get(p);
    const blob = typeof getter === "function" ? getter() : null;
    if (!blob) {
      state.assetUrlCache.set(p, "");
      return "";
    }
    if (state.assetUrlCache.size >= 240) {
      for (const u of state.assetUrlCache.values()) {
        if (u) { try { URL.revokeObjectURL(u); } catch {} }
      }
      state.assetUrlCache.clear();
    }
    const url = URL.createObjectURL(blob);
    state.assetUrlCache.set(p, url);
    return url;
  }

  function pushDetailView(view) {
    if (!state.modal.open) return;
    const top = state.modal.detailStack[state.modal.detailStack.length - 1];
    if (top && top.type === view.type && top.id === view.id) return;
    state.modal.detailStack.push(view);
    renderActiveDetail();
  }

  function selectMapInActiveModal(mapId) {
    const entry = state.mapEntryById.get(String(mapId || ""));
    if (!entry) return;
    state.modal.selectedId = entry.id;
    state.modal.detailStack = [];
    state.modal.showAllDrops = false;
    if (state.modal.mode === "picker") renderMapModalBody();
    else renderMapInfoBody();
  }

  function buildDetailBackBar(mapEntry) {
    const bar = document.createElement("div");
    bar.className = "pq-detail-nav";
    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "pq-loc-mini-btn";
    backBtn.textContent = state.modal.detailStack.length > 1 ? "← 返回上一層" : `← 返回${mapEntry ? `「${mapEntry.name}」` : "地圖"}`;
    backBtn.addEventListener("click", () => {
      state.modal.detailStack.pop();
      renderActiveDetail();
    });
    bar.append(backBtn);
    if (state.modal.detailStack.length > 1) {
      const rootBtn = document.createElement("button");
      rootBtn.type = "button";
      rootBtn.className = "pq-loc-mini-btn";
      rootBtn.textContent = "回到地圖";
      rootBtn.addEventListener("click", () => {
        state.modal.detailStack = [];
        renderActiveDetail();
      });
      bar.append(rootBtn);
    }
    return bar;
  }

  function renderMonsterDetailInto(detail, monId, mapEntry, renderSeq) {
    detail.replaceChildren();
    detail.append(buildDetailBackBar(mapEntry));

    if (!state.detailCatalogsLoaded) {
      const loading = document.createElement("div");
      loading.className = "pq-map-empty";
      loading.textContent = "正在載入怪物詳細資料…";
      detail.append(loading);
      void ensureDetailCatalogs().then(() => {
        if (!state.modal.open || state.modal.detailRenderSeq !== renderSeq) return;
        renderActiveDetail();
      });
      return;
    }

    const model = buildMonsterDetailModel(monId, state.rawCatalogs);
    if (!model) {
      const emp = document.createElement("div");
      emp.className = "pq-map-empty";
      emp.textContent = `找不到怪物 #${monId} 的詳細資料。`;
      detail.append(emp);
      return;
    }

    const head = document.createElement("div");
    head.className = "pq-entity-head";
    const spriteWrap = document.createElement("div");
    spriteWrap.className = "pq-entity-art";
    spriteWrap.hidden = true;
    const spriteImg = document.createElement("img");
    spriteImg.className = "pq-entity-sprite";
    spriteImg.alt = model.name;
    spriteImg.addEventListener("error", () => { spriteWrap.hidden = true; });
    spriteWrap.append(spriteImg);

    const spritePath = `client/monster/${model.id}.png`;
    if (state.assetUrlCache.has(spritePath)) {
      const u = state.assetUrlCache.get(spritePath);
      if (u) { spriteImg.src = u; spriteWrap.hidden = false; }
    } else {
      void resolveLocalPackAssetUrl(spritePath).then((u) => {
        if (!u || !state.modal.open || state.modal.detailRenderSeq !== renderSeq || !spriteWrap.isConnected) return;
        spriteImg.src = u;
        spriteWrap.hidden = false;
      });
    }

    const info = document.createElement("div");
    info.className = "pq-entity-head-info";
    const titleRow = document.createElement("div");
    titleRow.className = "pq-entity-title-row";
    const nm = document.createElement("span");
    nm.className = "pq-map-detail-name";
    nm.textContent = model.name;
    titleRow.append(nm);
    if (model.kind === "mvp") {
      const b = document.createElement("span");
      b.className = "pq-loc-badge is-danger";
      b.textContent = "MVP";
      titleRow.append(b);
    } else if (model.kind === "boss") {
      const b = document.createElement("span");
      b.className = "pq-loc-badge is-warn";
      b.textContent = "Boss";
      titleRow.append(b);
    }
    const beh = document.createElement("span");
    beh.className = `pq-loc-badge${model.aggro ? " is-danger" : ""}`;
    beh.textContent = model.stationary ? "定點" : model.aggro ? "主動" : "被動";
    titleRow.append(beh);

    const sub = document.createElement("div");
    sub.className = "pq-map-detail-meta";
    sub.textContent = `#${model.id} · Lv.${model.lv} · ${model.raceLabel} · ${model.sizeLabel} · ${model.elementLabel}${model.elementLv}`;
    info.append(titleRow, sub);
    head.append(spriteWrap, info);
    detail.append(head);

    // Core stats grid
    if (model.hp != null) {
      const sec = document.createElement("div");
      sec.className = "pq-map-detail-sec";
      const st = document.createElement("div");
      st.className = "pq-map-detail-sec-title";
      st.textContent = "基本數值";
      const grid = document.createElement("div");
      grid.className = "pq-stat-grid";
      const rows = [
        ["HP", model.hp.toLocaleString()],
        ["ATK", model.atkMin === model.atkMax ? model.atkMin.toLocaleString() : `${model.atkMin.toLocaleString()}–${model.atkMax.toLocaleString()}`],
        ["DEF / MDEF", `${model.def} / ${model.mdef}`],
        ["命中 / 迴避", `${model.hit} / ${model.flee}`],
        ["Base EXP", model.baseExp.toLocaleString()],
        ["Job EXP", model.jobExp.toLocaleString()],
      ];
      if (model.mvpExp > 0) rows.push(["MVP EXP", model.mvpExp.toLocaleString()]);
      if (model.range) rows.push(["攻距 / 攻速", `${model.range} 格 · ${(model.attackDelay / 1000).toFixed(2)}s`]);
      for (const [k, v] of rows) {
        const cell = document.createElement("div");
        cell.className = "pq-stat-cell";
        const ck = document.createElement("span");
        ck.className = "pq-stat-k";
        ck.textContent = k;
        const cv = document.createElement("span");
        cv.className = "pq-stat-v";
        cv.textContent = v;
        cell.append(ck, cv);
        grid.append(cell);
      }
      sec.append(st, grid);
      if (model.stats) {
        const statLine = document.createElement("div");
        statLine.className = "pq-entity-subline";
        const keys = ["STR", "AGI", "VIT", "INT", "DEX", "LUK"];
        statLine.textContent = keys.map((k, i) => `${k} ${model.stats[i] ?? 0}`).join(" · ");
        sec.append(statLine);
      }
      detail.append(sec);
    }

    // Elemental weakness / resistance
    if (model.elementMods.length) {
      const sec = document.createElement("div");
      sec.className = "pq-map-detail-sec";
      const st = document.createElement("div");
      st.className = "pq-map-detail-sec-title";
      st.textContent = "受到各屬性攻擊倍率";
      const wrap = document.createElement("div");
      wrap.className = "pq-elem-grid";
      for (const em of model.elementMods) {
        const pill = document.createElement("span");
        pill.className = `pq-elem-pill${em.pct >= 150 ? " is-weak-hi" : em.pct > 100 ? " is-weak" : em.pct <= 25 ? " is-resist" : ""}`;
        pill.textContent = `${em.label} ${em.pct}%`;
        wrap.append(pill);
      }
      sec.append(st, wrap);
      detail.append(sec);
    }

    // Drops (clickable -> opens Item Detail!)
    const renderDropList = (titleText, list) => {
      if (!list.length) return;
      const sec = document.createElement("div");
      sec.className = "pq-map-detail-sec";
      const st = document.createElement("div");
      st.className = "pq-map-detail-sec-title";
      st.textContent = titleText;
      const ul = document.createElement("div");
      ul.className = "pq-entity-list";
      for (const d of list) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `pq-entity-row${d.isCard ? " is-card" : ""}`;
        btn.title = "點擊查看道具詳細資訊";
        const left = document.createElement("span");
        left.className = "pq-entity-row-l";
        const ico = document.createElement("img");
        ico.className = "pq-mini-ico";
        ico.alt = "";
        ico.hidden = true;
        const itemPath = `client/item/${d.id}.png`;
        if (state.assetUrlCache.has(itemPath)) {
          const u = state.assetUrlCache.get(itemPath);
          if (u) { ico.src = u; ico.hidden = false; }
        } else {
          void resolveLocalPackAssetUrl(itemPath).then((u) => {
            if (!u || !state.modal.open || state.modal.detailRenderSeq !== renderSeq || !ico.isConnected) return;
            ico.src = u;
            ico.hidden = false;
          });
        }
        const label = document.createElement("span");
        label.className = "pq-entity-row-name";
        label.textContent = d.name;
        left.append(ico, label);
        const rate = document.createElement("span");
        rate.className = "pq-entity-row-r";
        rate.textContent = d.rateText;
        btn.append(left, rate);
        btn.addEventListener("click", () => pushDetailView({ type: "item", id: d.id }));
        ul.append(btn);
      }
      sec.append(st, ul);
      detail.append(sec);
    };

    renderDropList(`掉落與卡片（${model.drops.length} 項，點選看詳情）`, model.drops);
    renderDropList(`MVP 獎勵（${model.mvpDrops.length} 項）`, model.mvpDrops);

    // Spawn maps
    if (model.maps.length) {
      const sec = document.createElement("div");
      sec.className = "pq-map-detail-sec";
      const st = document.createElement("div");
      st.className = "pq-map-detail-sec-title";
      st.textContent = `出沒地圖（${model.maps.length} 張）`;
      const ul = document.createElement("div");
      ul.className = "pq-entity-list";
      for (const mp of model.maps) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pq-entity-row";
        btn.title = "點擊查看這張地圖資訊";
        const l = document.createElement("span");
        l.className = "pq-entity-row-name";
        l.textContent = mp.name;
        const r = document.createElement("span");
        r.className = "pq-entity-row-r";
        r.textContent = mp.respawnText ? `重生 ${mp.respawnText}` : (mp.region || mp.id);
        btn.append(l, r);
        btn.addEventListener("click", () => selectMapInActiveModal(mp.id));
        ul.append(btn);
      }
      sec.append(st, ul);
      detail.append(sec);
    }
  }

  function renderItemDetailInto(detail, itemId, mapEntry, renderSeq) {
    detail.replaceChildren();
    detail.append(buildDetailBackBar(mapEntry));

    if (!state.detailCatalogsLoaded) {
      const loading = document.createElement("div");
      loading.className = "pq-map-empty";
      loading.textContent = "正在載入道具詳細資料…";
      detail.append(loading);
      void ensureDetailCatalogs().then(() => {
        if (!state.modal.open || state.modal.detailRenderSeq !== renderSeq) return;
        renderActiveDetail();
      });
      return;
    }

    const model = buildItemDetailModel(itemId, state.rawCatalogs);
    if (!model) {
      const emp = document.createElement("div");
      emp.className = "pq-map-empty";
      emp.textContent = `找不到道具 #${itemId} 的詳細資料。`;
      detail.append(emp);
      return;
    }

    const head = document.createElement("div");
    head.className = "pq-entity-head";
    const icoWrap = document.createElement("div");
    icoWrap.className = "pq-entity-art is-item";
    icoWrap.hidden = true;
    const icoImg = document.createElement("img");
    icoImg.className = "pq-entity-item-ico";
    icoImg.alt = model.name;
    icoImg.addEventListener("error", () => { icoWrap.hidden = true; });
    icoWrap.append(icoImg);

    const itemPath = `client/item/${model.id}.png`;
    if (state.assetUrlCache.has(itemPath)) {
      const u = state.assetUrlCache.get(itemPath);
      if (u) { icoImg.src = u; icoWrap.hidden = false; }
    } else {
      void resolveLocalPackAssetUrl(itemPath).then((u) => {
        if (!u || !state.modal.open || state.modal.detailRenderSeq !== renderSeq || !icoWrap.isConnected) return;
        icoImg.src = u;
        icoWrap.hidden = false;
      });
    }

    const info = document.createElement("div");
    info.className = "pq-entity-head-info";
    const titleRow = document.createElement("div");
    titleRow.className = "pq-entity-title-row";
    const nm = document.createElement("span");
    nm.className = "pq-map-detail-name";
    nm.textContent = `${model.name}${model.cardSlots > 0 ? ` [${model.cardSlots}]` : ""}`;
    titleRow.append(nm);
    const catBadge = document.createElement("span");
    catBadge.className = `pq-loc-badge${model.category === "card" ? " is-accent" : ""}`;
    catBadge.textContent = model.categoryLabel;
    titleRow.append(catBadge);

    const sub = document.createElement("div");
    sub.className = "pq-map-detail-meta";
    const subParts = [`#${model.id}`, `重量 ${model.weight}`];
    if (model.noSell) subParts.push("不可販售");
    else subParts.push(`賣店 ${model.sell.toLocaleString()} z`);
    if (model.noTrade) subParts.push("不可交易");
    sub.textContent = subParts.join(" · ");
    info.append(titleRow, sub);
    head.append(icoWrap, info);
    detail.append(head);

    if (model.desc) {
      const descBox = document.createElement("div");
      descBox.className = "pq-item-desc";
      descBox.textContent = model.desc;
      detail.append(descBox);
    }

    // Structured specs
    const specs = [];
    if (model.slotLabels.length) specs.push(["裝備位置", model.slotLabels.join(" / ")]);
    if (model.weaponTypeLabel) specs.push(["武器類型", model.weaponTypeLabel]);
    if (model.slotTypeLabel) specs.push(["鑲嵌位置", model.slotTypeLabel]);
    if (model.atk != null && model.atk > 0) specs.push(["攻擊力", String(model.atk)]);
    if (model.def != null && model.category === "equipment") specs.push(["防禦力", String(model.def)]);
    if (model.wLv > 0) specs.push(["武器等級", `Lv.${model.wLv}`]);
    if (model.eleLabel) specs.push(["屬性", model.eleLabel]);
    if (model.equipLv > 0) specs.push(["裝備等級", `Lv.${model.equipLv} 以上`]);
    if (model.useLv > 0) specs.push(["使用等級", `Lv.${model.useLv} 以上`]);
    if (model.category === "equipment") specs.push(["插槽 / 精煉", `${model.cardSlots} 洞 · ${model.refineable ? "可精煉" : "不可精煉"}`]);
    if (model.jobsLabel) specs.push(["可裝備職業", model.jobsLabel]);
    if (model.buy > 0) specs.push(["商店買價", `${model.buy.toLocaleString()} Zeny`]);

    if (specs.length) {
      const sec = document.createElement("div");
      sec.className = "pq-map-detail-sec";
      const st = document.createElement("div");
      st.className = "pq-map-detail-sec-title";
      st.textContent = "道具規格";
      const tbl = document.createElement("div");
      tbl.className = "pq-spec-list";
      for (const [k, v] of specs) {
        const row = document.createElement("div");
        row.className = "pq-spec-row";
        const rk = document.createElement("span");
        rk.className = "pq-spec-k";
        rk.textContent = k;
        const rv = document.createElement("span");
        rv.className = "pq-spec-v";
        rv.textContent = v;
        row.append(rk, rv);
        tbl.append(row);
      }
      sec.append(st, tbl);
      detail.append(sec);
    }

    // Drop sources (clickable -> opens Monster Detail!)
    if (model.sources.length) {
      const sec = document.createElement("div");
      sec.className = "pq-map-detail-sec";
      const st = document.createElement("div");
      st.className = "pq-map-detail-sec-title";
      st.textContent = `掉落來源（${model.sources.length} 隻怪物，點選看怪物）`;
      const ul = document.createElement("div");
      ul.className = "pq-entity-list";
      for (const src of model.sources.slice(0, 30)) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pq-entity-row";
        btn.title = "點擊查看怪物詳細資訊";
        const l = document.createElement("div");
        l.className = "pq-entity-row-col";
        const nmLine = document.createElement("span");
        nmLine.className = "pq-entity-row-name";
        nmLine.textContent = `${src.monsterKind === "mvp" ? "[MVP] " : src.monsterKind === "boss" ? "[Boss] " : ""}${src.monsterName} Lv.${src.monsterLv}`;
        l.append(nmLine);
        if (src.maps.length) {
          const mapLine = document.createElement("span");
          mapLine.className = "pq-entity-row-sub";
          mapLine.textContent = src.maps.slice(0, 2).map((m) => m.name).join("、") + (src.maps.length > 2 ? ` 等 ${src.maps.length} 張` : "");
          l.append(mapLine);
        }
        const r = document.createElement("span");
        r.className = "pq-entity-row-r";
        r.textContent = `${src.isMvpDrop ? "MVP " : ""}${src.rateText}`;
        btn.append(l, r);
        btn.addEventListener("click", () => pushDetailView({ type: "monster", id: src.monsterId }));
        ul.append(btn);
      }
      sec.append(st, ul);
      detail.append(sec);
    }
  }

  function renderActiveDetail() {
    const entry = state.mapEntryById.get(state.modal.selectedId) || null;
    renderMapModalDetail(entry);
  }

  function renderMapModalDetail(entry) {
    const detail = state.modal.detailEl;
    if (!detail) return;
    const renderSeq = ++state.modal.detailRenderSeq;
    const topView = state.modal.detailStack[state.modal.detailStack.length - 1] || null;
    if (topView?.type === "monster") {
      renderMonsterDetailInto(detail, topView.id, entry, renderSeq);
      return;
    }
    if (topView?.type === "item") {
      renderItemDetailInto(detail, topView.id, entry, renderSeq);
      return;
    }

    detail.replaceChildren();
    const curMapId = String(state.snapshot?.mapId || "");
    const dead = state.snapshot?.activity === "dead";

    if (!entry) {
      const emp = document.createElement("div");
      emp.className = "pq-map-empty";
      emp.textContent = state.mapEntries.length === 0
        ? "正在載入地圖目錄…"
        : "請從左側選擇一張地圖查看怪物、掉落與傳送費。";
      detail.append(emp);
      if (state.modal.footInfoEl) state.modal.footInfoEl.textContent = "雙擊地圖或點擊「立即前往」即可傳送";
      if (state.modal.goBtnEl) {
        state.modal.goBtnEl.disabled = true;
        state.modal.goBtnEl.textContent = "立即前往";
      }
      return;
    }

    const feeInfo = computeMapWarpFee(entry, state.snapshot);
    const pop = state.population[entry.id];
    const isHere = entry.id === curMapId;

    const head = document.createElement("div");
    head.className = "pq-map-detail-head";
    const nm = document.createElement("div");
    nm.className = "pq-map-detail-name";
    nm.textContent = entry.name;
    const meta = document.createElement("div");
    meta.className = "pq-map-detail-meta";
    const metaParts = [
      entry.region,
      entry.id,
      entry.isTown ? "城鎮" : (entry.maxLv ? `Lv.${entry.minLv === entry.maxLv ? entry.maxLv : `${entry.minLv}~${entry.maxLv}`}` : "安全區"),
    ];
    if (pop && pop[0] > 0) metaParts.push(`${pop[0]}人${pop[1] > 0 ? `（${pop[1]}在線）` : ""}`);
    meta.textContent = metaParts.join(" · ");
    head.append(nm, meta);
    detail.append(head);

    // Map preview image (directly above 傳送費用)
    const thumbBox = document.createElement("figure");
    thumbBox.className = "pq-map-thumb-box";
    thumbBox.setAttribute("data-pq-map-thumb", "1");
    thumbBox.hidden = true;
    const thumbImg = document.createElement("img");
    thumbImg.className = "pq-map-thumb-img";
    thumbImg.alt = entry.name;
    thumbImg.decoding = "async";
    thumbImg.title = "點擊放大／還原地圖預覽";
    thumbImg.addEventListener("click", () => {
      thumbBox.classList.toggle("is-zoomed");
    });
    thumbImg.addEventListener("error", () => {
      thumbBox.hidden = true;
    });
    const thumbCap = document.createElement("figcaption");
    thumbCap.className = "pq-map-thumb-cap";
    thumbCap.hidden = true;
    thumbBox.append(thumbImg, thumbCap);
    detail.append(thumbBox);

    const applyThumb = (thumb) => {
      if (!thumb || !thumb.url) {
        thumbBox.hidden = true;
        return;
      }
      thumbBox.classList.toggle("is-scene", Boolean(thumb.isScene));
      thumbImg.src = thumb.url;
      if (thumb.isScene) {
        thumbCap.textContent = "場景預覽（無小地圖）";
        thumbCap.hidden = false;
      } else {
        thumbCap.textContent = "";
        thumbCap.hidden = true;
      }
      thumbBox.hidden = false;
    };

    if (state.thumbUrlCache.has(entry.id)) {
      applyThumb(state.thumbUrlCache.get(entry.id));
    } else {
      void resolveMapThumbUrl(entry.id).then((thumb) => {
        if (!state.modal.open || state.modal.detailRenderSeq !== renderSeq || !thumbBox.isConnected) return;
        applyThumb(thumb);
      });
    }

    // Cost block
    const costSec = document.createElement("div");
    costSec.className = "pq-map-detail-sec";
    const costTitle = document.createElement("div");
    costTitle.className = "pq-map-detail-sec-title";
    costTitle.textContent = "傳送費用";
    const costVal = document.createElement("div");
    costVal.className = `pq-map-fee${feeInfo.portalReady ? " is-portal" : feeInfo.fee <= 0 ? " is-free" : feeInfo.shortZeny > 0 ? " is-short" : ""}`;
    costVal.textContent = isHere
      ? "目前已在此地圖"
      : feeInfo.portalReady
        ? "使用傳送之陣（消耗藍色魔力礦石 ×1，免 Zeny）"
        : feeInfo.fee <= 0
          ? feeInfo.label
          : feeInfo.shortZeny > 0
            ? `${feeInfo.fee.toLocaleString()} Zeny（身上不足，還差 ${feeInfo.shortZeny.toLocaleString()} z）`
            : `${feeInfo.fee.toLocaleString()} Zeny`;
    costSec.append(costTitle, costVal);
    detail.append(costSec);

    // Monsters (clickable chips -> Monster Detail!)
    if (entry.monsters.length > 0) {
      const monSec = document.createElement("div");
      monSec.className = "pq-map-detail-sec";
      const monTitle = document.createElement("div");
      monTitle.className = "pq-map-detail-sec-title";
      monTitle.textContent = `出沒怪物（${entry.monsters.length} 種，點選看詳情）`;
      const wrap = document.createElement("div");
      wrap.className = "pq-map-chip-wrap";
      for (const m of entry.monsters.slice(0, 30)) {
        const ch = document.createElement("button");
        ch.type = "button";
        ch.className = `pq-map-chip is-clickable${m.kind === "mvp" ? " is-mvp" : m.kind === "boss" ? " is-boss" : ""}`;
        ch.dataset.monsterId = String(m.id);
        ch.title = "點擊查看怪物詳細資訊與掉落";
        ch.textContent = `${m.kind === "mvp" ? "MVP " : m.kind === "boss" ? "Boss " : ""}${m.name}${m.lv ? ` Lv.${m.lv}` : ""}`;
        ch.addEventListener("click", () => pushDetailView({ type: "monster", id: m.id }));
        wrap.append(ch);
      }
      monSec.append(monTitle, wrap);
      detail.append(monSec);
    }

    // Notable drops (clickable chips -> Item Detail!)
    if (entry.drops.length > 0) {
      const dropSec = document.createElement("div");
      dropSec.className = "pq-map-detail-sec";
      const dropTitle = document.createElement("div");
      dropTitle.className = "pq-map-detail-sec-title";
      dropTitle.textContent = `主要掉落 / 卡片（${entry.drops.length} 項，點選看詳情）`;
      const wrap = document.createElement("div");
      wrap.className = "pq-map-chip-wrap";
      const matchedDropIds = new Set(
        state.modal.mode === "picker" && state.modal.query.trim()
          ? findMatchedDrops(entry, state.modal.query).map((d) => d.id)
          : []
      );
      const orderedDrops = matchedDropIds.size
        ? [
          ...entry.drops.filter((d) => matchedDropIds.has(d.id)),
          ...entry.drops.filter((d) => !matchedDropIds.has(d.id)),
        ]
        : entry.drops;
      const limit = (state.modal.mode === "info" || state.modal.showAllDrops)
        ? orderedDrops.length
        : Math.max(18, matchedDropIds.size);
      for (const d of orderedDrops.slice(0, limit)) {
        const ch = document.createElement("button");
        ch.type = "button";
        const isHit = matchedDropIds.has(d.id);
        ch.className = `pq-map-chip is-clickable${d.isCard ? " is-card" : ""}${isHit ? " is-hit" : ""}`;
        ch.dataset.itemId = String(d.id);
        const rateTxt = d.rate ? formatDropRate(d.rate) : "";
        ch.title = `點擊查看道具詳細資訊${rateTxt ? `（最高基準掉率 ${rateTxt}）` : ""}`;
        ch.textContent = `${d.name}${rateTxt ? ` ${rateTxt}` : ""}`;
        ch.addEventListener("click", () => pushDetailView({ type: "item", id: d.id }));
        wrap.append(ch);
      }
      if (orderedDrops.length > limit) {
        const moreBtn = document.createElement("button");
        moreBtn.type = "button";
        moreBtn.className = "pq-map-chip is-clickable is-more";
        moreBtn.textContent = `+ 展開其餘 ${orderedDrops.length - limit} 項`;
        moreBtn.addEventListener("click", () => {
          state.modal.showAllDrops = true;
          renderActiveDetail();
        });
        wrap.append(moreBtn);
      }
      dropSec.append(dropTitle, wrap);
      detail.append(dropSec);
    }

    if (state.modal.footInfoEl) {
      state.modal.footInfoEl.textContent = isHere
        ? "目前已經在這張地圖"
        : dead
          ? "死亡狀態無法傳送"
          : "立即到達、不回復 HP/SP；戰鬥中選圖會中斷目前戰鬥";
    }
    if (state.modal.goBtnEl) {
      state.modal.goBtnEl.disabled = Boolean(isHere || dead || state.busy || feeInfo.shortZeny > 0);
      state.modal.goBtnEl.textContent = isHere ? "已在此地圖" : `立即前往「${entry.name}」`;
    }
  }

  function renderMapModalBody() {
    if (!state.modal.open || !state.modal.listEl) return;
    const curMapId = String(state.snapshot?.mapId || "");
    const quickSet = getQuickMapSet();

    for (const [k, btn] of state.modal.tabBtns.entries()) {
      btn.classList.toggle("is-active", state.modal.tab === k);
    }

    // Populate region selector once entries arrive
    if (state.modal.regionSelEl) {
      const regions = [...new Set(state.mapEntries.map((e) => e.region))];
      const curOpts = state.modal.regionSelEl.options.length;
      if (curOpts !== regions.length + 1) {
        state.modal.regionSelEl.replaceChildren();
        const allOpt = document.createElement("option");
        allOpt.value = "";
        allOpt.textContent = `全部區域 (${state.mapEntries.length})`;
        state.modal.regionSelEl.append(allOpt);
        for (const r of regions) {
          const opt = document.createElement("option");
          opt.value = r;
          opt.textContent = r;
          state.modal.regionSelEl.append(opt);
        }
      }
      state.modal.regionSelEl.value = state.modal.region;
    }

    const filtered = filterMapPickerEntries(state.mapEntries, {
      tab: state.modal.tab,
      region: state.modal.region,
      query: state.modal.query,
      favSet: state.favMaps,
      quickSet,
    });

    if (!filtered.some((e) => e.id === state.modal.selectedId)) {
      const firstOther = filtered.find((e) => e.id !== curMapId) || filtered[0] || null;
      state.modal.selectedId = firstOther ? firstOther.id : "";
    }
    updateMobileSwitcherLabels(filtered.length);

    const listEl = state.modal.listEl;
    const prevScroll = listEl.scrollTop;
    listEl.replaceChildren();

    if (!filtered.length) {
      const emp = document.createElement("div");
      emp.className = "pq-map-empty";
      emp.textContent = state.mapEntries.length === 0
        ? "正在載入地圖目錄…"
        : state.modal.tab === "quick"
          ? "尚無常用／收藏地圖，可點地圖左側的 ☆ 加入收藏。"
          : "找不到符合條件的地圖。";
      listEl.append(emp);
      renderMapModalDetail(null);
      return;
    }

    const grouped = new Map();
    const useFlat = Boolean(state.modal.query.trim() || state.modal.tab === "quick" || state.modal.tab === "mvp");
    if (useFlat) {
      const sorted = state.modal.tab === "quick"
        ? filtered.slice().sort((a, b) => {
          const score = (m) => (state.favMaps.has(m.id) ? 0 : m.id === state.snapshot?.saveMap ? 1 : 2);
          return score(a) - score(b) || a.name.localeCompare(b.name, "zh-Hant");
        })
        : filtered;
      grouped.set("", sorted);
    } else {
      for (const m of filtered) {
        if (!grouped.has(m.region)) grouped.set(m.region, []);
        grouped.get(m.region).push(m);
      }
    }

    const frag = document.createDocumentFragment();
    for (const [regionName, rows] of grouped.entries()) {
      if (regionName) {
        const hd = document.createElement("div");
        hd.className = "pq-map-region-hd";
        const sp1 = document.createElement("span");
        sp1.textContent = regionName;
        const sp2 = document.createElement("span");
        const rMin = rows.reduce((acc, r) => (r.minLv > 0 ? Math.min(acc, r.minLv) : acc), Infinity);
        const rMax = rows.reduce((acc, r) => Math.max(acc, r.maxLv || 0), 0);
        sp2.textContent = (rMax > 0 && Number.isFinite(rMin))
          ? `Lv.${rMin === rMax ? rMax : `${rMin}~${rMax}`} · ${rows.length} 張`
          : `${rows.length} 張`;
        hd.append(sp1, sp2);
        frag.append(hd);
      }

      for (const m of rows) {
        const feeInfo = computeMapWarpFee(m, state.snapshot);
        const pop = state.population[m.id];
        const isHere = m.id === curMapId;
        const isSelected = m.id === state.modal.selectedId;
        const isFav = state.favMaps.has(m.id);

        const row = document.createElement("div");
        row.className = `pq-map-row${isSelected ? " is-selected" : ""}${isHere ? " is-here" : ""}`;
        row.dataset.mapId = m.id;

        const star = document.createElement("button");
        star.type = "button";
        star.className = `pq-map-star${isFav ? " is-fav" : ""}`;
        star.textContent = isFav ? "★" : "☆";
        star.title = isFav ? "取消常用收藏" : "加入常用收藏";
        star.addEventListener("click", (e) => {
          e.stopPropagation();
          toggleFavMap(m.id);
        });

        const main = document.createElement("div");
        main.className = "pq-map-row-main";
        const titleRow = document.createElement("div");
        titleRow.className = "pq-map-row-title";
        const nameEl = document.createElement("span");
        nameEl.className = "pq-map-row-name";
        nameEl.textContent = m.name;
        titleRow.append(nameEl);
        if (isHere) {
          const b = document.createElement("span");
          b.className = "pq-loc-badge is-accent";
          b.textContent = "在此";
          titleRow.append(b);
        }
        if (m.hasMvp) {
          const b = document.createElement("span");
          b.className = "pq-loc-badge is-danger";
          b.textContent = "MVP";
          b.title = m.mvpNames.join("、");
          titleRow.append(b);
        }
        if (feeInfo.isMemo) {
          const b = document.createElement("span");
          b.className = "pq-loc-badge is-accent";
          b.textContent = "陣";
          b.title = "已記錄在傳送之陣";
          titleRow.append(b);
        }

        const sub = document.createElement("div");
        sub.className = "pq-map-row-sub";
        const subParts = [];
        if (useFlat && m.region) subParts.push(m.region);
        if (m.isTown) subParts.push("城鎮");
        else if (m.maxLv) subParts.push(`Lv.${m.minLv === m.maxLv ? m.maxLv : `${m.minLv}~${m.maxLv}`}`);
        if (m.mvpNames.length) subParts.push(m.mvpNames.slice(0, 2).join("、"));
        sub.textContent = subParts.join(" · ");
        main.append(titleRow, sub);
        if (state.modal.query.trim()) {
          const dropHits = findMatchedDrops(m, state.modal.query);
          if (dropHits.length > 0) {
            const dh = document.createElement("div");
            dh.className = "pq-map-row-drop-hit";
            dh.textContent = `掉落：${dropHits.slice(0, 2).map((d) => `${d.name}${d.rate ? ` ${formatDropRate(d.rate)}` : ""}`).join("、")}${dropHits.length > 2 ? ` 等 ${dropHits.length} 項` : ""}`;
            main.append(dh);
          }
        }

        const right = document.createElement("div");
        right.className = "pq-map-row-right";
        const feeEl = document.createElement("span");
        feeEl.className = `pq-map-fee${feeInfo.portalReady ? " is-portal" : feeInfo.fee <= 0 ? " is-free" : feeInfo.shortZeny > 0 ? " is-short" : ""}`;
        feeEl.textContent = isHere ? "—" : feeInfo.label;
        right.append(feeEl);
        if (pop && pop[0] > 0) {
          const popEl = document.createElement("span");
          popEl.className = "pq-map-pop";
          popEl.textContent = `${pop[0]}人`;
          if (pop[1] > 0) {
            const onSp = document.createElement("span");
            onSp.className = "pq-map-pop-on";
            onSp.textContent = `(${pop[1]})`;
            popEl.append(onSp);
          }
          right.append(popEl);
        }

        row.append(star, main, right);
        row.addEventListener("click", () => {
          state.modal.selectedId = m.id;
          state.modal.detailStack = [];
          state.modal.showAllDrops = false;
          for (const el of listEl.querySelectorAll(".pq-map-row.is-selected")) el.classList.remove("is-selected");
          row.classList.add("is-selected");
          updateMobileSwitcherLabels();
          renderMapModalDetail(m);
          if (isNarrowViewport()) setModalMobileView("detail");
        });
        row.addEventListener("dblclick", () => void executeModalWarp(m));
        frag.append(row);
      }
    }

    listEl.append(frag);
    listEl.scrollTop = prevScroll;
    renderMapModalDetail(state.mapEntryById.get(state.modal.selectedId) || null);
  }

  function renderMapInfoBody() {
    if (!state.modal.open || state.modal.mode !== "info") return;
    renderActiveDetail();
  }

  function openMapInfoModal(mapId) {
    const targetId = String(mapId || state.snapshot?.mapId || "").trim();
    if (state.modal.open) closeMapModal();
    state.modal.open = true;
    state.modal.mode = "info";
    state.modal.selectedId = targetId;
    state.modal.detailStack = [];
    state.modal.showAllDrops = true;

    const backdrop = document.createElement("div");
    backdrop.className = "pq-map-modal-backdrop";
    backdrop.setAttribute("data-pq-map-modal", "1");
    backdrop.setAttribute("data-pq-map-info-modal", "1");
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeMapModal();
    });

    const dialog = document.createElement("div");
    dialog.className = "pq-map-modal is-info-mode";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", "地圖資訊");

    const head = document.createElement("div");
    head.className = "pq-map-modal-head";
    const headL = document.createElement("div");
    headL.className = "pq-map-modal-head-l";
    const title = document.createElement("span");
    title.className = "pq-map-modal-title";
    title.textContent = "地圖資訊";
    headL.append(title);
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "pq-map-modal-close";
    closeBtn.textContent = "關閉 ✕";
    closeBtn.addEventListener("click", closeMapModal);
    head.append(headL, closeBtn);

    const detailPane = document.createElement("div");
    detailPane.className = "pq-map-detail-pane is-full";

    const foot = document.createElement("div");
    foot.className = "pq-map-modal-foot";
    const footInfo = document.createElement("span");
    footInfo.className = "pq-map-foot-info";
    const footActs = document.createElement("div");
    footActs.className = "pq-map-foot-acts";

    const switchBtn = document.createElement("button");
    switchBtn.type = "button";
    switchBtn.className = "pq-loc-mini-btn";
    switchBtn.textContent = "切換其他地圖";
    switchBtn.addEventListener("click", () => {
      closeMapModal();
      openMapModal();
    });

    const goBtn = document.createElement("button");
    goBtn.type = "button";
    goBtn.className = "pq-map-go-btn";
    goBtn.textContent = "已在此地圖";
    goBtn.disabled = true;
    goBtn.addEventListener("click", () => {
      const sel = state.mapEntryById.get(state.modal.selectedId);
      if (sel) void executeModalWarp(sel);
    });

    footActs.append(switchBtn, goBtn);
    foot.append(footInfo, footActs);
    dialog.append(head, detailPane, foot);
    backdrop.append(dialog);
    document.body.append(backdrop);

    state.modal.backdropEl = backdrop;
    state.modal.listEl = null;
    state.modal.detailEl = detailPane;
    state.modal.footInfoEl = footInfo;
    state.modal.goBtnEl = goBtn;
    state.modal.regionSelEl = null;
    state.modal.searchEl = null;

    document.addEventListener("keydown", onModalKeyDown, true);
    void loadMapCatalog({ force: state.mapEntries.length === 0 });
    void ensureDetailCatalogs();
    void refreshMapPopulation();
    renderMapInfoBody();
  }

  function openMapModal() {
    if (state.modal.open && state.modal.mode === "picker") {
      closeMapModal();
      return;
    }
    if (state.modal.open) closeMapModal();
    state.modal.open = true;
    state.modal.mode = "picker";
    state.modal.mobileView = "list";
    state.modal.query = "";
    state.modal.selectedId = "";
    state.modal.detailStack = [];
    state.modal.showAllDrops = false;

    const backdrop = document.createElement("div");
    backdrop.className = "pq-map-modal-backdrop";
    backdrop.setAttribute("data-pq-map-modal", "1");
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeMapModal();
    });

    const dialog = document.createElement("div");
    dialog.className = "pq-map-modal";
    dialog.dataset.mobileView = "list";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", "選擇前往地圖");

    const head = document.createElement("div");
    head.className = "pq-map-modal-head";
    const headL = document.createElement("div");
    headL.className = "pq-map-modal-head-l";
    const title = document.createElement("span");
    title.className = "pq-map-modal-title";
    title.textContent = "選擇前往地圖";
    const curBadge = document.createElement("span");
    curBadge.className = "pq-loc-badge is-accent";
    const curMapId = String(state.snapshot?.mapId || "");
    curBadge.textContent = curMapId ? `目前：${mapNameOf(curMapId)}` : "快速選圖";
    headL.append(title, curBadge);
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "pq-map-modal-close";
    closeBtn.textContent = "關閉 ✕";
    closeBtn.addEventListener("click", closeMapModal);
    head.append(headL, closeBtn);

    const controls = document.createElement("div");
    controls.className = "pq-map-modal-controls";
    const searchRow = document.createElement("div");
    searchRow.className = "pq-map-search-row";
    const searchIn = document.createElement("input");
    searchIn.type = "search";
    searchIn.className = "pq-map-search-in";
    searchIn.placeholder = "搜尋地圖、區域、怪物或掉落物（例如：巴風特、深淵騎士卡片、神之金屬）…";
    searchIn.addEventListener("input", () => {
      state.modal.query = searchIn.value;
      if (isNarrowViewport()) setModalMobileView("list");
      renderMapModalBody();
    });
    searchRow.append(searchIn);

    const tabsRow = document.createElement("div");
    tabsRow.className = "pq-map-tabs";
    state.modal.tabBtns.clear();
    const TAB_DEFS = [
      ["all", "全部"],
      ["quick", "★ 常用"],
      ["town", "城鎮"],
      ["hunt", "練功／地城"],
      ["mvp", "有 MVP"],
    ];
    for (const [id, lbl] of TAB_DEFS) {
      const tb = document.createElement("button");
      tb.type = "button";
      tb.className = `pq-map-tab${state.modal.tab === id ? " is-active" : ""}`;
      tb.textContent = lbl;
      tb.addEventListener("click", () => {
        state.modal.tab = id;
        if (isNarrowViewport()) setModalMobileView("list");
        renderMapModalBody();
      });
      state.modal.tabBtns.set(id, tb);
      tabsRow.append(tb);
    }

    const regionSel = document.createElement("select");
    regionSel.className = "pq-map-region-select";
    regionSel.setAttribute("aria-label", "篩選區域");
    regionSel.addEventListener("change", () => {
      state.modal.region = regionSel.value;
      if (isNarrowViewport()) setModalMobileView("list");
      renderMapModalBody();
    });
    tabsRow.append(regionSel);
    controls.append(searchRow, tabsRow);

    const mobileBar = document.createElement("div");
    mobileBar.className = "pq-map-mobile-bar";
    const mobileListBtn = document.createElement("button");
    mobileListBtn.type = "button";
    mobileListBtn.className = "pq-map-mobile-btn is-active";
    mobileListBtn.textContent = "地圖清單";
    mobileListBtn.addEventListener("click", () => setModalMobileView("list"));
    const mobileDetailBtn = document.createElement("button");
    mobileDetailBtn.type = "button";
    mobileDetailBtn.className = "pq-map-mobile-btn";
    mobileDetailBtn.textContent = "地圖詳情";
    mobileDetailBtn.addEventListener("click", () => setModalMobileView("detail"));
    mobileBar.append(mobileListBtn, mobileDetailBtn);

    const body = document.createElement("div");
    body.className = "pq-map-modal-body";
    const listPane = document.createElement("div");
    listPane.className = "pq-map-list-pane";
    const detailPane = document.createElement("div");
    detailPane.className = "pq-map-detail-pane";
    body.append(listPane, detailPane);

    const foot = document.createElement("div");
    foot.className = "pq-map-modal-foot";
    const footInfo = document.createElement("span");
    footInfo.className = "pq-map-foot-info";
    const footActs = document.createElement("div");
    footActs.className = "pq-map-foot-acts";

    const nativeFallbackBtn = document.createElement("button");
    nativeFallbackBtn.type = "button";
    nativeFallbackBtn.className = "pq-loc-mini-btn";
    nativeFallbackBtn.textContent = "原版選圖";
    nativeFallbackBtn.title = "改用遊戲原生側欄選圖器";
    nativeFallbackBtn.addEventListener("click", () => {
      closeMapModal();
      const liveBtn = state.shell?.latestActions?.picker;
      if (liveBtn?.isConnected && !liveBtn.disabled) liveBtn.click();
    });

    const goBtn = document.createElement("button");
    goBtn.type = "button";
    goBtn.className = "pq-map-go-btn";
    goBtn.textContent = "立即前往";
    goBtn.disabled = true;
    goBtn.addEventListener("click", () => {
      const sel = state.mapEntryById.get(state.modal.selectedId);
      if (sel) void executeModalWarp(sel);
    });
    footActs.append(nativeFallbackBtn, goBtn);
    foot.append(footInfo, footActs);

    dialog.append(head, controls, mobileBar, body, foot);
    backdrop.append(dialog);
    document.body.append(backdrop);

    state.modal.backdropEl = backdrop;
    state.modal.dialogEl = dialog;
    state.modal.mobileListBtnEl = mobileListBtn;
    state.modal.mobileDetailBtnEl = mobileDetailBtn;
    state.modal.listEl = listPane;
    state.modal.detailEl = detailPane;
    state.modal.footInfoEl = footInfo;
    state.modal.goBtnEl = goBtn;
    state.modal.regionSelEl = regionSel;
    state.modal.searchEl = searchIn;

    document.addEventListener("keydown", onModalKeyDown, true);
    void loadMapCatalog({ force: state.mapEntries.length === 0 });
    void ensureDetailCatalogs();
    void refreshMapPopulation();
    renderMapModalBody();
    requestAnimationFrame(() => searchIn.focus());
  }

  // Extract structured data from hidden native React children (never mutates React nodes!)
  function readNativeBodyData(bodyEl) {
    const out = {
      mapName: "",
      saveName: "",
      nativeMemoEl: null,
      memoHeader: "",
      memoHint: "",
      memoSlots: [],
      actionButtons: { setSave: null, goSave: null, drops: null, picker: null },
      pickerOpen: false,
      pickerDrawerEl: null,
      nativeRotEl: null,
      rotStatus: "",
      rotItems: [],
      mvpLastKill: [],
      bossRows: [],
      eventLines: [],
      ratesText: "",
      activityText: "",
      targetText: "",
      targetBarText: "",
      alerts: [],
      ailments: [],
      buffLines: [],
    };

    for (const child of bodyEl.children) {
      if (child.hasAttribute?.("data-pq-loc-shell")) continue;

      if (isNativeMapPickerDrawer(child)) {
        out.pickerDrawerEl = child;
        continue;
      }

      const aria = child.getAttribute?.("aria-label") || "";
      if (aria === "地圖輪替") {
        out.nativeRotEl = child;
        const spans = child.querySelectorAll(":scope > div > span");
        out.rotStatus = (spans?.[1]?.textContent || "").trim();
        const liEls = [...child.querySelectorAll("details ul > li")];
        out.rotItems = liEls.map((li, idx) => {
          const rawName = (li.querySelector(":scope > span")?.textContent || "").trim();
          const isCurrent = rawName.endsWith("（目前）");
          const label = rawName.replace(/（目前）$/, "").trim();
          const mvpLines = [...li.querySelectorAll("div > div")].map((d) => (d.textContent || "").trim()).filter(Boolean);
          return { index: idx, label, isCurrent, mvpLines };
        });
        continue;
      }
      if (aria === "MVP 最後一次擊殺") {
        out.mvpLastKill = [...child.querySelectorAll("li")].map((li) => (li.textContent || "").trim()).filter(Boolean);
        continue;
      }
      if (aria === "眼前的 Boss 血量") {
        out.bossRows = [...child.querySelectorAll("li")].map((li) => {
          const spans = li.querySelectorAll(":scope > div:first-child > span");
          const bar = li.querySelector('[role="progressbar"]');
          const now = Number(bar?.getAttribute("aria-valuenow") || 0);
          const max = Number(bar?.getAttribute("aria-valuemax") || 1);
          const left = (spans[0]?.textContent || "").trim();
          return {
            isMvp: left.startsWith("MVP"),
            label: left,
            hpText: (spans[1]?.textContent || "").trim(),
            pct: max > 0 ? Math.max(0, Math.min(100, (now / max) * 100)) : 0,
          };
        });
        continue;
      }

      const txt = (child.textContent || "").trim();
      if (!txt) continue;

      // WarpMemoRow
      const firstChildText = (child.querySelector?.(":scope > div")?.textContent || txt).trim();
      if (firstChildText.startsWith("傳送之陣：") || firstChildText.startsWith("傳送之陣:")) {
        out.nativeMemoEl = child;
        out.memoHeader = firstChildText;
        out.memoHint = (child.querySelector(":scope > p")?.textContent || "").trim();
        const rows = [...child.querySelectorAll(":scope > div.flex")];
        out.memoSlots = rows.map((rowEl, idx) => {
          const raw = (rowEl.querySelector("span")?.textContent || "").trim();
          const lbl = raw.replace(/^第\s*\d+\s*格[:：]\s*/, "").trim();
          const btns = [...rowEl.querySelectorAll("button")];
          return {
            index: idx,
            label: lbl === "（空）" ? "" : lbl,
            recordBtn: btns.find((b) => (b.textContent || "").trim() === "記錄這裡") || null,
            clearBtn: btns.find((b) => (b.textContent || "").trim() === "清掉") || null,
          };
        });
        continue;
      }

      // Action button bar
      const btns = [...(child.querySelectorAll?.("button") || [])];
      if (btns.some((b) => /^(?:前往其他地圖|收起)$/.test((b.textContent || "").trim()))) {
        for (const b of btns) {
          const bt = (b.textContent || "").trim();
          if (bt === "設為儲存點") out.actionButtons.setSave = b;
          else if (bt === "回儲存點") out.actionButtons.goSave = b;
          else if (bt === "這張地圖會掉什麼") out.actionButtons.drops = b;
          else if (bt === "前往其他地圖" || bt === "收起") {
            out.actionButtons.picker = b;
            out.pickerOpen = bt === "收起" || b.getAttribute("aria-expanded") === "true";
          }
        }
        continue;
      }

      // BuffList
      if (txt.startsWith("目前增益")) {
        const divs = [...child.querySelectorAll(":scope > div")].slice(1);
        out.buffLines = divs.map((d) => (d.textContent || "").trim()).filter((t) => t && t !== "（沒有）");
        continue;
      }

      // Key-value rows (地圖 / 儲存點 / 活動倍率 / 行動 / 目標)
      const directChildren = [...child.children];
      if (directChildren.length === 2) {
        const k = (directChildren[0].textContent || "").trim();
        const v = (directChildren[1].textContent || "").trim();
        if (k === "地圖") { out.mapName = v; continue; }
        if (k === "儲存點") { out.saveName = v; continue; }
        if (k === "活動倍率") { out.ratesText = v; continue; }
        if (k === "行動") { out.activityText = v; continue; }
        if (k === "目標") { out.targetText = v; continue; }
      }

      // Target HP Bar
      if (child.getAttribute?.("role") === "meter" || child.classList?.contains("bar")) {
        out.targetBarText = txt;
        continue;
      }

      // Danger alerts & ailments
      if (txt.startsWith("⚠")) {
        if (txt.includes("被圍攻") || txt.includes("隻怪物正在攻擊")) {
          out.alerts.push(txt);
        } else {
          const lines = [...child.querySelectorAll(":scope > div")].map((d) => (d.textContent || "").trim()).filter(Boolean);
          out.ailments.push(...(lines.length ? lines : [txt]));
        }
        continue;
      }

      // Any other event line (KillEventLine / SockEventLine)
      if (txt.length <= 140) {
        out.eventLines.push(txt);
      }
    }

    return out;
  }

  function createShell() {
    const rootEl = document.createElement("div");
    rootEl.className = "pq-loc-shell";
    rootEl.setAttribute("data-pq-loc-shell", "1");

    // Section 1: Location Hero Card
    const heroCard = document.createElement("div");
    heroCard.className = "pq-loc-card";
    const heroTop = document.createElement("div");
    heroTop.className = "pq-loc-hero-top";
    const curMapEl = document.createElement("button");
    curMapEl.type = "button";
    curMapEl.className = "pq-loc-cur-map";
    curMapEl.addEventListener("click", () => {
      const mid = String(state.snapshot?.mapId || state.mapIdByName.get((curMapEl.textContent || "").trim()) || "");
      if (mid) openMapInfoModal(mid);
    });
    const activityPillEl = document.createElement("span");
    activityPillEl.className = "pq-loc-badge is-accent";
    heroTop.append(curMapEl, activityPillEl);

    const saveRow = document.createElement("div");
    saveRow.className = "pq-loc-save-row";
    const saveNameEl = document.createElement("span");
    saveNameEl.className = "pq-loc-save-name";
    saveRow.append(saveNameEl);

    const actsBar = document.createElement("div");
    actsBar.className = "pq-loc-quick-acts";

    const feedbackEl = document.createElement("div");
    feedbackEl.className = "pq-loc-feedback";
    feedbackEl.hidden = true;

    heroCard.append(heroTop, saveRow, actsBar, feedbackEl);

    // Section 2: Warp Portal Card
    const memoCard = document.createElement("div");
    memoCard.className = "pq-loc-card";
    memoCard.hidden = true;

    // Section 3: Map Rotation + MVP List Card (persistent header + scrollable list)
    const rotCard = document.createElement("div");
    rotCard.className = "pq-loc-card";
    rotCard.hidden = true;

    const rotHead = document.createElement("div");
    rotHead.className = "pq-loc-head";
    const rotHeadL = document.createElement("div");
    rotHeadL.className = "pq-loc-head-left";
    const rotTitle = document.createElement("span");
    rotTitle.className = "pq-loc-head-title";
    rotTitle.textContent = "地圖輪替";
    const rotStopsPill = document.createElement("span");
    rotStopsPill.className = "pq-loc-badge";
    rotHeadL.append(rotTitle, rotStopsPill);
    const rotStatusPill = document.createElement("span");
    rotStatusPill.className = "pq-loc-badge is-accent";
    rotHead.append(rotHeadL, rotStatusPill);

    const rotBannerEl = document.createElement("div");
    rotBannerEl.className = "pq-loc-rot-banner";
    rotBannerEl.hidden = true;

    const rotNextRow = document.createElement("div");
    rotNextRow.className = "pq-loc-rot-status";
    const rotNextLbl = document.createElement("span");
    rotNextLbl.textContent = "下一張";
    const rotNextBtn = document.createElement("button");
    rotNextBtn.type = "button";
    rotNextBtn.className = "pq-loc-rot-next";
    rotNextRow.append(rotNextLbl, rotNextBtn);

    const mvpBar = document.createElement("div");
    mvpBar.className = "pq-loc-mvp-bar";
    const mvpToggleBtn = document.createElement("button");
    mvpToggleBtn.type = "button";
    mvpToggleBtn.className = "pq-loc-mvp-toggle";
    mvpToggleBtn.addEventListener("click", () => {
      state.mvpOpen = !state.mvpOpen;
      try { localStorage.setItem(LS_MVP_OPEN_KEY, state.mvpOpen ? "1" : "0"); } catch {}
      scheduleSync();
    });
    const mvpSummary = document.createElement("div");
    mvpSummary.className = "pq-loc-mvp-summary";
    const aliveBadge = document.createElement("span");
    aliveBadge.className = "pq-loc-badge is-ok";
    const respawnBadge = document.createElement("span");
    respawnBadge.className = "pq-loc-badge is-warn";
    const aliveFilterBtn = document.createElement("button");
    aliveFilterBtn.type = "button";
    aliveFilterBtn.className = "pq-loc-mini-btn";
    aliveFilterBtn.textContent = "只看活著";
    aliveFilterBtn.addEventListener("click", () => {
      state.mvpAliveOnly = !state.mvpAliveOnly;
      try { localStorage.setItem(LS_MVP_ALIVE_ONLY_KEY, state.mvpAliveOnly ? "1" : "0"); } catch {}
      scheduleSync();
    });
    mvpSummary.append(aliveBadge, respawnBadge, aliveFilterBtn);
    mvpBar.append(mvpToggleBtn, mvpSummary);

    const mvpListEl = document.createElement("div");
    mvpListEl.className = "pq-loc-mvp-list";

    rotCard.append(rotHead, rotBannerEl, rotNextRow, mvpBar, mvpListEl);

    // Section 4: Combat & Target Card (in-place HP bar updates -> zero flicker!)
    const combatCard = document.createElement("div");
    combatCard.className = "pq-loc-card";
    const combatHead = document.createElement("div");
    combatHead.className = "pq-loc-head";
    const combatTitle = document.createElement("span");
    combatTitle.className = "pq-loc-head-title";
    combatTitle.textContent = "戰況與目標";
    const ratesBadge = document.createElement("span");
    ratesBadge.className = "pq-loc-badge is-warn";
    ratesBadge.hidden = true;
    combatHead.append(combatTitle, ratesBadge);

    const alertsHost = document.createElement("div");
    alertsHost.style.display = "grid";
    alertsHost.style.gap = "3px";
    alertsHost.hidden = true;

    const bossHost = document.createElement("div");
    bossHost.className = "pq-loc-boss-list";
    bossHost.hidden = true;

    const targetBlock = document.createElement("div");
    targetBlock.className = "pq-loc-target-block";
    const targetTop = document.createElement("div");
    targetTop.className = "pq-loc-target-top";
    const targetNameEl = document.createElement("span");
    targetNameEl.className = "pq-loc-target-name";
    const targetHpTextEl = document.createElement("span");
    targetHpTextEl.className = "pq-loc-target-hp-text";
    targetTop.append(targetNameEl, targetHpTextEl);
    const targetTrack = document.createElement("div");
    targetTrack.className = "pq-loc-bar-track";
    const targetFill = document.createElement("div");
    targetFill.className = "pq-loc-bar-fill";
    targetTrack.append(targetFill);
    targetBlock.append(targetTop, targetTrack);

    const noticesHost = document.createElement("div");
    noticesHost.style.display = "grid";
    noticesHost.style.gap = "3px";
    noticesHost.hidden = true;

    combatCard.append(combatHead, alertsHost, bossHost, targetBlock, noticesHost);

    // Section 5: Buffs Card (collapsible, signature-diffed)
    const buffCard = document.createElement("div");
    buffCard.className = "pq-loc-card";
    const buffHead = document.createElement("div");
    buffHead.className = "pq-loc-head";
    const buffToggleBtn = document.createElement("button");
    buffToggleBtn.type = "button";
    buffToggleBtn.className = "pq-loc-mvp-toggle";
    buffToggleBtn.addEventListener("click", () => {
      state.buffOpen = !state.buffOpen;
      try { localStorage.setItem(LS_BUFF_OPEN_KEY, state.buffOpen ? "1" : "0"); } catch {}
      scheduleSync();
    });
    const buffCountPill = document.createElement("span");
    buffCountPill.className = "pq-loc-badge";
    buffHead.append(buffToggleBtn, buffCountPill);
    const buffListEl = document.createElement("div");
    buffListEl.className = "pq-loc-buff-list";
    buffCard.append(buffHead, buffListEl);

    rootEl.append(combatCard, heroCard, memoCard, rotCard, buffCard);

    return {
      rootEl,
      curMapEl,
      activityPillEl,
      saveNameEl,
      actsBar,
      feedbackEl,
      memoCard,
      rotCard,
      rotStopsPill,
      rotStatusPill,
      rotBannerEl,
      rotNextRow,
      rotNextBtn,
      mvpBar,
      mvpToggleBtn,
      aliveBadge,
      respawnBadge,
      aliveFilterBtn,
      mvpListEl,
      combatCard,
      ratesBadge,
      alertsHost,
      bossHost,
      targetNameEl,
      targetHpTextEl,
      targetTrack,
      targetFill,
      noticesHost,
      buffCard,
      buffToggleBtn,
      buffCountPill,
      buffListEl,
      nextMapTarget: { id: "", label: "" },
      latestActions: {},
      latestMemoSlots: [],
    };
  }

  function updateShell(shell, data) {
    shell.latestActions = data.actionButtons;
    shell.latestMemoSlots = data.memoSlots;
    const snap = state.snapshot;
    const curMapId = String(snap?.mapId || "");
    const dead = snap?.activity === "dead";

    // --- 1. Hero Header (in-place text updates, buttons rebuilt ONLY if availability changes) ---
    const curMapName = data.mapName || (curMapId ? mapNameOf(curMapId) : "—");
    if (shell.curMapEl.textContent !== curMapName) {
      shell.curMapEl.textContent = curMapName;
      shell.curMapEl.title = curMapName && curMapName !== "—"
        ? `${curMapName}（點擊查看地圖資訊、怪物與掉落）`
        : "";
    }
    const actText = data.activityText || (dead ? "死亡" : "—");
    if (shell.activityPillEl.textContent !== actText) {
      shell.activityPillEl.textContent = actText;
      shell.activityPillEl.className = `pq-loc-badge${dead ? " is-danger" : actText.includes("停止") ? "" : " is-accent"}`;
    }
    const saveText = `儲存點：${data.saveName || "—"}`;
    if (shell.saveNameEl.textContent !== saveText) {
      shell.saveNameEl.textContent = saveText;
      shell.saveNameEl.title = data.saveName || "";
    }

    const actsSig = [
      Boolean(data.actionButtons.setSave),
      Boolean(data.actionButtons.goSave),
      Boolean(data.actionButtons.goSave?.disabled),
      Boolean(data.actionButtons.drops),
      Boolean(data.actionButtons.picker),
      data.pickerOpen,
      state.modal.open,
    ].join("|");
    if (state.sigs.acts !== actsSig) {
      state.sigs.acts = actsSig;
      const frag = document.createDocumentFragment();
      const addAct = (key, label, nativeBtn, { active = false, title = "" } = {}) => {
        if (!nativeBtn) return;
        const b = document.createElement("button");
        b.type = "button";
        b.className = `pq-loc-act-btn${active ? " is-active" : ""}`;
        b.textContent = label;
        b.disabled = Boolean(nativeBtn.disabled);
        b.title = title || nativeBtn.title || label;
        b.addEventListener("click", () => {
          const liveBtn = shell.latestActions?.[key];
          if (liveBtn?.isConnected && !liveBtn.disabled) liveBtn.click();
        });
        frag.append(b);
      };
      addAct("setSave", "設儲存點", data.actionButtons.setSave);
      addAct("goSave", "回儲存點", data.actionButtons.goSave);
      addAct("drops", "本圖掉落", data.actionButtons.drops, { title: "查看這張地圖會掉什麼" });
      if (data.actionButtons.picker) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `pq-loc-act-btn${(data.pickerOpen || state.modal.open) ? " is-active" : ""}`;
        b.textContent = data.pickerOpen ? "▴ 收起原版" : "前往他圖";
        b.disabled = Boolean(data.actionButtons.picker.disabled);
        b.title = data.pickerOpen ? "收起原生選圖面板" : "開啟彈出式地圖選擇視窗（可搜尋地圖／怪物／查看傳送費與掉落）";
        b.addEventListener("click", () => {
          if (data.pickerOpen) {
            const liveBtn = shell.latestActions?.picker;
            if (liveBtn?.isConnected && !liveBtn.disabled) liveBtn.click();
          } else {
            openMapModal();
          }
        });
        frag.append(b);
      }
      shell.actsBar.replaceChildren(frag);
    }

    shell.feedbackEl.hidden = !state.feedback;
    if (state.feedback) {
      shell.feedbackEl.textContent = state.feedback;
      shell.feedbackEl.dataset.tone = state.feedbackTone || "ok";
    }

    // --- 2. Warp Portal Card (ONLY rebuilds when memo/gems/canRecord/busy changes!) ---
    if (!data.nativeMemoEl) {
      shell.memoCard.hidden = true;
      state.sigs.memo = "";
    } else {
      shell.memoCard.hidden = false;
      const vm = buildWarpMemoViewModel(snap, mapNameOf);
      const canRecord = data.memoHeader.includes("這裡可以記錄");
      const lv1Only = data.memoHeader.includes("Lv1");
      const statusText = data.memoHeader.replace(/^傳送之陣[:：]\s*/, "");
      const slotCount = vm ? vm.slotCount : data.memoSlots.length;
      const slotStates = [];
      for (let i = 0; i < slotCount; i += 1) {
        const vmSlot = vm?.slots?.[i] || null;
        const domSlot = data.memoSlots[i] || null;
        const displayLabel = domSlot?.label || vmSlot?.mapName || "";
        const mapId = vmSlot?.mapId || (displayLabel ? state.mapIdByName.get(displayLabel) || null : null);
        const isHere = Boolean(vmSlot?.isHere || (domSlot?.recordBtn?.disabled && displayLabel));
        slotStates.push({ i, displayLabel, mapId, isHere, domSlot });
      }
      const memoSig = JSON.stringify([
        canRecord, lv1Only, vm?.gems ?? -1, dead, state.busy,
        slotStates.map((s) => [s.i, s.displayLabel, s.mapId, s.isHere, Boolean(s.domSlot?.recordBtn?.disabled)]),
      ]);
      if (state.sigs.memo !== memoSig) {
        state.sigs.memo = memoSig;
        const frag = document.createDocumentFragment();
        const head = document.createElement("div");
        head.className = "pq-loc-head";
        const headL = document.createElement("div");
        headL.className = "pq-loc-head-left";
        const t = document.createElement("span");
        t.className = "pq-loc-head-title";
        t.textContent = "傳送之陣";
        const sb = document.createElement("span");
        sb.className = `pq-loc-badge${canRecord ? " is-ok" : ""}`;
        sb.textContent = lv1Only ? "Lv1 僅儲存點" : canRecord ? "可記錄" : "不可記";
        sb.title = statusText;
        headL.append(t, sb);

        const headR = document.createElement("div");
        headR.className = "pq-loc-head-right";
        if (vm && slotCount > 0) {
          const gem = document.createElement("span");
          gem.className = `pq-loc-badge${vm.gems > 0 ? " is-accent" : " is-danger"}`;
          gem.textContent = `藍礦 ${vm.gems}`;
          gem.title = `身上藍色魔力礦石：${vm.gems} 顆`;
          headR.append(gem);
        }
        if (data.memoHint || statusText) {
          const ico = document.createElement("span");
          ico.className = "pq-loc-info-ico";
          ico.textContent = "i";
          ico.title = [statusText, data.memoHint].filter(Boolean).join("\n");
          headR.append(ico);
        }
        head.append(headL, headR);
        frag.append(head);

        if (slotCount > 0) {
          const list = document.createElement("div");
          list.className = "pq-loc-memo-list";
          for (const s of slotStates) {
            const row = document.createElement("div");
            row.className = `pq-loc-memo-row${s.isHere ? " is-here" : ""}`;
            row.dataset.slot = String(s.i);

            const num = document.createElement("span");
            num.className = "pq-loc-slot-num";
            num.textContent = String(s.i + 1);
            row.append(num);

            if (s.displayLabel || s.mapId) {
              const goBtn = document.createElement("button");
              goBtn.type = "button";
              goBtn.className = "pq-loc-memo-go";
              const canGo = Boolean(s.mapId && !s.isHere && !dead && !state.busy);
              goBtn.disabled = !canGo;
              goBtn.title = s.isHere
                ? `目前已位於「${s.displayLabel}」`
                : dead ? "死亡狀態無法傳送" : s.mapId ? `點擊立即前往「${s.displayLabel}」` : s.displayLabel;
              if (!s.isHere && s.mapId) {
                const ico = document.createElement("span");
                ico.className = "pq-loc-memo-go-icon";
                ico.textContent = "▶";
                goBtn.append(ico);
              }
              const nm = document.createElement("span");
              nm.className = "pq-loc-memo-name";
              nm.textContent = s.displayLabel || mapNameOf(s.mapId);
              goBtn.append(nm);
              if (s.isHere) {
                const hereTag = document.createElement("span");
                hereTag.className = "pq-loc-badge is-accent";
                hereTag.textContent = "在此";
                goBtn.append(hereTag);
              }
              if (canGo) goBtn.addEventListener("click", () => void warpToMap(s.mapId, s.displayLabel));
              row.append(goBtn);
            } else {
              const emp = document.createElement("span");
              emp.className = "pq-loc-memo-empty";
              emp.textContent = "（空）";
              row.append(emp);
            }

            const acts = document.createElement("div");
            acts.className = "pq-loc-memo-acts";
            if (canRecord && !s.isHere) {
              const recBtn = document.createElement("button");
              recBtn.type = "button";
              recBtn.className = "pq-loc-mini-btn";
              recBtn.disabled = Boolean(state.busy || s.domSlot?.recordBtn?.disabled);
              recBtn.textContent = s.displayLabel ? "覆寫" : "記此圖";
              recBtn.title = `將目前所在地圖記錄到第 ${s.i + 1} 格`;
              recBtn.addEventListener("click", () => {
                const liveBtn = shell.latestMemoSlots?.[s.i]?.recordBtn;
                if (liveBtn?.isConnected && !liveBtn.disabled) liveBtn.click();
                else void sendCommand({ type: "warpMemo", slot: s.i });
              });
              acts.append(recBtn);
            }
            if (s.displayLabel || s.mapId) {
              const clrBtn = document.createElement("button");
              clrBtn.type = "button";
              clrBtn.className = "pq-loc-mini-btn is-danger";
              clrBtn.disabled = Boolean(state.busy);
              clrBtn.textContent = "✕";
              clrBtn.title = `清除第 ${s.i + 1} 格記錄`;
              clrBtn.addEventListener("click", () => {
                const liveBtn = shell.latestMemoSlots?.[s.i]?.clearBtn;
                if (liveBtn?.isConnected) liveBtn.click();
                else void sendCommand({ type: "warpMemo", slot: s.i, clear: true });
              });
              acts.append(clrBtn);
            }
            row.append(acts);
            list.append(row);
          }
          frag.append(list);
        }
        shell.memoCard.replaceChildren(frag);
      }
    }

    // --- 3. Map Rotation + MVP List (In-place header updates + signature-diffed list with preserved scrollTop!) ---
    if (!data.nativeRotEl) {
      shell.rotCard.hidden = true;
      state.sigs.rotList = "";
    } else {
      shell.rotCard.hidden = false;
      const rotSnap = snap?.mapRotation || null;
      const snapMaps = Array.isArray(rotSnap?.maps) ? rotSnap.maps : [];
      const nextMapId = rotSnap?.next ? String(rotSnap.next) : "";

      const items = data.rotItems.map((it) => {
        const mapId = snapMaps[it.index] ? String(snapMaps[it.index]) : (state.mapIdByName.get(it.label) || "");
        const mvp = summarizeMapMvpEntries(it.mvpLines);
        return {
          ...it,
          mapId,
          isCurrent: it.isCurrent || Boolean(mapId && mapId === curMapId),
          mvp,
        };
      });

      shell.rotStopsPill.hidden = items.length === 0;
      if (items.length) shell.rotStopsPill.textContent = `${items.length} 站`;

      const rotStatusInfo = classifyRotationStatus(data.rotStatus);
      shell.rotStatusPill.hidden = !rotStatusInfo.pillText;
      if (rotStatusInfo.pillText) {
        shell.rotStatusPill.textContent = rotStatusInfo.pillText;
        shell.rotStatusPill.title = data.rotStatus;
        shell.rotStatusPill.className = `pq-loc-badge${rotStatusInfo.isWarn ? " is-warn" : " is-accent"}`;
      }
      shell.rotBannerEl.hidden = !rotStatusInfo.bannerText;
      if (rotStatusInfo.bannerText) {
        shell.rotBannerEl.textContent = rotStatusInfo.bannerText;
        shell.rotBannerEl.title = data.rotStatus;
        shell.rotBannerEl.className = `pq-loc-rot-banner${rotStatusInfo.isWarn ? " is-warn" : ""}`;
      }

      const nextMatch = data.rotStatus.match(/下一張\s+(.+)$/);
      const nextLabel = nextMatch ? nextMatch[1].trim() : (nextMapId ? mapNameOf(nextMapId) : "");
      shell.rotNextRow.hidden = !nextLabel;
      if (nextLabel) {
        shell.rotNextBtn.textContent = `→ ${nextLabel}`;
        const nextId = nextMapId || state.mapIdByName.get(nextLabel) || "";
        shell.nextMapTarget.id = nextId;
        shell.nextMapTarget.label = nextLabel;
        shell.rotNextBtn.disabled = !nextId;
        shell.rotNextBtn.title = nextId
          ? (nextId === curMapId
            ? `點擊查看下一張「${nextLabel}」（目前所在）地圖資訊`
            : `點擊查看下一張「${nextLabel}」地圖資訊與前往`)
          : nextLabel;
      }

      const aliveTotal = items.filter((it) => it.mvp.state === "alive").length;
      const respawnTotal = items.filter((it) => it.mvp.state === "respawn").length;

      shell.mvpBar.hidden = items.length === 0;
      shell.mvpToggleBtn.textContent = `${state.mvpOpen ? "▾" : "▸"} 清單 MVP`;
      shell.aliveBadge.hidden = aliveTotal === 0;
      shell.aliveBadge.textContent = `活 ${aliveTotal}`;
      shell.respawnBadge.hidden = respawnTotal === 0;
      shell.respawnBadge.textContent = `重生 ${respawnTotal}`;
      shell.aliveFilterBtn.hidden = !shouldShowAliveFilterButton({
        mvpOpen: state.mvpOpen,
        mvpAliveOnly: state.mvpAliveOnly,
        aliveTotal,
        total: items.length,
      });
      shell.aliveFilterBtn.classList.toggle("is-active", state.mvpAliveOnly);
      shell.aliveFilterBtn.textContent = state.mvpAliveOnly ? "✓ 只看活著" : "只看活著";
      shell.aliveFilterBtn.title = state.mvpAliveOnly
        ? "目前只顯示活著的 MVP 與目前地圖（點擊取消篩選、顯示全部）"
        : "只顯示目前活著的 MVP 地圖";
      shell.mvpListEl.hidden = !state.mvpOpen || items.length === 0;

      if (state.mvpOpen && items.length > 0) {
        const shown = state.mvpAliveOnly ? items.filter((it) => it.mvp.state === "alive" || it.isCurrent) : items;
        const hiddenByFilter = items.length - shown.length;
        const listSig = JSON.stringify([
          state.mvpAliveOnly, hiddenByFilter, aliveTotal,
          shown.map((it) => [it.mapId, it.label, it.isCurrent, it.mvp.state, it.mvp.pillText]),
        ]);
        if (state.sigs.rotList !== listSig) {
          state.sigs.rotList = listSig;
          const prevScrollTop = shell.mvpListEl.scrollTop;
          const frag = document.createDocumentFragment();
          for (const it of shown) {
            const row = document.createElement("div");
            row.className = `pq-loc-mvp-row${it.isCurrent ? " is-current" : ""}${it.mvp.state === "alive" ? " is-alive" : ""}`;

            const mapBtn = document.createElement("button");
            mapBtn.type = "button";
            mapBtn.className = "pq-loc-mvp-map-btn";
            const canInspect = Boolean(it.mapId);
            mapBtn.disabled = !canInspect;
            mapBtn.title = [
              it.isCurrent
                ? `${it.label}（目前所在，點擊查看地圖資訊）`
                : (it.mapId ? `點擊查看「${it.label}」地圖資訊與前往` : it.label),
              it.mvp.tooltip,
            ].filter(Boolean).join("\n");
            if (it.isCurrent) {
              const dot = document.createElement("span");
              dot.className = "pq-loc-mvp-cur-dot";
              mapBtn.append(dot);
            }
            const nm = document.createElement("span");
            nm.className = "pq-loc-mvp-map-name";
            nm.textContent = it.label;
            mapBtn.append(nm);
            if (canInspect) mapBtn.addEventListener("click", () => openMapInfoModal(it.mapId));

            const pill = document.createElement("span");
            pill.className = `pq-loc-mvp-pill is-${it.mvp.state}`;
            pill.textContent = it.mvp.pillText;
            pill.title = it.mvp.tooltip || it.mvp.pillText;

            row.append(mapBtn, pill);
            frag.append(row);
          }
          if (state.mvpAliveOnly && hiddenByFilter > 0) {
            const resetBtn = document.createElement("button");
            resetBtn.type = "button";
            resetBtn.className = "pq-loc-mini-btn";
            resetBtn.style.width = "100%";
            resetBtn.style.marginTop = "2px";
            resetBtn.textContent = aliveTotal === 0
              ? `目前沒有活著的 MVP，點此顯示全部 ${items.length} 站`
              : `已隱藏其餘 ${hiddenByFilter} 站（點此顯示全部）`;
            resetBtn.addEventListener("click", () => {
              state.mvpAliveOnly = false;
              try { localStorage.setItem(LS_MVP_ALIVE_ONLY_KEY, "0"); } catch {}
              scheduleSync();
            });
            frag.append(resetBtn);
          }
          shell.mvpListEl.replaceChildren(frag);
          shell.mvpListEl.scrollTop = prevScrollTop;
        }
      }
    }

    // --- 4. Combat & Target Card (smooth in-place updates!) ---
    shell.ratesBadge.hidden = !data.ratesText;
    if (data.ratesText) shell.ratesBadge.textContent = data.ratesText;

    const allAlerts = [...data.alerts, ...data.ailments];
    const alertsSig = allAlerts.join("\n");
    if (state.sigs.alerts !== alertsSig) {
      state.sigs.alerts = alertsSig;
      shell.alertsHost.hidden = allAlerts.length === 0;
      const frag = document.createDocumentFragment();
      for (const a of allAlerts) {
        const d = document.createElement("div");
        d.className = "pq-loc-alert";
        d.textContent = a;
        frag.append(d);
      }
      shell.alertsHost.replaceChildren(frag);
    }

    const bossesSig = JSON.stringify(data.bossRows);
    if (state.sigs.bosses !== bossesSig) {
      state.sigs.bosses = bossesSig;
      shell.bossHost.hidden = data.bossRows.length === 0;
      const frag = document.createDocumentFragment();
      for (const b of data.bossRows) {
        const wrap = document.createElement("div");
        wrap.className = "pq-loc-target-block";
        const top = document.createElement("div");
        top.className = "pq-loc-target-top";
        const nm = document.createElement("span");
        nm.className = "pq-loc-target-name";
        nm.textContent = b.label;
        nm.title = b.label;
        const hp = document.createElement("span");
        hp.className = "pq-loc-target-hp-text";
        hp.textContent = b.hpText;
        top.append(nm, hp);
        const trk = document.createElement("div");
        trk.className = "pq-loc-bar-track";
        const fill = document.createElement("div");
        fill.className = `pq-loc-bar-fill${b.isMvp ? " is-mvp" : ""}`;
        fill.style.width = `${b.pct}%`;
        trk.append(fill);
        wrap.append(top, trk);
        frag.append(wrap);
      }
      shell.bossHost.replaceChildren(frag);
    }

    const target = snap?.target || null;
    const barMatch = data.targetBarText ? data.targetBarText.match(/([\d,]+)\s*\/\s*([\d,]+)/) : null;
    if (data.targetText && data.targetText !== "無" && barMatch) {
      const cur = Number(barMatch[1].replace(/,/g, ""));
      const max = Number(barMatch[2].replace(/,/g, ""));
      const pct = max > 0 ? Math.max(0, Math.min(100, (cur / max) * 100)) : 0;
      const hpStr = `${cur.toLocaleString()} / ${max.toLocaleString()}`;
      if (shell.targetNameEl.textContent !== data.targetText) shell.targetNameEl.textContent = data.targetText;
      if (shell.targetHpTextEl.textContent !== hpStr) shell.targetHpTextEl.textContent = hpStr;
      shell.targetTrack.hidden = false;
      shell.targetFill.style.width = `${pct}%`;
    } else if (target) {
      const pct = target.maxHp > 0 ? Math.max(0, Math.min(100, (target.hp / target.maxHp) * 100)) : 0;
      const tName = data.targetText && data.targetText !== "無" ? data.targetText : `${target.name} Lv.${target.lv}`;
      const hpStr = `${Number(target.hp).toLocaleString()} / ${Number(target.maxHp).toLocaleString()}`;
      if (shell.targetNameEl.textContent !== tName) shell.targetNameEl.textContent = tName;
      if (shell.targetHpTextEl.textContent !== hpStr) shell.targetHpTextEl.textContent = hpStr;
      shell.targetTrack.hidden = false;
      shell.targetFill.style.width = `${pct}%`;
    } else if (data.targetText && data.targetText !== "無") {
      if (shell.targetNameEl.textContent !== data.targetText) shell.targetNameEl.textContent = data.targetText;
      if (shell.targetHpTextEl.textContent !== data.targetBarText) shell.targetHpTextEl.textContent = data.targetBarText;
      shell.targetTrack.hidden = !data.targetBarText;
    } else {
      if (shell.targetNameEl.textContent !== "目標：無") shell.targetNameEl.textContent = "目標：無";
      if (shell.targetHpTextEl.textContent !== "") shell.targetHpTextEl.textContent = "";
      shell.targetTrack.hidden = true;
    }

    const notices = [...data.mvpLastKill, ...data.eventLines];
    const noticesSig = notices.join("\n");
    if (state.sigs.notices !== noticesSig) {
      state.sigs.notices = noticesSig;
      shell.noticesHost.hidden = notices.length === 0;
      const frag = document.createDocumentFragment();
      for (const n of notices) {
        const d = document.createElement("div");
        d.className = `pq-loc-notice${n.includes("活動") || n.includes("打倒") ? " is-event" : ""}`;
        d.textContent = n;
        frag.append(d);
      }
      shell.noticesHost.replaceChildren(frag);
    }

    // --- 5. Buffs Card (signature-diffed, collapsible) ---
    const parsedBuffs = data.buffLines.map(parseBuffLine).filter(Boolean);
    shell.buffToggleBtn.textContent = `${state.buffOpen ? "▾" : "▸"} 目前增益`;
    shell.buffCountPill.textContent = parsedBuffs.length ? `${parsedBuffs.length} 個` : "無";
    shell.buffCountPill.className = `pq-loc-badge${parsedBuffs.length ? " is-ok" : ""}`;
    shell.buffListEl.hidden = !state.buffOpen || parsedBuffs.length === 0;

    if (state.buffOpen && parsedBuffs.length > 0) {
      const buffSig = parsedBuffs.map((b) => `${b.name}|${b.remain}`).join("\n");
      if (state.sigs.buffs !== buffSig) {
        state.sigs.buffs = buffSig;
        const prevScroll = shell.buffListEl.scrollTop;
        const frag = document.createDocumentFragment();
        for (const b of parsedBuffs) {
          const row = document.createElement("div");
          row.className = "pq-loc-buff-row";
          row.title = b.raw;
          const nm = document.createElement("span");
          nm.className = "pq-loc-buff-name";
          nm.textContent = b.name;
          const tm = document.createElement("span");
          tm.className = "pq-loc-buff-time";
          tm.textContent = b.remain;
          row.append(nm, tm);
          frag.append(row);
        }
        shell.buffListEl.replaceChildren(frag);
        shell.buffListEl.scrollTop = prevScroll;
      }
    }
  }

  function bindNextBtnOnce(shell) {
    shell.rotNextBtn.addEventListener("click", () => {
      if (shell.nextMapTarget.id) {
        openMapInfoModal(shell.nextMapTarget.id);
      }
    });
  }

  function syncPanel() {
    const found = findLocationPanel(document);
    if (!found) {
      if (state.panelObserver) {
        state.panelObserver.disconnect();
        state.panelObserver = null;
      }
      state.mountedBody = null;
      return;
    }

    const bodyEl = found.body;
    if (!state.snapshot) void ensureInitialSnapshot();

    if (state.mountedBody !== bodyEl || !state.shell?.rootEl?.isConnected) {
      if (state.panelObserver) {
        state.panelObserver.disconnect();
        state.panelObserver = null;
      }
      const existing = bodyEl.querySelector(":scope > [data-pq-loc-shell]");
      if (existing) existing.remove();

      const shell = createShell();
      bindNextBtnOnce(shell);
      bodyEl.prepend(shell.rootEl);

      state.mountedBody = bodyEl;
      state.shell = shell;
      state.sigs = {};

      // Observe ONLY the location panel itself (NOT document.documentElement!)
      const po = new MutationObserver((records) => {
        const external = records.some((r) => {
          const el = r.target?.nodeType === 1 ? r.target : r.target?.parentElement;
          return !el?.closest?.("[data-pq-loc-shell]");
        });
        if (external) scheduleSync();
      });
      po.observe(bodyEl, { childList: true, subtree: true, characterData: true });
      state.panelObserver = po;
    }

    // Hide all native React children except our shell & open MapPicker drawer (never mutating React nodes!)
    for (const child of bodyEl.children) {
      if (child === state.shell.rootEl) continue;
      if (isNativeMapPickerDrawer(child)) {
        child.classList.remove("pq-loc-native-hidden");
      } else {
        child.classList.add("pq-loc-native-hidden");
      }
    }

    const data = readNativeBodyData(bodyEl);
    updateShell(state.shell, data);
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
      const nextId = msg.characterId != null ? String(msg.characterId) : (msg.snapshot.character?.id != null ? String(msg.snapshot.character.id) : state.charId);
      const sameChar = Boolean(state.snapshot && (!state.charId || !nextId || state.charId === nextId));
      if (nextId) state.charId = nextId;
      let nextSnap = msg.snapshot;
      if (sameChar) {
        for (const k of ["config", "profiles", "stats"]) {
          if (nextSnap[k] === undefined && state.snapshot[k] !== undefined) {
            if (nextSnap === msg.snapshot) nextSnap = { ...nextSnap };
            nextSnap[k] = state.snapshot[k];
          }
        }
      }
      state.snapshot = nextSnap;
      scheduleSync();
    }
  });

  // Lightweight mount watcher (only triggers when panel isn't mounted yet, never on combat log ticks!)
  let mountTimer = 0;
  const rootWatcher = new MutationObserver(() => {
    if (state.mountedBody?.isConnected && state.shell?.rootEl?.isConnected) return;
    if (mountTimer) return;
    mountTimer = setTimeout(() => {
      mountTimer = 0;
      syncPanel();
    }, 120);
  });

  if (document.documentElement) {
    rootWatcher.observe(document.documentElement, { childList: true, subtree: true });
    void loadMapCatalog();
    scheduleSync();
  }
  try {
    window.postMessage({ source: "ro-vault-ctx-req", type: "sync" }, window.location.origin);
  } catch {}
})(typeof globalThis !== "undefined" ? globalThis : this);
