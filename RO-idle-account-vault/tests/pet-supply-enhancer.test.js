const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../quick-config-model.js");
const PetSup = require("../pet-supply-enhancer.js");
const CatalogCache = require("../catalog-cache.js");

test("CatalogCache.buildAllCatalogs exposes runtime petCatalog with shopBuyable and shopPrice", () => {
  const built = CatalogCache.buildAllCatalogs({
    items: [
      { id: 528, name: "魔物飼料", category: "etc" },
      { id: 531, name: "蘋果汁", category: "consumable" },
    ],
    monsters: [
      { id: 1002, name: "波利", lv: 1 },
      { id: 1107, name: "沙漠幼狼", lv: 10 },
    ],
    maps: [],
    shops: [
      { id: "Butcher#prt", town: "prontera", name: "肉販", items: [{ itemId: 528, price: 60 }] },
    ],
    pets: [
      { mob: 1002, name: "波利", egg: 9001, food: 531, fullness: 3, hungryDelayMs: 60000, hungerIncrease: 20 },
      { mob: 1107, name: "沙漠幼狼", egg: 9006, food: 528, fullness: 4, hungryDelayMs: 60000, hungerIncrease: 20 },
    ],
  }, { statuses: {}, buffs: {} }, new Set(["item/528", "item/531", "mob/1002", "mob/1107"]));

  assert.equal(built.petCatalog["1002"].foodId, 531);
  assert.equal(built.petCatalog["1002"].shopBuyable, false);
  assert.equal(built.petCatalog["1002"].shopPrice, null);

  assert.equal(built.petCatalog["1107"].foodId, 528);
  assert.equal(built.petCatalog["1107"].shopBuyable, true);
  assert.equal(built.petCatalog["1107"].shopPrice, 60);
});

test("estimatePetFeedsPerHour and readPetFoodSupplyState report rate, bag count, and conflicts", () => {
  const rate = PetSup.estimatePetFeedsPerHour({ fullness: 4, hungryDelayMs: 60000, hungerIncrease: 20 });
  assert.deepEqual(rate, { feedEveryMin: 5, feedsPerHour: 12 });

  const snap = {
    inventory: [
      { uid: 1, itemId: 528, qty: 12 },
      { uid: 2, itemId: 528, qty: 5, locked: true }, // locked doesn't count for auto-feed
    ],
    config: {
      restock: [{ itemId: 528, below: 10, qty: 60 }],
      townBuy: [{ itemId: 528, below: 10, qty: 60 }],
      autoSell: [528],
      autoDiscard: [],
      autoStorage: { enabled: true, abovePercent: 70, items: [528] },
    },
  };
  const st = PetSup.readPetFoodSupplyState(snap, 528);
  assert.equal(st.bagQty, 12);
  assert.equal(st.useRestock, true);
  assert.equal(st.useTownBuy, true);
  assert.equal(st.below, 10);
  assert.equal(st.qty, 60);
  assert.deepEqual(st.conflicts, ["回城賣出", "自動存倉"]);
});

test("buildPetFoodSupplyPlan upserts restock/townBuy, cleans conflicts, syncs numeric profiles, and respects shopBuyable", () => {
  const snap = {
    activeProfile: "01",
    config: {
      lockMap: "prt_fild08",
      autoSell: [528, 909],
      autoDiscard: [528],
      autoStorage: { enabled: true, abovePercent: 70, items: [528, 984] },
      restock: [],
      townBuy: [],
    },
    profiles: [
      { name: "01", config: { lockMap: "prt_fild08", autoSell: [528, 909] } },
      { name: "02", config: { lockMap: "gl_knt02", autoSell: [528, 909] } },
    ],
  };

  // Invalid qty < below rejected
  const bad = PetSup.buildPetFoodSupplyPlan(M, snap, 528, { useRestock: true, below: 50, qty: 20 });
  assert.equal(bad.ok, false);

  // Enable both restock + townBuy -> cleans conflicts and syncs profiles 01 & 02
  const plan = PetSup.buildPetFoodSupplyPlan(M, snap, 528, {
    useRestock: true,
    useTownBuy: true,
    below: 10,
    qty: 60,
    shopBuyable: true,
  });
  assert.equal(plan.ok, true);
  assert.equal(plan.changed, true);
  assert.equal(plan.commands.length, 3); // updateConfig + profileSave 01 + profileSave 02
  assert.deepEqual(plan.cleanedConflicts, ["回城賣出", "丟棄清單", "自動存倉"]);
  assert.deepEqual(plan.commands[0].config.restock, [{ itemId: 528, below: 10, qty: 60 }]);
  assert.deepEqual(plan.commands[0].config.townBuy, [{ itemId: 528, below: 10, qty: 60 }]);
  assert.deepEqual(plan.commands[0].config.autoSell, [909]);
  assert.deepEqual(plan.commands[0].config.autoStorage.items, [984]);
  assert.equal(plan.commands[2].config.lockMap, "gl_knt02");

  // Non-shop-buyable food ignores useTownBuy=true
  const noShop = PetSup.buildPetFoodSupplyPlan(M, snap, 531, {
    useRestock: true,
    useTownBuy: true,
    below: 5,
    qty: 30,
    shopBuyable: false,
  });
  assert.equal(noShop.ok, true);
  assert.deepEqual(noShop.commands[0].config.restock, [{ itemId: 531, below: 5, qty: 30 }]);
  assert.deepEqual(noShop.commands[0].config.townBuy || [], []);

  // Remove both
  const withSupply = { ...snap, config: plan.commands[0].config };
  const removed = PetSup.buildPetFoodSupplyPlan(M, withSupply, 528, { useRestock: false, useTownBuy: false });
  assert.equal(removed.ok, true);
  assert.deepEqual(removed.commands[0].config.restock || [], []);
  assert.deepEqual(removed.commands[0].config.townBuy || [], []);
});
