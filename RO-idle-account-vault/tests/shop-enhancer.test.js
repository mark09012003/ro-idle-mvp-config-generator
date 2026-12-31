const test = require("node:test");
const assert = require("node:assert/strict");

const Shop = require("../shop-enhancer.js");

test("isWideShopViewport distinguishes desktop vs portrait/landscape mobile", () => {
  assert.equal(Shop.isWideShopViewport(1024, 800), true);
  assert.equal(Shop.isWideShopViewport(720, 700), true);
  // Narrow portrait mobile
  assert.equal(Shop.isWideShopViewport(390, 844), false);
  // Short-height landscape mobile (width >= 720, height <= 560)
  assert.equal(Shop.isWideShopViewport(844, 390), false);
  assert.equal(Shop.isWideShopViewport(760, 560), false);
});

test("shouldAutoEnterStore keeps mobile on selection menu by default (no auto-enter 通用商店)", () => {
  // Mobile initial load: wide=false, browsing=true -> do NOT auto-enter
  assert.equal(Shop.shouldAutoEnterStore({ wide: false, browsing: true, original: false }), false);
  // Mobile explicit choice: browsing=false -> enter selected shop
  assert.equal(Shop.shouldAutoEnterStore({ wide: false, browsing: false, original: false }), true);
  // Desktop wide mode: always auto-enter even if browsing was true
  assert.equal(Shop.shouldAutoEnterStore({ wide: true, browsing: true, original: false }), true);
  // Original native mode: never auto-enter
  assert.equal(Shop.shouldAutoEnterStore({ wide: true, browsing: false, original: true }), false);
});

test("groupMerchants and filterMerchantEntries organize and filter stores cleanly", () => {
  const entries = [
    { category: "日常補給", label: "通用商店", key: "1" },
    { category: "城鎮商店", label: "武器商人", key: "2" },
    { category: "城鎮商店", label: "道具商人", key: "3" },
    { category: "NPC 服務", label: "精煉師忽克連", key: "4" },
    { category: "城鎮商店", label: "防具商人", key: "5" },
  ];

  const grouped = Shop.groupMerchants(entries);
  assert.deepEqual(grouped.map(([cat]) => cat), ["常用", "道具與補給", "武器", "防具與飾品", "精煉與製作"]);

  // Filter matches display label "通用商人" as well as raw "通用商店"
  const genMatches = Shop.filterMerchantEntries(entries, "通用商人");
  assert.deepEqual(genMatches.map(e => e.label), ["通用商店"]);

  const refineMatches = Shop.filterMerchantEntries(entries, "忽克連");
  assert.deepEqual(refineMatches.map(e => e.label), ["精煉師忽克連"]);
});

test("parseShopHeaderText extracts Zeny, discount, overcharge, and weight meter cleanly", () => {
  const full = Shop.parseShopHeaderText("持有 Zeny：112,102,558 低價買進 −24% 高價賣出 +24% 負重：1,875 / 8,110（23%）");
  assert.deepEqual(full, {
    zenyText: "112,102,558",
    zeny: 112102558,
    discount: 24,
    overcharge: 24,
    weightText: "1,875",
    weightMaxText: "8,110",
    weight: 1875,
    weightMax: 8110,
    weightPercent: 23,
  });

  const plain = Shop.parseShopHeaderText("持有 Zeny: 500 負重: 120.5 / 2,000 (6%)");
  assert.deepEqual(plain, {
    zenyText: "500",
    zeny: 500,
    discount: 0,
    overcharge: 0,
    weightText: "120.5",
    weightMaxText: "2,000",
    weight: 120.5,
    weightMax: 2000,
    weightPercent: 6,
  });
});

