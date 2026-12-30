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

  // Add 909 to autoDiscard -> keeps autoSell, syncs live + active profile 01 only (leaves 02 untouched!)
  const addPlan = Ctx.applyItemMenuActionToSnapshot(M, snapshot, 909, "discard", "add");
  assert.equal(addPlan.ok, true);
  assert.equal(addPlan.changed, true);
  assert.equal(addPlan.commands.length, 2); // updateConfig + profileSave 01 (active only)
  assert.deepEqual(addPlan.syncedProfiles, ["01"]);
  assert.deepEqual(addPlan.commands[0].config.autoDiscard, [909]);
  for (const cmd of addPlan.commands) assert.deepEqual(cmd.config.autoSell, [909]);
  assert.equal(addPlan.commands[1].name, "01");
  assert.deepEqual(addPlan.commands[1].config.autoDiscard, [909]);
  assert.equal(snapshot.profiles[1].config.autoDiscard, undefined); // profile 02 untouched!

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
  Ctx.setTownMapIds(["prontera", "pay_arche", "geffen", "payon"]);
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

test("canCharacterEquip & planEquipActions handle equip, unequip, dual-wield, job/level checks, and ammo", () => {
  const equipReq = {
    jobSets: [["knight", "assassin", "assassin_cross"], ["wizard"]],
    items: {
      1101: [2, 0, "1hSword"],
      1601: [50, 1, "1hStaff"],
    },
  };
  const sword = { id: 1101, name: "長劍", cat: "equipment", cardSlots: 3 };
  const staff = { id: 1601, name: "魔杖", cat: "equipment", cardSlots: 2 };
  const arrow = { id: 1750, name: "箭矢", cat: "ammo", cardSlots: 0 };
  const mat = { id: 909, name: "傑勒比結晶", cat: "material", cardSlots: 0 };

  // Non-equipment produces no actions
  assert.deepEqual(Ctx.planEquipActions({ character: { job: "knight", baseLv: 80 }, equipment: {}, inventory: [{ uid: 1, itemId: 909, qty: 5 }] }, mat, { equipReq }), []);

  // Knight can equip sword (no dual wield), cannot equip wizard staff
  assert.deepEqual(Ctx.canCharacterEquip({ job: "knight", baseLv: 80 }, sword, equipReq), { canEquip: true, dualWield: false, reason: "" });
  assert.equal(Ctx.canCharacterEquip({ job: "knight", baseLv: 80 }, staff, equipReq).canEquip, false);
  assert.equal(Ctx.canCharacterEquip({ job: "wizard", baseLv: 30 }, staff, equipReq).reason, "level");

  // Assassin Cross gets main-hand + left-hand equip options for 1hSword
  const sinSnap = {
    character: { job: "assassin_cross", baseLv: 99, skills: { AS_LEFT: 5 } },
    equipment: { weapon: 10 },
    inventory: [
      { uid: 10, itemId: 1101, qty: 1, refine: 7 },
      { uid: 11, itemId: 1101, qty: 1, refine: 4 },
      { uid: 12, itemId: 1101, qty: 1, broken: true },
      { uid: 20, itemId: 1750, qty: 500 },
    ],
  };

  // Right-clicking unworn row (+4) offers equip + equipLeft + unequip (since another copy is worn)
  const unwornActs = Ctx.planEquipActions(sinSnap, sword, {
    equipReq,
    contextHint: { isEquippedRow: false, refine: 4 },
  });
  assert.deepEqual(unwornActs.map((a) => a.command), [
    { type: "equip", uid: 11 },
    { type: "equip", uid: 11, hand: "left" },
    { type: "unequip", slot: "weapon" },
  ]);

  // Right-clicking equipped row ([E]) offers ONLY unequip
  const wornActs = Ctx.planEquipActions(sinSnap, sword, {
    equipReq,
    contextHint: { isEquippedRow: true, refine: 7 },
  });
  assert.deepEqual(wornActs.map((a) => a.command), [{ type: "unequip", slot: "weapon" }]);

  // Ammo offers equip into ammo slot
  const ammoActs = Ctx.planEquipActions(sinSnap, arrow, { equipReq });
  assert.deepEqual(ammoActs.map((a) => a.command), [{ type: "equip", uid: 20 }]);
});

