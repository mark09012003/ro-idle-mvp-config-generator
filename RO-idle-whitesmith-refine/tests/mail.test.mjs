import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import {
  formatMailItemName,
  isStackableMailItem,
  listMailableItems,
  listMailableStorageItems,
  matchWithdrawnForMail,
  planMailBatches,
  planNextStorageMailWave,
  simulateFullMailPlan,
  verifyMailBatchSent,
} from "../mail.mjs";

const dir = path.dirname(fileURLToPath(import.meta.url));
const mailItems = JSON.parse(fs.readFileSync(path.join(dir, "..", "mail-items.json"), "utf8"));
const marketWeights = JSON.parse(fs.readFileSync(path.join(dir, "..", "market-weights.json"), "utf8"));

test("listMailableItems filters out worn, locked, bound, and noTrade items while counting skipped", () => {
  const snapshot = {
    equipment: {weapon: 1},
    inventory: [
      {uid: 1, itemId: 1101, qty: 1}, // worn
      {uid: 2, itemId: 985, qty: 10, locked: true}, // locked
      {uid: 3, itemId: 501, qty: 5, bound: true}, // bound
      {uid: 4, itemId: 7619, qty: 2}, // noTrade (濃縮鋁)
      {uid: 5, itemId: 985, qty: 20}, // mailable
      {uid: 6, itemId: 2317, qty: 1, refine: 4}, // mailable
    ],
  };
  const {items, skipped} = listMailableItems(snapshot, mailItems.noTradeIds);
  assert.deepEqual(items.map(i => i.uid), [5, 6]);
  assert.deepEqual(skipped, {worn: 1, locked: 1, bound: 1, noTrade: 1});
  assert.equal(formatMailItemName(items[1], mailItems.names), "+4 鋼鐵鎧甲");
});

test("planMailBatches chunks bag items into 5-item mails and validates town fee and Zeny", () => {
  const inventory = Array.from({length: 12}, (_, i) => ({uid: i + 1, itemId: 985, qty: i + 1}));
  const snapshot = {
    activity: "stopped",
    character: {zeny: 100000},
    equipment: {},
    inventory,
  };
  const plan = planMailBatches(snapshot, inventory, {
    recipient: "  好友角色  ",
    note: "全部寄過去",
    mailFee: 2500,
    storageFee: 40,
    maxItems: 5,
  });
  assert.equal(plan.recipient, "好友角色");
  assert.equal(plan.mailCount, 3);
  assert.deepEqual(plan.batches.map(b => b.length), [5, 5, 2]);
  assert.equal(plan.feePerMail, 2540);
  assert.equal(plan.totalFee, 7620);
  assert.equal(plan.totalQty, 78);

  // Insufficient Zeny throws
  assert.throws(
    () => planMailBatches({...snapshot, character: {zeny: 5000}}, inventory, {
      recipient: "好友角色", mailFee: 2500, storageFee: 40, maxItems: 5,
    }),
    /Zeny 不足/,
  );

  // Missing Kafra storage town throws
  assert.throws(
    () => planMailBatches(snapshot, inventory, {
      recipient: "好友角色", mailFee: 2500, storageFee: undefined, maxItems: 5,
    }),
    /沒有卡普拉倉庫服務/,
  );

  // Empty recipient throws
  assert.throws(
    () => planMailBatches(snapshot, inventory, {
      recipient: "   ", mailFee: 2500, storageFee: 40, maxItems: 5,
    }),
    /請輸入收件人/,
  );
});

