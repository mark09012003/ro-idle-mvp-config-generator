"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const CatalogCache = require("../catalog-cache.js");
const Pharm = require("../pharmacy-auto-enhancer.js");

function makeSampleCatalog() {
  const pack = {
    items: [
      { id: 504, name: "白色藥水", category: "consumable", buy: 1200, sell: 600, weight: 15 },
      { id: 547, name: "白色纖細藥水", category: "consumable", buy: 0, sell: 1000, weight: 2 },
      { id: 713, name: "空瓶", category: "etc", buy: 6, sell: 3, weight: 2 },
      { id: 929, name: "不死心臟", category: "etc", buy: 0, sell: 100, weight: 1 },
      { id: 1061, name: "魔女之星沙", category: "etc", buy: 0, sell: 200, weight: 1 },
      { id: 1092, name: "空試管", category: "etc", buy: 3, sell: 1, weight: 1 },
      { id: 7129, name: "鹽酸瓶製作說明書", category: "etc", buy: 100000, sell: 50000, weight: 1 },
      { id: 7133, name: "纖細藥水製作說明書", category: "etc", buy: 240000, sell: 120000, weight: 1 },
      { id: 7134, name: "藥缽", category: "etc", buy: 8, sell: 4, weight: 1 },
      { id: 7136, name: "鹽酸瓶", category: "etc", buy: 0, sell: 500, weight: 1 },
    ],
    shops: [
      {
        id: "Gever Al Sharp",
        town: "aldebaran",
        name: "鍊金術士協會",
        noDiscount: true,
        items: [
          { itemId: 7134, price: 8 },
          { itemId: 7129, price: 100000 },
          { itemId: 7133, price: 240000 },
        ],
      },
      {
        id: "Tool Dealer#gef2",
        town: "geffen",
        name: "道具商人 2",
        items: [{ itemId: 1092, price: 3 }],
      },
    ],
    produce: [
      {
        item: 547,
        skill: "AM_PHARMACY",
        skillLv: 1,
        itemLv: 0,
        mats: [
          { item: 7133, qty: 0 },
          { item: 504, qty: 1 },
          { item: 1092, qty: 1 },
          { item: 1061, qty: 1 },
        ],
      },
      {
        item: 7136,
        skill: "AM_PHARMACY",
        skillLv: 1,
        itemLv: 0,
        mats: [
          { item: 7129, qty: 0 },
          { item: 713, qty: 1 },
          { item: 929, qty: 1 },
        ],
      },
      { item: 998, skill: "BS_IRON", skillLv: 1, itemLv: 21, mats: [{ item: 1002, qty: 1 }] },
    ],
    maps: [
      { id: "prontera", name: "普隆德拉", type: "town" },
      { id: "aldebaran", name: "艾爾帕蘭", type: "town" },
      { id: "geffen", name: "吉芬", type: "town" },
    ],
    monsters: [],
    jobs: [],
    skills: [],
    homunculi: [],
    pets: [],
    refine: {},
    refineServices: {},
  };
  const unlocked = new Set([
    "client/item/504.png", "client/item/547.png", "client/item/713.png",
    "client/item/929.png", "client/item/1061.png", "client/item/1092.png",
    "client/item/7129.png", "client/item/7133.png", "client/item/7134.png", "client/item/7136.png",
    "maps/prontera.png", "maps/aldebaran.png", "maps/geffen.png",
  ]);
  const universal = [1750, 1751, 501, 502, 503, 504, 645, 656, 657, 601, 602, 715, 716, 717, 713];
  return CatalogCache.buildAllCatalogs(pack, { statuses: {}, buffs: {} }, unlocked, [], [], null, universal).pharmacyCatalog;
}

test("CatalogCache builds pharmacyCatalog with AM_PHARMACY recipes, shop locations, and weights", () => {
  const cat = makeSampleCatalog();
  assert.equal(cat.toolId, 7134);
  assert.equal(cat.recipes.length, 2);
  assert.equal(cat.shops["504"].general, true);
  assert.equal(cat.shops["504"].generalPrice, 1200);
  assert.equal(cat.shops["7134"].townShops[0].town, "aldebaran");
  assert.equal(cat.shops["7134"].townShops[0].noDiscount, true);
  assert.equal(cat.shops["1092"].townShops[0].town, "geffen");
  assert.equal(cat.items["504"].w, 15);
});

