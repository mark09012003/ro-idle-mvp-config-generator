const test = require("node:test");
const assert = require("node:assert/strict");

test("kachua pools cover all 6 categories with valid weights and rarest-first sorting", async () => {
  const K = await import("../tools/kachua.mjs");

  assert.deepEqual(K.KACHUA_CATEGORIES, ["weapon", "armor", "garment", "helmet", "shoes", "shield"]);
  for (const cat of K.KACHUA_CATEGORIES) {
    const entries = K.getKachuaPoolEntries(cat);
    assert.ok(entries.length >= 10, `${cat} pool should have entries`);
    const totalWeight = entries.reduce((sum, e) => sum + e.weight, 0);
    assert.ok(totalWeight > 900_000 && totalWeight <= 1_050_000, `${cat} total weight=${totalWeight}`);

    // Rarest first (ascending weight)
    for (let i = 1; i < entries.length; i++) {
      assert.ok(
        entries[i].weight > entries[i - 1].weight ||
          (entries[i].weight === entries[i - 1].weight && entries[i].itemId >= entries[i - 1].itemId),
        `${cat} should be sorted by ascending weight`,
      );
    }

    // Lookup returns matching rate
    const first = entries[0];
    const lookedUp = K.getKachuaItemInfo(cat, first.itemId);
    assert.equal(lookedUp.weight, first.weight);
    assert.ok(lookedUp.ratePct > 0);
  }

  // Unknown item returns weight 0
  assert.deepEqual(K.getKachuaItemInfo("weapon", 999999), {itemId: 999999, weight: 0, ratePct: 0});
});

test("formatKachuaRate formats common, rare, and ultra-rare drop percentages", async () => {
  const K = await import("../tools/kachua.mjs");

  assert.equal(K.formatKachuaRate(20), "20%");
  assert.equal(K.formatKachuaRate(1.5), "1.5%");
  assert.equal(K.formatKachuaRate(0.5), "0.5%");
  assert.equal(K.formatKachuaRate(0.1125), "0.11%");
  assert.equal(K.formatKachuaRate(0.0235), "0.024%");
  assert.equal(K.formatKachuaRate(0.0043), "0.0043%");
  assert.equal(K.formatKachuaRate(0), "未知");
});

test("computeKachuaBatchQty enforces bag diamonds, free slots, min weight 550, max batch 100, and remaining target", async () => {
  const K = await import("../tools/kachua.mjs");

  const makeSnap = ({diamonds = 50, usedSlots = 10, maxSlots = 100, curW = 500, maxW = 5000} = {}) => ({
    inventory: [
      ...(diamonds > 0 ? [{uid: 1, itemId: 732, qty: diamonds}] : []),
      ...Array.from({length: Math.max(0, usedSlots - (diamonds > 0 ? 1 : 0))}, (_, i) => ({uid: i + 2, itemId: 501, qty: 1})),
    ],
    maxInventorySlots: maxSlots,
    weight: curW,
    derived: {weightMax: maxW},
  });

  // Also works when derived.weightMax is missing (returns Infinity rather than falsely blocking)
  assert.equal(K.getFreeWeight({weight: 500, derived: {weightMax: 3000}}), 2500);
  assert.equal(K.getFreeWeight({weight: 500, derived: {}}), Infinity);

  // Basic happy path
  assert.equal(K.computeKachuaBatchQty(makeSnap({diamonds: 50}), 20, Infinity), 20);
  // Capped by bag diamonds
  assert.equal(K.computeKachuaBatchQty(makeSnap({diamonds: 7}), 20, Infinity), 7);
  // Capped by remaining target
  assert.equal(K.computeKachuaBatchQty(makeSnap({diamonds: 50}), 20, 5), 5);
  // Capped by free slots
  assert.equal(K.computeKachuaBatchQty(makeSnap({diamonds: 50, usedSlots: 97, maxSlots: 100}), 20, Infinity), 3);
  // Capped by Kachua max batch (100)
  assert.equal(K.computeKachuaBatchQty(makeSnap({diamonds: 300, usedSlots: 1, maxSlots: 200}), 150, Infinity), 100);
  // Blocked when free weight < 550
  assert.equal(K.computeKachuaBatchQty(makeSnap({diamonds: 50, curW: 4451, maxW: 5000}), 20, Infinity), 0);
  assert.equal(K.computeKachuaBatchQty(makeSnap({diamonds: 50, curW: 4450, maxW: 5000}), 20, Infinity), 20);
  // Blocked when no diamonds or no slots
  assert.equal(K.computeKachuaBatchQty(makeSnap({diamonds: 0}), 20, Infinity), 0);
  assert.equal(K.computeKachuaBatchQty(makeSnap({diamonds: 50, usedSlots: 100, maxSlots: 100}), 20, Infinity), 0);
});

