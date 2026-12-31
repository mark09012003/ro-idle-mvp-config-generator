"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const SE = require("../storage-enhancer.js");

const mockCatalogs = {
  dropCatalog: {
    items: {
      "501": ["紅色藥水", "consumable", 25, 7, 0],
      "601": ["蒼蠅翅膀", "consumable", 30, 5, 0],
      "756": ["神之金屬原石", "material", 275, 20, 0],
      "984": ["神之金屬", "material", 1100, 20, 0],
      "1201": ["短劍", "equipment", 25, 40, 3],
      "2405": ["長靴", "equipment", 9000, 60, 1],
      "4001": ["波利卡片", "card", 10, 1, 0],
      "4006": ["瘋兔卡片", "card", 10, 1, 0],
      "7053": ["賽依伐", "material", 75, 1, 0],
    },
  },
  itemDetails: {
    "1201": { slots: ["weapon"], atk: 17, wLv: 1, refineable: 1 },
    "2405": { slots: ["shoes"], def: 4, refineable: 1 },
    "4001": { slotType: "armor" },
    "4006": { slotType: "weapon" },
  },
  mailItems: {
    names: {
      "501": "紅色藥水",
      "601": "蒼蠅翅膀",
      "756": "神之金屬原石",
      "984": "神之金屬",
      "1201": "短劍",
      "2405": "長靴",
      "4001": "波利卡片",
      "4006": "瘋兔卡片",
      "7053": "賽依伐",
    },
    categories: {
      "501": "consumable",
      "601": "consumable",
      "756": "material",
      "984": "material",
      "1201": "equipment",
      "2405": "equipment",
      "4001": "card",
      "4006": "card",
      "7053": "material",
    },
    noTradeIds: [],
    nonStackableIds: [1201, 2405],
  },
  marketSlots: { "1201": 3, "2405": 1 },
  marketWeights: { "501": 7, "601": 5, "756": 20, "984": 20, "1201": 40, "2405": 60, "4001": 1, "4006": 1, "7053": 1 },
  marketTowns: { prontera: "普隆德拉" },
};

test("classifyStorageCategory, guard evaluation, and Overcharge sell price", () => {
  const daggerMeta = SE.getItemMetaFromCatalog(1201, mockCatalogs);
  const bootsMeta = SE.getItemMetaFromCatalog(2405, mockCatalogs);
  const cardMeta = SE.getItemMetaFromCatalog(4001, mockCatalogs);

  assert.equal(SE.classifyStorageCategory(daggerMeta), "weapon");
  assert.equal(SE.classifyStorageCategory(bootsMeta), "shoes");
  assert.equal(SE.classifyStorageCategory(cardMeta), "card");

  const guard = { fav: [7053], lock: [756], on: ["card"], off: [], words: ["波利"] };
  assert.equal(SE.evaluateItemGuard(guard, { itemId: 1201, refine: 7 }, daggerMeta).kind, "auto");
  assert.equal(SE.evaluateItemGuard(guard, { itemId: 1201, locked: true }, daggerMeta).strong, true);
  assert.equal(SE.evaluateItemGuard(guard, { itemId: 756 }, SE.getItemMetaFromCatalog(756, mockCatalogs)).strong, true);
  assert.equal(SE.evaluateItemGuard(guard, { itemId: 7053 }, SE.getItemMetaFromCatalog(7053, mockCatalogs)).kind, "fav");

  // Merchant Overcharge Lv.10 = +24%
  const merch = { skills: { MC_OVERCHARGE: 10 } };
  assert.equal(SE.computeOverchargeSellPrice(merch, 100), 124);
  const sellOk = SE.evaluateStorageSellItem(merch, {}, { itemId: 7053, qty: 10 }, 10, SE.getItemMetaFromCatalog(7053, mockCatalogs));
  assert.equal(sellOk.ok, true);
  assert.equal(sellOk.gain, 930);

  // Guarded item blocked from storage sell
  const sellBlocked = SE.evaluateStorageSellItem(merch, guard, { itemId: 7053, qty: 10 }, 10, SE.getItemMetaFromCatalog(7053, mockCatalogs));
  assert.equal(sellBlocked.ok, false);
});