test("ignore missing, empty and other-character configs", () => {
  for (const config of [undefined, null, {}, [], "invalid"]) {
    assert.equal(Ctx.hasItemConfig({ config }, 7), false);
  }
  const snap = { character: { id: 7 }, config: { autoSell: [] } };
  assert.equal(Ctx.hasItemConfig(snap, "7"), true);
  assert.equal(Ctx.hasItemConfig(snap, 8), false);
  assert.match(Ctx.itemRuleStatus(M, snap, 909), /尚未設定/);
});

test("context status includes pickup, map overrides and concurrent discard rules", () => {
  const snap = { mapId: "lab", config: {
    autoDiscard: [909], autoSell: ["909"], rarePickup: [910],
    mapOverrides: [{ maps: ["lab"], lootPriority: { items: [911] } }],
  }};
  assert.match(Ctx.itemRuleStatus(M, snap, 909), /丟棄・賣出/);
  assert.match(Ctx.itemRuleStatus(M, snap, 910), /必撿/);
  assert.match(Ctx.itemRuleStatus(M, snap, 911), /本圖：優先/);
  assert.match(Ctx.itemRuleStatus(M, { ...snap, mapId: "else" }, 911), /1 張地圖設定/);
});

test("use one consumable by uid, discard exactly one across all item categories", () => {
  const snap = { inventory: [{ uid: 12, itemId: 501, qty: 8 }] };
  for (const cat of ["hp","sp","hpsp","buff","consumable","equipment","material","etc","ammo"]) {
    const cmds = Ctx.singleBagActions(snap, { id: 501, cat }, {}).map(a => a.command);
    assert.deepEqual(cmds.pop(), { type: "discard", uid: 12, qty: 1 });
    assert.deepEqual(cmds, ["equipment","material","etc","ammo"].includes(cat) ? [] : [{ type: "useItem", uid: 12 }]);
  }
  snap.inventory[0].bound = true;
  assert.deepEqual(Ctx.singleBagActions(snap, { id: 501, cat: "hp" }, {}).map(a => a.command.type), ["useItem"]);
  assert.deepEqual(Ctx.singleBagActions(snap, { id: 501, cat: "hp" }, { lock: [501] }), []);
});

