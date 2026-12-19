const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../quick-config-model.js");

test("mergeConfigChanges applies only modified subfields and preserves untouched cond/macros/lockMap", () => {
  const base = M.ensureDraftShape({
    lockMap: "gl_knt02",
    hpPotion: { enabled: true, belowPercent: 50, items: [547], cond: { maps: ["gl_knt02"] } },
    macros: [{ name: "m1", enabled: true }],
    autoSell: [909],
  });
  const edited = M.clone(base);
  edited.hpPotion.belowPercent = 65;
  edited.autoSell = [909, 910];

  const diff = M.diffConfigPaths(base, edited);
  assert.equal(diff.dirtyCount, 2);
  assert.deepEqual(diff.changedKeys.sort(), ["autoSell", "hpPotion"]);

  const profile02 = {
    lockMap: "gl_cas02",
    hpPotion: { enabled: true, belowPercent: 50, items: [547], cond: { maps: ["gl_cas02"] } },
    macros: [{ name: "m2", enabled: true }],
    autoSell: [909],
  };
  const merged = M.mergeConfigChanges(base, edited, profile02);
  assert.equal(merged.lockMap, "gl_cas02", "other profile lockMap must be preserved");
  assert.equal(merged.hpPotion.belowPercent, 65, "edited subfield updates target");
  assert.deepEqual(merged.hpPotion.cond, { maps: ["gl_cas02"] }, "target cond preserved");
  assert.deepEqual(merged.macros, [{ name: "m2", enabled: true }], "target macros preserved");
  assert.deepEqual(merged.autoSell, [909, 910]);
});

test("recommendSyncMode picks numeric when >=2 route profiles exist, active when single active profile, live otherwise", () => {
  assert.equal(
    M.recommendSyncMode({
      activeProfile: "01",
      profiles: [{ name: "01", config: {} }, { name: "02", config: {} }],
    }),
    "numeric"
  );
  assert.equal(
    M.recommendSyncMode({
      activeProfile: "練功",
      profiles: [{ name: "練功", config: {} }],
    }),
    "active"
  );
  assert.equal(
    M.recommendSyncMode({
      activeProfile: null,
      profiles: [{ name: "01", config: {} }],
    }),
    "live"
  );
});

test("buildSaveCommands syncs delta to numeric profiles without clobbering per-profile lockMap", () => {
  const base = M.ensureDraftShape({
    lockMap: "gl_knt02",
    autoSell: [909],
    townBuy: [{ itemId: 1751, below: 200, qty: 1000 }],
  });
  const edited = M.clone(base);
  edited.townBuy = M.upsertRestockRule(edited.townBuy, 1751, 300, 1500);
  edited.autoSell = M.toggleIdInList(edited.autoSell, 914);

  const snapshot = {
    activeProfile: "01",
    config: M.clone(base),
    profiles: [
      { name: "01", config: { lockMap: "gl_knt02", autoSell: [909], townBuy: [{ itemId: 1751, below: 200, qty: 1000 }] } },
      { name: "02", config: { lockMap: "lhz_dun02", autoSell: [], townBuy: [] } },
      { name: "備用", config: { lockMap: "prt_fild08", autoSell: [] } },
    ],
  };

  const res = M.buildSaveCommands(snapshot, base, edited, { syncMode: "numeric" });
  assert.deepEqual(res.syncedProfiles, ["01", "02"]);
  assert.equal(res.commands.length, 3);
  assert.equal(res.commands[0].type, "updateConfig");
  assert.equal(res.commands[1].name, "01");
  assert.equal(res.commands[2].name, "02");
  assert.equal(res.commands[2].config.lockMap, "lhz_dun02");
  assert.deepEqual(res.commands[2].config.autoSell, [909, 914]);
  assert.deepEqual(res.commands[2].config.townBuy, [{ itemId: 1751, below: 300, qty: 1500 }]);
});

test("buildBatchSyncPlan copies only selected sections onto target characters and preserves others", () => {
  const source = M.ensureDraftShape({
    lockMap: "gl_knt02",
    hpPotion: { enabled: true, belowPercent: 70, items: [547] },
    autoSell: [909, 910],
    skills: [{ skill: "SN_DS", lv: 10, use: "attack", percent: 20 }],
  });
  const targetSnap = {
    activeProfile: "01",
    config: {
      lockMap: "abbey02",
      hpPotion: { enabled: false, belowPercent: 30, items: [504] },
      autoSell: [],
      skills: [{ skill: "PR_HEAL", lv: 10, use: "heal", percent: 60 }],
    },
    profiles: [
      { name: "01", config: { lockMap: "abbey02", hpPotion: { enabled: false, belowPercent: 30, items: [504] }, skills: [{ skill: "PR_HEAL", lv: 10, use: "heal", percent: 60 }] } },
    ],
  };

  const plans = M.buildBatchSyncPlan(source, [{ charId: "2", charName: "神官", snapshot: targetSnap }], ["recovery", "items"], "active");
  assert.equal(plans.length, 1);
  assert.equal(plans[0].commands.length, 2);
  const liveCfg = plans[0].commands[0].config;
  assert.equal(liveCfg.lockMap, "abbey02", "unselected map section preserved");
  assert.equal(liveCfg.skills[0].skill, "PR_HEAL", "unselected skills preserved");
  assert.equal(liveCfg.hpPotion.belowPercent, 70, "selected recovery synced");
  assert.deepEqual(liveCfg.autoSell, [909, 910], "selected items synced");
});

