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
    weightPercent: 6,
  });
});

test("parseMaxBuy50 extracts max buyable quantity within 50% weight", () => {
  assert.equal(Shop.parseMaxBuy50("每個重 1・買後負重 23%・50% 內還能買 2,180 個"), 2180);
  assert.equal(Shop.parseMaxBuy50("每個重 7・買後負重 55%・50% 內還能買 0 個"), 0);
  assert.equal(Shop.parseMaxBuy50("每個重 0・買後負重 23%"), null);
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
