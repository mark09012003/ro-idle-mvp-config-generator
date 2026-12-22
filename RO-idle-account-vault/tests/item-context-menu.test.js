const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../quick-config-model.js");
const Ctx = require("../item-context-menu.js");

test("extractItemIdFromImgSrc parses item, card, and collection asset URLs", () => {
  assert.equal(Ctx.extractItemIdFromImgSrc("/client/item/909.png"), 909);
  assert.equal(Ctx.extractItemIdFromImgSrc("https://playpq.com/client/card/4001.png?v=1"), 4001);
  assert.equal(Ctx.extractItemIdFromImgSrc("/client/collection/1101.png"), 1101);
  assert.equal(Ctx.extractItemIdFromImgSrc("/client/skill/AL_HEAL.png"), 0);
  assert.equal(Ctx.extractItemIdFromImgSrc(""), 0);
});

test("buildItemLookupIndex & matchItemNameFromText detect items from backpack labels, slots, and combat logs", () => {
  const dropCatalog = {
    items: {
      909: ["傑勒比結晶", "material", 3, 1],
      1101: ["長劍", "equipment", 50, 50, 3],
      4001: ["波利卡片", "card", 10, 1],
      504: ["白色藥水", "consumable", 600, 15],
    },
  };
  const labels = [[984, "神之金屬", "material"]];
  const idx = Ctx.buildItemLookupIndex(labels, dropCatalog);

  assert.equal(Ctx.matchItemNameFromText("傑勒比結晶", idx).id, 909);
  assert.equal(Ctx.matchItemNameFromText("[E] +7 長劍 [3] ×1", idx).id, 1101);
  assert.equal(Ctx.matchItemNameFromText("[E] +7 長劍 [3] ×1", idx).cardSlots, 3);
  assert.equal(Ctx.matchItemNameFromText("🔒 波利卡片 ×2", idx).isCard, true);
  assert.equal(Ctx.matchItemNameFromText("掉落了 傑勒比結晶 ×3。", idx).id, 909);
  assert.equal(Ctx.matchItemNameFromText("偷竊成功！從 波利 身上偷到 神之金屬。", idx).id, 984);
  assert.equal(Ctx.matchItemNameFromText("空白文字完全沒道具", idx), null);
});

test("applyItemMenuActionToSnapshot supports toggle (self), add (all chars), clear, and profile sync", () => {
  const snapshot = {
    activeProfile: "01",
    config: {
      lockMap: "prt_fild08",
      autoSell: [909],
      autoStorage: { enabled: true, abovePercent: 70, items: [984] },
      rarePickup: [4001],
    },
    profiles: [
      { name: "01", config: { lockMap: "prt_fild08", autoSell: [909] } },
      { name: "02", config: { lockMap: "gl_knt02", autoSell: [909] } },
    ],
  };

  // Add 909 to autoDiscard -> removes from autoSell, syncs live + numeric profiles 01 & 02!
  const addPlan = Ctx.applyItemMenuActionToSnapshot(M, snapshot, 909, "discard", "add");
  assert.equal(addPlan.ok, true);
  assert.equal(addPlan.changed, true);
  assert.equal(addPlan.commands.length, 3); // updateConfig + profileSave 01 + profileSave 02
  assert.deepEqual(addPlan.commands[0].config.autoDiscard, [909]);
  assert.deepEqual(addPlan.commands[0].config.autoSell, []);
  assert.deepEqual(addPlan.commands[1].config.autoDiscard, [909]);
  assert.equal(addPlan.commands[2].config.lockMap, "gl_knt02"); // preserves profile 02 lockMap!

  // Toggle on a snapshot that ALREADY has 909 in autoDiscard removes it cleanly
  const snapWithDiscard = {
    activeProfile: "01",
    config: { lockMap: "prt_fild08", autoDiscard: [909] },
    profiles: [{ name: "01", config: { lockMap: "prt_fild08", autoDiscard: [909] } }],
  };
  const offPlan = Ctx.applyItemMenuActionToSnapshot(M, snapWithDiscard, 909, "discard", "toggle");
  assert.equal(offPlan.ok, true);
  assert.equal(offPlan.active, false);
  assert.equal("autoDiscard" in offPlan.commands[0].config, false);

  // Clear mode removes item from all loot lists
  const clearPlan = Ctx.applyItemMenuActionToSnapshot(M, snapshot, 984, "clear", "clear");
  assert.equal(clearPlan.ok, true);
  assert.deepEqual(clearPlan.commands[0].config.autoStorage.items, []);
});

test("isTownMap & planInventoryBulkAction support discardAll anywhere and sellAll only in town with guard skips", () => {
  assert.equal(Ctx.isTownMap("prontera"), true);
  assert.equal(Ctx.isTownMap("pay_arche"), true);
  assert.equal(Ctx.isTownMap("prt_fild08"), false);
  assert.equal(Ctx.isTownMap("gl_knt02"), false);

  const inv = [
    { uid: 1, itemId: 1101, qty: 1 }, // eligible
    { uid: 2, itemId: 1101, qty: 1 }, // equipped -> skip
    { uid: 3, itemId: 1101, qty: 1, locked: true }, // locked -> skip
    { uid: 4, itemId: 1101, qty: 1, refine: 7 }, // auto-protected refined -> skip
    { uid: 5, itemId: 1101, qty: 1, cards: [4001] }, // auto-protected carded -> skip
    { uid: 6, itemId: 1101, qty: 1, bound: true }, // bound -> skip
    { uid: 7, itemId: 1101, qty: 1 }, // eligible
    { uid: 8, itemId: 909, qty: 25 }, // other item (single stack)
  ];

  // Outside town: discardAll works, sellAll returns need_town
  const fieldSnap = { mapId: "prt_fild08", equipment: { weapon: 2 }, inventory: inv };
  const fieldDiscard = Ctx.planInventoryBulkAction(fieldSnap, 1101, "discardAll", {
    itemMeta: { id: 1101, name: "長劍", cat: "equipment", cardSlots: 3 },
  });
  assert.equal(fieldDiscard.ok, true);
  assert.equal(fieldDiscard.totalQty, 2);
  assert.equal(fieldDiscard.skipped.length, 5);
  assert.deepEqual(fieldDiscard.commands, [
    { type: "discard", uid: 1, qty: 1 },
    { type: "discard", uid: 7, qty: 1 },
  ]);

  const fieldSell = Ctx.planInventoryBulkAction(fieldSnap, 1101, "sellAll");
  assert.equal(fieldSell.ok, false);
  assert.equal(fieldSell.reason, "need_town");

  // Inside town: sellAll uses sellBatch for >1 stacks and sell for 1 stack
  const townSnap = { mapId: "prontera", equipment: { weapon: 2 }, inventory: inv };
  const townSellMulti = Ctx.planInventoryBulkAction(townSnap, 1101, "sellAll");
  assert.equal(townSellMulti.ok, true);
  assert.deepEqual(townSellMulti.commands, [{ type: "sellBatch", uids: [1, 7] }]);

  const townSellSingle = Ctx.planInventoryBulkAction(townSnap, 909, "sellAll");
  assert.equal(townSellSingle.ok, true);
  assert.deepEqual(townSellSingle.commands, [{ type: "sell", uid: 8, qty: 25 }]);

  // Guard fav / words / slotted opt-in protects items too
  const guarded = Ctx.planInventoryBulkAction(townSnap, 909, "sellAll", {
    guard: { fav: [909] },
    itemMeta: { id: 909, name: "傑勒比結晶" },
  });
  assert.equal(guarded.ok, false);
  assert.equal(guarded.reason, "all_protected");
});
