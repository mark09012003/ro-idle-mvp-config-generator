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

test("casino modules: dice, slot, mary, crown helpers, efficiency metrics, and settings sync", async () => {
  const Casino = await import("../tools/casino.mjs");
  const {exportAllSettings, importAllSettings, sanitizeCasinoPrefs} = await import("../tools/settings.mjs");

  // Dice
  assert.equal(Casino.sanitizeDiceBet(5000), 10000);
  assert.equal(Casino.sanitizeDiceBet(25000000), 20000000);
  assert.equal(Casino.sanitizeDiceBet(123456), 120000);
  assert.equal(Casino.decideDiceSide("big", 0, "小"), "big");
  assert.equal(Casino.decideDiceSide("small", 0, "大"), "small");
  assert.equal(Casino.decideDiceSide("alternate", 0, ""), "big");
  assert.equal(Casino.decideDiceSide("alternate", 1, ""), "small");
  assert.equal(Casino.decideDiceSide("follow_last", 2, "小"), "small");
  assert.equal(Casino.decideDiceSide("reverse_last", 2, "大"), "small");

  const dWin = Casino.summarizeDiceSettlement({ dice: [4, 5, 6], total: 15, result: "大" }, { side: "big", bet: 1000000 });
  assert.equal(dWin.win, true);
  assert.equal(dWin.payout, 1950000);
  assert.equal(dWin.fee, 50000);
  assert.equal(dWin.net, 950000);
  assert.equal(dWin.won, 950000);

  const dTriple = Casino.summarizeDiceSettlement({ dice: [4, 4, 4], total: 12, result: "豹子" }, { side: "big", bet: 1000000 });
  assert.equal(dTriple.win, false);
  assert.equal(dTriple.payout, 0);
  assert.equal(dTriple.net, -1000000);
  assert.equal(dTriple.won, 0);

  const now = 100000;
  assert.equal(Casino.computeDicePhase({ betOpenMs: now + 2000, betCloseMs: now + 12000, endsMs: now + 22000 }, now).phase, "wait_open");
  assert.equal(Casino.computeDicePhase({ betOpenMs: now - 1000, betCloseMs: now + 9000, endsMs: now + 19000 }, now).phase, "open");
  assert.equal(Casino.computeDicePhase({ betOpenMs: now - 12000, betCloseMs: now - 1000, endsMs: now + 9000 }, now).phase, "locked");

  // Slot
  assert.equal(Casino.slotSpinCost(1000000, false), 1000000);
  assert.equal(Casino.slotSpinCost(1000000, true), 50000000);
  assert.deepEqual(Casino.buildSlotCommand(1000000, true), { type: "slotSpin", bet: 1000000, buy: true });
  const sRes = Casino.summarizeSlotResult({ bet: 1000000, bought: true, total: 65000000, freeSpins: 10 });
  assert.equal(sRes.cost, 50000000);
  assert.equal(sRes.net, 15000000);
  assert.equal(sRes.won, 15000000);
  assert.equal(sRes.win, true);

  // Mary
  const mMax = Casino.resolveMaryBets("all_max");
  assert.deepEqual(mMax, [50, 50, 50, 50, 50, 50, 50, 50]);
  assert.equal(Casino.marySpinCost(10000, mMax), 4000000);
  assert.deepEqual(Casino.buildMaryCommand(10000, [0, 0, 0, 0, 0, 0, 0, 0]), {
    type: "marySpin", unit: 10000, bets: [0, 0, 0, 0, 0, 0, 0, 10],
  });
  assert.deepEqual(Casino.buildMaryDoubleCommand("half", "small"), { type: "maryDouble", mode: "half", guess: "small" });
  const mSum = Casino.summarizeMaryResult({ cost: 4000000, total: 12000000, wins: [{ cell: 1 }], jackpot: { amount: 5000000 } });
  assert.equal(mSum.net, 8000000);
  assert.equal(mSum.won, 8000000);
  assert.equal(mSum.jackpot.amount, 5000000);

  // Crown
  assert.deepEqual(Casino.buildCrownCommand(1000000), { type: "crownSpin", bet: 1000000 });
  const cSum = Casino.summarizeCrownResult({ bet: 1000000, total: 5000000, wins: [[1, 1, 1]], jackpot: false });
  assert.equal(cSum.net, 4000000);
  assert.equal(cSum.hitLines, 1);

  // Efficiency metrics
  const eff = Casino.computeCasinoEfficiency({ won: 100000000, net: -10300000, elapsedMs: 600000 });
  assert.ok(Math.abs(eff.lossPerWonPct - 10.3) < 0.01);
  assert.equal(Math.round(eff.wonPerHour), 600000000);

  // Casino settings sanitize + export/import round-trip
  const cp = sanitizeCasinoPrefs({ activeGame: "slot", slot: { bet: 1000000, buy: true, delayMs: 500 }, dice: { bet: 99999999, strategy: "alternate" } });
  assert.equal(cp.activeGame, "slot");
  assert.equal(cp.slot.buy, true);
  assert.equal(cp.slot.delayMs, 1050);
  assert.equal(cp.dice.bet, 20000000);
  assert.equal(cp.dice.strategy, "alternate");

  const mem = new Map();
  const fakeStore = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };
  fakeStore.setItem("casino-prefs-v1", JSON.stringify(cp));
  const exported = exportAllSettings(fakeStore);
  assert.equal(exported.casinoPrefs.activeGame, "slot");
  assert.equal(exported.casinoPrefs.slot.buy, true);
  const mem2 = new Map();
  const fakeStore2 = { getItem: k => mem2.get(k) ?? null, setItem: (k, v) => mem2.set(k, v), removeItem: k => mem2.delete(k) };
  const imported = importAllSettings(JSON.stringify(exported), fakeStore2);
  assert.equal(imported.casinoPrefs.activeGame, "slot");
  assert.equal(imported.casinoPrefs.dice.strategy, "alternate");
});

