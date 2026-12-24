const test = require("node:test");
const assert = require("node:assert/strict");

test("market filters same-name equipment by slot count and respects explicit zero", async () => {
  const {marketPlan} = await import("../tools/market.mjs");
  const slots = {"1104": 3, "1105": 4};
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
  const catalog = {
    weapon: {"1301": ["短斧", 1, 1, "all"]},
    armor: {},
    steps: {"1": Array.from({length: 10}, () => [1010, "強化金屬1", 100, 50])},
    refineTowns: ["prontera"],
    weaponIds: [1301],
    weights: {"1010": 10, "1301": 60},
    metalShop: {town: "prontera", shop: "Vurewell", name: "金屬商人", prices: {"1010": 200, "1011": 1000}},
    unsellableIds: [],
    arrowShops: {general: {}, towns: {}},
  };
  const item = {uid: 7, itemId: 1301, refine: 4, qty: 1};
  const character = {job: "whitesmith", jobLv: 60, skills: {WS_WEAPONREFINE: 10}};
  const view = {running: false, snapshot: {character, equipment: {weapon: "7"}}};
  const plan = () => equipmentPlan(view, catalog, item, 0, "bag", "weapon");
  assert.equal(plan(), null);
  view.snapshot.equipment = {};
  assert.ok(plan());
});

test("blackjack H17 basic strategy, hand totals, settlement summary, and auto-stop guards", async () => {
  const BJ = await import("../tools/blackjack.mjs");
  const {sanitizeBlackjackPrefs} = await import("../tools/settings.mjs");

  // Card encoding: 0=A♠, 1=2♠, 5=6♠, 6=7♠, 7=8♠, 9=10♠, 12=K♠
  assert.equal(BJ.formatCard(0), "A♠");
  assert.equal(BJ.formatCard(12), "K♠");
  assert.deepEqual(BJ.handTotal([0, 6]), {total: 18, soft: true}); // A + 7 = soft 18
  assert.deepEqual(BJ.handTotal([0, 6, 9]), {total: 18, soft: false}); // A + 7 + 10 = hard 18

  // Hard 11 vs dealer 6 -> double if balance sufficient, else hit
  assert.equal(BJ.decideBlackjackAction({cards: [4, 5], bet: 10000}, 5, {strategy: "basic", balance: 50000}).action, "double");
  assert.equal(BJ.decideBlackjackAction({cards: [4, 5], bet: 10000}, 5, {strategy: "basic", balance: 5000}).action, "hit");
  assert.equal(BJ.decideBlackjackAction({cards: [4, 5], bet: 10000}, 5, {strategy: "basic_no_double", balance: 50000}).action, "hit");

  // Hard 16 vs dealer 6 -> stand; vs dealer 10 -> hit
  assert.equal(BJ.decideBlackjackAction({cards: [9, 5], bet: 10000}, 5, {strategy: "basic"}).action, "stand");
  assert.equal(BJ.decideBlackjackAction({cards: [9, 5], bet: 10000}, 9, {strategy: "basic"}).action, "hit");

  // Soft 18 (A+7): vs 6 -> double (stand if no double); vs 7 -> stand; vs 9 -> hit
  assert.equal(BJ.decideBlackjackAction({cards: [0, 6], bet: 10000}, 5, {strategy: "basic", balance: 50000}).action, "double");
  assert.equal(BJ.decideBlackjackAction({cards: [0, 6], bet: 10000}, 5, {strategy: "basic_no_double", balance: 50000}).action, "stand");
  assert.equal(BJ.decideBlackjackAction({cards: [0, 6], bet: 10000}, 6, {strategy: "basic", balance: 50000}).action, "stand");
  assert.equal(BJ.decideBlackjackAction({cards: [0, 6], bet: 10000}, 8, {strategy: "basic", balance: 50000}).action, "hit");

  // Settled multi-seat history (`hands[]`) already includes doubled bet in `seat.bet` & top-level `hand.bet`
  const sum = BJ.summarizeSettledHand({
    id: 101,
    bet: 40000,
    payout: 60400,
    fee: 1600,
    dealer: [9, 7],
    seats: [
      {bet: 20000, doubled: true, cards: [4, 5, 9], outcome: "win", payout: 39000, fee: 1000},
      {bet: 10000, doubled: false, cards: [0, 9], outcome: "blackjack", payout: 21400, fee: 600},
      {bet: 10000, doubled: false, cards: [9, 5, 9], outcome: "lose", payout: 0, fee: 0},
    ],
  });
  assert.equal(sum.wagered, 40000);
  assert.equal(sum.payout, 60400);
  assert.equal(sum.net, 20400);
  assert.equal(sum.wins, 1);
  assert.equal(sum.blackjacks, 1);
  assert.equal(sum.losses, 1);

  // Single doubled win in history: bet 100萬 doubled -> seat.bet=200萬, payout=390萬 -> net=+190萬 (NOT -10萬!)
  const dblWin = BJ.summarizeSettledHand({
    id: 102,
    bet: 2000000,
    payout: 3900000,
    fee: 100000,
    dealer: [9, 6, 9],
    seats: [{bet: 2000000, doubled: true, cards: [4, 5, 9], outcome: "win", payout: 3900000, fee: 100000}],
  });
  assert.equal(dblWin.wagered, 2000000);
  assert.equal(dblWin.net, 1900000);

  // Legacy single-hand history entry (no seats array, no done flag) still preserves outcome/payout/doubled bet
  const legacyState = BJ.normalizeBlackjackState({
    current: null,
    hands: [{id: 103, bet: 2000000, doubled: true, player: [4, 5, 9], dealer: [9, 6, 9], outcome: "win", payout: 3900000, fee: 100000}],
  });
  const legacySum = BJ.summarizeSettledHand(legacyState.hands[0]);
  assert.equal(legacySum.wagered, 2000000);
  assert.equal(legacySum.net, 1900000);
  assert.equal(legacySum.wins, 1);
  assert.equal(legacySum.losses, 0);

  // Stop guards
  assert.equal(BJ.checkAutoStop({roundsPlayed: 50, maxRounds: 50}).stop, true);
  assert.equal(BJ.checkAutoStop({netChips: 500000, stopProfit: 500000}).stop, true);
  assert.equal(BJ.checkAutoStop({netChips: -500000, stopLoss: 500000}).stop, true);
  assert.equal(BJ.checkAutoStop({balance: 5000, neededBet: 10000}).stop, true);
  assert.equal(BJ.checkAutoStop({roundsPlayed: 1, maxRounds: 50, balance: 50000, neededBet: 10000}).stop, false);

  // Pref sanitization
  const prefs = sanitizeBlackjackPrefs({bet: 999, hands: 5, strategy: "invalid", delayMs: 50});
  assert.deepEqual(prefs, {bet: 10000, hands: 1, strategy: "basic", delayMs: 300, maxRounds: 50, stopProfit: 0, stopLoss: 0});

  // Milestone projection across threshold crossing
  const m = BJ.computeMilestoneProgress({
    won: 1900000000,
    card: {per: 5e9, left: 0, toNext: 3100000000, weekUsed: 0, weekLimit: 1},
    ore: {per: 2e9, left: 0, toNext: 100000000, dayUsed: 0, dayLimit: 1},
  }, 150000000);
  assert.equal(m.won, 2050000000);
  assert.equal(m.ore.left, 1);
  assert.equal(m.ore.toNext, 1950000000);
  assert.equal(m.card.left, 0);
  assert.equal(m.card.toNext, 2950000000);
});
