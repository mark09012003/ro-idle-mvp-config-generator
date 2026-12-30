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