test("planDiamondWithdrawal respects weight reserve, splits across storage stacks, and guards slot minimum", async () => {
  const K = await import("../tools/kachua.mjs");

  const snap = {
    inventory: [{uid: 1, itemId: 732, qty: 5}],
    maxInventorySlots: 100,
    weight: 1000,
    derived: {weightMax: 3000}, // freeWeight = 2000 -> default reserve 1400 -> usable 600 -> max 60 diamonds
  };
  const storage = {
    items: [
      {sid: 10, itemId: 984, qty: 100},
      {sid: 11, itemId: 732, qty: 12},
      {sid: 12, itemId: 732, qty: 30},
    ],
  };

  // Need 20 - 5 = 15 diamonds -> takes 12 from sid 11 + 3 from sid 12
  assert.deepEqual(K.planDiamondWithdrawal(snap, storage, 20), {
    items: [{sid: 11, qty: 12}, {sid: 12, qty: 3}],
    totalQty: 15,
  });

  // Explicit keepFreeWeight = 1900 -> usable 100 -> max 10 diamonds
  assert.deepEqual(K.planDiamondWithdrawal(snap, storage, 50, 1900), {
    items: [{sid: 11, qty: 10}],
    totalQty: 10,
  });

  // Low-weight character (freeWeight = 1000 < 1400) falls back to 600 reserve -> usable 400 -> max 40 diamonds
  const lowWeightSnap = {
    inventory: [],
    maxInventorySlots: 100,
    weight: 1000,
    derived: {weightMax: 2000},
  };
  assert.deepEqual(K.planDiamondWithdrawal(lowWeightSnap, storage, 25), {
    items: [{sid: 11, qty: 12}, {sid: 12, qty: 13}],
    totalQty: 25,
  });

  // When bag has 0 diamonds and only 1 free slot left, refuse withdrawal (would fill last slot)
  const almostFullSnap = {
    inventory: Array.from({length: 99}, (_, i) => ({uid: i + 1, itemId: 501, qty: 1})),
    maxInventorySlots: 100,
    weight: 500,
    derived: {maxWeight: 5000},
  };
  assert.deepEqual(K.planDiamondWithdrawal(almostFullSnap, storage, 20), {items: [], totalQty: 0});
});

test("diffNewKachuaItems strictly returns only new non-diamond UIDs", async () => {
  const K = await import("../tools/kachua.mjs");

  const before = [
    {uid: 1, itemId: 732, qty: 10},
    {uid: 2, itemId: 1201, qty: 1}, // pre-existing common weapon
  ];
  const after = [
    {uid: 1, itemId: 732, qty: 8},
    {uid: 2, itemId: 1201, qty: 1}, // untouched
    {uid: 3, itemId: 1201, qty: 1}, // newly rolled
    {uid: 4, itemId: 1262, qty: 1}, // newly rolled rare
    {uid: 5, itemId: 732, qty: 1},  // diamond excluded
  ];
  const diff = K.diffNewKachuaItems(before, after);
  assert.deepEqual(diff.map(i => i.uid), [3, 4]);
});

test("classifyKachuaDrops honors target IDs, account guard protection, unknown safety, and rarity thresholds", async () => {
  const K = await import("../tools/kachua.mjs");

  const newItems = [
    {uid: 10, itemId: 1201, qty: 1}, // weapon weight 200000 (20% common)
    {uid: 11, itemId: 1101, qty: 1}, // weapon weight 100000, but selected as user target!
    {uid: 12, itemId: 1116, qty: 1}, // weapon weight 100000, but in account fav/lock!
    {uid: 13, itemId: 1250, qty: 1, locked: true}, // item-level locked
    {uid: 14, itemId: 1262, qty: 1}, // weapon weight 235 (0.0235% rare)
    {uid: 15, itemId: 99999, qty: 1}, // unknown itemId not in pool -> safely kept
  ];

  const res = K.classifyKachuaDrops(newItems, "weapon", {
    keepMaxWeight: 5000,
    keepIds: [1101],
    protectedIds: [1116],
  });

  assert.deepEqual(res.trash.map(r => r.uid), [10]);
  assert.deepEqual(res.keep.map(r => [r.uid, r.reason]), [
    [11, "target"],
    [12, "protected"],
    [13, "protected"],
    [14, "rare"],
    [15, "unknown"],
  ]);
  assert.deepEqual(res.hitTargets.map(r => r.uid), [11]);

  // keepMaxWeight = 0 ("targets only"): rare item #1262 goes to trash unless targeted/protected
  const targetOnly = K.classifyKachuaDrops(
    [{uid: 20, itemId: 1262, qty: 1}, {uid: 21, itemId: 1120, qty: 1}],
    "weapon",
    {keepMaxWeight: 0, keepIds: [1120]},
  );
  assert.deepEqual(targetOnly.keep.map(r => r.uid), [21]);
  assert.deepEqual(targetOnly.trash.map(r => r.uid), [20]);

  // keepMaxWeight = 1_000_000 ("keep all"): everything kept
  const keepAll = K.classifyKachuaDrops([{uid: 30, itemId: 1201, qty: 1}], "weapon", {keepMaxWeight: 1_000_000});
  assert.equal(keepAll.keep.length, 1);
  assert.equal(keepAll.trash.length, 0);
});

