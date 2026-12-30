const test = require("node:test");
const assert = require("node:assert/strict");

const V = require("../vending-enhancer.js");

const mockCatalogs = {
  dropCatalog: {
    items: {
      504: ["白色藥水", "consumable", 600, 15, 0],
      756: ["神之金屬原石", "material", 500, 20, 0],
      984: ["神之金屬", "material", 1000, 20, 0],
      909: ["傑勒比結晶", "etc", 3, 1, 0],
      1201: ["短劍", "equipment", 25, 40, 3],
      4001: ["波利卡片", "card", 10, 1, 0],
      4054: ["天使波利卡片", "card", 10, 1, 0],
    },
  },
  itemDetails: {
    1201: { slots: ["weapon"], atk: 17, wLv: 1, refineable: true },
    4001: { slotType: "armor" },
    4054: { slotType: "armor" },
  },
  marketWeights: { 504: 15, 756: 20, 984: 20, 909: 1, 1201: 40, 4001: 1, 4054: 1 },
  marketSlots: { 1201: 3 },
  marketTowns: { prontera: "普隆德拉", payon: "斐揚" },
};

test("computeVendTax applies 3% tax only on lines with unit price >= 1,000,000 Zeny", () => {
  const res = V.computeVendTax([
    { qty: 10, price: 999999 },  // below threshold -> 0 tax
    { qty: 2, price: 1500000 },  // 3,000,000 taxable -> 90,000 tax
  ]);
  assert.equal(res.total, 9999990 + 3000000);
  assert.equal(res.tax, 90000);
  assert.equal(res.received, res.total - 90000);
});

test("buildVendingSearchUrl and suggestItemNames build exact API queries and autocomplete", () => {
  const url = V.buildVendingSearchUrl({
    q: "短劍",
    kind: "weapon",
    part: "weapon:dagger",
    refine: 7,
    order: "desc",
    cards: true,
  }, 50);
  assert.equal(
    url,
    "/api/vending?q=%E7%9F%AD%E5%8A%8D&kind=weapon&part=weapon%3Adagger&order=desc&cards=1&refine=7&offset=50",
  );

  // Refine ignored for non-weapon/armor kind
  const cardUrl = V.buildVendingSearchUrl({ q: "波利", kind: "card", refine: 7, order: "asc" });
  assert.equal(cardUrl.includes("refine="), false);

  const hits = V.suggestItemNames("波利", mockCatalogs, 5);
  assert.deepEqual(hits.map((h) => h.name), ["波利卡片", "天使波利卡片"]);
});

test("summarizeMarketPrices filters out self and computes min/median/max/townMin accurately", () => {
  const shops = [
    { vendorId: 99, mapId: "prontera", items: [{ itemId: 984, price: 1000, qty: 50 }] }, // self -> excluded
    { vendorId: 1, mapId: "payon", items: [{ itemId: 984, price: 25000, qty: 10 }] },
    { vendorId: 2, mapId: "prontera", items: [{ itemId: 984, price: 28000, qty: 20 }] },
    { vendorId: 3, mapId: "prontera", items: [{ itemId: 984, price: 32000, qty: 5 }] },
  ];
  const stats = V.summarizeMarketPrices(shops, { selfVendorId: 99, itemId: 984, refine: 0, cardCount: 0, townMapId: "prontera" });
  assert.deepEqual(stats, {
    min: 25000,
    median: 28000,
    max: 32000,
    townMin: 28000,
    totalQty: 35,
    listingCount: 3,
  });
});

