// IndexedDB-backed Endless Tower simulation history (retains latest 10 runs + 2-run side-by-side comparison)

const DB_NAME = "ro-idle-tower-history-v1";
const STORE_NAME = "runs";
const FALLBACK_KEY = "ro-idle-tower-history-fallback-v1";
const MAX_HISTORY_RECORDS = 10;

let dbPromise = null;

function hasIndexedDb() {
  return typeof indexedDB !== "undefined" && indexedDB !== null;
}

function openDb() {
  if (!hasIndexedDb()) return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = new Promise(resolve => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: "id" });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

function compactResultForStorage(result) {
  const runs = (result?.runs || []).map((r, idx) => ({
    trial: r.trial,
    seed: r.seed,
    outcome: r.outcome,
    highestClearedFloor: r.highestClearedFloor,
    stoppedAtFloor: r.stoppedAtFloor,
    totalElapsedMs: r.totalElapsedMs,
    totalSteps: r.totalSteps,
    totalDeaths: r.totalDeaths,
    stopReasonText: r.stopReasonText,
    members: (r.members || []).map(m => ({
      id: m.id,
      name: m.name,
      rawName: m.rawName,
      job: m.job,
      baseLv: m.baseLv,
      aliveAtEnd: m.aliveAtEnd,
      startWeightPercent: m.startWeightPercent,
      damageDealt: m.damageDealt,
      dps: m.dps,
      damageShare: m.damageShare,
      damageTaken: m.damageTaken,
      healingDone: m.healingDone,
      kills: m.kills,
      deaths: m.deaths,
      revivesGiven: m.revivesGiven,
      consumablesUsed: m.consumablesUsed || [],
      supplyLedger: m.supplyLedger || [],
      sharpShootingSpStarvedRatio: m.sharpShootingSpStarvedRatio,
    })),
    floors: (r.floors || []).map(f => ({
      floor: f.floor,
      segmentFrom: f.segmentFrom,
      segmentTo: f.segmentTo,
      isBossFloor: f.isBossFloor,
      bossNames: f.bossNames || [],
      mobTotal: f.mobTotal,
      status: f.status,
      elapsedMs: f.elapsedMs,
      damageDealt: f.damageDealt,
      damageTaken: f.damageTaken,
      healingDone: f.healingDone,
      deaths: f.deaths || [],
      revives: f.revives || [],
      hitStats: f.hitStats,
      stallReasons: f.stallReasons,
      stallCounts: f.stallCounts,
      remainingMobs: f.remainingMobs,
      aliveAfter: f.aliveAfter,
      steps: f.steps,
      logTotal: f.logTotal,
      // Retain only compact key events on trial 0 so IndexedDB stays fast and small
      logs: idx === 0 ? (f.logs || []).filter(l => l.key).slice(0, 80) : [],
    })),
  }));
  return {
    startFloor: result.startFloor,
    endFloor: result.endFloor,
    trials: result.trials,
    partySize: result.partySize,
    minAlive: result.minAlive,
    infiniteSupplies: Boolean(result.infiniteSupplies),
    refillEveryNFloors: Number(result.refillEveryNFloors || 0),
    floor100Thorns: Boolean(result.floor100Thorns),
    logMode: result.logMode || "standard",
    summary: result.summary,
    runs,
  };
}

