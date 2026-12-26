const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../quick-config-model.js");
require("../lib.js");
const AccountVault = globalThis.AccountVault;

test("sanitizeMapOverrideEntry & summarizeMapOverrideEntry clean fields and format concise tags", () => {
  const clean = M.sanitizeMapOverrideEntry({
    maps: ["gl_knt02", "gl_knt02", "BAD MAP!"],
    lootFilter: { mode: "only", items: [4147, "984", -1], skipRare: true },
    lootPriority: { rare: true, items: [984, 985] },
    rarePickup: [4147],
    monsterRules: [
      { monsterId: 1219, action: "priority", escape: "afterTarget", weight: 2.5 },
      { monsterId: 1219, action: "attack" }, // duplicate monsterId ignored
      { monsterId: 1275, action: "invalid_action" }, // invalid action ignored
    ],
  });
  assert.deepEqual(clean.maps, ["gl_knt02"]);
  assert.deepEqual(clean.lootFilter, { mode: "only", items: [4147, 984], skipRare: true });
  assert.deepEqual(clean.lootPriority, { rare: true, items: [984, 985] });
  assert.deepEqual(clean.rarePickup, [4147]);
  assert.deepEqual(clean.monsterRules, [{ monsterId: 1219, action: "priority", escape: "afterTarget", weight: 2.5 }]);

  const sum = M.summarizeMapOverrideEntry(clean, (id) => (id === "gl_knt02" ? "騎士團 2F" : id));
  assert.deepEqual(sum.mapNames, ["騎士團 2F"]);
  assert.equal(sum.monsterCount, 1);
  assert.equal(sum.hasMonsters, true);
  assert.equal(sum.hasLoot, true);
  assert.deepEqual(sum.tags, ["怪1", "必撿1", "優先2+稀", "只撿2"]);

  // Empty override rejected by default
  assert.equal(M.sanitizeMapOverrideEntry({ maps: ["gl_knt02"] }), null);
});

test("upsertMapOverrideStash dedupes untagged same-map entries and preserves distinct custom-labeled variants", () => {
  const entryA = { maps: ["gl_knt02"], rarePickup: [4147] };
  const entryA2 = { maps: ["gl_knt02"], rarePickup: [4147, 984] };
  const entryATagged = { maps: ["gl_knt02"], monsterRules: [{ monsterId: 1219, action: "lure" }] };

  const r1 = M.upsertMapOverrideStash([], entryA, { label: "騎士團 2F", charName: "騎士A", now: 1000 });
  assert.equal(r1.ok, true);
  assert.equal(r1.updated, false);
  assert.equal(r1.list.length, 1);

  // Updating untagged same-map replaces in place instead of creating duplicates
  const r2 = M.upsertMapOverrideStash(r1.list, entryA2, { label: "騎士團 2F", now: 2000 });
  assert.equal(r2.ok, true);
  assert.equal(r2.updated, true);
  assert.equal(r2.list.length, 1);
  assert.deepEqual(r2.list[0].entry.rarePickup, [4147, 984]);

  // Custom-labeled variant for the SAME map stays separate
  const r3 = M.upsertMapOverrideStash(r2.list, entryATagged, { label: "騎士團 2F", customLabel: "引怪版", now: 3000 });
  assert.equal(r3.ok, true);
  assert.equal(r3.updated, false);
  assert.equal(r3.list.length, 2);
  assert.equal(r3.list[0].customLabel, "引怪版");

  // Rename and remove
  const renamed = M.renameMapOverrideStash(r3.list, r3.item.id, "練功引怪版");
  assert.equal(renamed.ok, true);
  assert.equal(renamed.list[0].customLabel, "練功引怪版");

  const removed = M.removeFromMapOverrideStash(renamed.list, r3.item.id);
  assert.equal(removed.ok, true);
  assert.equal(removed.list.length, 1);
});

test("stashAndReleaseMapOverride & stashAllMapOverrides free slots and snapshot all active entries", () => {
  const cfg = {
    mapOverrides: [
      { maps: ["gl_knt02"], rarePickup: [4147] },
      { maps: ["orcsdun02"], monsterRules: [{ monsterId: 1153, action: "priority" }] },
    ],
  };

  const allRes = M.stashAllMapOverrides(cfg, [], { charName: "A", now: 5000 });
  assert.equal(allRes.ok, true);
  assert.equal(allRes.count, 2);
  assert.equal(allRes.list.length, 2);
  assert.equal(cfg.mapOverrides.length, 2); // backup does not delete

  const relRes = M.stashAndReleaseMapOverride(cfg, "gl_knt02", allRes.list, { label: "騎士團 2F", now: 6000 });
  assert.equal(relRes.ok, true);
  assert.equal(cfg.mapOverrides.length, 1);
  assert.equal(cfg.mapOverrides[0].maps[0], "orcsdun02");
  assert.equal(relRes.list.length, 2); // updated existing gl_knt02 in place
});

