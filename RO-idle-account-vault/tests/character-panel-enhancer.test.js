"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const Ch = require("../character-panel-enhancer.js");

test("statRaiseCost, costToReachStat, and maxAffordableStat match RO pre-re formula", () => {
  assert.equal(Ch.statRaiseCost(1), 2);
  assert.equal(Ch.statRaiseCost(10), 2);
  assert.equal(Ch.statRaiseCost(11), 3);
  assert.equal(Ch.statRaiseCost(90), 10);
  assert.equal(Ch.statRaiseCost(91), 11);
  assert.equal(Ch.costToReachStat(1, 11), 20); // 10 steps * 2
  assert.equal(Ch.maxAffordableStat(1, 20), 11);
  assert.equal(Ch.maxAffordableStat(90, 200), 99);
});

test("stepStatDraft and setTargetStatDraft enforce remaining points and max 99", () => {
  const base = { str: 80, agi: 70, vit: 40, int: 1, dex: 50, luk: 1 };
  // Raise STR by +10 (80->90: 80 costs 9, 81..89 cost 10*9=90 => 99 pts)
  let draft = Ch.stepStatDraft(base, 120, {}, "str", 10);
  let state = Ch.applyStatDraft(base, 120, draft);
  assert.equal(state.stats.str, 90);
  assert.equal(state.spentPoints, 99);
  assert.equal(state.remainingPoints, 21);

  // Clicking 滿 on DEX (50->...) spends remaining 21 pts: 50 costs 6, 51 costs 7, 52 costs 7 = 20 pts -> DEX 53 (1 left)
  draft = Ch.stepStatDraft(base, 120, draft, "dex", Infinity);
  state = Ch.applyStatDraft(base, 120, draft);
  assert.equal(state.stats.dex, 53);
  assert.equal(state.remainingPoints, 1);

  // Directly setting STR back to 85 frees points cleanly
  draft = Ch.setTargetStatDraft(base, 120, draft, "str", 85);
  state = Ch.applyStatDraft(base, 120, draft);
  assert.equal(state.stats.str, 85);
  assert.equal(state.added.str, 5);
  assert.equal(state.stats.dex, 53);
});

test("buildRadarChartModel produces 6 axes, scaled polygons, and preview layer when changed", () => {
  const base = { str: 90, agi: 80, vit: 40, int: 10, dex: 60, luk: 1 };
  const bonus = { str: 20, agi: 12, vit: 8, int: 5, dex: 15, luk: 4 };
  const m1 = Ch.buildRadarChartModel(base, bonus, null);
  assert.equal(m1.axes.length, 6);
  assert.equal(m1.scaleMax, 110); // str 90+20 = 110
  assert.equal(m1.previewPolygon, null);
  assert.equal(m1.axes[0].valueText, "90+20");

  const m2 = Ch.buildRadarChartModel(base, bonus, { ...base, str: 99 });
  assert.equal(m2.scaleMax, 120); // 99+20 = 119 -> ceil10 = 120
  assert.ok(typeof m2.previewPolygon === "string" && m2.previewPolygon.split(" ").length === 6);
});

test("summarizeCharacterDetails computes HP/SP/weight/cart/ATK breakdown/ASPD/buffs accurately", () => {
  const snap = {
    time: 100000,
    character: {
      name: "P整頓Q",
      job: "whitesmith",
      baseLv: 99,
      jobLv: 70,
      baseExp: 500000,
      jobExp: 200000,
      hp: 12000,
      sp: 450,
      zeny: 1234567,
      statPoints: 45,
      skillPoints: 3,
      gymPass: 5,
      rebirth: { from: "blacksmith", count: 1 },
      stats: { str: 99, agi: 70, vit: 40, int: 1, dex: 50, luk: 1 },
    },
    baseExpNext: 1000000,
    jobExpNext: 800000,
    rates: { exp: 5, drop: 3 },
    inventory: [{ uid: 1, itemId: 504, qty: 100 }],
    cart: { items: [{ uid: 2, itemId: 504, qty: 200 }] },
    buffs: [
      { id: "PR_MAGNIFICAT", lv: 5, until: 190000 },
      { id: "AL_INCAGI", lv: 10, until: 280000 },
    ],
    ailments: [{ id: "poison" }],
    derived: {
      maxHp: 15000,
      maxSp: 600,
      hpRegen: 110,
      spRegen: 12,
      weightMax: 6000,
      statusAtk: 180,
      weaponAtk: 330,
      atkBonus: 40,
      refineAtk: 35,
      overrefine: 8,
      weaponType: "2hAxe",
      attackElement: "fire",
      defElement: "neutral",
      attackRange: 1,
      moveSpeedMs: 120,
      matkMin: 10,
      matkMax: 15,
      hardDef: 32,
      hardDefShown: 38,
      vitDef: 48,
      vitDefShown: 24,
      hardMdef: 10,
      softMdef: 12,
      hit: 175,
      flee: 190,
      perfectDodge: 2.1,
      crit: 12,
      aspd: 186.4,
      attackIntervalMs: 272,
      physicalBonuses: { atkRate: 25, masteryAtk: 20, weaponResearchDamage: 20 },
      bonuses: { castRate: -20, delayRate: -15 },
      activeItemCombos: ["c1", "c2"],
    },
  };
  const cats = {
    jobLabels: { whitesmith: "神工匠" },
    toolsCatalog: { weights: { "504": 15 } },
    logEventLabels: {
      buffs: { PR_MAGNIFICAT: "聖母之頌歌", AL_INCAGI: "加速術" },
      statuses: { poison: "中毒" },
    },
  };
  const det = Ch.summarizeCharacterDetails(snap, cats);
  assert.equal(det.jobName, "神工匠");
  assert.equal(det.rebirthText, "2 轉");
  assert.equal(det.bagWeight, 1500);
  assert.equal(det.cartWeight, 3000);
  assert.equal(det.weightPct, 25);
  assert.equal(det.spRegen, 24); // doubled by PR_MAGNIFICAT
  assert.equal(det.attacksPerSec, 3.68);
  assert.equal(det.weaponTypeLabel, "雙手斧");
  assert.equal(det.attackElementLabel, "火");
  assert.equal(det.activeComboCount, 2);
  assert.ok(det.bonusPills.includes("詠唱 -20%"));
  assert.ok(det.bonusPills.includes("過精煉 +1~8"));
  assert.deepEqual(det.ailments, ["中毒"]);
  assert.equal(det.buffs[0].name, "聖母之頌歌");
  assert.equal(det.buffs[0].remText, "1m30s");
});