test("single discard identifies individual copies and excludes protected equipment", () => {
  const item = { id: 1101, cat: "equipment" };
  const snap = { inventory: [1,2,3,4].map(uid => ({ uid, itemId: 1101, qty: 1, locked: uid === 3 })), equipment: { weapon: "2" } };
  const actions = Ctx.singleBagActions(snap, item, {});
  assert.deepEqual(actions.map(a => a.command.uid), [1,4]);
  assert.match(actions[1].label, /#4/);
  assert.deepEqual(Ctx.singleBagActions(snap, item, { fav: [1101] }), []);
});

test("resolve every same-name catalog variant by slot count without guessing an ID", () => {
  const sampleLabels = [
    [1104, "圓月刀", "equipment"],
    [1105, "圓月刀", "equipment"],
    [1123, "海東劍", "equipment"],
    [1128, "海東劍", "equipment"],
    [1230, "破甲短錐", "equipment"],
  ];
  const sampleDropCat = {
    items: {
      1104: ["圓月刀", "equipment", 500, 70],
      1105: ["圓月刀", "equipment", 500, 70],
      1123: ["海東劍", "equipment", 1000, 90],
      1128: ["海東劍", "equipment", 1000, 90],
      1230: ["破甲短錐", "equipment", 1000, 50],
    },
  };
  const idx = Ctx.buildItemLookupIndex(sampleLabels, sampleDropCat);
  idx.byId.get(1104).cardSlots = 3;
  idx.byId.get(1105).cardSlots = 4;
  idx.byId.get(1123).cardSlots = 1;
  idx.byId.get(1128).cardSlots = 2;
  idx.byId.get(1230).cardSlots = 0;

  for (const [name, ids] of idx.exactByName) {
    if (ids.size < 2) continue;
    assert.equal(Ctx.matchItemNameFromText(name, idx).id, undefined, name);
    for (const id of ids) {
      const { cardSlots } = idx.byId.get(id);
      const hit = Ctx.matchItemNameFromText("[E] +7 " + name + " [" + cardSlots + "] ×1", idx);
      const same = [...ids].filter(n => idx.byId.get(n).cardSlots === cardSlots);
      if (same.length === 1) assert.equal(hit.id, id, name);
      else assert.deepEqual(hit.variants.map(v => v.id), same);
    }
  }
  assert.equal(Ctx.matchItemNameFromText("圓月刀【4洞】", idx).id, 1105);
  assert.equal(Ctx.matchItemNameFromText("破甲短錐 無洞", idx).id, 1230);
  assert.equal(Ctx.matchItemNameFromText("圓月刀[2]", idx).id, undefined);
  const id = Ctx.matchItemNameFromText("圓月刀[4]", idx).id;
  const draft = M.ensureDraftShape({ autoSell: [1104] });
  M.toggleSingleLootAction(draft, id, "storage");
  assert.deepEqual(draft.autoSell, [1104]);
  assert.deepEqual(draft.autoStorage.items, [1105]);
});

test("favorite and type lock independently follow the exact ID", () => {
  const item = { id: 909, cat: "material" };
  const guard = { fav: ["909"], lock: [910] };
  const actions = Ctx.protectionActions(item, guard);
  assert.deepEqual(actions.map(a => a.body), [
    { op: "fav", ids: [909], on: false }, { op: "lock", ids: [909], on: true },
  ]);
  Ctx.setTownMapIds(["prontera"]);
  const snap = { mapId: "prontera", inventory: [{ uid: 22, qty: 2, itemId: 909 }] };
  for (const key of ["fav", "lock"]) {
    for (const type of ["sellAll", "discardAll"]) {
      assert.equal(Ctx.planInventoryBulkAction(snap, 909, type, { guard: { [key]: ["909"] } }).reason, "all_protected");
    }
  }
});

test("equipment and cards use individual locks without changing another variant", () => {
  const snap = { inventory: [
    { uid: 15, itemId: 1104, qty: 1 },
    { uid: 16, itemId: 1105, qty: 1, locked: true },
    { uid: 17, itemId: 1105, qty: 1, refine: 7 },
    { uid: 18, itemId: 4001, qty: 1 },
  ] };
  const acts = Ctx.protectionActions({ id: 1105, cat: "equipment" }, { fav: [1104] }, snap);
  assert.deepEqual(acts[0].body, { op: "fav", ids: [1105], on: true });
  assert.deepEqual(acts.slice(1).map(a => a.command), [
    { type: "lockItem", uid: 16, locked: false }, { type: "lockItem", uid: 17, locked: true },
  ]);
  assert.equal(Ctx.protectionActions({ id: 4001, cat: "card" }, {}, snap)[1].command.uid, 18);
});

test("storage 海東劍 favorites use only the chosen slot variant", () => {
  const idx = Ctx.buildItemLookupIndex([[1123, "海東劍", "equipment"], [1128, "海東劍", "equipment"]], null);
  idx.byId.get(1123).cardSlots = 1;
  idx.byId.get(1128).cardSlots = 2;
  for (const [text, id] of [["海東劍 [1]", 1123], ["+7 海東劍 [2]", 1128], ["海東劍 ［２］", 1128], ["海東劍 之力量 [2]", 1128]]) {
    const hit = Ctx.matchItemNameFromText(text, idx);
    assert.deepEqual(Ctx.protectionActions(hit, {})[0].body, { op: "fav", ids: [id], on: true });
  }
  const ambiguous = Ctx.matchItemNameFromText("海東劍", idx);
  assert.deepEqual(ambiguous.variants.map(v => v.id), [1123, 1128]);
  assert.deepEqual(Ctx.protectionActions(ambiguous, {}), []);
});

test("removeRarePickup only removes the selected ID globally and from map groups", () => {
  const config = {rarePickup: [909, 910], autoSell: [909], lootPriority: {items:[909]},
    mapOverrides: [{maps:["a","b"], rarePickup:["909", 911]}, {maps:["c"], rarePickup:[909]},
      {maps:["d"], rarePickup:[909], lootPriority:{items:[909]}}]};
  const plan = Ctx.applyItemMenuActionToSnapshot(M, {config}, 909, "removeRarePickup", "toggle");
  assert.equal(plan.ok, true);
  const next = plan.commands[0].config;
  assert.deepEqual(next.rarePickup, [910]);
  assert.deepEqual(next.autoSell, [909]);
  assert.deepEqual(next.lootPriority.items, [909]);
  assert.deepEqual(next.mapOverrides, [{maps:["a","b"],rarePickup:[911]}, {maps:["d"],lootPriority:{items:[909]}}]);
  assert.equal(Ctx.applyItemMenuActionToSnapshot(M, {config:next}, 909, "removeRarePickup", "toggle").changed, false);
});

test("planStorageWithdrawAll withdraws all copies of exact equipment ID and respects town, zeny, slots, weight, and dead state", () => {
  const storage = {
    fees: { prontera: 40, geffen: 40 },
    items: [
      { sid: 30, itemId: 1128, qty: 1, refine: 7 }, // +7 海東劍 [2]
      { sid: 10, itemId: 1128, qty: 1, refine: 0 }, // +0 海東劍 [2]
      { sid: 20, itemId: 1128, qty: 1, refine: 0, locked: true }, // locked +0 海東劍 [2]
      { sid: 40, itemId: 1123, qty: 1, refine: 0 }, // 海東劍 [1] (different ID, must NOT be included!)
    ],
    heldItems: [{ id: 1128, weight: 90 }],
  };
  const baseSnap = {
    mapId: "prontera",
    activity: "idle",
    zeny: 500,
    weight: 100,
    derived: { weightMax: 1000 },
    inventory: Array.from({ length: 10 }, (_, i) => ({ uid: i + 1, itemId: 501, qty: 1 })),
  };

  // Full withdraw in town (sorted lowest refine first, then ascending sid; excludes #1123)
  const full = Ctx.planStorageWithdrawAll(baseSnap, storage, 1128, { weights: { "1128": 90 } });
  assert.equal(full.ok, true);
  assert.equal(full.totalCount, 3);
  assert.equal(full.takeCount, 3);
  assert.equal(full.skippedCount, 0);
  assert.equal(full.fee, 40);
  assert.deepEqual(full.command, {
    type: "storageWithdraw",
    items: [{ sid: 10, qty: 1 }, { sid: 20, qty: 1 }, { sid: 30, qty: 1 }],
  });
  assert.equal(Ctx.formatStorageWithdrawLabel(full), "全部取出（倉庫 ×3 · 40 Zeny）");

  // Partial withdraw capped by free inventory slots (98/100 used -> 2 free slots)
  const slotCappedSnap = {
    ...baseSnap,
    inventory: Array.from({ length: 98 }, (_, i) => ({ uid: i + 1, itemId: 501, qty: 1 })),
  };
  const slotPlan = Ctx.planStorageWithdrawAll(slotCappedSnap, storage, 1128, { weights: { "1128": 90 } });
  assert.equal(slotPlan.ok, true);
  assert.equal(slotPlan.takeCount, 2);
  assert.equal(slotPlan.skippedCount, 1);
  assert.equal(slotPlan.limitBy, "slots");
  assert.deepEqual(slotPlan.items, [{ sid: 10, qty: 1 }, { sid: 20, qty: 1 }]);
  assert.match(Ctx.formatStorageWithdrawLabel(slotPlan), /取出 2／3 件（受背包剩餘格數限制/);

  // Partial withdraw capped by remaining weight (freeWeight = 180 -> fits 2 × 90)
  const weightCappedSnap = { ...baseSnap, weight: 820, derived: { weightMax: 1000 } };
  const weightPlan = Ctx.planStorageWithdrawAll(weightCappedSnap, storage, 1128);
  assert.equal(weightPlan.ok, true);
  assert.equal(weightPlan.takeCount, 2);
  assert.equal(weightPlan.limitBy, "weight");
  assert.match(Ctx.formatStorageWithdrawLabel(weightPlan), /取出 2／3 件（受負重上限限制/);

  // Overweight -> cannot take even 1
  const overweightSnap = { ...baseSnap, weight: 950, derived: { weightMax: 1000 } };
  const overweightPlan = Ctx.planStorageWithdrawAll(overweightSnap, storage, 1128);
  assert.equal(overweightPlan.ok, false);
  assert.equal(overweightPlan.reason, "overweight");
  assert.match(Ctx.formatStorageWithdrawLabel(overweightPlan), /負重不足/);

  // Bag full -> no_slots
  const fullBagSnap = {
    ...baseSnap,
    inventory: Array.from({ length: 100 }, (_, i) => ({ uid: i + 1, itemId: 501, qty: 1 })),
  };
  assert.equal(Ctx.planStorageWithdrawAll(fullBagSnap, storage, 1128).reason, "no_slots");

  // Non-Kafra map -> need_town
  const fieldPlan = Ctx.planStorageWithdrawAll({ ...baseSnap, mapId: "prt_fild08" }, storage, 1128);
  assert.equal(fieldPlan.ok, false);
  assert.equal(fieldPlan.reason, "need_town");
  assert.match(Ctx.formatStorageWithdrawLabel(fieldPlan), /需在卡普拉城鎮/);

  // Insufficient zeny -> no_zeny
  const poorPlan = Ctx.planStorageWithdrawAll({ ...baseSnap, zeny: 20 }, storage, 1128);
  assert.equal(poorPlan.ok, false);
  assert.equal(poorPlan.reason, "no_zeny");
  assert.match(Ctx.formatStorageWithdrawLabel(poorPlan), /Zeny 不足 40/);

  // Dead -> dead
  const deadPlan = Ctx.planStorageWithdrawAll({ ...baseSnap, activity: "dead" }, storage, 1128);
  assert.equal(deadPlan.ok, false);
  assert.equal(deadPlan.reason, "dead");

  // Null weight does NOT falsely coerce to 0
  const nullWeightSnap = { ...baseSnap, weight: null, derived: { weightMax: 1000 } };
  const nullWeightPlan = Ctx.planStorageWithdrawAll(nullWeightSnap, storage, 1128);
  assert.equal(nullWeightPlan.ok, true);
  assert.equal(nullWeightPlan.takeCount, 3);
});

test("matchGuardActionButton matches native fav and type-lock buttons accurately", () => {
  assert.equal(Ctx.matchGuardActionButton("☆ 收藏", "fav"), true);
  assert.equal(Ctx.matchGuardActionButton("★ 取消收藏", "fav"), true);
  assert.equal(Ctx.matchGuardActionButton("收藏", "fav"), true);
  assert.equal(Ctx.matchGuardActionButton("🔒 上鎖這種道具", "fav"), false);

  assert.equal(Ctx.matchGuardActionButton("🔒 上鎖這種道具", "lock"), true);
  assert.equal(Ctx.matchGuardActionButton("🔓 解除上鎖", "lock"), true);
  assert.equal(Ctx.matchGuardActionButton("🔒 上鎖", "lock"), false); // individual equipment lock, not type lock
  assert.equal(Ctx.matchGuardActionButton("☆ 收藏", "lock"), false);
  assert.equal(Ctx.matchGuardActionButton("☆ 收藏", "other"), false);
});

test("findNativeGuardTarget detects Classic Backpack, UI2 Backpack Grid/List, Storage, and open detail panels", () => {
  const makeNode = (spec = {}) => {
    const node = {
      nodeType: 1,
      parentElement: null,
      _matches: spec.matches || {},
      _q: spec.querySelector || {},
      _qa: spec.querySelectorAll || {},
      closest(sel) {
        let cur = this;
        while (cur) {
          if (cur._matches[sel]) return cur;
          cur = cur.parentElement;
        }
        return null;
      },
      querySelector(sel) { return this._q[sel] || null; },
      querySelectorAll(sel) { return this._qa[sel] || []; },
    };
    return node;
  };

  // 1. Classic Storage inline row
  const infoExpandBtn = makeNode();
  const inlineRow = makeNode({
    matches: { "li, tr, [role='row']": true },
    querySelectorAll: { 'button[aria-label$="的物品資訊"][aria-expanded]': [infoExpandBtn] },
  });
  const inlineText = makeNode();
  inlineText.parentElement = inlineRow;
  assert.deepEqual(Ctx.findNativeGuardTarget(inlineText), { kind: "inline-row", row: inlineRow });

  // 2. Classic Backpack table row
  const searchInput = makeNode();
  const panelRoot = makeNode({ querySelector: { 'input[aria-label="搜尋物品"]': searchInput } });
  const leftCol = makeNode();
  leftCol.parentElement = panelRoot;
  const scrollEl = makeNode({ matches: { ".xp-sunken": true } });
  scrollEl.parentElement = leftCol;
  const tbody = makeNode({ matches: { tbody: true } });
  tbody.parentElement = scrollEl;
  const classicTr = makeNode({ matches: { "table.xp-table tbody tr[aria-selected]": true } });
  classicTr.parentElement = tbody;
  const itemBtn = makeNode();
  itemBtn.parentElement = classicTr;
  const classicHit = Ctx.findNativeGuardTarget(itemBtn);
  assert.equal(classicHit.kind, "bag-classic");
  assert.equal(classicHit.row, classicTr);
  assert.equal(classicHit.panelRoot, panelRoot);

  // 3. UI2 Backpack Grid cell
  const ui2Detail = makeNode();
  const ui2Page = makeNode({ matches: { ".flex.flex-col": true } });
  const ui2GridParent = makeNode({ querySelector: { '[role="region"][aria-label="道具詳情"]': ui2Detail } });
  ui2GridParent.parentElement = ui2Page;
  const ui2Grid = makeNode({ matches: { '[role="group"][aria-label="道具"]': true } });
  ui2Grid.parentElement = ui2GridParent;
  const gridCell = makeNode({ matches: { "button[aria-selected]": true } });
  gridCell.parentElement = ui2Grid;
  const gridInner = makeNode();
  gridInner.parentElement = gridCell;
  const gridHit = Ctx.findNativeGuardTarget(gridInner);
  assert.equal(gridHit.kind, "bag-ui2");
  assert.equal(gridHit.itemEl, gridCell);
  assert.equal(gridHit.detailEl, ui2Detail);

  // 4. UI2 Backpack List option
  const ui2List = makeNode({ matches: { '[role="listbox"][aria-label="道具"]': true } });
  ui2List.parentElement = ui2GridParent;
  const listOpt = makeNode({ matches: { '[role="option"][aria-selected]': true } });
  listOpt.parentElement = ui2List;
  const listHit = Ctx.findNativeGuardTarget(listOpt);
  assert.equal(listHit.kind, "bag-ui2");
  assert.equal(listHit.itemEl, listOpt);
  assert.equal(listHit.listEl, ui2List);

  // 5. Open detail panel
  const openPanel = makeNode({ matches: { '[role="region"][aria-label="道具詳情"], [role="region"][aria-label="倉庫物品資訊"]': true } });
  const innerInPanel = makeNode();
  innerInPanel.parentElement = openPanel;
  assert.deepEqual(Ctx.findNativeGuardTarget(innerInPanel), { kind: "open-detail", panel: openPanel });

  // 6. UI2 Storage cell with ⓘ button
  const storageRoot = makeNode();
  const storageGroup = makeNode({ matches: { '[role="group"][aria-label="倉庫"]': true } });
  storageGroup.parentElement = storageRoot;
  const storageInfoBtn = makeNode();
  const storageCellWrap = makeNode({
    querySelectorAll: { 'button[aria-label$="的物品資訊"][aria-pressed]': [storageInfoBtn] },
  });
  storageCellWrap.parentElement = storageGroup;
  const storageCellBtn = makeNode();
  storageCellBtn.parentElement = storageCellWrap;
  const storageHit = Ctx.findNativeGuardTarget(storageCellBtn);
  assert.equal(storageHit.kind, "storage-ui2");
  assert.equal(storageHit.infoBtn, storageInfoBtn);
  assert.equal(storageHit.pageRoot, storageRoot);
});

test("summarizeVendingListings filters exact itemId and computes min/median/town/refine stats", () => {
  const shops = [
    {
      vendorName: "賣家A",
      title: "便宜賣",
      mapId: "prontera",
      items: [
        { itemId: 1370, price: 3000000, qty: 1, refine: 0 },
        { itemId: 1371, price: 9999999, qty: 1, refine: 7 }, // different slot variant -> ignored for #1370
      ],
    },
    {
      vendorName: "賣家B",
      title: "強化屋",
      mapId: "geffen",
      items: [
        { itemId: 1370, price: 1500000, qty: 2, refine: 7 },
        { itemId: 1370, price: 5000000, qty: 1, refine: 8, cards: [4001] },
      ],
    },
  ];
  const stats = Ctx.summarizeVendingListings(shops, 1370, { curMapId: "prontera", refine: 7 });
  assert.equal(stats.count, 3);
  assert.equal(stats.totalQty, 4);
  assert.equal(stats.min, 1500000);
  assert.equal(stats.median, 3000000);
  assert.equal(stats.townMin, 3000000);
  assert.equal(stats.sameRefineCount, 2);
  assert.equal(stats.sameRefineMin, 1500000);
  assert.equal(Ctx.formatMarketPrice(1500000), "150萬 z");
  assert.equal(Ctx.formatMarketPrice(125000000), "1億2,500萬 z");
  assert.equal(Ctx.formatMarketPrice(8500), "8,500 z");
});
