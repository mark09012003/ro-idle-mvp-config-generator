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

test("CatalogCache builds unified craftCatalog with Blacksmith tools, produce recipes, arrows, and quivers", () => {
  const pack = {
    items: [
      { id: 612, name: "攜帶用熔礦爐", category: "material", buy: 150, sell: 75, weight: 20, produceTool: 21 },
      { id: 613, name: "鋼鐵錘子", category: "material", buy: 1000, sell: 500, weight: 20, produceTool: 1 },
      { id: 614, name: "黃金錘子", category: "material", buy: 3000, sell: 1500, weight: 30, produceTool: 2 },
      { id: 998, name: "鐵", category: "etc", buy: 0, sell: 50, weight: 5 },
      { id: 999, name: "鋼鐵", category: "etc", buy: 0, sell: 500, weight: 10 },
      { id: 1002, name: "鐵礦石", category: "etc", buy: 0, sell: 25, weight: 15 },
      { id: 1003, name: "煤炭", category: "etc", buy: 0, sell: 250, weight: 5 },
      { id: 1110, name: "擊刺長劍", category: "equipment", buy: 0, sell: 1000, weight: 120 },
      { id: 994, name: "火靈原石", category: "etc", buy: 0, sell: 500, weight: 30 },
      { id: 1000, name: "星星的角", category: "etc", buy: 0, sell: 1000, weight: 10 },
      { id: 715, name: "黃色魔力礦石", category: "etc", buy: 600, sell: 300, weight: 3 },
      { id: 1756, name: "地靈箭矢", category: "ammo", buy: 0, sell: 2, weight: 0.2 },
      { id: 1768, name: "睡眠箭矢", category: "ammo", buy: 0, sell: 1, weight: 0.3 },
      { id: 12012, name: "地靈箭矢筒", category: "consumable", buy: 0, sell: 0, weight: 25, effect: { bundle: { itemId: 1756, qty: 500 } } },
    ],
    shops: [
      {
        id: "Tool Dealer#prt_forge",
        town: "prontera",
        name: "鍛造工具商人",
        items: [
          { itemId: 612, price: 150 },
          { itemId: 613, price: 1000 },
          { itemId: 614, price: 3000 },
        ],
      },
    ],
    produce: [
      { item: 999, skill: "BS_STEEL", skillLv: 1, itemLv: 21, mats: [{ item: 998, qty: 5 }, { item: 1003, qty: 1 }] },
      { item: 1110, skill: "BS_SWORD", skillLv: 2, itemLv: 2, mats: [{ item: 999, qty: 20 }] },
    ],
    arrows: [
      { source: 715, make: [{ itemId: 1768, qty: 1 }, { itemId: 1756, qty: 30 }] },
    ],
    maps: [{ id: "prontera", name: "普隆德拉", type: "town" }],
    skills: [
      { id: "BS_STEEL", name: "鋼鐵製造", sp: [] },
      { id: "BS_SWORD", name: "單手劍製作", sp: [] },
    ],
    monsters: [],
    jobs: [],
    homunculi: [],
    pets: [],
    refine: {},
    refineServices: {},
  };
  const unlocked = new Set(pack.items.map((i) => `client/item/${i.id}.png`).concat(["maps/prontera.png"]));
  const universal = [715, 716, 717];
  const craft = CatalogCache.buildAllCatalogs(pack, { statuses: {}, buffs: {} }, unlocked, [], [], null, universal).craftCatalog;

  assert.equal(craft.produceRecipes.length, 2);
  assert.equal(craft.arrowRecipes.length, 1);
  assert.deepEqual(craft.quiverArrows, [1756]);
  assert.equal(craft.arrowRecipes[0].make.find((m) => m.itemId === 1756).quiverable, true);
  assert.equal(craft.arrowRecipes[0].make.find((m) => m.itemId === 1768).quiverable, false);

  // Quick search for Blacksmith & Archer
  assert.equal(Pharm.filterProduceRecipes(craft.produceRecipes, "鋼鐵", craft).length, 2); // matches both product 鋼鐵 and mat 鋼鐵!
  assert.equal(Pharm.filterProduceRecipes(craft.produceRecipes, "擊刺", craft, { skillCat: "BS_SWORD" }).length, 1);
  assert.equal(Pharm.filterProduceRecipes(craft.produceRecipes, "擊刺", craft, { skillCat: "ore" }).length, 0);

  // Blacksmith analysis: smelting Steel (SP=0) auto-buys 612 攜帶用熔礦爐 in prontera
  const bsSnap = {
    mapId: "geffen",
    weightPercent: 10,
    character: {
      jobLv: 50,
      zeny: 200000,
      skills: { BS_STEEL: 5, BS_SWORD: 3, BS_WEAPONRESEARCH: 10, MC_DISCOUNT: 10 },
      stats: { dex: 90, luk: 90 },
    },
    derived: { weightMax: 4000, total: { dex: 90, luk: 90 } },
    inventory: [{ uid: 1, itemId: 998, qty: 100 }, { uid: 2, itemId: 1003, qty: 20 }],
    equipment: {},
  };
  const steelRecipe = craft.produceRecipes.find((r) => r.item === 999);
  const bsAnalysis = Pharm.analyzeProduceRecipe(bsSnap, { items: [] }, craft, steelRecipe, 20, { useStorage: true, autoBuyShop: true });
  assert.equal(bsAnalysis.isInstant, true);
  assert.equal(bsAnalysis.spCost, 0);
  assert.equal(bsAnalysis.canCraftNow, true);
  const furnaceLine = bsAnalysis.lines.find((l) => l.itemId === 612);
  assert.equal(furnaceLine.willBuyQty, 20);
  assert.equal(furnaceLine.unitPrice, 114); // floor(150 * 0.76) = 114
  assert.deepEqual(bsAnalysis.requiredTowns, ["prontera"]);

  // Blacksmith weapon forging rate with element stone + star crumb
  const swordRecipe = craft.produceRecipes.find((r) => r.item === 1110);
  const ratePlain = Pharm.computeProduceRateRange(bsSnap, swordRecipe, {});
  const rateElemStar = Pharm.computeProduceRateRange(bsSnap, swordRecipe, { element: 994, stars: 1 });
  assert.equal(rateElemStar.max, Math.max(0, ratePlain.max - 40)); // -25% element -15% 1 star = -40%

  // Archer arrow search by target arrow name ("地靈") & analysis
  const archerSnap = {
    mapId: "prontera",
    weightPercent: 10,
    character: { jobLv: 50, zeny: 100000, skills: { AC_MAKINGARROW: 1 }, stats: { dex: 80, luk: 10 } },
    derived: { weightMax: 2500, total: { dex: 80, luk: 10 } },
    inventory: [],
    equipment: {},
  };
  const foundArrows = Pharm.filterArrowRecipes(craft.arrowRecipes, "地靈", archerSnap, { items: [] }, craft);
  assert.equal(foundArrows.length, 1);
  assert.equal(foundArrows[0].source, 715);
  const arrowAnalysis = Pharm.analyzeArrowRecipe(archerSnap, { items: [] }, craft, foundArrows[0], 50, { useStorage: true, autoBuyShop: true });
  assert.equal(arrowAnalysis.quiverable, true);
  assert.equal(arrowAnalysis.line.willBuyQty, 50);
  assert.equal(arrowAnalysis.totalBuyZeny, 30000);
  assert.equal(arrowAnalysis.outputs.find((o) => o.itemId === 1756).totalQty, 1500);
});