test("isCleanBuyStoreStack and listBuyingStoreMatches detect sellable bag items accurately", () => {
  assert.equal(V.isCleanBuyStoreStack({ uid: 1, itemId: 909, qty: 50 }), true);
  assert.equal(V.isCleanBuyStoreStack({ uid: 2, itemId: 909, qty: 50, locked: true }), false);
  assert.equal(V.isCleanBuyStoreStack({ uid: 3, itemId: 1201, qty: 1, refine: 4 }), false);
  assert.equal(V.isCleanBuyStoreStack({ uid: 4, itemId: 1201, qty: 1, cards: [4001] }), false);

  const snapshot = {
    mapId: "prontera",
    equipment: { weapon: 99 },
    inventory: [
      { uid: 1, itemId: 909, qty: 200 },
      { uid: 2, itemId: 909, qty: 50, locked: true },
      { uid: 99, itemId: 1201, qty: 1 }, // equipped
    ],
  };
  const buyingShops = [
    {
      ownerId: 10,
      ownerName: "買家A",
      mapId: "prontera",
      title: "高價收傑勒比",
      limit: 5000, // at 50z each -> max 100
      items: [{ itemId: 909, qty: 300, price: 50 }],
    },
    {
      ownerId: 11,
      ownerName: "買家B",
      mapId: "payon",
      title: "收白水",
      limit: 100000,
      items: [{ itemId: 504, qty: 100, price: 800 }],
    },
  ];
  const matches = V.listBuyingStoreMatches(snapshot, buyingShops);
  assert.equal(matches.length, 1);
  assert.equal(matches[0].shop.ownerId, 10);
  assert.equal(matches[0].bagQty, 200);
  assert.equal(matches[0].maxSell, 100); // capped by shop.limit / price
  assert.equal(matches[0].sameTown, true);
});

test("computeCartRemainingTakeQty, listPurifiableOresInCart, and collectPackAssets work cleanly", async () => {
  const snap = { weight: 900, derived: { weightMax: 1000 } }; // 100w left
  assert.equal(V.computeCartRemainingTakeQty(snap, 756, 10, mockCatalogs), 5); // 20w each -> 5 max

  const ores = V.listPurifiableOresInCart([
    { uid: 1, itemId: 756, qty: 17 },
    { uid: 2, itemId: 756, qty: 5, locked: true }, // locked excluded
  ], mockCatalogs);
  assert.equal(ores.length, 1);
  assert.equal(ores[0].maxMake, 3);

  const pngA = new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4]);
  const pngB = new Uint8Array([137, 80, 78, 71, 5, 6, 7, 8]);
  const assets = V.collectPackAssets({
    baseRecord: {
      enabled: true,
      data: new Map([
        ["client/item/504.png", { type: "image/png", bytes: pngA.buffer }],
        ["client/card/4001.png", new Blob([pngB], { type: "image/png" })],
      ]),
    },
  });
  assert.equal(assets.icons.has(504), true);
  assert.equal(assets.detailArt.has("card:4001"), true);
  assert.deepEqual(new Uint8Array(await assets.icons.get(504)().arrayBuffer()), pngA);
  assert.deepEqual(new Uint8Array(await assets.detailArt.get("card:4001")().arrayBuffer()), pngB);
});

test("getCartRentFee and getReturnCartBlocker enforce Kafra cart rental and return rules", () => {
  assert.equal(V.getCartRentFee("prontera"), 800);
  assert.equal(V.getCartRentFee("aldebaran"), 600);
  assert.equal(V.getCartRentFee("pay_arche"), 1200);
  assert.equal(V.getCartRentFee("prt_fild08"), 0);

  assert.equal(V.getReturnCartBlocker({ cart: null }), "尚未租用手推車");
  assert.match(V.getReturnCartBlocker({ cart: { items: [{ uid: 1 }] } }), /清空/);
  assert.match(V.getReturnCartBlocker({ cart: { items: [] }, vend: { title: "a" } }), /收攤/);
  assert.match(V.getReturnCartBlocker({ cart: { items: [] }, buyStore: { title: "b" } }), /收購商店/);
  assert.equal(V.getReturnCartBlocker({ cart: { items: [] } }), "");
});

test("groupSellEntries, setSellGroupSelection, and applyBatchPriceToSellPicked enable 1-click multi-weapon setup", () => {
  const cartItems = [
    { uid: 1, itemId: 1201, qty: 1, refine: 0 },
    { uid: 2, itemId: 1201, qty: 1, refine: 0 },
    { uid: 3, itemId: 1201, qty: 1, refine: 0 },
    { uid: 4, itemId: 1201, qty: 1, refine: 7 }, // different refine -> separate group
    { uid: 5, itemId: 1201, qty: 1, refine: 0, cards: [4001] }, // carded -> separate group
  ];
  const entries = V.filterAndSortItems(cartItems, { catalogs: mockCatalogs, keyField: "uid" });
  const groups = V.groupSellEntries(entries);
  assert.equal(groups.length, 3);
  const plainGroup = groups.find((g) => g.entries.length === 3);
  assert.ok(plainGroup);

  // Already picked 1 other item (uid 4), maxSlots = 3 -> selecting plainGroup caps at 2 copies!
  let picked = { 4: { qty: 1, price: 999999 } };
  picked = V.setSellGroupSelection(picked, plainGroup.entries, 3, 3, 250000);
  assert.equal(Object.keys(picked).length, 3);
  assert.equal(picked[4].price, 999999);
  assert.equal(picked[1].price, 250000);
  assert.equal(picked[2].price, 250000);

  // Batch price update applies to all selected copies in plainGroup at once
  picked = V.applyBatchPriceToSellPicked(picked, [1, 2, 3], 300000);
  assert.equal(picked[1].price, 300000);
  assert.equal(picked[2].price, 300000);
  assert.equal(picked[3], undefined);
  assert.equal(picked[4].price, 999999);
});

