"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const INV = require("../inventory-enhancer.js");

const mockCatalogs = {
  dropCatalog: {
    items: {
      "501": ["紅色藥水", "consumable", 25, 7, 0],
      "603": ["老舊藍色箱子", "consumable", 5000, 20, 0],
      "611": ["放大鏡", "consumable", 20, 5, 0],
      "1201": ["短劍", "equipment", 25, 40, 3],
      "1202": ["短劍", "equipment", 25, 40, 4],
      "2405": ["長靴", "equipment", 9000, 60, 1],
      "4001": ["波利卡片", "card", 10, 1, 0],
      "4006": ["瘋兔卡片", "card", 10, 1, 0],
      "7053": ["賽依伐", "material", 75, 1, 0],
    },
  },
  itemDetails: {
    "501": { usable: 1 },
    "603": { usable: 1, box: 1 },
    "611": { usable: 1 },
    "1201": { slots: ["weapon"], atk: 17, wLv: 1, refineable: 1, unid: "短刀" },
    "1202": { slots: ["weapon"], atk: 17, wLv: 1, refineable: 1, unid: "短刀" },
    "2405": { slots: ["shoes"], def: 4, refineable: 1, unid: "鞋" },
    "4001": { slotType: "armor", affix: ["好運的", 0] },
    "4006": { slotType: "weapon", affix: ["幸運的", 0] },
    "4007": { slotType: "shoes", affix: ["之迅速", 1] },
  },
  mailItems: {
    names: {
      "501": "紅色藥水",
      "603": "老舊藍色箱子",
      "611": "放大鏡",
      "1201": "短劍",
      "1202": "短劍",
      "2405": "長靴",
      "4001": "波利卡片",
      "4006": "瘋兔卡片",
      "7053": "賽依伐",
    },
    categories: {
      "501": "consumable",
      "603": "consumable",
      "611": "consumable",
      "1201": "equipment",
      "1202": "equipment",
      "2405": "equipment",
      "4001": "card",
      "4006": "card",
      "7053": "material",
    },
  },
  marketSlots: { "1201": 3, "1202": 4, "2405": 1 },
  marketWeights: { "501": 7, "603": 20, "611": 5, "1201": 40, "1202": 40, "2405": 60, "4001": 1, "4006": 1, "7053": 1 },
  marketTowns: { prontera: "普隆德拉" },
};

test("inventory categorization, sell/discard guards, and Overcharge sell pricing", () => {
  const daggerMeta = INV.getItemMetaFromCatalog(1201, mockCatalogs);
  const bootsMeta = INV.getItemMetaFromCatalog(2405, mockCatalogs);
  const cardMeta = INV.getItemMetaFromCatalog(4006, mockCatalogs);
  assert.equal(INV.classifyInventoryCategory(daggerMeta), "weapon");
  assert.equal(INV.classifyInventoryCategory(bootsMeta), "shoes");
  assert.equal(INV.classifyInventoryCategory(cardMeta), "card");

  const equippedMap = new Map([[10, "weapon"]]);
  const merch = { skills: { MC_OVERCHARGE: 10 } };
  const guard = { fav: [7053], lock: [501], on: ["card"], off: [] };

  // Equipped weapon cannot be sold or discarded
  assert.equal(INV.evaluateInventorySellable(merch, guard, { uid: 10, itemId: 1201, qty: 1 }, 1, daggerMeta, equippedMap).ok, false);
  assert.equal(INV.evaluateInventoryDiscardable(guard, { uid: 10, itemId: 1201, qty: 1 }, daggerMeta, equippedMap).ok, false);

  // Locked or favored item blocked from sell/discard
  assert.equal(INV.evaluateInventorySellable(merch, guard, { uid: 11, itemId: 501, qty: 10 }, 10, INV.getItemMetaFromCatalog(501, mockCatalogs), equippedMap).ok, false);
  assert.equal(INV.evaluateInventorySellable(merch, guard, { uid: 12, itemId: 7053, qty: 10 }, 10, INV.getItemMetaFromCatalog(7053, mockCatalogs), equippedMap).ok, false);

  // Unprotected material sells with Merchant Overcharge +24%
  const okSell = INV.evaluateInventorySellable(merch, {}, { uid: 12, itemId: 7053, qty: 10 }, 10, INV.getItemMetaFromCatalog(7053, mockCatalogs), equippedMap);
  assert.equal(okSell.ok, true);
  assert.equal(okSell.gain, 930);
});

