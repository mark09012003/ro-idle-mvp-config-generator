// Shared RO Idle Engine Worker Client + Zero-DPS Diagnostics (Batch 4: 4-1, 4-2, 4-7)

export const SITE_ASSET_VERSION = "20261208-rec27";
export const EXPECTED_ENGINE_VERSION = "437d2fe09-rec22";

const NO_SNAPSHOT_ACTIONS = new Set([
  "targets",
  "builder",
  "mobSkills",
  "towerCatalog",
  "simulateTower",
  "suggestTowerSettings",
  "copyTowerFromIdle",
]);

/**
 * Creates a task-safe engine client with dedicated tower worker isolation:
 * - Cancelling a heavy tower run NEVER rejects unrelated queued DPS/stats tasks.
 * - Worker errors on heavy `simulateTower` NEVER fall back to main thread (prevents UI freeze).
 * - Optional version handshake notifies the page if a cached engine mismatches expectedEngineVersion.
 */
export function createEngineClient({
  workerUrl,
  engineUrl,
  getSnapshot,
  expectedEngineVersion = EXPECTED_ENGINE_VERSION,
  onVersionMismatch = null,
}) {
  let mainWorker = null;
  let towerWorker = null;
  let useDirectMain = false;
  let directEnginePromise = null;
  let sequence = 0;
  let versionChecked = false;
  const mainRequests = new Map();
  const towerRequests = new Map();

  async function loadDirectEngine() {
    if (!directEnginePromise) {
      directEnginePromise = import(engineUrl);
    }
    return directEnginePromise;
  }

  async function runDirect(action, options, extra) {
    if (action === "simulateTower") {
      throw new Error("背景計算執行緒發生錯誤，已取消 12 人終結塔主執行緒備援以避免凍結瀏覽器，請重新整理頁面後再試。");
    }
    const eng = await loadDirectEngine();
    const snap = getSnapshot?.();
    const map = {
      targets: () => eng.targets,
      builder: () => eng.builderCatalog(),
      towerCatalog: () => eng.towerCatalog?.(),
      suggestTowerSettings: () => eng.suggestTowerSettings?.(options.snapshot, options.partySize),
      copyTowerFromIdle: () => eng.copyTowerFromIdle?.(options.snapshot),
      skills: () => eng.attackSkills(snap),
      scenario: () => eng.scenarioCatalog(snap),
      equipment: () => eng.equipmentCatalog?.(snap),
      character: () => eng.previewCharacter(snap, options.scenario, options.mode, options.monsterId),
      mobSkills: () => eng.monsterSkills(options.monsterId),
      testMobSkill: () => eng.testMonsterSkill(snap, options),
      testSkill: () => eng.testPlayerSkill(snap, options),
      recommendOneStep: () => eng.recommendOneStep?.(snap, options),
      simulate: () => eng.simulate(snap, options),
    };
    if (!map[action]) throw new Error(`未知的引擎指令：${action}`);
    return map[action]();
  }

  function checkVersionFromResult(action, result) {
    if (versionChecked || !expectedEngineVersion || !onVersionMismatch) return;
    if (action === "towerCatalog" && result?.engineVersion) {
      versionChecked = true;
      if (result.engineVersion !== expectedEngineVersion) {
        onVersionMismatch(result.engineVersion, expectedEngineVersion);
      }
    }
  }

  function fallbackMainToDirect() {
    useDirectMain = true;
    mainWorker?.terminate();
    mainWorker = null;
    const pending = [...mainRequests.values()];
    mainRequests.clear();
    for (const task of pending) {
      clearTimeout(task.timeout);
      runDirect(task.action, task.options, task.extra).then(task.resolve, task.reject);
    }
  }

  function getMainWorker() {
    if (mainWorker) return mainWorker;
    mainWorker = new Worker(workerUrl, {type: "module"});
    mainWorker.onmessage = ({data}) => {
      const task = mainRequests.get(data.id);
      if (!task) return;
      if (data.progress) {
        task.extra?.onProgress?.(data.progress);
        return;
      }
      mainRequests.delete(data.id);
      clearTimeout(task.timeout);
      if (data.error) task.reject(new Error(data.error));
      else {
        checkVersionFromResult(task.action, data.result);
        task.resolve(data.result);
      }
    };
    mainWorker.onerror = () => fallbackMainToDirect();
    return mainWorker;
  }

  function getTowerWorker() {
    if (towerWorker) return towerWorker;
    towerWorker = new Worker(workerUrl, {type: "module"});
    towerWorker.onmessage = ({data}) => {
      const task = towerRequests.get(data.id);
      if (!task) return;
      if (data.progress) {
        task.extra?.onProgress?.(data.progress);
        return;
      }
      towerRequests.delete(data.id);
      clearTimeout(task.timeout);
      if (data.error) task.reject(new Error(data.error));
      else task.resolve(data.result);
    };
    towerWorker.onerror = () => {
      cancelTower("終結塔模擬執行緒異常中止（未降級至主執行緒以避免卡死），請重試或減少模擬次數。");
    };
    return towerWorker;
  }

  function cancelTower(message = "已中止魔物終結塔模擬。") {
    towerWorker?.terminate();
    towerWorker = null;
    for (const task of towerRequests.values()) {
      clearTimeout(task.timeout);
      task.reject(new Error(message));
    }
    towerRequests.clear();
  }

  function cancelTask(id, message = "模擬任務已取消。") {
    if (towerRequests.has(id)) {
      cancelTower(message);
      return;
    }
    const task = mainRequests.get(id);
    if (!task) return;
    mainRequests.delete(id);
    clearTimeout(task.timeout);
    task.reject(new Error(message));
  }

  function call(action, options, extra) {
    const isTowerHeavy = action === "simulateTower";
    if (!isTowerHeavy && useDirectMain) {
      return runDirect(action, options, extra).then(res => {
        checkVersionFromResult(action, res);
        return res;
      });
    }
    return new Promise((resolve, reject) => {
      let thread;
      try {
        thread = isTowerHeavy ? getTowerWorker() : getMainWorker();
      } catch {
        if (isTowerHeavy) {
          reject(new Error("瀏覽器不支援背景計算執行緒（Web Worker），無法安全執行 12 人終結塔模擬。"));
          return;
        }
        useDirectMain = true;
        runDirect(action, options, extra).then(resolve, reject);
        return;
      }
      const id = ++sequence;
      const pool = isTowerHeavy ? towerRequests : mainRequests;
      const timeoutMs = extra?.timeoutMs ?? (isTowerHeavy ? 180000 : 25000);
      const timeout = setTimeout(() => {
        if (isTowerHeavy) {
          cancelTower("終結塔模擬逾時，請縮小樓層範圍或降低模擬次數。");
        } else {
          cancelTask(id, "本機試算逾時，請改用較短的模擬時間。");
        }
      }, timeoutMs);
      pool.set(id, {resolve, reject, timeout, action, options, extra});
      const noSnap = NO_SNAPSHOT_ACTIONS.has(action);
      thread.postMessage({id, action, snapshot: noSnap ? undefined : getSnapshot?.(), options});
    });
  }

  return {
    call,
    cancelTower,
    cancelTask,
  };
}

