const test = require("node:test");
const assert = require("node:assert/strict");

const {
  groupIntoAtomicTicks,
  TimelinePacer,
} = require("../watch-smooth-pacer.js");

function makeEv(seq, simTime, type = "playerAttack", extra = {}) {
  return {
    seq,
    simTime,
    wallMs: 1_700_000_000_000 + simTime,
    body: { type, ...extra },
  };
}

test("groupIntoAtomicTicks keeps same-simTime events atomic and folds silent-only ticks", () => {
  const events = [
    makeEv(1, 1000, "autoSpell", { skill: "MG_FIREBOLT" }),
    makeEv(2, 1000, "skillHit", { skill: "MG_FIREBOLT", uid: 10, damage: 500 }),
    makeEv(3, 1000, "skillHit", { skill: "MG_FIREBOLT", uid: 11, damage: 480 }),
    makeEv(4, 1200, "monsterLeave", { uid: 12 }),
    makeEv(5, 1400, "playerAttack", { uid: 10, damage: 200 }),
    makeEv(6, 1600, "monsterLeave", { uid: 10 }),
  ];

  const ticks = groupIntoAtomicTicks(events);
  assert.equal(ticks.length, 2);
  // First tick keeps all 3 events at simTime=1000 together
  assert.equal(ticks[0].ts, 1000);
  assert.deepEqual(ticks[0].events.map(e => e.seq), [1, 2, 3]);
  // Silent seq=4 folded forward onto seq=5, trailing silent seq=6 folded onto seq=5
  assert.equal(ticks[1].ts, 1400);
  assert.deepEqual(ticks[1].events.map(e => e.seq), [4, 5, 6]);
});

test("TimelinePacer plays 3-second server batches smoothly across boundaries without pauses or bursts", () => {
  const pacer = new TimelinePacer({ enabled: true });
  const emitted = []; // { at, seqs }
  let seq = 1;

  // Simulate 5 batches arriving at wall times 3000, 6000, 9000, 12000, 15000
  // Each batch has 10 attacks spaced 300ms apart in simTime
  const batches = new Map();
  for (let b = 0; b < 5; b++) {
    const arriveAt = (b + 1) * 3000;
    const list = [];
    for (let k = 0; k < 10; k++) {
      list.push(makeEv(seq++, b * 3000 + k * 300));
    }
    batches.set(arriveAt, list);
  }

  for (let now = 3000; now <= 20000; now += 16) {
    // Check if a server batch arrived in (now - 16, now]
    for (const [arriveAt, list] of batches.entries()) {
      if (arriveAt > now - 16 && arriveAt <= now) {
        const imm = pacer.enqueue(list, arriveAt);
        for (const evs of imm) emitted.push({ at: arriveAt, seqs: evs.map(e => e.seq) });
        batches.delete(arriveAt);
      }
    }
    const due = pacer.step(now);
    for (const evs of due) emitted.push({ at: now, seqs: evs.map(e => e.seq) });
  }

  // All 50 events delivered in exact order, 1 per tick (no bursting)
  const allSeqs = emitted.flatMap(x => x.seqs);
  assert.equal(allSeqs.length, 50);
  assert.deepEqual(allSeqs, Array.from({ length: 50 }, (_, i) => i + 1));
  assert.equal(Math.max(...emitted.map(x => x.seqs.length)), 1);

  // Inter-event wall-time intervals remain smooth across all 5 batch boundaries
  const gaps = [];
  for (let i = 1; i < emitted.length; i++) {
    gaps.push(emitted[i].at - emitted[i - 1].at);
  }
  const maxGap = Math.max(...gaps);
  const minGap = Math.min(...gaps);
  assert.ok(maxGap <= 450, `expected smooth maxGap <= 450ms across batch seams, got ${maxGap}ms`);
  assert.ok(minGap >= 200, `expected smooth minGap >= 200ms (no bursts), got ${minGap}ms`);
});

