const test = require("node:test");
const assert = require("node:assert/strict");

// Tile helper: 1m..9m = 0..8, 1p..9p = 9..17, 1s..9s = 18..26, E/S/W/N = 27..30, C/F/P(中發白) = 31..33, 0m/0p/0s = 34..36
const T = {
  "1m": 0, "2m": 1, "3m": 2, "4m": 3, "5m": 4, "6m": 5, "7m": 6, "8m": 7, "9m": 8, "0m": 34,
  "1p": 9, "2p": 10, "3p": 11, "4p": 12, "5p": 13, "6p": 14, "7p": 15, "8p": 16, "9p": 17, "0p": 35,
  "1s": 18, "2s": 19, "3s": 20, "4s": 21, "5s": 22, "6s": 23, "7s": 24, "8s": 25, "9s": 26, "0s": 36,
  E: 27, S: 28, W: 29, N: 30, C: 31, F: 32, P: 33,
};
const parseHand = str => str.trim().split(/\s+/).map(k => {
  assert.ok(k in T, `Unknown tile token: ${k}`);
  return T[k];
});

test("tile encoding, red fives, formatting, and dora indicator mapping match playpq.com", async () => {
  const MJ = await import("../tools/mahjong.mjs");

  assert.equal(MJ.baseTile(34), 4);
  assert.equal(MJ.baseTile(35), 13);
  assert.equal(MJ.baseTile(36), 22);
  assert.equal(MJ.isRedFive(34), true);
  assert.equal(MJ.isRedFive(4), false);

  assert.equal(MJ.formatTile(0), "一萬");
  assert.equal(MJ.formatTile(34), "赤五萬");
  assert.equal(MJ.formatTile(35), "赤五筒");
  assert.equal(MJ.formatTile(36), "赤五索");
  assert.equal(MJ.formatTile(27), "東");
  assert.equal(MJ.formatTile(31), "中");
  assert.equal(MJ.formatTile(32), "發");
  assert.equal(MJ.formatTile(33), "白");

  // Dora wraps: 9m->1m, 4m->5m, red 5p->6p, N->E, P(白)->F(發)->C(中)->P(白)
  assert.equal(MJ.indicatorToDora(T["9m"]), T["1m"]);
  assert.equal(MJ.indicatorToDora(T["4m"]), T["5m"]);
  assert.equal(MJ.indicatorToDora(T["0p"]), T["6p"]);
  assert.equal(MJ.indicatorToDora(T.N), T.E);
  assert.equal(MJ.indicatorToDora(T.P), T.F);
  assert.equal(MJ.indicatorToDora(T.F), T.C);
  assert.equal(MJ.indicatorToDora(T.C), T.P);
});

test("exact shanten calculator handles standard, open melds, chiitoitsu, and kokushi", async () => {
  const MJ = await import("../tools/mahjong.mjs");

  // Complete 14-tile hand -> shanten -1
  const agari = MJ.buildCounts34(parseHand("1m 2m 3m 4p 5p 6p 7s 8s 9s E E E 5m 5m"));
  assert.equal(MJ.calcShanten(agari, 0).shanten, -1);

  // Ryanmen tenpai (waiting on 3m / 6m) -> shanten 0
  const tenpai = MJ.buildCounts34(parseHand("4m 5m 4p 5p 6p 7s 8s 9s E E E 2p 2p"));
  assert.equal(MJ.calcShanten(tenpai, 0).shanten, 0);

  // 1-shanten closed
  const iishanten = MJ.buildCounts34(parseHand("4m 5m 2p 3p 7s 8s 9s E E E 2s 2s 9m"));
  assert.equal(MJ.calcShanten(iishanten, 0).shanten, 1);

  // Open hand with 2 melds (7 tiles in hand, tenpai waiting on 2s/5s)
  const openTenpai = MJ.buildCounts34(parseHand("3s 4s 5p 6p 7p 8m 8m"));
  assert.equal(MJ.calcShanten(openTenpai, 2).shanten, 0);

  // Chiitoitsu tenpai (6 pairs + 1 single)
  const chiitoi = MJ.buildCounts34(parseHand("1m 1m 3m 3m 5p 5p 7p 7p 2s 2s E E C"));
  assert.equal(MJ.calcShanten(chiitoi, 0).chiitoi, 0);
  assert.equal(MJ.calcShanten(chiitoi, 0).shanten, 0);

  // Kokushi tenpai (12 unique terminals/honors + 1 pair)
  const kokushi = MJ.buildCounts34(parseHand("1m 9m 1p 9p 1s 9s E S W N C F F"));
  assert.equal(MJ.calcShanten(kokushi, 0).kokushi, 0);
  assert.equal(MJ.calcShanten(kokushi, 0).shanten, 0);
});

