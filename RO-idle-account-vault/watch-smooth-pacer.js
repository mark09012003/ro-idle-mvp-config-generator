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
  const SCENE_BREAK_TYPES = new Set(["mapChange", "teleport", "death", "stop", "respawn"]);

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
    if (rawTicks.length <= 1) return rawTicks;

    const merged = [];
    let pendingSilent = [];
    for (let i = 0; i < rawTicks.length; i++) {
      const tick = rawTicks[i];
      const allSilent = tick.events.every(isSilentCandidate);
      if (allSilent) {
        pendingSilent.push(...tick.events);
        continue;
      }
      if (pendingSilent.length > 0) {
        merged.push({ ts: tick.ts, events: [...pendingSilent, ...tick.events] });
        pendingSilent = [];
      } else {
        merged.push(tick);
      }
    }
    if (pendingSilent.length > 0) {
      if (merged.length > 0) {
        merged[merged.length - 1].events.push(...pendingSilent);
      } else {
        merged.push({ ts: rawTicks[rawTicks.length - 1].ts, events: pendingSilent });
      }
    }
    return merged;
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

  const api = {
    extractEventTime,
    isSilentCandidate,
    groupIntoAtomicTicks,
    TimelinePacer,
  };

  globalThis.WatchSmoothPacer = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