test("planBuyingStoreSellFromBagAndStorage splits heavy storage items into weight-aware waves", () => {
  // Character has 100w remaining weight (after selling 2 bag items of 20w each -> 140w free -> 7 items per wave!)
  const snap = {
    mapId: "prontera",
    weight: 900,
    derived: { weightMax: 1000 },
    character: { zeny: 5000 },
    equipment: {},
    inventory: [
      { uid: 1, itemId: 756, qty: 2 }, // 20w each -> 40w freed when sold first
    ],
  };
  const storage = {
    fees: { prontera: 40 },
    items: [
      { sid: 10, itemId: 756, qty: 12 }, // clean storage stack
      { sid: 11, itemId: 756, qty: 5, locked: true }, // locked -> ignored
    ],
  };
  const shop = { ownerId: 50, mapId: "prontera", limit: 100000 };
  const line = { itemId: 756, qty: 20, price: 2000 };

  // Want to sell all 14 clean items (2 bag + 12 storage):
  // After selling 2 bag items: free weight = 140w -> max 7 per wave -> Wave 1: 7, Wave 2: 5!
  const plan = V.planBuyingStoreSellFromBagAndStorage(snap, storage, shop, line, 14, mockCatalogs);
  assert.equal(plan.ok, true);
  assert.equal(plan.sellQty, 14);
  assert.equal(plan.fromBag, 2);
  assert.equal(plan.fromStorage, 12);
  assert.equal(plan.waves.length, 2);
  assert.deepEqual(plan.waves.map((w) => w.qty), [7, 5]);
  assert.equal(plan.withdrawFeeTotal, 80); // 2 waves * 40z
  assert.equal(plan.received, 28000);
  assert.equal(plan.netProfit, 27920);
});

test("describePriceDisplay and formatPriceByMode support both exact digits and Chinese 萬/億 text", () => {
  assert.deepEqual(V.describePriceDisplay(8500), { exact: "8,500 z", zh: "8,500 z", unit: "", tier: "base" });
  assert.deepEqual(V.describePriceDisplay(250000), { exact: "250,000 z", zh: "25萬 z", unit: "25萬", tier: "wan" });
  assert.deepEqual(V.describePriceDisplay(1500000), { exact: "1,500,000 z", zh: "150萬 z", unit: "150萬", tier: "baiwan" });
  assert.deepEqual(V.describePriceDisplay(25000000), { exact: "25,000,000 z", zh: "2,500萬 z", unit: "2,500萬", tier: "qianwan" });
  assert.deepEqual(V.describePriceDisplay(150000000), { exact: "150,000,000 z", zh: "1.5億 z", unit: "1.5億", tier: "yi" });
  assert.equal(V.formatPriceByMode(999999, "zh"), "99萬9,999 z");
  assert.equal(V.formatPriceByMode(999999, "num"), "999,999 z");
});