test("Pushcart carry capacity, cart-aware analysis, refill planning, and SP potion lookup", () => {
  const cat = makeSampleCatalog();
  const weights = Object.fromEntries(Object.entries(cat.items).map(([k, v]) => [k, v.w]));
  // Alchemist with 7000 bag weight + 8000 Pushcart (not vending!)
  const snap = {
    mapId: "prontera",
    weightPercent: 5,
    character: {
      jobLv: 70,
      sp: 100,
      zeny: 2000000,
      skills: { AM_PHARMACY: 10, AM_LEARNINGPOTION: 10, MC_DISCOUNT: 10, MC_PUSHCART: 10 },
      stats: { int: 50, dex: 99, luk: 99 },
    },
    derived: { weightMax: 7000, total: { int: 50, dex: 99, luk: 99 } },
    inventory: [
      { uid: 1, itemId: 7133, qty: 1 }, // 纖細藥水製作說明書
      { uid: 2, itemId: 505, qty: 10 }, // 藍色藥水 (SP potion)
    ],
    cart: {
      weight: 3000,
      maxWeight: 8000,
      maxSlots: 100,
      items: [
        { uid: 201, itemId: 504, qty: 200 }, // 200 White Potions already in cart (3000 weight)
      ],
    },
    equipment: {},
    config: { spPotion: { enabled: true, items: [505] } },
  };
  const storage = {
    items: [
      { sid: 1, itemId: 1061, qty: 500 }, // 魔女之星沙
    ],
  };

  const recipe = cat.recipes.find((r) => r.item === 547);
  // 400 Slim White = 400 * 18 = 7200 weight (> 7000 bag max, easily fits in 8000 cart + 3360 bag budget!)
  const analysis = Pharm.analyzeProduceRecipe(snap, storage, cat, recipe, 400, { useStorage: true, autoBuyShop: true });
  // Already has 200 White Potions in cart -> only needs to buy 200 more!
  assert.equal(analysis.lines.find((l) => l.itemId === 504).cart, 200);
  assert.equal(analysis.lines.find((l) => l.itemId === 504).willBuyQty, 200);

  const cap = Pharm.computeCartCarryCapacity(snap, analysis, weights, { keepBagUnder50: true });
  assert.equal(cap.hasCart, true);
  assert.equal(cap.perUnitMatWeight, 18);
  assert.equal(cap.totalNeededWeight, 7200);
  assert.equal(cap.fitsSingleTrip, true);
  assert.ok(cap.maxUnits >= 600);

  // Plan cart refill for a batch of 80: should take 80 of 504 from cart uid 201
  const takes = Pharm.planCartRefillTakes(snap, analysis, 80);
  assert.deepEqual(takes, [{ uid: 201, qty: 80, itemId: 504, name: "白色藥水" }]);

  // SP potion lookup prefers configured spPotion in bag
  const spPot = Pharm.findBagSpPotionStack(snap, { "505": { n: "藍色藥水", u: ["sp"] } });
  assert.deepEqual(spPot, { uid: 2, itemId: 505, name: "藍色藥水" });
});

