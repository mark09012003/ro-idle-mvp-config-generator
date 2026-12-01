import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";
import {formatMailItemName, listMailableItems, planMailBatches, verifyMailBatchSent} from "../mail.mjs";

const dir = path.dirname(fileURLToPath(import.meta.url));
const mailItems = JSON.parse(fs.readFileSync(path.join(dir, "..", "mail-items.json"), "utf8"));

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