test("filterAndSortInventoryItems handles search, unidentified names, rules, and grouping", () => {
  const snapshot = {
    activity: "idle",
    character: { job: "merchant", skills: { MC_IDENTIFY: 1 } },
    equipment: { weapon: 1 },
    config: {
      autoSell: [7053],
      autoStorage: { enabled: true, items: [4006] },
      hpPotion: { enabled: true, items: [501] },
    },
    inventory: [
      { uid: 1, itemId: 1201, qty: 1, refine: 7, cards: [4006] },
      { uid: 2, itemId: 1201, qty: 1, unidentified: true },
      { uid: 3, itemId: 501, qty: 50 },
      { uid: 4, itemId: 603, qty: 5 },
      { uid: 5, itemId: 4006, qty: 2 },
      { uid: 6, itemId: 7053, qty: 12 },
    ],
  };

  const all = INV.filterAndSortInventoryItems(snapshot.inventory, { snapshot, catalogs: mockCatalogs });
  assert.equal(all.length, 6);
  // Default sort puts equipped items first, then sorts by ascending itemId
  assert.equal(all[0].key, 1);
  assert.equal(all[0].isEquipped, true);
  assert.deepEqual(all.map((e) => e.key), [1, 3, 4, 2, 5, 6]);
  // Native sort preserves original inventory order after equipped items
  assert.deepEqual(
    INV.filterAndSortInventoryItems(snapshot.inventory, { sortBy: "native", snapshot, catalogs: mockCatalogs }).map((e) => e.key),
    [1, 2, 3, 4, 5, 6]
  );

  // hideEquipped hides worn items cleanly
  const unequippedOnly = INV.filterAndSortInventoryItems(snapshot.inventory, { hideEquipped: true, snapshot, catalogs: mockCatalogs });
  assert.equal(unequippedOnly.length, 5);
  assert.equal(unequippedOnly.some((e) => e.key === 1), false);

  // Search by unidentified name finds unidentified dagger without leaking real name
  const unidRows = INV.filterAndSortInventoryItems(snapshot.inventory, {
    query: "短刀",
    traitFilter: "unidentified",
    snapshot,
    catalogs: mockCatalogs,
  });
  assert.equal(unidRows.length, 1);
  assert.equal(unidRows[0].key, 2);
  assert.equal(unidRows[0].label, "短刀（未鑑定）");

  // Rule filters
  assert.deepEqual(
    INV.filterAndSortInventoryItems(snapshot.inventory, { ruleFilter: "autoSell", snapshot, catalogs: mockCatalogs }).map((e) => e.key),
    [6]
  );
  assert.deepEqual(
    INV.filterAndSortInventoryItems(snapshot.inventory, { ruleFilter: "autoStorage", snapshot, catalogs: mockCatalogs }).map((e) => e.key),
    [5]
  );
  assert.deepEqual(
    INV.filterAndSortInventoryItems(snapshot.inventory, { ruleFilter: "supply", snapshot, catalogs: mockCatalogs }).map((e) => e.key),
    [3]
  );

  // Quick actions per item state
  assert.equal(INV.getInventoryQuickAction(all.find((e) => e.key === 1), snapshot)?.kind, "unequip");
  assert.equal(INV.getInventoryQuickAction(all.find((e) => e.key === 2), snapshot)?.kind, "identify");
  assert.equal(INV.getInventoryQuickAction(all.find((e) => e.key === 3), snapshot)?.kind, "use");
  assert.equal(INV.getInventoryQuickAction(all.find((e) => e.key === 4), snapshot)?.label, "開啟");
  assert.equal(INV.getInventoryQuickAction(all.find((e) => e.key === 6), snapshot), null);
});