test("mail auto-claim helpers list inbox/returnable mails, validate Kafra town prereqs, and build toStorage command", async () => {
  const Mail = await import("../tools/mail.mjs");
  const meta = {
    inbox: [
      { id: "m1", from: "好友A", note: "礦石", items: [{ sid: 1, itemId: 984, qty: 50 }] },
      { id: "m2", from: "好友B", items: [{ sid: 2, itemId: 1301, qty: 1, refine: 4, cards: [4069] }] },
    ],
    sent: [
      { id: "m3", to: "好友C", returnable: false, items: [{ sid: 3, itemId: 985, qty: 10 }] },
      { id: "m4", to: "好友D", returnable: true, items: [{ sid: 4, itemId: 717, qty: 20 }] },
    ],
  };

  const onlyInbox = Mail.listClaimableMails(meta, { includeReturnable: false });
  assert.equal(onlyInbox.inboxCount, 2);
  assert.equal(onlyInbox.returnableCount, 1);
  assert.deepEqual(onlyInbox.mails.map(m => m.id), ["m1", "m2"]);
  assert.equal(onlyInbox.totalItems, 2);
  assert.equal(onlyInbox.totalQty, 51);

  const withRet = Mail.listClaimableMails(meta, { includeReturnable: true });
  assert.deepEqual(withRet.mails.map(m => m.id), ["m1", "m2", "m4"]);
  assert.equal(withRet.totalQty, 71);

  assert.deepEqual(Mail.buildMailClaimCommand("m1", { toStorage: true }), { type: "mailClaim", id: "m1", toStorage: true });
  assert.deepEqual(Mail.buildMailClaimCommand("m2", { toStorage: false }), { type: "mailClaim", id: "m2" });
  assert.throws(() => Mail.buildMailClaimCommand(""), /無效/);

  assert.doesNotThrow(() => Mail.validateMailClaimPrereqs({ activity: "idle", mapId: "prontera" }, 1000));
  assert.throws(() => Mail.validateMailClaimPrereqs({ activity: "dead", mapId: "prontera" }, 1000), /死亡/);
  assert.throws(() => Mail.validateMailClaimPrereqs({ activity: "idle", mapId: "gl_knt02" }, undefined), /卡普拉/);

  const summary = Mail.formatMailSummaryItems(
    meta.inbox[1].items,
    { 1301: "斧頭" },
    { 1301: 3 },
  );
  assert.deepEqual(summary, ["+4 斧頭（已插卡）［3洞］"]);
});