/**
 * Produces a clear first-line diagnosis when DPS is 0 (4-7) plus full combat multiplier details.
 */
export function buildDpsDiagnostics(result, {elementMap = {}, raceMap = {}, sizeMap = {}, fmt = n => String(n)} = {}) {
  const {monster, panel} = result || {};
  if (!panel) return {zeroReason: null, breakdown: ""};
  const atkEl = elementMap[panel.element] ?? panel.element ?? "無";
  const tgtEl = elementMap[panel.elementTarget] ?? panel.elementTarget ?? "無";
  const tgtElLv = panel.elementLvTarget ?? 1;
  const hitRate = Number(panel.hit ?? 0);
  const missRate = Math.max(0, 100 - hitRate);
  const modPct = Number(panel.modifier ?? 100);
  const cardRate = Number(panel.cardRate ?? 1);
  const raceLabel = raceMap[monster?.race] ?? monster?.race ?? "";
  const sizeLabel = sizeMap[monster?.size] ?? monster?.size ?? "";

  let zeroReason = null;
  if (!(result.dps > 0)) {
    if (modPct <= 0) {
      zeroReason = `屬性無效（0%）：「${atkEl}屬性」對「${tgtEl} ${tgtElLv}」傷害倍率為 0%，請改用屬性附加、屬性武器或屬性箭矢。`;
    } else if (hitRate <= 5) {
      zeroReason = `命中過低（打不到）：命中率僅 ${fmt(hitRate)}%（Miss ${fmt(missRate)}%），請提高 DEX／HIT 或改用必中／暴擊手段。`;
    } else if (cardRate <= 0) {
      zeroReason = `卡片／種族增傷倍率為 0，請檢查裝備與卡片效果。`;
    } else {
      zeroReason = `有效傷害為 0（打不動或無法施放）：請確認目標 DEF ${fmt(panel.def)}／MDEF ${fmt(panel.mdef)}、怪物防禦技（光壁／暗壁／反射）或技能武器／箭矢／SP 條件。`;
    }
  }

  const breakdown = [
    `屬性 ${atkEl}→${tgtEl}${tgtElLv}（×${fmt(modPct / 100)}）`,
    `種族／體型 ${raceLabel}・${sizeLabel}`,
    `卡片 ×${fmt(cardRate)}`,
    `命中 ${fmt(hitRate)}%（Miss ${fmt(missRate)}%）`,
    `硬防 DEF ${fmt(panel.def)}／MDEF ${fmt(panel.mdef)}`,
  ].join(" · ");

  return {zeroReason, breakdown};
}