test("TimelinePacer absorbs a late server batch (600ms jitter) smoothly", () => {
  const pacer = new TimelinePacer({ enabled: true });
  const emitted = [];
  let seq = 1;

  const batch1 = Array.from({ length: 10 }, (_, k) => makeEv(seq++, k * 300));
  const batch2 = Array.from({ length: 10 }, (_, k) => makeEv(seq++, 3000 + k * 300));

  for (const evs of pacer.enqueue(batch1, 3000)) emitted.push({ at: 3000, seq: evs[0].seq });

  // Step until 6600 (batch2 is 600ms late!)
  for (let now = 3016; now <= 10500; now += 16) {
    if (now >= 6600 && now < 6616) {
      for (const evs of pacer.enqueue(batch2, 6600)) emitted.push({ at: 6600, seq: evs[0].seq });
    }
    for (const evs of pacer.step(now)) emitted.push({ at: now, seq: evs[0].seq });
  }

  assert.equal(emitted.length, 20);
  const maxGap = Math.max(...emitted.slice(1).map((x, i) => x.at - emitted[i].at));
  assert.ok(maxGap <= 650, `expected jitter-absorbed maxGap <= 650ms, got ${maxGap}ms`);
});

test("TimelinePacer emits single-tick idle events immediately and fast-forwards huge catchup batches", () => {
  const pacer = new TimelinePacer({ enabled: true });

  // Single manual town action while idle -> immediate 0ms emission
  const single = pacer.enqueue([makeEv(1, 5000, "shopBuy")], 1000);
  assert.equal(single.length, 1);
  assert.equal(single[0][0].seq, 1);
  assert.equal(pacer.hasPending(), false);

  // Huge 40-second catchup batch -> older prefix flushed immediately, recent tail queued
  const catchup = Array.from({ length: 41 }, (_, i) => makeEv(10 + i, 10000 + i * 1000));
  const out = pacer.enqueue(catchup, 5000);
  assert.ok(out.length >= 1);
  assert.ok(out[0].length >= 30, "expected older catchup prefix to flush immediately");
  assert.equal(pacer.hasPending(), true);
  const remaining = pacer.flushAll();
  const totalCount = out.reduce((n, b) => n + b.length, 0) + remaining.length;
  assert.equal(totalCount, 41);
});

test("TimelinePacer flushes cleanly when disabled and drops queue on reset", () => {
  const pacer = new TimelinePacer({ enabled: true });
  const batch = [makeEv(1, 1000), makeEv(2, 1400), makeEv(3, 1800)];
  const imm = pacer.enqueue(batch, 1000);
  assert.equal(imm.length, 1);
  assert.equal(pacer.hasPending(), true);

  const flushed = pacer.flushAll();
  assert.deepEqual(flushed.map(e => e.seq), [2, 3]);
  assert.equal(pacer.hasPending(), false);

  pacer.enqueue([makeEv(4, 2000), makeEv(5, 2500)], 2000);
  assert.equal(pacer.hasPending(), true);
  pacer.reset();
  assert.equal(pacer.hasPending(), false);
  assert.deepEqual(pacer.flushAll(), []);
});

test("TimelinePacer.peekUpcomingMobSpawns finds upcoming assist mobs, skips native found/ambush, and stops at scene breaks", () => {
  const pacer = new TimelinePacer({ enabled: true });
  pacer.enqueue([
    makeEv(1, 1000, "searching"),
    // uid 200 has native found -> must NOT be pre-spawned
    makeEv(2, 1200, "found", { uid: 200, monsterId: 1002, approachMs: 600 }),
    makeEv(3, 1400, "playerAttack", { uid: 200, monsterId: 1002, damage: 150 }),
    // uid 300 appears directly via targetSwitch (assisting teammate) -> MUST be returned
    makeEv(4, 1500, "targetSwitch", { uid: 300, monsterId: 1117, assist: true }),
    // uid 301 appears directly via skillHit AOE -> MUST be returned
    makeEv(5, 1650, "skillHit", { uid: 301, monsterId: 1117, skill: "WZ_STORMGUST", damage: 500 }),
    // scene break -> anything after teleport must NOT pre-spawn on the old map
    makeEv(6, 1700, "teleport", { mapId: "prontera" }),
    makeEv(7, 1750, "playerAttack", { uid: 400, monsterId: 1007, damage: 100 }),
  ], 1000);

  // seq=1 emitted immediately at playheadTs=1000; lookahead 850ms covers up to 1850ms
  const upcoming = pacer.peekUpcomingMobSpawns(850);
  assert.deepEqual(upcoming, [
    { uid: 300, monsterId: 1117, leadMs: 500 },
    { uid: 301, monsterId: 1117, leadMs: 650 },
  ]);

  // Narrower lookahead (550ms) only returns uid 300
  const near = pacer.peekUpcomingMobSpawns(550);
  assert.deepEqual(near, [
    { uid: 300, monsterId: 1117, leadMs: 500 },
  ]);
});
