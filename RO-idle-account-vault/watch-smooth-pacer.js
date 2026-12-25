(() => {
  const MIN_BATCH_GAP_MS = 1000;
  const MAX_BATCH_GAP_MS = 6000;
  const DEFAULT_BATCH_GAP_MS = 3000;
  const MAX_CATCHUP_SPAN_MS = 15000;
  const MAX_BUFFER_MS = 12000;
  const MAX_QUEUED_EVENTS = 450;
  const MAX_FRAME_DT_MS = 120;
  const MIN_RATE = 0.72;
  const MAX_RATE = 1.45;
  const DISCONTINUITY_BACK_MS = 500;
  const DISCONTINUITY_FWD_MS = 30000;
  const SHORT_IDLE_GAP_MS = 1500;
  const MAX_GAP_PRESERVE_MS = 900;
  const NATIVE_SPAWN_TYPES = new Set(["found", "ambush"]);
  const INSTANT_MOB_TYPES = new Set(["targetSwitch", "playerAttack", "skillHit", "monsterAttack"]);
  const ACTIVE_MOB_TYPES = new Set([
    "found", "ambush", "targetSwitch", "playerAttack", "skillHit",
    "monsterAttack", "homunAttack", "homunHit", "kill", "statusStart",
  ]);
  const SCENE_BREAK_TYPES = new Set(["mapChange", "teleport", "death", "stop", "respawn"]);
  const MAP_TRANSITION_TYPES = new Set(["mapChange", "travel", "respawn", "arrive"]);
  const COMBAT_EVENT_TYPES = new Set([
    "found", "ambush", "targetSwitch", "playerAttack", "skillHit",
    "monsterAttack", "mobSkill", "homunAttack", "homunHit", "kill",
    "drop", "statusStart", "damageReturn",
  ]);
  const POST_KILL_MAP_DELAY_MS = 650;
  const MAX_MAP_HOLD_MS = 10000;
  const CC_STATUS_SET = new Set(["freeze", "stone", "sleep", "stun"]);

  function extractEventTime(ev) {
    if (!ev || typeof ev !== "object") return null;
    if (typeof ev.simTime === "number" && Number.isFinite(ev.simTime)) return ev.simTime;
    if (typeof ev.wallMs === "number" && Number.isFinite(ev.wallMs)) return ev.wallMs;
    if (typeof ev.t === "number" && Number.isFinite(ev.t)) return ev.t;
    return null;
  }

  function isSilentCandidate(ev) {
    const body = ev && typeof ev.body === "object" && ev.body ? ev.body : ev;
    if (!body || typeof body !== "object") return false;
    switch (body.type) {
      case "monsterLeave":
        return body.reason !== "suicide" && body.reason !== "selfDestruct";
      case "skillCast":
        return !(Number(body.castMs) > 0);
      case "mapChange":
        return body.cause !== "auto" && body.cause !== "manual";
      case "drop":
        return body.mvp === true;
      default:
        return false;
    }
  }

  /**
   * Groups raw SSE combat events into atomic ticks by identical simulation timestamp
   * so same-tick pairings in playpq (AOE skillHit, autoSpell, buffEnd+skillCast, support)
   * stay intact, and folds silent-only ticks into adjacent ticks so `tl()` never drops `evs`.
   */
  function groupIntoAtomicTicks(rawEvents) {
    if (!Array.isArray(rawEvents) || rawEvents.length === 0) return [];
    const rawTicks = [];
    for (const ev of rawEvents) {
      const ts = extractEventTime(ev);
      const prev = rawTicks[rawTicks.length - 1];
      if (prev && (ts === null || prev.ts === ts)) {
        prev.events.push(ev);
      } else {
        rawTicks.push({ ts, events: [ev] });
      }
    }
    const merged = rawTicks.length <= 1 ? rawTicks : [];
    if (rawTicks.length > 1) {
      let pendingSilent = [];
      let pendingSilentTs = null;
      for (let i = 0; i < rawTicks.length; i++) {
        const tick = rawTicks[i];
        const allSilent = tick.events.every(isSilentCandidate);
        if (allSilent) {
          if (pendingSilent.length === 0) pendingSilentTs = tick.ts;
          pendingSilent.push(...tick.events);
          continue;
        }
        if (pendingSilent.length > 0) {
          merged.push({ ts: tick.ts, events: [...pendingSilent, ...tick.events] });
          pendingSilent = [];
          pendingSilentTs = null;
        } else {
          merged.push(tick);
        }
      }
      if (pendingSilent.length > 0) {
        const hasMapTransition = pendingSilent.some((ev) => {
          const b = ev && typeof ev.body === "object" && ev.body ? ev.body : ev;
          return b && MAP_TRANSITION_TYPES.has(b.type);
        });
        if (merged.length > 0 && !hasMapTransition) {
          merged[merged.length - 1].events.push(...pendingSilent);
        } else {
          merged.push({ ts: pendingSilentTs ?? rawTicks[rawTicks.length - 1].ts, events: pendingSilent });
        }
      }
    }

    // If a single same-timestamp tick ends with mapChange/travel right after combat/kill,
    // separate the map transition into a short follow-up tick (without reordering past the next tick)
    // so the player sees the monster/MVP die on its map before switching backdrops.
    const split = [];
    for (let i = 0; i < merged.length; i++) {
      const tick = merged[i];
      const nextTickTs = i + 1 < merged.length ? merged[i + 1].ts : null;
      let sawCombat = false;
      let splitAt = -1;
      for (let j = 0; j < tick.events.length; j++) {
        const b = tick.events[j] && typeof tick.events[j].body === "object" && tick.events[j].body
          ? tick.events[j].body
          : tick.events[j];
        if (!b || typeof b !== "object") continue;
        if (COMBAT_EVENT_TYPES.has(b.type)) sawCombat = true;
        else if (sawCombat && (b.type === "mapChange" || b.type === "travel")) {
          splitAt = j;
          break;
        }
      }
      if (splitAt > 0 && tick.ts !== null) {
        const delayedTs = nextTickTs !== null
          ? Math.min(tick.ts + POST_KILL_MAP_DELAY_MS, nextTickTs)
          : tick.ts + POST_KILL_MAP_DELAY_MS;
        split.push({ ts: tick.ts, events: tick.events.slice(0, splitAt) });
        split.push({ ts: delayedTs, events: tick.events.slice(splitAt) });
      } else {
        split.push(tick);
      }
    }
    return split;
  }

  class TimelinePacer {
    constructor(options = {}) {
      this.enabled = options.enabled !== false;
      this.queue = [];
      this.queuedEventCount = 0;
      this.playheadTs = null;
      this.lastTickNow = null;
      this.lastBatchAt = null;
      this.lastEmptyAt = null;
      this.batchGapMs = DEFAULT_BATCH_GAP_MS;
      this.lastEnqueuedTs = null;
    }

    targetLagMs() {
      return Math.min(5000, Math.max(2200, this.batchGapMs * 1.12));
    }

    hasPending() {
      return this.queue.length > 0;
    }

    hasPendingMapTransition() {
      if (!this.enabled || this.queue.length === 0) return false;
      for (const tick of this.queue) {
        for (const ev of tick.events) {
          const body = ev && typeof ev.body === "object" && ev.body ? ev.body : ev;
          if (body && MAP_TRANSITION_TYPES.has(body.type)) return true;
        }
      }
      return false;
    }

    hasPendingPreMapCombat() {
      if (!this.enabled || this.queue.length === 0) return false;
      for (const tick of this.queue) {
        for (const ev of tick.events) {
          const body = ev && typeof ev.body === "object" && ev.body ? ev.body : ev;
          if (!body || typeof body !== "object") continue;
          if (MAP_TRANSITION_TYPES.has(body.type) || COMBAT_EVENT_TYPES.has(body.type)) return true;
        }
      }
      return false;
    }

    /**
     * Looks ahead up to `lookaheadMs` in the buffered simulation timeline for monsters
     * that will first appear without a native `found`/`ambush` walk-in (e.g. assisting
     * teammates via `targetSwitch`, `playerAttack`, `skillHit`, or `monsterAttack`).
     * Stops scanning at scene transitions (`mapChange`/`teleport`/`death`/`stop`/`respawn`).
     */
    peekUpcomingMobSpawns(lookaheadMs = 850) {
      if (!this.enabled || this.queue.length === 0 || this.playheadTs === null) return [];
      const horizon = this.playheadTs + Math.max(0, Number(lookaheadMs) || 0);
      const nativeUids = new Set();
      const seenUids = new Set();
      const result = [];
      for (const tick of this.queue) {
        if (tick.ts !== null && tick.ts > horizon) break;
        const leadMs = tick.ts !== null ? Math.max(0, tick.ts - this.playheadTs) : 0;
        for (const ev of tick.events) {
          const body = ev && typeof ev.body === "object" && ev.body ? ev.body : ev;
          if (!body || typeof body !== "object") continue;
          if (SCENE_BREAK_TYPES.has(body.type)) return result;
          const uid = body.uid;
          if (typeof uid !== "number" || !Number.isFinite(uid)) continue;
          if (NATIVE_SPAWN_TYPES.has(body.type)) {
            nativeUids.add(uid);
            continue;
          }
          if (
            INSTANT_MOB_TYPES.has(body.type) &&
            typeof body.monsterId === "number" &&
            Number.isFinite(body.monsterId) &&
            !nativeUids.has(uid) &&
            !seenUids.has(uid)
          ) {
            seenUids.add(uid);
            result.push({ uid, monsterId: body.monsterId, leadMs });
          }
        }
      }
      return result;
    }

    /**
     * Collects monster UIDs guaranteed to still be alive within the next `lookaheadMs`
     * of buffered simulation events, so party-kill / stale cleanup never prematurely
     * marks an active mob as dead.
     */
    peekActiveMobUids(lookaheadMs = 2500) {
      const active = new Set();
      if (!this.enabled || this.queue.length === 0 || this.playheadTs === null) return active;
      const horizon = this.playheadTs + Math.max(0, Number(lookaheadMs) || 0);
      for (const tick of this.queue) {
        if (tick.ts !== null && tick.ts > horizon) break;
        for (const ev of tick.events) {
          const body = ev && typeof ev.body === "object" && ev.body ? ev.body : ev;
          if (!body || typeof body !== "object") continue;
          if (SCENE_BREAK_TYPES.has(body.type)) return active;
          if (ACTIVE_MOB_TYPES.has(body.type) && typeof body.uid === "number" && Number.isFinite(body.uid)) {
            active.add(body.uid);
          }
        }
      }
      return active;
    }

    /**
     * Enqueues a newly received SSE events array and returns an array of event-batches
     * that should be delivered immediately (e.g. first due tick, single-tick idle action,
     * or catchup overflow).
     */
    enqueue(rawEvents, now = 0) {
      if (!Array.isArray(rawEvents) || rawEvents.length === 0) return [];
      if (!this.enabled) {
        const out = [];
        const flushed = this.flushAll();
        if (flushed.length) out.push(flushed);
        out.push(rawEvents);
        return out;
      }

      const ticks = groupIntoAtomicTicks(rawEvents);
      if (ticks.length === 0) return [];

      const firstTs = ticks[0].ts;
      const lastTs = ticks[ticks.length - 1].ts;
      if (firstTs === null || lastTs === null) {
        return [rawEvents];
      }

      const immediate = [];

      // Update adaptive batch interval EWMA on multi-tick live batches
      if (ticks.length > 1 || lastTs > firstTs) {
        if (this.lastBatchAt !== null) {
          const rawGap = now - this.lastBatchAt;
          if (rawGap >= 400 && rawGap <= 15000) {
            const clamped = Math.min(MAX_BATCH_GAP_MS, Math.max(MIN_BATCH_GAP_MS, rawGap));
            this.batchGapMs = this.batchGapMs * 0.72 + clamped * 0.28;
          }
        }
        this.lastBatchAt = now;
      }

      // Detect simulation clock reset / large jump
      if (
        this.lastEnqueuedTs !== null &&
        (firstTs < this.lastEnqueuedTs - DISCONTINUITY_BACK_MS || firstTs > this.lastEnqueuedTs + DISCONTINUITY_FWD_MS)
      ) {
        const flushed = this.flushAll();
        if (flushed.length) immediate.push(flushed);
        this.playheadTs = null;
        this.lastEmptyAt = null;
      }

      // Single-tick event while idle (e.g. manual town buy/equip/start/stop): deliver immediately
      if (this.queue.length === 0 && ticks.length === 1) {
        this.playheadTs = firstTs;
        this.lastTickNow = now;
        this.lastEnqueuedTs = firstTs;
        this.lastEmptyAt = now;
        immediate.push(ticks[0].events);
        return immediate;
      }

      // Huge catchup batch (e.g. reconnect / offline catchup): flush older prefix immediately, pace recent tail
      let ticksToQueue = ticks;
      if (lastTs - firstTs > MAX_CATCHUP_SPAN_MS) {
        const cutoff = lastTs - this.targetLagMs();
        const oldEvents = [];
        const tail = [];
        for (const tick of ticks) {
          if (tick.ts < cutoff) oldEvents.push(...tick.events);
          else tail.push(tick);
        }
        if (this.queue.length > 0) {
          const prevFlushed = this.flushAll();
          if (prevFlushed.length) immediate.push(prevFlushed);
        }
        if (oldEvents.length > 0) immediate.push(oldEvents);
        ticksToQueue = tail;
        this.playheadTs = null;
        this.lastEmptyAt = null;
      }

      if (ticksToQueue.length === 0) {
        this.lastEnqueuedTs = lastTs;
        return immediate;
      }

      const headTs = ticksToQueue[0].ts;
      if (this.queue.length === 0) {
        if (
          this.playheadTs !== null &&
          this.lastEmptyAt !== null &&
          now >= this.lastEmptyAt &&
          (now - this.lastEmptyAt) < SHORT_IDLE_GAP_MS
        ) {
          const projected = this.playheadTs + (now - this.lastEmptyAt);
          this.playheadTs = Math.min(headTs, Math.max(projected, headTs - MAX_GAP_PRESERVE_MS));
        } else {
          this.playheadTs = headTs;
        }
        this.lastTickNow = now;
        this.lastEmptyAt = null;
      }

      for (const tick of ticksToQueue) {
        this.queue.push(tick);
        this.queuedEventCount += tick.events.length;
      }
      this.lastEnqueuedTs = lastTs;

      // Enforce hard backlog bounds so hidden-tab bursts never pile up unbounded
      const target = this.targetLagMs();
      if (
        this.queuedEventCount > MAX_QUEUED_EVENTS ||
        (this.playheadTs !== null && (lastTs - this.playheadTs) > MAX_BUFFER_MS)
      ) {
        const keepAfter = lastTs - target;
        const overflow = [];
        while (
          this.queue.length > 1 &&
          (this.queue[0].ts < keepAfter || this.queuedEventCount > MAX_QUEUED_EVENTS)
        ) {
          const popped = this.queue.shift();
          this.queuedEventCount -= popped.events.length;
          overflow.push(...popped.events);
        }
        if (overflow.length > 0) immediate.push(overflow);
        if (this.queue.length > 0) {
          this.playheadTs = Math.max(this.playheadTs ?? this.queue[0].ts, this.queue[0].ts);
          this.lastTickNow = now;
        }
      }

      // Emit any ticks already due at `now` (e.g. T_first on cold start = 0ms startup silence)
      const dueNow = this._popDue(now);
      for (const batch of dueNow) immediate.push(batch);
      return immediate;
    }

    /**
     * Advances the smooth playback clock to `now` (ms) and returns all atomic event batches
     * whose simulation timestamp has been reached.
     */
    step(now = 0) {
      if (this.queue.length === 0) {
        if (this.lastEmptyAt === null) this.lastEmptyAt = now;
        this.lastTickNow = now;
        return [];
      }
      this.lastEmptyAt = null;
      const dt = this.lastTickNow === null
        ? 0
        : Math.min(MAX_FRAME_DT_MS, Math.max(0, now - this.lastTickNow));
      this.lastTickNow = now;

      const newestTs = this.queue[this.queue.length - 1].ts;
      const bufferedMs = Math.max(0, newestTs - this.playheadTs);
      const target = this.targetLagMs();
      const lowBand = target * 0.65;
      const highBand = target * 1.35;

      let rate = 1.0;
      if (bufferedMs < lowBand) {
        rate = MIN_RATE + (1 - MIN_RATE) * (bufferedMs / Math.max(1, lowBand));
      } else if (bufferedMs > highBand) {
        rate = 1 + Math.min(MAX_RATE - 1, (bufferedMs - highBand) / 4000);
      }

      this.playheadTs += dt * rate;
      return this._popDue(now);
    }

    _popDue(now) {
      const due = [];
      while (this.queue.length > 0 && this.queue[0].ts <= this.playheadTs) {
        const tick = this.queue.shift();
        this.queuedEventCount -= tick.events.length;
        due.push(tick.events);
      }
      if (this.queue.length === 0) {
        this.lastEmptyAt = now;
      }
      return due;
    }

    flushAll() {
      if (this.queue.length === 0) return [];
      const combined = [];
      for (const tick of this.queue) {
        combined.push(...tick.events);
      }
      const lastTs = this.queue[this.queue.length - 1].ts;
      this.queue = [];
      this.queuedEventCount = 0;
      if (lastTs !== null) this.playheadTs = lastTs;
      return combined;
    }

    reset() {
      this.queue = [];
      this.queuedEventCount = 0;
      this.playheadTs = null;
      this.lastTickNow = null;
      this.lastBatchAt = null;
      this.lastEmptyAt = null;
      this.batchGapMs = DEFAULT_BATCH_GAP_MS;
      this.lastEnqueuedTs = null;
    }
  }

  /**
   * Extracts mob-cleanup hints from a delivered SSE batch for lurer/party scenarios
   * where teammates kill a mob so this character does not receive a direct `kill` event.
   */
  function extractCleanupSignals(rawEvents) {
    if (!Array.isArray(rawEvents) || rawEvents.length === 0) return null;
    let clearAll = false;
    let targetCount = null;
    const partyKills = [];

    // Index same-batch party drops by (ts, by) so exp(party, by) can match exact monsterId when present
    const dropByKey = new Map();
    for (const ev of rawEvents) {
      const body = ev && typeof ev.body === "object" && ev.body ? ev.body : ev;
      if (!body || typeof body !== "object") continue;
      if (body.type === "drop" && body.party && body.by && typeof body.monsterId === "number") {
        const key = `${extractEventTime(ev) ?? ""}|${body.by}`;
        if (!dropByKey.has(key)) dropByKey.set(key, body.monsterId);
      }
    }

    for (const ev of rawEvents) {
      const body = ev && typeof ev.body === "object" && ev.body ? ev.body : ev;
      if (!body || typeof body !== "object") continue;
      if (body.type === "searching") {
        clearAll = true;
      } else if (body.type === "luring" && typeof body.count === "number" && Number.isFinite(body.count)) {
        const cnt = Math.max(0, Math.floor(body.count));
        targetCount = targetCount === null ? cnt : Math.min(targetCount, cnt);
      } else if (body.type === "exp" && body.party === true && typeof body.by === "string" && body.by.length > 0) {
        const key = `${extractEventTime(ev) ?? ""}|${body.by}`;
        const monsterId = typeof body.monsterId === "number"
          ? body.monsterId
          : (dropByKey.get(key) ?? null);
        partyKills.push({ monsterId });
      }
    }

    if (!clearAll && targetCount === null && partyKills.length === 0) return null;
    return { clearAll, targetCount, partyKills };
  }

  /**
   * Marks stale or teammate-killed ghost mobs in Watch Mode (`OO.s.mobs`) as dying so they
   * play their death animation and disappear cleanly instead of lingering for 20 seconds.
   */
  function reconcileWatchMobs(mobs, signals, options = {}) {
    if (!Array.isArray(mobs) || mobs.length === 0) return [];
    const now = Number.isFinite(options.now) ? options.now : 0;
    const futureAliveUids = options.futureAliveUids instanceof Set ? options.futureAliveUids : new Set();
    const staleMs = Number.isFinite(options.staleMs) ? options.staleMs : 6500;
    const killed = [];

    const isProtected = mob => {
      if (!mob || mob.dying) return true;
      if (futureAliveUids.has(mob.uid)) return true;
      const since = Number(mob.since) || 0;
      if (mob.anim === "move" && now - since < 250) return true;
      return false;
    };

    const isStatusLocked = mob => Array.isArray(mob.status) && mob.status.some(s => CC_STATUS_SET.has(s));

    const lastActivity = mob => Math.max(
      Number(mob.seen) || 0,
      Number(mob.since) || 0,
      (Number(mob.since) || 0) + (Number(mob.arriveMs) || 0)
    );

    const markDead = mob => {
      mob.dying = true;
      mob.anim = "die";
      mob.since = now;
      mob.hp = 0;
      killed.push(mob.uid);
    };

    if (signals?.clearAll) {
      for (const mob of mobs) {
        if (!isProtected(mob)) markDead(mob);
      }
    }

    if (Array.isArray(signals?.partyKills) && signals.partyKills.length > 0) {
      for (const pk of signals.partyKills) {
        let candidates = mobs.filter(m => !isProtected(m));
        if (pk && typeof pk.monsterId === "number") {
          candidates = candidates.filter(m => m.monsterId === pk.monsterId);
        }
        if (candidates.length === 0) continue;
        candidates.sort((a, b) => lastActivity(a) - lastActivity(b));
        markDead(candidates[0]);
      }
    }

    if (signals && typeof signals.targetCount === "number" && Number.isFinite(signals.targetCount)) {
      let aliveCount = mobs.filter(m => m && !m.dying).length;
      while (aliveCount > signals.targetCount) {
        const candidates = mobs
          .filter(m => !isProtected(m) && (now - lastActivity(m)) >= 500)
          .sort((a, b) => lastActivity(a) - lastActivity(b));
        if (candidates.length === 0) break;
        markDead(candidates[0]);
        aliveCount -= 1;
      }
    }

    // Safety net: prune silent ghost mobs much faster than playpq's 20s timeout
    for (const mob of mobs) {
      if (isProtected(mob) || isStatusLocked(mob)) continue;
      if (now - lastActivity(mob) > staleMs) {
        markDead(mob);
      }
    }

    return killed;
  }

  /**
   * Applies multi-monster lookahead walk-in animations directly to 2D Watch Mode (`PO.s.mobs`).
   * - Pre-spawns upcoming monsters into free slots (0..11) with `anim: "move"` & `arriveMs`
   *   so 2D `Hk` smoothly slides multiple monsters in from the right (+180px -> slot.x)
   *   before their first attack/skill/targetSwitch arrives.
   * - Upgrades newly-created zero-walk `stand` spawns (`arriveMs === 0`) to a short walk-in.
   * - Cleans up expired unconfirmed pre-spawns or removes them when smooth mode is disabled.
   */
  function applyWatch2DWalkIns(mobs, upcoming = [], options = {}) {
    if (!Array.isArray(mobs)) return { added: [], upgraded: [], pruned: [] };
    const now = Number.isFinite(options.now) ? options.now : 0;
    const enabled = options.enabled !== false;
    const minApproachMs = Number.isFinite(options.minApproachMs) ? options.minApproachMs : 380;
    const maxApproachMs = Number.isFinite(options.maxApproachMs) ? options.maxApproachMs : 850;
    const fallbackApproachMs = Number.isFinite(options.fallbackApproachMs) ? options.fallbackApproachMs : 420;
    const maxSlots = Number.isInteger(options.maxSlots) && options.maxSlots > 0 ? options.maxSlots : 12;

    const added = [];
    const upgraded = [];
    const pruned = [];

    // 1. Prune expired unconfirmed pre-spawns (or all unconfirmed pre-spawns if disabled)
    for (let i = mobs.length - 1; i >= 0; i--) {
      const m = mobs[i];
      if (!m || !m.__roVaultPreSpawn) continue;
      const confirmed = (Number(m.seen) || 0) > (Number(m.since) || 0) || m.anim !== "move" || m.dying;
      if (confirmed) {
        delete m.__roVaultPreSpawn;
        continue;
      }
      const arriveAt = (Number(m.since) || 0) + (Number(m.arriveMs) || 0);
      if (!enabled || now > arriveAt + 1200) {
        mobs.splice(i, 1);
        pruned.push(m.uid);
      }
    }

    if (!enabled) return { added, upgraded, pruned };

    // 2. Collect alive UIDs & occupied slots, and upgrade just-spawned instant stand mobs
    const aliveUids = new Set();
    const usedSlots = new Set();
    for (const m of mobs) {
      if (!m || m.dying) continue;
      aliveUids.add(m.uid);
      if (typeof m.slot === "number") usedSlots.add(m.slot);
      if (
        !m.__roVaultPreSpawn &&
        !m.__roVaultWalkUpgraded &&
        m.anim === "stand" &&
        !(Number(m.arriveMs) > 0) &&
        now - (Number(m.since) || 0) <= 100
      ) {
        m.anim = "move";
        m.since = now;
        m.arriveMs = fallbackApproachMs;
        m.approachMs = fallbackApproachMs;
        m.__roVaultWalkUpgraded = true;
        upgraded.push(m.uid);
      }
    }

    const pickFreeSlot = () => {
      for (let s = 0; s < maxSlots; s++) {
        if (!usedSlots.has(s)) {
          usedSlots.add(s);
          return s;
        }
      }
      return maxSlots - 1;
    };

    // 3. Pre-spawn all upcoming lookahead monsters into distinct free slots
    for (const item of (Array.isArray(upcoming) ? upcoming : [])) {
      if (!item || typeof item.uid !== "number" || typeof item.monsterId !== "number") continue;
      if (aliveUids.has(item.uid)) continue;
      const leadMs = Math.max(0, Number(item.leadMs) || 0);
      const arriveMs = Math.round(Math.min(maxApproachMs, Math.max(minApproachMs, leadMs)));
      const slot = pickFreeSlot();
      mobs.push({
        uid: item.uid,
        monsterId: item.monsterId,
        slot,
        hp: null,
        anim: "move",
        since: now,
        arriveMs,
        seen: now,
        approachMs: arriveMs,
        distance: Math.max(3, Math.min(6, Math.round(arriveMs / 170) + 1)),
        ambush: true,
        __roVaultPreSpawn: true,
      });
      aliveUids.add(item.uid);
      added.push(item.uid);
    }

    return { added, upgraded, pruned };
  }

  /**
   * Exact mirror of playpq.com's `Bu(snapshot, kept, prevSnapshot)` partial snapshot merge.
   */
  function mergeSnapshotDelta(snap, kept, prev) {
    if (!snap || typeof snap !== "object") return prev || null;
    if (!Array.isArray(kept) || kept.length === 0 || !prev || typeof prev !== "object") {
      return { ...snap };
    }
    const merged = { ...snap };
    for (const key of kept) {
      if (key in prev) merged[key] = prev[key];
    }
    return merged;
  }

  /**
   * Scans a delivered event batch for map-changing scene transitions (`mapChange`, `travel`,
   * `respawn`, `arrive`) and returns the destination mapId when present.
   */
  function extractMapChangeTarget(rawEvents) {
    let hasSceneMapEvent = false;
    let targetMapId = null;
    if (!Array.isArray(rawEvents)) return { hasSceneMapEvent, targetMapId };
    for (const ev of rawEvents) {
      const body = ev && typeof ev.body === "object" && ev.body ? ev.body : ev;
      if (!body || typeof body !== "object") continue;
      if (MAP_TRANSITION_TYPES.has(body.type)) {
        hasSceneMapEvent = true;
        const nextId = typeof body.to === "string" && body.to
          ? body.to
          : (typeof body.mapId === "string" && body.mapId ? body.mapId : null);
        if (nextId) targetMapId = nextId;
      }
    }
    return { hasSceneMapEvent, targetMapId };
  }

  /**
   * Synchronizes Watch Mode's displayed `snapshot.mapId` with the paced combat event timeline
   * so that killing an MVP and auto-switching maps does not swap the map backdrop/3D stage
   * while the smooth pacer is still finishing the previous map's fight.
   */
  class SnapshotMapGate {
    constructor(options = {}) {
      this.maxHoldMs = Number.isFinite(options.maxHoldMs) && options.maxHoldMs > 0
        ? options.maxHoldMs
        : MAX_MAP_HOLD_MS;
      this.displayedMapId = null;
      this.realSnapshot = null;
      this.latestMeta = {};
      this.holding = false;
      this.holdStartedAt = 0;
    }

    _withExplicitMap(rawPayload, mapId) {
      if (!rawPayload || typeof rawPayload !== "object") return rawPayload;
      const kept = Array.isArray(rawPayload.kept)
        ? rawPayload.kept.filter(k => k !== "mapId")
        : undefined;
      return {
        ...rawPayload,
        snapshot: { ...(rawPayload.snapshot || {}), mapId },
        ...(kept !== undefined ? { kept } : {}),
      };
    }

    _buildFullReleasePayload(mapId) {
      if (!this.realSnapshot) return null;
      return {
        ...this.latestMeta,
        snapshot: { ...this.realSnapshot, mapId },
      };
    }

    onIncomingSnapshot(rawPayload, {
      now = 0,
      smoothEnabled = true,
      hidden = false,
      hasPendingPreMapCombat = false,
      hasPendingMapTransition = false,
    } = {}) {
      if (!rawPayload || typeof rawPayload !== "object" || !rawPayload.snapshot || typeof rawPayload.snapshot !== "object") {
        return { payload: rawPayload, held: false };
      }
      const prevWasHolding = this.holding;
      this.realSnapshot = mergeSnapshotDelta(rawPayload.snapshot, rawPayload.kept, this.realSnapshot);
      const { snapshot: _s, kept: _k, ...meta } = rawPayload;
      this.latestMeta = meta;
      const realMapId = typeof this.realSnapshot?.mapId === "string" && this.realSnapshot.mapId
        ? this.realSnapshot.mapId
        : null;

      if (!smoothEnabled || hidden || !realMapId) {
        this.displayedMapId = realMapId;
        this.holding = false;
        this.holdStartedAt = 0;
        return {
          payload: prevWasHolding && realMapId ? this._withExplicitMap(rawPayload, realMapId) : rawPayload,
          held: false,
        };
      }

      if (this.displayedMapId === null) {
        this.displayedMapId = realMapId;
        this.holding = false;
        this.holdStartedAt = 0;
        return { payload: rawPayload, held: false };
      }

      if (realMapId === this.displayedMapId) {
        this.holding = false;
        this.holdStartedAt = 0;
        return {
          payload: prevWasHolding ? this._withExplicitMap(rawPayload, realMapId) : rawPayload,
          held: false,
        };
      }

      // Server snapshot moved to a new map while paced combat events may still be playing on the old map
      const timedOut = this.holding && this.holdStartedAt > 0 && (now - this.holdStartedAt) >= this.maxHoldMs;
      const shouldHold = !timedOut && Boolean(hasPendingPreMapCombat || hasPendingMapTransition);

      if (shouldHold) {
        if (!this.holding) {
          this.holding = true;
          this.holdStartedAt = now;
        }
        return {
          payload: this._withExplicitMap(rawPayload, this.displayedMapId),
          held: true,
        };
      }

      this.displayedMapId = realMapId;
      this.holding = false;
      this.holdStartedAt = 0;
      return {
        payload: this._withExplicitMap(rawPayload, realMapId),
        held: false,
      };
    }

    onDeliveredEvents(eventsBatch, {
      now = 0,
      hasPending = false,
      hasPendingMapTransition = false,
      hasPendingPreMapCombat = false,
    } = {}) {
      const { hasSceneMapEvent, targetMapId } = extractMapChangeTarget(eventsBatch);
      const realMapId = typeof this.realSnapshot?.mapId === "string" && this.realSnapshot.mapId
        ? this.realSnapshot.mapId
        : null;

      if (hasSceneMapEvent) {
        const nextMapId = targetMapId || (!hasPendingMapTransition ? realMapId : null);
        if (nextMapId && nextMapId !== this.displayedMapId) {
          this.displayedMapId = nextMapId;
          if (!realMapId || realMapId === nextMapId) {
            this.holding = false;
            this.holdStartedAt = 0;
          }
          return this._buildFullReleasePayload(nextMapId);
        }
        if (nextMapId && realMapId === nextMapId) {
          this.holding = false;
          this.holdStartedAt = 0;
        }
        return null;
      }

      if (!this.holding || !realMapId) return null;
      const timedOut = this.holdStartedAt > 0 && (now - this.holdStartedAt) >= this.maxHoldMs;
      if (!hasPending || !hasPendingPreMapCombat || timedOut) {
        this.displayedMapId = realMapId;
        this.holding = false;
        this.holdStartedAt = 0;
        return this._buildFullReleasePayload(realMapId);
      }
      return null;
    }

    flush() {
      if (!this.holding || !this.realSnapshot?.mapId) {
        this.holding = false;
        this.holdStartedAt = 0;
        return null;
      }
      const nextMapId = this.realSnapshot.mapId;
      this.displayedMapId = nextMapId;
      this.holding = false;
      this.holdStartedAt = 0;
      return this._buildFullReleasePayload(nextMapId);
    }

    reset() {
      this.displayedMapId = null;
      this.realSnapshot = null;
      this.latestMeta = {};
      this.holding = false;
      this.holdStartedAt = 0;
    }
  }

  const api = {
    extractEventTime,
    isSilentCandidate,
    groupIntoAtomicTicks,
    extractCleanupSignals,
    reconcileWatchMobs,
    applyWatch2DWalkIns,
    mergeSnapshotDelta,
    extractMapChangeTarget,
    TimelinePacer,
    SnapshotMapGate,
  };

  globalThis.WatchSmoothPacer = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