export function buildHistoryRecord(result, partyNames = []) {
  const compact = compactResultForStorage(result);
  const firstRun = compact.runs[0] || {};
  const supplyLabel = compact.infiniteSupplies
    ? "無限補給"
    : (compact.refillEveryNFloors > 0
      ? (compact.refillEveryNFloors === 25 ? "分段點回補" : `每${compact.refillEveryNFloors}樓補`)
      : "單趟帶量");
  return {
    id: `th_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    savedAt: Date.now(),
    label: `${compact.startFloor}–${compact.endFloor}F · ${compact.partySize}人 · ${supplyLabel}`,
    partyNames: partyNames.slice(0, 12),
    outcome: firstRun.outcome || "unknown",
    highestClearedFloor: firstRun.highestClearedFloor ?? 0,
    stoppedAtFloor: firstRun.stoppedAtFloor ?? null,
    clearRate: compact.summary?.clearRate ?? (firstRun.outcome === "cleared" ? 1 : 0),
    avgElapsedMs: compact.summary?.avgElapsedMs ?? firstRun.totalElapsedMs ?? 0,
    avgDeaths: compact.summary?.avgDeaths ?? firstRun.totalDeaths ?? 0,
    result: compact,
  };
}

function loadFallbackList() {
  try {
    const raw = JSON.parse(localStorage.getItem(FALLBACK_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function saveFallbackList(list) {
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(list.slice(0, MAX_HISTORY_RECORDS)));
  } catch {}
}

export async function listTowerRunHistory() {
  const db = await openDb();
  if (!db) {
    return loadFallbackList().sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0)).slice(0, MAX_HISTORY_RECORDS);
  }
  return new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? req.result : [];
        list.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
        resolve(list.slice(0, MAX_HISTORY_RECORDS));
      };
      req.onerror = () => resolve(loadFallbackList());
    } catch {
      resolve(loadFallbackList());
    }
  });
}

export async function saveTowerRunHistory(result, partyNames = []) {
  const rec = buildHistoryRecord(result, partyNames);
  const db = await openDb();
  if (!db) {
    const next = [rec, ...loadFallbackList()].slice(0, MAX_HISTORY_RECORDS);
    saveFallbackList(next);
    return rec;
  }
  await new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.put(rec);
      const allReq = store.getAll();
      allReq.onsuccess = () => {
        const list = (allReq.result || []).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
        for (const extra of list.slice(MAX_HISTORY_RECORDS)) {
          store.delete(extra.id);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
  return rec;
}

export async function clearTowerRunHistory() {
  saveFallbackList([]);
  const db = await openDb();
  if (!db) return;
  await new Promise(resolve => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function compareTowerRuns(recA, recB) {
  if (!recA?.result || !recB?.result) return null;
  const runA = recA.result.runs?.[0];
  const runB = recB.result.runs?.[0];
  if (!runA || !runB) return null;

  const memMapA = new Map((runA.members || []).map(m => [m.name, m]));
  const memMapB = new Map((runB.members || []).map(m => [m.name, m]));
  const allNames = [...new Set([...memMapA.keys(), ...memMapB.keys()])];

  const memberDiffs = allNames.map(name => {
    const a = memMapA.get(name);
    const b = memMapB.get(name);
    return {
      name,
      job: b?.job || a?.job || "",
      dmgA: a?.damageDealt ?? 0,
      dmgB: b?.damageDealt ?? 0,
      dmgDelta: (b?.damageDealt ?? 0) - (a?.damageDealt ?? 0),
      dpsA: a?.dps ?? 0,
      dpsB: b?.dps ?? 0,
      dpsDelta: (b?.dps ?? 0) - (a?.dps ?? 0),
      takenA: a?.damageTaken ?? 0,
      takenB: b?.damageTaken ?? 0,
      takenDelta: (b?.damageTaken ?? 0) - (a?.damageTaken ?? 0),
      deathsA: a?.deaths ?? 0,
      deathsB: b?.deaths ?? 0,
      deathsDelta: (b?.deaths ?? 0) - (a?.deaths ?? 0),
    };
  });

  return {
    a: {
      id: recA.id,
      label: recA.label,
      savedAt: recA.savedAt,
      highestFloor: runA.highestClearedFloor,
      elapsedMs: runA.totalElapsedMs,
      deaths: runA.totalDeaths,
      clearRate: recA.clearRate,
      outcome: runA.outcome,
    },
    b: {
      id: recB.id,
      label: recB.label,
      savedAt: recB.savedAt,
      highestFloor: runB.highestClearedFloor,
      elapsedMs: runB.totalElapsedMs,
      deaths: runB.totalDeaths,
      clearRate: recB.clearRate,
      outcome: runB.outcome,
    },
    deltas: {
      highestFloor: (runB.highestClearedFloor ?? 0) - (runA.highestClearedFloor ?? 0),
      elapsedMs: (runB.totalElapsedMs ?? 0) - (runA.totalElapsedMs ?? 0),
      deaths: (runB.totalDeaths ?? 0) - (runA.totalDeaths ?? 0),
      clearRatePct: Math.round(((recB.clearRate ?? 0) - (recA.clearRate ?? 0)) * 100),
    },
    memberDiffs,
  };
}
