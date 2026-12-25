const test = require("node:test");
const assert = require("node:assert/strict");

const {
  groupIntoAtomicTicks,
  extractCleanupSignals,
  reconcileWatchMobs,
  applyWatch2DWalkIns,
  mergeSnapshotDelta,
  extractMapChangeTarget,
  TimelinePacer,
  SnapshotMapGate,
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

test("reconcileWatchMobs clears teammate-killed lured mobs while protecting future-active and CC'd mobs", () => {
  // 1. Party exp + drop matches exact monsterId and respects futureAliveUids
  const sig = extractCleanupSignals([
    makeEv(10, 5000, "drop", { party: true, by: "神射隊友", monsterId: 1117, itemId: 909 }),
    makeEv(11, 5000, "exp", { party: true, by: "神射隊友", base: 1200, job: 800 }),
  ]);
  assert.deepEqual(sig, {
    clearAll: false,
    targetCount: null,
    partyKills: [{ monsterId: 1117 }],
  });

  const mobs = [
    { uid: 1, monsterId: 1117, seen: 2000, since: 1000, anim: "attack" }, // dead ghost (oldest, not in futureAlive)
    { uid: 2, monsterId: 1117, seen: 2200, since: 1000, anim: "attack" }, // still alive in lookahead!
    { uid: 3, monsterId: 1163, seen: 1500, since: 1000, anim: "attack" }, // different monsterId
  ];
  const killed1 = reconcileWatchMobs(mobs, sig, {
    now: 5000,
    futureAliveUids: new Set([2]),
    staleMs: 6500,
  });
  assert.deepEqual(killed1, [1]);
  assert.equal(mobs[0].dying, true);
  assert.equal(mobs[0].anim, "die");
  assert.equal(mobs[1].dying, undefined);
  assert.equal(mobs[2].dying, undefined);

  // 2. luring(count: 1) prunes oldest excess mob while keeping the active one
  const lureSig = extractCleanupSignals([makeEv(12, 5500, "luring", { count: 1, goal: 5 })]);
  const killed2 = reconcileWatchMobs(mobs, lureSig, {
    now: 5500,
    futureAliveUids: new Set([2]),
    staleMs: 6500,
  });
  assert.deepEqual(killed2, [3]);
  assert.equal(mobs[2].dying, true);
  assert.equal(mobs[1].dying, undefined);

  // 3. searching clears remaining non-protected mobs
  const searchSig = extractCleanupSignals([makeEv(13, 6000, "searching")]);
  const killed3 = reconcileWatchMobs(mobs, searchSig, {
    now: 6000,
    futureAliveUids: new Set(),
    staleMs: 6500,
  });
  assert.deepEqual(killed3, [2]);
  assert.equal(mobs[1].dying, true);

  // 4. Stale ghost safety net clears silent mob after 6.5s but preserves frozen/stoned CC'd mob
  const staleMobs = [
    { uid: 10, monsterId: 1117, seen: 1000, since: 1000, anim: "stand" },
    { uid: 11, monsterId: 1117, seen: 1000, since: 1000, anim: "stand", status: ["freeze"] },
  ];
  const killedStale = reconcileWatchMobs(staleMobs, null, { now: 8000, staleMs: 6500 });
  assert.deepEqual(killedStale, [10]);
  assert.equal(staleMobs[0].dying, true);
  assert.equal(staleMobs[1].dying, undefined);
});

test("applyWatch2DWalkIns pre-spawns multiple upcoming monsters into free slots and upgrades instant spawns", () => {
  const mobs = [
    { uid: 1, monsterId: 1002, slot: 0, anim: "attack", since: 1000, arriveMs: 0, seen: 2000 },
    { uid: 2, monsterId: 1002, slot: 1, anim: "stand", since: 2000, arriveMs: 0, seen: 2000 }, // instant stand just spawned
    { uid: 3, monsterId: 1002, slot: 2, anim: "die", dying: true, since: 1500, arriveMs: 0, seen: 1500 }, // dying slot 2 is reusable
  ];

  const r1 = applyWatch2DWalkIns(mobs, [
    { uid: 1, monsterId: 1002, leadMs: 500 }, // already alive -> skip
    { uid: 10, monsterId: 1117, leadMs: 600 },
    { uid: 11, monsterId: 1163, leadMs: 750 },
    { uid: 12, monsterId: 1219, leadMs: 200 }, // clamped to min 380
  ], { now: 2040 });

  assert.deepEqual(r1.upgraded, [2]);
  assert.equal(mobs[1].anim, "move");
  assert.equal(mobs[1].arriveMs, 420);

  assert.deepEqual(r1.added, [10, 11, 12]);
  const m10 = mobs.find(m => m.uid === 10);
  const m11 = mobs.find(m => m.uid === 11);
  const m12 = mobs.find(m => m.uid === 12);
  assert.equal(m10.slot, 2); // reused dying slot 2
  assert.equal(m11.slot, 3);
  assert.equal(m12.slot, 4);
  assert.equal(m10.anim, "move");
  assert.equal(m10.arriveMs, 600);
  assert.equal(m11.arriveMs, 750);
  assert.equal(m12.arriveMs, 380);

  // Confirm m10 by advancing its seen timestamp; let m11/m12 expire unconfirmed
  m10.seen = 2600;
  const r2 = applyWatch2DWalkIns(mobs, [], { now: 4500 });
  assert.deepEqual(r2.pruned.sort((a, b) => a - b), [11, 12]);
  assert.equal(mobs.some(m => m.uid === 10), true);
  assert.equal(mobs.find(m => m.uid === 10).__roVaultPreSpawn, undefined);
  assert.equal(mobs.some(m => m.uid === 11), false);
  assert.equal(mobs.some(m => m.uid === 12), false);

  // Disabling smooth mode removes unconfirmed pre-spawns immediately
  applyWatch2DWalkIns(mobs, [{ uid: 20, monsterId: 1002, leadMs: 500 }], { now: 5000 });
  assert.equal(mobs.some(m => m.uid === 20), true);
  const rOff = applyWatch2DWalkIns(mobs, [], { now: 5050, enabled: false });
  assert.deepEqual(rOff.pruned, [20]);
  assert.equal(mobs.some(m => m.uid === 20), false);
});

test("groupIntoAtomicTicks keeps mapChange separate after kill/combat instead of folding it backward", () => {
  // Case 1: silent mapChange in a later tick stays in its own tick after MVP kill
  const ticks1 = groupIntoAtomicTicks([
    makeEv(1, 8000, "skillHit", { uid: 99, monsterId: 1272 }),
    makeEv(2, 8500, "kill", { uid: 99, monsterId: 1272 }),
    makeEv(3, 9000, "mapChange", { to: "gl_cas02", cause: "rotation" }),
  ]);
  assert.equal(ticks1.length, 3);
  assert.equal(ticks1[1].ts, 8500);
  assert.equal(ticks1[1].events[0].body.type, "kill");
  assert.equal(ticks1[2].ts, 9000);
  assert.equal(ticks1[2].events[0].body.type, "mapChange");

  // Case 2: same-timestamp kill + mapChange splits mapChange into a follow-up tick (+650ms)
  const ticks2 = groupIntoAtomicTicks([
    makeEv(1, 8500, "skillHit", { uid: 99, monsterId: 1272 }),
    makeEv(2, 8500, "kill", { uid: 99, monsterId: 1272 }),
    makeEv(3, 8500, "drop", { itemId: 4147, mvp: true }),
    makeEv(4, 8500, "mapChange", { to: "gl_cas02", cause: "auto" }),
  ]);
  assert.equal(ticks2.length, 2);
  assert.equal(ticks2[0].ts, 8500);
  assert.deepEqual(ticks2[0].events.map(e => e.body.type), ["skillHit", "kill", "drop"]);
  assert.equal(ticks2[1].ts, 9150);
  assert.deepEqual(ticks2[1].events.map(e => e.body.type), ["mapChange"]);
});

test("SnapshotMapGate holds mapId until buffered MVP combat finishes and releases cleanly on mapChange", () => {
  const pacer = new TimelinePacer({ enabled: true });
  const gate = new SnapshotMapGate();

  // Initial snapshot on Map A (gl_knt02)
  const s0 = gate.onIncomingSnapshot(
    { snapshot: { mapId: "gl_knt02", hp: 5000, sp: 800 }, commandRevision: 10 },
    { now: 0, smoothEnabled: true, hidden: false, hasPendingPreMapCombat: false, hasPendingMapTransition: false },
  );
  assert.equal(s0.held, false);
  assert.equal(s0.payload.snapshot.mapId, "gl_knt02");

  // Server sends 3-second batch: MVP combat + kill + mapChange to gl_cas02
  const batch = [
    makeEv(1, 1000, "playerAttack", { uid: 77, monsterId: 1272 }),
    makeEv(2, 2000, "skillHit", { uid: 77, monsterId: 1272 }),
    makeEv(3, 2800, "kill", { uid: 77, monsterId: 1272 }),
    makeEv(4, 3200, "mapChange", { to: "gl_cas02", cause: "auto" }),
  ];
  const imm = pacer.enqueue(batch, 1000);
  assert.equal(imm.length, 1); // tick at 1000 delivered immediately; 2000, 2800, 3200 buffered
  assert.equal(pacer.hasPendingPreMapCombat(), true);
  assert.equal(pacer.hasPendingMapTransition(), true);

  // Immediately, SSE snapshot arrives with new mapId = gl_cas02 (and kept: ["sp"])
  const s1 = gate.onIncomingSnapshot(
    { snapshot: { mapId: "gl_cas02", hp: 4800 }, kept: ["sp"], commandRevision: 11 },
    {
      now: 1010,
      smoothEnabled: true,
      hidden: false,
      hasPendingPreMapCombat: pacer.hasPendingPreMapCombat(),
      hasPendingMapTransition: pacer.hasPendingMapTransition(),
    },
  );
  // Map change MUST be held on gl_knt02 while hp & commandRevision still update immediately!
  assert.equal(s1.held, true);
  assert.equal(s1.payload.snapshot.mapId, "gl_knt02");
  assert.equal(s1.payload.snapshot.hp, 4800);
  assert.equal(s1.payload.commandRevision, 11);

  // Next partial SSE snapshot has kept: ["mapId", "sp"] -> must still stay on gl_knt02 while holding
  const s2 = gate.onIncomingSnapshot(
    { snapshot: { hp: 4900 }, kept: ["mapId", "sp"], commandRevision: 12 },
    {
      now: 1800,
      smoothEnabled: true,
      hidden: false,
      hasPendingPreMapCombat: pacer.hasPendingPreMapCombat(),
      hasPendingMapTransition: pacer.hasPendingMapTransition(),
    },
  );
  assert.equal(s2.held, true);
  assert.equal(s2.payload.snapshot.mapId, "gl_knt02");
  assert.equal(s2.payload.kept.includes("mapId"), false);

  // Advance pacer to MVP kill (t=2800): map MUST STILL be gl_knt02!
  let released = null;
  for (let t = 1100; t <= 3400; t += 100) {
    const due = pacer.step(t);
    for (const evs of due) {
      const r = gate.onDeliveredEvents(evs, {
        now: t,
        hasPending: pacer.hasPending(),
        hasPendingMapTransition: pacer.hasPendingMapTransition(),
        hasPendingPreMapCombat: pacer.hasPendingPreMapCombat(),
      });
      if (evs.some(e => e.body.type === "kill")) {
        // Right when MVP dies, map has NOT switched yet
        assert.equal(r, null);
        assert.equal(gate.displayedMapId, "gl_knt02");
      }
      if (r) released = r;
    }
  }

  // Once mapChange tick is delivered, gate releases full snapshot with real gl_cas02 + latest hp/sp/commandRevision!
  for (let t = 3500; t <= 5500 && !released; t += 100) {
    const due = pacer.step(t);
    for (const evs of due) {
      const r = gate.onDeliveredEvents(evs, {
        now: t,
        hasPending: pacer.hasPending(),
        hasPendingMapTransition: pacer.hasPendingMapTransition(),
        hasPendingPreMapCombat: pacer.hasPendingPreMapCombat(),
      });
      if (r) released = r;
    }
  }
  assert.ok(released, "expected released snapshot once mapChange delivered");
  assert.equal(released.snapshot.mapId, "gl_cas02");
  assert.equal(released.snapshot.hp, 4900);
  assert.equal(released.snapshot.sp, 800);
  assert.equal(released.commandRevision, 12);
  assert.equal(gate.holding, false);

  // Idle manual map move (no pending combat) switches immediately without holding
  const s3 = gate.onIncomingSnapshot(
    { snapshot: { mapId: "prontera", hp: 5000 }, kept: ["sp"], commandRevision: 13 },
    { now: 6000, smoothEnabled: true, hidden: false, hasPendingPreMapCombat: false, hasPendingMapTransition: false },
  );
  assert.equal(s3.held, false);
  assert.equal(s3.payload.snapshot.mapId, "prontera");
  assert.equal(mergeSnapshotDelta({ hp: 10 }, ["mapId"], { mapId: "prontera" }).mapId, "prontera");
  assert.equal(extractMapChangeTarget([makeEv(9, 7000, "mapChange", { to: "pay_dun04" })]).targetMapId, "pay_dun04");
});