test("listCompatibleCardTargets matches unlocked cards to unequipped open-slot equipment", () => {
  const inventory = [
    { uid: 1, itemId: 1201, qty: 1, cards: [] },                  // equipped weapon -> skip
    { uid: 2, itemId: 1201, qty: 1, cards: [4006, 4006, 4006] },  // full 3/3 slots -> skip
    { uid: 3, itemId: 1201, qty: 1, cards: [4006] },              // 1/3 slots -> match!
    { uid: 4, itemId: 2405, qty: 1, cards: [] },                  // shoes -> weapon card mismatch
    { uid: 5, itemId: 4006, qty: 2, locked: false },              // weapon card -> match!
    { uid: 6, itemId: 4006, qty: 1, locked: true },               // locked card -> skip
  ];
  const equippedMap = new Map([[1, "weapon"]]);

  const forCard = INV.listCompatibleCardTargets(inventory[4], inventory, equippedMap, mockCatalogs);
  assert.equal(forCard.length, 1);
  assert.equal(forCard[0].equipUid, 3);

  const forWeapon = INV.listCompatibleCardTargets(inventory[2], inventory, equippedMap, mockCatalogs);
  assert.equal(forWeapon.length, 1);
  assert.equal(forWeapon[0].cardUid, 5);
});

test("findInventoryPageRoot detects Classic flex-row and UI2 containers cleanly", () => {
  const makeNode = (className = "", children = [], parentElement = null) => {
    const node = { className, children, parentElement, closest: () => null };
    for (const c of children) c.parentElement = node;
    return node;
  };
  const inputClassic = makeNode("xp-input");
  const toolbarClassic = makeNode("flex", [inputClassic]);
  const leftColClassic = makeNode("flex-1", [toolbarClassic]);
  const rightInspector = makeNode("w-72");
  const classicRoot = makeNode("flex flex-col gap-2 p-2 md:h-full md:min-h-0 md:flex-row", [leftColClassic, rightInspector]);

  const resClassic = INV.findInventoryPageRoot({ querySelector: () => inputClassic });
  assert.equal(resClassic?.container, classicRoot);
  assert.equal(resClassic?.layout, "classic");

  const inputUi2 = makeNode("xp-input");
  const toolbarUi2 = makeNode("flex", [inputUi2]);
  const ui2Root = makeNode("flex flex-col gap-2", [toolbarUi2]);
  const resUi2 = INV.findInventoryPageRoot({ querySelector: () => inputUi2 });
  assert.equal(resUi2?.container, ui2Root);
  assert.equal(resUi2?.layout, "ui2");
});

test("formatInventoryItemLabel renders authentic RO card-affixed and forged equipment names", () => {
  assert.equal(
    INV.formatInventoryItemLabel({ uid: 1, itemId: 1201, qty: 1, refine: 7, cards: [4006, 4006] }, mockCatalogs),
    "+7 兩倍卡片幸運的 短劍 [3]"
  );
  assert.equal(
    INV.formatInventoryItemLabel({ uid: 2, itemId: 2405, qty: 1, refine: 4, cards: [4007] }, mockCatalogs),
    "+4 長靴 之迅速 [1]"
  );
  assert.equal(
    INV.formatInventoryItemLabel({ uid: 3, itemId: 1201, qty: 1, refine: 5, forged: { stars: 2, element: "fire", by: "鐵匠A" } }, mockCatalogs),
    "+5 二級強悍 火屬性 短劍（鐵匠A製作）"
  );
});

