const test = require("node:test");
const assert = require("node:assert/strict");

const Fx = require("../watch-ro-fx.js");

test("expandFloaterToRoPops expands single hit, crit, multi-hit combo cascade, heal, taken, and miss", () => {
  // 1. Single normal hit
  const single = Fx.expandFloaterToRoPops({ id: 10, uid: 100, kind: "dmg", text: "1,234", value: 1234, at: 1000 });
  assert.equal(single.pops.length, 1);
  assert.equal(single.pops[0].style, "damage");
  assert.equal(single.pops[0].value, 1234);
  assert.equal(single.pops[0].dir, 1);
  assert.equal(single.sparks.length, 1);
  assert.equal(single.sparks[0].kind, "normal");
  assert.equal(single.shake, 0);

  // 2. Critical hit triggers crit spark + micro-shake and fixed rightward arc (even for odd IDs)
  const crit = Fx.expandFloaterToRoPops({ id: 11, uid: 100, kind: "crit", text: "3,456", value: 3456, at: 2000 });
  assert.equal(crit.pops.length, 1);
  assert.equal(crit.pops[0].style, "crit");
  assert.equal(crit.pops[0].dir, 1);
  assert.equal(crit.sparks[0].kind, "crit");
  assert.ok(crit.shake > 0);

  // 3. Multi-hit skill (e.g. 8-hit Sonic Blow): splits into 8 staggered hits all arcing rightward + yellow combo total
  const multi = Fx.expandFloaterToRoPops({ id: 12, uid: 100, kind: "dmg", text: "8,005", value: 8005, hits: 8, at: 3000 });
  const hitPops = multi.pops.filter(p => p.style === "damage");
  const comboPops = multi.pops.filter(p => p.style === "combo");
  assert.equal(hitPops.length, 8);
  assert.ok(hitPops.every(p => p.dir === 1), "all multi-hit sub-pops arc rightward like original RO");
  assert.equal(comboPops.length, 8);
  assert.equal(hitPops.reduce((acc, p) => acc + p.value, 0), 8005);
  assert.equal(comboPops[comboPops.length - 1].final, true);
  assert.equal(comboPops[comboPops.length - 1].value, 8005);
  assert.ok(hitPops[1].at > hitPops[0].at);
  assert.equal(multi.sparks.length, 8);
  assert.equal(multi.sparks[7].kind, "comboFinal");
  assert.ok(multi.shake > 0);

  // 4. Heal, Taken, Miss, Guard, and non-damage skill/item floaters ignored
  const heal = Fx.expandFloaterToRoPops({ id: 13, uid: "me", kind: "heal", text: "950", value: 950, at: 4000 });
  assert.equal(heal.pops[0].style, "heal");
  assert.equal(heal.sparks[0].kind, "heal");

  const taken = Fx.expandFloaterToRoPops({ id: 14, uid: "me", kind: "taken", text: "420", value: 420, at: 4100 });
  assert.equal(taken.pops[0].style, "taken");
  assert.equal(taken.pops[0].dir, 1);
  assert.equal(taken.sparks[0].kind, "taken");

  const miss = Fx.expandFloaterToRoPops({ id: 15, uid: 100, kind: "miss", text: "Miss", label: "miss", at: 4200 });
  assert.equal(miss.pops[0].style, "miss");
  assert.equal(miss.pops[0].dir, 0);
  assert.equal(Fx.evalRoPopFrame(miss.pops[0], 4500).dx, 0);
  assert.equal(miss.sparks.length, 0);

  const guard = Fx.expandFloaterToRoPops({ id: 16, uid: 100, kind: "miss", text: "Miss", label: "guard", at: 4300 });
  assert.equal(guard.pops[0].style, "guard");
  assert.equal(Fx.evalRoPopFrame(guard.pops[0], 4600).dx, 0);

  const skill = Fx.expandFloaterToRoPops({ id: 17, uid: "me", kind: "skill", text: "二連矢", at: 4400 });
  assert.equal(skill.pops.length, 0);
});

test("RO pop kinematics, hit sparks, micro-shake, and 3D pop label classification", () => {
  const pop = { id: "1", style: "damage", value: 500, at: 1000, life: 1450, dir: 1 };
  assert.equal(Fx.evalRoPopFrame(pop, 999), null);
  const early = Fx.evalRoPopFrame(pop, 1150);
  const mid = Fx.evalRoPopFrame(pop, 1500);
  const late = Fx.evalRoPopFrame(pop, 2200);
  assert.ok(early && mid && late);
  assert.ok(early.scale > late.scale);
  assert.ok(mid.dx > early.dx);
  assert.ok(late.alpha < 1 && late.alpha > 0);
  assert.equal(Fx.evalRoPopFrame(pop, 2500), null);

  // Hit spark lifecycle
  const sp = { id: "s1", kind: "crit", at: 1000, life: 260, seed: 5 };
  const sf = Fx.evalHitSparkFrame(sp, 1100);
  assert.ok(sf && sf.alpha > 0 && sf.radius > 0);
  assert.equal(Fx.evalHitSparkFrame(sp, 1300), null);

  // Damped micro-shake
  const sh = { startAt: 1000, endAt: 1135, intensity: 3.5 };
  const shMid = Fx.evalStageShake(sh, 1020);
  assert.ok(Math.abs(shMid.x) <= 3.5 && Math.abs(shMid.y) <= 3.5);
  assert.deepEqual(Fx.evalStageShake(sh, 1200), { x: 0, y: 0 });

  // 3D WatchStage3D pop label classifier
  assert.deepEqual(Fx.classify3DPopLabel("暴擊 2,500"), { kind: "crit", shake: 3.5 });
  assert.deepEqual(Fx.classify3DPopLabel("1,234"), { kind: "normal", shake: 0 });
  assert.deepEqual(Fx.classify3DPopLabel("受到 320"), { kind: "taken", shake: 1.5 });
  assert.deepEqual(Fx.classify3DPopLabel("回復 800"), { kind: "heal", shake: 0 });
  assert.deepEqual(Fx.classify3DPopLabel("合計 9,600"), { kind: "comboFinal", shake: 2.2 });
  assert.equal(Fx.classify3DPopLabel("累計 4,800"), null);
  assert.equal(Fx.classify3DPopLabel("Miss"), null);
  assert.equal(Fx.classify3DPopLabel("Guard"), null);
});