test("computeWithdrawFootprint and trimWithdrawSelectionToFitWeight respect weight and bag slots", () => {
  const snapshot = {
    weight: 900,
    derived: { weightMax: 1000 },
    inventory: Array.from({ length: 98 }, (_, i) => ({ uid: i + 1, itemId: 7053, qty: 1 })),
  };
  const storage = {
    items: [
      { sid: 10, itemId: 756, qty: 10 }, // weight 20 each -> 10 = 200w (over 100w remaining!)
      { sid: 11, itemId: 2405, qty: 1 }, // weight 60
      { sid: 12, itemId: 1201, qty: 1 }, // weight 40
    ],
  };

  const overFoot = SE.computeWithdrawFootprint(snapshot, storage, { 10: 10 }, mockCatalogs);
  assert.equal(overFoot.fits, false);
  assert.equal(overFoot.overWeight10, 1000); // 100.0w over

  const trimmed = SE.trimWithdrawSelectionToFitWeight(snapshot, storage, { 10: 10, 11: 1 }, mockCatalogs);
  assert.equal(trimmed[10], 5); // 5 * 20w = 100w exact fit
  assert.equal(trimmed[11], undefined); // no weight left for boots

  const exactFoot = SE.computeWithdrawFootprint(snapshot, storage, trimmed, mockCatalogs);
  assert.equal(exactFoot.fits, true);
  assert.equal(exactFoot.addWeight10, 1000);
});

test("filterAndSortStorageItems and groupStorageEntries search cards, refine, and collapse same-name gear", () => {
  const items = [
    { sid: 1, itemId: 1201, qty: 1, refine: 0, cards: [] },
    { sid: 2, itemId: 1201, qty: 1, refine: 7, cards: [4006, 4006] },
    { sid: 3, itemId: 2405, qty: 1, refine: 4, cards: [] },
  ];
  const all = SE.filterAndSortStorageItems(items, { keyField: "sid", catalogs: mockCatalogs });
  const groups = SE.groupStorageEntries(all);
  assert.equal(groups.length, 2);
  const daggerGroup = groups.find((g) => g.itemId === 1201);
  assert.equal(daggerGroup.entries.length, 2);
  assert.equal(daggerGroup.maxRefine, 7);
  assert.equal(daggerGroup.anyCarded, true);

  // Search by socketed card name
  const cardSearch = SE.filterAndSortStorageItems(items, {
    keyField: "sid",
    query: "瘋兔",
    catalogs: mockCatalogs,
  });
  assert.equal(cardSearch.length, 1);
  assert.equal(cardSearch[0].key, 2);
});

test("listPurifiableOres counts only unlocked rough ores", () => {
  const ores = SE.listPurifiableOres([
    { sid: 1, itemId: 756, qty: 12, locked: false },
    { sid: 2, itemId: 756, qty: 10, locked: true },
  ], mockCatalogs);
  assert.equal(ores.length, 1);
  assert.equal(ores[0].toId, 984);
  assert.equal(ores[0].maxMake, 2);
});

test("simulateFullMailPlan splits bag + storage items into weight-aware waves and 5-item mails", () => {
  const snapshot = {
    activity: "idle",
    weight: 900,
    derived: { weightMax: 1000 }, // 100w free
    character: { zeny: 50000 },
    inventory: [
      { uid: 1, itemId: 501, qty: 10 }, // 70w -> once mailed, frees 70w (total 170w free!)
    ],
  };
  const storage = {
    items: [
      { sid: 100, itemId: 756, qty: 10 }, // 20w each -> 10 = 200w -> needs 2 waves (8 then 2) after bag mail frees 70w!
    ],
  };
  const entries = SE.listMailableEntries(snapshot, storage, mockCatalogs, { includeStorage: true });
  const plan = SE.simulateFullMailPlan(snapshot, storage, entries, {
    recipient: "FriendA",
    note: "hi",
    mailFee: 2500,
    storageFee: 40,
    maxItems: 5,
    catalogs: mockCatalogs,
  });
  assert.equal(plan.ok, true);
  assert.equal(plan.bagMailCount, 1);
  assert.equal(plan.storageWaveCount, 2);
  assert.equal(plan.mailCount, 3);
  assert.equal(plan.withdrawFeeTotal, 80);
  assert.equal(plan.mailFeeTotal, 3 * 2540);
  assert.equal(plan.totalFee, 80 + 3 * 2540);
});