test("2-stage pre-craft (White Herb -> White Potion -> Slim White) avoids shop White Potions, merges Medicine Bowls, and minimizes warps via saveMap", () => {
  const pack = {
    items: [
      { id: 504, name: "白色藥水", category: "consumable", buy: 1200, sell: 600, weight: 15 },
      { id: 509, name: "白色藥草", category: "consumable", buy: 0, sell: 100, weight: 7 },
      { id: 547, name: "白色纖細藥水", category: "consumable", buy: 0, sell: 1000, weight: 2 },
      { id: 1061, name: "魔女之星沙", category: "etc", buy: 0, sell: 200, weight: 1 },
      { id: 1092, name: "空試管", category: "etc", buy: 3, sell: 1, weight: 1 },
      { id: 1093, name: "空藥瓶", category: "etc", buy: 10, sell: 5, weight: 1 },
      { id: 7133, name: "纖細藥水製作說明書", category: "etc", buy: 240000, sell: 120000, weight: 1 },
      { id: 7134, name: "藥缽", category: "etc", buy: 8, sell: 4, weight: 1 },
      { id: 7144, name: "一般藥水製作說明書", category: "etc", buy: 100000, sell: 50000, weight: 1 },
    ],
    shops: [
      { id: "Gever Al Sharp", town: "aldebaran", name: "鍊金術士協會", noDiscount: true, items: [{ itemId: 7134, price: 8 }, { itemId: 7133, price: 240000 }, { itemId: 7144, price: 100000 }] },
      { id: "Tool Dealer#gef2", town: "geffen", name: "道具商人 2", items: [{ itemId: 1092, price: 3 }, { itemId: 1093, price: 10 }] },
    ],
    produce: [
      { item: 504, skill: "AM_PHARMACY", skillLv: 1, itemLv: 0, mats: [{ item: 7144, qty: 0 }, { item: 509, qty: 1 }, { item: 1093, qty: 1 }] },
      { item: 547, skill: "AM_PHARMACY", skillLv: 1, itemLv: 0, mats: [{ item: 7133, qty: 0 }, { item: 504, qty: 1 }, { item: 1092, qty: 1 }, { item: 1061, qty: 1 }] },
    ],
    arrows: [],
    maps: [
      { id: "aldebaran", name: "艾爾帕蘭", type: "town" },
      { id: "geffen", name: "吉芬", type: "town" },
    ],
    skills: [{ id: "AM_PHARMACY", name: "配藥", sp: [5] }],
    monsters: [], jobs: [], homunculi: [], pets: [], refine: {}, refineServices: {},
  };
  const unlocked = new Set(pack.items.map((i) => `client/item/${i.id}.png`).concat(["maps/aldebaran.png", "maps/geffen.png"]));
  const craft = CatalogCache.buildAllCatalogs(pack, { statuses: {}, buffs: {} }, unlocked, [], [], null, [504]).craftCatalog;
  const weights = Object.fromEntries(Object.entries(craft.items).map(([k, v]) => [k, v.w]));

  const snap = {
    mapId: "aldebaran",
    saveMap: "aldebaran",
    weightPercent: 5,
    character: {
      jobLv: 70,
      zeny: 500000,
      skills: { AM_PHARMACY: 10, AM_LEARNINGPOTION: 10, MC_DISCOUNT: 10, MC_PUSHCART: 10 },
      stats: { int: 50, dex: 99, luk: 99 },
    },
    derived: { weightMax: 8170, total: { int: 50, dex: 99, luk: 99 } },
    inventory: [
      { uid: 1, itemId: 7133, qty: 1 },
      { uid: 2, itemId: 7144, qty: 1 },
    ],
    cart: { weight: 0, maxWeight: 8000, maxSlots: 100, items: [] },
    equipment: {},
  };
  const storage = {
    items: [
      { sid: 1, itemId: 509, qty: 800 }, // 白色藥草 x800
      { sid: 2, itemId: 1061, qty: 800 }, // 魔女之星沙 x800
    ],
  };

  assert.equal(Pharm.selectCheapestReturnKafraTown({ mapId: "gl_chyard", saveMap: "aldebaran" }), "aldebaran");
  assert.equal(Pharm.selectCheapestReturnKafraTown({ mapId: "gl_chyard", saveMap: "geffen" }), "geffen");

  const slimRecipe = craft.produceRecipes.find((r) => r.item === 547);
  const sub = Pharm.findPreCraftSubRecipe(slimRecipe, craft, snap.character.skills);
  assert.equal(sub.baseItemId, 504);

  const analysis = Pharm.analyzeProduceRecipe(snap, storage, craft, slimRecipe, 800, {
    useStorage: true,
    autoBuyShop: true,
    preCraftBase: true,
  });
  assert.equal(analysis.canCraftNow, true);
  assert.equal(analysis.preCraft.preCraftQty, 800);
  // ZERO White Potions bought from shop!
  assert.equal(analysis.lines.find((l) => l.itemId === 504).willBuyQty, 0);
  // Medicine Bowls merged across Stage 1 (800) + Stage 2 (800) = 1600!
  assert.equal(analysis.lines.find((l) => l.itemId === 7134).needed, 1600);
  assert.equal(analysis.lines.find((l) => l.itemId === 1093).willBuyQty, 800);
  assert.equal(analysis.lines.find((l) => l.itemId === 1092).willBuyQty, 800);
  // Total material weight = 800 * 12 = 9600 (vs 14400 when buying White Potions!) -> fits in ONE single trip!
  const cap = Pharm.computeCartCarryCapacity(snap, analysis, weights, { keepBagUnder50: true });
  assert.equal(cap.totalNeededWeight, 9600);
  assert.equal(cap.fitsSingleTrip, true);

  // Shopping route: starts in aldebaran (0 warp for 7134), warps ONCE to geffen for BOTH 1093 & 1092!
  const route = Pharm.planPharmacyShoppingRoute(analysis, "aldebaran", craft.towns, "aldebaran");
  assert.equal(route.length, 2);
  assert.equal(route[0].town, "aldebaran");
  assert.equal(route[0].needWarp, false);
  assert.equal(route[1].town, "geffen");
  assert.equal(route[1].items.length, 2);
});

