const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../quick-config-model.js");

function route(n) {
  const cfg = { macros: [{ name: "custom" }] };
  for (let i = 0; i < n; i++) M.addRotationStop(cfg, "map" + i, i % 10 + 1);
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
