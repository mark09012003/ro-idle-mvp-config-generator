// Pure Comodo Kachua (3-carat diamond equipment exchange) logic & drop pool weights.
// Contains numeric item IDs and official weights only — all display names resolve at runtime from CatalogCache.

export const KACHUA_MAP_ID = "comodo";
export const KACHUA_DIAMOND_ID = 732;
export const KACHUA_DIAMOND_WEIGHT = 10;
export const KACHUA_MAX_BATCH = 100;
export const KACHUA_MIN_FREE_WEIGHT = 550;
export const KACHUA_WEIGHT_TOTAL = 1_000_000;

export const KACHUA_CATEGORIES = ["weapon", "armor", "garment", "helmet", "shoes", "shield"];

export const KACHUA_CATEGORY_LABELS = {
  weapon: "武器",
  armor: "鎧甲",
  garment: "披肩",
  helmet: "頭盔",
  shoes: "鞋子",
  shield: "盾牌",
};

// Official playpq.com Kachua drop pools ([itemId, weight] out of 1,000,000 per category)
export const KACHUA_POOLS = {
  weapon: [
    [1201, 200000], [1101, 100000], [1116, 100000], [1250, 100000], [1301, 100000],
    [1601, 100000], [1701, 100000], [1504, 50000], [1604, 50000], [1522, 30000],
    [1108, 10000], [1163, 10000], [1208, 10000], [1408, 10000], [1452, 10000], [1608, 10000],
    [1262, 235], [1264, 235], [1307, 235], [1622, 235], [1914, 235], [1915, 235], [1916, 235],
    [1917, 235], [1965, 235], [1966, 235], [1967, 235], [1968, 235], [1971, 235], [13004, 235],
    [1120, 118], [1127, 118], [1128, 118], [1147, 118], [1155, 118], [1158, 118], [1220, 118],
    [1222, 118], [1246, 118], [1251, 118], [1253, 118], [1256, 118], [1257, 118], [1258, 118],
    [1259, 118], [1260, 118], [1361, 118], [1402, 118], [1461, 118], [1520, 118], [1529, 118],
    [1550, 118], [1551, 118], [1552, 118], [1553, 118], [1554, 118], [1555, 118], [1556, 118],
    [1560, 118], [1602, 118], [1610, 118], [1615, 118], [1618, 118], [1620, 118], [1702, 118],
    [1711, 118], [1715, 118], [1716, 118], [1723, 118], [1802, 118], [1804, 118], [1806, 118],
    [1808, 118], [1810, 118], [1812, 118], [1902, 118], [1904, 118], [1906, 118], [1908, 118],
    [1910, 118], [1912, 118], [1951, 118], [1953, 118], [1955, 118], [1957, 118], [1959, 118],
    [1961, 118],
  ],
  armor: [
    [2301, 198000], [2302, 100000], [2303, 100000], [2304, 100000], [2305, 100000],
    [2309, 100000], [2307, 96000], [2323, 20000], [2306, 16000],
    [2308, 10000], [2312, 10000], [2313, 10000], [2314, 10000], [2317, 10000], [2321, 10000],
    [2324, 10000], [2325, 10000], [2328, 10000], [2329, 10000], [2330, 10000], [2335, 10000],
    [2337, 10000], [2339, 10000], [2340, 10000], [2341, 10000],
    [2310, 2000], [2322, 2000], [2342, 800],
    [2311, 400], [2315, 400], [2318, 400], [2319, 400], [2320, 400], [2326, 400], [2327, 400],
    [2331, 400], [2336, 400], [2344, 400], [2346, 400], [2348, 400], [2350, 400],
  ],
  garment: [
    [2501, 494000], [2503, 200000], [2505, 200000], [2502, 100000],
    [2507, 1125], [2508, 1125], [2504, 750], [2506, 750],
    [2509, 375], [2513, 375], [2514, 375], [2515, 375], [2523, 375], [2530, 375],
  ],
  helmet: [
    [2226, 150000], [2211, 100000], [2216, 100000], [2222, 100000], [2224, 100000],
    [2230, 100000], [2232, 100000], [2209, 99000], [2220, 97000],
    [2215, 5000], [2221, 5000], [2227, 5000], [2228, 5000], [2236, 5000], [2252, 5000],
    [2275, 5000], [2299, 5000], [5015, 5000], [5092, 5000],
    [2259, 129], [5111, 129], [5116, 129], [5118, 129], [5119, 129], [5120, 129],
    [2206, 86], [2213, 86], [2217, 86], [2223, 86], [2225, 86], [2229, 86], [2231, 86],
    [2233, 86], [2244, 86], [2245, 86], [2246, 86], [2247, 86], [2248, 86], [2250, 86],
    [2251, 86], [2255, 86], [2261, 86], [2277, 86], [2285, 86], [2287, 86], [2290, 86],
    [5003, 86], [5008, 86], [5010, 86], [5011, 86], [5012, 86], [5017, 86], [5030, 86],
    [5035, 86], [5045, 86], [5141, 86],
    [2234, 43], [2235, 43], [2249, 43], [2254, 43], [2256, 43], [2258, 43], [2274, 43],
    [5002, 43], [5007, 43], [5019, 43], [5066, 43], [5072, 43], [5093, 43],
  ],
  shoes: [
    [2401, 400000], [2408, 198000], [2403, 100000], [2405, 100000], [2411, 96000],
    [2402, 50000], [2409, 50000],
    [2404, 1800], [2407, 1800], [2406, 1200], [2412, 1200],
  ],
  shield: [
    [2101, 400000], [2107, 200000], [2103, 192000], [2105, 160000], [2108, 40000],
    [2102, 1600], [2104, 1600], [2106, 1600], [2109, 1600], [2111, 1600],
  ],
};