test("T2 monsterRules and restock helpers upsert and remove cleanly", () => {
  let rules = [];
  rules = M.upsertMonsterRule(rules, { monsterId: 1219, action: "priority", escape: undefined });
  rules = M.upsertMonsterRule(rules, { monsterId: 1268, action: "defend", escape: "sight" });
  rules = M.upsertMonsterRule(rules, { monsterId: 1219, action: "attack", escape: "afterTarget" });
  assert.equal(rules.length, 2);
  assert.equal(rules[0].action, "attack");
  assert.equal(rules[0].escape, "afterTarget");
  rules = M.removeMonsterRule(rules, 1268);
  assert.equal(rules.length, 1);

  let tb = M.upsertRestockRule([], 547, 20, 120);
  tb = M.upsertRestockRule(tb, 547, 50, 30); // qty auto-clamped >= below
  assert.deepEqual(tb, [{ itemId: 547, below: 50, qty: 50 }]);
  tb = M.removeRestockRule(tb, 547);
  assert.deepEqual(tb, []);
});

test("fine-grained subsection sync isolates autoSell from townBuy/autoStorage", () => {
  const source = M.ensureDraftShape({
    autoSell: [909, 910, 914],
    townBuy: [{ itemId: 1751, below: 200, qty: 1000 }],
    autoStorage: { enabled: true, abovePercent: 75, onReturn: true, items: [984], keep: { 984: 2 } },
  });
  const target = {
    autoSell: [909],
    townBuy: [{ itemId: 547, below: 30, qty: 100 }],
    autoStorage: { enabled: false, abovePercent: 70, items: [] },
  };
  const merged = M.mergeSectionKeys(target, source, ["items.sell"]);
  assert.deepEqual(merged.autoSell, [909, 910, 914]);
  assert.deepEqual(merged.townBuy, [{ itemId: 547, below: 30, qty: 100 }], "townBuy must stay untouched");
  assert.equal(merged.autoStorage.enabled, false, "autoStorage must stay untouched");
});

test("detailed helpers: gems, storage keep, monster advanced fields, moveItem, rotation stops, JSON export/import", () => {
  let gems = M.upsertGemRule([], 717, 20, 80);
  gems = M.upsertGemRule(gems, 717, 30, 15); // upTo clamped >= below
  assert.deepEqual(gems, [{ itemId: 717, below: 30, upTo: 30 }]);
  assert.deepEqual(M.removeGemRule(gems, 717), []);

  let keep = M.setStorageKeep({}, 984, 5);
  assert.deepEqual(keep, { 984: 5 });
  keep = M.setStorageKeep(keep, 984, 0);
  assert.equal(keep, undefined);

  const mr = M.upsertMonsterRule([], { monsterId: 1219, action: "priority", weight: 2.5, minBaseLv: 85, hpAbove: 60, spAbove: 30 });
  assert.deepEqual(mr, [{ monsterId: 1219, action: "priority", weight: 2.5, minBaseLv: 85, hpAbove: 60, spAbove: 30 }]);

  assert.deepEqual(M.moveItem(["a", "b", "c"], 2, 0), ["c", "a", "b"]);

  const cfg = M.ensureDraftShape({ lockMap: "gl_knt02" });
  M.addRotationStop(cfg, "gl_knt02", 12);
  M.addRotationStop(cfg, "gl_cas02", 15);
  assert.equal(cfg.mapRotation.maps.length, 2);

  const exported = M.exportAutoConfigJson(cfg, { name: "測試匯出", job: "sniper" });
  const parsed = M.parseImportedAutoConfigJson(JSON.stringify(exported));
  assert.equal(parsed.name, "測試匯出");
  assert.equal(parsed.config.lockMap, "gl_knt02");
});

test("monster control pill patch, batch presets, and per-map mapOverrides monsterRules", () => {
  let rules = [];
  rules = M.applyMonsterControlPatch(rules, 1219, { action: "priority" });
  assert.equal(rules.length, 1);
  assert.equal(rules[0].action, "priority");

  // Resetting to default ("") with no escape/weight removes the rule cleanly
  rules = M.applyMonsterControlPatch(rules, 1219, { action: "" });
  assert.equal(rules.length, 0);

  // Batch presets
  const mapMons = [
    { id: 1219, name: "深淵騎士", boss: "" },
    { id: 1203, name: "弒神者", boss: "boss" },
    { id: 1272, name: "黑暗之王", boss: "mvp" },
  ];
  rules = M.applyBatchMonsterPreset(rules, mapMons, "mvp_escape");
  assert.equal(rules.length, 2);
  assert.equal(rules.find((r) => r.monsterId === 1272).escape, "sight");
  assert.equal(rules.find((r) => r.monsterId === 1203).action, "defend");

  rules = M.applyBatchMonsterPreset(rules, mapMons, "all_priority");
  assert.equal(rules.length, 3);
  assert.ok(rules.every((r) => r.action === "priority"));

  rules = M.applyBatchMonsterPreset(rules, mapMons, "clear");
  assert.equal(rules.length, 0);

  // Per-map mapOverrides monsterRules read/write + cleanup
  const cfg = M.ensureDraftShape({ lockMap: "gl_knt02", mapOverrides: [] });
  M.setMapOverrideMonsterRules(cfg, "gl_knt02", [{ monsterId: 1219, action: "priority" }]);
  assert.equal(M.getMapOverrideMonsterRules(cfg, "gl_knt02").length, 1);
  M.setMapOverrideMonsterRules(cfg, "gl_knt02", []);
  assert.equal(cfg.mapOverrides.length, 0);
});