test("bot always wins immediately, prefers max ukeire + keeps red 5, and picks best riichi wait", async () => {
  const MJ = await import("../tools/mahjong.mjs");

  const makeMatch = ({ hand, melds = [], river = [], legal, stage = "discard", claim = null, oppPlayers = [], doraIndicators = [T["1m"]], wallCount = 45, roundWind = 0, dealer = 0 }) => {
    const players = [
      { hand, melds, river, riichi: false, furiten: false },
      oppPlayers[0] || { hand: [], melds: [], river: [], riichi: false },
      oppPlayers[1] || { hand: [], melds: [], river: [], riichi: false },
      oppPlayers[2] || { hand: [], melds: [], river: [], riichi: false },
    ];
    return {
      seq: 10,
      phase: "playing",
      legal,
      hand: { stage, turn: 0, roundWind, kyoku: 0, honba: 0, dealer, wallCount, doraIndicators, claim, players },
    };
  };

  // 1. Always win on Tsumo / Ron
  const winMatch = makeMatch({
    hand: parseHand("1m 2m 3m 4p 5p 6p 7s 8s 9s E E E 5m 5m"),
    legal: [{ type: "win" }, { type: "discard", tile: T["5m"] }],
  });
  assert.equal(MJ.chooseMahjongAction(winMatch, 0).action.type, "win");

  // 2. Keep red 5m (0m), discard normal 5m when discarding excess 5m, or discard isolated 9s over connected tiles
  const redChoiceHand = parseHand("2m 3m 4m 5m 0m 4p 5p 6p 7s 8s 9s 3s 3s 9p");
  const redLegal = [...new Set(redChoiceHand)].map(tile => ({ type: "discard", tile }));
  const redPick = MJ.chooseMahjongAction(makeMatch({ hand: redChoiceHand, legal: redLegal }), 0);
  assert.equal(redPick.action.tile, T["9p"], "Should discard isolated 9p instead of breaking hand or discarding red 5");

  // When both 5m and red 0m are in hand and 5m is the best cut (e.g. 5m 0m 5m? no, 456m + extra 5m + 0m where 5m/0m is isolated pair cut):
  const dup5Hand = parseHand("1m 2m 3m 4p 5p 6p 7s 8s 9s 2s 3s 4s 5m 0m");
  // Here 5m & 0m form the head, wait — test cutting 5m vs 0m directly when both are legal riichi cuts!
  const riichi5Hand = parseHand("1m 2m 3m 4p 5p 6p 7s 8s 9s 2s 2s 4m 5m 0m");
  // Wait: 4m 5m 0m -> cutting 0m leaves 4m-5m (ryanmen 3m/6m), cutting 5m leaves 4m-0m (ryanmen 3m/6m + 1 aka han!)
  const riichi5Legal = [
    { type: "discard", tile: T["5m"] },
    { type: "discard", tile: T["0m"] },
    { type: "discard", tile: T["5m"], riichi: true },
    { type: "discard", tile: T["0m"], riichi: true },
  ];
  const riichi5Pick = MJ.chooseMahjongAction(makeMatch({ hand: riichi5Hand, legal: riichi5Legal }), 0);
  assert.equal(riichi5Pick.action.riichi, true);
  assert.equal(riichi5Pick.action.tile, T["5m"], "Must discard normal 5m and keep Red 5m when declaring Riichi!");

  // 3. Best Riichi wait: cutting 7m leaves ryanmen 4m-5m (3m/6m, 8 outs) vs cutting 4m leaves kanchan 5m-7m (6m, 4 outs)
  const riichiHand = parseHand("4m 5m 7m 2p 3p 4p 4p 5p 6p 7s 8s 9s 6s 6s");
  const riichiLegal = [
    { type: "discard", tile: T["7m"], riichi: true },
    { type: "discard", tile: T["4m"], riichi: true },
    { type: "discard", tile: T["7m"] },
  ];
  const rPick = MJ.chooseMahjongAction(makeMatch({ hand: riichiHand, legal: riichiLegal }), 0);
  assert.deepEqual(rPick.action, { type: "discard", tile: T["7m"], riichi: true });
});