const POOL_INDEX = Object.fromEntries(
  Object.entries(KACHUA_POOLS).map(([cat, list]) => {
    const total = list.reduce((sum, [, w]) => sum + w, 0) || KACHUA_WEIGHT_TOTAL;
    const map = new Map();
    for (const [itemId, weight] of list) {
      map.set(itemId, {itemId, weight, ratePct: (weight / total) * 100});
    }
    return [cat, {total, map}];
  }),
);

export function getKachuaPoolEntries(category) {
  const list = KACHUA_POOLS[category] || [];
  const total = POOL_INDEX[category]?.total || KACHUA_WEIGHT_TOTAL;
  return list
    .map(([itemId, weight]) => ({
      itemId,
      weight,
      ratePct: (weight / total) * 100,
      isRare: weight <= 5000,
    }))
    .sort((a, b) => a.weight - b.weight || a.itemId - b.itemId);
}

export function getKachuaItemInfo(category, itemId) {
  const rec = POOL_INDEX[category]?.map.get(Number(itemId));
  if (rec) return rec;
  return {itemId: Number(itemId), weight: 0, ratePct: 0};
}

export function formatKachuaRate(ratePct) {
  const pct = Number(ratePct) || 0;
  if (pct <= 0) return "未知";
  if (pct >= 1) return `${pct.toFixed(1).replace(/\.0$/, "")}%`;
  if (pct >= 0.1) return `${pct.toFixed(2).replace(/0$/, "")}%`;
  if (pct >= 0.01) return `${pct.toFixed(3).replace(/0+$/, "").replace(/\.$/, "")}%`;
  return `${pct.toFixed(4).replace(/0+$/, "").replace(/\.$/, "")}%`;
}

export function countBagDiamonds(snapshot) {
  return (snapshot?.inventory || [])
    .filter(st => st && Number(st.itemId) === KACHUA_DIAMOND_ID && Number(st.qty) > 0)
    .reduce((sum, st) => sum + Number(st.qty), 0);
}