test("computeRefineInfo calculates safe refine plans, batch copies, and town/skill refine eligibility", () => {
  const catalogsWithRefine = {
    ...mockCatalogs,
    toolsCatalog: {
      refineTowns: ["prontera"],
      steps: {
        "1": Array.from({ length: 10 }, (_, i) => [1010, "強化武器金屬-級數一", i < 7 ? 100 : 60, 50]),
        armor: Array.from({ length: 10 }, (_, i) => [985, "鋁", i < 4 ? 100 : 60, 2000]),
      },
    },
  };
  const snap = {
    mapId: "prontera",
    character: { zeny: 50000, skills: { WS_WEAPONREFINE: 5 } },
    equipment: { weapon: 10 },
    inventory: [
      { uid: 10, itemId: 1201, qty: 1, refine: 4 },
      { uid: 11, itemId: 1201, qty: 1, refine: 0 },
      { uid: 12, itemId: 1201, qty: 1, refine: 0 },
      { uid: 13, itemId: 1010, qty: 20 },
    ],
  };
  const daggerMeta = INV.getItemMetaFromCatalog(1201, catalogsWithRefine);

  // Unequipped +0 Lv.1 weapon has safe limit +7 and 2 identical batch copies
  const unequippedInfo = INV.computeRefineInfo(snap.inventory[1], daggerMeta, snap, catalogsWithRefine);
  assert.equal(unequippedInfo.safeLimit, 7);
  assert.equal(unequippedInfo.worn, false);
  assert.equal(unequippedInfo.safeSteps.length, 7);
  assert.equal(unequippedInfo.canAffordSafe, true);
  assert.equal(unequippedInfo.batchCount, 2);
  assert.equal(unequippedInfo.canSkillRefine, true);

  // Equipped +4 Lv.1 weapon
  const wornInfo = INV.computeRefineInfo(snap.inventory[0], daggerMeta, snap, catalogsWithRefine);
  assert.equal(wornInfo.worn, true);
  assert.equal(wornInfo.inRefineTown, true);
  assert.equal(wornInfo.safeSteps.length, 3);
  assert.equal(wornInfo.canSkillRefine, true);
});

test("mergePartialSnapshot preserves config/profiles/stats across partial=1 SSE ticks for same character", () => {
  const prev = {
    character: { id: 42, zeny: 1000 },
    config: { autoSell: [7053], autoStorage: { enabled: true, items: [1201] } },
    profiles: { farm: {} },
    stats: { kills: 100 },
    inventory: [{ uid: 1, itemId: 7053, qty: 10 }],
  };
  // Partial SSE tick omits config, profiles, stats
  const partialNext = {
    character: { id: 42, zeny: 1500 },
    inventory: [{ uid: 1, itemId: 7053, qty: 12 }],
  };
  const merged = INV.mergePartialSnapshot(prev, partialNext, ["config", "profiles", "stats"]);
  assert.equal(merged.character.zeny, 1500);
  assert.deepEqual(merged.config, prev.config);
  assert.deepEqual(merged.profiles, prev.profiles);
  assert.deepEqual(merged.stats, prev.stats);

  // Switching characters must NOT leak previous character's config
  const otherChar = { character: { id: 99, zeny: 50 }, inventory: [] };
  const switched = INV.mergePartialSnapshot(prev, otherChar, ["config"]);
  assert.equal(switched.config, undefined);
});

test("inventory-enhancer uses /commands plural route with { commandId, command } envelope and where:'inventory'", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const src = fs.readFileSync(path.join(__dirname, "..", "inventory-enhancer.js"), "utf8");
  assert.doesNotMatch(src, /\/api\/characters\/[^"'`]+\/command(?![s])/, "must not call singular /command route");
  assert.match(src, /\/api\/characters\/\$\{encodeURIComponent\(cid\)\}\/commands/);
  assert.match(src, /body:\s*JSON\.stringify\(\{\s*commandId,\s*command\s*\}\)/);
  assert.match(src, /"x-ro-config-level":\s*"11"/);
  assert.doesNotMatch(src, /type:\s*"purifyOre"[^}]*where:\s*"bag"/);
  assert.match(src, /type:\s*"purifyOre"[^}]*where:\s*"inventory"/);
});