test("applyStashedMapOverride handles direct load, in-place same-map replace at 12/12, cap guard, and zero-loss swap", () => {
  const makeFullCfg = () => ({
    mapOverrides: Array.from({ length: 12 }, (_, i) => ({
      maps: [`map_${i + 1}`],
      rarePickup: [900 + i],
    })),
  });

  // 1. Direct load when < 12
  const sparseCfg = { mapOverrides: [{ maps: ["map_1"], rarePickup: [900] }] };
  const direct = M.applyStashedMapOverride(sparseCfg, {
    entry: { maps: ["gl_knt02"], rarePickup: [4147] },
  });
  assert.equal(direct.ok, true);
  assert.equal(direct.displacedEntry, null);
  assert.equal(sparseCfg.mapOverrides.length, 2);

  // 2. Replace same map in-place EVEN when at 12/12
  const fullCfg1 = makeFullCfg();
  const sameMapRes = M.applyStashedMapOverride(fullCfg1, {
    entry: { maps: ["map_3"], rarePickup: [4147, 984] },
  });
  assert.equal(sameMapRes.ok, true);
  assert.equal(sameMapRes.replacedSameMap, true);
  assert.equal(sameMapRes.displacedEntry, null);
  assert.equal(fullCfg1.mapOverrides.length, 12);
  assert.deepEqual(M.getMapOverrideEntry(fullCfg1, "map_3").rarePickup, [4147, 984]);

  // 3. Reject without mutating when at 12/12 and new map has no swap target
  const fullCfg2 = makeFullCfg();
  const blocked = M.applyStashedMapOverride(fullCfg2, {
    entry: { maps: ["new_map"], rarePickup: [4147] },
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "limit_reached");
  assert.equal(fullCfg2.mapOverrides.length, 12);
  assert.equal(M.getMapOverrideEntry(fullCfg2, "new_map"), null);

  // 4. Swap out an occupied entry at 12/12 and return displacedEntry for auto-stashing
  const swapped = M.applyStashedMapOverride(fullCfg2, {
    entry: { maps: ["new_map"], rarePickup: [4147] },
  }, { swapOutIndex: 1 });
  assert.equal(swapped.ok, true);
  assert.equal(fullCfg2.mapOverrides.length, 12);
  assert.deepEqual(swapped.displacedEntry, { maps: ["map_2"], rarePickup: [901] });
  assert.equal(M.getMapOverrideEntry(fullCfg2, "map_2"), null);
  assert.deepEqual(M.getMapOverrideEntry(fullCfg2, "new_map").rarePickup, [4147]);
});

test("AccountVault backup round-trips pq_map_override_stash_v1 safely", () => {
  const stash = [
    { id: "ov_1", label: "騎士團 2F", customLabel: "打寶", maps: ["gl_knt02"], entry: { maps: ["gl_knt02"], rarePickup: [4147] }, charName: "A", savedAt: 1000 },
  ];
  const backup = AccountVault.buildVaultBackup({
    profiles: [],
    teams: ["T1"],
    pq_map_override_stash_v1: stash,
  });
  assert.equal(backup.mapOverrideStash.length, 1);

  const parsed = AccountVault.parseVaultBackup(JSON.stringify(backup));
  assert.equal(parsed.mapOverrideStash.length, 1);
  assert.equal(parsed.mapOverrideStash[0].id, "ov_1");

  const merged = AccountVault.mergeVaultBackup(
    {
      profiles: [],
      teams: [],
      mapOverrideStash: [
        { id: "ov_2", label: "歐洞 2F", maps: ["orcsdun02"], entry: { maps: ["orcsdun02"], rarePickup: [909] }, savedAt: 500 },
      ],
    },
    parsed
  );
  assert.equal(merged.mapOverrideStash.length, 2);
  assert.equal(merged.stats.stashAdded, 1);
  assert.equal(merged.mapOverrideStash[0].id, "ov_1");
});