export function countStorageDiamonds(storage) {
  return (storage?.items || [])
    .filter(st => st && Number(st.itemId) === KACHUA_DIAMOND_ID && Number(st.qty) > 0)
    .reduce((sum, st) => sum + Number(st.qty), 0);
}

export function getFreeInventorySlots(snapshot) {
  const maxSlots = Number(snapshot?.maxInventorySlots) || 100;
  const used = Array.isArray(snapshot?.inventory) ? snapshot.inventory.length : 0;
  return Math.max(0, maxSlots - used);
}

export function getFreeWeight(snapshot) {
  const maxW = Number(
    snapshot?.derived?.weightMax ??
    snapshot?.derived?.maxWeight ??
    snapshot?.weightMax ??
    snapshot?.maxWeight,
  ) || 0;
  if (maxW <= 0) return Infinity;
  const curW = Number(snapshot?.weight ?? snapshot?.currentWeight) || 0;
  return Math.max(0, maxW - curW);
}

export function computeKachuaBatchQty(snapshot, requestedBatch, remainingTarget = Infinity) {
  const bagDiamonds = countBagDiamonds(snapshot);
  if (bagDiamonds <= 0) return 0;
  const freeSlots = getFreeInventorySlots(snapshot);
  if (freeSlots <= 0) return 0;
  const freeWeight = getFreeWeight(snapshot);
  if (freeWeight < KACHUA_MIN_FREE_WEIGHT) return 0;
  const targetCap = Number.isFinite(remainingTarget) && remainingTarget > 0 ? Math.floor(remainingTarget) : KACHUA_MAX_BATCH;
  const req = Math.max(1, Math.min(KACHUA_MAX_BATCH, Math.floor(Number(requestedBatch) || 1)));
  return Math.min(KACHUA_MAX_BATCH, bagDiamonds, freeSlots, req, targetCap);
}

/**
 * Plans how many #732 diamonds to withdraw from storage so the bag can run the next batch
 * while preserving enough free weight (>= keepFreeWeight) for Kachua's 550-weight guard and incoming gear.
 */
export function planDiamondWithdrawal(snapshot, storage, desiredBagDiamonds, keepFreeWeight = null) {
  const bagHave = countBagDiamonds(snapshot);
  const need = Math.max(0, Math.floor(Number(desiredBagDiamonds) || 0) - bagHave);
  if (need <= 0) return {items: [], totalQty: 0};

  const freeSlots = getFreeInventorySlots(snapshot);
  // If bag currently has 0 diamond stacks, withdrawing needs 1 bag slot (and still leaves >=1 slot for gear)
  if (bagHave === 0 && freeSlots < 2) return {items: [], totalQty: 0};

  const freeWeight = getFreeWeight(snapshot);
  const reserve = Number.isFinite(keepFreeWeight)
    ? Math.max(KACHUA_MIN_FREE_WEIGHT, keepFreeWeight)
    : (freeWeight >= 1400 + KACHUA_DIAMOND_WEIGHT ? 1400 : KACHUA_MIN_FREE_WEIGHT + 50);
  const maxByWeight = Number.isFinite(freeWeight)
    ? Math.floor(Math.max(0, freeWeight - reserve) / KACHUA_DIAMOND_WEIGHT)
    : need;
  let toTake = Math.min(need, maxByWeight);
  if (toTake <= 0) return {items: [], totalQty: 0};

  const stacks = (storage?.items || []).filter(st => st && Number(st.itemId) === KACHUA_DIAMOND_ID && Number(st.qty) > 0 && st.sid != null);
  const items = [];
  let totalQty = 0;
  for (const st of stacks) {
    if (toTake <= 0) break;
    const take = Math.min(Number(st.qty), toTake);
    if (take > 0) {
      items.push({sid: st.sid, qty: take});
      totalQty += take;
      toTake -= take;
    }
  }
  return {items, totalQty};
}