test("getItemMetaFromCatalog resolves equipment level, job restrictions, and weapon type from equipReq & heldItems", () => {
  const catalogsWithReq = {
    ...mockCatalogs,
    equipReq: {
      jobSets: [["swordsman", "knight", "lord_knight"], []],
      items: {
        "1201": [12, 0, "dagger"],
        "2405": [40, -1],
        "2499": [55, 1],
      },
    },
    jobLabels: {
      swordsman: "劍士",
      knight: "騎士",
      lord_knight: "騎士領主",
      gunslinger: "神槍手",
    },
    heldItemsById: new Map([
      [13100, { id: 13100, name: "六連發左輪", category: "equipment", equipLevel: 24, weaponType: "revolver", jobs: ["gunslinger"], slots: ["weapon"] }],
    ]),
  };

  const dagger = INV.getItemMetaFromCatalog(1201, catalogsWithReq);
  assert.equal(dagger.hasEquipReq, true);
  assert.equal(dagger.equipLv, 12);
  assert.equal(dagger.wType, "dagger");
  assert.equal(dagger.jobsLabel, "劍士、騎士、騎士領主");

  const boots = INV.getItemMetaFromCatalog(2405, catalogsWithReq);
  assert.equal(boots.equipLv, 40);
  assert.equal(boots.jobsLabel, "全職業");

  const unplayable = INV.getItemMetaFromCatalog(2499, catalogsWithReq);
  assert.equal(unplayable.equipLv, 55);
  assert.equal(unplayable.jobsLabel, "目前無可裝備職業");

  const revolver = INV.getItemMetaFromCatalog(13100, catalogsWithReq);
  assert.equal(revolver.equipLv, 24);
  assert.equal(revolver.wType, "revolver");
  assert.equal(revolver.jobsLabel, "神槍手");
});

test("native backpack mode floats out of Classic flex-row flow so it never squeezes the native backpack", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const css = fs.readFileSync(path.join(__dirname, "..", "inventory-enhancer.css"), "utf8");
  const block = css.match(/\.pq-inv-shell\.is-native-mode\s*\{[^}]*\}/);
  assert.ok(block, "expected .pq-inv-shell.is-native-mode rule");
  assert.match(block[0], /position:\s*fixed/);
  assert.match(block[0], /width:\s*auto/);
});

test("getCachedNumericIdSet and numericArraySig cache large autoStorage lists and reflect mutations", () => {
  const big = Array.from({ length: 3000 }, (_, i) => 501 + i);
  const s1 = INV.getCachedNumericIdSet(big);
  const s2 = INV.getCachedNumericIdSet(big);
  assert.strictEqual(s1, s2, "same array should reuse cached Set");
  assert.equal(s1.size, 3000);
  assert.equal(s1.has(501), true);
  assert.equal(s1.has(3500), true);
  assert.equal(s1.has(99999), false);

  const sig1 = INV.numericArraySig(big);
  const sig2 = INV.numericArraySig(big);
  assert.equal(sig1, sig2);

  big.push(99999);
  const s3 = INV.getCachedNumericIdSet(big);
  assert.notStrictEqual(s3, s1, "mutated array must invalidate Set cache");
  assert.equal(s3.has(99999), true);
  assert.notEqual(INV.numericArraySig(big), sig1, "mutated array must invalidate signature cache");
});

test("resolveSocketedCardDetails includes card effect descriptions and counts", () => {
  const catalogsWithCardDesc = {
    ...mockCatalogs,
    dropCatalog: {
      items: {
        ...mockCatalogs.dropCatalog.items,
        "4007": ["小雞卡片", "card", 10, 1, 0],
      },
    },
    itemDetails: {
      ...mockCatalogs.itemDetails,
      "4006": { ...(mockCatalogs.itemDetails["4006"] || {}), desc: "ATK +20、LUK -1" },
      "4007": { ...(mockCatalogs.itemDetails["4007"] || {}), desc: "AGI +2、移動速度微幅提升" },
    },
  };
  const details = INV.resolveSocketedCardDetails(
    { uid: 1, itemId: 1201, qty: 1, cards: [4006, 4006, 4007] },
    catalogsWithCardDesc
  );
  assert.deepEqual(details, [
    { id: 4006, qty: 2, name: "瘋兔卡片", label: "瘋兔卡片×2", desc: "ATK +20、LUK -1" },
    { id: 4007, qty: 1, name: "小雞卡片", label: "小雞卡片", desc: "AGI +2、移動速度微幅提升" },
  ]);
});