test("invertSelection, pickRangeSelection, and pickEntriesUpToCarryLimit support fast multi-select", () => {
  const snapshot = {
    weight: 900,
    derived: { weightMax: 1000 }, // 100w remaining
    inventory: [],
  };
  const storage = {
    items: [
      { sid: 1, itemId: 1201, qty: 1 }, // 40w (id 1201)
      { sid: 2, itemId: 2405, qty: 1 }, // 60w (id 2405)
      { sid: 3, itemId: 756, qty: 3 },  // 60w (id 756 -> first when sorted by id)
      { sid: 4, itemId: 7053, qty: 10 }, // 10w (id 7053 -> last)
    ],
  };
  // Display order when sorted by id: [sid 3 (756), sid 1 (1201), sid 2 (2405), sid 4 (7053)]
  const entries = SE.filterAndSortStorageItems(storage.items, { keyField: "sid", sortBy: "id", catalogs: mockCatalogs });

  // Range select rows sid 3..sid 2 -> covers [3, 1, 2]
  const picked = {};
  SE.pickRangeSelection(entries, picked, 3, 2, true);
  assert.deepEqual(Object.keys(picked).map(Number).sort(), [1, 2, 3]);

  // Invert selection -> leaves only sid 4
  const inverted = SE.invertSelection(entries, picked);
  assert.deepEqual(Object.keys(inverted).map(Number), [4]);

  // Pick up to carry limit in display order: sid 3 (60w) + sid 1 (40w) = 100w exact!
  const fitPicked = SE.pickEntriesUpToCarryLimit(snapshot, storage, entries, {}, mockCatalogs);
  assert.deepEqual(fitPicked, { 3: 3, 1: 1 });
});

test("getItemMetaFromCatalog resolves server heldItems (#900044) and built-in custom items", () => {
  const heldMap = new Map();
  SE.mergeHeldItemsIntoMap(heldMap, {
    heldItems: [
      { id: 900044, name: "限時強化武器", category: "equipment", weight: 50, cardSlots: 4, slots: ["weapon"], noTrade: true, noSell: true },
    ],
  });
  const catalogsWithHeld = { ...mockCatalogs, heldItemsById: heldMap };
  const dynMeta = SE.getItemMetaFromCatalog(900044, catalogsWithHeld);
  assert.equal(dynMeta.name, "限時強化武器");
  assert.equal(SE.classifyStorageCategory(dynMeta), "weapon");
  assert.equal(dynMeta.cardSlots, 4);
  assert.equal(dynMeta.weight, 50);

  const customTicket = SE.getItemMetaFromCatalog(900040, catalogsWithHeld);
  assert.equal(customTicket.name, "同系轉職券");
  const infBerry = SE.getItemMetaFromCatalog(900110, catalogsWithHeld);
  assert.equal(infBerry.name, "無限天地樹果實");
  assert.equal(infBerry.iconId, 607);
});

