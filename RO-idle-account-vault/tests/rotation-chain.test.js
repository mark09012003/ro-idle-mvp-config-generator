const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../quick-config-model.js");

function route(n) {
  const cfg = { macros: [{ name: "custom" }] };
  for (let i = 0; i < n; i++) M.addGeneratorStop(cfg, "map" + i, i % 10 + 1);
  cfg.mapRotation.enabled = true;
  return cfg;
}

test("12 stops stay native, 110 is the editor limit", () => {
  assert.equal(M.needsChain(route(12)), false);
  assert.equal(route(111).mapRotation.maps.length, 110);
});

for (const n of [13, 22, 23, 110]) {
  test("round trip " + n + " stops through numbered profiles", () => {
    const cfg = route(n);
    const original = structuredClone(cfg);
    const { commands, overwritten } = M.rotationPlan(cfg, [{ name: "01" }]);
    assert.deepEqual(overwritten, ["01"]);
    assert.deepEqual(commands.pop(), { type: "profileApply", name: "01" });
    assert.equal(commands.length, Math.ceil(n / 11));
    for (const [i, { config, type }] of commands.entries()) {
      const next = commands[(i + 1) % commands.length];
      const maps = config.mapRotation.maps;
      assert.equal(type, "profileSave");
      assert.ok(maps.length <= 12);
      assert.equal(maps.at(-1).mapId, next.config.lockMap);
      assert.ok(maps.at(-1).minutes >= 5);
      assert.equal(config.macros[0].steps[0].name, next.name);
      assert.deepEqual(config.macros[1], cfg.macros[0]);
    }
    assert.deepEqual(M.readChain({ profiles: commands, activeProfile: "02" }), cfg.mapRotation.maps);
    assert.deepEqual(cfg, original);
  });
}

test("repeat splits, adjacent duplicates and insufficient slots fail before writing", () => {
  const cfg = route(5);
  cfg.mapRotation.maps[2].mapId = "map0";
  assert.deepEqual(M.rotationPlan(cfg).commands.slice(0, -1).map(c => c.config.mapRotation.maps.map(s => s.mapId)), [
    ["map0", "map1"], ["map1", "map0", "map3", "map4"], ["map4", "map0"],
  ]);
  cfg.mapRotation.maps[4].mapId = "map0";
  assert.throws(() => M.rotationPlan(cfg), /相鄰/);
  assert.throws(() => M.rotationPlan(route(110), [{ name: "custom" }]), /10 格/);
  assert.throws(() => M.rotationPlan({ ...route(13), macros: Array(10).fill({}) }), /巨集/);
  const disabled = route(13);
  disabled.mapRotation.enabled = false;
  assert.throws(() => M.rotationPlan(disabled), /啟用/);
});

function leaderClip() {
  const profiles = M.rotationPlan(route(15)).commands.slice(0, -1);
  return M.followerMemory({ profiles, activeProfile: "02" }, { id: "a" }, "1", "leader");
}

test("follower memory contains only route data and builds catch-up macros per member", () => {
  const clip = M.validateSyncClipboard(JSON.parse(JSON.stringify(leaderClip())));
  assert.ok(!JSON.stringify(clip).includes("custom"));
  const member = { charId: "1", accountId: "b", snapshot: {
    config: { skills: [1] }, profiles: [{ name: "01", config: { skills: [2], macros: [{ name: "mine" }] } }],
  } };
  const [plan] = M.buildClipboardApplyPlan(clip, [member]);
  const [first, second, apply] = plan.commands;
  assert.deepEqual(plan.overwritten, ["01"]);
  assert.deepEqual(first.config.skills, [2]);
  assert.deepEqual(second.config.skills, [1]);
  assert.equal(first.config.macros[1].name, "mine");
  assert.deepEqual(first.config.macros[0].cond.maps, ["map11", "map12", "map13", "map14"]);
  assert.equal(second.config.macros[0].steps[0].name, "01");
  assert.deepEqual(second.config.mapRotation, { enabled: false, maps: [] });
  assert.equal(second.config.lockMap, "map11");
  assert.deepEqual(apply, { type: "profileApply", name: "01" });
  member.snapshot.profiles = [first, second];
  assert.deepEqual(M.buildClipboardApplyPlan(clip, [member])[0].commands, plan.commands);
});

test("skip leader, incomplete memory, full profiles and full macros", () => {
  const clip = leaderClip();
  const entries = [
    { charId: "1", accountId: "a", snapshot: { config: {}, profiles: [] } },
    { charId: "2", snapshot: { config: {}, profiles: Array.from({ length: 9 }, (_, i) => ({ name: "other" + i })) } },
    { charId: "3", snapshot: { config: {}, profiles: [{ name: "02", config: { macros: Array(10).fill({}) } }] } },
  ];
  for (const plan of M.buildClipboardApplyPlan(clip, entries)) {
    assert.ok(plan.skippedReason);
    assert.deepEqual(plan.commands, []);
  }
  clip.segments[1].ids[0] = "map0";
  assert.equal(M.validateSyncClipboard(clip), null);
});