test("buildKachuaTrashCommands and buildKachuaStoreItems generate safe batched commands", async () => {
  const K = await import("../tools/kachua.mjs");

  const one = [{uid: 101, item: {uid: 101, qty: 1}}];
  assert.deepEqual(K.buildKachuaTrashCommands(one, "sell"), [{type: "sell", uid: 101, qty: 1}]);
  assert.deepEqual(K.buildKachuaTrashCommands(one, "discard"), [{type: "discard", uid: 101, qty: 1}]);
  assert.deepEqual(K.buildKachuaTrashCommands(one, "none"), []);

  // 105 items -> chunked into sellBatch(100) + sellBatch(5)
  const many = Array.from({length: 105}, (_, i) => ({uid: i + 1, item: {uid: i + 1, qty: 1}}));
  const cmds = K.buildKachuaTrashCommands(many, "sell");
  assert.equal(cmds.length, 2);
  assert.equal(cmds[0].type, "sellBatch");
  assert.equal(cmds[0].uids.length, 100);
  assert.equal(cmds[1].type, "sellBatch");
  assert.equal(cmds[1].uids.length, 5);

  // Storage deposit caps at remaining storage slots (uses playpq.com `capacity` field, default 600)
  const keep = Array.from({length: 5}, (_, i) => ({uid: 500 + i, item: {uid: 500 + i, qty: 1}}));
  const stor = {capacity: 600, items: Array.from({length: 598}, (_, i) => ({sid: i + 1}))};
  assert.deepEqual(K.buildKachuaStoreItems(keep, stor), [
    {uid: 500, qty: 1},
    {uid: 501, qty: 1},
  ]);
});

test("sanitizeKachuaPrefs and settings export/import round-trip cleanly", async () => {
  const {sanitizeKachuaPrefs, exportAllSettings, importAllSettings} = await import("../tools/settings.mjs");

  const clean = sanitizeKachuaPrefs({
    category: "invalid",
    batchQty: 999,
    maxRolls: -5,
    keepMaxWeight: 1234,
    keepIds: [1262, "1262", -1, 0, "abc", 13004],
    keepAction: "bogus",
    trashAction: "bogus",
    useStorageDiamonds: false,
    stopOnTarget: true,
    delayMs: 50,
  });
  assert.deepEqual(clean, {
    category: "weapon",
    batchQty: 20,
    maxRolls: 100,
    keepMaxWeight: 5000,
    keepIds: [1262, 13004],
    keepAction: "storage",
    trashAction: "sell",
    useStorageDiamonds: false,
    stopOnTarget: true,
    delayMs: 200,
  });

  const mem1 = new Map();
  const store1 = {getItem: k => mem1.get(k) ?? null, setItem: (k, v) => mem1.set(k, v), removeItem: k => mem1.delete(k)};
  store1.setItem("active-tool-tab-v1", "tab-kachua");
  store1.setItem("kachua-prefs-v1", JSON.stringify({
    category: "helmet",
    batchQty: 50,
    maxRolls: 0,
    keepMaxWeight: 2000,
    keepIds: [5019, 2234],
    keepAction: "bag",
    trashAction: "discard",
    useStorageDiamonds: true,
    stopOnTarget: true,
    delayMs: 500,
  }));

  const exported = exportAllSettings(store1);
  assert.equal(exported.activeTab, "tab-kachua");
  assert.equal(exported.kachuaPrefs.category, "helmet");
  assert.deepEqual(exported.kachuaPrefs.keepIds, [5019, 2234]);

  const mem2 = new Map();
  const store2 = {getItem: k => mem2.get(k) ?? null, setItem: (k, v) => mem2.set(k, v), removeItem: k => mem2.delete(k)};
  const imported = importAllSettings(JSON.stringify(exported), store2);
  assert.equal(imported.activeTab, "tab-kachua");
  assert.deepEqual(imported.kachuaPrefs, exported.kachuaPrefs);
});