test("toItemIconBlob & collectItemIconEntriesFromPack handle Blob, ArrayBuffer, cur.data {type,bytes}, and watch:* packs", async () => {
  const pngA = new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4]);
  const pngB = new Uint8Array([137, 80, 78, 71, 5, 6, 7, 8]);
  const pngC = new Uint8Array([137, 80, 78, 71, 9, 10, 11, 12]);
  const pngD = new Uint8Array([137, 80, 78, 71, 13, 14, 15, 16]);

  // Direct blob conversion shapes
  assert.equal(SE.toItemIconBlob(null), null);
  assert.equal(SE.toItemIconBlob(new Blob([])), null);
  assert.equal(SE.toItemIconBlob(pngA.buffer)?.size, 8);
  assert.equal(SE.toItemIconBlob({ type: "image/png", bytes: pngB.buffer })?.type, "image/png");
  assert.equal(SE.toItemIconBlob({ blob: new Blob([pngC]) })?.type, "image/png");

  // Base cur.data fallback format (Safari / mobile IDB fallback: Map<path, {type, bytes}>)
  const baseDataRecord = {
    enabled: true,
    data: new Map([
      ["client/item/501.png", { type: "image/png", bytes: pngA.buffer }],
      ["/client/item/502.png", pngB],
      ["client/map/prontera.png", new Blob([pngC], { type: "image/png" })],
    ]),
  };

  // Watch extra pack (e.g. watch:items / watch:supplement)
  const archive = new Blob([pngC, pngD], { type: "application/zip" });
  const watchEntries = [
    {
      group: "items",
      archive,
      indexTable: {
        "client/item/501.png": [0, 8],      // should not override base
        "client/item/900042.png": [8, 8],   // only in watch:items
      },
    },
  ];

  const entries = SE.collectItemIconEntriesFromPack({ baseRecord: baseDataRecord, watchEntries });
  assert.equal(entries.size, 3);
  assert.equal(entries.has(501), true);
  assert.equal(entries.has(502), true);
  assert.equal(entries.has(900042), true);

  const b501 = entries.get(501)();
  assert.deepEqual(new Uint8Array(await b501.arrayBuffer()), pngA);
  const b900042 = entries.get(900042)();
  assert.deepEqual(new Uint8Array(await b900042.arrayBuffer()), pngD);

  // Even when baseRecord is disabled, watch:* extra packs still resolve item icons
  const watchOnly = SE.collectItemIconEntriesFromPack({
    baseRecord: { enabled: false, data: baseDataRecord.data },
    watchEntries,
  });
  assert.equal(watchOnly.size, 2);
  assert.equal(watchOnly.has(900042), true);

  // Detail modal artwork: client/collection/<id>.png & client/card/<id>.png (base + watch:*)
  const artBase = {
    enabled: true,
    data: new Map([
      ["client/collection/501.png", { type: "image/png", bytes: pngA.buffer }],
      ["client/card/4001.png", new Blob([pngB], { type: "image/png" })],
    ]),
  };
  const artWatch = [
    {
      group: "items",
      archive,
      indexTable: {
        "client/collection/900042.png": [0, 8],
        "client/card/4140.png": [8, 8],
      },
    },
  ];
  const artEntries = SE.collectItemDetailArtEntriesFromPack({ baseRecord: artBase, watchEntries: artWatch });
  assert.equal(artEntries.size, 4);
  assert.deepEqual(new Uint8Array(await artEntries.get("collection:501")().arrayBuffer()), pngA);
  assert.deepEqual(new Uint8Array(await artEntries.get("card:4001")().arrayBuffer()), pngB);
  assert.deepEqual(new Uint8Array(await artEntries.get("collection:900042")().arrayBuffer()), pngC);
  assert.deepEqual(new Uint8Array(await artEntries.get("card:4140")().arrayBuffer()), pngD);
});

test("filterBagDepositAllEntries excludes locked items and configured supplies while keeping unlocked non-supplies", () => {
  const supplyIds = SE.collectSupplyItemIds({
    hpPotion: { enabled: true, items: [501] },
    autoBuy: { wings: true, glass: true },
  });
  assert.equal(supplyIds.has(501), true);
  assert.equal(supplyIds.has(601), true);
  assert.equal(supplyIds.has(602), true);
  assert.equal(supplyIds.has(611), true);

  const guard = { lock: [756], fav: [7053], on: ["card"], off: [] };
  const bagItems = [
    { uid: 1, itemId: 501, qty: 20 },                  // configured supply -> skip
    { uid: 2, itemId: 601, qty: 10 },                  // autoBuy wings supply -> skip
    { uid: 3, itemId: 756, qty: 5 },                   // guard.lock (strong locked) -> skip
    { uid: 4, itemId: 1201, qty: 1, locked: true },    // item.locked -> skip
    { uid: 5, itemId: 1201, qty: 1, locked: false },   // unlocked gear -> pick
    { uid: 6, itemId: 4001, qty: 1, locked: false },   // unlocked card (soft auto-guard only) -> pick
    { uid: 7, itemId: 7053, qty: 30 },                 // fav (not locked, not supply) -> pick
  ];
  const entries = SE.filterAndSortStorageItems(bagItems, {
    keyField: "uid",
    sortBy: "id",
    guard,
    catalogs: mockCatalogs,
    supplyIds,
  });
  const picked = SE.filterBagDepositAllEntries(entries);
  assert.deepEqual(picked.map((e) => e.key).sort((a, b) => a - b), [5, 6, 7]);
});

test("defaultPickQtyForStorage defaults to 1 for storage withdraw and full qty for bag/sell", () => {
  assert.equal(SE.defaultPickQtyForStorage("storage", false, { qty: 500 }), 1);
  assert.equal(SE.defaultPickQtyForStorage("storage", true, { qty: 500 }), 500);
  assert.equal(SE.defaultPickQtyForStorage("bag", false, { qty: 500 }), 500);

  const items = [
    { sid: 1, itemId: 501, qty: 200 },
    { sid: 2, itemId: 601, qty: 50 },
    { sid: 3, itemId: 756, qty: 30 },
  ];
  const entries = SE.filterAndSortStorageItems(items, { keyField: "sid", sortBy: "id", catalogs: mockCatalogs });
  const picked = {};
  SE.pickRangeSelection(entries, picked, 1, 2, true, {
    getDefaultQty: (e) => SE.defaultPickQtyForStorage("storage", false, e.item),
  });
  assert.deepEqual(picked, { 1: 1, 2: 1 });

  const inverted = SE.invertSelection(entries, picked, {
    getDefaultQty: (e) => SE.defaultPickQtyForStorage("storage", false, e.item),
  });
  assert.deepEqual(inverted, { 3: 1 });
});