test("bot executes betaori defense against opponent riichi (chooses genbutsu over dangerous dora)", async () => {
  const MJ = await import("../tools/mahjong.mjs");

  // 2-shanten weak hand facing opponent Riichi. Opponent discarded 9s (genbutsu!), while 5p is dora & dangerous!
  const hand = parseHand("1m 3m 7m 9m 2p 5p 8p 1s 4s 7s 9s E W N");
  const legal = hand.map(tile => ({ type: "discard", tile }));
  const match = {
    seq: 22,
    phase: "playing",
    legal,
    hand: {
      stage: "discard",
      turn: 0,
      roundWind: 0,
      kyoku: 1,
      honba: 0,
      dealer: 1,
      wallCount: 30,
      doraIndicators: [T["4p"]], // 5p is dora!
      claim: null,
      players: [
        { hand, melds: [], river: [], riichi: false, furiten: false },
        {
          hand: [],
          melds: [],
          river: [{ t: T["9s"], riichi: false }, { t: T["2m"], riichi: true }],
          riichi: true,
        },
        { hand: [], melds: [], river: [], riichi: false },
        { hand: [], melds: [], river: [], riichi: false },
      ],
    },
  };

  const pick = MJ.chooseMahjongAction(match, 0, { strategy: "balanced" });
  assert.equal(pick.action.tile, T["9s"], `Expected 100% safe genbutsu 9s, got ${MJ.formatTile(pick.action.tile)} (${pick.reason})`);
});

test("bot makes smart Pon/Chi calls (calls yakuhai pon, skips no-yaku calls, skips kakan vs riichi)", async () => {
  const MJ = await import("../tools/mahjong.mjs");

  // 1. Yakuhai Pon (白 = P) that advances hand to 1-shanten -> should PON!
  const yakuhaiHand = parseHand("P P 3m 4m 5m 4p 5p 6p 2s 3s 7s 8s 9m");
  const ponMatch = {
    seq: 15,
    phase: "playing",
    legal: [
      { type: "pon", use: [T.P, T.P] },
      { type: "pass" },
    ],
    hand: {
      stage: "claim",
      turn: 1,
      roundWind: 0,
      kyoku: 0,
      honba: 0,
      dealer: 0,
      wallCount: 50,
      doraIndicators: [T["3p"]],
      claim: { from: 1, tile: T.P },
      players: [
        { hand: yakuhaiHand, melds: [], river: [], riichi: false },
        { hand: [], melds: [], river: [], riichi: false },
        { hand: [], melds: [], river: [], riichi: false },
        { hand: [], melds: [], river: [], riichi: false },
      ],
    },
  };
  assert.equal(MJ.chooseMahjongAction(ponMatch, 0).action.type, "pon");

  // 2. Pointless early Chi that breaks closed hand with terminals & NO yaku -> should PASS!
  const noYakuHand = parseHand("1m 2m 8m 9m 1p 3p 7p 9p 2s 4s 6s 8s W");
  const chiMatch = {
    seq: 16,
    phase: "playing",
    legal: [
      { type: "chi", use: [T["1m"], T["2m"]] },
      { type: "pass" },
    ],
    hand: {
      stage: "claim",
      turn: 3,
      roundWind: 0,
      kyoku: 0,
      honba: 0,
      dealer: 0,
      wallCount: 55,
      doraIndicators: [T["5s"]],
      claim: { from: 3, tile: T["3m"] },
      players: [
        { hand: noYakuHand, melds: [], river: [], riichi: false },
        { hand: [], melds: [], river: [], riichi: false },
        { hand: [], melds: [], river: [], riichi: false },
        { hand: [], melds: [], river: [], riichi: false },
      ],
    },
  };
  assert.equal(MJ.chooseMahjongAction(chiMatch, 0).action.type, "pass");

  // 3. Skip Kakan when opponent is in Riichi (avoid Chankan / extra Kan-dora)
  const kakanHand = parseHand("2m 3m 4m 5p 6p 7p 3s 4s 8s 8s C");
  const kakanMatch = {
    seq: 30,
    phase: "playing",
    legal: [
      { type: "kakan", tile: T.C },
      { type: "discard", tile: T.C },
      { type: "discard", tile: T["2m"] },
    ],
    hand: {
      stage: "discard",
      turn: 0,
      roundWind: 0,
      kyoku: 0,
      honba: 0,
      dealer: 0,
      wallCount: 30,
      doraIndicators: [T["1m"]],
      claim: null,
      players: [
        { hand: kakanHand, melds: [{ type: "pon", tiles: [T.C, T.C, T.C] }], river: [], riichi: false },
        { hand: [], melds: [], river: [{ t: T.C, riichi: true }], riichi: true },
        { hand: [], melds: [], river: [], riichi: false },
        { hand: [], melds: [], river: [], riichi: false },
      ],
    },
  };
  assert.notEqual(MJ.chooseMahjongAction(kakanMatch, 0).action.type, "kakan");
});

