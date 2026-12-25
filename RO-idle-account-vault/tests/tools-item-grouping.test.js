const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const modUrl = pathToFileURL(path.resolve(__dirname, "../tools/item-grouping.mjs")).href;

test("owner email SHA-256 gating unlocks only for authorized Chrome email", async () => {
  const G = await import(modUrl);
  assert.equal(await G.isOwnerEmail("mark09012003@gmail.com"), true);
  assert.equal(await G.isOwnerEmail("  MARK09012003@GMAIL.COM "), true);
  assert.equal(await G.isOwnerEmail("someone@gmail.com"), false);
  assert.equal(await G.isOwnerEmail(""), false);
  assert.equal(await G.isOwnerEmail(null), false);
});

test("carded and refined helpers detect refine level and resolve socketed card names with duplicate counts", async () => {
  const G = await import(modUrl);
  const names = { 4069: "海葵卡", 4001: "波利卡" };

  assert.equal(G.hasSocketedCards({ cards: [] }), false);
  assert.equal(G.hasSocketedCards({ cards: [0, null] }), false);
  assert.equal(G.hasSocketedCards({ cards: [4069, 4069, 4001] }), true);
  assert.deepEqual(G.resolveCardLabels({ cards: [4069, 4069, 4001] }, names), ["海葵卡×2", "波利卡"]);
  assert.deepEqual(G.resolveCardLabels({ cards: [9999] }, names), ["#9999"]);

  assert.equal(G.isRefinedEquip({ refine: 0 }), false);
  assert.equal(G.isRefinedEquip({}), false);
  assert.equal(G.isRefinedEquip({ refine: 4 }), true);
});

test("groupItemsByName groups same-name items together and orders uncarded/unrefined first", async () => {
  const G = await import(modUrl);
  const entries = [
    { id: 1, name: "雙手斧", itemId: 1301, refine: 4, cards: [4069], srcRank: 0 },
    { id: 2, name: "棉襯衫", itemId: 2301, refine: 0, cards: [], srcRank: 0 },
    { id: 3, name: "雙手斧", itemId: 1301, refine: 4, cards: [], srcRank: 0 },
    { id: 4, name: "雙手斧", itemId: 1301, refine: 0, cards: [], srcRank: 1 },
    { id: 5, name: "雙手斧", itemId: 1301, refine: 0, cards: [], srcRank: 0 },
  ];

  const groups = G.groupItemsByName(entries, {
    getName: e => e.name,
    getItemId: e => e.itemId,
    getRefine: e => e.refine,
    getHasCards: e => G.hasSocketedCards(e),
    getSourceRank: e => e.srcRank,
    getSecondaryId: e => e.id,
  });

  assert.equal(groups.length, 2);
  const axeGroup = groups.find(g => g.name === "雙手斧");
  assert.ok(axeGroup);
  assert.equal(axeGroup.itemId, 1301);
  // Order inside same-name group: +0 bag (#5), +0 storage (#4), +4 uncarded (#3), +4 carded (#1)
  assert.deepEqual(axeGroup.items.map(x => x.id), [5, 4, 3, 1]);
});