test("parseMaxBuy50, parseItemWeight, and parseShopUnitPrice parse buy row values accurately", () => {
  assert.equal(Shop.parseMaxBuy50("每個重 1・買後負重 23%・50% 內還能買 2,180 個"), 2180);
  assert.equal(Shop.parseMaxBuy50("每個重 7・買後負重 55%・50% 內還能買 0 個"), 0);
  assert.equal(Shop.parseMaxBuy50("每個重 0・買後負重 23%"), null);

  assert.equal(Shop.parseItemWeight("每個重 0.1・買後負重 23%"), 0.1);
  assert.equal(Shop.parseItemWeight("每個重 15・買後負重 40%"), 15);
  assert.equal(Shop.parseItemWeight("每個重 0・買後負重 23%"), 0);

  // Classic price cell with struck-through original price + discounted unit price
  assert.equal(Shop.parseShopUnitPrice("1,200 912"), 912);
  assert.equal(Shop.parseShopUnitPrice("50"), 50);
  // UI2 detail price line
  assert.equal(Shop.parseShopUnitPrice("單價 1,200 912 Zeny・持有 12"), 912);
});

test("computeMaxBuyByWeight computes exact 100% weight max bounded by Zeny, reserve fee, and 30k cap", () => {
  // 0.1 weight precision (e.g. arrows): (8110 - 1875.5) = 6234.5 -> 62345 units / 1 unit = 62345 -> capped at 30000
  const arrow = Shop.computeMaxBuyByWeight({
    weight: 1875.5,
    weightMax: 8110,
    eachWeight: 0.1,
    zeny: 5000000,
    unitPrice: 1,
    maxQty: 30000,
  });
  assert.equal(arrow.byWeight, 62345);
  assert.equal(arrow.qty, 30000);

  // Weight-limited: (8110 - 1875) / 15 = 415.66 -> 415
  const pot = Shop.computeMaxBuyByWeight({
    weight: 1875,
    weightMax: 8110,
    eachWeight: 15,
    zeny: 5000000,
    unitPrice: 912,
  });
  assert.equal(pot.byWeight, 415);
  assert.equal(pot.qty, 415);

  // Zeny-limited with 100z storage fee reserve: (1000 - 100) / 300 = 3
  const reserved = Shop.computeMaxBuyByWeight({
    weight: 0,
    weightMax: 5000,
    eachWeight: 1,
    zeny: 1000,
    unitPrice: 300,
    reserveZeny: 100,
  });
  assert.equal(reserved.byZeny, 3);
  assert.equal(reserved.qty, 3);
});

test("diffAddedInventoryItems isolates exact newly bought stackable and unstackable items", () => {
  // Stackable: already had 100 white potions (uid 12), bought 500 -> deposit only 500
  const stackDiff = Shop.diffAddedInventoryItems(
    [{ uid: 12, itemId: 504, qty: 100 }],
    [{ uid: 12, itemId: 504, qty: 600 }],
    504,
    500,
  );
  assert.deepEqual(stackDiff, { items: [{ uid: 12, qty: 500 }], totalQty: 500 });

  // Unstackable equipment: keep existing +7 sword (uid 5), deposit only the 2 newly bought swords (uids 91, 92)
  const equipDiff = Shop.diffAddedInventoryItems(
    [{ uid: 5, itemId: 1104, qty: 1, refine: 7 }],
    [
      { uid: 5, itemId: 1104, qty: 1, refine: 7 },
      { uid: 91, itemId: 1104, qty: 1 },
      { uid: 92, itemId: 1104, qty: 1 },
    ],
    1104,
    2,
  );
  assert.deepEqual(equipDiff, {
    items: [{ uid: 91, qty: 1 }, { uid: 92, qty: 1 }],
    totalQty: 2,
  });
});

test("extractItemMetaFromText extracts itemId and clean display name without #id or equip notes", () => {
  assert.deepEqual(
    Shop.extractItemMetaFromText("紅色藥水 #501", "#501"),
    { itemId: 501, itemName: "紅色藥水" },
  );
  assert.deepEqual(
    Shop.extractItemMetaFromText("長劍 [3] #1104 （Lv 12・目前職業不能裝備）", "#1104"),
    { itemId: 1104, itemName: "長劍 [3]" },
  );
});
