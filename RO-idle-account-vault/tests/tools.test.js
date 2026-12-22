const test = require("node:test");
const assert = require("node:assert/strict");

test("market filters same-name equipment by slot count and respects explicit zero", async () => {
  const {marketPlan} = await import("../tools/market.mjs");
  const slots = require("../tools/market-slots.json");
  const items = [1104, 1105].map(itemId => ({itemId, name: "圓月刀", price: 100, qty: 1, cartUid: itemId}));
  const shops = [{mapId: "town", vendorId: 2, items}];
  const heldItems = items.map(({itemId}) => ({id: itemId, category: "equipment"}));
  const query = {keyword: "圓月刀", ceiling: 100, quantity: 2, holes: 4};
  const run = () => marketPlan({shops, heldItems}, slots, {id: 1, mapId: "town", zeny: 1000}, query);
  assert.deepEqual(run().orders.map(o => o.item.itemId), [1105]);
  heldItems[1].cardSlots = 0;
  assert.equal(run().count, 0);
  query.holes = 0;
  assert.equal(run().count, 1);
  query.ceiling = 99;
  assert.equal(run().count, 0);
});

test("mail skips equipped and unidentifiable stacks", async () => {
  const {listMailableItems, listMailableStorageItems} = await import("../tools/mail.mjs");
  const item = {itemId: 1104, qty: 1};
  const inventory = [item, {...item, uid: 7}, {...item, uid: 8}, {...item, uid: 9, locked: true}];
  const bag = listMailableItems({inventory, equipment: {weapon: "7"}});
  assert.deepEqual(bag.items.map(x => x.uid), [8]);
  assert.deepEqual(listMailableStorageItems({items: [item, {...item, sid: 3}]}).items.map(x => x.sid), [3]);
});

test("skill refinement excludes equipped weapons with string equipment IDs", async () => {
  const {equipmentPlan} = await import("../tools/refine.mjs");
  const catalog = require("../tools/catalog.json");
  const item = {uid: 7, itemId: 1301, refine: 4, qty: 1};
  const character = {job: "whitesmith", jobLv: 60, skills: {WS_WEAPONREFINE: 10}};
  const view = {running: false, snapshot: {character, equipment: {weapon: "7"}}};
  const plan = () => equipmentPlan(view, catalog, item, 0, "bag", "weapon");
  assert.equal(plan(), null);
  view.snapshot.equipment = {};
  assert.ok(plan());
});