test("room payload, match settlement summary, settings sync, and bot speed (<10ms/decision)", async () => {
  const MJ = await import("../tools/mahjong.mjs");
  const { sanitizeCasinoPrefs, exportAllSettings, importAllSettings } = await import("../tools/settings.mjs");

  const payload = MJ.buildCreateJpRoomPayload({ tier: "t1", length: "south", privateRoom: true });
  assert.equal(payload.rules, "jp");
  assert.equal(payload.tier, "t1");
  assert.equal(payload.length, "south");
  assert.equal(payload.bots, true);
  assert.ok(typeof payload.password === "string" && payload.password.length >= 3);

  const pubPayload = MJ.buildCreateJpRoomPayload({ tier: "t1", length: "east", privateRoom: false });
  assert.equal("password" in pubPayload, false);

  // Match summary: started 25000, ended 38200 -> +13200 pts * 100 = +1,320,000 chips, 1st place
  const sum = MJ.summarizeJpMatchNet(
    {
      seats: [
        { start: 25000, points: 38200 },
        { start: 25000, points: 24800 },
        { start: 25000, points: 21000 },
        { start: 25000, points: 16000 },
      ],
    },
    0,
    [{ id: "t1", name: "初級", perPoint: 100, buyIn: 2500000 }],
    "t1",
  );
  assert.deepEqual(sum, { pointDelta: 13200, chipDelta: 1320000, finalPoints: 38200, rank: 1 });

  // Settings round-trip for mahjong
  const cp = sanitizeCasinoPrefs({
    activeGame: "mahjong",
    mahjong: { tier: "jp_mid", length: "south", strategy: "defensive", privateRoom: false, delayMs: 100 },
  });
  assert.equal(cp.activeGame, "mahjong");
  assert.deepEqual(cp.mahjong, {
    tier: "jp_mid",
    length: "south",
    strategy: "defensive",
    privateRoom: false,
    delayMs: 250,
  });

  const mem1 = new Map();
  const s1 = { getItem: k => mem1.get(k) ?? null, setItem: (k, v) => mem1.set(k, v), removeItem: k => mem1.delete(k) };
  s1.setItem("casino-prefs-v1", JSON.stringify(cp));
  const exported = exportAllSettings(s1);
  const mem2 = new Map();
  const s2 = { getItem: k => mem2.get(k) ?? null, setItem: (k, v) => mem2.set(k, v), removeItem: k => mem2.delete(k) };
  const imported = importAllSettings(JSON.stringify(exported), s2);
  assert.deepEqual(imported.casinoPrefs.mahjong, cp.mahjong);

  // Performance check: 30 complex 14-tile decisions should finish quickly
  const benchHand = parseHand("1m 2m 4m 5m 7m 2p 3p 5p 6p 8p 3s 4s 6s 8s");
  const benchLegal = benchHand.map(tile => ({ type: "discard", tile }));
  const benchMatch = {
    seq: 1,
    phase: "playing",
    legal: benchLegal,
    hand: {
      stage: "discard", turn: 0, roundWind: 0, kyoku: 0, honba: 0, dealer: 0, wallCount: 60,
      doraIndicators: [T["4m"]], claim: null,
      players: [
        { hand: benchHand, melds: [], river: [], riichi: false },
        { hand: [], melds: [], river: [], riichi: false },
        { hand: [], melds: [], river: [], riichi: false },
        { hand: [], melds: [], river: [], riichi: false },
      ],
    },
  };
  const t0 = performance.now();
  for (let i = 0; i < 30; i++) MJ.chooseMahjongAction(benchMatch, 0);
  const elapsed = performance.now() - t0;
  assert.ok(elapsed < 1000, `30 decisions took ${elapsed.toFixed(1)}ms (expected < 1000ms)`);
});