test("computeManualProduceLimit and computeManualArrowLimit respect bag mats, tools, SP, extras, and 100 cap", () => {
  const craftCatalog = {
    items: {
      "504": { n: "白色藥水" },
      "1061": { n: "魔女之星沙" },
      "1092": { n: "空試管" },
      "7133": { n: "纖細藥水製作說明書" },
      "7134": { n: "藥缽" },
      "994": { n: "火靈原石" },
      "1000": { n: "星星的角" },
      "999": { n: "鋼鐵" },
      "613": { n: "鐵鎚" },
    },
    produceTools: [{ id: 613, n: "鐵鎚", lv: 1 }],
  };
  const slimRecipe = {
    item: 547,
    name: "白色纖細藥水",
    skill: "AM_PHARMACY",
    skillLv: 1,
    itemLv: 0,
    sp: [5],
    mats: [
      { item: 7133, qty: 0 },
      { item: 504, qty: 1 },
      { item: 1092, qty: 1 },
      { item: 1061, qty: 1 },
    ],
  };
  const snap = {
    activity: "stopped",
    character: { sp: 32, skills: { AM_PHARMACY: 10, BS_SWORD: 3 } },
    inventory: [
      { uid: 1, itemId: 7133, qty: 1 },
      { uid: 2, itemId: 504, qty: 20 },
      { uid: 3, itemId: 1092, qty: 15 },
      { uid: 4, itemId: 1061, qty: 10 },
      { uid: 5, itemId: 7134, qty: 8 },
      { uid: 6, itemId: 999, qty: 20 },
      { uid: 7, itemId: 613, qty: 5 },
      { uid: 8, itemId: 994, qty: 2 },
      { uid: 9, itemId: 1000, qty: 4 },
      { uid: 10, itemId: 998, qty: 25 },
    ],
    equipment: {},
  };

  // SP=32 / 5 = 6, bagMatMax = 8 (limited by 藥缽) -> maxQty = 6
  const pLim = Pharm.computeManualProduceLimit(snap, slimRecipe, craftCatalog);
  assert.equal(pLim.bagMatMax, 8);
  assert.equal(pLim.spMax, 6);
  assert.equal(pLim.maxQty, 6);

  // Weapon forging with fire stone + 2 stars -> singleOnly = true -> maxQty = 1
  const swordRecipe = {
    item: 1101,
    name: "長劍",
    skill: "BS_SWORD",
    skillLv: 1,
    itemLv: 1,
    sp: [0],
    mats: [{ item: 999, qty: 2 }],
  };
  const wLim = Pharm.computeManualProduceLimit(snap, swordRecipe, craftCatalog, { element: "fire", stars: 2 });
  assert.equal(wLim.singleOnly, true);
  assert.equal(wLim.maxQty, 1);

  // Plain weapon forging (no element/stars) -> limited by hammer qty 5
  const wPlain = Pharm.computeManualProduceLimit(snap, swordRecipe, craftCatalog);
  assert.equal(wPlain.singleOnly, false);
  assert.equal(wPlain.maxQty, 5);

  // Arrow crafting: SP=32 / 10 = 3, bag source qty = 25 -> maxQty = 3
  const arrowLim = Pharm.computeManualArrowLimit(snap, { source: 998, sourceName: "鐵" });
  assert.equal(arrowLim.bagMatMax, 25);
  assert.equal(arrowLim.spMax, 3);
  assert.equal(arrowLim.maxQty, 3);

  // Low SP blocks manual arrow with clear reason
  const lowSp = Pharm.computeManualArrowLimit({ ...snap, character: { ...snap.character, sp: 5 } }, { source: 998, sourceName: "鐵" });
  assert.equal(lowSp.maxQty, 0);
  assert.match(lowSp.reason, /SP 不足/);

  // Numeric element stone ID (994 = fire) also enforces singleOnly + bag check
  const wNumElem = Pharm.computeManualProduceLimit(snap, swordRecipe, craftCatalog, { element: 994, stars: 0 });
  assert.equal(wNumElem.singleOnly, true);
  assert.equal(wNumElem.maxQty, 1);

  // Sage SA_CREATECON: empty sp:[] falls back to 30 SP, respects bag mats (7433 + 904*3) and SP
  const sageRecipe = {
    item: 12114,
    name: "火 肯貝特",
    skill: "SA_CREATECON",
    skillLv: 1,
    itemLv: 23,
    sp: [],
    mats: [
      { item: 7433, qty: 1 },
      { item: 904, qty: 3 },
    ],
  };
  const sageCatalog = {
    items: { "7433": { n: "大卷軸" }, "904": { n: "蠍子尾巴" } },
    produceTools: [],
  };
  const sageSnap = {
    activity: "stopped",
    character: { sp: 95, skills: { SA_CREATECON: 1 } },
    inventory: [
      { uid: 1, itemId: 7433, qty: 10 },
      { uid: 2, itemId: 904, qty: 15 },
    ],
    equipment: {},
  };
  assert.equal(Pharm.getRecipeSpCost(sageRecipe, 1), 30);
  const sageLim = Pharm.computeManualProduceLimit(sageSnap, sageRecipe, sageCatalog);
  assert.equal(sageLim.spCost, 30);
  assert.equal(sageLim.bagMatMax, 5);
  assert.equal(sageLim.spMax, 3);
  assert.equal(sageLim.maxQty, 3);
});

test("findCraftGroupsInDoc matches collapsible legends (▼ 製作) and skips lookup boxes without <ul>", () => {
  const mkGroup = (legendText, { hasUl = true, inDialog = false } = {}) => ({
    dataset: {},
    closest: (sel) => (inDialog && sel === '[role="dialog"]' ? {} : null),
    querySelector: (sel) => {
      if (sel.includes("legend")) return { textContent: legendText };
      if (sel.includes("ul")) return hasUl ? {} : null;
      return null;
    },
  });
  const lookupBox = mkGroup("製作", { hasUl: false });
  const dialogBox = mkGroup("製作", { hasUl: true, inDialog: true });
  const realProduce = mkGroup("▼ 製作", { hasUl: true });
  const realArrow = mkGroup("▼ 製作箭矢", { hasUl: true });
  const found = Pharm.findCraftGroupsInDoc({
    querySelectorAll: () => [lookupBox, dialogBox, realProduce, realArrow],
  });
  assert.strictEqual(found.produce?.group, realProduce);
  assert.strictEqual(found.arrow?.group, realArrow);
});