/**
 * Strictly returns only newly generated equipment items (UIDs absent before the Kachua call),
 * guaranteeing pre-existing player inventory is never touched.
 */
export function diffNewKachuaItems(beforeInventory, afterInventory) {
  const beforeUids = new Set((beforeInventory || []).map(st => st?.uid).filter(uid => uid != null));
  return (afterInventory || []).filter(st =>
    st && st.uid != null && !beforeUids.has(st.uid) && Number(st.itemId) !== KACHUA_DIAMOND_ID
  );
}

/**
 * Classifies newly rolled Kachua items into `keep` vs `trash` using:
 * 1. Explicit user target IDs (`keepIds`) -> ALWAYS keep (+ flags `hitTarget: true`)
 * 2. Account guard protected IDs (`protectedIds`, fav/lock) -> ALWAYS keep
 * 3. Pool rarity threshold (`weight <= keepMaxWeight`) -> keep
 * 4. Unknown item ID not in pool (`weight === 0`) -> keep safely (never auto-sell unknown drops!)
 */
export function classifyKachuaDrops(newItems, category, options = {}) {
  const keepMaxWeight = Number.isFinite(options.keepMaxWeight) ? options.keepMaxWeight : 5000;
  const keepIds = options.keepIds instanceof Set ? options.keepIds : new Set((options.keepIds || []).map(Number));
  const protectedIds = options.protectedIds instanceof Set ? options.protectedIds : new Set((options.protectedIds || []).map(Number));

  const keep = [];
  const trash = [];
  const hitTargets = [];

  for (const item of (newItems || [])) {
    const itemId = Number(item.itemId);
    const info = getKachuaItemInfo(category, itemId);
    const isTarget = keepIds.has(itemId);
    const isProtected = protectedIds.has(itemId) || item.locked === true;
    const isUnknown = info.weight === 0;
    const isRareEnough = keepMaxWeight >= KACHUA_WEIGHT_TOTAL || (keepMaxWeight > 0 && info.weight <= keepMaxWeight);

    const record = {
      item,
      itemId,
      uid: item.uid,
      weight: info.weight,
      ratePct: info.ratePct,
      isTarget,
      reason: isTarget ? "target" : isProtected ? "protected" : isUnknown ? "unknown" : isRareEnough ? "rare" : "common",
    };

    if (isTarget) hitTargets.push(record);
    if (isTarget || isProtected || isUnknown || isRareEnough) {
      keep.push(record);
    } else {
      trash.push(record);
    }
  }

  return {keep, trash, hitTargets};
}

export function buildKachuaTrashCommands(trashRecords, trashAction = "sell") {
  if (!Array.isArray(trashRecords) || trashRecords.length === 0) return [];
  if (trashAction === "none") return [];
  if (trashAction === "discard") {
    return trashRecords.map(rec => ({type: "discard", uid: rec.uid, qty: Number(rec.item?.qty) || 1}));
  }
  // Default: "sell" (batch sell up to 100 per call)
  if (trashRecords.length === 1) {
    return [{type: "sell", uid: trashRecords[0].uid, qty: Number(trashRecords[0].item?.qty) || 1}];
  }
  const commands = [];
  const CHUNK = 100;
  for (let i = 0; i < trashRecords.length; i += CHUNK) {
    commands.push({type: "sellBatch", uids: trashRecords.slice(i, i + CHUNK).map(r => r.uid)});
  }
  return commands;
}

export function buildKachuaStoreItems(keepRecords, storage) {
  if (!Array.isArray(keepRecords) || keepRecords.length === 0) return [];
  const maxSlots = Number(storage?.capacity ?? storage?.maxSlots) || 600;
  const used = Array.isArray(storage?.items) ? storage.items.length : 0;
  const free = Math.max(0, maxSlots - used);
  if (free <= 0) return [];
  return keepRecords.slice(0, free).map(rec => ({uid: rec.uid, qty: Number(rec.item?.qty) || 1}));
}