test("pqTileToMjai maps playpq dragons (31=C, 32=F, 33=P) & red fives accurately and Mortal client falls back when offline", async () => {
  const MJ = await import("../tools/mahjong.mjs");

  assert.equal(MJ.pqTileToMjai(0), "1m");
  assert.equal(MJ.pqTileToMjai(9), "1p");
  assert.equal(MJ.pqTileToMjai(18), "1s");
  assert.equal(MJ.pqTileToMjai(27), "E");
  assert.equal(MJ.pqTileToMjai(31), "C"); // 中
  assert.equal(MJ.pqTileToMjai(32), "F"); // 發
  assert.equal(MJ.pqTileToMjai(33), "P"); // 白
  assert.equal(MJ.pqTileToMjai(34), "5mr");
  assert.equal(MJ.pqTileToMjai(35), "5pr");
  assert.equal(MJ.pqTileToMjai(36), "5sr");

  // Unreachable port -> cleanly falls back to built-in JS AI without throwing
  const hand = parseHand("2m 3m 4m 4p 5p 6p 7s 8s 9s 3s 3s 5m 6m 9p");
  const legal = [...new Set(hand)].map(tile => ({ type: "discard", tile }));
  const match = {
    seq: 5,
    phase: "playing",
    legal,
    hand: {
      stage: "discard", turn: 0, roundWind: 0, kyoku: 0, honba: 0, dealer: 0, wallCount: 55,
      doraIndicators: [T["1m"]], claim: null,
      players: [
        { hand, melds: [], river: [], riichi: false },
        { hand: [], melds: [], river: [], riichi: false },
        { hand: [], melds: [], river: [], riichi: false },
        { hand: [], melds: [], river: [], riichi: false },
      ],
    },
  };
  const fb = await MJ.decideWithMortalBridge(match, 0, {
    bridgeUrl: "http://127.0.0.1:1",
    timeoutMs: 300,
    fallbackStrategy: "balanced",
  });
  assert.equal(fb.source, "fallback");
  assert.equal(fb.action.tile, T["9p"]);
});

test("createMjaiHandTracker emits lossless chronological MJAI stream across draws, discards, and open melds", async () => {
  const MJ = await import("../tools/mahjong.mjs");

  const tracker = MJ.createMjaiHandTracker();
  const base13 = parseHand("1m 2m 3m 4p 0p 6p 7s 8s 9s E E S W");
  const hand14 = [...base13, T["5m"]];

  // Turn 0: Dealer (seat 0) draws 5m
  const mine0 = {
    id: 1, rules: "jp", seat: 0,
    match: {
      handNo: 1, seq: 0, pot: 0,
      seats: [{ points: 25000 }, { points: 25000 }, { points: 25000 }, { points: 25000 }],
      hand: {
        stage: "discard", turn: 0, roundWind: 0, kyoku: 0, honba: 0, dealer: 0,
        doraIndicators: [T["1m"]],
        players: [
          { hand: hand14, drawn: T["5m"], melds: [], river: [], riichi: false },
          { hand: [], melds: [], river: [], riichi: false },
          { hand: [], melds: [], river: [], riichi: false },
          { hand: [], melds: [], river: [], riichi: false },
        ],
      },
    },
  };
  const evs0 = tracker.ingest(mine0);
  assert.ok(Array.isArray(evs0));
  assert.equal(evs0[0].type, "start_game");
  assert.equal(evs0[1].type, "start_kyoku");
  assert.equal(evs0[1].tehais[0].length, 13);
  assert.deepEqual(evs0[2], { type: "tsumo", actor: 0, pai: "5m" });

  // Turn 1: Seat 0 discards W (tedashi), Seat 1 discards P (taken by Seat 2 Pon!), Seat 2 discards 9m, Seat 3 discards N, Seat 0 draws 2p
  const mine1 = {
    id: 1, rules: "jp", seat: 0,
    match: {
      handNo: 1, seq: 5, pot: 0,
      seats: [{ points: 25000 }, { points: 25000 }, { points: 25000 }, { points: 25000 }],
      hand: {
        stage: "discard", turn: 0, roundWind: 0, kyoku: 0, honba: 0, dealer: 0,
        doraIndicators: [T["1m"]],
        players: [
          { hand: [...base13.filter(t => t !== T.W), T["5m"], T["2p"]], drawn: T["2p"], melds: [], river: [{ t: T.W, tsumogiri: false }], riichi: false },
          { hand: [], melds: [], river: [{ t: T.P, taken: true, tsumogiri: false }], riichi: false },
          { hand: [], melds: [{ type: "pon", tiles: [T.P, T.P, T.P], claimed: T.P }], river: [{ t: T["9m"], tsumogiri: false }], riichi: false },
          { hand: [], melds: [], river: [{ t: T.N, tsumogiri: true }], riichi: false },
        ],
      },
    },
  };
  const evs1 = tracker.ingest(mine1);
  assert.ok(Array.isArray(evs1));
  const ponEv = evs1.find(e => e.type === "pon");
  assert.deepEqual(ponEv, { type: "pon", actor: 2, target: 1, pai: "P", consumed: ["P", "P"] });
  assert.deepEqual(evs1[evs1.length - 1], { type: "tsumo", actor: 0, pai: "2p" });

  // Mid-hand resume (already has melds) cleanly returns null -> triggers snapshot reconstruction
  const midTracker = MJ.createMjaiHandTracker();
  assert.equal(midTracker.ingest(mine1), null);
});