test("storage pinned items sort to the top in configured order and support toggle/move/filter", () => {
  let pinned = SE.normalizePinnedItemIds([7053, 501, 7053, -1, "abc", 601]);
  assert.deepEqual(pinned, [7053, 501, 601]);

  // Move 601 up to index 1
  pinned = SE.movePinnedItemId(pinned, 601, -1);
  assert.deepEqual(pinned, [7053, 601, 501]);

  // Toggle removes already-pinned id, then re-adds at end
  pinned = SE.togglePinnedItemIds(pinned, 501);
  assert.deepEqual(pinned, [7053, 601]);
  pinned = SE.togglePinnedItemIds(pinned, [984]);
  assert.deepEqual(pinned, [7053, 601, 984]);

  const items = [
    { sid: 10, itemId: 501, qty: 999 },  // highest qty, not pinned
    { sid: 11, itemId: 601, qty: 10 },   // pinned #2
    { sid: 12, itemId: 7053, qty: 5 },   // pinned #1
    { sid: 13, itemId: 756, qty: 200 },  // not pinned
  ];
  const sorted = SE.filterAndSortStorageItems(items, {
    keyField: "sid",
    sortBy: "qty",
    catalogs: mockCatalogs,
    pinnedIds: pinned,
  });
  assert.deepEqual(sorted.map((e) => e.item.itemId), [7053, 601, 501, 756]);
  assert.equal(sorted[0].isPinned, true);
  assert.equal(sorted[1].isPinned, true);
  assert.equal(sorted[2].isPinned, false);

  const pinnedOnly = SE.filterAndSortStorageItems(items, {
    keyField: "sid",
    sortBy: "qty",
    catalogs: mockCatalogs,
    pinnedIds: pinned,
    pinnedOnly: true,
  });
  assert.deepEqual(pinnedOnly.map((e) => e.item.itemId), [7053, 601]);
});

test("storage defaults to numeric item ID order after pinned items", () => {
  const items = [1201, 7053, 756, 2405].map((itemId, sid) => ({ sid, itemId, qty: 1 }));
  const rows = SE.filterAndSortStorageItems(items, {
    keyField: "sid", catalogs: mockCatalogs, pinnedIds: [7053],
  });
  assert.deepEqual(rows.map(row => row.item.itemId), [7053, 756, 1201, 2405]);
});

test("storage getItemMetaFromCatalog resolves equipLv, jobsLabel, and weapon type from equipReq & heldItems", () => {
  const catalogsWithReq = {
    ...mockCatalogs,
    equipReq: {
      jobSets: [["archer", "hunter", "sniper"]],
      items: {
        "1201": [15, 0, "dagger"],
        "2405": [35, -1],
      },
    },
    jobLabels: {
      archer: "弓箭手",
      hunter: "獵人",
      sniper: "神射手",
      ninja: "忍者",
    },
    heldItemsById: new Map([
      [13301, { id: 13301, name: "風魔翼型飛鏢", category: "equipment", equipLevel: 65, weaponType: "huuma", jobs: ["ninja"], slots: ["weapon"] }],
    ]),
  };

  const dagger = SE.getItemMetaFromCatalog(1201, catalogsWithReq);
  assert.equal(dagger.hasEquipReq, true);
  assert.equal(dagger.equipLv, 15);
  assert.equal(dagger.wType, "dagger");
  assert.equal(dagger.jobsLabel, "弓箭手、獵人、神射手");

  const boots = SE.getItemMetaFromCatalog(2405, catalogsWithReq);
  assert.equal(boots.equipLv, 35);
  assert.equal(boots.jobsLabel, "全職業");

  const huuma = SE.getItemMetaFromCatalog(13301, catalogsWithReq);
  assert.equal(huuma.equipLv, 65);
  assert.equal(huuma.wType, "huuma");
  assert.equal(huuma.jobsLabel, "忍者");
});