test("verifyMailBatchSent confirms every sent item left inventory cleanly", () => {
  const before = [
    {uid: 1, itemId: 985, qty: 10},
    {uid: 2, itemId: 2317, qty: 1},
    {uid: 3, itemId: 501, qty: 5},
  ];
  const afterOk = [{uid: 3, itemId: 501, qty: 5}];
  verifyMailBatchSent(before, afterOk, [{uid: 1, qty: 10}, {uid: 2, qty: 1}]);

  const afterMismatch = [{uid: 2, itemId: 2317, qty: 1}, {uid: 3, itemId: 501, qty: 5}];
  assert.throws(() => verifyMailBatchSent(before, afterMismatch, [{uid: 1, qty: 10}, {uid: 2, qty: 1}]), /無法確認物品 #2/);
});

test("listMailableStorageItems filters locked, bound, and noTrade storage items", () => {
  const storage = {
    items: [
      {sid: 1, itemId: 985, qty: 500}, // 鋁 (mailable)
      {sid: 2, itemId: 984, qty: 100, locked: true}, // locked
      {sid: 3, itemId: 501, qty: 50, bound: true}, // bound
      {sid: 4, itemId: 7619, qty: 10}, // noTrade 濃縮鋁
      {sid: 5, itemId: 2317, qty: 1, refine: 7}, // 鋼鐵鎧甲 (mailable)
    ],
  };
  const {items, skipped} = listMailableStorageItems(storage, mailItems.noTradeIds);
  assert.deepEqual(items.map(i => i.sid), [1, 5]);
  assert.deepEqual(skipped, {locked: 1, bound: 1, noTrade: 1});
  assert.equal(isStackableMailItem(items[0], mailItems.nonStackableIds), true);
  assert.equal(isStackableMailItem(items[1], mailItems.nonStackableIds), false);
});

test("simulateFullMailPlan withdraws heavy materials to max carry weight per wave and packs leftover weight cleanly", () => {
  // 鋁 (985) weight = 20, 空瓶 (713) weight = 2
  assert.equal(marketWeights["985"], 20);
  assert.equal(marketWeights["713"], 2);
  const snapshot = {
    activity: "stopped",
    mapId: "prontera",
    weight: 0,
    derived: {weightMax: 5000},
    character: {zeny: 200000},
    equipment: {},
    inventory: [],
  };
  const elu = {sid: 10, itemId: 985, qty: 1200}; // 1200 * 20 = 24,000 weight -> 250 * 4 + 200
  const bottle = {sid: 11, itemId: 713, qty: 500}; // 500 * 2 = 1,000 weight -> fits alongside remaining 200 鋁 (4000+1000=5000)!
  const storage = {items: [elu, bottle], fees: {prontera: 40}};

  const plan = simulateFullMailPlan(snapshot, storage, [
    {source: "storage", item: elu, qty: 1200},
    {source: "storage", item: bottle, qty: 500},
  ], {
    recipient: "好友倉庫號",
    mailFee: 2500,
    storageFee: 40,
    maxItems: 5,
    weights: marketWeights,
    nonStackableIds: mailItems.nonStackableIds,
    names: mailItems.names,
  });

  assert.equal(plan.storageWaveCount, 5);
  assert.equal(plan.mailCount, 5);
  assert.deepEqual(plan.storageWaves.map(w => w.withdraw.map(x => [x.sid, x.qty])), [
    [[10, 250]],
    [[10, 250]],
    [[10, 250]],
    [[10, 250]],
    [[10, 200], [11, 500]],
  ]);
  assert.equal(plan.withdrawFeeTotal, 5 * 40);
  assert.equal(plan.mailFeeTotal, 5 * 2540);
  assert.equal(plan.totalFee, 5 * 40 + 5 * 2540);
});

test("planNextStorageMailWave avoids splitting medium stacks that fit whole in a fresh wave while packing smaller items", () => {
  const snapshot = {
    weight: 0,
    derived: {weightMax: 5000},
    inventory: [],
  };
  const weights = {1: 10, 2: 10, 3: 2};
  const tasks = [
    {sid: 1, itemId: 1, qty: 200, item: {sid: 1, itemId: 1, qty: 200}, stackable: true}, // weight 2000
    {sid: 2, itemId: 2, qty: 350, item: {sid: 2, itemId: 2, qty: 350}, stackable: true}, // weight 3500 (fits fresh!)
    {sid: 3, itemId: 3, qty: 100, item: {sid: 3, itemId: 3, qty: 100}, stackable: true}, // weight 200 (fits now!)
  ];
  const wave1 = planNextStorageMailWave(snapshot, {items: []}, tasks, {weights});
  assert.deepEqual(wave1.withdraw.map(w => [w.sid, w.qty]), [[1, 200], [3, 100]]);
  assert.deepEqual(wave1.remaining.map(r => [r.sid, r.qty]), [[2, 350]]);

  const wave2 = planNextStorageMailWave(snapshot, {items: []}, wave1.remaining, {weights});
  assert.deepEqual(wave2.withdraw.map(w => [w.sid, w.qty]), [[2, 350]]);
  assert.equal(wave2.remaining.length, 0);
});

test("simulateFullMailPlan mails bag items first to free carry weight and slots for storage waves", () => {
  const bagItem = {uid: 1, itemId: 985, qty: 200}; // weight 4000
  const storageElu = {sid: 20, itemId: 985, qty: 250}; // weight 5000
  const snapshot = {
    activity: "stopped",
    mapId: "prontera",
    weight: 4000,
    derived: {weightMax: 5000},
    character: {zeny: 100000},
    equipment: {},
    inventory: [bagItem],
  };
  const plan = simulateFullMailPlan(snapshot, {items: [storageElu], fees: {prontera: 40}}, [
    {source: "bag", item: bagItem, qty: 200},
    {source: "storage", item: storageElu, qty: 250},
  ], {
    recipient: "好友倉庫號",
    mailFee: 2500,
    storageFee: 40,
    weights: marketWeights,
    nonStackableIds: mailItems.nonStackableIds,
    names: mailItems.names,
  });
  // After mailing bagItem (4000w), freeWeight becomes 5000 so all 250 鋁 fit in 1 single wave!
  assert.equal(plan.bagMailCount, 1);
  assert.equal(plan.storageWaveCount, 1);
  assert.deepEqual(plan.storageWaves[0].withdraw.map(w => [w.sid, w.qty]), [[20, 250]]);
  assert.equal(plan.mailCount, 2);
});

test("matchWithdrawnForMail isolates withdrawn qty merged into existing bag stack and matches identical equipment UIDs", () => {
  const before = [
    {uid: 5, itemId: 985, qty: 100}, // existing unselected bag stack of 鋁
    {uid: 6, itemId: 1204, qty: 1, refine: 0, cards: []}, // existing unselected dagger
  ];
  const after = [
    {uid: 5, itemId: 985, qty: 350}, // +250 merged from storage
    {uid: 6, itemId: 1204, qty: 1, refine: 0, cards: []},
    {uid: 7, itemId: 1204, qty: 1, refine: 0, cards: []}, // newly withdrawn dagger #1
    {uid: 8, itemId: 1204, qty: 1, refine: 0, cards: []}, // newly withdrawn dagger #2
    {uid: 9, itemId: 713, qty: 500}, // newly created stack of 空瓶
  ];
  const matched = matchWithdrawnForMail(before, after, [
    {sid: 10, qty: 250, stackable: true, item: {sid: 10, itemId: 985, qty: 1200}},
    {sid: 11, qty: 1, stackable: false, item: {sid: 11, itemId: 1204, qty: 1, refine: 0, cards: []}},
    {sid: 12, qty: 1, stackable: false, item: {sid: 12, itemId: 1204, qty: 1, refine: 0, cards: []}},
    {sid: 13, qty: 500, stackable: true, item: {sid: 13, itemId: 713, qty: 500}},
  ]);
  assert.deepEqual(matched.map(m => [m.uid, m.qty]), [
    [5, 250], // only the 250 withdrawn, NOT the original 100!
    [7, 1],
    [8, 1],
    [9, 500],
  ]);
});

test("planNextStorageMailWave reports clear blocked reasons for overweight, full slots, and 30000 stack cap", () => {
  // Overweight
  const w1 = planNextStorageMailWave(
    {weight: 4990, derived: {weightMax: 5000}, inventory: []},
    {items: []},
    [{sid: 1, itemId: 985, qty: 10, item: {sid: 1, itemId: 985, qty: 10}, stackable: true}],
    {weights: marketWeights, names: mailItems.names},
  );
  assert.equal(w1.withdraw.length, 0);
  assert.match(w1.blockedReason, /剩餘負重 10\.0 不足以領出 1 個 鋁/);

  // 30000 stack cap already reached in bag
  const w2 = planNextStorageMailWave(
    {weight: 0, derived: {weightMax: 50000}, inventory: [{uid: 1, itemId: 713, qty: 30000}]},
    {items: []},
    [{sid: 2, itemId: 713, qty: 100, item: {sid: 2, itemId: 713, qty: 100}, stackable: true}],
    {weights: marketWeights, names: mailItems.names},
  );
  assert.equal(w2.withdraw.length, 0);
  assert.match(w2.blockedReason, /單格 30,000 上限/);
});
