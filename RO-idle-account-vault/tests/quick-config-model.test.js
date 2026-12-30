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

test("recommendSyncMode picks active when using an existing profile (even with >=2 numbered profiles), live otherwise", () => {
  assert.equal(
    M.recommendSyncMode({
      activeProfile: "01",
      profiles: [{ name: "01", config: {} }, { name: "02", config: {} }],
    }),
    "active"
  );
  assert.equal(
    M.recommendSyncMode({
      activeProfile: "練功",
      profiles: [{ name: "01", config: {} }, { name: "02", config: {} }, { name: "練功", config: {} }],
    }),
    "active"
  );
  assert.equal(
    M.recommendSyncMode({
      activeProfile: null,
      profiles: [{ name: "01", config: {} }, { name: "02", config: {} }],
    }),
    "live"
  );
  assert.equal(
    M.recommendSyncMode({
      activeProfile: "不存在的檔",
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

test("lure_mode, assist_only presets, patchMapOverrideLoot, and skill preset removal", () => {
  const mons = [
    { id: 1219, name: "深淵騎士", boss: "" },
    { id: 1268, name: "血腥騎士", boss: "" },
    { id: 1272, name: "黑暗之王", boss: "mvp" },
  ];
  // First mark MVP escape
  let rules = M.applyBatchMonsterPreset([], mons, "mvp_escape");
  // lure_mode sets non-MVP/Boss to lure while keeping MVP escape intact
  rules = M.applyBatchMonsterPreset(rules, mons, "lure_mode");
  assert.equal(rules.find((r) => r.monsterId === 1219).action, "lure");
  assert.equal(rules.find((r) => r.monsterId === 1268).action, "lure");
  assert.equal(rules.find((r) => r.monsterId === 1272).escape, "sight");
  assert.equal(rules.find((r) => r.monsterId === 1272).action, "defend");

  // assist_only sets all to defend
  rules = M.applyBatchMonsterPreset(rules, mons, "assist_only");
  assert.ok(rules.every((r) => r.action === "defend"));

  // Single-map loot override split & cleanup
  const cfg = M.ensureDraftShape({
    lockMap: "gl_knt02",
    mapOverrides: [{ maps: ["gl_knt02", "gl_cas02"], rarePickup: [4147] }],
  });
  M.patchMapOverrideLoot(cfg, "gl_knt02", (e) => {
    e.lootFilter = { mode: "except", items: [909] };
  });
  assert.equal(cfg.mapOverrides.length, 2);
  assert.deepEqual(M.getMapOverrideEntry(cfg, "gl_cas02").maps, ["gl_cas02"]);
  assert.deepEqual(M.getMapOverrideEntry(cfg, "gl_knt02").lootFilter, { mode: "except", items: [909] });
  M.patchMapOverrideLoot(cfg, "gl_knt02", (e) => {
    delete e.lootFilter;
    delete e.rarePickup;
  });
  assert.equal(cfg.mapOverrides.length, 1);
  assert.equal(M.getMapOverrideEntry(cfg, "gl_knt02"), null);

  // Skill templates removed from model; core scope & cond definitions preserved
  assert.equal(M.SKILL_PRESETS, undefined);
  assert.equal(M.buildSkillPresetForCharacter, undefined);
  assert.equal(M.SUPPORT_SCOPE.PR_MAGNIFICAT, "party");
  assert.ok(M.COND_BLOCK_DEFS.some((b) => b.key === "selfHas"));
  assert.ok(M.COND_BLOCK_DEFS.some((b) => b.key === "allyTargetLacks"));
});

test("mapOverrides 12-entry limit returns limit_reached without corrupting sibling maps and removeMapOverrideForMap frees a slot", () => {
  const full = Array.from({ length: 12 }, (_, i) => ({
    maps: i === 0 ? ["map_a", "map_b"] : [`map_${i + 1}`],
    monsterRules: [{ monsterId: 1002 + i, action: "defend" }],
  }));
  const cfg = M.ensureDraftShape({ lockMap: "pay_fild02", mapOverrides: full });

  // Adding a 13th single map must fail safely without mutating length
  const addRes = M.setMapOverrideMonsterRules(cfg, "pay_fild02", [{ monsterId: 1025, action: "lure" }]);
  assert.deepEqual(addRes, { ok: false, reason: "limit_reached" });
  assert.equal(cfg.mapOverrides.length, 12);

  // Splitting a multi-map entry when already at 12/12 must fail safely WITHOUT dropping map_a from entry 0
  const splitRes = M.setMapOverrideMonsterRules(cfg, "map_a", [{ monsterId: 1025, action: "lure" }]);
  assert.deepEqual(splitRes, { ok: false, reason: "limit_reached" });
  assert.deepEqual(cfg.mapOverrides[0].maps, ["map_a", "map_b"]);

  const lootRes = M.patchMapOverrideLoot(cfg, "pay_fild02", (e) => {
    e.rarePickup = [4147];
  });
  assert.deepEqual(lootRes, { ok: false, reason: "limit_reached" });
  assert.equal(cfg.mapOverrides.length, 12);

  // Splitting loot when full must also preserve map_a
  const lootSplitRes = M.patchMapOverrideLoot(cfg, "map_a", (e) => {
    e.rarePickup = [4147];
  });
  assert.deepEqual(lootSplitRes, { ok: false, reason: "limit_reached" });
  assert.deepEqual(cfg.mapOverrides[0].maps, ["map_a", "map_b"]);

  // Release a single-map entry -> frees a slot -> pay_fild02 succeeds
  assert.equal(M.removeMapOverrideForMap(cfg, "map_2"), true);
  assert.equal(cfg.mapOverrides.length, 11);
  const okRes = M.setMapOverrideMonsterRules(cfg, "pay_fild02", [{ monsterId: 1025, action: "lure" }]);
  assert.deepEqual(okRes, { ok: true });
  assert.equal(cfg.mapOverrides.length, 12);
});

test("unified loot manager toggles 5 states with mutual exclusion and rotation rarePickup", () => {
  const cfg = M.ensureDraftShape({
    mapRotation: { enabled: true, maps: [{ mapId: "pay_fild02", minutes: 10 }] },
    autoStorage: { enabled: false, abovePercent: 50, items: [] },
    autoSell: [],
    rarePickup: [],
    lootPriority: { items: [] },
  });
  // Storage & Sell are mutually exclusive
  assert.equal(M.toggleSingleLootAction(cfg, 926, "storage").ok, true);
  assert.equal(M.getLootFlags(cfg).storageSet.has(926), true);
  assert.equal(M.toggleSingleLootAction(cfg, 926, "sell").ok, true);
  assert.equal(M.getLootFlags(cfg).storageSet.has(926), false);
  assert.equal(M.getLootFlags(cfg).sellSet.has(926), true);

  // Skip clears rarePickup & priority
  assert.equal(M.toggleSingleLootAction(cfg, 920, "rarePickup").ok, true);
  assert.equal(M.getLootFlags(cfg).rareSet.has(920), true);
  assert.equal(M.toggleSingleLootAction(cfg, 920, "skip").ok, true);
  assert.equal(M.getLootFlags(cfg).rareSet.has(920), false);
  assert.equal(M.getLootFlags(cfg).isSkipped(920), true);

  // Bulk clear removes all actions
  assert.equal(M.applyBulkLootAction(cfg, [920, 926], "clear").ok, true);
  assert.equal(M.getLootFlags(cfg).sellSet.has(926), false);
  assert.equal(M.getLootFlags(cfg).isSkipped(920), false);

  // applyRotationRarePickupByMap writes mapOverride capped at OVERRIDE_PICK_MAX (50)
  const fakeDrops = Array.from({ length: 60 }, (_, i) => [1000 + i, 6000 - i * 50, 0]);
  const fakeItems = Object.fromEntries(fakeDrops.map(([id]) => [String(id), [`道具${id}`, "material", 10, 1]]));
  const dropCatalog = {
    maps: [["pay_fild02", "斐揚森林 02", [1025]]],
    monsters: { 1025: ["青蛇", 15, 0, 0, "earth", "brute", "medium", fakeDrops] },
    items: fakeItems,
  };
  const rotRes = M.applyRotationRarePickupByMap(cfg, dropCatalog);
  assert.equal(rotRes.ok, true);
  assert.equal(rotRes.mapCount, 1);
  assert.equal(rotRes.truncatedMaps, 1);
  assert.equal(M.getMapOverrideEntry(cfg, "pay_fild02").rarePickup.length, M.OVERRIDE_PICK_MAX);
});

test("unified supply manager merges townBuy/restock, auto-links quivers, and imports potions", () => {
  const cfg = M.ensureDraftShape({
    hpPotion: { enabled: true, belowPercent: 50, items: [547, 504] },
    spPotion: { enabled: true, belowPercent: 25, items: [505] },
    buffPotion: { enabled: true, belowPercent: 0, items: [656] },
    autoBuy: { quivers: [], quiverBelow: 0, potions: [] },
    townBuy: [],
    restock: [],
  });

  // Import potions from Tab 2 recovery settings (smart shop detection: 547/505 -> restock, 504/656 -> townBuy)
  const added = M.importPotionsToSupply(cfg);
  assert.equal(added, 4);
  const merged = M.listMergedSupplyRules(cfg);
  assert.equal(merged.length, 4);
  assert.equal(merged.find((r) => r.itemId === 547).source, "restock");
  assert.equal(merged.find((r) => r.itemId === 504).source, "townBuy");
  assert.equal(merged.find((r) => r.itemId === 505).source, "restock");
  assert.equal(merged.find((r) => r.itemId === 656).qty, 15);
  assert.equal(M.isShopBuyableItem(504), true);
  assert.equal(M.isShopBuyableItem(547), false);

  // Partial update preserves existing source & paired number cleanly
  M.setSupplyRule(cfg, 505, { below: 25 });
  assert.equal(M.listMergedSupplyRules(cfg).find((r) => r.itemId === 505).source, "restock");
  assert.equal(M.listMergedSupplyRules(cfg).find((r) => r.itemId === 505).below, 25);
  assert.equal(M.listMergedSupplyRules(cfg).find((r) => r.itemId === 505).qty, 60);
  M.setSupplyRule(cfg, 505, { qty: 90 });
  assert.equal(M.listMergedSupplyRules(cfg).find((r) => r.itemId === 505).below, 25);
  assert.equal(M.listMergedSupplyRules(cfg).find((r) => r.itemId === 505).qty, 90);

  // Switch 547 to "both" and verify present in both arrays
  M.setSupplyRule(cfg, 547, { source: "both", below: 40, qty: 150 });
  assert.equal(cfg.townBuy.find((x) => x.itemId === 547).qty, 150);
  assert.equal(cfg.restock.find((x) => x.itemId === 547).qty, 150);

  // Adding a quiver (12009 銀箭矢筒) auto-links 1751 (銀箭矢) into autoBuy.quivers
  const qRes = M.setSupplyRule(cfg, 12009, { source: "restock", below: 2, qty: 10 });
  assert.equal(qRes.autoLinkedArrow, 1751);
  assert.equal(cfg.autoBuy.quivers.includes(1751), true);
  assert.ok(cfg.autoBuy.quiverBelow > 0);

  // importInventorySupplies imports common consumables/wings/gems/quivers without duplicating existing rules
  const invAdded = M.importInventorySupplies(cfg, [
    { itemId: 601, qty: 50 }, // Fly Wing -> added
    { itemId: 717, qty: 30 }, // Blue Gem -> added
    { itemId: 504, qty: 80 }, // already configured -> skipped
    { itemId: 909, qty: 99 }, // Jellopy -> ignored
  ]);
  assert.equal(invAdded, 2);
  assert.equal(M.listMergedSupplyRules(cfg).find((r) => r.itemId === 601).source, "townBuy");
  assert.equal(M.listMergedSupplyRules(cfg).find((r) => r.itemId === 717).source, "townBuy");

  // Arrow auto-pack into quiver (townBuy.pack): enables pack, auto-links quiver opening, preserves pack on qty edits, clears on disable
  assert.equal(M.hasArrowQuiver(1752), true);
  assert.equal(M.hasArrowQuiver(504), false);
  const pOn = M.setSupplyRule(cfg, 1752, { source: "townBuy", below: 500, qty: 3000, pack: 500 });
  assert.equal(pOn.pack, 500);
  assert.equal(pOn.autoLinkedArrow, 1752);
  assert.equal(cfg.autoBuy.quivers.includes(1752), true);
  assert.equal(cfg.townBuy.find((x) => x.itemId === 1752).pack, 500);
  assert.equal(M.listMergedSupplyRules(cfg).find((r) => r.itemId === 1752).pack, 500);

  // Editing qty preserves pack; setting pack: 0 works; pack: null disables cleanly
  M.setSupplyRule(cfg, 1752, { qty: 5000 });
  assert.equal(cfg.townBuy.find((x) => x.itemId === 1752).pack, 500);
  M.setSupplyRule(cfg, 1752, { pack: 0 });
  assert.equal(cfg.townBuy.find((x) => x.itemId === 1752).pack, 0);
  M.setSupplyRule(cfg, 1752, { pack: null });
  assert.equal("pack" in cfg.townBuy.find((x) => x.itemId === 1752), false);
});

test("bard/dancer quick conditions, 3s adaptation interrupt, and buildEquipRuleFromWorn", () => {
  assert.equal(M.isSongOrDanceSkill("BD_RICHMANKIM"), true);
  assert.equal(M.isSongOrDanceSkill("AC_DOUBLE"), false);

  const songRule = { skill: "BD_RICHMANKIM", lv: 5, use: "buff", percent: 0 };
  M.toggleSongAllyLackCond(songRule, "allyLacks");
  assert.deepEqual(songRule.cond, { allyLacks: ["BD_RICHMANKIM"] });

  // Switching to allyAnyLacks removes BD_RICHMANKIM from allyLacks (mutually exclusive)
  M.toggleSongAllyLackCond(songRule, "allyAnyLacks");
  assert.deepEqual(songRule.cond, { allyAnyLacks: ["BD_RICHMANKIM"] });

  // Toggling again removes condition cleanly
  M.toggleSongAllyLackCond(songRule, "allyAnyLacks");
  assert.equal(songRule.cond, undefined);

  // upsertSongInterruptRule inserts BD_ADAPTATION at index 0 with performingSec: 3
  const cfg = M.ensureDraftShape({ skills: [songRule] });
  const r1 = M.upsertSongInterruptRule(cfg, 3);
  assert.equal(r1.created, true);
  assert.equal(r1.index, 0);
  assert.deepEqual(cfg.skills[0], {
    skill: "BD_ADAPTATION",
    lv: 1,
    use: "buff",
    percent: 0,
    cond: { performingSec: 3 },
  });
  const r2 = M.upsertSongInterruptRule(cfg, 5);
  assert.equal(r2.created, false);
  assert.equal(cfg.skills[0].cond.performingSec, 5);

  // buildEquipRuleFromWorn keeps only valid UIDs present in inventory
  const wornRule = M.buildEquipRuleFromWorn(
    { weapon: 1001, shield: 9999, ammo: 1002, armor: 1010, headTop: 8888 },
    [{ uid: 1001 }, { uid: 1002 }, { uid: 1010 }]
  );
  assert.deepEqual(wornRule, { weapon: 1001, ammo: 1002, gear: [1010] });
});

test("autoDiscard loot management: global discard, mutual exclusions, warnings, cap, diff clearing, and batch sync", () => {
  const fs = require("node:fs");
  const path = require("node:path");

  // 1. ensureDraftShape omits empty autoDiscard and deduplicates non-empty list
  const emptyCfg = M.ensureDraftShape({ autoDiscard: [] });
  assert.equal("autoDiscard" in emptyCfg, false);

  const base = M.ensureDraftShape({
    autoStorage: { enabled: true, abovePercent: 70, items: [909, 984] },
    autoSell: [914],
    rarePickup: [4147, 909],
    lootPriority: { items: [914] },
    autoDiscard: [935, 935],
  });
  assert.deepEqual(base.autoDiscard, [935]);

  // 2. Setting discard removes item from rarePickup, and lootPriority
  const draft = M.clone(base);
  const d1 = M.toggleSingleLootAction(draft, 909, "discard");
  assert.equal(d1.ok, true);
  assert.equal(d1.active, true);
  assert.equal(M.getLootFlags(draft).discardSet.has(909), true);
  assert.equal(M.getLootFlags(draft).storageSet.has(909), true);
  assert.equal(M.getLootFlags(draft).rareSet.has(909), false);

  const d2 = M.toggleSingleLootAction(draft, 914, "discard");
  assert.equal(d2.ok, true);
  assert.equal(M.getLootFlags(draft).discardSet.has(914), true);
  assert.equal(M.getLootFlags(draft).sellSet.has(914), true);
  assert.equal(M.getLootFlags(draft).prioSet.has(914), false);

  // 3. Storage and sell remain exclusive, independent of discard.
  for (const [id, action] of [[909, "sell"], [914, "storage"]]) {
    assert.equal(M.toggleSingleLootAction(draft, id, action).active, true);
    const flags = M.getLootFlags(M.ensureDraftShape(M.clone(draft)));
    assert.equal(flags.discardSet.has(id), true);
    assert.equal(flags.storageSet.has(id), action === "storage");
    assert.equal(flags.sellSet.has(id), action === "sell");
    assert.equal(M.toggleSingleLootAction(draft, id, "discard").active, false);
    assert.equal(M.getLootFlags(draft)[action + "Set"].has(id), true);
  }

  assert.equal(M.toggleSingleLootAction(draft, 935, "rarePickup").ok, true);
  assert.equal(M.getLootFlags(draft).discardSet.has(935), false);
  assert.equal("autoDiscard" in draft, false);

  // 4. Clearing autoDiscard produces a diff that deletes autoDiscard on mergeConfigChanges
  const diff = M.diffConfigPaths(base, draft);
  assert.ok(diff.changedKeys.includes("autoDiscard"));
  assert.ok(diff.changedSections.includes("items.discard"));
  const mergedLive = M.mergeConfigChanges(base, draft, base);
  assert.equal("autoDiscard" in mergedLive, false);

  // 5. Map-scoped rarePickup preserves global autoDiscard (official atMap exemption behavior)
  const mapCfg = M.ensureDraftShape({ autoDiscard: [909] });
  const mapRes = M.toggleSingleLootAction(mapCfg, 909, "rarePickup", "prt_fild08", new Set([909]));
  assert.equal(mapRes.ok, true);
  assert.deepEqual(mapCfg.autoDiscard, [909]);
  assert.equal(M.getLootFlags(mapCfg, "prt_fild08").rareSet.has(909), true);
  assert.match(mapRes.note, /覆蓋全域丟棄/);

  // 6. Bulk discard caps at GLOBAL_LOOT_MAX (500) and bulk clear removes autoDiscard cleanly
  const capCfg = M.ensureDraftShape({});
  const manyIds = Array.from({ length: 520 }, (_, i) => 10000 + i);
  const capRes = M.applyBulkLootAction(capCfg, manyIds, "discard");
  assert.equal(capRes.ok, true);
  assert.equal(capCfg.autoDiscard.length, M.GLOBAL_LOOT_MAX);
  assert.match(capRes.note, /500/);

  assert.equal(M.applyBulkLootAction(capCfg, capCfg.autoDiscard, "clear").ok, true);
  assert.equal("autoDiscard" in capCfg, false);

  // 7. findDiscardWarnings flags cards and slotted equipment, ignores plain materials/unslotted items
  const dropCatalog = {
    items: {
      909: ["傑勒比結晶", "material", 3, 1],
      1101: ["長劍", "equipment", 50, 50, 3],
      2301: ["棉襯衫", "equipment", 5, 10],
      4001: ["波利卡片", "card", 10, 1],
    },
  };
  assert.deepEqual(M.findDiscardWarnings([909, 1101, 2301, 4001], dropCatalog), [1101, 4001]);

  // 8. Fine-grained batch sync isolates items.discard without overwriting autoSell or rarePickup
  const plan = M.buildBatchSyncPlan(
    { autoDiscard: [909, 914], autoSell: [999], rarePickup: [4001] },
    [{
      charId: "c1",
      charName: "隊友",
      snapshot: {
        config: { autoSell: [501], rarePickup: [4147] },
        profiles: [],
      },
    }],
    ["items.discard"],
    "live"
  );
  assert.deepEqual(plan[0].commands[0].config.autoDiscard, [909, 914]);
  assert.deepEqual(plan[0].commands[0].config.autoSell, [501]);
  assert.deepEqual(plan[0].commands[0].config.rarePickup, [4147]);

  // 9. sidepanel.js sends X-RO-Config-Level: 11 so server accepts/clears autoDiscard
  const sidepanelSrc = fs.readFileSync(path.join(__dirname, "..", "sidepanel.js"), "utf8");
  assert.match(sidepanelSrc, /"x-ro-config-level":\s*"11"/);
});

test("smart delta sync merges only exact additions/removals across characters, presets, and diff labels", () => {
  const base = M.ensureDraftShape({
    autoDiscard: [909, 914],
    autoSell: [915],
    autoStorage: { enabled: true, abovePercent: 70, items: [984, 985], keep: { 984: 2 } },
    townBuy: [{ itemId: 504, below: 20, qty: 100 }],
    monsterRules: [{ monsterId: 1002, action: "attack" }],
    escape: { lowHp: { action: "fly", belowPercent: 25 }, siege: "fly" },
    mapOverrides: [
      { maps: ["gl_knt02"], rarePickup: [4147], monsterRules: [{ monsterId: 1219, action: "priority" }] },
      { maps: ["pay_dun04"], rarePickup: [4128] },
    ],
  });

  const edited = M.clone(base);
  // Add 935, remove 914 from autoDiscard
  edited.autoDiscard = [909, 935];
  // Add 547 to townBuy
  edited.townBuy.push({ itemId: 547, below: 30, qty: 150 });
  // Only tweak escape.lowHp.belowPercent
  edited.escape.lowHp.belowPercent = 40;
  // Only tweak gl_knt02 mapOverride rarePickup (+984)
  M.patchMapOverrideLoot(edited, "gl_knt02", (e) => { e.rarePickup = [4147, 984]; });

  // Target character has its OWN distinct settings in the exact same sections!
  const targetSnap = {
    activeProfile: "01",
    config: {
      autoDiscard: [914, 7001], // has 914 (should be removed) + 7001 (must be preserved!)
      autoSell: [915, 7002],
      autoStorage: { enabled: true, abovePercent: 60, items: [969], keep: { 969: 1 } },
      townBuy: [{ itemId: 1751, below: 200, qty: 1000 }], // archer's silver arrows must stay!
      monsterRules: [{ monsterId: 1086, action: "defend" }],
      escape: { lowHp: { action: "butterfly", belowPercent: 20 }, siege: "none" },
      skills: [{ skill: "AC_DOUBLE", lv: 10, use: "attack", percent: 20 }],
      mapOverrides: [
        { maps: ["gl_knt02"], rarePickup: [4001] },
        { maps: ["gef_dun02"], rarePickup: [4142] }, // target's own other map override must stay!
      ],
    },
    profiles: [
      { name: "01", config: { autoDiscard: [7001], escape: { lowHp: { action: "butterfly", belowPercent: 20 }, siege: "none" } } },
    ],
  };

  const plans = M.buildDeltaBatchSyncPlan(
    base,
    edited,
    [{ charId: "c2", charName: "神射手", snapshot: targetSnap }],
    "active"
  );
  assert.equal(plans.length, 1);
  assert.equal(plans[0].skippedReason, "");
  assert.equal(plans[0].commands.length, 2); // updateConfig + profileSave "01"

  const nextLive = plans[0].commands[0].config;
  // autoDiscard: removed 914, added 935, preserved target's 7001
  assert.deepEqual(nextLive.autoDiscard, [7001, 935]);
  // townBuy: added 547, preserved target's silver arrows 1751
  assert.deepEqual(nextLive.townBuy.map((r) => r.itemId), [1751, 547]);
  // escape: updated belowPercent to 40, preserved target's butterfly & siege "none"
  assert.equal(nextLive.escape.lowHp.belowPercent, 40);
  assert.equal(nextLive.escape.lowHp.action, "butterfly");
  assert.equal(nextLive.escape.siege, "none");
  // skills untouched
  assert.equal(nextLive.skills[0].skill, "AC_DOUBLE");
  // mapOverrides: gl_knt02 gained 984 while preserving 4001; gef_dun02 untouched; pay_dun04 NOT copied!
  assert.deepEqual(M.getMapOverrideEntry(nextLive, "gl_knt02").rarePickup, [4001, 984]);
  assert.deepEqual(M.getMapOverrideEntry(nextLive, "gef_dun02").rarePickup, [4142]);
  assert.equal(M.getMapOverrideEntry(nextLive, "pay_dun04"), null);

  // Profile "01" also got the delta!
  const nextProf = plans[0].commands[1].config;
  assert.deepEqual(nextProf.autoDiscard, [7001, 935]);
  assert.equal(nextProf.escape.lowHp.belowPercent, 40);

  // describeConfigDiff generates readable Chinese labels
  const labels = M.describeConfigDiff(base, edited, {
    mapLabel: (mid) => (mid === "gl_knt02" ? "古城騎士團 2樓" : mid),
  });
  assert.ok(labels.some((s) => s.includes("丟棄清單") && s.includes("+1") && s.includes("-1")));
  assert.ok(labels.some((s) => s.includes("商店補貨") && s.includes("+1")));
  assert.ok(labels.some((s) => s.includes("逃生設定")));
  assert.ok(labels.some((s) => s.includes("單圖覆寫") && s.includes("古城騎士團 2樓")));

  // SYNC_PRESETS & current_tab resolve accurately
  const itemsTabSecs = M.getSyncPresetSections("current_tab", "items");
  assert.ok(itemsTabSecs.includes("items.discard"));
  assert.ok(itemsTabSecs.includes("items.loot"));
  assert.ok(itemsTabSecs.includes("items.storage"));
  const sharedAll = M.getSyncPresetSections("shared_all", "map");
  assert.ok(sharedAll.includes("items.discard"));
  assert.equal(sharedAll.includes("skills"), false);
  assert.equal(sharedAll.includes("equip"), false);
  assert.equal(sharedAll.includes("stats"), false);
});

test("collectAllConfiguredLootIds and summarizeItemLootRules list global and all per-map override rules", () => {
  const cfg = M.ensureDraftShape({
    rarePickup: [4147],
    autoDiscard: [909],
    autoStorage: { enabled: true, abovePercent: 70, items: [984], keep: { 984: 2 } },
    autoSell: [914],
    lootFilter: { mode: "except", items: [915] },
    mapOverrides: [
      { maps: ["gl_knt02"], rarePickup: [984], lootPriority: { items: [909] } },
      { maps: ["pay_dun04", "gef_dun02"], lootFilter: { mode: "except", items: [984] } },
      { maps: ["prt_fild08"], lootFilter: { mode: "only", items: [4001] } },
    ],
  });

  // collectAllConfiguredLootIds gathers global AND all mapOverrides items
  const allIds = M.collectAllConfiguredLootIds(cfg);
  for (const id of [4147, 909, 984, 914, 915, 4001]) {
    assert.ok(allIds.includes(id), `expected ${id} in configured loot IDs`);
  }

  const dropCatalog = {
    maps: [
      ["prt_fild08", "普隆德拉南門", [1002]],
    ],
    monsters: {
      1002: ["波利", 1, 0, 0, "water", "plant", "medium", [[909, 7000, 0], [4001, 1, 1]]],
    },
    items: {
      909: ["傑勒比結晶", "material", 3, 1],
      4001: ["波利卡片", "card", 10, 1],
    },
  };
  const mapLabel = (id) => ({ gl_knt02: "古城騎士團 2樓", pay_dun04: "斐揚洞穴 4樓", gef_dun02: "吉芬地下城 2樓", prt_fild08: "普隆德拉南門" }[id] || id);

  // Item 984: global 存倉(留2) + gl_knt02 必撿 + pay_dun04/gef_dun02 不撿 (NOT spammed by prt_fild08 only-mode since prt_fild08 doesn't drop 984)
  const s984 = M.summarizeItemLootRules(cfg, 984, { mapLabel, dropCatalog });
  assert.equal(s984.hasAny, true);
  assert.deepEqual(s984.global.labels, ["存倉(留2)"]);
  assert.equal(s984.mapOverrides.length, 3);
  assert.deepEqual(s984.mapOverrides[0], {
    mapId: "gl_knt02",
    mapName: "古城騎士團 2樓",
    rarePickup: true,
    priority: false,
    onlyPick: false,
    skip: false,
    labels: ["必撿"],
  });
  assert.equal(s984.mapOverrides[1].mapName, "斐揚洞穴 4樓");
  assert.deepEqual(s984.mapOverrides[1].labels, ["不撿"]);
  assert.equal(s984.mapOverrides[2].mapName, "吉芬地下城 2樓");
  assert.deepEqual(s984.mapOverrides[2].labels, ["不撿"]);

  // Item 909: global 丟棄 + gl_knt02 優先 + prt_fild08 不撿(只撿模式) because prt_fild08 drops 909
  const s909 = M.summarizeItemLootRules(cfg, 909, { mapLabel, dropCatalog });
  assert.deepEqual(s909.global.labels, ["丟棄"]);
  assert.equal(s909.mapOverrides.length, 2);
  assert.deepEqual(s909.mapOverrides[0].labels, ["優先"]);
  assert.equal(s909.mapOverrides[1].mapId, "prt_fild08");
  assert.deepEqual(s909.mapOverrides[1].labels, ["不撿(只撿模式)"]);

  // Item 4001: prt_fild08 只撿
  const s4001 = M.summarizeItemLootRules(cfg, 4001, { mapLabel, dropCatalog });
  assert.equal(s4001.global.labels.length, 0);
  assert.equal(s4001.mapOverrides.length, 1);
  assert.deepEqual(s4001.mapOverrides[0].labels, ["只撿"]);

  // Unconfigured item returns hasAny: false
  const sNone = M.summarizeItemLootRules(cfg, 99999, { mapLabel, dropCatalog });
  assert.equal(sNone.hasAny, false);
  assert.deepEqual(sNone.global.labels, []);
  assert.deepEqual(sNone.mapOverrides, []);
});

test("live world stage detection and open-map filtering match playpq contentSwitches", () => {
  M.setWorldMeta({
    stages: [
      { stage: 1, ep: "EP 1.0", title: "基礎大陸", mapsPattern: "^(prontera|prt_|izlude|iz_)" },
      { stage: 2, ep: "EP 1.5", title: "古城", mapsPattern: "^(glast_|gl_)" },
      { stage: 5, ep: "EP 4.0", title: "公會密穴", mapsPattern: "^gld_dun" },
      { stage: 6, ep: "EP 5.0", title: "朱諾", mapsPattern: "^mag_dun" },
      { stage: 7, ep: "EP 6.0", title: "天津町、崑崙", mapsPattern: "^(ama_|gon_)" },
      { stage: 8, ep: "EP 8.0", title: "汶巴拉", mapsPattern: "^um_" },
      { stage: 9, ep: "EP 8.5", title: "龍之城", mapsPattern: "^lou_" },
      { stage: 11, ep: "EP 10.2", title: "里希塔樂鎮", mapsPattern: "^lhz_" },
      { stage: 12, ep: "EP 10.3", title: "深淵湖水", mapsPattern: "^abyss_" },
      { stage: 16, ep: "EP 11.3", title: "無名島", mapsPattern: "^abbey" },
    ],
    regionRules: [
      ["天津町", "^ama_", M.hashMaskRegion("天津町")],
      ["崑崙", "^gon_", M.hashMaskRegion("崑崙")],
    ],
  });
  const sampleBundle = `function p(){let e=typeof process<"u"?process.env:void 0;return e?.VITEST?e.RO_CONTENT_STAGE?Number(e.RO_CONTENT_STAGE):null:7}var m={stage:p(),jobs22:!0,rebirth:!0,transJobs:!0,watchMode:!0,mapRegions:{依斯魯得島:!0,公會地下密穴:!0,天津町:!0,崑崙:!1,無名島:!0}}`;
  const sw = M.parseWorldSwitchesFromBundle(sampleBundle);
  assert.equal(sw.stage, 7);
  assert.equal(sw.mapRegions["天津町"], true);
  assert.equal(sw.mapRegions["崑崙"], false);

  // Stage 1~7 open (except 崑崙 disabled in mapRegions)
  assert.equal(M.isMapOpenInWorld("gl_knt02", sw), true);
  assert.equal(M.isMapOpenInWorld("gld_dun01", sw), true);
  assert.equal(M.isMapOpenInWorld("mag_dun02", sw), true);
  assert.equal(M.isMapOpenInWorld("ama_dun03", sw), true);
  assert.equal(M.isMapOpenInWorld("gon_dun01", sw), false); // disabled via mapRegions

  // Stage 8+ closed at stage 7
  assert.equal(M.isMapOpenInWorld("um_fild01", sw), false); // stage 8
  assert.equal(M.isMapOpenInWorld("lou_dun01", sw), false); // stage 9
  assert.equal(M.isMapOpenInWorld("lhz_dun02", sw), false); // stage 11
  assert.equal(M.isMapOpenInWorld("abyss_03", sw), false); // stage 12
  assert.equal(M.isMapOpenInWorld("abbey01", sw), false); // stage 16

  // Stage 8 opens Umbala/Niflheim, stage null opens everything
  assert.equal(M.isMapOpenInWorld("um_fild01", { stage: 8, mapRegions: {} }), true);
  assert.equal(M.isMapOpenInWorld("abbey01", { stage: null, mapRegions: {} }), true);
  assert.match(M.getStageLabel(7), /天津町/);
  assert.equal(M.getStageLabel(null), "全階段開放");

  // Unpatched masked title falls back to EP without leaking place names
  M.setWorldMeta({
    stages: [{ stage: 7, ep: "EP 6.0", title: "", mapsPattern: "^(ama_|gon_)" }],
    regionRules: [[M.hashMaskRegion("崑崙"), "^gon_", M.hashMaskRegion("崑崙")]],
  });
  assert.equal(M.getStageLabel(7), "階段 7（EP 6.0）");
  assert.equal(M.isMapOpenInWorld("gon_dun01", sw), false);
});

test("quick stat allocation parses /str 99 commands, calculates official costs, handles shortfall & batch chunking", () => {
  // Official Pre-Renewal cost: 1->10 costs 2, 11->20 costs 3, ..., 91->98 costs 11
  assert.equal(M.statRaiseCost(1), 2);
  assert.equal(M.statRaiseCost(10), 2);
  assert.equal(M.statRaiseCost(11), 3);
  assert.equal(M.statRaiseCost(98), 11);

  // Command parsing: single, multi, with/without slash, uppercase, invalid
  assert.deepEqual(M.parseStatCommandText("/str 99"), { ok: true, targets: { str: 99 }, error: "" });
  assert.deepEqual(M.parseStatCommandText("STR 80 /agi 90 dex 50"), { ok: true, targets: { str: 80, agi: 90, dex: 50 }, error: "" });
  assert.equal(M.parseStatCommandText("/str 120").targets.str, 99); // capped at 99
  assert.equal(M.parseStatCommandText("/foo 99").ok, false);
  assert.equal(M.parseStatCommandText("/str").ok, false);
  assert.equal(M.parseStatCommandText("/str 1").ok, false);

  // Full allocation: STR 1 -> 99 costs 10*2 + 10*3 + ... + 10*10 + 8*11 = 628? Let's verify exact sum:
  // 1..10 (10 times * 2 = 20), 11..20 (30), 21..30 (40), 31..40 (50), 41..50 (60), 51..60 (70), 61..70 (80), 71..80 (90), 81..90 (100), 91..98 (8 * 11 = 88) => total = 628
  const baseStats = { str: 1, agi: 1, vit: 1, int: 1, dex: 1, luk: 1 };
  const full = M.planStatAllocation(baseStats, 1000, { str: 99 });
  assert.equal(full.ok, true);
  assert.equal(full.spent, 628);
  assert.equal(full.remaining, 372);
  assert.equal(full.shortfall, 0);
  assert.deepEqual(full.commands, [{ type: "allocateStats", stats: { str: 98 } }]);

  // Partial allocation when points insufficient: raises as far as possible and reports shortfall
  const partial = M.planStatAllocation(baseStats, 25, { str: 99 });
  assert.equal(partial.ok, true);
  // 1->11 takes 20 pts, 11->12 takes 3 pts (total 23 pts, 2 pts left, next costs 3)
  assert.equal(partial.plan.str, 11);
  assert.equal(partial.spent, 23);
  assert.equal(partial.remaining, 2);
  assert.equal(partial.shortfall, 628 - 23);
  assert.match(partial.summary, /STR 1→12/);

  // Batch chunking when total added > 300 (e.g. 4 stats to 99 = 392 points -> 2 commands <= 300 each)
  const huge = M.planStatAllocation(baseStats, 5000, { str: 99, agi: 99, vit: 99, dex: 99 });
  assert.equal(huge.ok, true);
  assert.equal(huge.totalAdded, 392);
  assert.equal(huge.commands.length, 2);
  const sumBatch = (cmd) => Object.values(cmd.stats).reduce((a, b) => a + b, 0);
  assert.equal(sumBatch(huge.commands[0]), 300);
  assert.equal(sumBatch(huge.commands[1]), 92);
});

test("monster shortcuts keep boss and normal escape rules independent", () => {
  const monsters = [{id:1}, {id:2,boss:"mvp"}, {id:3,kind:"boss"}, {id:4}];
  const base = [
    {monsterId:1, action:"priority", weight:2, hpAbove:60, escape:"sight"},
    {monsterId:2, action:"lure", escape:"attacked"},
    {monsterId:3, action:"priority", escape:"sight"},
    {monsterId:5, action:"attack", escape:"sight"},
  ];
  const after = M.applyBatchMonsterPreset(base, monsters, "normal_after_target");
  assert.deepEqual(after[0], {...base[0], escape:"afterTarget"});
  assert.deepEqual(after.slice(1,4), base.slice(1));
  assert.equal(after[4].escape, "afterTarget");
  const sight = M.applyBatchMonsterPreset(base, monsters.slice(1), "all_sight");
  assert.deepEqual(sight.slice(0,4), [base[0], {...base[1], escape:"sight"}, base[2], base[3]]);
  assert.equal(sight[4].escape, "sight");
  const noEscape = M.applyBatchMonsterPreset(base, monsters, "no_escape");
  assert.equal(noEscape.length, 4);
  assert.deepEqual(noEscape[0], {monsterId:1, action:"priority", weight:2, hpAbove:60});
  assert.deepEqual(noEscape[3], base[3]);
  const bosses = M.applyBatchMonsterPreset(base, monsters, "mvp_skip");
  assert.deepEqual(bosses[0], base[0]);
  assert.ok(bosses.slice(1,3).every(r => r.action === "defend" && !r.escape));
  const skip = M.applyBatchMonsterPreset(base, monsters, "skip_all");
  assert.ok(skip.filter(r => r.monsterId !== 5).every(r => r.action === "defend" && !r.escape));
  assert.equal(base[0].escape, "sight");
});

test("clearConfigSections, summarizeClearSections, and buildBatchClearPlan reset only chosen sections safely", () => {
  const rich = M.ensureDraftShape({
    lockMap: "gl_knt02",
    mapRotation: { enabled: true, maps: [{ mapId: "gl_knt02", minutes: 10 }] },
    monsterRules: [{ monsterId: 1219, action: "priority" }],
    mapOverrides: [{ maps: ["gl_knt02"], rarePickup: [4142] }],
    autoDiscard: [909, 914],
    autoSell: [915],
    autoStorage: { enabled: true, abovePercent: 70, onReturn: true, items: [984], keep: { 984: 2 } },
    skills: [{ skill: "KN_BOWLINGBASH", lv: 10, use: "attack", percent: 15 }],
    equipRules: [{ monsterIds: [1219], items: [1101] }],
    macros: [{ name: "M1", steps: [] }],
  });

  const summary = M.summarizeClearSections(rich);
  assert.equal(summary["map.lock"].hasContent, true);
  assert.equal(summary["map.lock"].badge, "gl_knt02");
  assert.equal(summary["map.overrides"].badge, "1張");
  assert.equal(summary["items.discard"].badge, "2項");
  assert.equal(summary["skills"].badge, "1招");
  assert.equal(summary["stats"].hasContent, false);

  // Clearing only items.discard and map.overrides leaves skills, autoSell, monsterRules, lockMap intact
  const cleared = M.clearConfigSections(rich, ["items.discard", "map.overrides"]);
  assert.equal("autoDiscard" in cleared, false);
  assert.deepEqual(cleared.mapOverrides, []);
  assert.equal(cleared.lockMap, "gl_knt02");
  assert.deepEqual(cleared.autoSell, [915]);
  assert.equal(cleared.monsterRules.length, 1);
  assert.equal(cleared.skills.length, 1);

  // Batch clear: even when live is ALREADY empty for autoDiscard, numeric profile "02" still gets cleared while preserving its lockMap
  const snap = {
    activeProfile: "01",
    config: M.ensureDraftShape({ lockMap: "prt_fild08", autoSell: [915] }),
    profiles: [
      { name: "01", config: { lockMap: "prt_fild08", autoSell: [915] } },
      { name: "02", config: { lockMap: "gl_knt02", autoDiscard: [909, 914], autoSell: [915] } },
    ],
  };
  const plans = M.buildBatchClearPlan(
    [{ charId: "c1", charName: "騎士", snapshot: snap }],
    ["items.discard"],
    "numeric"
  );
  assert.equal(plans.length, 1);
  assert.equal(plans[0].skippedReason, "");
  assert.equal(plans[0].commands.length, 1);
  assert.equal(plans[0].commands[0].type, "profileSave");
  assert.equal(plans[0].commands[0].name, "02");
  assert.equal("autoDiscard" in plans[0].commands[0].config, false);
  assert.equal(plans[0].commands[0].config.lockMap, "gl_knt02");
  assert.deepEqual(plans[0].commands[0].config.autoSell, [915]);
});

test("pet supply detects food and selects a supported source without duplicating rules", () => {
  assert.equal(M.petSupply(null), null);
  assert.equal(M.petSupply(999999), null);
  const catalogs = {
    monsterById: new Map([[1208, "Mob1208"], [1002, "Mob1002"]]),
    itemById: new Map([[7824, { name: "Food7824" }], [531, { name: "Food531" }]]),
  };
  const wanderer = M.petSupply("1208", catalogs);
  assert.equal(wanderer.name, "Mob1208");
  assert.equal(wanderer.label, "Food7824");
  assert.equal(wanderer.id, 7824);
  assert.equal(wanderer.source, "townBuy");
  const poring = M.petSupply(1002);
  assert.equal(poring.name, "#1002");
  assert.equal(poring.label, "#531");
  assert.equal(poring.id, 531);
  assert.equal(poring.source, "restock");
  const cfg = M.ensureDraftShape({});
  M.setSupplyRule(cfg, wanderer.id, wanderer);
  M.setSupplyRule(cfg, wanderer.id, {source: "both"});
  const rules = M.listMergedSupplyRules(cfg);
  assert.equal(rules.length, 1);
  assert.equal(rules[0].below, 5);
  assert.equal(rules[0].qty, 30);
  assert.equal(rules[0].source, "both");
});

test("listConfiguredMapOverrides, clearMapOverrideSection, and clearAllMapOverrideSections work cleanly", () => {
  const cfg = M.ensureDraftShape({
    mapOverrides: [
      { maps: ["gl_knt02"], monsterRules: [{ monsterId: 1219, action: "priority" }], rarePickup: [4142] },
      { maps: ["pay_dun04", "gef_dun02"], monsterRules: [{ monsterId: 1150, escape: "sight" }] },
      { maps: ["prt_fild08"], lootFilter: { mode: "except", items: [909, 914] } },
    ],
  });

  const listed = M.listConfiguredMapOverrides(cfg);
  assert.deepEqual(listed.map((x) => x.mapId), ["gl_knt02", "pay_dun04", "gef_dun02", "prt_fild08"]);
  assert.equal(listed[0].hasMonsters, true);
  assert.equal(listed[0].hasLoot, true);
  assert.equal(listed[3].hasMonsters, false);
  assert.equal(listed[3].lootCount, 2);

  // Clear monsters on gl_knt02 -> preserves its rarePickup
  assert.equal(M.clearMapOverrideSection(cfg, "gl_knt02", "monsters").ok, true);
  assert.equal(M.getMapOverrideMonsterRules(cfg, "gl_knt02").length, 0);
  assert.deepEqual(M.getMapOverrideEntry(cfg, "gl_knt02").rarePickup, [4142]);

  // Clear monsters on pay_dun04 (grouped with gef_dun02) -> removes pay_dun04 only, keeps gef_dun02
  assert.equal(M.clearMapOverrideSection(cfg, "pay_dun04", "monsters").ok, true);
  assert.equal(M.getMapOverrideEntry(cfg, "pay_dun04"), null);
  assert.equal(M.getMapOverrideMonsterRules(cfg, "gef_dun02").length, 1);

  // Clear all loot overrides -> removes gl_knt02 & prt_fild08 completely, preserves gef_dun02 monsterRules
  const clearedLoot = M.clearAllMapOverrideSections(cfg, "loot");
  assert.equal(clearedLoot, 2);
  assert.deepEqual(M.listConfiguredMapOverrides(cfg).map((x) => x.mapId), ["gef_dun02"]);
});

test("cross-account sync clipboard supports both delta and sections modes across accounts", () => {
  const baseA = M.ensureDraftShape({
    autoDiscard: [909],
    autoSell: [915],
    skills: [{ skill: "KN_BOWLINGBASH", lv: 10, use: "attack", percent: 15 }],
  });
  const editedA = M.ensureDraftShape({
    autoDiscard: [909, 935],
    autoSell: [915],
    skills: [{ skill: "KN_BOWLINGBASH", lv: 10, use: "attack", percent: 15 }],
  });

  // 1. Delta clipboard remembered from Account A
  const deltaClip = M.buildSyncClipboardPayload({
    mode: "delta",
    sourceAccountId: "acctA",
    sourceAccountName: "帳號A",
    sourceCharName: "騎士A",
    baseConfig: baseA,
    editedConfig: editedA,
  });
  assert.ok(deltaClip);
  assert.equal(deltaClip.mode, "delta");
  assert.ok(deltaClip.changeBadges.some((b) => b.includes("丟棄清單")));

  // Switch to Account B (different character, own discard 7001 and own skills)
  const snapB = {
    activeProfile: "01",
    config: M.ensureDraftShape({
      lockMap: "pay_dun04",
      autoDiscard: [7001],
      skills: [{ skill: "AC_DOUBLE", lv: 10, use: "attack", percent: 10 }],
    }),
    profiles: [{ name: "01", config: { lockMap: "pay_dun04", autoDiscard: [7001] } }],
  };
  const deltaPlans = M.buildClipboardApplyPlan(
    deltaClip,
    [{ charId: "b1", charName: "弓手B", snapshot: snapB }],
    "active"
  );
  assert.equal(deltaPlans.length, 1);
  assert.equal(deltaPlans[0].skippedReason, "");
  assert.deepEqual(deltaPlans[0].commands[0].config.autoDiscard, [7001, 935]);
  assert.equal(deltaPlans[0].commands[0].config.skills[0].skill, "AC_DOUBLE");
  assert.deepEqual(deltaPlans[0].commands[1].config.autoDiscard, [7001, 935]);

  // 2. Sections clipboard only stores chosen section keys and preserves target's other sections
  const secClip = M.buildSyncClipboardPayload({
    mode: "sections",
    sourceAccountId: "acctA",
    sourceAccountName: "帳號A",
    sourceCharName: "騎士A",
    label: "回城賣出",
    sectionIds: ["items.sell"],
    sourceConfig: editedA,
  });
  assert.ok(secClip);
  assert.deepEqual(Object.keys(secClip.sourceConfig), ["autoSell"]);
  const secPlans = M.buildClipboardApplyPlan(
    secClip,
    [{ charId: "b1", charName: "弓手B", snapshot: snapB }],
    "live"
  );
  assert.deepEqual(secPlans[0].commands[0].config.autoSell, [915]);
  assert.deepEqual(secPlans[0].commands[0].config.autoDiscard, [7001]);
  assert.equal(secPlans[0].commands[0].config.lockMap, "pay_dun04");
});

test("editing a saved profile preserves its own fields and leaves live config untouched", () => {
  const snapshot = { config: { lockMap: "live", lureCount: 3 }, activeProfile: "01",
    profiles: [{ name: "02", config: { lockMap: "saved", lureCount: 5, macros: [{ name: "handoff" }] } }] };
  const original = structuredClone(snapshot);
  const base = M.ensureDraftShape(snapshot.profiles[0].config);
  const draft = M.clone(base);
  draft.lureCount = 7;
  const cmd = M.profileDraftCommand(snapshot, "02", base, draft);
  assert.deepEqual(cmd, { type: "profileSave", name: "02",
    config: { lockMap: "saved", lureCount: 7, macros: [{ name: "handoff" }] } });
  assert.deepEqual(snapshot, original);
  assert.throws(() => M.profileDraftCommand(snapshot, "missing", base, draft));
});

test("map override edits default to active profile even on a numbered route", () => {
  const cfg = id => ({mapOverrides: [{ maps: ["same"], rarePickup: [id] }]});
  const snapshot = { activeProfile: "01", config: cfg(501),
    profiles: [{ name: "01", config: cfg(501) }, { name: "02", config: cfg(502) }] };
  const diff = M.diffConfigPaths(cfg(501), cfg(503));
  const syncMode = M.recommendSyncMode(snapshot, diff);
  const plan = M.buildSaveCommands(snapshot, cfg(501), cfg(503), {syncMode});
  assert.deepEqual(plan.syncedProfiles, ["01"]);
  assert.deepEqual(plan.commands[1].config, cfg(503));
  assert.equal(M.recommendSyncMode({...snapshot, activeProfile: null}, diff), "live");
  assert.deepEqual(M.profileDraftCommand(snapshot, "01", cfg(501), cfg(503)).config, cfg(503));
  assert.deepEqual(snapshot.profiles[1].config, cfg(502));
});

test("named sync updates only the chosen file for each character, including clipboard", () => {
  const entries = ["01", "custom", "missing"].map((profileName, i) => ({
    charId: String(i), profileName,
    snapshot: { config: { lockMap: "live" }, activeProfile: "other",
      profiles: ["01", "custom", "other"].map(name => ({ name, config: { lockMap: "old", keep: name } })) },
  }));
  const original = structuredClone(entries);
  const baseConfig = { lockMap: "old" }, editedConfig = { lockMap: "new" };
  const clip = M.buildSyncClipboardPayload({ mode: "delta", baseConfig, editedConfig });
  for (const plans of [
    M.buildDeltaBatchSyncPlan(baseConfig, editedConfig, entries, "named"),
    M.buildBatchSyncPlan(editedConfig, entries, ["map.lock"], "named"),
    M.buildClipboardApplyPlan(clip, entries, "named"),
  ]) {
    for (const [i, name] of ["01", "custom"].entries()) {
      assert.deepEqual(plans[i].commands, [{ type: "profileSave", name, config: { lockMap: "new", keep: name } }]);
    }
    assert.deepEqual(plans[2].commands, []);
    assert.ok(plans[2].skippedReason);
  }
  assert.deepEqual(entries, original);
});