test("repeat a portal between MVP stops and preserve individual times and skip settings", () => {
  const cfg = {};
  for (const [id, minutes] of [["portal", 1], ["boss1", 7], ["portal", 2], ["boss2", 8]]) {
    M.addGeneratorStop(cfg, id, minutes);
  }
  cfg.mapRotation.enabled = cfg.mapRotation.skipMvpDown = true;
  const profiles = M.rotationPlan(cfg).commands.slice(0, -1);
  assert.ok(profiles.every(p => p.config.mapRotation.skipMvpDown));
  const snap = { profiles, activeProfile: "01" };
  assert.deepEqual(M.readChain(snap), cfg.mapRotation.maps);
  const clip = M.followerMemory(snap, { id: "a" }, "1", "leader");
  assert.deepEqual(clip.segments.flatMap(s => s.ids), ["portal", "boss1", "portal", "boss2"]);
});

test("inline rotation stays unique and capped at twelve", () => {
  const cfg = {};
  M.addRotationStop(cfg, "town");
  M.addRotationStop(cfg, "town");
  assert.equal(cfg.mapRotation.maps.length, 1);
  for (let i = 0; i < 15; i++) M.addRotationStop(cfg, "m" + i);
  assert.equal(cfg.mapRotation.maps.length, 12);
  M.addGeneratorStop(cfg, "town");
  assert.equal(cfg.mapRotation.maps.length, 13);
});

test("leader waits for all 11 teammates on every handoff and followers do not wait", () => {
  const party = { leaderId: 1, members: Array.from({ length: 12 }, (_, i) => ({ id: i + 1 })) };
  const count = M.rotationPartySize({ party }, "1");
  assert.equal(count, 12);
  const profiles = M.rotationPlan(route(25), [], count).commands.slice(0, -1);
  for (const p of profiles) assert.equal(p.config.macros[0].cond.partyAtLeast, 11);
  const clip = M.followerMemory({ profiles, activeProfile: "01" }, { id: "a" }, "1", "leader");
  const [member] = M.buildClipboardApplyPlan(clip, [{charId: "2", snapshot: {config: {}, profiles: []}}]);
  for (const p of member.commands.slice(0, -1)) assert.equal(p.config.macros[0].cond.partyAtLeast, undefined);
  assert.equal(M.rotationPartySize({ party: null }, "1"), 1);
  assert.equal(M.rotationPartySize({ party: { leaderId: 1, members: [{ id: 2 }, { id: "2" }] } }, "1"), 2);
  assert.throws(() => M.rotationPartySize({}, "1"));
  assert.throws(() => M.rotationPartySize({ party }, "2"));
});

test("regenerating a route retains distinct map overrides including an empty profile", () => {
  const cfg = route(35);
  const rules = id => [{maps: ["same"], rarePickup: [id]}];
  cfg.mapOverrides = rules(501);
  const profiles = [{ name: "01", config: { mapOverrides: rules(501) } },
    { name: "02", config: { mapOverrides: rules(502) } }, { name: "03", config: {} }];
  const plan = M.rotationPlan(cfg, profiles);
  assert.deepEqual(plan.commands.slice(0, 4).map(c => c.config.mapOverrides),
    [rules(501), rules(502), undefined, rules(501)]);
});

test("leader transfer keeps split points and recipient-specific settings", () => {
  const cfg = route(23);
  cfg.skills = [77];
  cfg.mapRotation.skipMvpDown = true;
  const profiles = M.rotationPlan(cfg, [], 3).commands.slice(0, -1);
  profiles[1].config.mapRotation.bossWaitMin = 17;
  const memory = M.copyLeaderRoute({config: profiles[1].config, profiles, activeProfile: "02"}, "old");
  assert.equal(memory.count, 23);
  assert.ok(!JSON.stringify(memory).includes("skills"));
  const target = {config: {skills:[88]}, profiles: [{name:"01",config:{
    skills:[99], mapOverrides:[{maps:["map1"],rarePickup:[501]}],
    macros:[{name:"mine"},profiles[0].config.macros[0]],
  }}]};
  const plan = M.leaderTransferPlan(memory, target, 12);
  const saved = plan.commands.slice(0,-1);
  assert.deepEqual(M.readChain({profiles:saved,activeProfile:"01"}),cfg.mapRotation.maps);
  assert.equal(saved[1].config.mapRotation.bossWaitMin,17);
  assert.deepEqual(saved[0].config.skills,[99]);
  assert.deepEqual(saved[1].config.skills,[88]);
  assert.deepEqual(saved[0].config.mapOverrides,target.profiles[0].config.mapOverrides);
  assert.deepEqual(saved[0].config.macros.slice(1),[{name:"mine"}]);
  assert.ok(saved.every(p=>p.config.macros[0].cond.partyAtLeast===11));
  assert.deepEqual(plan.commands.at(-1),{type:"profileApply",name:"01"});
  assert.throws(()=>M.copyLeaderRoute({config:profiles[0].config,profiles:profiles.slice(0,1),activeProfile:"01"},"bad"));
  assert.equal(M.copyLeaderRoute({config:route(5)},"short").count,5);
});