test("computeBuyUnitPrice matches MC_DISCOUNT, RG_COMPULSION, and noDiscount rules", () => {
  assert.equal(Pharm.computeBuyUnitPrice({ skills: {} }, 1200, false), 1200);
  assert.equal(Pharm.computeBuyUnitPrice({ skills: { MC_DISCOUNT: 10 } }, 1200, false), 912);
  assert.equal(Pharm.computeBuyUnitPrice({ skills: { MC_DISCOUNT: 10 } }, 8, true), 8);
  assert.equal(Pharm.computeBuyUnitPrice({ skills: { RG_COMPULSION: 5 } }, 1000, false), 750);
  assert.equal(Pharm.computeBuyUnitPrice({ skills: {} }, 1200, false, { MC_DISCOUNT: 5 }), 1020);
});

test("computePharmacyRateRange matches AM_PHARMACY pre-re formula", () => {
  const snap = {
    character: {
      jobLv: 50,
      skills: { AM_PHARMACY: 10, AM_LEARNINGPOTION: 10 },
      stats: { int: 50, dex: 99, luk: 99 },
    },
    derived: { total: { int: 50, dex: 99, luk: 99 } },
  };
  // base = 500 + 3000 + 1000 + 250 + 990 + 990 = 6730
  // Slim White (547): base - roll*10 -> roll=100 => 5730 (57%), roll=1 => 6720 (67%)
  assert.deepEqual(Pharm.computePharmacyRateRange(snap, 547), { min: 57, max: 67 });
  // Acid Bottle (7136): base + roll*10 -> roll=1 => 6740 (67%), roll=100 => 7730 (77%)
  assert.deepEqual(Pharm.computePharmacyRateRange(snap, 7136), { min: 67, max: 77 });
});

test("analyzePharmacyRecipe & planPharmacyShoppingRoute compute shortfalls, discounts, and multi-town route", () => {
  const cat = makeSampleCatalog();
  const snap = {
    mapId: "prontera",
    weightPercent: 10,
    character: {
      jobLv: 50,
      zeny: 500000,
      skills: { AM_PHARMACY: 10, AM_LEARNINGPOTION: 10, MC_DISCOUNT: 10 },
      stats: { int: 40, dex: 80, luk: 80 },
    },
    derived: { weightMax: 3000, total: { int: 40, dex: 80, luk: 80 } },
    inventory: [
      { uid: 1, itemId: 1061, qty: 40 }, // 魔女之星沙 in bag
      { uid: 2, itemId: 7134, qty: 20 }, // 藥缽 in bag
    ],
    equipment: {},
  };
  const storage = {
    items: [
      { sid: 1, itemId: 7133, qty: 1 }, // 纖細說明書 in storage
      { sid: 2, itemId: 1061, qty: 80 }, // 魔女之星沙 in storage -> total 120
      { sid: 3, itemId: 504, qty: 20 }, // 白色藥水 in storage
    ],
  };

  const recipe = cat.recipes.find((r) => r.item === 547);
  const analysis = Pharm.analyzePharmacyRecipe(snap, storage, cat, recipe, 100, {
    useStorage: true,
    autoBuyShop: true,
    autoBuyManual: false,
  });

  assert.equal(analysis.maxByFarmMats, 120);
  assert.equal(analysis.missingManual, false);
  assert.equal(analysis.manualInStorageOnly, true);
  assert.equal(analysis.missingFarmMats.length, 0);
  assert.equal(analysis.canCraftNow, true);

  // Need: 504 buy 80 (912Z each = 72960), 1092 buy 100 (floor(3*0.76)=2Z each = 200), 7134 buy 80 (8Z noDiscount = 640)
  assert.equal(analysis.totalBuyZeny, 72960 + 200 + 640);
  assert.equal(analysis.heavyForSingleBag, true);

  const route = Pharm.planPharmacyShoppingRoute(analysis, "prontera", cat.towns);
  assert.equal(route.length, 3);
  assert.equal(route[0].town, "prontera");
  assert.equal(route[0].needWarp, false);
  assert.equal(route[0].items[0].itemId, 504);
  assert.equal(route[1].town, "aldebaran");
  assert.equal(route[1].needWarp, true);
  assert.equal(route[1].items[0].itemId, 7134);
  assert.equal(route[2].town, "geffen");
  assert.equal(route[2].needWarp, true);
  assert.equal(route[2].items[0].itemId, 1092);
});

test("computeWeightSafeBuyChunk caps buys cleanly within bag weight limit", () => {
  // weightMax=2000, maxPct=0.85 -> cap=1700, cur=200 -> free=1500, itemWeight=15 -> max 100
  assert.equal(Pharm.computeWeightSafeBuyChunk(15, 250, 200, 2000, 0.85), 100);
  assert.equal(Pharm.computeWeightSafeBuyChunk(15, 40, 200, 2000, 0.85), 40);
  assert.equal(Pharm.computeWeightSafeBuyChunk(15, 40, 1695, 2000, 0.85), 0);
  assert.equal(Pharm.computeWeightSafeBuyChunk(0, 50000, 1900, 2000, 0.85), 30000);
});