test("extractApiError unwraps nested { error: { code, message } } and buildBuyingSellOrdersFromBag attaches real uid", () => {
  assert.deepEqual(
    V.extractApiError({ error: { code: "INVALID_ORDER", message: "收購訂單格式錯誤" } }, "賣出失敗"),
    { code: "INVALID_ORDER", message: "收購訂單格式錯誤" },
  );
  assert.deepEqual(
    V.extractApiError({ error: "單純錯誤字串" }, "fallback"),
    { code: "", message: "單純錯誤字串" },
  );
  assert.deepEqual(
    V.extractApiError({}, "賣出失敗 (HTTP 400)"),
    { code: "", message: "賣出失敗 (HTTP 400)" },
  );

  const snap = {
    equipment: { weapon: 50 },
    inventory: [
      { uid: 50, itemId: 909, qty: 1 }, // equipped -> skip
      { uid: 51, itemId: 909, qty: 5, locked: true }, // locked -> skip
      { uid: 52, itemId: 909, qty: 10 },
      { uid: 53, itemId: 909, qty: 25 },
    ],
  };
  assert.deepEqual(
    V.buildBuyingSellOrdersFromBag(snap, 909, 1500, 30),
    [
      { uid: 53, itemId: 909, qty: 25, price: 1500 },
      { uid: 52, itemId: 909, qty: 5, price: 1500 },
    ],
  );
});

test("resolveBrowseTownMapId allows remote town browsing when outside town", () => {
  assert.equal(V.resolveBrowseTownMapId({ curMapId: "payon" }), "payon");
  assert.equal(V.resolveBrowseTownMapId({ curMapId: "gl_chyard" }), "prontera");
  assert.equal(V.resolveBrowseTownMapId({ curMapId: "gl_chyard", savedTown: "geffen" }), "geffen");
  assert.equal(V.resolveBrowseTownMapId({ curMapId: "payon", overrideTown: "prontera" }), "prontera");
  assert.equal(V.resolveBrowseTownMapId({ curMapId: "gl_chyard", overrideTown: "morocc", savedTown: "geffen" }), "morocc");
});

test("computeTownWarpInfo & cross-town planBuyingStoreSellFromBagAndStorage plan warp + storage waves cleanly", () => {
  const fieldSnap = {
    mapId: "gl_chyard",
    saveMap: "geffen",
    activity: "hunting",
    weight: 100,
    derived: { weightMax: 1000 },
    character: { baseLv: 80, zeny: 5000, skills: {} },
    inventory: [{ uid: 1, itemId: 985, qty: 2 }],
    equipment: {},
  };
  const wProntera = V.computeTownWarpInfo("prontera", fieldSnap);
  assert.equal(wProntera.sameMap, false);
  assert.equal(wProntera.fee, 1000);
  assert.equal(wProntera.blocker, "");

  const wSave = V.computeTownWarpInfo("geffen", fieldSnap);
  assert.equal(wSave.fee, 0);

  const storage = {
    fees: { prontera: 40 },
    items: [{ sid: 10, itemId: 985, qty: 10 }],
  };
  const shop = { ownerId: "buyer", mapId: "prontera", limit: 1000000 };
  const line = { itemId: 985, qty: 10, price: 20000 };
  const catalogs = { marketWeights: { "985": 20 } };

  const plan = V.planBuyingStoreSellFromBagAndStorage(fieldSnap, storage, shop, line, 10, catalogs, { targetMapId: "prontera" });
  assert.equal(plan.ok, true);
  assert.equal(plan.needsWarp, true);
  assert.equal(plan.warpFee, 1000);
  assert.equal(plan.fromBag, 2);
  assert.equal(plan.fromStorage, 8);
  assert.equal(plan.waves.length, 1);
  assert.equal(plan.netProfit, 200000 - 40 - 1000);
});

test("vending distinguishes zero, unknown and socketed equipment without changing saved price keys", () => {
  const catalogs = { dropCatalog: { items: {
    101: ["巨斧", "equipment", 0, 0, 0],
    102: ["巨斧", "equipment", 0, 0],
    103: ["巨斧", "equipment", 0, 0],
    104: ["長劍 [0]", "equipment", 0, 0, 0],
    105: ["藥水", "consumable", 0, 0, 0],
  } }, marketSlots: { 102: 4 } };
  const label = itemId => V.formatItemLabel({itemId}, catalogs);
  assert.equal(label(101), "巨斧 [0]");
  assert.equal(label(102), "巨斧 [4]");
  assert.equal(label(103), "巨斧 [?]");
  assert.equal(label(104), "長劍 [0]");
  assert.equal(label(105), "藥水");
  assert.equal(V.itemPriceSig({itemId:101, refine:7}, catalogs), "101:+7 巨斧");
  assert.equal(V.itemPriceSig({itemId:102}, catalogs), "102:巨斧 [4]");
  assert.deepEqual(V.suggestItemNames("巨斧", catalogs).map(x => x.cardSlots), [0,4,null]);
});
