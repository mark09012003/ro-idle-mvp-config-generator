(() => {
  if (window.__roVaultLogStreamActive) return;
  window.__roVaultLogStreamActive = true;
  let characterId = "";
  let latestSnapshotMsg = null;
  let latestGuardMsg = null;
  let latestCharsMsg = null;
  let lastSseSnapAt = 0;
  let hiddenReleaseTimer = 0;
  const SSE_SNAP_THROTTLE_MS = 2000;

  // --- Smooth Watch Playback (real-time simTime jitter-buffered SSE pacing) ---
  const WATCH_SMOOTH_LS_KEY = "ro-vault:watch-smooth";
  const RO_DAMAGE_FX_LS_KEY = "ro-vault:ro-damage-fx";
  const RO_CRIT_SHAKE_LS_KEY = "ro-vault:ro-crit-shake";
  const WATCH_SMOOTH_PREV_SPEED_KEY = "ro-vault:watch-smooth-prev-speed";
  const GAME_DISPLAY_LS_KEY = "ro-idle:display";
  const WATCH_3D_LOOKAHEAD_MS = 850;
  const WATCH_3D_MIN_APPROACH_MS = 380;
  const WATCH_3D_MAX_APPROACH_MS = 850;
  const WATCH_3D_FALLBACK_APPROACH_MS = 420;
  const WATCH_ACTIVE_LOOKAHEAD_MS = 2500;
  const WATCH_STALE_MOB_MS = 6500;
  const activeStreamControllers = new Set();
  const activeMapSyncsByChar = new Map();
  const lastCmdRevByChar = new Map();
  let lastStage3DProbeAt = 0;
  let pendingMobCleanup = {clearAll: false, targetCount: null, partyKills: []};

  function resetPendingMobCleanup() {
    pendingMobCleanup = {clearAll: false, targetCount: null, partyKills: []};
  }

  function hasPendingMobCleanup() {
    return pendingMobCleanup.clearAll || pendingMobCleanup.targetCount !== null || pendingMobCleanup.partyKills.length > 0;
  }

  function consumePendingMobCleanup() {
    if (!hasPendingMobCleanup()) return null;
    const snap = pendingMobCleanup;
    resetPendingMobCleanup();
    return snap;
  }

  function collectFutureAliveUids() {
    const combined = new Set();
    for (const ctrl of activeStreamControllers) {
      if (ctrl.closed || !ctrl.pacer || typeof ctrl.pacer.peekActiveMobUids !== "function") continue;
      for (const uid of ctrl.pacer.peekActiveMobUids(WATCH_ACTIVE_LOOKAHEAD_MS)) {
        combined.add(uid);
      }
    }
    return combined;
  }

  function findWatch2DState() {
    try {
      const root = document.querySelector('[aria-label="觀看模式：角色目前的戰鬥"]');
      if (!root) return null;
      const fiberKey = Object.keys(root).find(key => key.startsWith("__reactFiber"));
      let fiber = fiberKey ? root[fiberKey] : null;
      for (let depth = 0; fiber && depth < 8; depth++, fiber = fiber.return) {
        let hook = fiber.memoizedState;
        for (let h = 0; hook && h < 20; h++, hook = hook.next) {
          const val = hook.memoizedState?.value ?? hook.memoizedState;
          if (
            val &&
            typeof val === "object" &&
            Array.isArray(val.mobs) &&
            Array.isArray(val.floaters) &&
            val.me &&
            typeof val.me === "object"
          ) {
            return val;
          }
        }
      }
    } catch {}
    return null;
  }

  function readLocalRoDamageFxFlag() {
    try {
      const raw = localStorage.getItem(RO_DAMAGE_FX_LS_KEY);
      if (raw === "0") return false;
      if (raw === "1") return true;
    } catch {}
    return true;
  }

  function readLocalRoCritShakeFlag() {
    try {
      const raw = localStorage.getItem(RO_CRIT_SHAKE_LS_KEY);
      if (raw === "0") return false;
      if (raw === "1") return true;
    } catch {}
    return true;
  }

  let roDamageFxEnabled = readLocalRoDamageFxFlag();
  let roCritShakeEnabled = readLocalRoCritShakeFlag();
  const roFxManager = globalThis.WatchRoFx?.createStageFxManager
    ? globalThis.WatchRoFx.createStageFxManager({ enabled: roDamageFxEnabled, shakeEnabled: roCritShakeEnabled })
    : null;

  function setRoDamageFxEnabled(next) {
    const normalized = next !== false;
    try {
      localStorage.setItem(RO_DAMAGE_FX_LS_KEY, normalized ? "1" : "0");
    } catch {}
    roDamageFxEnabled = normalized;
    if (roFxManager) roFxManager.setEnabled(normalized);
  }

  function setRoCritShakeEnabled(next) {
    const normalized = next !== false;
    try {
      localStorage.setItem(RO_CRIT_SHAKE_LS_KEY, normalized ? "1" : "0");
    } catch {}
    roCritShakeEnabled = normalized;
    if (roFxManager?.setShakeEnabled) roFxManager.setShakeEnabled(normalized);
  }

  function syncWatch2DStage(frameNow = performance.now()) {
    if (document.querySelector('[data-watch-stage="3d"]')) {
      if (roFxManager) roFxManager.ensure3DOverlay();
      return;
    }
    const state2d = findWatch2DState();
    if (!state2d || !Array.isArray(state2d.mobs)) return;
    const reconciler = globalThis.WatchSmoothPacer?.reconcileWatchMobs;
    if (typeof reconciler === "function") {
      const signals = consumePendingMobCleanup();
      if (signals || state2d.mobs.length > 0) {
        reconciler(state2d.mobs, signals, {
          now: frameNow,
          futureAliveUids: collectFutureAliveUids(),
          staleMs: WATCH_STALE_MOB_MS,
        });
      }
    }
    const walkIn2d = globalThis.WatchSmoothPacer?.applyWatch2DWalkIns;
    if (typeof walkIn2d === "function") {
      const upcoming = watchSmoothEnabled ? collectLookaheadMobSpawns() : [];
      walkIn2d(state2d.mobs, upcoming, {
        now: frameNow,
        enabled: watchSmoothEnabled,
        minApproachMs: WATCH_3D_MIN_APPROACH_MS,
        maxApproachMs: WATCH_3D_MAX_APPROACH_MS,
        fallbackApproachMs: WATCH_3D_FALLBACK_APPROACH_MS,
      });
    }
    if (roFxManager) {
      roFxManager.sync2D(state2d, findWatch2DState);
    }
  }

  function noteDeliveredEventsForCleanup(rawEvents) {
    const extractor = globalThis.WatchSmoothPacer?.extractCleanupSignals;
    if (typeof extractor === "function") {
      const sig = extractor(rawEvents);
      if (sig) {
        if (sig.clearAll) pendingMobCleanup.clearAll = true;
        if (sig.targetCount !== null) {
          pendingMobCleanup.targetCount = pendingMobCleanup.targetCount === null
            ? sig.targetCount
            : Math.min(pendingMobCleanup.targetCount, sig.targetCount);
        }
        if (sig.partyKills.length > 0) {
          pendingMobCleanup.partyKills.push(...sig.partyKills);
          if (pendingMobCleanup.partyKills.length > 24) {
            pendingMobCleanup.partyKills.splice(0, pendingMobCleanup.partyKills.length - 24);
          }
        }
      }
    }
    // If 2D watch stage is mounted (no 3D stage), reconcile & apply 2D walk-ins immediately
    syncWatch2DStage(performance.now());
  }

  function readLocalSmoothFlag() {
    try {
      const raw = localStorage.getItem(WATCH_SMOOTH_LS_KEY);
      if (raw === "0") return false;
      if (raw === "1") return true;
    } catch {}
    return true;
  }

  let watchSmoothEnabled = readLocalSmoothFlag();
  let speedAlignedForEnable = false;

  function readDisplayPrefs() {
    try {
      const raw = localStorage.getItem(GAME_DISPLAY_LS_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  function writeDisplayTextSpeed(nextSpeed) {
    try {
      const prefs = readDisplayPrefs();
      if (prefs.textSpeed === nextSpeed) return;
      prefs.textSpeed = nextSpeed;
      localStorage.setItem(GAME_DISPLAY_LS_KEY, JSON.stringify(prefs));
    } catch {}
  }

  function findGameDisplayStore() {
    try {
      const logEl = document.querySelector('.log-window[role="log"]');
      if (!logEl) return null;
      const fiberKey = Object.keys(logEl).find(key => key.startsWith("__reactFiber"));
      let fiber = fiberKey ? logEl[fiberKey] : null;
      for (let depth = 0; fiber && depth < 16; depth++, fiber = fiber.return) {
        let hook = fiber.memoizedState;
        for (let h = 0; hook && h < 30; h++, hook = hook.next) {
          const ms = hook.memoizedState;
          const candidates = [ms, ms?.value];
          for (const c of candidates) {
            if (
              c &&
              typeof c === "object" &&
              typeof c.textSpeed === "string" &&
              typeof c.set === "function" &&
              "displayLines" in c
            ) {
              return c;
            }
          }
        }
      }
    } catch {}
    return null;
  }

  function syncGameTextSpeed(enabled, allowBootPatch = false) {
    try {
      if (enabled) {
        const store = findGameDisplayStore();
        if (store) {
          if (store.textSpeed !== "instant") {
            if (!localStorage.getItem(WATCH_SMOOTH_PREV_SPEED_KEY)) {
              localStorage.setItem(WATCH_SMOOTH_PREV_SPEED_KEY, store.textSpeed);
            }
            store.set({textSpeed: "instant"});
          }
          speedAlignedForEnable = true;
          return;
        }
        if (allowBootPatch) {
          const prefs = readDisplayPrefs();
          const cur = prefs.textSpeed || "fast";
          if (cur !== "instant") {
            if (!localStorage.getItem(WATCH_SMOOTH_PREV_SPEED_KEY)) {
              localStorage.setItem(WATCH_SMOOTH_PREV_SPEED_KEY, cur);
            }
            writeDisplayTextSpeed("instant");
          }
        }
      } else {
        speedAlignedForEnable = false;
        const prev = localStorage.getItem(WATCH_SMOOTH_PREV_SPEED_KEY);
        if (prev === "fast" || prev === "normal") {
          const store = findGameDisplayStore();
          if (store) store.set({textSpeed: prev});
          else writeDisplayTextSpeed(prev);
        }
        localStorage.removeItem(WATCH_SMOOTH_PREV_SPEED_KEY);
      }
    } catch {}
  }

  // Align localStorage before playpq boots when smooth watch is already enabled
  if (watchSmoothEnabled) {
    syncGameTextSpeed(true, true);
  }

  function flushAllStreamControllers() {
    for (const ctrl of activeStreamControllers) {
      ctrl.flush();
    }
  }

  function findWatchStage3DController() {
    try {
      const root = document.querySelector('[data-watch-stage="3d"]');
      if (!root) return null;
      const fiberKey = Object.keys(root).find(key => key.startsWith("__reactFiber"));
      let fiber = fiberKey ? root[fiberKey] : null;
      for (let depth = 0; fiber && depth < 8; depth++, fiber = fiber.return) {
        let hook = fiber.memoizedState;
        for (let h = 0; hook && h < 25; h++, hook = hook.next) {
          const cur = hook.memoizedState?.current;
          if (
            cur &&
            typeof cur === "object" &&
            cur.plans instanceof Map &&
            cur.dead instanceof Map &&
            typeof cur.sync === "function" &&
            typeof cur.frame === "function"
          ) {
            return cur;
          }
        }
      }
    } catch {}
    return null;
  }

  function collectLookaheadMobSpawns() {
    const out = [];
    for (const ctrl of activeStreamControllers) {
      if (ctrl.closed || !ctrl.pacer || typeof ctrl.pacer.peekUpcomingMobSpawns !== "function") continue;
      const items = ctrl.pacer.peekUpcomingMobSpawns(WATCH_3D_LOOKAHEAD_MS);
      for (const item of items) out.push(item);
    }
    return out;
  }

  function ensureWatchStage3DPatched(force = false) {
    const now = performance.now();
    if (!force && now - lastStage3DProbeAt < 400) return;
    lastStage3DProbeAt = now;
    if (roFxManager) roFxManager.ensure3DOverlay();
    const stageCtrl = findWatchStage3DController();
    if (!stageCtrl || stageCtrl.__roVaultWalkInPatched) return;

    stageCtrl.__roVaultWalkInPatched = true;
    const origSync = stageCtrl.sync;
    const origFrame = stageCtrl.frame;
    const preSpawns = new Map();
    let lastPatched = null;
    let lastPatchedNow = -1;

    function buildPatchedState(state, frameNow) {
      if (!state || !Array.isArray(state.mobs)) {
        if (preSpawns.size) preSpawns.clear();
        return state;
      }

      // Always reconcile stuck teammate-killed / stale lured mobs (works in both smooth & normal modes)
      const reconciler = globalThis.WatchSmoothPacer?.reconcileWatchMobs;
      if (typeof reconciler === "function") {
        const signals = consumePendingMobCleanup();
        if (signals || state.mobs.length > 0) {
          reconciler(state.mobs, signals, {
            now: frameNow,
            futureAliveUids: collectFutureAliveUids(),
            staleMs: WATCH_STALE_MOB_MS,
          });
        }
      }

      if (!watchSmoothEnabled) {
        if (preSpawns.size) preSpawns.clear();
        return state;
      }
      const realUids = new Set();
      let modified = false;
      const mobs = state.mobs.map(mob => {
        realUids.add(mob.uid);
        if (
          !stageCtrl.plans.has(mob.uid) &&
          !stageCtrl.dead.has(mob.uid) &&
          !mob.dying &&
          mob.approachMs === undefined &&
          mob.distance === undefined
        ) {
          modified = true;
          return {
            ...mob,
            approachMs: WATCH_3D_FALLBACK_APPROACH_MS,
            distance: 3,
            ambush: true,
          };
        }
        return mob;
      });

      for (const [uid, entry] of preSpawns.entries()) {
        if (realUids.has(uid) || stageCtrl.dead.has(uid) || frameNow > entry.arriveAt + 1200) {
          preSpawns.delete(uid);
        }
      }

      const upcoming = collectLookaheadMobSpawns();
      for (const item of upcoming) {
        const {uid, monsterId, leadMs} = item;
        if (
          realUids.has(uid) ||
          stageCtrl.plans.has(uid) ||
          stageCtrl.dead.has(uid) ||
          preSpawns.has(uid)
        ) {
          continue;
        }
        const approachMs = Math.round(
          Math.min(WATCH_3D_MAX_APPROACH_MS, Math.max(WATCH_3D_MIN_APPROACH_MS, leadMs))
        );
        const distance = Math.max(3, Math.min(6, Math.round(approachMs / 170) + 1));
        preSpawns.set(uid, {
          uid,
          monsterId,
          startedAt: frameNow,
          arriveAt: frameNow + approachMs,
          approachMs,
          distance,
        });
      }

      if (!modified && preSpawns.size === 0) return state;

      for (const entry of preSpawns.values()) {
        mobs.push({
          uid: entry.uid,
          monsterId: entry.monsterId,
          slot: 0,
          hp: null,
          anim: "move",
          since: entry.startedAt,
          arriveMs: entry.approachMs,
          seen: frameNow,
          approachMs: entry.approachMs,
          distance: entry.distance,
          ambush: true,
        });
      }
      return {...state, mobs};
    }

    stageCtrl.sync = function(state, frameNow) {
      const patched = buildPatchedState(state, frameNow);
      lastPatched = patched;
      lastPatchedNow = frameNow;
      return origSync.call(this, patched, frameNow);
    };
    stageCtrl.frame = function(state, frameNow) {
      const targetState = watchSmoothEnabled && lastPatched && lastPatchedNow === frameNow
        ? lastPatched
        : state;
      return origFrame.call(this, targetState, frameNow);
    };
  }

  function setWatchSmoothEnabled(next) {
    const normalized = next !== false;
    try {
      localStorage.setItem(WATCH_SMOOTH_LS_KEY, normalized ? "1" : "0");
    } catch {}
    if (watchSmoothEnabled === normalized) {
      if (normalized && !speedAlignedForEnable) syncGameTextSpeed(true, false);
      return;
    }
    watchSmoothEnabled = normalized;
    for (const ctrl of activeStreamControllers) {
      ctrl.pacer.enabled = normalized;
    }
    if (!normalized) {
      flushAllStreamControllers();
      syncWatch2DStage(performance.now());
      syncGameTextSpeed(false, false);
    } else {
      syncGameTextSpeed(true, false);
      ensureWatchStage3DPatched(true);
      syncWatch2DStage(performance.now());
    }
  }

  function createStreamMapSync(stream) {
    const GateClass = globalThis.WatchSmoothPacer?.SnapshotMapGate;
    const gate = GateClass ? new GateClass() : null;
    const snapshotListeners = new Set();
    const eventControllers = new Set();
    let lastSnapOrigin = location.origin;
    let lastSnapEventId = "";

    function dispatchToSnapshotListeners(payload, fallbackRawEvent = null) {
      if (!snapshotListeners.size) return;
      const msg = payload !== null
        ? new MessageEvent("snapshot", {
          data: JSON.stringify(payload),
          origin: lastSnapOrigin || location.origin,
          lastEventId: lastSnapEventId || "",
        })
        : fallbackRawEvent;
      if (!msg) return;
      for (const listener of snapshotListeners) {
        if (typeof listener === "function") listener.call(stream, msg);
        else if (listener && typeof listener.handleEvent === "function") listener.handleEvent(msg);
      }
    }

    function queryPacerState() {
      let hasPending = false;
      let hasPendingPreMapCombat = false;
      let hasPendingMapTransition = false;
      for (const ctrl of eventControllers) {
        if (ctrl.closed || !ctrl.pacer) continue;
        if (ctrl.pacer.hasPending()) hasPending = true;
        if (typeof ctrl.pacer.hasPendingPreMapCombat === "function" && ctrl.pacer.hasPendingPreMapCombat()) {
          hasPendingPreMapCombat = true;
        }
        if (typeof ctrl.pacer.hasPendingMapTransition === "function" && ctrl.pacer.hasPendingMapTransition()) {
          hasPendingMapTransition = true;
        }
      }
      return { hasPending, hasPendingPreMapCombat, hasPendingMapTransition };
    }

    return {
      registerEventController(ctrl) {
        eventControllers.add(ctrl);
      },
      unregisterEventController(ctrl) {
        eventControllers.delete(ctrl);
      },
      registerSnapshotListener(listener) {
        snapshotListeners.add(listener);
      },
      unregisterSnapshotListener(listener) {
        snapshotListeners.delete(listener);
      },
      onRawSnapshot(rawEvent) {
        lastSnapOrigin = rawEvent.origin || location.origin;
        lastSnapEventId = rawEvent.lastEventId || "";
        if (!gate) {
          dispatchToSnapshotListeners(null, rawEvent);
          return;
        }
        let parsed;
        try {
          parsed = JSON.parse(rawEvent.data);
        } catch {
          dispatchToSnapshotListeners(null, rawEvent);
          return;
        }
        const ps = queryPacerState();
        const res = gate.onIncomingSnapshot(parsed, {
          now: performance.now(),
          smoothEnabled: watchSmoothEnabled,
          hidden: document.hidden,
          hasPendingPreMapCombat: ps.hasPendingPreMapCombat,
          hasPendingMapTransition: ps.hasPendingMapTransition,
        });
        if (!res || res.payload === parsed) {
          dispatchToSnapshotListeners(null, rawEvent);
        } else {
          dispatchToSnapshotListeners(res.payload);
        }
      },
      onEventsDelivered(eventsBatch) {
        if (!gate) return;
        const ps = queryPacerState();
        const releasePayload = gate.onDeliveredEvents(eventsBatch, {
          now: performance.now(),
          hasPending: ps.hasPending,
          hasPendingMapTransition: ps.hasPendingMapTransition,
          hasPendingPreMapCombat: ps.hasPendingPreMapCombat,
        });
        if (releasePayload) dispatchToSnapshotListeners(releasePayload);
      },
      onPacerDrained() {
        if (!gate || !gate.holding) return;
        const ps = queryPacerState();
        if (ps.hasPending && ps.hasPendingPreMapCombat) return;
        const releasePayload = gate.flush();
        if (releasePayload) dispatchToSnapshotListeners(releasePayload);
      },
      flush() {
        if (!gate) return;
        const releasePayload = gate.flush();
        if (releasePayload) dispatchToSnapshotListeners(releasePayload);
      },
      pushAuthoritativeView(view) {
        if (!view || typeof view !== "object" || !view.snapshot || typeof view.snapshot !== "object") return;
        const payload = {
          snapshot: view.snapshot,
          commandRevision: Number(view.commandRevision),
          backlogMs: Number.isFinite(Number(view.backlogMs)) ? Number(view.backlogMs) : 0,
        };
        if (view.settledAtMs !== undefined) payload.settledAtMs = view.settledAtMs;
        if (view.running !== undefined) payload.running = view.running;
        this.onRawSnapshot(new MessageEvent("snapshot", {
          data: JSON.stringify(payload),
          origin: lastSnapOrigin || location.origin,
          lastEventId: lastSnapEventId || "",
        }));
      },
      close() {
        snapshotListeners.clear();
        eventControllers.clear();
        if (gate) gate.reset();
      },
    };
  }

  function createStreamPacerController(stream, listener, mapSync = null) {
    const PacerClass = globalThis.WatchSmoothPacer?.TimelinePacer;
    const pacer = PacerClass ? new PacerClass({enabled: watchSmoothEnabled}) : null;
    const ctrl = {
      pacer,
      closed: false,
      rafId: 0,
      fallbackTimer: 0,
      lastOrigin: location.origin,
      lastEventId: "",
      deliver(eventsBatch) {
        if (ctrl.closed || !eventsBatch || !eventsBatch.length) return;
        const synthetic = new MessageEvent("events", {
          data: JSON.stringify(eventsBatch),
          origin: ctrl.lastOrigin || location.origin,
          lastEventId: ctrl.lastEventId || "",
        });
        if (typeof listener === "function") listener.call(stream, synthetic);
        else if (listener && typeof listener.handleEvent === "function") listener.handleEvent(synthetic);
        noteDeliveredEventsForCleanup(eventsBatch);
        if (mapSync) mapSync.onEventsDelivered(eventsBatch);
      },
      stopTimers() {
        if (ctrl.rafId) {
          cancelAnimationFrame(ctrl.rafId);
          ctrl.rafId = 0;
        }
        if (ctrl.fallbackTimer) {
          clearTimeout(ctrl.fallbackTimer);
          ctrl.fallbackTimer = 0;
        }
      },
      tick() {
        if (ctrl.closed || !ctrl.pacer) {
          ctrl.stopTimers();
          return;
        }
        if (!watchSmoothEnabled || document.hidden) {
          ctrl.flush();
          return;
        }
        ensureWatchStage3DPatched(false);
        const now = performance.now();
        syncWatch2DStage(now);
        const due = ctrl.pacer.step(now);
        for (const batch of due) ctrl.deliver(batch);
        syncWatch2DStage(performance.now());
        if (ctrl.pacer.hasPending() && !ctrl.closed) {
          ctrl.schedule();
        } else {
          ctrl.stopTimers();
          if (mapSync) mapSync.onPacerDrained();
        }
      },
      schedule() {
        if (ctrl.closed || !ctrl.pacer || !ctrl.pacer.hasPending()) return;
        if (!ctrl.rafId) {
          ctrl.rafId = requestAnimationFrame(() => {
            ctrl.rafId = 0;
            ctrl.tick();
          });
        }
        if (!ctrl.fallbackTimer) {
          ctrl.fallbackTimer = setTimeout(() => {
            ctrl.fallbackTimer = 0;
            ctrl.tick();
          }, 250);
        }
      },
      onRawEvent(rawEvent) {
        if (ctrl.closed) return;
        ctrl.lastOrigin = rawEvent.origin || location.origin;
        ctrl.lastEventId = rawEvent.lastEventId || "";
        if (!ctrl.pacer || !watchSmoothEnabled || document.hidden) {
          ctrl.flush();
          ensureWatchStage3DPatched(false);
          if (typeof listener === "function") listener.call(stream, rawEvent);
          else if (listener && typeof listener.handleEvent === "function") listener.handleEvent(rawEvent);
          try {
            const passthroughParsed = JSON.parse(rawEvent.data);
            if (Array.isArray(passthroughParsed) && passthroughParsed.length > 0) {
              noteDeliveredEventsForCleanup(passthroughParsed);
              if (mapSync) mapSync.onEventsDelivered(passthroughParsed);
            }
          } catch {}
          return;
        }
        if (!speedAlignedForEnable) {
          syncGameTextSpeed(true, false);
        }
        ensureWatchStage3DPatched(false);
        let parsed;
        try {
          parsed = JSON.parse(rawEvent.data);
        } catch {
          if (typeof listener === "function") listener.call(stream, rawEvent);
          else if (listener && typeof listener.handleEvent === "function") listener.handleEvent(rawEvent);
          return;
        }
        if (!Array.isArray(parsed) || parsed.length === 0) {
          if (typeof listener === "function") listener.call(stream, rawEvent);
          else if (listener && typeof listener.handleEvent === "function") listener.handleEvent(rawEvent);
          return;
        }
        const immediate = ctrl.pacer.enqueue(parsed, performance.now());
        for (const batch of immediate) ctrl.deliver(batch);
        syncWatch2DStage(performance.now());
        if (ctrl.pacer.hasPending()) {
          ctrl.schedule();
        } else {
          ctrl.stopTimers();
          if (mapSync) mapSync.onPacerDrained();
        }
      },
      flush() {
        ctrl.stopTimers();
        if (ctrl.closed || !ctrl.pacer) return;
        const combined = ctrl.pacer.flushAll();
        if (combined.length) ctrl.deliver(combined);
        if (mapSync) mapSync.flush();
      },
      close() {
        ctrl.closed = true;
        ctrl.stopTimers();
        if (ctrl.pacer) ctrl.pacer.reset();
        resetPendingMobCleanup();
        if (mapSync) mapSync.unregisterEventController(ctrl);
        activeStreamControllers.delete(ctrl);
      },
    };
    if (mapSync) mapSync.registerEventController(ctrl);
    activeStreamControllers.add(ctrl);
    return ctrl;
  }

  function forward(message) {
    if (message.type === "snapshot") latestSnapshotMsg = message;
    else if (message.type === "guard") latestGuardMsg = message;
    else if (message.type === "characters") latestCharsMsg = message;
    window.postMessage({source: "ro-vault-log-stream", ...message}, location.origin);
  }
  document.addEventListener("visibilitychange", () => {
    clearTimeout(hiddenReleaseTimer);
    if (document.hidden) {
      flushAllStreamControllers();
      hiddenReleaseTimer = setTimeout(() => {
        if (document.hidden) {
          latestSnapshotMsg = null;
          latestCharsMsg = null;
        }
      }, 60000);
    }
  });
  window.addEventListener("message", event => {
    if (event.source !== window || event.origin !== location.origin) return;
    if (event.data?.source === "ro-vault:watch-smooth-setting") {
      setWatchSmoothEnabled(event.data.enabled !== false);
      return;
    }
    if (event.data?.source === "ro-vault:ro-damage-fx-setting") {
      setRoDamageFxEnabled(event.data.enabled !== false);
      return;
    }
    if (event.data?.source === "ro-vault:ro-crit-shake-setting") {
      setRoCritShakeEnabled(event.data.enabled !== false);
      return;
    }
    if (event.data?.source === "ro-vault-cmd-view" && event.data?.view && typeof event.data.view === "object") {
      const cid = String(event.data.characterId || "");
      const view = event.data.view;
      const snap = view.snapshot && typeof view.snapshot === "object" ? view.snapshot : null;
      if (snap) {
        const rev = Number(view.commandRevision);
        if (cid && Number.isFinite(rev)) {
          const prevRev = lastCmdRevByChar.get(cid);
          if (prevRev === undefined || rev > prevRev) lastCmdRevByChar.set(cid, rev);
        }
        forward({type: "snapshot", characterId: cid || characterId, snapshot: snap});
        if (cid) {
          const syncs = activeMapSyncsByChar.get(cid);
          if (syncs) {
            const effectiveRev = Number.isFinite(rev) ? rev : (lastCmdRevByChar.get(cid) ?? 0);
            const syncView = Number.isFinite(rev) ? view : { ...view, commandRevision: effectiveRev };
            for (const ms of syncs) {
              try { ms.pushAuthoritativeView(syncView); } catch {}
            }
          }
        }
      }
      return;
    }
    if (event.data?.source !== "ro-vault-ctx-req" || event.data?.type !== "sync") return;
    if (latestCharsMsg) window.postMessage({source: "ro-vault-log-stream", ...latestCharsMsg}, location.origin);
    if (latestGuardMsg) window.postMessage({source: "ro-vault-log-stream", ...latestGuardMsg}, location.origin);
    if (latestSnapshotMsg) window.postMessage({source: "ro-vault-log-stream", ...latestSnapshotMsg}, location.origin);
  });
  function eventReply(id, data, transport, lastEventId = "") {
    if (typeof data !== "string" || data.length > 2000000) return;
    characterId = id;
    forward({type: "events", characterId: id, data, transport, lastEventId});
  }
  const NativeEventSource = window.EventSource;
  const nativeAddEventListener = NativeEventSource.prototype.addEventListener;
  const nativeRemoveEventListener = NativeEventSource.prototype.removeEventListener;
  const nativeClose = NativeEventSource.prototype.close;

  window.EventSource = new Proxy(NativeEventSource, {
    construct(target, args, newTarget) {
      const stream = Reflect.construct(target, args, newTarget);
      try {
        const url = new URL(String(args[0]), location.href);
        const match = url.pathname.match(/^\/api\/characters\/([^/]+)\/stream$/);
        if (url.origin === location.origin && match) {
          characterId = match[1];
          // Extension's own log capture always listens directly on the native stream (unpaced)
          nativeAddEventListener.call(stream, "events", event => eventReply(match[1], event.data || "", "SSE", event.lastEventId || ""));
          nativeAddEventListener.call(stream, "snapshot", event => {
            try {
              if (document.hidden) return;
              const now = Date.now();
              if (now - lastSseSnapAt < SSE_SNAP_THROTTLE_MS) return;
              lastSseSnapAt = now;
              if (typeof event.data === "string" && event.data.length <= 2000000) {
                const parsed = JSON.parse(event.data);
                const snap = parsed && typeof parsed === "object" ? (parsed.snapshot || parsed) : null;
                if (snap && typeof snap === "object") {
                  const cid = match[1];
                  const rev = Number(parsed?.commandRevision);
                  if (Number.isFinite(rev)) {
                    const knownRev = lastCmdRevByChar.get(cid);
                    if (knownRev !== undefined && rev < knownRev) return;
                    if (knownRev === undefined || rev > knownRev) lastCmdRevByChar.set(cid, rev);
                  }
                  let mergedSnap = snap;
                  const prevSnap = latestSnapshotMsg && String(latestSnapshotMsg.characterId) === String(cid)
                    ? latestSnapshotMsg.snapshot
                    : null;
                  const keptKeys = Array.isArray(parsed?.kept) ? parsed.kept : [];
                  if (prevSnap && typeof prevSnap === "object") {
                    const preserve = new Set([...keptKeys, "config", "profiles", "stats"]);
                    let patched = false;
                    for (const k of preserve) {
                      if (mergedSnap[k] === undefined && prevSnap[k] !== undefined) {
                        if (!patched) { mergedSnap = { ...mergedSnap }; patched = true; }
                        mergedSnap[k] = prevSnap[k];
                      }
                    }
                  }
                  const fullMsg = {type: "snapshot", characterId: cid, snapshot: mergedSnap, ...(keptKeys.length ? {kept: keptKeys} : {})};
                  latestSnapshotMsg = fullMsg;
                  // Avoid structuredCloning unchanged multi-thousand-item config/profiles every SSE tick
                  let wireSnap = snap;
                  if (prevSnap && typeof prevSnap === "object") {
                    const lightPreserve = new Set(keptKeys.filter(k => k !== "config" && k !== "profiles"));
                    lightPreserve.add("stats");
                    let lightPatched = false;
                    for (const k of lightPreserve) {
                      if (wireSnap[k] === undefined && prevSnap[k] !== undefined) {
                        if (!lightPatched) { wireSnap = { ...wireSnap }; lightPatched = true; }
                        wireSnap[k] = prevSnap[k];
                      }
                    }
                  }
                  window.postMessage({
                    source: "ro-vault-log-stream",
                    type: "snapshot",
                    characterId: cid,
                    snapshot: wireSnap,
                    ...(keptKeys.length ? {kept: keptKeys} : {}),
                  }, location.origin);
                }
              }
            } catch (error) {}
          });

          // Pace the game's own "events" listener smoothly along real simulation time
          // and hold Watch Mode's snapshot.mapId until buffered pre-switch combat finishes
          const mapSync = createStreamMapSync(stream);
          let charSyncSet = activeMapSyncsByChar.get(match[1]);
          if (!charSyncSet) {
            charSyncSet = new Set();
            activeMapSyncsByChar.set(match[1], charSyncSet);
          }
          charSyncSet.add(mapSync);
          const listenerControllers = new Map();
          let snapshotNativeBound = false;
          const nativeSnapshotProxy = event => mapSync.onRawSnapshot(event);

          stream.addEventListener = function(type, listener, options) {
            if (type === "events" && (typeof listener === "function" || (listener && typeof listener.handleEvent === "function"))) {
              if (listenerControllers.has(listener)) return;
              const ctrl = createStreamPacerController(stream, listener, mapSync);
              const wrapped = event => ctrl.onRawEvent(event);
              listenerControllers.set(listener, {ctrl, wrapped});
              return nativeAddEventListener.call(this, type, wrapped, options);
            }
            if (type === "snapshot" && (typeof listener === "function" || (listener && typeof listener.handleEvent === "function"))) {
              mapSync.registerSnapshotListener(listener);
              if (!snapshotNativeBound) {
                snapshotNativeBound = true;
                nativeAddEventListener.call(this, "snapshot", nativeSnapshotProxy, options);
              }
              return;
            }
            return nativeAddEventListener.call(this, type, listener, options);
          };
          stream.removeEventListener = function(type, listener, options) {
            if (type === "events" && listenerControllers.has(listener)) {
              const entry = listenerControllers.get(listener);
              listenerControllers.delete(listener);
              entry.ctrl.close();
              return nativeRemoveEventListener.call(this, type, entry.wrapped, options);
            }
            if (type === "snapshot") {
              mapSync.unregisterSnapshotListener(listener);
              return;
            }
            return nativeRemoveEventListener.call(this, type, listener, options);
          };
          stream.close = function() {
            for (const entry of listenerControllers.values()) {
              entry.ctrl.close();
            }
            listenerControllers.clear();
            const set = activeMapSyncsByChar.get(match[1]);
            if (set) {
              set.delete(mapSync);
              if (!set.size) activeMapSyncsByChar.delete(match[1]);
            }
            mapSync.close();
            return nativeClose.call(this);
          };
        }
      } catch (error) {}
      return stream;
    }
  });

  const nativeFetch = window.fetch;
  window.fetch = new Proxy(nativeFetch, {
    apply(target, thisArg, args) {
      const result = Reflect.apply(target, thisArg, args);
      try {
        const url = new URL(typeof args[0] === "string" || args[0] instanceof URL ? String(args[0]) : args[0].url, location.href);
        const match = url.pathname.match(/^\/api\/characters\/([^/]+)\/events$/);
        if (url.origin === location.origin && match) {
          characterId = match[1];
          result.then(response => {
            if (!response.ok) return;
            return response.clone().json().then(payload => {
              const events = Array.isArray(payload) ? payload : payload.events;
              if (Array.isArray(events)) eventReply(match[1], JSON.stringify(events), "fetch");
            });
          }).catch(() => {});
        } else if (url.origin === location.origin) {
          const snapMatch = url.pathname.match(/^\/api\/characters\/([^/]+)(?:\/commands)?$/);
          if (snapMatch) {
            characterId = snapMatch[1];
            result.then(response => {
              if (!response.ok) return;
              return response.clone().json().then(payload => {
                const view = payload?.view && typeof payload.view === "object" ? payload.view : null;
                const snap = (view?.snapshot && typeof view.snapshot === "object")
                  ? view.snapshot
                  : (payload?.snapshot && typeof payload.snapshot === "object" ? payload.snapshot : null);
                if (snap) {
                  const rev = Number(view?.commandRevision ?? payload?.commandRevision);
                  if (Number.isFinite(rev)) {
                    const prevRev = lastCmdRevByChar.get(snapMatch[1]);
                    if (prevRev === undefined || rev > prevRev) lastCmdRevByChar.set(snapMatch[1], rev);
                  }
                  forward({type: "snapshot", characterId: snapMatch[1], snapshot: snap});
                }
              });
            }).catch(() => {});
          } else if (url.pathname === "/api/account/item-guard") {
            let guardWrite = null;
            if (args[1]?.method?.toUpperCase() === "POST" && typeof args[1].body === "string") {
              const body = JSON.parse(args[1].body);
              if ((body?.op === "fav" || body?.op === "lock") && body.ids?.length === 1 && typeof body.on === "boolean") {
                guardWrite = { op: body.op, itemId: Number(body.ids[0]), on: body.on };
              }
            }
            result.then(async response => {
              const payload = response.ok ? await response.clone().json() : null;
              const guard = payload?.guard && typeof payload.guard === "object" ? payload.guard : null;
              if (guard) forward({type: "guard", guard});
              if (guardWrite) forward({type: "guard-write", ...guardWrite, guard});
            }).catch(() => {
              if (guardWrite) forward({type: "guard-write", ...guardWrite, guard: null});
            });
          } else if (url.pathname === "/api/characters") {
            result.then(response => {
              if (!response.ok) return;
              return response.clone().json().then(payload => {
                if (Array.isArray(payload?.characters)) {
                  forward({type: "characters", characters: payload.characters});
                }
              });
            }).catch(() => {});
          }
        }
      } catch (error) {}
      return result;
    }
  });

  // Observe the game's rendered battle lines, preserving its own text and categories.
  const seen = new WeakMap();
  function capture(node) {
    if (!(node instanceof Element)) return;
    const lines = node.matches(".log-line") ? [node] : node.querySelectorAll(".log-line");
    for (const line of lines) {
      const container = line.closest('.log-window[role="log"]');
      if (!container || container.hasAttribute("aria-label")) continue;
      const text = line.textContent.trim();
      if (!text || seen.get(line) === text) continue;
      seen.set(line, text);
      let gameLog;
      const fiberKey = Object.keys(line).find(key => key.startsWith("__reactFiber"));
      let fiber = fiberKey ? line[fiberKey] : null;
      for (let depth = 0; fiber && depth < 8; depth++, fiber = fiber.return) {
        const candidate = fiber.memoizedProps?.l;
        if (candidate && typeof candidate.text === "string" && text.includes(candidate.text)) {
          gameLog = candidate;
          break;
        }
      }
      forward({
        type: "display",
        characterId,
        text,
        lineId: gameLog?.id ?? crypto.randomUUID(),
        seq: Number.isFinite(gameLog?.id) ? Math.floor(gameLog.id / 8) : null,
        category: gameLog?.cat,
        tone: gameLog?.tone,
        wallMs: gameLog?.wall
      });
    }
  }
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === "characterData") {
        const line = record.target.parentElement?.closest?.(".log-line");
        if (line) capture(line);
      } else {
        const targetEl = record.target instanceof Element ? record.target : null;
        if (targetEl && targetEl.closest('.log-window[role="log"]')) {
          const nearLine = targetEl.closest(".log-line");
          if (nearLine) capture(nearLine);
          for (const node of record.addedNodes) {
            if (node instanceof Element) capture(node);
          }
        } else {
          for (const node of record.addedNodes) {
            if (node instanceof Element && (node.matches('.log-window[role="log"], .log-line') || node.querySelector?.('.log-window[role="log"]'))) {
              capture(node);
            }
          }
        }
      }
    }
  }).observe(document, {subtree: true, childList: true, characterData: true});
  if (document.documentElement) capture(document.documentElement);
})();
