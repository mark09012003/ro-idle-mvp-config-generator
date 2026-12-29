import {
  buildDealBets,
  checkAutoStop,
  computeMilestoneProgress,
  decideBlackjackAction,
  formatCard,
  formatChipsShort,
  formatHand,
  normalizeBlackjackState,
  summarizeSettledHand,
} from "./blackjack.mjs";
import {
  buildCrownCommand,
  buildDiceCommand,
  buildMaryCommand,
  buildMaryDoubleCommand,
  buildSlotCommand,
  CASINO_GAME_META,
  computeCasinoEfficiency,
  computeDicePhase,
  CROWN_MIN_INTERVAL_MS,
  decideDiceSide,
  decideMaryDoubleGuess,
  MARY_DOUBLE_INTERVAL_MS,
  MARY_MIN_INTERVAL_MS,
  marySpinCost,
  resolveMaryBets,
  sanitizeDiceBet,
  SLOT_MIN_INTERVAL_MS,
  slotSpinCost,
  summarizeCrownResult,
  summarizeDiceSettlement,
  summarizeMaryResult,
  summarizeSlotResult,
} from "./casino.mjs";
import {
  groupItemsByName,
  hasSocketedCards,
  isOwnerEmail,
  isRefinedEquip,
  resolveCardLabels,
} from "./item-grouping.mjs";
import {
  buildMailClaimCommand,
  DEFAULT_MAX_MAIL_ITEMS,
  formatMailItemName,
  formatMailSummaryItems,
  isStackableMailItem,
  listClaimableMails,
  listMailableItems,
  listMailableStorageItems,
  matchWithdrawnForMail,
  planNextStorageMailWave,
  simulateFullMailPlan,
  validateMailClaimPrereqs,
  verifyMailBatchSent,
} from "./mail.mjs";
import {diffPurchasedBatch, groupVendorOrders, isOverHalfWeight, isSkippableVendorError, marketPlan, planAutoDeposit, takeVendorBatch, verifyDeposited} from "./market.mjs";
import {applyRefineToResult, associateWithdrawnEquipment, batchPlan, equipmentLocation, equipmentPlan, groupWaveForRefineTo, guardedCommand, matchesEquipment, nextRefineCommand, nextRefineToCommand, planNextRefineWave, refineOutcome, restoreEquipment, skillLevel} from "./refine.mjs";
import {
  buildKachuaStoreItems,
  buildKachuaTrashCommands,
  classifyKachuaDrops,
  computeKachuaBatchQty,
  countBagDiamonds,
  countStorageDiamonds,
  diffNewKachuaItems,
  formatKachuaRate,
  getFreeInventorySlots,
  getFreeWeight,
  getKachuaPoolEntries,
  KACHUA_CATEGORY_LABELS,
  KACHUA_DIAMOND_ID,
  KACHUA_MAP_ID,
  KACHUA_MIN_FREE_WEIGHT,
  planDiamondWithdrawal,
} from "./kachua.mjs";
import {
  buildCreateJpRoomPayload,
  checkMortalBridge,
  chooseMahjongAction,
  createMjaiHandTracker,
  decideWithMortalBridge,
  formatTile,
  logMahjongOutcomeToBridge,
  summarizeJpHandOutcome,
  summarizeJpMatchNet,
} from "./mahjong.mjs";
import {exportAllSettings, importAllSettings, removeMarketPreset, sanitizeBlackjackPrefs, sanitizeCasinoPrefs, sanitizeKachuaPrefs, sanitizeMailPrefs, sanitizeMarketPreset, sanitizeMarketQuery, sanitizeRefineUi, storageKeys, upsertMarketPreset} from "./settings.mjs";

const $ = id => document.getElementById(id);
const host = "https://playpq.com";
const floatingTab = new URL(location.href).searchParams.get("gameTab");
const urlParams = new URLSearchParams(location.search);
const floating = floatingTab !== null;
const embedded = urlParams.has("embed");
const isPreview = urlParams.has("preview");
if (embedded) document.body.classList.add("is-embed");
const character = $("character");
const keepAwakeBtn = $("keep-awake");
const themeToggle = $("theme-toggle");
const roleMeta = $("role-meta");
const roleTown = $("role-town");
const roleWeight = $("role-weight");
const roleSlots = $("role-slots");
const roleZeny = $("role-zeny");
const gear = $("gear");
const selection = $("equipment");
const mode = $("mode");
const autoEquip = $("auto-equip");
const query = $("equipment-query");
const locationFilter = $("equipment-location");
const start = $("start");
const stop = $("stop");
const refresh = $("refresh");
const all = $("select-all");
const target = $("target");
const refineOptions = $("refine-options");
const refineOptionsSummary = $("refine-options-summary");
const storageMaterials = $("storage-materials");
const storageWeapons = $("storage-weapons");
const refineShopMetals = $("refine-shop-metals");
const refineBuyMaterials = $("refine-buy-materials");
const refineBuyOptions = $("refine-buy-options");
const refineMaxInputs = [984, 985, 1010, 1011].map(id => [id, $(`refine-max-${id}`)]);
const marketAutoStore = $("market-auto-store");
const marketStoreAfter = $("market-store-after");
const marketPresetSelect = $("market-preset-select");
const marketPresetSave = $("market-preset-save");
const marketPresetDelete = $("market-preset-delete");
const mailTo = $("mail-to");
const mailNote = $("mail-note");
const mailIncludeStorage = $("mail-include-storage");
const mailGear = $("mail-gear");
const mailQuery = $("mail-query");
const mailLocation = $("mail-location");
const mailCategory = $("mail-category");
const mailSelectAll = $("mail-select-all");
const mailItemsEl = $("mail-items");
const mailStart = $("mail-start");
const mailStop = $("mail-stop");
const mailResults = $("mail-results");
const mailInboxBadge = $("mail-inbox-badge");
const mailInboxRefresh = $("mail-inbox-refresh");
const mailInboxList = $("mail-inbox-list");
const mailClaimReturnableRow = $("mail-claim-returnable-row");
const mailClaimReturnable = $("mail-claim-returnable");
const mailClaimReturnableLabel = $("mail-claim-returnable-label");
const mailAutoClaim = $("mail-auto-claim");
const mailClaimStatus = $("mail-claim-status");
const mailClaimAllBtn = $("mail-claim-all");
const mailClaimStopBtn = $("mail-claim-stop");
const bjFields = $("bj-fields");
const bjBalanceEl = $("bj-balance");
const bjBet = $("bj-bet");
const bjHands = $("bj-hands");
const bjStrategy = $("bj-strategy");
const bjDelay = $("bj-delay");
const bjMaxRounds = $("bj-max-rounds");
const bjStopProfit = $("bj-stop-profit");
const bjStopLoss = $("bj-stop-loss");
const bjStart = $("bj-start");
const bjStop = $("bj-stop");
const bjResetStats = $("bj-reset-stats");
const bjTableEl = $("bj-table");
const bjLogEl = $("bj-log");
const bjStatRounds = $("bj-stat-rounds");
const bjStatWpl = $("bj-stat-wpl");
const bjStatNet = $("bj-stat-net");
const bjPointsEl = $("bj-points");
const bjTotalWonEl = $("bj-total-won");
const bjSessionWonEl = $("bj-session-won");
const bjGoalCardText = $("bj-goal-card-text");
const bjGoalCardBar = $("bj-goal-card-bar");
const bjGoalOreText = $("bj-goal-ore-text");
const bjGoalOreBar = $("bj-goal-ore-bar");
const casinoSubtabsEl = $("casino-subtabs");
const casinoGameTitleEl = $("casino-game-title");
const casinoEffLineEl = $("casino-eff-line");
const diceBetInput = $("dice-bet");
const diceStrategySelect = $("dice-strategy");
const diceQuickChipsEl = $("dice-quick-chips");
const slotBetSelect = $("slot-bet");
const slotModeSelect = $("slot-mode");
const slotDelayInput = $("slot-delay");
const slotCostPreviewEl = $("slot-cost-preview");
const maryUnitSelect = $("mary-unit");
const maryPresetSelect = $("mary-preset");
const maryCustomGridEl = $("mary-custom-grid");
const maryDoubleModeSelect = $("mary-double-mode");
const maryDoubleExtraEl = $("mary-double-extra");
const maryDoubleGuessSelect = $("mary-double-guess");
const maryDoubleMaxInput = $("mary-double-max");
const maryDelayInput = $("mary-delay");
const maryCostNoteEl = $("mary-cost-note");
const crownBetSelect = $("crown-bet");
const crownDelayInput = $("crown-delay");
const crownJpNoteEl = $("crown-jp-note");
const mjTierSelect = $("mj-tier");
const mjLengthSelect = $("mj-length");
const mjStrategySelect = $("mj-strategy");
const mjDelayInput = $("mj-delay");
const mjPrivateCheck = $("mj-private");
const mjBridgeStatusEl = $("mj-bridge-status");
const mjBridgeCheckBtn = $("mj-bridge-check");
const mjTierNoteEl = $("mj-tier-note");
const kachuaFields = $("kachua-fields");
const kachuaDiamondBadge = $("kachua-diamond-badge");
const kachuaCategory = $("kachua-category");
const kachuaBatch = $("kachua-batch");
const kachuaMaxRolls = $("kachua-max-rolls");
const kachuaKeepTier = $("kachua-keep-tier");
const kachuaKeepAction = $("kachua-keep-action");
const kachuaTrashAction = $("kachua-trash-action");
const kachuaUseStorage = $("kachua-use-storage");
const kachuaStopTarget = $("kachua-stop-target");
const kachuaTargetsSummary = $("kachua-targets-summary");
const kachuaTargetQuery = $("kachua-target-query");
const kachuaTargetClear = $("kachua-target-clear");
const kachuaTargetList = $("kachua-target-list");
const kachuaResetStats = $("kachua-reset-stats");
const kachuaStatRolls = $("kachua-stat-rolls");
const kachuaStatKept = $("kachua-stat-kept");
const kachuaStatZeny = $("kachua-stat-zeny");
const kachuaStateBanner = $("kachua-state-banner");
const kachuaLogEl = $("kachua-log");
const kachuaStart = $("kachua-start");
const kachuaStop = $("kachua-stop");
const results = $("results");
function status(message, scope = "global") {
  const line = $("status");
  line.dataset.scope = scope;
  line.textContent = message;
  line.hidden = scope !== "global" && $("panel-" + scope).hidden;
}
let catalog, marketSlots, marketTowns, marketWeights, mailItems, jobLabels = {}, tabId, view, storage, activeRole;
let marketPreview;
let marketPresets = [];
let mailList = [];
let mailSkipped = {worn: 0, locked: 0, bound: 0, noTrade: 0};
let mailMeta = null;
let mailStorageFees = null;
let mailMetaRoleId = null;
let mailCancelled = false;
let mailClaimRunning = false;
let mailClaimCancelled = false;
let mailAutoClaimTimer = null;
let mailAutoClaimRoleId = null;
let mailAutoClaimBusy = false;
let bjState = null;
let diceState = null;
let slotState = null;
let maryState = null;
let crownState = null;
let mahjongState = null;
let mjPreferredTier = "";
let activeCasinoGame = "blackjack";
let bjBalance = null;
let bjPoints = null;
let bjMilestones = null;
let bjAddedWonSinceSync = 0;
let bjStopMode = ""; // "" | "after_round" | "immediate"
let bjStats = {rounds: 0, wins: 0, blackjacks: 0, pushes: 0, losses: 0, net: 0, won: 0, startedAt: 0};
let bjLogs = [];
const BJ_MAX_LOG_ROWS = 12;
let kachuaKeepIds = new Set();
let kachuaCancelled = false;
let kachuaStats = {rolls: 0, kept: 0, zenyEarned: 0};
let kachuaLogs = [];
const KACHUA_MAX_LOG_ROWS = 30;
const marketAutoStoreKey = storageKeys.marketAutoStore;
const marketStoreAfterKey = storageKeys.marketStoreAfter;
const refineSupplyKey = storageKeys.refineSupply;
let loadVersion = 0;
let plans = [];
let busy = false;
let cancelled = false;
let needsRefresh = false;
let ownerUnlocked = false;
let casinoReady = false;
let loadingGear = false;
let checkingTools = false;
let syncTimer;
let deferredSync = false;
let lastChecked = 0;

const itemIconCache = new Map();
const itemIconInFlight = new Set();

function makePreviewItemSvg(itemId) {
  const hue = (Number(itemId) * 53) % 360;
  const label = String(itemId).slice(-2);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><rect x="1" y="1" width="22" height="22" rx="5" fill="hsl(${hue} 55% 92%)" stroke="hsl(${hue} 45% 62%)" stroke-width="1.5"/><text x="12" y="15.5" text-anchor="middle" font-family="sans-serif" font-size="9" font-weight="700" fill="hsl(${hue} 50% 30%)">${label}</text></svg>`;
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

function makeItemIconEl(itemId) {
  const id = Number(itemId);
  const img = document.createElement("img");
  img.className = "item-icon";
  img.alt = "";
  img.decoding = "async";
  if (Number.isInteger(id) && id > 0) {
    img.dataset.itemIcon = String(id);
    const cached = itemIconCache.get(id);
    if (cached) {
      img.src = cached;
      img.hidden = false;
    } else {
      img.hidden = true;
    }
  } else {
    img.hidden = true;
  }
  return img;
}

function applyIconToDom(id, url) {
  if (!url) return;
  for (const img of document.querySelectorAll(`img.item-icon[data-item-icon="${id}"]`)) {
    if (img.src !== url) img.src = url;
    img.hidden = false;
  }
}

async function hydrateItemIcons(itemIds = []) {
  const missing = [...new Set(
    (Array.isArray(itemIds) ? itemIds : [])
      .map(v => Number(v))
      .filter(id => Number.isInteger(id) && id > 0 && !itemIconCache.has(id) && !itemIconInFlight.has(id)),
  )];
  if (!missing.length) return;
  if (isPreview) {
    for (const id of missing) {
      const url = makePreviewItemSvg(id);
      itemIconCache.set(id, url);
      applyIconToDom(id, url);
    }
    return;
  }
  if (!tabId || !chrome.tabs?.sendMessage) return;
  for (const id of missing) itemIconInFlight.add(id);
  try {
    for (let i = 0; i < missing.length; i += 120) {
      const batch = missing.slice(i, i + 120);
      const res = await chrome.tabs.sendMessage(tabId, {
        type: "ro-vault:read-item-icons",
        itemIds: batch,
      }).catch(() => null);
      const icons = res?.ok && res.icons && typeof res.icons === "object" ? res.icons : {};
      for (const id of batch) {
        const url = typeof icons[String(id)] === "string" ? icons[String(id)] : "";
        itemIconCache.set(id, url);
        if (url) applyIconToDom(id, url);
      }
    }
  } finally {
    for (const id of missing) itemIconInFlight.delete(id);
  }
}

async function getChromeProfileEmail() {
  if (!globalThis.chrome?.identity?.getProfileUserInfo) return "";
  return new Promise((resolve) => {
    let settled = false;
    const finish = (info) => {
      if (settled) return;
      settled = true;
      resolve(typeof info?.email === "string" ? info.email : "");
    };
    try {
      const maybePromise = chrome.identity.getProfileUserInfo({ accountStatus: "ANY" }, finish);
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then(finish, () => finish(null));
      }
    } catch {
      finish(null);
    }
  });
}

function applyOwnerVisibility() {
  const nav = $("tool-tabs");
  const tabMarket = $("tab-market");
  const tabCasino = $("tab-blackjack");
  const buyMatRow = $("refine-buy-materials-row");
  if (tabMarket) tabMarket.hidden = !ownerUnlocked;
  if (tabCasino) tabCasino.hidden = !ownerUnlocked;
  if (nav) {
    nav.classList.remove("tool-tabs-2", "tool-tabs-3", "tool-tabs-4", "tool-tabs-5");
    nav.classList.add(ownerUnlocked ? "tool-tabs-5" : "tool-tabs-3");
  }
  if (buyMatRow) buyMatRow.hidden = !ownerUnlocked;
  if (!ownerUnlocked) {
    if (refineBuyMaterials) refineBuyMaterials.checked = false;
    if (refineBuyOptions) refineBuyOptions.hidden = true;
    document.title = "PQ小助手 · 實用工具（精練・寄信・克魔島）";
    const curSelected = tabs.find(t => t.getAttribute("aria-selected") === "true");
    if (!curSelected || curSelected.hidden) {
      activateToolTab($("tab-refine"));
    }
  } else {
    document.title = "PQ小助手 · 實用工具（精練・攤位・寄信・娛樂場・克魔島）";
  }
  updateRefineSupplyVisibility();
}

async function detectOwnerAccess() {
  if (isPreview) {
    ownerUnlocked = urlParams.get("owner") === "1";
  } else {
    try {
      const email = await getChromeProfileEmail();
      ownerUnlocked = await isOwnerEmail(email);
    } catch {
      ownerUnlocked = false;
    }
  }
  applyOwnerVisibility();
  return ownerUnlocked;
}

function isDarkThemeActive(theme) {
  return theme === "dark" || (!theme && Boolean(window.matchMedia?.("(prefers-color-scheme: dark)").matches));
}

function applyTheme(theme) {
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
  const dark = isDarkThemeActive(theme);
  themeToggle.textContent = dark ? "☀" : "☾";
  themeToggle.title = dark ? "切換為淺色主題" : "切換為深色主題";
  themeToggle.setAttribute("aria-label", themeToggle.title);
}

function loadTheme() {
  try {
    const saved = localStorage.getItem(storageKeys.theme);
    applyTheme(saved === "light" || saved === "dark" ? saved : "");
  } catch {
    applyTheme("");
  }
}

loadTheme();
themeToggle.onclick = () => {
  const current = document.documentElement.dataset.theme ?? "";
  const next = isDarkThemeActive(current) ? "light" : "dark";
  try { localStorage.setItem(storageKeys.theme, next); } catch {}
  applyTheme(next);
};

let keepAwakeEnabled = true;
let keepAwakeTimer = null;
let keepAwakeInitTimer = null;
let keepAwakeStep = 0;
let lastKeepAwakeAt = 0;
const keepAwakeIntervalMs = 45_000;
const keepAwakeClock = new Intl.DateTimeFormat("zh-TW", {timeStyle: "medium"});

function renderKeepAwakeButton() {
  keepAwakeBtn.hidden = !floating;
  keepAwakeBtn.classList.toggle("is-active", keepAwakeEnabled);
  keepAwakeBtn.textContent = keepAwakeEnabled ? "● 防休息" : "○ 防休息";
  const lastText = lastKeepAwakeAt ? `（上次滑動 ${keepAwakeClock.format(lastKeepAwakeAt)}）` : "";
  keepAwakeBtn.title = keepAwakeEnabled
    ? `開啟懸浮視窗時每 45 秒於遊戲分頁模擬滑鼠滑動，避免放置太久進入休息${lastText} · 點擊暫停`
    : "已暫停自動模擬滑鼠滑動 · 點擊重新啟用";
}

async function simulateMouseSlide() {
  if (!floating || !keepAwakeEnabled || !tabId) return;
  try {
    const [reply] = await chrome.scripting.executeScript({
      target: {tabId},
      args: [host, ++keepAwakeStep],
      func: (origin, step) => {
        if (location.origin !== origin || location.pathname.startsWith("/info")) return {skipped: true};
        const width = Math.max(320, window.innerWidth || 1024);
        const height = Math.max(240, window.innerHeight || 768);
        const cx = Math.round(width * 0.5) + ((step * 17) % 61) - 30;
        const cy = Math.round(height * 0.5) + ((step * 13) % 49) - 24;
        const sx = (window.screenX || 0) + cx;
        const sy = (window.screenY || 0) + cy;
        const angle = (step * 1.15) % (Math.PI * 2);
        const frames = [0, 1, 2, 3];
        let prevX = cx;
        let prevY = cy;
        for (const index of frames) {
          setTimeout(() => {
            const dist = 6 + index * 6;
            const x = Math.round(cx + Math.cos(angle + index * 0.35) * dist);
            const y = Math.round(cy + Math.sin(angle + index * 0.35) * dist);
            const screenX = Math.round(sx + (x - cx));
            const screenY = Math.round(sy + (y - cy));
            const movementX = x - prevX;
            const movementY = y - prevY;
            prevX = x;
            prevY = y;
            if (typeof PointerEvent === "function") {
              window.dispatchEvent(new PointerEvent("pointermove", {
                bubbles: true, cancelable: false, composed: true,
                pointerId: 1, pointerType: "mouse", isPrimary: true,
                clientX: x, clientY: y, screenX, screenY, movementX, movementY,
              }));
            }
            window.dispatchEvent(new MouseEvent("mousemove", {
              bubbles: true, cancelable: false,
              clientX: x, clientY: y, screenX, screenY, movementX, movementY,
            }));
          }, index * 85);
        }
        return {ok: true, visible: document.visibilityState === "visible"};
      },
    });
    if (reply?.result?.ok) {
      lastKeepAwakeAt = Date.now();
      renderKeepAwakeButton();
    }
  } catch {}
}

function syncKeepAwakeTimer(immediate = false) {
  clearInterval(keepAwakeTimer);
  clearTimeout(keepAwakeInitTimer);
  keepAwakeTimer = keepAwakeInitTimer = null;
  if (!floating || !keepAwakeEnabled || !tabId) return;
  keepAwakeTimer = setInterval(() => void simulateMouseSlide(), keepAwakeIntervalMs);
  if (immediate) keepAwakeInitTimer = setTimeout(() => void simulateMouseSlide(), 2500);
}

function loadKeepAwake() {
  try {
    keepAwakeEnabled = localStorage.getItem(storageKeys.keepAwake) !== "false";
  } catch {
    keepAwakeEnabled = true;
  }
  renderKeepAwakeButton();
  syncKeepAwakeTimer(false);
}

loadKeepAwake();
keepAwakeBtn.onclick = () => {
  keepAwakeEnabled = !keepAwakeEnabled;
  try { localStorage.setItem(storageKeys.keepAwake, String(keepAwakeEnabled)); } catch {}
  renderKeepAwakeButton();
  syncKeepAwakeTimer(keepAwakeEnabled);
};

function renderRoleMeta(currentView = view) {
  const snap = currentView?.snapshot;
  if (!snap) {
    roleMeta.hidden = true;
    return;
  }
  roleMeta.hidden = false;
  roleTown.textContent = marketTowns?.[snap.mapId] ?? snap.mapId ?? "未知城鎮";
  const weight = Number(snap.weight ?? 0);
  const weightMax = Number(snap.derived?.weightMax ?? 0);
  const pct = Number.isFinite(snap.weightPercent)
    ? Math.round(snap.weightPercent)
    : weightMax > 0 ? Math.round((weight / weightMax) * 100) : 0;
  const fmt = value => Number.isInteger(value) ? String(value) : value.toFixed(1);
  roleWeight.textContent = weightMax > 0 ? `負重 ${pct}% (${fmt(weight)}/${fmt(weightMax)})` : `負重 ${fmt(weight)}`;
  roleWeight.classList.toggle("meta-warn", isOverHalfWeight(snap));
  const slots = Array.isArray(snap.inventory) ? snap.inventory.length : 0;
  roleSlots.textContent = `背包 ${slots}/100`;
  roleSlots.classList.toggle("meta-warn", slots >= 90);
  const zeny = Number(snap.character?.zeny ?? 0);
  roleZeny.textContent = `${zeny.toLocaleString()} Z`;
}

$("open-floating").onclick = async () => {
  if (!tabId || busy) return;
  $("open-floating").disabled = true;
  try {
    const url = new URL(chrome.runtime.getURL("tools/tools.html"));
    url.searchParams.set("gameTab", tabId);
    const windows = await chrome.windows.getAll({populate: true, windowTypes: ["popup"]});
    const existing = windows.find(candidate => candidate.tabs?.some(tab => tab.url === url.href));
    if (existing) {
      await chrome.windows.update(existing.id, {focused: true, state: "normal"});
    } else {
      await chrome.windows.create({url: url.href, type: "popup", width: 420, height: 720, focused: true});
    }
    window.close();
  } catch (error) {
    status(`無法開啟浮動視窗：${error.message}`);
  } finally {
    $("open-floating").disabled = false;
  }
};


function isPlayableGameUrl(url) {
  if (typeof url !== "string" || !url.startsWith(host + "/")) return false;
  try { return !new URL(url).pathname.startsWith("/info"); } catch { return false; }
}

async function findGameTab() {
  if (floating && /^\d+$/.test(floatingTab)) {
    return chrome.tabs.get(Number(floatingTab));
  }
  const winTabs = await chrome.tabs.query({ currentWindow: true });
  const allTabs = await chrome.tabs.query({ url: host + "/*" });
  return winTabs.find(t => t.active && isPlayableGameUrl(t.url))
    || winTabs.find(t => !t.incognito && isPlayableGameUrl(t.url))
    || allTabs.find(t => !t.incognito && isPlayableGameUrl(t.url))
    || null;
}

const previewToolsState = {
  characters: [{ id: 1, name: "範例角色" }],
  activeName: "範例角色",
  characterId: 1,
  running: false,
  snapshot: {
    mapId: "prontera",
    weight: 1200,
    weightPercent: 40,
    derived: { weightMax: 3000 },
    character: { id: 1, name: "範例角色", job: "whitesmith", baseLv: 88, jobLv: 60, zeny: 2450000, sp: 450, skills: { WS_WEAPONREFINE: 10 } },
    equipment: { weapon: 5001 },
    inventory: [
      { uid: 5001, itemId: 1301, refine: 0, cards: [], qty: 1 },
      { uid: 5002, itemId: 1301, refine: 0, cards: [], qty: 1 },
      { uid: 5008, itemId: 1301, refine: 4, cards: [], qty: 1 },
      { uid: 5009, itemId: 1301, refine: 4, cards: [4069], qty: 1 },
      { uid: 5003, itemId: 2301, refine: 4, cards: [4001], qty: 1 },
      { uid: 5004, itemId: 984, refine: 0, cards: [], qty: 30 },
      { uid: 5005, itemId: 985, refine: 0, cards: [], qty: 25 },
      { uid: 5006, itemId: 909, refine: 0, cards: [], qty: 120 },
      { uid: 5007, itemId: 717, refine: 0, cards: [], qty: 40 },
    ],
  },
  storage: {
    fees: { prontera: 1000 },
    items: [
      { sid: 9001, itemId: 984, refine: 0, cards: [], qty: 50 },
      { sid: 9002, itemId: 985, refine: 0, cards: [], qty: 50 },
      { sid: 9003, itemId: 926, refine: 0, cards: [], qty: 200 },
    ],
  },
  mail: {
    fee: 1000,
    maxItems: 5,
    maxNote: 200,
    ttlDays: 7,
    inbox: [
      {
        id: "m-101",
        from: "倉庫小幫手",
        note: "本日打到的礦石",
        createdMs: Date.now() - 120000,
        expiresMs: Date.now() + 7 * 86400000,
        items: [
          { sid: 1, itemId: 984, qty: 50, refine: 0, cards: [] },
          { sid: 2, itemId: 985, qty: 30, refine: 0, cards: [] },
        ],
      },
      {
        id: "m-102",
        from: "隊友A",
        note: "幫你留的武器",
        createdMs: Date.now() - 60000,
        expiresMs: Date.now() + 7 * 86400000,
        items: [
          { sid: 3, itemId: 1301, qty: 1, refine: 4, cards: [4069] },
        ],
      },
    ],
    sent: [
      {
        id: "m-201",
        to: "好友B",
        note: "退回測試",
        returnable: true,
        expiresMs: Date.now() - 1000,
        items: [{ sid: 4, itemId: 717, qty: 20, refine: 0, cards: [] }],
      },
    ],
  },
};

function previewGameRequest(path, payload) {
  if (path === "/api/characters") {
    return { characters: previewToolsState.characters, activeName: previewToolsState.activeName };
  }
  if (path.endsWith("/mail")) return JSON.parse(JSON.stringify(previewToolsState.mail));
  if (path.endsWith("/commands") && payload?.command?.type === "mailClaim") {
    const id = payload.command.id;
    const claimed = previewToolsState.mail.inbox.find(m => m.id === id)
      || previewToolsState.mail.sent.find(m => m.id === id && m.returnable);
    previewToolsState.mail.inbox = previewToolsState.mail.inbox.filter(m => m.id !== id);
    previewToolsState.mail.sent = previewToolsState.mail.sent.filter(m => m.id !== id);
    if (claimed) {
      let nextSid = 9100 + previewToolsState.storage.items.length;
      for (const it of claimed.items) {
        previewToolsState.storage.items.push({ ...it, sid: ++nextSid });
      }
    }
    return {
      ok: true,
      view: JSON.parse(JSON.stringify({ characterId: 1, running: previewToolsState.running, commandRevision: 1, snapshot: previewToolsState.snapshot })),
      mail: JSON.parse(JSON.stringify(previewToolsState.mail)),
      storage: JSON.parse(JSON.stringify(previewToolsState.storage)),
    };
  }
  if (path.endsWith("/blackjack")) return { blackjack: { current: null, hands: [] }, chipBalance: 50000000 };
  if (path.endsWith("/dice")) {
    const now = Date.now();
    return {
      dice: {
        chips: 50000000,
        roundCap: 20000000,
        roundWagered: 0,
        current: null,
        round: { id: 10001, betOpenMs: now - 1000, betCloseMs: now + 9000, endsMs: now + 19000 },
        rounds: [{ id: 10000, dice: [4, 5, 3], total: 12, result: "大" }],
      },
    };
  }
  if (path.endsWith("/slot")) return { slot: { spins: [] }, chipBalance: 50000000 };
  if (path.endsWith("/mary")) return { mary: { armedUnit: null, double: null, spins: [] }, chipBalance: 50000000 };
  if (path.endsWith("/crown")) return { crown: { jackpot: 350000000, spins: [] }, chipBalance: 50000000 };
  if (path.endsWith("/chips")) {
    return {
      chips: {
        chips: 50000000,
        points: {
          balance: 12000,
          milestones: {
            won: 1650000000,
            card: { per: 5e9, left: 0, toNext: 3350000000, weekUsed: 0, weekLimit: 1 },
            ore: { per: 2e9, left: 0, toNext: 350000000, dayUsed: 0, dayLimit: 1 },
          },
        },
      },
    };
  }
  if (path.endsWith("/commands") && payload?.command) {
    const cmd = payload.command;
    if (cmd.type === "slotSpin") {
      const cost = cmd.buy ? cmd.bet * 50 : cmd.bet;
      const total = Math.round(cost * 1.4);
      return { chipBalance: 50000000 + (total - cost), slotResult: { bet: cmd.bet, bought: Boolean(cmd.buy), cost, total, freeSpins: cmd.buy ? 10 : 0 } };
    }
    if (cmd.type === "marySpin") {
      const cost = cmd.unit * (cmd.bets || []).reduce((a, b) => a + b, 0);
      const total = Math.round(cost * 1.2);
      return { chipBalance: 50000000 + (total - cost), mary: { armedUnit: null, double: null }, maryResult: { cost, total, wins: [{ cell: 0 }], bets: cmd.bets } };
    }
    if (cmd.type === "crownSpin") {
      const total = cmd.bet * 2;
      return { chipBalance: 50000000 + (total - cmd.bet), crown: { jackpot: 355000000 }, crownResult: { bet: cmd.bet, total, wins: [[1, 1, 1]], jackpot: false } };
    }
  }
  if (path.startsWith("/api/vending?")) return { shops: [] };
  if (path.startsWith("/api/characters/1")) {
    return JSON.parse(JSON.stringify({ characterId: 1, running: previewToolsState.running, commandRevision: 1, snapshot: previewToolsState.snapshot }));
  }
  if (path === "/api/storage") {
    return { storage: JSON.parse(JSON.stringify(previewToolsState.storage)) };
  }
  if (path.includes("/market")) {
    return { town: "prontera", vendors: [], listings: [], otherTowns: [] };
  }
  return { ok: true, payload };
}

async function gameRequest(path, payload) {
  if (isPreview) return previewGameRequest(path, payload);
  let timeout;
  try {
    const request = chrome.scripting.executeScript({
      target: {tabId},
      args: [host, path, payload ?? null, activeRole?.name ?? null],
      func: async (origin, requestPath, body, expectedName) => {
        if (location.origin !== origin || location.pathname.startsWith("/info")) {
          throw new Error("請回到原本的遊戲分頁。");
        }
        const classicName = [...document.querySelectorAll(".xp-title .caption")]
          .map(caption => {
            const t = caption.textContent.trim();
            return t.match(/^.+? - \[([^\]]+)\]\s+.+?\s+Lv\.\d+\s*\/\s*Job\s+\d+$/)?.[1]
              || t.match(/^P文字冒險Q - \[([^\]]+)\]/)?.[1];
          })
          .find(Boolean);
        const nameNode = document.querySelector(
          '.ui2-avatar + div > b:first-child, .ui2-mstatus button[aria-label="打開完整狀態"] > b:first-child, b[class*="text-[var(--ink-name"]',
        );
        const modernName = nameNode && [...nameNode.childNodes]
          .filter(node => node.nodeType === Node.TEXT_NODE)
          .map(node => node.textContent).join("").trim();
        const casinoName = document.querySelector(".cz-brand-sub")?.textContent?.trim() || "";
        const name = classicName || modernName || casinoName;
        const casinoCmds = ["blackjackDeal", "blackjackAct", "diceBet", "slotSpin", "marySpin", "maryDouble", "crownSpin"];
        const isCasinoCmd = Boolean(body?.command?.type && casinoCmds.includes(body.command.type)) || /\/mahjong(\/|$)/.test(requestPath);
        if (body && (!expectedName || (name && name !== expectedName) || (!name && !isCasinoCmd))) {
          return {error: "遊戲分頁已切換角色。", status: 409};
        }
        const response = await fetch(requestPath, {
          method: body ? "POST" : "GET",
          credentials: "same-origin",
          signal: AbortSignal.timeout(15000),
          ...(body ? {
            headers: {"content-type": "application/json", "x-ro-client": "1"},
            body: JSON.stringify(body),
          } : {}),
        });
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          return {
            error: data?.error?.message ?? data?.message ?? (typeof data?.error === "string" ? data.error : `HTTP ${response.status}`),
            status: response.status,
          };
        }
        return {data, name};
      },
    });
    const [reply] = await Promise.race([request, new Promise((_, reject) => {
      timeout = setTimeout(() => reject(new Error("讀取遊戲逾時，請確認網路後重試。")), 20000);
    })]);
    if (!reply?.result?.data) {
      throw Object.assign(new Error(reply?.result?.error ?? "遊戲未傳回完整結果。"), {
        status: reply?.result?.status ?? null,
      });
    }
    if (path === "/api/characters") return {...reply.result.data, activeName: reply.result.name};
    return reply.result.data;
  } finally {
    clearTimeout(timeout);
  }
}

function equipmentItemRows() {
  return [...selection.querySelectorAll(".gear-item-row")];
}

function equipmentRowCheckbox(row) {
  return row.querySelector("input.gear-item-cb");
}

function selectedPlans() {
  return equipmentItemRows()
    .filter(row => equipmentRowCheckbox(row)?.checked)
    .map(row => plans[Number(row.dataset.planIdx)])
    .filter(Boolean);
}

function refineSupplyOptions() {
  const vendingCaps = {};
  if (ownerUnlocked) {
    for (const [id, input] of refineMaxInputs) {
      const val = Number(input.value);
      if (Number.isSafeInteger(val) && val > 0) vendingCaps[id] = val;
    }
  }
  return {
    useStorageMaterials: storageMaterials.checked,
    buyShopMetals: refineShopMetals.checked,
    buyVendingMaterials: ownerUnlocked && refineBuyMaterials.checked,
    vendingCaps,
  };
}

function saveRefineSupplyOptions() {
  try {
    const caps = Object.fromEntries(refineMaxInputs.map(([id, input]) => [id, input.value.trim()]));
    localStorage.setItem(refineSupplyKey, JSON.stringify({
      shopMetals: refineShopMetals.checked,
      buyVending: refineBuyMaterials.checked,
      caps,
    }));
  } catch {}
}

function loadRefineSupplyOptions() {
  try {
    const saved = JSON.parse(localStorage.getItem(refineSupplyKey));
    refineShopMetals.checked = saved?.shopMetals !== false;
    refineBuyMaterials.checked = saved?.buyVending === true;
    for (const [id, input] of refineMaxInputs) {
      if (typeof saved?.caps?.[id] === "string") input.value = saved.caps[id];
    }
  } catch {
    refineShopMetals.checked = true;
    refineBuyMaterials.checked = false;
  }
}

function saveRefineUiPrefs() {
  try {
    localStorage.setItem(storageKeys.refineUi, JSON.stringify({
      storageMaterials: storageMaterials.checked,
      storageWeapons: storageWeapons.checked,
      autoEquip: autoEquip.checked,
      location: locationFilter.value,
      optionsOpen: refineOptions.open,
    }));
  } catch {}
}

function loadRefineUiPrefs() {
  try {
    const saved = sanitizeRefineUi(JSON.parse(localStorage.getItem(storageKeys.refineUi)));
    storageMaterials.checked = saved.storageMaterials;
    storageWeapons.checked = saved.storageWeapons;
    autoEquip.checked = saved.autoEquip;
    locationFilter.value = saved.location;
    refineOptions.open = saved.optionsOpen;
  } catch {
    refineOptions.open = false;
  }
}

function updateRefineOptionsSummary() {
  const parts = [];
  if (storageWeapons.checked) parts.push("倉庫裝備");
  if (storageMaterials.checked) parts.push("倉庫材料");
  if (refineShopMetals.checked) parts.push("商店金屬");
  if (refineBuyMaterials.checked) {
    const armor = mode.value === "armor";
    const matName = (id, fallback) => mailItems?.names?.[String(id)] || fallback;
    const labels = {
      984: matName(984, "武器材料"),
      985: matName(985, "防具材料"),
      1010: matName(1010, "1級"),
      1011: matName(1011, "2級"),
    };
    const activeCaps = refineMaxInputs
      .filter(([id]) => armor ? id === 985 : id !== 985)
      .map(([id, input]) => {
        const val = Number(input.value);
        return Number.isSafeInteger(val) && val > 0 ? `${labels[id]}≤${val.toLocaleString()}` : "";
      })
      .filter(Boolean);
    parts.push(activeCaps.length ? `攤位（${activeCaps.join("、")}）` : "攤位（未設上限）");
  }
  refineOptionsSummary.textContent = `補給與進階設定：${parts.length ? parts.join("＋") : "無"}`;
}

function updateRefineSupplyVisibility() {
  const buyAllowed = ownerUnlocked && refineBuyMaterials.checked;
  refineBuyOptions.hidden = !buyAllowed;
  const armor = mode.value === "armor";
  for (const [id, input] of refineMaxInputs) {
    const relevant = armor ? id === 985 : id !== 985;
    input.closest("label").hidden = !relevant;
  }
  updateRefineOptionsSummary();
  renderKachuaTargetList();
  renderKachuaPanel();
}

function setRefineSupplyDisabled(disabled) {
  storageMaterials.disabled = storageWeapons.disabled = autoEquip.disabled =
    refineShopMetals.disabled = refineBuyMaterials.disabled = disabled;
  for (const [, input] of refineMaxInputs) input.disabled = disabled;
}

function planSummary(chosen, batch) {
  const materials = batch.materials.map(({name, qty, missing, shopBuy, vendingBuy, vendingCap}) => {
    const sources = [];
    if (missing) sources.push(`倉庫補 ${missing}`);
    if (shopBuy) sources.push(`商店買 ${shopBuy}`);
    if (vendingBuy) sources.push(`攤位買 ${vendingBuy}（上限 ${vendingCap.toLocaleString()}）`);
    return `${name} ×${qty}${sources.length ? `（${sources.join("、")}）` : ""}`;
  });
  const stored = chosen.filter(plan => plan.source === "storage").length;
  const withdrawals = [];
  if (stored) withdrawals.push(`${stored} 件裝備`);
  if (batch.materials.some(material => material.missing)) withdrawals.push("上列倉庫材料");
  const storageNote = !withdrawals.length ? []
    : batch.waves > 1
      ? [`依目前負重與背包格數自動分批從倉庫領取 ${withdrawals.join("及")}（預計至少 ${batch.waves} 批，單次倉庫費 ${batch.fee} Zeny${stored ? "；完成的倉庫裝備在負重超過 50% 或空間不足時自動存回倉庫" : ""}）。`]
      : [`從倉庫取出 ${withdrawals.join("及")}，倉庫費 ${batch.fee} Zeny。`];
  const buyNotes = [];
  if (batch.shopCost > 0) {
    buyNotes.push(`商店購買一／二級金屬預計 ${batch.shopCost.toLocaleString()} Zeny（含折扣）。`);
  }
  if (batch.vendingBuy.length > 0) {
    buyNotes.push(`攤位購買材料預算上限 ${batch.vendingMaxCost.toLocaleString()} Zeny（實際依目前城鎮最低價購買）。`);
  }
  const fastRefineNote = mode.value !== "weapon"
    ? ["將使用伺服器快速精練（refineTo）一次完成，無須逐級點擊與換裝。"]
    : [];
  return [
    `${chosen.length} 件裝備，最多 ${batch.steps} 次精練，${mode.value === "weapon" ? `${batch.steps * 5} SP` : `精練費 ${batch.zeny.toLocaleString()} Zeny`}`,
    materials.join("、"),
    ...fastRefineNote,
    ...storageNote,
    ...buyNotes,
    ...(chosen.some(plan => plan.rates.some(rate => rate < 100))
      ? ["有精練步驟低於 100% 成功率。失敗時裝備和已插入的卡片會消失。"] : []),
  ].join("\n");
}

function syncEquipmentGroupHeaders() {
  for (const groupEl of selection.querySelectorAll(".gear-group")) {
    const rows = [...groupEl.querySelectorAll(".gear-item-row")];
    const visible = rows.filter(r => !r.hidden);
    groupEl.hidden = visible.length === 0;
    const headCb = groupEl.querySelector(".gear-group-cb");
    const countEl = groupEl.querySelector(".gear-group-count");
    const metaEl = groupEl.querySelector(".gear-group-meta");
    if (!headCb) continue;
    const selectable = visible.filter(r => r.dataset.hasCards !== "1");
    const cardedCount = visible.length - selectable.length;
    const selSelected = selectable.filter(r => equipmentRowCheckbox(r)?.checked).length;
    const totalSelected = visible.filter(r => equipmentRowCheckbox(r)?.checked).length;
    headCb.disabled = selectable.length === 0 || gear.disabled;
    headCb.checked = selectable.length > 0 && selSelected === selectable.length;
    headCb.indeterminate = totalSelected > 0 && !headCb.checked;
    if (countEl) countEl.textContent = `${visible.length} 件`;
    if (metaEl) {
      const parts = [];
      if (totalSelected > 0) parts.push(`已選 ${totalSelected}/${visible.length}`);
      if (cardedCount > 0) parts.push(`全選略過 ${cardedCount} 插卡`);
      metaEl.textContent = parts.join(" · ");
    }
  }
}

function updatePlan() {
  syncEquipmentGroupHeaders();
  const chosen = selectedPlans();
  const visible = equipmentItemRows().filter(row => !row.hidden);
  const selectableVisible = visible.filter(row => row.dataset.hasCards !== "1");
  const visibleSelected = visible.filter(row => equipmentRowCheckbox(row)?.checked).length;
  const selectableSelected = selectableVisible.filter(row => equipmentRowCheckbox(row)?.checked).length;
  const hiddenSelected = chosen.length - visibleSelected;
  const cardedVisible = visible.length - selectableVisible.length;
  $("equipment-empty").hidden = !view || visible.length > 0;
  $("equipment-empty").textContent = plans.length ? "篩選後沒有裝備，請調整名稱或來源。" : "沒有符合目標的裝備，請檢查精練方式與等級。";
  all.disabled = selectableVisible.length === 0;
  all.checked = selectableVisible.length > 0 && selectableSelected === selectableVisible.length;
  all.indeterminate = visibleSelected > 0 && !all.checked;
  $("equipment-count").textContent = `顯示 ${visible.length} ／ ${plans.length} 件 · 已選 ${chosen.length} 件` +
    (cardedVisible ? `（含插卡 ${cardedVisible} 件）` : "") +
    (hiddenSelected ? `（含篩選隱藏的 ${hiddenSelected} 件）` : "");
  start.disabled = true;
  const summary = $("plan");
  summary.textContent = "";
  if (busy || needsRefresh || !chosen.length) return;
  try {
    summary.textContent = planSummary(chosen, batchPlan(view, storage, chosen, refineSupplyOptions(), catalog));
    start.disabled = false;
  } catch (error) {
    summary.textContent = error.message;
  }
}

function slotLabel(item) {
  const slots = marketSlots?.[item.itemId];
  return Number.isInteger(slots) ? `［${slots} 洞］` : "";
}

function planKey(plan) {
  return [plan.source, plan.source === "bag" ? plan.item.uid : plan.item.sid, plan.item.itemId, plan.from].join(":");
}

function renderEquipment(preserve = false) {
  renderRoleMeta(view);
  const checked = new Set(preserve ? selectedPlans().map(planKey) : []);
  const level = Number(target.value);
  const rawPlans = [
    ...(view?.snapshot?.inventory ?? []).map(item => equipmentPlan(view, catalog, item, level, "bag", mode.value, autoEquip.checked)),
    ...(storageWeapons.checked ? storage?.items ?? [] : []).map(item => equipmentPlan(view, catalog, item, level, "storage", mode.value, autoEquip.checked)),
  ].filter(Boolean);

  const locRank = { bag: 0, worn: 1, storage: 2 };
  const groups = groupItemsByName(rawPlans, {
    getName: p => p.name,
    getItemId: p => p.item.itemId,
    getRefine: p => p.from,
    getHasCards: p => hasSocketedCards(p.item),
    getSourceRank: p => locRank[equipmentLocation(p)] ?? 3,
    getSecondaryId: p => p.item.uid ?? p.item.sid ?? 0,
  });

  plans = [];
  const iconIds = [];
  const names = mailItems?.names ?? {};
  const frag = document.createDocumentFragment();

  for (const group of groups) {
    iconIds.push(group.itemId);
    const groupEl = document.createElement("div");
    groupEl.className = group.items.length >= 2 ? "gear-group is-multi" : "gear-group is-single";

    if (group.items.length >= 2) {
      const head = document.createElement("div");
      head.className = "gear-group-head";
      const headLabel = document.createElement("label");
      headLabel.className = "gear-group-toggle";
      headLabel.title = "一次勾選／取消此名稱所有裝備（預設略過已插卡裝備，避免精練誤爆）";
      const headCb = document.createElement("input");
      headCb.type = "checkbox";
      headCb.className = "gear-group-cb";
      headCb.onchange = (event) => {
        event.stopPropagation();
        for (const row of groupEl.querySelectorAll(".gear-item-row")) {
          if (row.hidden) continue;
          if (headCb.checked && row.dataset.hasCards === "1") continue;
          const cb = equipmentRowCheckbox(row);
          if (cb) cb.checked = headCb.checked;
        }
        updatePlan();
      };
      const nameEl = document.createElement("span");
      nameEl.className = "gear-group-name";
      nameEl.textContent = group.name;
      const countEl = document.createElement("span");
      countEl.className = "gear-group-count";
      countEl.textContent = `${group.items.length} 件`;
      headLabel.append(headCb, makeItemIconEl(group.itemId), nameEl, countEl);
      const metaEl = document.createElement("span");
      metaEl.className = "gear-group-meta";
      head.append(headLabel, metaEl);
      groupEl.append(head);
    }

    for (const plan of group.items) {
      const planIdx = plans.length;
      plans.push(plan);
      iconIds.push(plan.item.itemId);

      const loc = equipmentLocation(plan);
      const sourceText = {storage: "倉庫", worn: "已穿戴", bag: "背包"}[loc];
      const lowest = Math.min(...plan.rates);
      const cardLabels = resolveCardLabels(plan.item, names);
      const carded = cardLabels.length > 0;
      const refined = isRefinedEquip(plan.item);

      const label = document.createElement("label");
      label.className = `gear-item-row${carded ? " is-carded" : ""}${refined ? " is-refined" : ""}`;
      label.dataset.planIdx = String(planIdx);
      label.dataset.hasCards = carded ? "1" : "0";

      const input = document.createElement("input");
      input.type = "checkbox";
      input.className = "gear-item-cb";
      input.checked = checked.has(planKey(plan));

      const body = document.createElement("span");
      body.className = "gear-item-body";

      const srcBadge = document.createElement("span");
      srcBadge.className = "item-tag tag-src";
      srcBadge.dataset.src = loc;
      srcBadge.textContent = sourceText;
      body.append(srcBadge);

      if (group.items.length === 1) {
        const titleSpan = document.createElement("span");
        titleSpan.className = "gear-item-title";
        titleSpan.textContent = `${plan.name}${slotLabel(plan.item)}`;
        body.append(titleSpan);
      } else {
        const slots = slotLabel(plan.item);
        if (slots) {
          const slotSpan = document.createElement("span");
          slotSpan.className = "item-tag tag-slot";
          slotSpan.textContent = slots;
          body.append(slotSpan);
        }
      }

      if (refined) {
        const refBadge = document.createElement("span");
        refBadge.className = "item-tag tag-refine";
        refBadge.textContent = `已精練 +${plan.from}`;
        body.append(refBadge);
      }

      const stepSpan = document.createElement("span");
      stepSpan.className = "gear-item-step";
      const idStr = plan.source === "storage" ? `倉#${plan.item.sid}` : `#${plan.item.uid}`;
      const riskStr = lowest < 100 ? ` · 最低 ${lowest}%` : "";
      const autoStr = plan.needsEquip ? " · 自動穿戴" : "";
      stepSpan.textContent = `+${plan.from} → +${plan.target}（${idStr}${riskStr}${autoStr}）`;
      body.append(stepSpan);

      if (carded) {
        const cardBadge = document.createElement("span");
        cardBadge.className = "item-tag tag-card";
        cardBadge.title = `已插卡：${cardLabels.join("、")}`;
        cardBadge.textContent = `🃏 ${cardLabels.join("、")}`;
        body.append(cardBadge);
      }

      if (group.items.length === 1) {
        label.append(input, makeItemIconEl(plan.item.itemId), body);
      } else {
        label.append(input, body);
      }
      groupEl.append(label);
    }
    frag.append(groupEl);
  }

  selection.replaceChildren(frag);
  gear.disabled = busy || needsRefresh || !plans.length;
  applyEquipmentFilters();
  void hydrateItemIcons(iconIds);
}

function applyEquipmentFilters() {
  for (const row of equipmentItemRows()) {
    const plan = plans[Number(row.dataset.planIdx)];
    row.hidden = !plan || !matchesEquipment(plan, query.value, locationFilter.value);
  }
  updatePlan();
}

async function getStorage() {
  const {storage: current} = await gameRequest("/api/storage");
  if (!Array.isArray(current?.items)) throw new Error("無法讀取倉庫。");
  return current;
}

function clearToolPreview() {
  if (marketPreview) $("market-status").textContent = "角色資料已更新，請重新搜尋攤位。";
  clearMarketPreview();
}

async function loadGear(preserve = false, quiet = false) {
  if (busy) return;
  const version = ++loadVersion;
  loadingGear = true;
  if (!quiet) {
    $("market-fields").disabled = true;
    clearToolPreview();
    mailGear.disabled = mailStart.disabled = true;
    needsRefresh = true;
    mode.disabled = target.disabled = gear.disabled = start.disabled = true;
    character.textContent = "讀取目前角色中…";
    status("正在確認遊戲分頁的角色…");
  }
  const showStorage = storageMaterials.checked || storageWeapons.checked || mailIncludeStorage.checked ||
    Boolean($("panel-kachua") && !$("panel-kachua").hidden && (kachuaUseStorage?.checked || kachuaKeepAction?.value === "storage"));
  try {
    const {characters, activeName} = await gameRequest("/api/characters");
    if (version !== loadVersion || busy) return;
    const matches = (characters ?? []).filter(entry => activeName && entry.name === activeName);
    if (matches.length !== 1) {
      const fallbackRole = (characters ?? []).find(entry => entry && entry.running) || (characters ?? [])[0] || null;
      if (fallbackRole) {
        view = storage = null;
        activeRole = fallbackRole;
        needsRefresh = true;
        casinoReady = true;
        lastChecked = Date.now();
        mode.disabled = target.disabled = gear.disabled = start.disabled = mailGear.disabled = mailStart.disabled = $("market-fields").disabled = true;
        if (kachuaFields) kachuaFields.disabled = true;
        if (kachuaStart) kachuaStart.disabled = true;
        if (bjFields) bjFields.disabled = false;
        if (bjStart) bjStart.disabled = false;
        character.textContent = ownerUnlocked ? `目前角色（娛樂場）：${fallbackRole.name}` : `目前角色：${fallbackRole.name}`;
        renderEquipment();
        renderMailItems(false);
        renderKachuaPanel();
        status(
          ownerUnlocked
            ? "目前在選角／娛樂城畫面：娛樂場工具可直接使用；精練／攤位／寄信請先進入角色。"
            : "目前在選角畫面：請先進入角色後再使用精練或寄信工具。",
          "global",
        );
        if (ownerUnlocked && $("panel-blackjack") && !$("panel-blackjack").hidden) void ensureActiveCasinoState();
        return;
      }
      throw new Error("請先在遊戲分頁進入角色。");
    }
    const role = matches[0];
    if (!quiet) status(`正在讀取 ${role.name} 的背包…`);
    const [current, box] = await Promise.all([
      gameRequest(`/api/characters/${role.id}?deferCatchup=1`),
      showStorage ? getStorage() : null,
    ]);
    if (version !== loadVersion || busy) return;
    checkView(current, role.id);
    const sameRole = activeRole?.id === role.id && activeRole.name === role.name;
    lastChecked = Date.now();
    refresh.title = "上次同步 " + new Date().toLocaleTimeString();
    if (quiet && sameRole && !needsRefresh && view) {
      const prev = view.snapshot;
      const next = current.snapshot;
      const changed = view.running !== current.running || prev.mapId !== next.mapId ||
        skillLevel(view) !== skillLevel(current) || prev.character.jobLv !== next.character.jobLv ||
        prev.character.baseLv !== next.character.baseLv || prev.character.job !== next.character.job ||
        JSON.stringify(prev.equipment) !== JSON.stringify(next.equipment) ||
        JSON.stringify(prev.inventory) !== JSON.stringify(next.inventory) ||
        (showStorage && JSON.stringify(storage) !== JSON.stringify(box));
      if (!changed) {
        view = current;
        renderRoleMeta();
        updatePlan();
        updateMailPlan();
        renderKachuaPanel();
        return;
      }
      if (document.activeElement?.matches(".mail-qty-input")) {
        deferredSync = true;
        return;
      }
    }
    if (quiet && (!sameRole || needsRefresh || view?.snapshot.mapId !== current.snapshot.mapId)) clearToolPreview();
    const scroll = [selection.scrollTop, mailItemsEl.scrollTop];
    preserve &&= sameRole;
    if (!sameRole) {
      results.hidden = true;
      mailResults.hidden = true;
      mailMeta = null;
      mailMetaRoleId = mailStorageFees = null;
      $("market-status").textContent = "輸入道具名稱與單價上限，再搜尋攤位。";
    }
    if (box?.fees) mailStorageFees = box.fees;
    view = current;
    storage = box;
    activeRole = role;
    character.textContent = `目前角色：${role.name}`;
    const canUseSkill = skillLevel(view) > 0;
    mode.options[0].disabled = !canUseSkill;
    if (!preserve) mode.value = canUseSkill ? "weapon" : "weapon-npc";
    if (mode.value === "weapon" && !canUseSkill) mode.value = "weapon-npc";
    mode.disabled = $("market-fields").disabled = false;
    if (bjFields) bjFields.disabled = false;
    if (bjStart) bjStart.disabled = false;
    needsRefresh = false;
    casinoReady = true;
    updateMode(preserve);
    renderMailItems(preserve);
    renderKachuaPanel();
    if (preserve) {
      selection.scrollTop = scroll[0];
      mailItemsEl.scrollTop = scroll[1];
    }
    if (!$("panel-mail").hidden) void ensureMailMeta();
    if ($("panel-blackjack") && !$("panel-blackjack").hidden) void ensureActiveCasinoState();
  } catch (error) {
    if (version !== loadVersion || busy) return;
    needsRefresh = true;
    casinoReady = false;
    mode.disabled = target.disabled = $("market-fields").disabled = start.disabled = mailStart.disabled = true;
    if (kachuaFields) kachuaFields.disabled = true;
    if (kachuaStart) kachuaStart.disabled = true;
    if (bjFields) bjFields.disabled = true;
    if (bjStart) bjStart.disabled = true;
    clearToolPreview();
    if (quiet && activeRole && view) {
      gear.disabled = mailGear.disabled = true;
      character.textContent = "等待角色同步…";
      status(error.message + " 將自動重試。");
      return;
    }
    view = storage = activeRole = null;
    character.textContent = "尚未辨識目前角色";
    renderEquipment();
    renderMailItems(false);
    renderKachuaPanel();
    status(error.message);
  } finally {
    if (version === loadVersion) loadingGear = false;
  }
}

function updateMode(preserve) {
  const usesSkill = mode.value === "weapon";
  $("auto-equip-option").hidden = true;
  updateRefineSupplyVisibility();
  const previousLevel = preserve ? Number(target.value) : 0;
  const cap = usesSkill ? skillLevel(view) : 10;
  const hasNpc = catalog.refineTowns.includes(view.snapshot.mapId);
  const wsJobName = jobLabels?.whitesmith || "";
  $("mode-help").textContent = usesSkill
    ? `使用${wsJobName ? `${wsJobName}的` : ""}武器精練技能（每級消耗 1 份材料與 5 SP，享 Job Lv 加成，需逐級精練）。`
    : "須在有精練師的城鎮，使用伺服器快速精練（refineTo）一次到位；超過安全值須角色可穿戴，無須手動換裝。";
  target.replaceChildren(new Option("安全值 100%", "0"));
  for (let level = 1; level <= cap; level++) target.add(new Option(`+${level}`, level));
  target.value = String(previousLevel <= cap ? previousLevel : 0);
  target.disabled = needsRefresh || view.running || (!usesSkill && !hasNpc);
  renderEquipment(preserve);
  status(view.running ? "請先停止角色掛機。" : !usesSkill && !hasNpc
    ? "請先到有精練師的城鎮。" : plans.length
      ? "請勾選要精練的裝備。" : "", "refine");
}

function checkView(next, id) {
  if (next?.characterId !== id || !Array.isArray(next.snapshot?.inventory) || !next.snapshot.equipment || !next.snapshot.character) {
    throw new Error("伺服器未回傳完整的角色背包。");
  }
  return next;
}

async function runBatch() {
  if (busy || needsRefresh || !activeRole || !view) return;
  let chosen = selectedPlans();
  if (!chosen.length) return;
  const {id, name: roleName} = activeRole;
  busy = $("market-fields").disabled = true;
  clearMarketPreview();
  cancelled = false;
  mode.disabled = refresh.disabled = gear.disabled = start.disabled = target.disabled = true;
  setRefineSupplyDisabled(true);
  let success = 0;
  let failure = 0;
  let uncertain = 0;
  let refinedSteps = 0;
  let returnedToStorage = 0;
  let shopBought = 0;
  let shopSpent = 0;
  let vendingBought = 0;
  let vendingSpent = 0;
  let awaitingRefineCount = 0;
  let started = false;
  const renderRefineProgress = (running, currentAction = "") => {
    results.hidden = false;
    results.classList.toggle("callout-running", running);
    const done = success + failure;
    const pending = Math.max(0, chosen.length - done - uncertain);
    const extras = [
      uncertain ? `結果待確認 ${uncertain} 件` : "",
      returnedToStorage ? `已存回倉庫 ${returnedToStorage} 件` : "",
      shopBought ? `商店補材料 ${shopBought} 個（${shopSpent.toLocaleString()} Zeny）` : "",
      vendingBought ? `攤位買材料 ${vendingBought} 個（${vendingSpent.toLocaleString()} Zeny）` : "",
    ].filter(Boolean);
    const summaryLine = running
      ? `精練中（${done}／${chosen.length} 件）· 成功 ${success} 件 · 失敗 ${failure} 件 · 已精練 ${refinedSteps} 次`
      : `成功 ${success} 件 · 失敗 ${failure} 件 · 未完成 ${pending} 件 · 共精練 ${refinedSteps} 次`;
    results.textContent = [
      summaryLine,
      ...(currentAction ? [currentAction] : []),
      ...(extras.length ? [extras.join(" · ")] : []),
    ].join("\n");
  };
  try {
    await verifyActiveRole(activeRole);
    const fresh = checkView(await gameRequest(`/api/characters/${id}?deferCatchup=1`), id);
    if (fresh.running !== false || fresh.snapshot.mapId !== view.snapshot.mapId ||
        JSON.stringify(fresh.snapshot.equipment) !== JSON.stringify(view.snapshot.equipment) ||
        skillLevel(fresh) !== skillLevel(view) || fresh.snapshot.character.jobLv !== view.snapshot.character.jobLv) {
      throw new Error("角色或裝備狀態已變更。");
    }
    for (const plan of chosen.filter(p => p.source === "bag")) {
      const current = fresh.snapshot.inventory.find(x => x.uid === plan.item.uid);
      if (JSON.stringify(current) !== JSON.stringify(plan.item)) throw new Error("選取的背包裝備已變更。");
    }
    view = fresh;
    if (storage) {
      storage = await getStorage();
      for (const plan of chosen.filter(plan => plan.source === "storage")) {
        const item = storage.items.find(({sid}) => sid === plan.item.sid);
        if (JSON.stringify(item) !== JSON.stringify(plan.item)) throw new Error("選取的倉庫裝備已變更。");
      }
    }
    const supply = refineSupplyOptions();
    const batch = batchPlan(view, storage, chosen, supply, catalog);
    let vendingPreviewNote = "";
    if (batch.vendingBuy.length) {
      status("正在查詢目前城鎮攤位材料價格…");
      let estimatedVendingTotal = 0;
      const lines = [];
      let remainingZeny = view.snapshot.character.zeny - batch.fee - batch.zeny - batch.shopCost;
      for (const need of batch.vendingBuy) {
        const response = await gameRequest(`/api/vending?q=${encodeURIComponent(need.name)}`);
        if (!Array.isArray(response.shops)) throw new Error("無法讀取攤位。");
        const market = marketPlan(
          response,
          marketSlots,
          {id, mapId: view.snapshot.mapId, zeny: Math.max(0, remainingZeny)},
          {keyword: need.name, itemId: need.itemId, holes: "any", ceiling: need.maxPrice, quantity: need.qty},
          marketWeights,
        );
        if (market.count < need.qty) {
          throw new Error(`目前城鎮攤位單價 ${need.maxPrice.toLocaleString()} Zeny 以下的 ${need.name} 不足（需要 ${need.qty}，可買 ${market.count}）。`);
        }
        estimatedVendingTotal += market.total;
        remainingZeny -= market.total;
        lines.push(`${need.name} ×${need.qty} 約 ${market.total.toLocaleString()} Zeny`);
      }
      vendingPreviewNote = `\n目前攤位現貨估計：${lines.join("、")}（共約 ${estimatedVendingTotal.toLocaleString()} Zeny）。`;
    }
    const items = chosen.map(plan =>
      `${plan.source === "storage" ? "倉庫" : "背包"} · ${plan.name}${slotLabel(plan.item)} +${plan.from} → +${plan.target}`);
    const equipNote = chosen.some(plan => plan.needsEquip) ? "\n將暫時更換防具，請保持擴充視窗開啟，直到原裝備還原。" : "";
    if (!window.confirm(`確定由 ${roleName} 執行批次精練？\n${planSummary(chosen, batch)}${vendingPreviewNote}${equipNote}\n\n${items.join("\n")}`)) {
      status("已取消，未開始精練。", "refine");
      return;
    }
    started = true;
    renderRefineProgress(true, "準備執行批次精練…");
    stop.disabled = false;

    const send = async (current, command) => {
      const reply = await gameRequest(`/api/characters/${id}/commands`, guardedCommand(current, command));
      return checkView(reply.view, id);
    };

    const finishedStorageUids = new Set();
    const depositFinishedStorage = async reason => {
      while (finishedStorageUids.size) {
        const entries = [...finishedStorageUids].map(uid => [uid, 1]);
        const deposit = planAutoDeposit(view.snapshot, storage, entries, marketSlots);
        if (!deposit.items.length) break;
        status(`${reason}，正在將已完成的 ${deposit.totalQty} 件倉庫裝備存回倉庫…`);
        const beforeInventory = view.snapshot.inventory;
        const reply = await gameRequest(
          `/api/characters/${id}/commands`,
          guardedCommand(view, {type: "storageDeposit", items: deposit.items}),
        );
        const next = checkView(reply.view, id);
        verifyDeposited(beforeInventory, next.snapshot.inventory, deposit.items);
        view = next;
        renderRoleMeta(view);
        storage = Array.isArray(reply.storage?.items) ? reply.storage : await getStorage();
        for (const {uid} of deposit.items) finishedStorageUids.delete(uid);
        returnedToStorage += deposit.totalQty;
        renderRefineProgress(true);
      }
    };

    let remaining = chosen.map(plan => ({...plan, originSource: plan.source}));
    let waveIndex = 0;
    const skippedRefineVendors = new Set();
    let skippedRefineVendorCount = 0;

    while (!cancelled && remaining.length) {
      const needsExternalNow = remaining.some(plan => plan.source === "storage") ||
        supply.useStorageMaterials || supply.buyShopMetals || supply.buyVendingMaterials;
      if (needsExternalNow && finishedStorageUids.size && isOverHalfWeight(view.snapshot)) {
        await depositFinishedStorage("負重超過 50%");
      }

      let wave = planNextRefineWave(view, storage, remaining, supply, catalog);
      if (!wave.wavePlans.length && finishedStorageUids.size) {
        await depositFinishedStorage("騰出負重與背包空間");
        wave = planNextRefineWave(view, storage, remaining, supply, catalog);
      }
      if (!wave.wavePlans.length) {
        throw new Error(wave.blockedReason ?? "目前負重或背包空間不足以領取或購買下一批材料。");
      }

      let wavePlans = wave.wavePlans;
      const tail = remaining.slice(wavePlans.length);

      if (wave.withdraw.length) {
        waveIndex++;
        for (const plan of wavePlans.filter(plan => plan.source === "storage")) {
          const item = storage?.items?.find(({sid}) => sid === plan.item.sid);
          if (JSON.stringify(item) !== JSON.stringify(plan.item)) throw new Error("選取的倉庫裝備已變更。");
        }
        const fee = storage?.fees?.[view.snapshot.mapId];
        if (!Number.isFinite(fee)) throw new Error("請先讓角色回到有卡普拉倉庫服務的城鎮。");
        if (view.snapshot.character.zeny < fee) throw new Error(`Zeny 不足，無法支付倉庫費 ${fee} Zeny。`);
        status(batch.waves > 1
          ? `正在依負重自動領取第 ${waveIndex} 批倉庫物品…`
          : "正在取出倉庫物品…");
        const payload = guardedCommand(view, {type: "storageWithdraw", items: wave.withdraw});
        const reply = await gameRequest(`/api/characters/${id}/commands`, payload);
        const next = checkView(reply.view, id);
        wavePlans = associateWithdrawnEquipment(view, next, wavePlans);
        view = next;
        renderRoleMeta(view);
        storage = Array.isArray(reply.storage?.items) ? reply.storage : await getStorage();
      } else {
        wavePlans = wavePlans.map(plan => ({...plan, uid: plan.uid ?? plan.item.uid}));
      }

      for (const {itemId, name, qty, unitPrice, cost} of wave.shopBuy) {
        if (cancelled) break;
        if (view.snapshot.character.zeny < cost) {
          throw new Error(`Zeny 不足，向商店購買 ${name} ×${qty} 需要 ${cost.toLocaleString()} Zeny。`);
        }
        status(`正在向金屬商人購買 ${name} ×${qty}…`);
        const beforeInventory = view.snapshot.inventory;
        const reply = await gameRequest(
          `/api/characters/${id}/commands`,
          guardedCommand(view, {type: "buy", itemId, qty, shop: catalog.metalShop.shop}),
        );
        const next = checkView(reply.view, id);
        diffPurchasedBatch(beforeInventory, next.snapshot.inventory, [{itemId, qty}]);
        view = next;
        renderRoleMeta(view);
        shopBought += qty;
        shopSpent += unitPrice * qty;
        renderRefineProgress(true);
      }

      for (const {itemId, name, qty, maxPrice} of wave.vendingBuy) {
        let needQty = qty;
        while (!cancelled && needQty > 0) {
          status(`正在搜尋並向攤位購買 ${name} ×${needQty}（上限 ${maxPrice.toLocaleString()} Zeny）…`);
          const response = await gameRequest(`/api/vending?q=${encodeURIComponent(name)}`);
          if (!Array.isArray(response.shops)) throw new Error("無法讀取攤位。");
          const market = marketPlan(
            response,
            marketSlots,
            {id, mapId: view.snapshot.mapId, zeny: view.snapshot.character.zeny},
            {keyword: name, itemId, holes: "any", ceiling: maxPrice, quantity: needQty},
            marketWeights,
            skippedRefineVendors,
          );
          if (market.count < needQty) {
            const skipNote = skippedRefineVendorCount ? `（已跳過 ${skippedRefineVendorCount} 個購買失敗的攤位）` : "";
            throw new Error(`目前城鎮攤位單價 ${maxPrice.toLocaleString()} Zeny 以下的 ${name} 不足（需要 ${needQty}，可買 ${market.count}）${skipNote}。`);
          }
          let replanNeeded = false;
          for (const group of groupVendorOrders(market.orders)) {
            if (cancelled) break;
            const expectedPaid = group.orders.reduce((sum, entry) => sum + entry.item.price * entry.qty, 0);
            const groupQty = group.orders.reduce((sum, entry) => sum + entry.qty, 0);
            status(`正在向 ${group.seller} 購買 ${name} ×${groupQty}…`);
            const beforeInventory = view.snapshot.inventory;
            let reply;
            try {
              reply = await gameRequest(`/api/characters/${id}/vending/buy`, {
                vendorId: group.vendorId,
                orders: group.orders.map(({item, qty: orderQty}) => ({cartUid: item.cartUid, qty: orderQty, price: item.price})),
              });
            } catch (error) {
              if (!isSkippableVendorError(error)) throw error;
              skippedRefineVendors.add(group.vendorId);
              skippedRefineVendorCount++;
              const skipMsg = `攤位 ${group.seller} 購買失敗（${error.message}），已跳過並改找下一個攤位…`;
              status(skipMsg);
              renderRefineProgress(true, skipMsg);
              replanNeeded = true;
              break;
            }
            if (reply.result?.paid !== expectedPaid) throw new Error(`未能確認向 ${group.seller} 購買 ${name} 的金額。`);
            const next = reply.view?.characterId === id && Array.isArray(reply.view?.snapshot?.inventory)
              ? checkView(reply.view, id)
              : checkView(await gameRequest(`/api/characters/${id}?deferCatchup=1`), id);
            diffPurchasedBatch(beforeInventory, next.snapshot.inventory, group.orders);
            view = next;
            renderRoleMeta(view);
            needQty -= groupQty;
            vendingBought += groupQty;
            vendingSpent += reply.result.paid;
            renderRefineProgress(true);
          }
          if (!replanNeeded && needQty > 0 && !cancelled) {
            throw new Error(`未能買齊所需 ${name}（尚缺 ${needQty} 個）。`);
          }
        }
      }

      const carryOver = [];
      const usesFastRefine = wavePlans.length > 0 && wavePlans[0].method === "refineTo";
      if (usesFastRefine) {
        const fastBatches = groupWaveForRefineTo(view, wavePlans, wave.partialMaterials && wave.stepCap ? wave.stepCap : null);
        for (const fastBatch of fastBatches) {
          if (cancelled) break;
          let activePlans = fastBatch.plans;
          while (!cancelled && activePlans.length) {
            const currentBatch = {...fastBatch, plans: activePlans};
            const batchDesc = currentBatch.plans.length > 1
              ? `${currentBatch.name} ×${currentBatch.plans.length} 件 → +${currentBatch.target}`
              : `${currentBatch.name} +${currentBatch.plans[0].from} → +${currentBatch.target}`;
            status(`快速精練 ${batchDesc}…`);
            renderRefineProgress(true, `快速精練：${batchDesc}`);
            const payload = nextRefineToCommand(view, catalog, currentBatch);
            awaitingRefineCount = currentBatch.plans.length;
            const reply = await gameRequest(`/api/characters/${id}/commands`, payload);
            const next = checkView(reply.view, id);
            view = next;
            renderRoleMeta(view);
            const outcome = applyRefineToResult(next, reply, currentBatch);
            awaitingRefineCount = 0;
            refinedSteps += outcome.attempts;
            failure += outcome.broken.length;
            for (const donePlan of outcome.reached) {
              if (donePlan.from >= donePlan.target) {
                success++;
                if (donePlan.originSource === "storage") finishedStorageUids.add(donePlan.uid);
              } else {
                const origPlan = wavePlans.find(p => p.uid === donePlan.uid) ?? donePlan;
                const stepAdv = donePlan.from - origPlan.from;
                carryOver.push({
                  ...origPlan,
                  source: "bag",
                  item: donePlan.item,
                  from: donePlan.from,
                  steps: origPlan.steps.slice(stepAdv),
                  rates: origPlan.rates.slice(stepAdv),
                });
              }
            }
            const progressMsg = [
              `完成 ${currentBatch.name}（目標 +${currentBatch.target}）`,
              outcome.reached.length ? `達標 ${outcome.reached.length} 件` : "",
              outcome.broken.length ? `損壞 ${outcome.broken.length} 件` : "",
              outcome.pending.length ? `續做 ${outcome.pending.length} 件` : "",
            ].filter(Boolean).join(" · ");
            renderRefineProgress(true, progressMsg);
            if (outcome.stop === "cap" && outcome.pending.length) {
              activePlans = outcome.pending;
              await new Promise(resolve => setTimeout(resolve, 200));
            } else {
              activePlans = [];
            }
          }
          if (!cancelled && fastBatches.length > 1) {
            await new Promise(resolve => setTimeout(resolve, 180));
          }
        }
      } else {
        for (const plan of wavePlans) {
          if (cancelled) break;
          const original = plan.needsEquip ? {...view.snapshot.equipment} : null;
          let equipConfirmed = false;
          let level = plan.from;
          let broken = false;
          const maxStepsThisWave = wave.partialMaterials && wave.stepCap ? wave.stepCap : Infinity;
          let stepsThisWave = 0;
          try {
            if (original) {
              status(`正在穿戴 ${plan.name}…`);
              view = await send(view, {type: "equip", uid: plan.uid});
              equipConfirmed = Object.values(view.snapshot.equipment).includes(plan.uid);
              if (!equipConfirmed) throw new Error("未確認穿戴成功，請檢查裝備欄。");
            }
            while (!cancelled && level < plan.target && stepsThisWave < maxStepsThisWave) {
              const nextLevel = plan.method === "safe" ? plan.target : level + 1;
              const stepText = `目前：${plan.name} +${level} → +${nextLevel}`;
              status(`精練 ${plan.name} +${level} → +${nextLevel}…`);
              renderRefineProgress(true, stepText);
              const payload = nextRefineCommand(view, catalog, plan, plan.uid, level);
              awaitingRefineCount = 1;
              const reply = await gameRequest(`/api/characters/${id}/commands`, payload);
              const next = checkView(reply.view, id);
              view = next;
              renderRoleMeta(view);
              const outcome = refineOutcome(next, plan, level);
              awaitingRefineCount = 0;
              const stepDelta = plan.method === "safe" ? plan.target - level : 1;
              refinedSteps += stepDelta;
              if (outcome === "failure") {
                failure++;
                broken = true;
                renderRefineProgress(true, `失敗：${plan.name}（+${level} → +${nextLevel}）`);
                break;
              }
              stepsThisWave += stepDelta;
              if (nextLevel === plan.target) {
                success++;
                if (plan.originSource === "storage") finishedStorageUids.add(plan.uid);
              }
              level = nextLevel;
              renderRefineProgress(true, nextLevel === plan.target
                ? `達成目標：${plan.name} +${nextLevel}`
                : `成功：${plan.name} +${nextLevel}`);
              await new Promise(resolve => setTimeout(resolve, 450));
            }
          } finally {
            if (original) {
              status("正在換回原裝備…");
              try {
                if (!equipConfirmed || awaitingRefineCount > 0) {
                  view = checkView(await gameRequest(`/api/characters/${id}?deferCatchup=1`), id);
                }
                if (view.running) throw new Error("角色已開始掛機。");
                view = await restoreEquipment(view, original, plan.uid, catalog, send);
              } catch (error) {
                throw new Error(`未能確認原裝備已還原，請檢查裝備欄。${error.message}`);
              }
            }
          }
          if (!cancelled && !broken && level < plan.target) {
            const updatedItem = view.snapshot.inventory.find(item => item.uid === plan.uid);
            if (!updatedItem) throw new Error("無法確認未完成精練裝備的背包位置。");
            const advance = level - plan.from;
            carryOver.push({
              ...plan,
              source: "bag",
              item: updatedItem,
              from: level,
              steps: plan.steps.slice(advance),
              rates: plan.rates.slice(advance),
            });
          }
        }
      }
      remaining = [...carryOver, ...tail];
    }

    if (!cancelled && finishedStorageUids.size && isOverHalfWeight(view.snapshot)) {
      const fee = storage?.fees?.[view.snapshot.mapId];
      const canReturn = Number.isFinite(fee) && view.snapshot.character.zeny >= fee &&
        Array.isArray(storage?.items) && Number.isInteger(storage?.capacity) &&
        storage.items.length + finishedStorageUids.size <= storage.capacity;
      if (canReturn) await depositFinishedStorage("精練完成且負重超過 50%");
    }
    status(cancelled ? "批次已停止。" : "批次已結束。");
  } catch (error) {
    if (awaitingRefineCount > 0) uncertain += awaitingRefineCount;
    needsRefresh = true;
    status(`批次停止。${error.message} 請確認裝備欄。`);
  } finally {
    busy = $("market-fields").disabled = false;
    refresh.disabled = false;
    setRefineSupplyDisabled(false);
    stop.disabled = true;
    mode.disabled = needsRefresh;
    target.disabled = needsRefresh;
    if (started) {
      renderRefineProgress(false);
      if (storage) {
        needsRefresh = true;
        target.disabled = true;
      }
    }
    renderEquipment(!started);
    renderMailItems(true);
    if (started || needsRefresh) {
      const outcome = $("status").textContent;
      await loadGear(true, true);
      if (!needsRefresh && activeRole?.id === id) status(outcome, "refine");
    }
  }
}

function clearMarketPreview() {
  marketPreview = null;
  $("market-preview").hidden = true;
  $("market-preview").replaceChildren();
  $("market-buy").disabled = true;
  $("market-other").hidden = true;
  $("market-remote-list").replaceChildren();
}

async function verifyActiveRole(role) {
  const {characters, activeName} = await gameRequest("/api/characters");
  if (activeName !== role.name || !characters?.some(entry => entry.id === role.id && entry.name === activeName)) {
    throw new Error("遊戲分頁已切換角色，請更新物品。");
  }
}

async function searchMarket(role, criteria, excludeVendorIds = null) {
  await verifyActiveRole(role);
  const current = checkView(await gameRequest(`/api/characters/${role.id}?deferCatchup=1`), role.id);
  const {mapId, character: {zeny}} = current.snapshot;
  if (!Number.isSafeInteger(zeny) || zeny < 0) throw new Error("無法確認可用 Zeny。");
  const response = await gameRequest(`/api/vending?q=${encodeURIComponent(criteria.keyword)}`);
  if (!Array.isArray(response.shops)) throw new Error("無法讀取攤位。");
  return {...marketPlan(response, marketSlots, {id: role.id, mapId, zeny}, criteria, marketWeights, excludeVendorIds), current};
}

function lockMarket(locked) {
  busy = locked;
  if (!locked) updateMailPlan();
  $("market-fields").disabled = locked;
  mode.disabled = locked || needsRefresh;
  target.disabled = gear.disabled = refresh.disabled = locked;
  setRefineSupplyDisabled(locked);
  if (locked) start.disabled = true;
  else if (view) updateMode(true);
}

function marketRow({seller, item, isEquipment, cardSlots}, qty, town) {
  const row = document.createElement("li");
  row.className = "market-item-row";
  const refine = item.refine ? `+${item.refine} ` : "";
  const slotsText = isEquipment && Number.isInteger(cardSlots) ? `［${cardSlots} 洞］` : "";
  const cardLabels = resolveCardLabels(item, mailItems?.names ?? {});
  const flags = [
    item.unidentified && "未鑑定",
    item.broken && "損壞",
    cardLabels.length && `已插卡：${cardLabels.join("、")}`,
  ].filter(Boolean);
  const state = flags.length ? `（${flags.join("、")}）` : "";
  const textSpan = document.createElement("span");
  textSpan.textContent = `${refine}${item.name}${slotsText}${state} · ${item.price.toLocaleString()} Zeny ×${qty} · ${seller}` +
    (town ? ` · ${town}` : "");
  row.append(makeItemIconEl(item.itemId), textSpan);
  void hydrateItemIcons([item.itemId]);
  return row;
}

async function previewMarket() {
  if (busy || needsRefresh || !activeRole) return;
  const autoStore = marketAutoStore.checked;
  const storeAfter = marketStoreAfter.checked;
  const needsStorage = autoStore || storeAfter;
  const rawHoles = $("market-holes").value;
  const holes = rawHoles === "any" || rawHoles === "non-equip"
    ? rawHoles
    : rawHoles === "" ? NaN : Number(rawHoles);
  const criteria = {
    keyword: $("market-name").value.trim(),
    holes,
    ceiling: Number($("market-price").value),
    quantity: Number($("market-qty").value),
  };
  clearMarketPreview();
  const validHoles = criteria.holes === "any" || criteria.holes === "non-equip" ||
    (Number.isInteger(criteria.holes) && criteria.holes >= 0);
  if (!criteria.keyword || !validHoles ||
      !Number.isSafeInteger(criteria.ceiling) || criteria.ceiling < 1 ||
      !Number.isInteger(criteria.quantity) || criteria.quantity < 1 || criteria.quantity > 10000) {
    $("market-status").textContent = "請填寫道具名稱、篩選條件、單價上限與購買數量（1～10000）。";
    return;
  }
  lockMarket(true);
  try {
    const plan = await searchMarket(activeRole, criteria);
    let storeNote = "";
    if (plan.count && needsStorage) {
      if (plan.current.running !== false) {
        throw new Error("開啟自動存倉時，請先停止角色掛機（或取消勾選自動存倉）。");
      }
      if (plan.current.snapshot.activity === "dead") {
        throw new Error("角色目前處於死亡狀態，無法使用倉庫。");
      }
      const box = await getStorage();
      const fee = box.fees?.[plan.current.snapshot.mapId];
      if (!Number.isFinite(fee)) {
        throw new Error("目前城鎮沒有卡普拉倉庫服務，請取消勾選自動存倉或改到有倉庫的城鎮。");
      }
      const alreadyHeavy = isOverHalfWeight(plan.current.snapshot);
      if (autoStore && storeAfter) {
        storeNote = ` 負重超過 50% 分批存倉，購買完成後亦會將剩餘買到的物品全部存倉（每次倉庫費 ${fee} Zeny${alreadyHeavy ? "；目前負重已超過 50%，將按攤位批次存倉" : ""}）。`;
      } else if (storeAfter) {
        storeNote = ` 購買完成後自動將本次買到的物品全部存倉（每次倉庫費 ${fee} Zeny）。`;
      } else {
        storeNote = ` 負重超過 50% 自動存倉（每次倉庫費 ${fee} Zeny${alreadyHeavy ? "；目前負重已超過 50%，將按攤位批次存倉" : ""}）。`;
      }
    }
    const vendorCount = groupVendorOrders(plan.orders).length;
    const localStatus = plan.count
      ? `目前城鎮預計向 ${vendorCount} 個攤位購買 ${plan.count} 個，合計 ${plan.total.toLocaleString()} Zeny。${storeNote}`
      : plan.localMatches ? "目前 Zeny 不足。" : "目前城鎮沒有符合條件的道具。";
    $("market-status").textContent = localStatus +
      (plan.remote.length ? `其他城鎮有 ${plan.remote.length} 筆符合商品。` : "");
    $("market-remote-list").replaceChildren(...plan.remote.map(line =>
      marketRow(line, line.item.qty, marketTowns[line.mapId] ?? line.mapId)));
    $("market-other").hidden = !plan.remote.length;
    if (!plan.count) return;
    marketPreview = {criteria, plan, autoStore, storeAfter};
    $("market-preview").replaceChildren(...plan.orders.map(line =>
      marketRow(line, line.qty)));
    $("market-preview").hidden = false;
    $("market-buy").disabled = false;
  } catch (error) {
    $("market-status").textContent = error.message;
  } finally {
    lockMarket(false);
  }
}

async function buyMarket() {
  if (busy || needsRefresh || !activeRole || !marketPreview) return;
  if (marketPreview.autoStore !== marketAutoStore.checked || marketPreview.storeAfter !== marketStoreAfter.checked) {
    clearMarketPreview();
    $("market-status").textContent = "存倉選項已變更，請重新搜尋。";
    return;
  }
  const {criteria, plan} = marketPreview;
  const autoStore = marketAutoStore.checked;
  const storeAfter = marketStoreAfter.checked;
  const needsStorage = autoStore || storeAfter;
  const role = activeRole;
  lockMarket(true);
  let bought = 0;
  let paid = 0;
  let stored = 0;
  let storageFees = 0;
  let depositRuns = 0;
  let submitted = false;
  try {
    const fresh = await searchMarket(role, criteria);
    if (JSON.stringify(fresh.orders) !== JSON.stringify(plan.orders)) {
      throw new Error("攤位商品、價格或可購買數量已變動，請重新搜尋。");
    }
    let currentView = fresh.current;
    let storageBox = null;
    const pendingDeposit = new Map();
    if (needsStorage) {
      if (currentView.running !== false) {
        throw new Error("開啟自動存倉時，請先停止角色掛機。");
      }
      if (currentView.snapshot.activity === "dead") {
        throw new Error("角色目前處於死亡狀態，無法自動存倉。");
      }
      storageBox = await getStorage();
      if (!Number.isFinite(storageBox.fees?.[currentView.snapshot.mapId])) {
        throw new Error("目前城鎮沒有卡普拉倉庫服務，無法自動存倉。");
      }
    }

    const flushAutoDeposit = async reason => {
      while (pendingDeposit.size) {
        const deposit = planAutoDeposit(currentView.snapshot, storageBox, pendingDeposit.entries(), marketSlots);
        if (!deposit.items.length) break;
        $("market-status").textContent = `已購買 ${bought}／${fresh.count} 個，${reason}，正在自動存倉（${deposit.totalQty} 個）…`;
        const beforeInventory = currentView.snapshot.inventory;
        const reply = await gameRequest(
          `/api/characters/${role.id}/commands`,
          guardedCommand(currentView, {type: "storageDeposit", items: deposit.items}),
        );
        const next = checkView(reply.view, role.id);
        verifyDeposited(beforeInventory, next.snapshot.inventory, deposit.items);
        currentView = next;
        renderRoleMeta(currentView);
        storageBox = Array.isArray(reply.storage?.items) ? reply.storage : await getStorage();
        for (const {uid, qty} of deposit.items) {
          const remaining = (pendingDeposit.get(uid) ?? 0) - qty;
          if (remaining > 0) pendingDeposit.set(uid, remaining);
          else pendingDeposit.delete(uid);
        }
        stored += deposit.totalQty;
        storageFees += deposit.fee;
        depositRuns++;
      }
    };

    const targetCount = fresh.count;
    const skippedVendors = new Set();
    const skippedSellers = [];
    let currentOrders = fresh.orders;

    while (bought < targetCount) {
      let replanNeeded = false;
      for (const group of groupVendorOrders(currentOrders)) {
        const queue = group.orders.map(order => ({...order}));
        let vendorFailed = false;
        while (queue.length) {
          if (autoStore && pendingDeposit.size && isOverHalfWeight(currentView.snapshot)) {
            await flushAutoDeposit("負重超過 50%");
          }
          let batch = takeVendorBatch(queue, currentView.snapshot, autoStore);
          if (!batch.length && autoStore && pendingDeposit.size) {
            await flushAutoDeposit("騰出負重與背包空間");
            batch = takeVendorBatch(queue, currentView.snapshot, autoStore);
          }
          if (!batch.length) {
            throw new Error("目前剩餘負重或背包空間不足，無法繼續購買。");
          }
          const expectedPaid = batch.reduce((sum, entry) => sum + entry.item.price * entry.qty, 0);
          const batchQty = batch.reduce((sum, entry) => sum + entry.qty, 0);
          if (autoStore && currentView.snapshot.character.zeny < expectedPaid) {
            throw new Error("扣除倉庫費後 Zeny 不足，無法繼續購買。");
          }
          $("market-status").textContent = `正在向 ${group.seller} 購買 ${batchQty} 個（累計 ${bought}／${targetCount}）…`;
          let reply;
          try {
            reply = await gameRequest(`/api/characters/${role.id}/vending/buy`, {
              vendorId: group.vendorId,
              orders: batch.map(({item, qty}) => ({cartUid: item.cartUid, qty, price: item.price})),
            });
          } catch (error) {
            if (!isSkippableVendorError(error)) {
              submitted = true;
              throw error;
            }
            skippedVendors.add(group.vendorId);
            skippedSellers.push(`${group.seller}（${error.message}）`);
            $("market-status").textContent = `攤位 ${group.seller} 購買失敗（${error.message}），已跳過並改找下一個攤位…`;
            vendorFailed = true;
            replanNeeded = true;
            break;
          }
          submitted = true;
          const {result} = reply;
          if (result?.paid !== expectedPaid) throw new Error("未能確認這筆購買金額。");
          bought += batchQty;
          paid += result.paid;
          if (needsStorage) {
            const nextView = reply.view?.characterId === role.id && Array.isArray(reply.view?.snapshot?.inventory)
              ? checkView(reply.view, role.id)
              : checkView(await gameRequest(`/api/characters/${role.id}?deferCatchup=1`), role.id);
            const added = diffPurchasedBatch(currentView.snapshot.inventory, nextView.snapshot.inventory, batch);
            for (const entry of added) {
              pendingDeposit.set(entry.uid, (pendingDeposit.get(entry.uid) ?? 0) + entry.qty);
            }
            currentView = nextView;
            renderRoleMeta(currentView);
            if (autoStore && isOverHalfWeight(currentView.snapshot) && pendingDeposit.size) {
              await flushAutoDeposit("負重超過 50%");
            }
          } else if (reply.view?.characterId === role.id && Array.isArray(reply.view?.snapshot?.inventory)) {
            currentView = checkView(reply.view, role.id);
            renderRoleMeta(currentView);
          }
        }
        if (vendorFailed) break;
      }
      if (!replanNeeded) break;
      if (bought >= targetCount) break;
      const remainingQty = targetCount - bought;
      const replan = await searchMarket(role, {...criteria, quantity: remainingQty}, skippedVendors);
      currentView = replan.current;
      renderRoleMeta(currentView);
      if (!replan.count) break;
      currentOrders = replan.orders;
    }
    if (storeAfter && pendingDeposit.size) {
      await flushAutoDeposit("購買完成");
    }
    const storedSummary = stored
      ? `；已自動存倉 ${stored} 個（${depositRuns} 次，倉庫費 ${storageFees.toLocaleString()} Zeny）`
      : "";
    const skipSummary = skippedSellers.length
      ? `；已跳過 ${skippedSellers.length} 個失敗攤位（${skippedSellers.slice(0, 3).join("、")}${skippedSellers.length > 3 ? "…" : ""}）`
      : "";
    const shortfall = bought < targetCount ? `（尚缺 ${targetCount - bought} 個，目前城鎮無其他符合條件的攤位）` : "";
    $("market-status").textContent = `已購買 ${bought} 個，共花費 ${paid.toLocaleString()} Zeny${storedSummary}${skipSummary}${shortfall}。`;
  } catch (error) {
    const storedNote = stored
      ? `（已自動存倉 ${stored} 個，倉庫費 ${storageFees.toLocaleString()} Zeny）`
      : "";
    $("market-status").textContent = `購買停止。已確認 ${bought} 個、${paid.toLocaleString()} Zeny${storedNote}。${error.message}${submitted ? " 請先確認背包與倉庫再重試。" : ""}`;
  } finally {
    clearMarketPreview();
    lockMarket(false);
    if (submitted) await loadGear(true);
  }
}

function renderMarketPresets(selectedId = "") {
  marketPresetSelect.replaceChildren(new Option("— 常用掃貨預設 —", ""));
  for (const preset of marketPresets) {
    marketPresetSelect.add(new Option(preset.name, preset.id));
  }
  marketPresetSelect.value = marketPresets.some(item => item.id === selectedId) ? selectedId : "";
  marketPresetDelete.disabled = !marketPresetSelect.value;
}

function saveMarketLastQuery() {
  try {
    localStorage.setItem(storageKeys.marketLastQuery, JSON.stringify({
      keyword: $("market-name").value,
      holes: $("market-holes").value,
      ceiling: $("market-price").value,
      quantity: $("market-qty").value,
    }));
  } catch {}
}

function saveMarketPresets() {
  try {
    localStorage.setItem(storageKeys.marketPresets, JSON.stringify(marketPresets));
  } catch {}
}

function loadMarketPrefs() {
  try {
    const savedAutoStore = localStorage.getItem(marketAutoStoreKey);
    marketAutoStore.checked = savedAutoStore === null ? true : savedAutoStore === "true";
  } catch {
    marketAutoStore.checked = true;
  }
  try {
    marketStoreAfter.checked = localStorage.getItem(marketStoreAfterKey) === "true";
  } catch {
    marketStoreAfter.checked = false;
  }
  try {
    const last = sanitizeMarketQuery(JSON.parse(localStorage.getItem(storageKeys.marketLastQuery)));
    $("market-name").value = last.keyword;
    $("market-holes").value = last.holes;
    $("market-price").value = last.ceiling;
    $("market-qty").value = last.quantity || "1";
  } catch {}
  try {
    const raw = JSON.parse(localStorage.getItem(storageKeys.marketPresets));
    marketPresets = (Array.isArray(raw) ? raw : []).map(sanitizeMarketPreset).filter(Boolean);
  } catch {
    marketPresets = [];
  }
  renderMarketPresets();
}

loadMarketPrefs();
marketAutoStore.onchange = () => {
  try { localStorage.setItem(marketAutoStoreKey, String(marketAutoStore.checked)); } catch {}
};
marketStoreAfter.onchange = () => {
  try { localStorage.setItem(marketStoreAfterKey, String(marketStoreAfter.checked)); } catch {}
};

// =========================================================================
// Quick Batch Mail (5 items per mail)
// =========================================================================

function loadMailPrefs() {
  try {
    const saved = sanitizeMailPrefs(JSON.parse(localStorage.getItem(storageKeys.mailPrefs)));
    mailTo.value = saved.to;
    mailNote.value = saved.note;
    mailIncludeStorage.checked = saved.includeStorage === true;
    mailLocation.disabled = !mailIncludeStorage.checked;
    if (!mailIncludeStorage.checked) mailLocation.value = "";
  } catch {}
}

function saveMailPrefs() {
  try {
    localStorage.setItem(storageKeys.mailPrefs, JSON.stringify({
      to: mailTo.value,
      note: mailNote.value,
      ...(mailIncludeStorage.checked ? {includeStorage: true} : {}),
    }));
  } catch {}
}

function mailItemRows() {
  return [...mailItemsEl.querySelectorAll(".mail-row")];
}

function rowCheckbox(row) {
  return row.querySelector('input.mail-item-cb, input[type="checkbox"]');
}

function rowQtyInput(row) {
  return row.querySelector(".mail-qty-input");
}

function rowSendQty(row, entry) {
  const input = rowQtyInput(row);
  if (!input) return entry.item.qty;
  const raw = Number(input.value);
  return Number.isSafeInteger(raw) && raw >= 1 && raw <= entry.item.qty ? raw : 0;
}

function selectedMailItems() {
  return mailItemRows()
    .filter(row => rowCheckbox(row)?.checked)
    .map(row => {
      const entry = mailList[Number(row.dataset.idx)];
      if (!entry) return null;
      return {...entry, qty: rowSendQty(row, entry)};
    })
    .filter(Boolean);
}

function syncMailGroupHeaders() {
  for (const groupEl of mailItemsEl.querySelectorAll(".gear-group")) {
    const rows = [...groupEl.querySelectorAll(".mail-row")];
    const visible = rows.filter(r => !r.hidden);
    groupEl.hidden = visible.length === 0;
    const headCb = groupEl.querySelector(".gear-group-cb");
    const countEl = groupEl.querySelector(".gear-group-count");
    const metaEl = groupEl.querySelector(".gear-group-meta");
    if (!headCb) continue;
    const selCount = visible.filter(r => rowCheckbox(r)?.checked).length;
    headCb.disabled = visible.length === 0 || mailGear.disabled;
    headCb.checked = visible.length > 0 && selCount === visible.length;
    headCb.indeterminate = selCount > 0 && !headCb.checked;
    if (countEl) countEl.textContent = `${visible.length} 項`;
    if (metaEl) metaEl.textContent = selCount > 0 ? `已選 ${selCount}/${visible.length}` : "";
  }
}

async function ensureMailMeta(force = false) {
  if (!activeRole || !view) return;
  const needBox = force || !mailStorageFees || (mailIncludeStorage.checked && !storage);
  if (!force && mailMeta && mailMetaRoleId === activeRole.id && !needBox) {
    updateMailPlan();
    renderMailInbox();
    return;
  }
  const roleId = activeRole.id;
  const version = loadVersion;
  try {
    const [meta, box] = await Promise.all([
      gameRequest(`/api/characters/${roleId}/mail`),
      needBox ? getStorage() : Promise.resolve(storage),
    ]);
    if (activeRole?.id !== roleId || version !== loadVersion || busy) return;
    mailMeta = meta;
    mailMetaRoleId = roleId;
    if (box) {
      storage = box;
      if (box.fees) mailStorageFees = box.fees;
    }
    if (Number.isInteger(meta?.maxNote) && meta.maxNote > 0) {
      mailNote.maxLength = meta.maxNote;
    }
    if (mailIncludeStorage.checked) renderMailItems(true);
    else updateMailPlan();
    renderMailInbox();
  } catch {
    updateMailPlan();
    renderMailInbox();
  }
}

function stopMailAutoClaim(note = "") {
  if (mailAutoClaimTimer) {
    clearInterval(mailAutoClaimTimer);
    mailAutoClaimTimer = null;
  }
  mailAutoClaimRoleId = null;
  if (mailAutoClaim) mailAutoClaim.checked = false;
  if (note && mailClaimStatus) {
    mailClaimStatus.hidden = false;
    mailClaimStatus.classList.remove("callout-running");
    mailClaimStatus.textContent = note;
  }
  renderMailInbox();
}

function renderMailInbox() {
  if (!mailInboxBadge || !mailClaimAllBtn) return;
  if (mailAutoClaim?.checked && activeRole?.id != null && mailAutoClaimRoleId != null && activeRole.id !== mailAutoClaimRoleId) {
    stopMailAutoClaim("角色已切換，已自動關閉持續收信。");
    return;
  }
  if (!view || !activeRole) {
    mailInboxBadge.textContent = "尚未讀取";
    mailInboxList.replaceChildren();
    mailInboxList.hidden = true;
    mailClaimReturnableRow.hidden = true;
    mailInboxRefresh.disabled = true;
    mailAutoClaim.disabled = true;
    mailClaimAllBtn.disabled = true;
    mailClaimAllBtn.textContent = "📥 全部收進倉庫";
    mailClaimStopBtn.disabled = !mailClaimRunning && !mailAutoClaim.checked;
    return;
  }
  if (!mailMeta || mailMetaRoleId !== activeRole.id) {
    mailInboxBadge.textContent = "讀取中…";
    mailInboxList.replaceChildren();
    mailInboxList.hidden = true;
    mailClaimReturnableRow.hidden = true;
    mailInboxRefresh.disabled = busy || needsRefresh;
    mailAutoClaim.disabled = needsRefresh;
    mailClaimAllBtn.disabled = true;
    mailClaimAllBtn.textContent = "📥 全部收進倉庫";
    mailClaimStopBtn.disabled = !mailClaimRunning && !mailAutoClaim.checked;
    return;
  }

  const info = listClaimableMails(mailMeta, { includeReturnable: mailClaimReturnable.checked });
  const badgeParts = [`收到 ${info.inboxCount} 封`];
  if (info.returnableCount > 0) badgeParts.push(`可取回 ${info.returnableCount}`);
  mailInboxBadge.textContent = info.inboxCount === 0 && info.returnableCount === 0
    ? "收信箱空"
    : badgeParts.join(" · ");

  mailClaimReturnableRow.hidden = info.returnableCount === 0;
  if (info.returnableCount > 0) {
    mailClaimReturnableLabel.textContent = `同時取回已退回／過期的寄出信件（${info.returnableCount} 封）`;
  } else if (mailClaimReturnable.checked) {
    mailClaimReturnable.checked = false;
  }

  const names = mailItems?.names ?? {};
  mailInboxList.replaceChildren(...info.mails.map(mail => {
    const li = document.createElement("li");
    li.className = `mail-inbox-row${mail.kind === "returned" ? " is-returned" : ""}`;
    const top = document.createElement("div");
    top.className = "mail-inbox-top";
    const fromSpan = document.createElement("span");
    fromSpan.className = "mail-inbox-from";
    fromSpan.textContent = mail.kind === "returned"
      ? `↩ 退回／過期（給 ${mail.to || "對方"}）`
      : `✉ ${mail.from || "好友"}`;
    const cntSpan = document.createElement("span");
    cntSpan.className = "item-tag tag-src";
    cntSpan.textContent = `${mail.items.length} 項`;
    top.append(fromSpan, cntSpan);

    const itemsSpan = document.createElement("div");
    itemsSpan.className = "mail-inbox-items";
    itemsSpan.textContent = formatMailSummaryItems(mail.items, names, marketSlots).join("、");
    li.append(top, itemsSpan);

    if (mail.note) {
      const noteSpan = document.createElement("div");
      noteSpan.className = "mail-inbox-note";
      noteSpan.textContent = `「${mail.note}」`;
      li.append(noteSpan);
    }
    return li;
  }));
  mailInboxList.hidden = info.mails.length === 0;

  const storageFee = mailStorageFees?.[view.snapshot.mapId];
  const inKafraTown = mailStorageFees ? Number.isFinite(storageFee) : true;
  const alive = view.snapshot.activity !== "dead";
  mailInboxRefresh.disabled = busy || needsRefresh;
  mailAutoClaim.disabled = needsRefresh;
  mailClaimAllBtn.textContent = info.mails.length > 0
    ? `📥 收進倉庫 (${info.mails.length})`
    : "📥 全部收進倉庫";
  mailClaimAllBtn.disabled = busy || needsRefresh || info.mails.length === 0 || !inKafraTown || !alive;
  mailClaimStopBtn.disabled = !mailClaimRunning && !mailAutoClaim.checked;
}

async function runMailClaimToStorage({ silent = false } = {}) {
  if (busy || needsRefresh || !activeRole || !view) return;
  const role = activeRole;
  clearMarketPreview();
  busy = $("market-fields").disabled = true;
  mailClaimRunning = true;
  mailClaimCancelled = false;
  refresh.disabled = mailGear.disabled = mailStart.disabled = mailTo.disabled = mailNote.disabled =
    mailIncludeStorage.disabled = mailInboxRefresh.disabled = mailClaimAllBtn.disabled = true;
  mailClaimStopBtn.disabled = false;

  let claimedMails = 0;
  let claimedItems = 0;
  let claimedQty = 0;
  let totalTarget = 0;

  const setClaimProgress = (running, text) => {
    mailClaimStatus.hidden = false;
    mailClaimStatus.classList.toggle("callout-running", running);
    mailClaimStatus.textContent = text;
  };

  try {
    await verifyActiveRole(role);
    if (!silent) status("正在檢查收信箱與城鎮倉庫服務…", "mail");
    const [freshView, freshMail, freshStorage] = await Promise.all([
      gameRequest(`/api/characters/${role.id}?deferCatchup=1`),
      gameRequest(`/api/characters/${role.id}/mail`),
      mailStorageFees ? Promise.resolve(storage) : getStorage(),
    ]);
    let currentView = checkView(freshView, role.id);
    view = currentView;
    renderRoleMeta(currentView);
    mailMeta = freshMail;
    mailMetaRoleId = role.id;
    if (freshStorage) {
      storage = freshStorage;
      if (freshStorage.fees) mailStorageFees = freshStorage.fees;
    }

    const storageFee = mailStorageFees?.[currentView.snapshot.mapId];
    validateMailClaimPrereqs(currentView.snapshot, storageFee);

    const queueInfo = listClaimableMails(mailMeta, { includeReturnable: mailClaimReturnable.checked });
    totalTarget = queueInfo.mails.length;
    renderMailInbox();
    if (!totalTarget) {
      if (!silent) {
        setClaimProgress(false, "目前收信箱沒有可領取的信件。");
        status("收信箱沒有可領取的信件。", "mail");
      }
      return;
    }

    for (const mail of queueInfo.mails) {
      if (mailClaimCancelled) break;
      const idx = claimedMails + 1;
      const fromText = mail.kind === "returned" ? `退回信件（給 ${mail.to}）` : `${mail.from} 寄來的信`;
      setClaimProgress(true, `正在收信進倉庫（${idx}／${totalTarget} 封）：${fromText}…`);
      status(`正在領取第 ${idx}／${totalTarget} 封信到倉庫…`, "mail");

      const cmd = buildMailClaimCommand(mail.id, { toStorage: true });
      const reply = await gameRequest(
        `/api/characters/${role.id}/commands`,
        guardedCommand(currentView, cmd),
      );
      if (reply.view) {
        currentView = checkView(reply.view, role.id);
        view = currentView;
        renderRoleMeta(currentView);
      }
      if (reply.mail) {
        mailMeta = reply.mail;
        mailMetaRoleId = role.id;
      }
      if (reply.storage?.items) {
        storage = reply.storage;
        if (reply.storage.fees) mailStorageFees = reply.storage.fees;
      }
      claimedMails += 1;
      claimedItems += mail.items.length;
      for (const it of mail.items) claimedQty += Math.max(0, Number(it?.qty) || 0);
      renderMailInbox();

      if (idx < totalTarget && !mailClaimCancelled) {
        await new Promise(resolve => setTimeout(resolve, isPreview ? 20 : 220));
      }
    }

    const doneText = mailClaimCancelled
      ? `已停止收信：共收進倉庫 ${claimedMails}／${totalTarget} 封（${claimedItems} 項、合計 ${claimedQty.toLocaleString()} 個）。`
      : `已完成收信到倉庫：共 ${claimedMails} 封（${claimedItems} 項、合計 ${claimedQty.toLocaleString()} 個，免倉庫費）。`;
    setClaimProgress(false, doneText);
    status(doneText, "mail");

    if (claimedMails > 0) {
      if (mailIncludeStorage.checked || storageWeapons.checked || storageMaterials.checked) {
        storage = await getStorage().catch(() => storage);
      }
      renderMailItems(true);
      renderEquipment(true);
    }
  } catch (error) {
    const errText = claimedMails > 0
      ? `收信中斷（已收 ${claimedMails}／${totalTarget} 封）：${error.message}`
      : `收信失敗：${error.message}`;
    setClaimProgress(false, errText);
    status(errText, "mail");
    if (mailAutoClaim.checked) {
      stopMailAutoClaim(`${errText}（已暫停持續自動收信）`);
    }
  } finally {
    busy = $("market-fields").disabled = false;
    mailClaimRunning = false;
    refresh.disabled = mailTo.disabled = mailNote.disabled = mailIncludeStorage.disabled = false;
    mailGear.disabled = needsRefresh || !mailList.length;
    updateMailPlan();
    renderMailInbox();
  }
}

async function pollMailAutoClaim() {
  if (mailAutoClaimBusy || !mailAutoClaim?.checked) return;
  if (busy || needsRefresh || !activeRole || !view) return;
  if (mailAutoClaimRoleId != null && activeRole.id !== mailAutoClaimRoleId) {
    stopMailAutoClaim("角色已切換，已自動關閉持續收信。");
    return;
  }
  mailAutoClaimBusy = true;
  try {
    const roleId = activeRole.id;
    const freshMail = await gameRequest(`/api/characters/${roleId}/mail`);
    if (!mailAutoClaim.checked || activeRole?.id !== roleId || busy) return;
    mailMeta = freshMail;
    mailMetaRoleId = roleId;
    renderMailInbox();
    const info = listClaimableMails(mailMeta, { includeReturnable: mailClaimReturnable.checked });
    if (info.mails.length > 0) {
      await runMailClaimToStorage({ silent: true });
    }
  } catch {
    // Ignore transient poll hiccups; next tick will retry
  } finally {
    mailAutoClaimBusy = false;
  }
}

function syncMailAutoClaimTimer() {
  if (mailAutoClaimTimer) {
    clearInterval(mailAutoClaimTimer);
    mailAutoClaimTimer = null;
  }
  if (!mailAutoClaim?.checked) {
    mailAutoClaimRoleId = null;
    renderMailInbox();
    return;
  }
  mailAutoClaimRoleId = activeRole?.id ?? null;
  mailClaimStatus.hidden = false;
  mailClaimStatus.classList.remove("callout-running");
  mailClaimStatus.textContent = "已開啟持續自動收信：每 10 秒檢查收信箱，有新信自動領進倉庫。";
  renderMailInbox();
  mailAutoClaimTimer = setInterval(() => void pollMailAutoClaim(), 10000);
  void pollMailAutoClaim();
}

function formatMailSkippedSummary(skipped) {
  const parts = [];
  if (skipped.worn) parts.push(`穿戴中 ${skipped.worn}`);
  if (skipped.locked) parts.push(`上鎖 ${skipped.locked}`);
  if (skipped.bound) parts.push(`綁定 ${skipped.bound}`);
  if (skipped.noTrade) parts.push(`不可交易 ${skipped.noTrade}`);
  return parts.length ? `已自動略過：${parts.join("、")}。` : "";
}

function updateMailPlan() {
  syncMailGroupHeaders();
  const chosen = selectedMailItems();
  const visible = mailItemRows().filter(row => !row.hidden);
  const visibleSelected = visible.filter(row => rowCheckbox(row)?.checked).length;
  const hiddenSelected = chosen.length - visibleSelected;
  const maxItems = mailMeta?.maxItems ?? DEFAULT_MAX_MAIL_ITEMS;

  $("mail-cap").textContent = `每封最多 ${maxItems} 項`;
  $("mail-clear").disabled = !chosen.length || busy;
  $("mail-empty").hidden = !mailList.length || visible.length > 0;
  mailSelectAll.disabled = visible.length === 0;
  mailSelectAll.checked = visible.length > 0 && visibleSelected === visible.length;
  mailSelectAll.indeterminate = visibleSelected > 0 && !mailSelectAll.checked;

  mailStart.disabled = true;
  const summaryEl = $("mail-plan");
  const skippedText = formatMailSkippedSummary(mailSkipped);
  if (!view || !activeRole) {
    $("mail-count").textContent = "顯示 0 ／ 0 項 · 已選 0 項";
    summaryEl.textContent = "尚未讀取角色背包。";
    return;
  }
  if (!mailList.length) {
    $("mail-count").textContent = "顯示 0 ／ 0 項 · 已選 0 項";
    const emptyMsg = mailIncludeStorage.checked ? "背包與倉庫中沒有可寄出的物品。" : "背包中沒有可寄出的物品。";
    summaryEl.textContent = [emptyMsg, skippedText].filter(Boolean).join("\n");
    return;
  }
  if (!chosen.length) {
    $("mail-count").textContent = `顯示 ${visible.length} ／ ${mailList.length} 項 · 已選 0 項`;
    summaryEl.textContent = ["請勾選要寄出的物品。", skippedText].filter(Boolean).join("\n");
    return;
  }

  if (chosen.some(entry => !entry.qty)) {
    $("mail-count").textContent = `已選 ${chosen.length} 項 · 數量有誤`;
    summaryEl.textContent = "寄出數量須為正整數，且不能超過持有數量。";
    return;
  }
  const recipient = mailTo.value.trim();
  const bagChosenCount = chosen.filter(entry => entry.source === "bag").length;
  const storageChosenCount = chosen.length - bagChosenCount;
  const totalQty = chosen.reduce((sum, entry) => sum + entry.qty, 0);

  const storageFee = mailStorageFees?.[view.snapshot.mapId];
  let simPlan = null;
  let simError = null;
  if (mailMeta && mailStorageFees) {
    try {
      simPlan = simulateFullMailPlan(view.snapshot, storage, chosen, {
        recipient: recipient || "__preview__",
        note: mailNote.value,
        mailFee: mailMeta.fee,
        storageFee,
        maxItems,
        maxNote: mailMeta.maxNote ?? 200,
        weights: marketWeights,
        nonStackableIds: mailItems?.nonStackableIds ?? [],
        names: mailItems?.names ?? {},
      });
    } catch (error) {
      simError = error.message;
    }
  }

  const estMails = simPlan ? simPlan.mailCount : Math.ceil(chosen.length / maxItems);
  $("mail-count").textContent = `顯示 ${visible.length} ／ ${mailList.length} 項 · 已選 ${chosen.length} 項` +
    (estMails ? `（分 ${estMails} 封）` : "") +
    (hiddenSelected ? `（含篩選隱藏 ${hiddenSelected} 項）` : "");

  if (busy || needsRefresh) return;

  const sourceBreakdown = storageChosenCount
    ? `（背包 ${bagChosenCount} 項、倉庫 ${storageChosenCount} 項，合計 ${totalQty.toLocaleString()} 個）`
    : `（合計 ${totalQty.toLocaleString()} 個）`;
  const lines = [];
  if (simPlan) {
    lines.push(
      simPlan.storageWaveCount
        ? `已選 ${chosen.length} 項${sourceBreakdown}；倉庫將依負重上限分 ${simPlan.storageWaveCount} 批領出，合計 ${simPlan.mailCount} 封寄出（每封最多 ${maxItems} 項）。`
        : `已選 ${chosen.length} 項${sourceBreakdown}，每封最多 ${maxItems} 項，將分 ${simPlan.mailCount} 封寄出。`,
    );
    const feeDetail = simPlan.withdrawFeeTotal
      ? `郵資 ${simPlan.mailFeeTotal.toLocaleString()}（每封 ${simPlan.feePerMail.toLocaleString()}）+ 倉庫領出費 ${simPlan.withdrawFeeTotal.toLocaleString()} Zeny`
      : `每封寄送費 ${mailMeta.fee.toLocaleString()} + 倉庫費 ${storageFee.toLocaleString()} Zeny`;
    lines.push(`費用合計 ${simPlan.totalFee.toLocaleString()} Zeny（${feeDetail}）。`);
  } else if (simError) {
    lines.push(`已選 ${chosen.length} 項${sourceBreakdown}。`);
    lines.push(simError);
    if (skippedText) lines.push(skippedText);
    summaryEl.textContent = lines.join("\n");
    return;
  } else {
    lines.push(`已選 ${chosen.length} 項${sourceBreakdown}，寄出前會自動確認負重、郵資與當地倉庫費。`);
  }

  if (!recipient) {
    lines.push("請先填入收件人角色名稱。");
    if (skippedText) lines.push(skippedText);
    summaryEl.textContent = lines.join("\n");
    return;
  }
  if (view.snapshot.activity === "dead") {
    lines.push("角色目前處於死亡狀態，無法寄信。");
    if (skippedText) lines.push(skippedText);
    summaryEl.textContent = lines.join("\n");
    return;
  }
  if (skippedText) lines.push(skippedText);
  summaryEl.textContent = lines.join("\n");
  mailStart.disabled = false;
}

function applyMailFilter() {
  const term = mailQuery.value.trim().normalize("NFKC").toLowerCase();
  const loc = mailIncludeStorage.checked ? mailLocation.value : "";
  const cat = mailCategory.value;
  const names = mailItems?.names ?? {};
  for (const row of mailItemRows()) {
    const entry = mailList[Number(row.dataset.idx)];
    const label = formatMailItemName(entry.item, names).normalize("NFKC").toLowerCase();
    const cardText = resolveCardLabels(entry.item, names).join(" ").normalize("NFKC").toLowerCase();
    const matchTerm = !term || label.includes(term) || cardText.includes(term) || String(entry.item.itemId) === term;
    const matchLoc = !loc || entry.source === loc;
    const matchCat = !cat || entry.category === cat;
    row.hidden = !(matchTerm && matchLoc && matchCat);
  }
  updateMailPlan();
}

function renderMailItems(preserve = false) {
  const prevChecked = new Map();
  const prevQty = new Map();
  if (preserve) {
    for (const row of mailItemRows()) {
      const entry = mailList[Number(row.dataset.idx)];
      if (!entry) continue;
      prevChecked.set(entry.key, Boolean(rowCheckbox(row)?.checked));
      const qtyInput = rowQtyInput(row);
      if (qtyInput) prevQty.set(entry.key, rowSendQty(row, entry));
    }
  }
  if (!view?.snapshot) {
    mailList = [];
    mailSkipped = {worn: 0, locked: 0, bound: 0, noTrade: 0};
    mailItemsEl.replaceChildren();
    mailGear.disabled = true;
    updateMailPlan();
    return;
  }
  const noTradeIds = mailItems?.noTradeIds ?? [];
  const nonStackableIds = new Set(mailItems?.nonStackableIds ?? []);
  const categories = mailItems?.categories ?? {};
  const names = mailItems?.names ?? {};
  const bagRes = listMailableItems(view.snapshot, noTradeIds);
  const includeStorage = mailIncludeStorage.checked;
  const storageRes = includeStorage && storage
    ? listMailableStorageItems(storage, noTradeIds)
    : {items: [], skipped: {locked: 0, bound: 0, noTrade: 0}};

  const makeEntry = (source, item) => ({
    source,
    key: [source, source === "storage" ? item.sid : item.uid, item.itemId, item.refine ?? 0].join(":"),
    item,
    baseName: names[item.itemId] ?? names[String(item.itemId)] ?? `#${item.itemId}`,
    stackable: isStackableMailItem(item, nonStackableIds),
    category: categories[String(item.itemId)] ?? "etc",
  });
  const rawEntries = [
    ...bagRes.items.map(item => makeEntry("bag", item)),
    ...storageRes.items.map(item => makeEntry("storage", item)),
  ];
  mailSkipped = {
    worn: bagRes.skipped.worn,
    locked: bagRes.skipped.locked + storageRes.skipped.locked,
    bound: bagRes.skipped.bound + storageRes.skipped.bound,
    noTrade: bagRes.skipped.noTrade + storageRes.skipped.noTrade,
  };

  mailLocation.disabled = !includeStorage;
  if (!includeStorage) mailLocation.value = "";

  const groups = groupItemsByName(rawEntries, {
    getName: e => e.baseName,
    getItemId: e => e.item.itemId,
    getRefine: e => e.item.refine ?? 0,
    getHasCards: e => hasSocketedCards(e.item),
    getSourceRank: e => (e.source === "bag" ? 0 : 1),
    getSecondaryId: e => e.item.uid ?? e.item.sid ?? 0,
  });

  mailList = [];
  const iconIds = [];
  const frag = document.createDocumentFragment();

  for (const group of groups) {
    iconIds.push(group.itemId);
    const groupEl = document.createElement("div");
    groupEl.className = group.items.length >= 2 ? "gear-group is-multi" : "gear-group is-single";

    if (group.items.length >= 2) {
      const head = document.createElement("div");
      head.className = "gear-group-head";
      const headLabel = document.createElement("label");
      headLabel.className = "gear-group-toggle";
      headLabel.title = "一次勾選／取消此名稱所有可寄物品";
      const headCb = document.createElement("input");
      headCb.type = "checkbox";
      headCb.className = "gear-group-cb";
      headCb.onchange = (event) => {
        event.stopPropagation();
        for (const row of groupEl.querySelectorAll(".mail-row")) {
          if (row.hidden) continue;
          const cb = rowCheckbox(row);
          if (cb) cb.checked = headCb.checked;
        }
        updateMailPlan();
      };
      const nameEl = document.createElement("span");
      nameEl.className = "gear-group-name";
      nameEl.textContent = group.name;
      const countEl = document.createElement("span");
      countEl.className = "gear-group-count";
      countEl.textContent = `${group.items.length} 項`;
      headLabel.append(headCb, makeItemIconEl(group.itemId), nameEl, countEl);
      const metaEl = document.createElement("span");
      metaEl.className = "gear-group-meta";
      head.append(headLabel, metaEl);
      groupEl.append(head);
    }

    for (const entry of group.items) {
      const idx = mailList.length;
      mailList.push(entry);
      iconIds.push(entry.item.itemId);

      const cardLabels = resolveCardLabels(entry.item, names);
      const carded = cardLabels.length > 0;
      const refined = isRefinedEquip(entry.item);

      const row = document.createElement("div");
      row.className = `mail-row${carded ? " is-carded" : ""}${refined ? " is-refined" : ""}`;
      row.dataset.idx = String(idx);

      const label = document.createElement("label");
      label.className = "mail-row-main";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.className = "mail-item-cb";
      input.checked = prevChecked.get(entry.key) === true;

      const body = document.createElement("span");
      body.className = "gear-item-body";

      if (includeStorage) {
        const badge = document.createElement("span");
        badge.className = "mail-source-tag";
        badge.dataset.src = entry.source;
        badge.textContent = entry.source === "storage" ? "倉庫" : "背包";
        body.append(badge);
      }

      if (refined) {
        const refBadge = document.createElement("span");
        refBadge.className = "item-tag tag-refine";
        refBadge.textContent = `+${entry.item.refine}`;
        body.append(refBadge);
      }

      const slotText = slotLabel(entry.item);
      const idLabel = entry.source === "storage" ? `倉#${entry.item.sid}` : `#${entry.item.uid}`;
      const showQtyInput = entry.stackable && entry.item.qty > 1;
      const nameSpan = document.createElement("span");
      nameSpan.className = "mail-row-name";
      const displayTitle = group.items.length === 1
        ? `${entry.baseName}${slotText}`
        : (slotText || entry.baseName);
      nameSpan.textContent = showQtyInput
        ? `${displayTitle}（${idLabel}）`
        : `${displayTitle} ×${entry.item.qty.toLocaleString()}（${idLabel}）`;
      nameSpan.title = `${formatMailItemName(entry.item, names)}${slotText} ×${entry.item.qty.toLocaleString()}（${idLabel}）`;
      body.append(nameSpan);

      if (carded) {
        const cardBadge = document.createElement("span");
        cardBadge.className = "item-tag tag-card";
        cardBadge.title = `已插卡：${cardLabels.join("、")}`;
        cardBadge.textContent = `🃏 ${cardLabels.join("、")}`;
        body.append(cardBadge);
      }
      if (entry.item.unidentified) {
        const uBadge = document.createElement("span");
        uBadge.className = "item-tag tag-warn";
        uBadge.textContent = "未鑑定";
        body.append(uBadge);
      }
      if (entry.item.broken) {
        const bBadge = document.createElement("span");
        bBadge.className = "item-tag tag-warn";
        bBadge.textContent = "損壞";
        body.append(bBadge);
      }

      if (group.items.length === 1) {
        label.append(input, makeItemIconEl(entry.item.itemId), body);
      } else {
        label.append(input, body);
      }
      row.append(label);

      if (showQtyInput) {
        const qtyWrap = document.createElement("span");
        qtyWrap.className = "mail-qty-wrap";
        const qtyInput = document.createElement("input");
        qtyInput.type = "number";
        qtyInput.className = "mail-qty-input";
        qtyInput.min = "1";
        qtyInput.max = String(entry.item.qty);
        qtyInput.step = "1";
        const initQty = preserve && prevQty.has(entry.key) ? Math.min(entry.item.qty, prevQty.get(entry.key)) : entry.item.qty;
        qtyInput.value = String(initQty);
        qtyInput.setAttribute("aria-label", `${entry.baseName} 寄出數量`);
        const maxSpan = document.createElement("span");
        maxSpan.textContent = `/${entry.item.qty.toLocaleString()}`;
        qtyWrap.append(qtyInput, maxSpan);
        row.append(qtyWrap);
      }
      groupEl.append(row);
    }
    frag.append(groupEl);
  }

  mailItemsEl.replaceChildren(frag);
  mailGear.disabled = busy || needsRefresh || !mailList.length;
  applyMailFilter();
  renderMailInbox();
  void hydrateItemIcons(iconIds);
}

async function runMailBatch() {
  if (busy || needsRefresh || !activeRole || !view) return;
  const chosenEntries = selectedMailItems();
  if (!chosenEntries.length || chosenEntries.some(entry => !entry.qty) || mailStart.disabled) return;

  const chosenBagQty = new Map(chosenEntries.filter(e => e.source === "bag").map(e => [e.item.uid, e]));
  const chosenStorageQty = new Map(chosenEntries.filter(e => e.source === "storage").map(e => [e.item.sid, e]));

  const role = activeRole;
  clearMarketPreview();
  busy = $("market-fields").disabled = true;
  mailCancelled = false;
  refresh.disabled = mailGear.disabled = mailStart.disabled = mailTo.disabled = mailNote.disabled = mailIncludeStorage.disabled = true;
  let sentMails = 0;
  let sentItemsCount = 0;
  let completedWaves = 0;
  let totalPaidFee = 0;
  let started = false;
  let submitted = false;
  let totalMails = 0;
  let totalWaves = 0;
  let leftoverInBag = false;

  const renderMailProgress = (running, currentAction = "") => {
    mailResults.hidden = false;
    mailResults.classList.toggle("callout-running", running);
    const waveTag = totalWaves ? ` · 倉庫領出 ${completedWaves}／${totalWaves} 批` : "";
    const line1 = running
      ? `寄信中（第 ${Math.min(sentMails + 1, Math.max(1, totalMails))}／${totalMails} 封）· 已寄出 ${sentMails} 封（${sentItemsCount} 項）${waveTag} · 費用 ${totalPaidFee.toLocaleString()} Zeny`
      : `已完成寄出 ${sentMails}／${totalMails} 封（${sentItemsCount} 項）${waveTag} · 費用合計 ${totalPaidFee.toLocaleString()} Zeny`;
    mailResults.textContent = [line1, ...(currentAction ? [currentAction] : [])].join("\n");
  };

  try {
    await verifyActiveRole(role);
    status("正在確認最新背包、倉庫、郵資與倉庫費…", "mail");
    const [freshView, freshMail, freshStorage] = await Promise.all([
      gameRequest(`/api/characters/${role.id}?deferCatchup=1`),
      gameRequest(`/api/characters/${role.id}/mail`),
      getStorage(),
    ]);
    let currentView = checkView(freshView, role.id);
    let currentStorage = freshStorage;
    view = currentView;
    storage = currentStorage;
    renderRoleMeta(currentView);
    mailMeta = freshMail;
    mailMetaRoleId = role.id;
    mailStorageFees = currentStorage.fees;

    const noTradeIds = mailItems?.noTradeIds ?? [];
    const nonStackableIds = new Set(mailItems?.nonStackableIds ?? []);
    const names = mailItems?.names ?? {};
    const {items: freshBagMailable} = listMailableItems(currentView.snapshot, noTradeIds);
    const {items: freshStorageMailable} = listMailableStorageItems(currentStorage, noTradeIds);

    const freshSelected = [];
    for (const [uid, {item: original, qty}] of chosenBagQty) {
      const item = freshBagMailable.find(x => x.uid === uid);
      if (!item || item.itemId !== original.itemId || item.refine !== original.refine || item.qty < qty) {
        throw new Error("部分選取的背包物品已變動或數量不足，請確認列表後重試。");
      }
      freshSelected.push({source: "bag", item, qty});
    }
    for (const [sid, {item: original, qty}] of chosenStorageQty) {
      const item = freshStorageMailable.find(x => x.sid === sid);
      if (!item || item.itemId !== original.itemId || item.refine !== original.refine || item.qty < qty) {
        throw new Error("部分選取的倉庫物品已變動或數量不足，請確認列表後重試。");
      }
      freshSelected.push({source: "storage", item, qty});
    }

    const perMailCap = freshMail.maxItems ?? DEFAULT_MAX_MAIL_ITEMS;
    const plan = simulateFullMailPlan(currentView.snapshot, currentStorage, freshSelected, {
      recipient: mailTo.value,
      note: mailNote.value,
      mailFee: freshMail.fee,
      storageFee: currentStorage.fees?.[currentView.snapshot.mapId],
      maxItems: perMailCap,
      maxNote: freshMail.maxNote ?? 200,
      weights: marketWeights,
      nonStackableIds,
      names,
    });
    totalMails = plan.mailCount;
    totalWaves = plan.storageWaveCount;

    const itemLines = freshSelected.slice(0, 10).map(({source, item, qty}) =>
      `${source === "storage" ? "倉庫" : "背包"} · ${formatMailItemName(item, names)}${slotLabel(item)} ×${qty}`);
    if (freshSelected.length > 10) itemLines.push(`另有 ${freshSelected.length - 10} 項`);
    const hiddenCount = [...mailItemsEl.children].filter(row => row.hidden && rowCheckbox(row)?.checked).length;
    if (hiddenCount) itemLines.unshift(`注意：包含篩選隱藏的 ${hiddenCount} 項。`);
    const ttlNote = freshMail.ttlDays ? `對方 ${freshMail.ttlDays} 天內未領或退回才可取回。` : "";
    const storageConfirm = plan.storageWaveCount
      ? `（含倉庫 ${plan.storageItemCount} 項，將依剩餘負重分 ${plan.storageWaveCount} 批領出再寄送）`
      : "";
    const feeBreakdown = plan.withdrawFeeTotal
      ? `（郵資 ${plan.mailFeeTotal.toLocaleString()} + 倉庫領出費 ${plan.withdrawFeeTotal.toLocaleString()} Zeny）`
      : `（每封 ${plan.feePerMail.toLocaleString()} Zeny）`;
    if (!window.confirm(
      `確定由 ${role.name} 寄給「${plan.recipient}」？\n` +
      `共 ${plan.itemCount} 項（合計 ${plan.totalQty.toLocaleString()} 個）${storageConfirm}，分 ${plan.mailCount} 封寄出（每封最多 ${perMailCap} 項）。\n` +
      `費用合計 ${plan.totalFee.toLocaleString()} Zeny${feeBreakdown}。\n` +
      itemLines.join("\n") + `\n寄出後不能收回。${ttlNote}`
    )) {
      status("已取消，未寄出任何物品。", "mail");
      return;
    }

    started = true;
    mailStop.disabled = false;
    renderMailProgress(true, `準備分 ${plan.mailCount} 封寄給「${plan.recipient}」…`);

    const sendMailBatch = async (batch, labelSuffix = "") => {
      const previewNames = batch.map(entry => `${formatMailItemName(entry.item, names)} ×${entry.qty}`).join("、");
      const msg = `正在寄出第 ${sentMails + 1}／${totalMails} 封${labelSuffix}（${previewNames}）…`;
      status(msg, "mail");
      renderMailProgress(true, msg);

      const beforeInventory = currentView.snapshot.inventory;
      const itemsPayload = batch.map(({uid, qty}) => ({uid, qty}));
      submitted = true;
      const reply = await gameRequest(
        `/api/characters/${role.id}/commands`,
        guardedCommand(currentView, {
          type: "mailSend",
          to: plan.recipient,
          note: plan.note,
          items: itemsPayload,
        }),
      );
      const next = checkView(reply.view, role.id);
      verifyMailBatchSent(beforeInventory, next.snapshot.inventory, itemsPayload);
      currentView = next;
      view = next;
      renderRoleMeta(currentView);
      if (reply.mail) mailMeta = reply.mail;
      sentMails++;
      sentItemsCount += batch.length;
      totalPaidFee += plan.feePerMail;
      renderMailProgress(true, `第 ${sentMails}／${totalMails} 封已寄出。`);
    };

    // Phase 1: Send selected backpack items first to maximize free carry weight and slots for storage waves.
    for (let i = 0; i < plan.bagBatches.length; i++) {
      if (mailCancelled) break;
      await sendMailBatch(plan.bagBatches[i]);
      if (!mailCancelled && (i + 1 < plan.bagBatches.length || plan.storageWaveCount > 0)) {
        await new Promise(resolve => setTimeout(resolve, 350));
      }
    }

    // Phase 2: Withdraw selected storage items up to max weight wave by wave, then mail each wave immediately.
    let remainingTasks = freshSelected
      .filter(entry => entry.source === "storage")
      .map(entry => ({
        sid: entry.item.sid,
        itemId: entry.item.itemId,
        qty: entry.qty,
        item: entry.item,
        stackable: isStackableMailItem(entry.item, nonStackableIds),
      }));

    while (remainingTasks.length && !mailCancelled) {
      const wave = planNextStorageMailWave(currentView.snapshot, currentStorage, remainingTasks, {
        weights: marketWeights,
        nonStackableIds,
        names,
      });
      if (!wave.withdraw.length) {
        throw new Error(wave.blockedReason ?? "目前負重或背包空間不足以領出下一批倉庫物品。");
      }
      const withdrawFee = currentStorage.fees?.[currentView.snapshot.mapId];
      if (!Number.isFinite(withdrawFee)) {
        throw new Error("目前城鎮沒有卡普拉倉庫服務，無法從倉庫領出物品。");
      }
      if (currentView.snapshot.character.zeny < withdrawFee) {
        throw new Error(`Zeny 不足，無法支付倉庫領出費 ${withdrawFee.toLocaleString()} Zeny。`);
      }

      const waveNum = completedWaves + 1;
      const withdrawNames = wave.withdraw.map(w => `${formatMailItemName(w.item, names)} ×${w.qty.toLocaleString()}`).join("、");
      const withdrawMsg = `正在從倉庫領出第 ${waveNum}／${totalWaves} 批（${withdrawNames}）…`;
      status(withdrawMsg, "mail");
      renderMailProgress(true, withdrawMsg);

      const beforeInventory = currentView.snapshot.inventory;
      submitted = true;
      const withdrawReply = await gameRequest(
        `/api/characters/${role.id}/commands`,
        guardedCommand(currentView, {
          type: "storageWithdraw",
          items: wave.withdraw.map(({sid, qty}) => ({sid, qty})),
        }),
      );
      const afterWithdrawView = checkView(withdrawReply.view, role.id);
      const matchedItems = matchWithdrawnForMail(beforeInventory, afterWithdrawView.snapshot.inventory, wave.withdraw);
      currentView = afterWithdrawView;
      view = afterWithdrawView;
      renderRoleMeta(currentView);
      currentStorage = Array.isArray(withdrawReply.storage?.items) ? withdrawReply.storage : await getStorage();
      storage = currentStorage;
      if (currentStorage.fees) mailStorageFees = currentStorage.fees;
      completedWaves++;
      totalPaidFee += withdrawFee;

      // Chunk withdrawn items into perMailCap (5) mails and send immediately.
      for (let idx = 0; idx < matchedItems.length; idx += perMailCap) {
        if (mailCancelled) {
          leftoverInBag = true;
          break;
        }
        const batch = matchedItems.slice(idx, idx + perMailCap);
        await sendMailBatch(batch, `（倉庫第 ${waveNum} 批）`);
        if (!mailCancelled && (idx + perMailCap < matchedItems.length || wave.remaining.length > 0)) {
          await new Promise(resolve => setTimeout(resolve, 350));
        }
      }

      // Refresh remaining task item references from live storage for subsequent waves.
      remainingTasks = wave.remaining.map(task => {
        const live = currentStorage.items.find(it => it.sid === task.sid);
        return live ? {...task, item: live} : task;
      });
    }

    const doneMsg = mailCancelled
      ? `寄信已停止，已寄出 ${sentMails}／${totalMails} 封（${sentItemsCount} 項）${leftoverInBag ? "；本批已領出尚未寄出的物品留在背包中" : ""}。`
      : `已全部寄出！共 ${sentMails} 封（${sentItemsCount} 項${completedWaves ? `，倉庫領出 ${completedWaves} 批` : ""}）給「${plan.recipient}」。`;
    status(doneMsg, "mail");
    renderMailProgress(false, doneMsg);
  } catch (error) {
    const errMsg = `寄信停止。${error.message}`;
    status(errMsg, "mail");
    if (started) renderMailProgress(false, errMsg);
  } finally {
    busy = $("market-fields").disabled = false;
    refresh.disabled = mailTo.disabled = mailNote.disabled = mailIncludeStorage.disabled = false;
    mailStop.disabled = true;
    if (submitted) {
      for (const row of mailItemRows()) {
        const cb = rowCheckbox(row);
        if (cb) cb.checked = false;
      }
      await loadGear(true);
    } else {
      renderMailItems(true);
      renderEquipment(true);
    }
  }
}

loadMailPrefs();
mailTo.oninput = () => { saveMailPrefs(); updateMailPlan(); };
mailNote.oninput = () => { saveMailPrefs(); updateMailPlan(); };
$("mail-clear").onclick = () => {
  for (const row of mailItemRows()) {
    const cb = rowCheckbox(row);
    if (cb) cb.checked = false;
  }
  updateMailPlan();
};
mailIncludeStorage.onchange = async () => {
  saveMailPrefs();
  mailLocation.disabled = !mailIncludeStorage.checked;
  if (!mailIncludeStorage.checked) mailLocation.value = "";
  if (mailIncludeStorage.checked && activeRole && view && !storage) {
    await ensureMailMeta(true);
  } else {
    renderMailItems(true);
  }
};
mailQuery.oninput = applyMailFilter;
mailLocation.onchange = applyMailFilter;
mailCategory.onchange = applyMailFilter;
mailSelectAll.onchange = () => {
  for (const row of mailItemRows()) {
    if (!row.hidden) {
      const cb = rowCheckbox(row);
      if (cb) cb.checked = mailSelectAll.checked;
    }
  }
  updateMailPlan();
};
mailItemsEl.addEventListener("change", event => {
  const row = event.target.closest?.(".mail-row");
  if (row && event.target.classList?.contains("mail-qty-input")) {
    const entry = mailList[Number(row.dataset.idx)];
    if (entry) {
      event.target.setAttribute("aria-invalid", String(!rowSendQty(row, entry)));
      const cb = rowCheckbox(row);
      if (cb && !cb.checked) cb.checked = true;
    }
  }
  updateMailPlan();
});
mailItemsEl.addEventListener("input", event => {
  if (event.target.classList?.contains("mail-qty-input")) {
    const row = event.target.closest?.(".mail-row");
    const cb = row ? rowCheckbox(row) : null;
    if (cb && !cb.checked) cb.checked = true;
    event.target.setAttribute("aria-invalid", String(!event.target.value || !event.target.validity.valid));
    updateMailPlan();
  }
});
mailStart.onclick = runMailBatch;
mailStop.onclick = () => {
  mailCancelled = true;
  mailStop.disabled = true;
  status("正在停止寄信，等待目前這封完成…", "mail");
};
if (mailInboxRefresh) {
  mailInboxRefresh.onclick = () => void ensureMailMeta(true);
}
if (mailClaimReturnable) {
  mailClaimReturnable.onchange = () => renderMailInbox();
}
if (mailClaimAllBtn) {
  mailClaimAllBtn.onclick = () => void runMailClaimToStorage({ silent: false });
}
if (mailClaimStopBtn) {
  mailClaimStopBtn.onclick = () => {
    mailClaimCancelled = true;
    stopMailAutoClaim(mailClaimRunning ? "正在停止收信，等待目前這封完成…" : "已停止持續自動收信。");
  };
}
if (mailAutoClaim) {
  mailAutoClaim.onchange = () => syncMailAutoClaimTimer();
}
marketPresetSelect.onchange = () => {
  const id = marketPresetSelect.value;
  marketPresetDelete.disabled = !id;
  const preset = marketPresets.find(item => item.id === id);
  if (!preset) return;
  $("market-name").value = preset.keyword;
  $("market-holes").value = preset.holes;
  $("market-price").value = preset.ceiling;
  $("market-qty").value = preset.quantity;
  saveMarketLastQuery();
  clearMarketPreview();
  $("market-status").textContent = `已套用常用預設「${preset.name}」，按「搜尋並預覽」即可查詢。`;
};
marketPresetSave.onclick = () => {
  try {
    marketPresets = upsertMarketPreset(marketPresets, {
      keyword: $("market-name").value,
      holes: $("market-holes").value,
      ceiling: $("market-price").value,
      quantity: $("market-qty").value,
    });
    saveMarketPresets();
    renderMarketPresets(marketPresets[0].id);
    $("market-status").textContent = `已儲存常用預設「${marketPresets[0].name}」。`;
  } catch (error) {
    $("market-status").textContent = error.message;
  }
};
marketPresetDelete.onclick = () => {
  const id = marketPresetSelect.value;
  if (!id) return;
  marketPresets = removeMarketPreset(marketPresets, id);
  saveMarketPresets();
  renderMarketPresets();
  $("market-status").textContent = "已刪除選取的常用預設。";
};
$("market-fields").oninput = event => {
  if (event.target === marketPresetSelect) return;
  saveMarketLastQuery();
  clearMarketPreview();
  $("market-status").textContent = "條件已變更，請重新搜尋。";
};
$("market-search").onclick = previewMarket;
$("market-buy").onclick = buyMarket;

const tabs = [...$("tool-tabs").querySelectorAll('[role="tab"]')];

function visibleTabs() {
  return tabs.filter(tab => !tab.hidden);
}

function activateToolTab(active, focus = false) {
  if (!active || active.hidden) {
    active = visibleTabs()[0] || $("tab-refine");
  }
  for (const tab of tabs) {
    const selected = tab === active;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
    $(tab.getAttribute("aria-controls")).hidden = !selected;
  }
  try { localStorage.setItem(storageKeys.activeTab, active.id); } catch {}
  const scope = $("status").dataset.scope;
  $("status").hidden = !!scope && scope !== "global" && active.id !== "tab-" + scope;
  if (focus) active.focus();
  if (catalog) scheduleSync();
  if (active.id === "tab-mail" && !busy && !needsRefresh) {
    void ensureMailMeta();
  }
  if (active.id === "tab-kachua") {
    renderKachuaPanel();
    if (!busy && !needsRefresh && !storage && (kachuaUseStorage?.checked || kachuaKeepAction?.value === "storage")) {
      void loadGear(true, true);
    }
  }
  if (active.id === "tab-blackjack" && ownerUnlocked && !busy && casinoReady) {
    void ensureActiveCasinoState();
  }
}

function readMaryCustomBetsFromUi() {
  if (!maryCustomGridEl) return [50, 50, 50, 50, 50, 50, 50, 50];
  const inputs = [...maryCustomGridEl.querySelectorAll("input[data-mary-idx]")];
  const arr = Array(8).fill(0);
  for (const inp of inputs) {
    const idx = Number(inp.dataset.maryIdx);
    if (Number.isInteger(idx) && idx >= 0 && idx < 8) {
      arr[idx] = Math.max(0, Math.min(50, Math.floor(Number(inp.value) || 0)));
    }
  }
  return arr;
}

function readCasinoPrefsFromUi() {
  return sanitizeCasinoPrefs({
    activeGame: activeCasinoGame,
    maxRounds: Number(bjMaxRounds?.value),
    stopProfit: Number(bjStopProfit?.value),
    stopLoss: Number(bjStopLoss?.value),
    dice: {
      bet: Number(diceBetInput?.value),
      strategy: diceStrategySelect?.value,
    },
    slot: {
      bet: Number(slotBetSelect?.value),
      buy: slotModeSelect?.value === "buy",
      delayMs: Number(slotDelayInput?.value),
    },
    mary: {
      unit: Number(maryUnitSelect?.value),
      preset: maryPresetSelect?.value,
      customBets: readMaryCustomBetsFromUi(),
      doubleMode: maryDoubleModeSelect?.value,
      doubleGuess: maryDoubleGuessSelect?.value,
      doubleMax: Number(maryDoubleMaxInput?.value),
      delayMs: Number(maryDelayInput?.value),
    },
    crown: {
      bet: Number(crownBetSelect?.value),
      delayMs: Number(crownDelayInput?.value),
    },
    mahjong: {
      tier: mjTierSelect?.value || mjPreferredTier || "",
      length: mjLengthSelect?.value,
      strategy: mjStrategySelect?.value,
      privateRoom: mjPrivateCheck?.checked !== false,
      delayMs: Number(mjDelayInput?.value),
    },
  });
}

async function refreshMortalBridgeStatus() {
  if (!mjBridgeStatusEl) return false;
  mjBridgeStatusEl.textContent = "Mortal 連線檢查中…";
  mjBridgeStatusEl.classList.remove("is-online");
  const res = await checkMortalBridge();
  if (res.ok) {
    const ver = res.data?.version ? `v${res.data.version}` : "v3";
    const avg = res.data?.avgMs ? ` · 平均 ${res.data.avgMs}ms` : "";
    mjBridgeStatusEl.textContent = `● Mortal ${ver} 已連線${avg}`;
    mjBridgeStatusEl.classList.add("is-online");
    return true;
  }
  mjBridgeStatusEl.textContent = `○ Mortal 本機未連線（將自動用內建 AI）`;
  mjBridgeStatusEl.classList.remove("is-online");
  return false;
}

if (mjBridgeCheckBtn) {
  mjBridgeCheckBtn.onclick = () => { void refreshMortalBridgeStatus(); };
}

function populateMahjongTiers(jpTiers = []) {
  if (!mjTierSelect) return;
  const list = Array.isArray(jpTiers) ? jpTiers : [];
  if (list.length === 0) return;
  const want = mjTierSelect.value || mjPreferredTier || list[0].id;
  const frag = document.createDocumentFragment();
  for (const t of list) {
    const opt = document.createElement("option");
    opt.value = t.id;
    opt.textContent = `${t.name}（每點 ${formatChipsShort(t.perPoint)} · 帶入 ${formatChipsShort(t.buyIn)}）`;
    frag.append(opt);
  }
  mjTierSelect.replaceChildren(frag);
  const hasWant = list.some(t => t.id === want);
  mjTierSelect.value = hasWant ? want : list[0].id;
  mjPreferredTier = mjTierSelect.value;
}

function updateCasinoConfigHelpers() {
  if (slotCostPreviewEl && slotBetSelect && slotModeSelect) {
    const cost = slotSpinCost(Number(slotBetSelect.value), slotModeSelect.value === "buy");
    slotCostPreviewEl.textContent = `${formatChipsShort(cost)} 籌碼`;
  }
  if (maryCustomGridEl && maryPresetSelect) {
    maryCustomGridEl.hidden = maryPresetSelect.value !== "custom";
  }
  if (maryDoubleExtraEl && maryDoubleModeSelect) {
    maryDoubleExtraEl.hidden = maryDoubleModeSelect.value === "off";
  }
  if (maryCostNoteEl && maryUnitSelect && maryPresetSelect) {
    const unit = Number(maryUnitSelect.value) || 10000;
    const bets = resolveMaryBets(maryPresetSelect.value, readMaryCustomBetsFromUi());
    const pts = bets.reduce((a, b) => a + b, 0);
    const cost = marySpinCost(unit, bets);
    const armed = maryState?.armedUnit != null ? `｜🔥 彩金連莊中（1分=${formatChipsShort(maryState.armedUnit)}，BAR滿50分即有機率拉彩金）` : "";
    maryCostNoteEl.textContent = `每轉花費：${formatChipsShort(cost)} 籌碼（${pts} 分 × ${unit.toLocaleString()}）${armed}`;
  }
  if (crownJpNoteEl) {
    const jp = Number(crownState?.jackpot);
    crownJpNoteEl.textContent = Number.isFinite(jp) && jp > 0
      ? `目前王冠彩金池：${formatChipsShort(jp)}（${jp.toLocaleString()}）｜冷卻 1.2 秒，中線三王冠拉彩金。`
      : "三軸五線，伺服器冷卻 1.2 秒，中線三王冠拉彩金（200×～500×）。";
  }
  if (mjTierNoteEl) {
    const tiers = mahjongState?.jpTiers || [];
    const curTier = tiers.find(t => t.id === (mjTierSelect?.value || mjPreferredTier)) || tiers[0];
    if (curTier) {
      mjTierNoteEl.textContent = `每點 ${formatChipsShort(curTier.perPoint)} · 帶入 ${formatChipsShort(curTier.buyIn)}（無順位馬，點數直接換算籌碼）。內建精確向聽＋剩餘進張＋役種估值＋現物/筋/壁棄和 AI。`;
    }
  }
}

function saveCasinoPrefs() {
  saveBlackjackPrefs();
  try {
    localStorage.setItem(storageKeys.casinoPrefs, JSON.stringify(readCasinoPrefsFromUi()));
  } catch {}
  updateCasinoConfigHelpers();
}

function loadCasinoPrefs() {
  loadBlackjackPrefs();
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(storageKeys.casinoPrefs) ?? "null"); } catch {}
  const prefs = sanitizeCasinoPrefs(saved);
  if (diceBetInput) diceBetInput.value = String(prefs.dice.bet);
  if (diceStrategySelect) diceStrategySelect.value = prefs.dice.strategy;
  if (slotBetSelect) slotBetSelect.value = String(prefs.slot.bet);
  if (slotModeSelect) slotModeSelect.value = prefs.slot.buy ? "buy" : "normal";
  if (slotDelayInput) slotDelayInput.value = String(prefs.slot.delayMs);
  if (maryUnitSelect) maryUnitSelect.value = String(prefs.mary.unit);
  if (maryPresetSelect) maryPresetSelect.value = prefs.mary.preset;
  if (maryCustomGridEl) {
    for (const inp of maryCustomGridEl.querySelectorAll("input[data-mary-idx]")) {
      const idx = Number(inp.dataset.maryIdx);
      if (Number.isInteger(idx) && idx >= 0 && idx < 8) {
        inp.value = String(prefs.mary.customBets[idx] ?? 0);
      }
    }
  }
  if (maryDoubleModeSelect) maryDoubleModeSelect.value = prefs.mary.doubleMode;
  if (maryDoubleGuessSelect) maryDoubleGuessSelect.value = prefs.mary.doubleGuess;
  if (maryDoubleMaxInput) maryDoubleMaxInput.value = String(Math.max(1, prefs.mary.doubleMax || 1));
  if (maryDelayInput) maryDelayInput.value = String(prefs.mary.delayMs);
  if (crownBetSelect) crownBetSelect.value = String(prefs.crown.bet);
  if (crownDelayInput) crownDelayInput.value = String(prefs.crown.delayMs);
  mjPreferredTier = prefs.mahjong.tier || "";
  if (mjTierSelect && mjPreferredTier && [...mjTierSelect.options].some(o => o.value === mjPreferredTier)) {
    mjTierSelect.value = mjPreferredTier;
  }
  if (mjLengthSelect) mjLengthSelect.value = prefs.mahjong.length;
  if (mjStrategySelect) mjStrategySelect.value = prefs.mahjong.strategy;
  if (mjDelayInput) mjDelayInput.value = String(prefs.mahjong.delayMs);
  if (mjPrivateCheck) mjPrivateCheck.checked = prefs.mahjong.privateRoom;
  selectCasinoGame(prefs.activeGame, false);
  updateCasinoConfigHelpers();
}

function selectCasinoGame(gameId, persist = true) {
  const valid = CASINO_GAME_META[gameId] ? gameId : "blackjack";
  if (busy && valid !== activeCasinoGame) return;
  activeCasinoGame = valid;
  const meta = CASINO_GAME_META[valid];
  if (casinoGameTitleEl) casinoGameTitleEl.textContent = `${meta.title}（娛樂城）`;
  if (bjStart) bjStart.textContent = `開始${meta.title}`;
  if (casinoSubtabsEl) {
    for (const btn of casinoSubtabsEl.querySelectorAll("[data-casino-game]")) {
      const isCur = btn.dataset.casinoGame === valid;
      btn.setAttribute("aria-selected", String(isCur));
      btn.tabIndex = isCur ? 0 : -1;
    }
  }
  for (const id of Object.keys(CASINO_GAME_META)) {
    const pane = $(`casino-cfg-${id}`);
    if (pane) pane.hidden = id !== valid;
  }
  updateCasinoConfigHelpers();
  if (persist) saveCasinoPrefs();
  if (!busy && casinoReady && !$("panel-blackjack")?.hidden) {
    void ensureActiveCasinoState();
  }
}

function setCasinoSubtabsDisabled(disabled) {
  if (!casinoSubtabsEl) return;
  for (const btn of casinoSubtabsEl.querySelectorAll("[data-casino-game]")) {
    btn.disabled = disabled;
  }
}

function readBlackjackPrefsFromUi() {
  return sanitizeBlackjackPrefs({
    bet: Number(bjBet?.value),
    hands: Number(bjHands?.value),
    strategy: bjStrategy?.value,
    delayMs: Number(bjDelay?.value),
    maxRounds: Number(bjMaxRounds?.value),
    stopProfit: Number(bjStopProfit?.value),
    stopLoss: Number(bjStopLoss?.value),
  });
}

function saveBlackjackPrefs() {
  try {
    localStorage.setItem(storageKeys.blackjackPrefs, JSON.stringify(readBlackjackPrefsFromUi()));
  } catch {}
}

function loadBlackjackPrefs() {
  if (!bjBet) return;
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(storageKeys.blackjackPrefs) ?? "null"); } catch {}
  const prefs = sanitizeBlackjackPrefs(saved);
  bjBet.value = String(prefs.bet);
  bjHands.value = String(prefs.hands);
  bjStrategy.value = prefs.strategy;
  bjDelay.value = String(prefs.delayMs);
  bjMaxRounds.value = String(prefs.maxRounds);
  bjStopProfit.value = String(prefs.stopProfit);
  bjStopLoss.value = String(prefs.stopLoss);
}

function renderBlackjackMilestones() {
  if (bjPointsEl) {
    bjPointsEl.textContent = Number.isFinite(bjPoints)
      ? `點數：${bjPoints.toLocaleString()}`
      : "點數：—";
  }
  if (bjSessionWonEl) {
    bjSessionWonEl.textContent = `+${formatChipsShort(bjStats.won || 0)}`;
  }
  const prog = computeMilestoneProgress(bjMilestones, bjAddedWonSinceSync);
  if (!prog) {
    if (bjTotalWonEl) bjTotalWonEl.textContent = "—";
    if (bjGoalCardText) { bjGoalCardText.textContent = "—"; bjGoalCardText.classList.remove("is-ready"); }
    if (bjGoalCardBar) bjGoalCardBar.style.width = "0%";
    if (bjGoalOreText) { bjGoalOreText.textContent = "—"; bjGoalOreText.classList.remove("is-ready"); }
    if (bjGoalOreBar) bjGoalOreBar.style.width = "0%";
    return;
  }
  if (bjTotalWonEl) {
    bjTotalWonEl.textContent = `${formatChipsShort(prog.won)}（${prog.won.toLocaleString()}）`;
  }
  if (bjGoalCardText && bjGoalCardBar) {
    const c = prog.card;
    const capTxt = c.used >= c.limit ? "本週已抽" : `可抽 ${c.left} 次`;
    bjGoalCardText.textContent = `${c.pct.toFixed(1)}% · ${capTxt} · 差 ${formatChipsShort(c.toNext)}`;
    bjGoalCardText.classList.toggle("is-ready", c.left > 0 && c.used < c.limit);
    bjGoalCardBar.style.width = `${c.pct.toFixed(1)}%`;
  }
  if (bjGoalOreText && bjGoalOreBar) {
    const o = prog.ore;
    const capTxt = o.used >= o.limit ? "今日已領" : `可領 ${o.left} 顆`;
    bjGoalOreText.textContent = `${o.pct.toFixed(1)}% · ${capTxt} · 差 ${formatChipsShort(o.toNext)}`;
    bjGoalOreText.classList.toggle("is-ready", o.left > 0 && o.used < o.limit);
    bjGoalOreBar.style.width = `${o.pct.toFixed(1)}%`;
  }
  if (casinoEffLineEl) {
    const elapsedMs = bjStats.startedAt ? Math.max(0, Date.now() - bjStats.startedAt) : 0;
    const eff = computeCasinoEfficiency({ won: bjStats.won || 0, net: bjStats.net || 0, elapsedMs });
    if (eff.lossPerWonPct === null) {
      casinoEffLineEl.textContent = "本輪實測效率：尚無贏局資料（開始遊玩後自動計算實際耗損率與推速）";
    } else {
      const rateTxt = eff.lossPerWonPct > 0
        ? `每推 1 億耗損 ${formatChipsShort(Math.round(eff.lossPerWonPct * 1e6))}（${eff.lossPerWonPct.toFixed(1)}%）`
        : `目前淨賺（+${formatChipsShort(Math.abs(bjStats.net))}）`;
      const speedTxt = eff.wonPerHour != null ? ` · 預估 ${formatChipsShort(Math.round(eff.wonPerHour))}／時` : "";
      casinoEffLineEl.textContent = `本輪實測效率：${rateTxt}${speedTxt}`;
    }
  }
}

function renderBlackjackStats() {
  if (!bjBalanceEl) return;
  bjBalanceEl.textContent = Number.isFinite(bjBalance)
    ? `籌碼：${formatChipsShort(bjBalance)}（${bjBalance.toLocaleString()}）`
    : "籌碼：—";
  if (bjStatRounds) bjStatRounds.textContent = String(bjStats.rounds);
  if (bjStatWpl) bjStatWpl.textContent = `${bjStats.wins} / ${bjStats.blackjacks} / ${bjStats.pushes} / ${bjStats.losses}`;
  if (bjStatNet) {
    const sign = bjStats.net > 0 ? "+" : "";
    bjStatNet.textContent = `${sign}${formatChipsShort(bjStats.net)}`;
    bjStatNet.className = bjStats.net > 0 ? "bj-net-pos" : bjStats.net < 0 ? "bj-net-neg" : "";
  }
  renderBlackjackMilestones();
  if (bjLogEl) {
    bjLogEl.replaceChildren(...bjLogs.map(item => {
      const div = document.createElement("div");
      div.className = `bj-log-row ${item.cls}`;
      div.textContent = item.text;
      return div;
    }));
  }
}

async function syncBlackjackChips(roleId = activeRole?.id) {
  if (!roleId) return;
  try {
    const data = await gameRequest(`/api/characters/${roleId}/chips`);
    const info = data?.chips;
    if (info && typeof info === "object") {
      if (typeof info.chips === "number") bjBalance = info.chips;
      if (typeof info.points?.balance === "number") bjPoints = info.points.balance;
      if (info.points?.milestones && typeof info.points.milestones === "object") {
        bjMilestones = info.points.milestones;
        bjAddedWonSinceSync = 0;
      }
      renderBlackjackStats();
    }
  } catch {}
}

function pushBlackjackLog(text, net) {
  const cls = net > 0 ? "is-win" : net < 0 ? "is-lose" : "is-push";
  bjLogs.unshift({text, cls});
  if (bjLogs.length > BJ_MAX_LOG_ROWS) bjLogs.length = BJ_MAX_LOG_ROWS;
  renderBlackjackStats();
}

async function ensureBlackjackState() {
  if (!activeRole || !bjTableEl) return null;
  try {
    const [data] = await Promise.all([
      gameRequest(`/api/characters/${activeRole.id}/blackjack`),
      syncBlackjackChips(activeRole.id),
    ]);
    if (typeof data?.chipBalance === "number") bjBalance = data.chipBalance;
    else if (typeof data?.chips === "number") bjBalance = data.chips;
    bjState = normalizeBlackjackState(data?.blackjack);
    renderBlackjackStats();
    if (bjState.current && !bjState.current.done) {
      const seat = bjState.current.seats[bjState.current.turn];
      const up = bjState.current.dealer?.[0];
      bjTableEl.textContent = `偵測到未打完的牌局（莊明牌 ${formatCard(up)}｜第 ${bjState.current.turn + 1} 門 ${formatHand(seat?.cards)}），按「開始自動 21 點」會先接續打完。`;
    } else if (!busy) {
      bjTableEl.textContent = "準備就緒，點擊下方「開始自動 21 點」即自動發牌並依策略操作。";
    }
    return bjState;
  } catch (error) {
    if (bjTableEl && !busy) bjTableEl.textContent = `讀取 21 點狀態失敗：${error.message}`;
    return null;
  }
}

async function ensureActiveCasinoState() {
  if (!activeRole || !bjTableEl) return null;
  if (activeCasinoGame === "blackjack") return ensureBlackjackState();
  try {
    const endpoint = `/api/characters/${activeRole.id}/${activeCasinoGame}`;
    const [data] = await Promise.all([
      gameRequest(endpoint),
      syncBlackjackChips(activeRole.id),
    ]);
    if (typeof data?.chipBalance === "number") bjBalance = data.chipBalance;
    else if (typeof data?.chips === "number") bjBalance = data.chips;
    if (activeCasinoGame === "dice") {
      diceState = data?.dice || null;
      if (typeof diceState?.chips === "number") bjBalance = diceState.chips;
      const latest = diceState?.rounds?.[0];
      if (!busy) {
        bjTableEl.textContent = latest
          ? `骰子就緒｜上局 #${latest.id}：${(latest.dice || []).join("・")}＝${latest.total}（${latest.result}），本局還可押 ${formatChipsShort(Math.max(0, (diceState?.roundCap || 2e7) - (diceState?.roundWagered || 0)))}。`
          : "骰子比大小就緒，點擊下方「開始自動骰子比大小」開始每局自動押注。";
      }
    } else if (activeCasinoGame === "slot") {
      slotState = data?.slot || null;
      if (!busy) bjTableEl.textContent = "賽特老虎機就緒，點擊下方「開始自動賽特老虎機」開始自動旋轉。";
    } else if (activeCasinoGame === "mary") {
      maryState = data?.mary || null;
      updateCasinoConfigHelpers();
      if (!busy) {
        bjTableEl.textContent = maryState?.armedUnit != null
          ? `小瑪莉就緒｜偵測到彩金連莊中（1 分 ${formatChipsShort(maryState.armedUnit)}），點擊下方按鈕開始。`
          : "小瑪莉就緒，點擊下方「開始自動小瑪莉」開始自動跑燈。";
      }
    } else if (activeCasinoGame === "crown") {
      crownState = data?.crown || null;
      updateCasinoConfigHelpers();
      if (!busy) {
        const jp = Number(crownState?.jackpot);
        bjTableEl.textContent = Number.isFinite(jp) && jp > 0
          ? `幸運王冠就緒｜目前彩金池 ${formatChipsShort(jp)}，點擊下方「開始自動幸運王冠」開始。`
          : "幸運王冠就緒，點擊下方「開始自動幸運王冠」開始。";
      }
    } else if (activeCasinoGame === "mahjong") {
      mahjongState = data?.mahjong || null;
      if (mahjongState?.jpTiers) populateMahjongTiers(mahjongState.jpTiers);
      updateCasinoConfigHelpers();
      void refreshMortalBridgeStatus();
      if (!busy) {
        const mine = mahjongState?.mine;
        if (mahjongState?.jpEnabled === false) {
          bjTableEl.textContent = "伺服器目前尚未開放日本麻將。";
        } else if (mine?.status === "playing" && mine.rules === "jp" && mine.match?.phase !== "matchOver") {
          const h = mine.match.hand || {};
          const wName = ["東", "南", "西", "北"][h.roundWind ?? 0] || "東";
          bjTableEl.textContent = `偵測到進行中的日麻桌（#${mine.id} ${wName}${(h.kyoku ?? 0) + 1}局），點擊「開始自動日本麻將」將自動接續打完。`;
        } else if (mine?.status === "waiting" && mine.rules === "jp") {
          bjTableEl.textContent = `偵測到等待中的日麻桌（#${mine.id}），點擊「開始自動日本麻將」將自動補電腦並開打。`;
        } else {
          bjTableEl.textContent = "日本麻將就緒，點擊下方「開始自動日本麻將」自動開桌、補滿電腦並以高勝率 AI 開打。";
        }
      }
    }
    renderBlackjackStats();
    return data;
  } catch (error) {
    if (bjTableEl && !busy) bjTableEl.textContent = `讀取${CASINO_GAME_META[activeCasinoGame]?.label || "娛樂場"}狀態失敗：${error.message}`;
    return null;
  }
}

const bjSleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function sleepInterruptible(ms) {
  let left = Math.max(0, Math.round(ms));
  while (left > 0 && bjStopMode !== "immediate") {
    const chunk = Math.min(350, left);
    await bjSleep(chunk);
    left -= chunk;
  }
}

async function sendBlackjackCommand(roleId, command) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const payload = {commandId: crypto.randomUUID(), command};
      const reply = await gameRequest(`/api/characters/${roleId}/commands`, payload);
      if (typeof reply?.chipBalance === "number") bjBalance = reply.chipBalance;
      if (typeof reply?.casinoPoints === "number") bjPoints = reply.casinoPoints;
      if (reply?.blackjack) bjState = normalizeBlackjackState(reply.blackjack);
      if (reply?.dice) {
        diceState = reply.dice;
        if (typeof reply.dice.chips === "number") bjBalance = reply.dice.chips;
      }
      if (reply?.slot) slotState = reply.slot;
      if (reply?.mary) maryState = reply.mary;
      if (reply?.crown) crownState = reply.crown;
      return reply;
    } catch (error) {
      const msg = String(error?.message || "");
      const retryable = [429, 502, 503, 504].includes(error?.status)
        || /忙碌|稍後|catchup|RATE_LIMITED|SERVER_BUSY|BUSY/i.test(msg);
      if (attempt < 3 && retryable && bjStopMode !== "immediate") {
        await bjSleep(800 * (attempt + 1));
        continue;
      }
      throw error;
    }
  }
  throw new Error("伺服器忙碌，重試後仍未成功。");
}

function recordSettledBlackjackRound(hand) {
  const sum = summarizeSettledHand(hand);
  const wonGain = Math.max(0, sum.net);
  bjStats.rounds += 1;
  bjStats.wins += sum.wins;
  bjStats.blackjacks += sum.blackjacks;
  bjStats.pushes += sum.pushes;
  bjStats.losses += sum.losses;
  bjStats.net += sum.net;
  bjStats.won = (bjStats.won || 0) + wonGain;
  if (wonGain > 0) bjAddedWonSinceSync += wonGain;
  const dealerText = formatHand(hand.dealer);
  const seatsText = (hand.seats || []).map((s, idx) => {
    const outLabel = {blackjack: "BJ", win: "勝", push: "平", lose: "敗"}[s.outcome] ?? s.outcome ?? "";
    const prefix = hand.seats.length > 1 ? `門${idx + 1}:` : "";
    return `${prefix}${formatHand(s.cards)}${s.doubled ? "×2" : ""}[${outLabel}]`;
  }).join(" / ");
  const netSign = sum.net > 0 ? "+" : "";
  pushBlackjackLog(`#${bjStats.rounds} 莊${dealerText} vs ${seatsText} → ${netSign}${formatChipsShort(sum.net)}`, sum.net);
  return sum;
}

function beginCasinoSessionUi(label) {
  busy = true;
  bjStopMode = "";
  if (!bjStats.startedAt) bjStats.startedAt = Date.now();
  bjStart.disabled = true;
  bjStop.disabled = false;
  bjStop.textContent = "本局後停止";
  bjFields.disabled = true;
  setCasinoSubtabsDisabled(true);
  mode.disabled = target.disabled = gear.disabled = start.disabled = mailStart.disabled = $("market-fields").disabled = true;
  refresh.disabled = true;
  status(`${label}執行中…`, "blackjack");
}

function endCasinoSessionUi(roleId) {
  busy = false;
  bjStopMode = "";
  bjStop.disabled = true;
  bjStop.textContent = "本局後停止";
  refresh.disabled = false;
  setCasinoSubtabsDisabled(false);
  if (bjFields) bjFields.disabled = !casinoReady;
  if (bjStart) bjStart.disabled = !casinoReady;
  mode.disabled = $("market-fields").disabled = needsRefresh;
  if (!needsRefresh && view) {
    updateMode(true);
    renderMailItems(true);
    renderKachuaPanel(true);
  }
  if (casinoReady) void syncBlackjackChips(roleId);
  updateCasinoConfigHelpers();
  renderBlackjackStats();
}

async function runDiceAuto() {
  if (busy || !activeRole || !casinoReady) return;
  saveCasinoPrefs();
  const prefs = readCasinoPrefsFromUi();
  const roleId = activeRole.id;
  beginCasinoSessionUi("自動骰子比大小");
  let stopReason = "";
  let pendingBet = null; // { roundId, side, bet }

  try {
    await ensureActiveCasinoState();
    while (bjStopMode !== "immediate") {
      const data = await gameRequest(`/api/characters/${roleId}/dice`);
      const st = data?.dice;
      if (!st?.round) throw new Error("無法取得骰子牌局資訊。");
      diceState = st;
      if (typeof st.chips === "number") bjBalance = st.chips;
      renderBlackjackStats();

      // 1. Settle previously bet round if server already resolved it
      if (pendingBet) {
        const hit = (st.rounds || []).find(r => r.id === pendingBet.roundId);
        if (hit) {
          const sum = summarizeDiceSettlement(hit, pendingBet);
          bjStats.rounds += 1;
          if (sum.win) bjStats.wins += 1;
          else bjStats.losses += 1;
          bjStats.net += sum.net;
          bjStats.won = (bjStats.won || 0) + sum.won;
          if (sum.won > 0) bjAddedWonSinceSync += sum.won;
          const sideLbl = sum.side === "big" ? "大" : "小";
          const sign = sum.net > 0 ? "+" : "";
          pushBlackjackLog(
            `#${bjStats.rounds} [骰子 #${hit.id}] ${sum.dice.join("・")}=${sum.total}(${sum.result}) 押${sideLbl} ${formatChipsShort(sum.bet)} → ${sign}${formatChipsShort(sum.net)}`,
            sum.net
          );
          pendingBet = null;
          if (bjStats.rounds % 3 === 0) void syncBlackjackChips(roleId);
          if (bjStopMode === "after_round") {
            stopReason = "已於本局開獎後停止。";
            break;
          }
        }
      }

      // 2. If already bet in current round, wait until it settles
      if (st.current && st.round.id) {
        if (!pendingBet || pendingBet.roundId !== st.round.id) {
          pendingBet = { roundId: st.round.id, side: st.current.side, bet: st.current.bet };
        }
        const leftSec = Math.max(1, Math.ceil(((st.round.endsMs || 0) - Date.now()) / 1000));
        bjTableEl.textContent = `骰子第 #${st.round.id} 局已押${st.current.side === "big" ? "大" : "小"} ${formatChipsShort(st.current.bet)}，等待開獎（約 ${leftSec} 秒）…`;
        await sleepInterruptible(Math.min(2000, Math.max(700, (st.round.endsMs || 0) - Date.now() + 500)));
        continue;
      }

      if (bjStopMode === "after_round" && !pendingBet) {
        stopReason = "已停止自動骰子。";
        break;
      }

      // 3. Check guards before placing next bet
      const remainingCap = Math.max(0, (Number(st.roundCap) || 2e7) - (Number(st.roundWagered) || 0));
      const targetBet = sanitizeDiceBet(Math.min(prefs.dice.bet, remainingCap || prefs.dice.bet));
      const guard = checkAutoStop({
        roundsPlayed: bjStats.rounds,
        maxRounds: prefs.maxRounds,
        netChips: bjStats.net,
        stopProfit: prefs.stopProfit,
        stopLoss: prefs.stopLoss,
        balance: Number.isFinite(bjBalance) ? bjBalance : Infinity,
        neededBet: targetBet,
      });
      if (guard.stop) {
        stopReason = guard.reason;
        break;
      }

      const phaseInfo = computeDicePhase(st.round, Date.now());
      if (phaseInfo.phase === "open" && remainingCap >= targetBet) {
        const lastRes = st.rounds?.[0]?.result || "";
        const side = decideDiceSide(prefs.dice.strategy, bjStats.rounds, lastRes);
        const sideLbl = side === "big" ? "大" : "小";
        bjTableEl.textContent = `骰子第 #${st.round.id} 局下注中：押${sideLbl} ${formatChipsShort(targetBet)}…`;
        await sendBlackjackCommand(roleId, buildDiceCommand(side, targetBet));
        pendingBet = { roundId: st.round.id, side, bet: targetBet };
        bjTableEl.textContent = `骰子第 #${st.round.id} 局已押${sideLbl} ${formatChipsShort(targetBet)}，等待開獎…`;
        await sleepInterruptible(1600);
      } else {
        const sec = Math.max(1, Math.ceil(phaseInfo.waitMs / 1000));
        bjTableEl.textContent = phaseInfo.phase === "wait_open"
          ? `骰子開獎展示中，約 ${sec} 秒後進入下注…`
          : `骰子第 #${st.round.id} 局已封盤，約 ${sec} 秒後開獎進入下局…`;
        await sleepInterruptible(Math.min(1800, phaseInfo.waitMs));
      }
    }
    if (!stopReason && bjStopMode === "immediate") stopReason = "已強制停止自動骰子。";
    bjTableEl.textContent = stopReason || "自動骰子比大小已結束。";
    status(stopReason || "自動骰子比大小已結束。", "blackjack");
  } catch (error) {
    const msg = error?.message || String(error);
    bjTableEl.textContent = `已停止：${msg}`;
    status(`自動骰子中斷：${msg}`, "blackjack");
  } finally {
    endCasinoSessionUi(roleId);
  }
}

async function runSlotAuto() {
  if (busy || !activeRole || !casinoReady) return;
  saveCasinoPrefs();
  const prefs = readCasinoPrefsFromUi();
  const roleId = activeRole.id;
  beginCasinoSessionUi("自動賽特老虎機");
  let stopReason = "";
  let lastSpinAt = 0;

  try {
    await ensureActiveCasinoState();
    const cost = slotSpinCost(prefs.slot.bet, prefs.slot.buy);
    const intervalMs = Math.max(SLOT_MIN_INTERVAL_MS + 80, prefs.slot.delayMs);

    while (bjStopMode !== "immediate") {
      if (bjStopMode === "after_round") {
        stopReason = "已於本轉結束後停止。";
        break;
      }
      const guard = checkAutoStop({
        roundsPlayed: bjStats.rounds,
        maxRounds: prefs.maxRounds,
        netChips: bjStats.net,
        stopProfit: prefs.stopProfit,
        stopLoss: prefs.stopLoss,
        balance: Number.isFinite(bjBalance) ? bjBalance : Infinity,
        neededBet: cost,
      });
      if (guard.stop) {
        stopReason = guard.reason;
        break;
      }

      const waitMs = lastSpinAt ? Math.max(0, lastSpinAt + intervalMs - Date.now()) : 0;
      if (waitMs > 0) await sleepInterruptible(waitMs);
      if (bjStopMode === "immediate") break;

      const modeTag = prefs.slot.buy ? "買免費遊戲" : "普通轉";
      bjTableEl.textContent = `賽特第 ${bjStats.rounds + 1} 轉（${modeTag} ${formatChipsShort(cost)}）…`;
      const reply = await sendBlackjackCommand(roleId, buildSlotCommand(prefs.slot.bet, prefs.slot.buy));
      lastSpinAt = Date.now();
      const sum = summarizeSlotResult(reply?.slotResult, cost);
      bjStats.rounds += 1;
      if (sum.freeSpins > 0 && !sum.bought) bjStats.blackjacks += 1;
      else if (sum.payout >= sum.cost * 10 && sum.cost > 0) bjStats.blackjacks += 1;
      if (sum.win) bjStats.wins += 1;
      else if (sum.push) bjStats.pushes += 1;
      else bjStats.losses += 1;
      bjStats.net += sum.net;
      bjStats.won = (bjStats.won || 0) + sum.won;
      if (sum.won > 0) bjAddedWonSinceSync += sum.won;
      const sign = sum.net > 0 ? "+" : "";
      const fsTag = sum.freeSpins > 0 ? ` [免${sum.freeSpins}轉]` : "";
      pushBlackjackLog(
        `#${bjStats.rounds} [賽特${sum.bought ? "買免" : ""}] 押${formatChipsShort(sum.cost)} 拿${formatChipsShort(sum.payout)}${fsTag} → ${sign}${formatChipsShort(sum.net)}`,
        sum.net
      );
      bjTableEl.textContent = `賽特第 ${bjStats.rounds} 轉完成：押 ${formatChipsShort(sum.cost)} 拿回 ${formatChipsShort(sum.payout)}（${sign}${formatChipsShort(sum.net)}）`;
      if (prefs.slot.buy || bjStats.rounds % 10 === 0) void syncBlackjackChips(roleId);
    }
    if (!stopReason && bjStopMode === "immediate") stopReason = "已強制停止自動賽特。";
    bjTableEl.textContent = stopReason || "自動賽特老虎機已結束。";
    status(stopReason || "自動賽特老虎機已結束。", "blackjack");
  } catch (error) {
    const msg = error?.message || String(error);
    bjTableEl.textContent = `已停止：${msg}`;
    status(`自動賽特中斷：${msg}`, "blackjack");
  } finally {
    endCasinoSessionUi(roleId);
  }
}

async function runMaryAuto() {
  if (busy || !activeRole || !casinoReady) return;
  saveCasinoPrefs();
  const prefs = readCasinoPrefsFromUi();
  const roleId = activeRole.id;
  beginCasinoSessionUi("自動小瑪莉");
  let stopReason = "";
  let lastActAt = 0;

  try {
    await ensureActiveCasinoState();
    const bets = resolveMaryBets(prefs.mary.preset, prefs.mary.customBets);
    const cost = marySpinCost(prefs.mary.unit, bets);
    const intervalMs = Math.max(MARY_MIN_INTERVAL_MS + 80, prefs.mary.delayMs);

    while (bjStopMode !== "immediate") {
      if (bjStopMode === "after_round") {
        stopReason = "已於本局結束後停止。";
        break;
      }
      const guard = checkAutoStop({
        roundsPlayed: bjStats.rounds,
        maxRounds: prefs.maxRounds,
        netChips: bjStats.net,
        stopProfit: prefs.stopProfit,
        stopLoss: prefs.stopLoss,
        balance: Number.isFinite(bjBalance) ? bjBalance : Infinity,
        neededBet: cost,
      });
      if (guard.stop) {
        stopReason = guard.reason;
        break;
      }

      const waitMs = lastActAt ? Math.max(0, lastActAt + intervalMs - Date.now()) : 0;
      if (waitMs > 0) await sleepInterruptible(waitMs);
      if (bjStopMode === "immediate") break;

      bjTableEl.textContent = `小瑪莉第 ${bjStats.rounds + 1} 局（押 ${formatChipsShort(cost)}）…`;
      const reply = await sendBlackjackCommand(roleId, buildMaryCommand(prefs.mary.unit, bets));
      lastActAt = Date.now();
      const sum = summarizeMaryResult(reply?.maryResult, cost);
      let roundNet = sum.net;
      let roundWon = sum.won;
      let dblNote = "";

      // Optional auto-double if user explicitly enabled it
      if (prefs.mary.doubleMode !== "off" && prefs.mary.doubleMax > 0 && reply?.mary?.double && bjStopMode !== "immediate") {
        for (let step = 0; step < prefs.mary.doubleMax; step++) {
          const dblState = maryState?.double;
          if (!dblState || bjStopMode === "immediate") break;
          const stake = prefs.mary.doubleMode === "half" ? Number(dblState.half) : Number(dblState.all);
          if (!stake || (Number.isFinite(bjBalance) && bjBalance < stake)) break;
          const waitDbl = Math.max(0, lastActAt + MARY_DOUBLE_INTERVAL_MS + 100 - Date.now());
          if (waitDbl > 0) await sleepInterruptible(waitDbl);
          if (bjStopMode === "immediate") break;
          const guess = decideMaryDoubleGuess(prefs.mary.doubleGuess, step);
          bjTableEl.textContent = `小瑪莉比倍第 ${step + 1} 次（${prefs.mary.doubleMode === "half" ? "一半" : "全部"} ${formatChipsShort(stake)} 猜${guess === "big" ? "大" : "小"}）…`;
          const dReply = await sendBlackjackCommand(roleId, buildMaryDoubleCommand(prefs.mary.doubleMode, guess));
          lastActAt = Date.now();
          const dr = dReply?.maryDouble;
          if (!dr) break;
          const dNet = (Number(dr.payout) || 0) - (Number(dr.stake) || stake);
          roundNet += dNet;
          if (dNet > 0) roundWon += dNet;
          dblNote += ` 比${step + 1}:${dr.win ? "中" : "輸"}(${dr.roll})`;
          if (!dr.win) break;
        }
      }

      bjStats.rounds += 1;
      if (sum.jackpot) bjStats.blackjacks += 1;
      if (roundNet > 0) bjStats.wins += 1;
      else if (roundNet === 0) bjStats.pushes += 1;
      else bjStats.losses += 1;
      bjStats.net += roundNet;
      bjStats.won = (bjStats.won || 0) + roundWon;
      if (roundWon > 0) bjAddedWonSinceSync += roundWon;
      const sign = roundNet > 0 ? "+" : "";
      const jpTag = sum.jackpot ? ` [彩金${formatChipsShort(sum.jackpot.amount)}]` : "";
      pushBlackjackLog(
        `#${bjStats.rounds} [小瑪莉] 押${formatChipsShort(sum.cost)} 拿${formatChipsShort(sum.payout)}${jpTag}${dblNote} → ${sign}${formatChipsShort(roundNet)}`,
        roundNet
      );
      updateCasinoConfigHelpers();
      bjTableEl.textContent = `小瑪莉第 ${bjStats.rounds} 局完成：拿回 ${formatChipsShort(sum.payout)}（淨 ${sign}${formatChipsShort(roundNet)}）`;
      if (bjStats.rounds % 10 === 0) void syncBlackjackChips(roleId);
    }
    if (!stopReason && bjStopMode === "immediate") stopReason = "已強制停止自動小瑪莉。";
    bjTableEl.textContent = stopReason || "自動小瑪莉已結束。";
    status(stopReason || "自動小瑪莉已結束。", "blackjack");
  } catch (error) {
    const msg = error?.message || String(error);
    bjTableEl.textContent = `已停止：${msg}`;
    status(`自動小瑪莉中斷：${msg}`, "blackjack");
  } finally {
    endCasinoSessionUi(roleId);
  }
}

async function runCrownAuto() {
  if (busy || !activeRole || !casinoReady) return;
  saveCasinoPrefs();
  const prefs = readCasinoPrefsFromUi();
  const roleId = activeRole.id;
  beginCasinoSessionUi("自動幸運王冠");
  let stopReason = "";
  let lastSpinAt = 0;

  try {
    await ensureActiveCasinoState();
    const bet = prefs.crown.bet;
    const intervalMs = Math.max(CROWN_MIN_INTERVAL_MS + 80, prefs.crown.delayMs);

    while (bjStopMode !== "immediate") {
      if (bjStopMode === "after_round") {
        stopReason = "已於本轉結束後停止。";
        break;
      }
      const guard = checkAutoStop({
        roundsPlayed: bjStats.rounds,
        maxRounds: prefs.maxRounds,
        netChips: bjStats.net,
        stopProfit: prefs.stopProfit,
        stopLoss: prefs.stopLoss,
        balance: Number.isFinite(bjBalance) ? bjBalance : Infinity,
        neededBet: bet,
      });
      if (guard.stop) {
        stopReason = guard.reason;
        break;
      }

      const waitMs = lastSpinAt ? Math.max(0, lastSpinAt + intervalMs - Date.now()) : 0;
      if (waitMs > 0) await sleepInterruptible(waitMs);
      if (bjStopMode === "immediate") break;

      bjTableEl.textContent = `幸運王冠第 ${bjStats.rounds + 1} 轉（押 ${formatChipsShort(bet)}）…`;
      const reply = await sendBlackjackCommand(roleId, buildCrownCommand(bet));
      lastSpinAt = Date.now();
      const sum = summarizeCrownResult(reply?.crownResult, bet);
      bjStats.rounds += 1;
      if (sum.jackpot || (sum.cost > 0 && sum.payout >= sum.cost * 10)) bjStats.blackjacks += 1;
      if (sum.win) bjStats.wins += 1;
      else if (sum.push) bjStats.pushes += 1;
      else bjStats.losses += 1;
      bjStats.net += sum.net;
      bjStats.won = (bjStats.won || 0) + sum.won;
      if (sum.won > 0) bjAddedWonSinceSync += sum.won;
      const sign = sum.net > 0 ? "+" : "";
      const jpTag = sum.jackpot ? " [王冠彩金!]" : sum.hitLines > 0 ? ` [${sum.hitLines}線]` : "";
      pushBlackjackLog(
        `#${bjStats.rounds} [王冠] 押${formatChipsShort(sum.cost)} 拿${formatChipsShort(sum.payout)}${jpTag} → ${sign}${formatChipsShort(sum.net)}`,
        sum.net
      );
      updateCasinoConfigHelpers();
      bjTableEl.textContent = `幸運王冠第 ${bjStats.rounds} 轉完成：拿回 ${formatChipsShort(sum.payout)}（${sign}${formatChipsShort(sum.net)}）`;
      if (bjStats.rounds % 10 === 0) void syncBlackjackChips(roleId);
    }
    if (!stopReason && bjStopMode === "immediate") stopReason = "已強制停止自動幸運王冠。";
    bjTableEl.textContent = stopReason || "自動幸運王冠已結束。";
    status(stopReason || "自動幸運王冠已結束。", "blackjack");
  } catch (error) {
    const msg = error?.message || String(error);
    bjTableEl.textContent = `已停止：${msg}`;
    status(`自動幸運王冠中斷：${msg}`, "blackjack");
  } finally {
    endCasinoSessionUi(roleId);
  }
}

async function mahjongRequestWithRetry(roleId, subPath = "", body = null) {
  const path = `/api/characters/${roleId}/mahjong${subPath ? `/${subPath}` : ""}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const reply = body === null ? await gameRequest(path) : await gameRequest(path, body);
      if (reply?.mahjong) {
        mahjongState = reply.mahjong;
        if (mahjongState.jpTiers) populateMahjongTiers(mahjongState.jpTiers);
      }
      if (typeof reply?.chipBalance === "number") bjBalance = reply.chipBalance;
      return reply;
    } catch (error) {
      const msg = String(error?.message || "");
      const retryable = [429, 502, 503, 504].includes(error?.status) ||
        /忙碌|稍後|RATE_LIMITED|SERVER_BUSY|BUSY/i.test(msg);
      if (attempt < 3 && retryable && bjStopMode !== "immediate") {
        await sleepInterruptible(700 * (attempt + 1));
        continue;
      }
      throw error;
    }
  }
  throw new Error("伺服器忙碌，重試後仍未成功。");
}

async function runMahjongAuto() {
  if (busy || !activeRole || !casinoReady) return;
  saveCasinoPrefs();
  const prefs = readCasinoPrefsFromUi();
  const mjPrefs = prefs.mahjong;
  const roleId = activeRole.id;
  beginCasinoSessionUi("自動日本麻將");
  if (bjStop) bjStop.textContent = "本場結束後停止";

  let stopReason = "";
  const settledMatchKeys = new Set();
  const loggedHandKeys = new Set();
  const mjaiTracker = createMjaiHandTracker();
  let lastHandSnap = null; // { roomId, handNo, handKey, kyoku, scores }

  function recordHandIfFinished(mineObj) {
    const m = mineObj?.match;
    const h = m?.hand;
    if (!m || !h) return;
    const mySeat = mineObj.seat;
    const wName = ["E", "S", "W", "N"][Number(h.roundWind ?? 0) % 4] || "E";
    const kyoku = `${wName}${Number(h.kyoku ?? 0) + 1}-${Number(h.honba ?? 0)}`;
    const handKey = `${mineObj.id}:${m.handNo}:${h.roundWind}:${h.kyoku}:${h.honba}`;
    const curScores = (m.seats || []).map(s => Number(s?.points ?? s?.stack ?? 25000));

    // If handNo jumped without seeing handOver, infer and log previous hand's score delta!
    if (lastHandSnap && lastHandSnap.roomId === mineObj.id && lastHandSnap.handKey !== handKey && !loggedHandKeys.has(lastHandSnap.handKey)) {
      loggedHandKeys.add(lastHandSnap.handKey);
      const deltas = curScores.map((pt, idx) => pt - (lastHandSnap.scores[idx] ?? 25000));
      const myDelta = deltas[mySeat] || 0;
      const maxPos = Math.max(...deltas);
      const myWon = myDelta > 0 && myDelta === maxPos && myDelta >= 1000;
      const losers = deltas.filter(d => d < 0).length;
      const myDealtIn = myDelta < 0 && losers === 1 && myDelta <= -1000;
      void logMahjongOutcomeToBridge({
        kind: "hand",
        inferred: true,
        roomId: lastHandSnap.roomId,
        handNo: lastHandSnap.handNo,
        kyoku: lastHandSnap.kyoku,
        wallCount: null,
        mySeat,
        myDelta,
        deltas,
        exhausted: maxPos <= 3000 && deltas.every(d => d === 0 || Math.abs(d) === 1000 || Math.abs(d) === 1500 || Math.abs(d) === 3000),
        myWon,
        mySelfDraw: myWon && losers >= 3,
        myDealtIn,
        dealInTile: null,
        winnerYaku: [],
        wins: [],
      });
    }

    if (h.result && !loggedHandKeys.has(handKey)) {
      loggedHandKeys.add(handKey);
      const hOut = summarizeJpHandOutcome(h, mySeat, { roomId: mineObj.id, handNo: m.handNo });
      if (hOut) void logMahjongOutcomeToBridge(hOut);
    }

    if (m.phase === "playing" && h.stage !== "over") {
      if (!lastHandSnap || lastHandSnap.roomId !== mineObj.id || lastHandSnap.handKey !== handKey) {
        lastHandSnap = { roomId: mineObj.id, handNo: m.handNo, handKey, kyoku, scores: curScores };
      }
    }
  }

  try {
    await mahjongRequestWithRetry(roleId);
    await syncBlackjackChips(roleId);
    if (mjPrefs.strategy === "mortal") {
      await refreshMortalBridgeStatus();
    }
    if (!mahjongState) throw new Error("無法讀取麻將大廳狀態。");
    if (mahjongState.jpEnabled === false) throw new Error("目前伺服器尚未開放日本麻將。");

    const jpTiers = Array.isArray(mahjongState.jpTiers) ? mahjongState.jpTiers : [];
    const selectedTierId = mjTierSelect?.value || mjPrefs.tier || jpTiers[0]?.id || "";
    const tierObj = jpTiers.find(t => t.id === selectedTierId) || jpTiers[0];
    if (!tierObj) throw new Error("找不到可用的日麻級距設定。");

    while (bjStopMode !== "immediate") {
      const mine = mahjongState?.mine || null;

      // 1. Guard against being stuck in a Taiwanese Mahjong room
      if (mine && mine.rules === "tw" && mine.match?.phase !== "matchOver") {
        stopReason = "目前身處台灣麻將牌桌，請先結束或離開該房間再啟動自動日麻。";
        break;
      }

      // 2. Active JP Mahjong match
      if (mine && mine.rules === "jp" && mine.status === "playing" && mine.match) {
        const match = mine.match;
        const mySeat = mine.seat;
        recordHandIfFinished(mine);
        mjaiTracker.ingest(mine);

        if (match.phase === "matchOver") {
          mjaiTracker.reset();
          lastHandSnap = null;
          const finishKey = `${mine.id}:${match.handNo}:${(match.seats || []).map(s => s?.points ?? s?.stack ?? 0).join(",")}`;
          if (!settledMatchKeys.has(finishKey)) {
            settledMatchKeys.add(finishKey);
            const sum = summarizeJpMatchNet(match, mySeat, mahjongState.jpTiers, mine.tier);
            void logMahjongOutcomeToBridge({
              kind: "match",
              roomId: mine.id,
              tier: mine.tier,
              length: mine.length,
              strategy: mjPrefs.strategy,
              mySeat,
              ...sum,
              seatPoints: (match.seats || []).map(s => Number(s?.points ?? s?.stack ?? 0)),
            });
            bjStats.rounds += 1;
            if (sum.rank === 1) bjStats.blackjacks += 1;
            if (sum.pointDelta > 0) bjStats.wins += 1;
            else if (sum.pointDelta === 0) bjStats.pushes += 1;
            else bjStats.losses += 1;
            bjStats.net += sum.chipDelta;
            const wonGain = Math.max(0, sum.chipDelta);
            bjStats.won = (bjStats.won || 0) + wonGain;
            if (wonGain > 0) bjAddedWonSinceSync += wonGain;
            const ptSign = sum.pointDelta > 0 ? "+" : "";
            const chipSign = sum.chipDelta > 0 ? "+" : "";
            pushBlackjackLog(
              `#${bjStats.rounds} [日麻] 第${sum.rank}位 ${sum.finalPoints.toLocaleString()}點(${ptSign}${sum.pointDelta.toLocaleString()}) → ${chipSign}${formatChipsShort(sum.chipDelta)}`,
              sum.chipDelta,
            );
            await syncBlackjackChips(roleId);
          }

          if (bjStopMode === "after_round") {
            stopReason = "已於本場日麻結束後停止。";
            break;
          }
          const guardCheck = checkAutoStop({
            roundsPlayed: bjStats.rounds,
            maxRounds: prefs.maxRounds,
            netChips: bjStats.net,
            stopProfit: prefs.stopProfit,
            stopLoss: prefs.stopLoss,
            balance: Number.isFinite(bjBalance) ? bjBalance : Infinity,
            neededBet: tierObj.buyIn,
          });
          if (guardCheck.stop) {
            stopReason = guardCheck.reason;
            break;
          }
          // Fall through below to create the next match!
        } else {
          // Match is still playing or handOver
          if (mine.seats?.[mySeat]?.away) {
            bjTableEl.textContent = "偵測到託管狀態，正在接手牌局…";
            await mahjongRequestWithRetry(roleId, "back", {});
            continue;
          }

          const hand = match.hand || {};
          const wName = ["東", "南", "西", "北"][hand.roundWind ?? 0] || "東";
          const kyokuLabel = `${wName}${(hand.kyoku ?? 0) + 1}局${hand.honba > 0 ? ` ${hand.honba}本場` : ""}`;
          const myPts = Number(match.seats?.[mySeat]?.points ?? 25000);

          if (match.phase === "handOver" || hand.stage === "over") {
            bjTableEl.textContent = `日麻 #${mine.id}｜${kyokuLabel} 結算中（${myPts.toLocaleString()} 點），等待下一局…`;
            await sleepInterruptible(650);
            if (bjStopMode === "immediate") break;
            await mahjongRequestWithRetry(roleId);
            continue;
          }

          if (Array.isArray(match.legal) && match.legal.length > 0) {
            const decision = mjPrefs.strategy === "mortal"
              ? await decideWithMortalBridge(match, mySeat, {
                  fallbackStrategy: "balanced",
                  mjaiEvents: mjaiTracker.getEvents(),
                  meta: { roomId: mine.id, handNo: match.handNo, tier: mine.tier, length: mine.length },
                })
              : chooseMahjongAction(match, mySeat, { strategy: mjPrefs.strategy });
            if (decision?.action) {
              bjTableEl.textContent = `日麻 #${mine.id}｜${kyokuLabel} 剩${hand.wallCount ?? "?"}張｜${myPts.toLocaleString()}點｜${decision.reason}`;
              await sleepInterruptible(mjPrefs.delayMs);
              if (bjStopMode === "immediate") break;
              try {
                await mahjongRequestWithRetry(roleId, "act", { seq: match.seq, action: decision.action });
                if (mahjongState?.mine) {
                  recordHandIfFinished(mahjongState.mine);
                  mjaiTracker.ingest(mahjongState.mine);
                }
              } catch (actErr) {
                // Stale seq or turn already advanced by server -> refresh state and keep playing
                await mahjongRequestWithRetry(roleId);
                if (mahjongState?.mine?.match?.seq === match.seq && !/seq|序|過期|STALE|CONFLICT/i.test(String(actErr?.message || ""))) {
                  throw actErr;
                }
              }
              continue;
            }
          }

          // Waiting for opponents / bots to act
          const turnSeat = hand.stage === "claim" ? null : hand.turn;
          const turnName = turnSeat != null ? (mine.seats?.[turnSeat]?.name || `座位${turnSeat + 1}`) : "各家表態";
          bjTableEl.textContent = `日麻 #${mine.id}｜${kyokuLabel} 剩${hand.wallCount ?? "?"}張｜${myPts.toLocaleString()}點｜等 ${turnName}…`;
          await sleepInterruptible(420);
          if (bjStopMode === "immediate") break;
          await mahjongRequestWithRetry(roleId);
          continue;
        }
      }

      // 3. Waiting room (JP): fill bots and start!
      if (mine && mine.rules === "jp" && mine.status === "waiting") {
        const isOwner = Boolean(mine.seats?.[mine.seat]?.owner);
        const full = Array.isArray(mine.seats) && mine.seats.length === 4 && mine.seats.every(Boolean);
        if (isOwner) {
          if (!full) {
            if (!mine.bots) {
              bjTableEl.textContent = `日麻 #${mine.id} 等待中（此桌未開放補電腦），等待其他玩家加入…`;
              await sleepInterruptible(1200);
              if (bjStopMode === "immediate") break;
              await mahjongRequestWithRetry(roleId);
              continue;
            }
            const curCount = (mine.seats || []).filter(Boolean).length;
            bjTableEl.textContent = `日麻 #${mine.id} 補電腦中（${curCount}/4）…`;
            await mahjongRequestWithRetry(roleId, "bot", { add: true });
            await sleepInterruptible(220);
            continue;
          }
          bjTableEl.textContent = `日麻 #${mine.id} 人數已滿（4/4），自動開打！`;
          await mahjongRequestWithRetry(roleId, "start", {});
          await sleepInterruptible(350);
          continue;
        } else {
          bjTableEl.textContent = `日麻 #${mine.id} 等待房主開打…`;
          await sleepInterruptible(1000);
          if (bjStopMode === "immediate") break;
          await mahjongRequestWithRetry(roleId);
          continue;
        }
      }

      // 4. No active room (or previous matchOver) -> check stop guards and create new JP room!
      if (bjStopMode === "after_round") {
        stopReason = "已於本場日麻結束後停止。";
        break;
      }
      const guardCheck = checkAutoStop({
        roundsPlayed: bjStats.rounds,
        maxRounds: prefs.maxRounds,
        netChips: bjStats.net,
        stopProfit: prefs.stopProfit,
        stopLoss: prefs.stopLoss,
        balance: Number.isFinite(bjBalance) ? bjBalance : Infinity,
        neededBet: tierObj.buyIn,
      });
      if (guardCheck.stop) {
        stopReason = guardCheck.reason;
        break;
      }

      const lenLabel = mjPrefs.length === "south" ? "半莊" : "東風戰";
      bjTableEl.textContent = `正在開新桌：日麻・${tierObj.name}・${lenLabel}（帶入 ${formatChipsShort(tierObj.buyIn)}）…`;
      const payload = buildCreateJpRoomPayload({
        tier: tierObj.id,
        length: mjPrefs.length,
        privateRoom: mjPrefs.privateRoom,
      });
      try {
        await mahjongRequestWithRetry(roleId, "create", payload);
      } catch (createErr) {
        // If server requires leaving finished room before creating a new one, leave once and retry
        if (mine?.match?.phase === "matchOver") {
          try { await mahjongRequestWithRetry(roleId, "leave", {}); } catch {}
          await mahjongRequestWithRetry(roleId, "create", payload);
        } else {
          throw createErr;
        }
      }
      await sleepInterruptible(250);
    }

    if (!stopReason && bjStopMode === "immediate") {
      stopReason = "已立即停止自動日麻（未主動退桌以免扣逃跑罰分，可隨時再按開始接續打完）。";
    }
    bjTableEl.textContent = stopReason || "自動日本麻將已結束。";
    status(stopReason || "自動日本麻將已結束。", "blackjack");
  } catch (error) {
    const msg = error?.message || String(error);
    bjTableEl.textContent = `已停止：${msg}`;
    status(`自動日本麻將中斷：${msg}`, "blackjack");
  } finally {
    endCasinoSessionUi(roleId);
  }
}

function runActiveCasinoAuto() {
  if (activeCasinoGame === "dice") return runDiceAuto();
  if (activeCasinoGame === "slot") return runSlotAuto();
  if (activeCasinoGame === "mary") return runMaryAuto();
  if (activeCasinoGame === "crown") return runCrownAuto();
  if (activeCasinoGame === "mahjong") return runMahjongAuto();
  return runBlackjackAuto();
}

async function runBlackjackAuto() {
  if (busy || !activeRole || !casinoReady) return;
  saveCasinoPrefs();
  const prefs = readBlackjackPrefsFromUi();
  const roleId = activeRole.id;
  beginCasinoSessionUi("自動 21 點");

  const actionNames = {hit: "要牌", stand: "停牌", double: "加倍"};
  let stopReason = "";
  let trackedHandId = null;

  try {
    await ensureBlackjackState();
    if (!bjState) throw new Error("無法讀取 21 點牌局狀態。");

    while (bjStopMode !== "immediate") {
      // 1. If there is an active unfinished round, play it to completion
      if (bjState.current && !bjState.current.done) {
        const cur = bjState.current;
        trackedHandId = cur.id;
        const seat = cur.seats[cur.turn];
        if (!seat || seat.done) {
          await ensureBlackjackState();
          continue;
        }
        const dealerUp = cur.dealer?.[0];
        const decision = decideBlackjackAction(seat, dealerUp, {
          strategy: prefs.strategy,
          balance: Number.isFinite(bjBalance) ? bjBalance : Infinity,
        });
        const seatLabel = cur.seats.length > 1 ? `第 ${cur.turn + 1} 門 ` : "";
        bjTableEl.textContent = `進行中｜莊明牌 ${formatCard(dealerUp)}｜${seatLabel}${formatHand(seat.cards)} → ${actionNames[decision.action]}（${decision.reason}）`;
        await bjSleep(prefs.delayMs);
        if (bjStopMode === "immediate") break;
        await sendBlackjackCommand(roleId, {type: "blackjackAct", hand: cur.id, action: decision.action});
        renderBlackjackStats();
        continue;
      }

      // 2. If a round we were tracking just finished, record its result
      if (trackedHandId != null) {
        const settled = (bjState.hands || []).find(h => h.id === trackedHandId)
          || (bjState.current?.id === trackedHandId && bjState.current.done ? bjState.current : null)
          || bjState.hands?.[0];
        if (settled) {
          recordSettledBlackjackRound(settled);
          if (bjStats.rounds % 10 === 0) void syncBlackjackChips(roleId);
        }
        trackedHandId = null;
      }

      // 3. Check user stop or profit/loss/round/balance stop guards
      if (bjStopMode === "after_round") {
        stopReason = "已於本局結束後停止。";
        break;
      }
      const bets = buildDealBets(prefs.bet, prefs.hands);
      const neededBet = bets.reduce((a, b) => a + b, 0);
      const guardCheck = checkAutoStop({
        roundsPlayed: bjStats.rounds,
        maxRounds: prefs.maxRounds,
        netChips: bjStats.net,
        stopProfit: prefs.stopProfit,
        stopLoss: prefs.stopLoss,
        balance: Number.isFinite(bjBalance) ? bjBalance : Infinity,
        neededBet,
      });
      if (guardCheck.stop) {
        stopReason = guardCheck.reason;
        break;
      }

      // 4. Deal a new round
      bjTableEl.textContent = `發牌中（第 ${bjStats.rounds + 1} 局，押 ${bets.length} 門 × ${formatChipsShort(prefs.bet)}）…`;
      await bjSleep(prefs.delayMs);
      if (bjStopMode === "immediate") break;
      const prevLatestId = bjState.hands?.[0]?.id ?? null;
      await sendBlackjackCommand(roleId, {type: "blackjackDeal", bets});
      renderBlackjackStats();

      if (bjState.current && !bjState.current.done) {
        trackedHandId = bjState.current.id;
      } else if (bjState.current?.done) {
        trackedHandId = bjState.current.id;
      } else if (bjState.hands?.[0] && bjState.hands[0].id !== prevLatestId) {
        // Immediate natural Blackjack settlement returned straight in hands[0]
        trackedHandId = bjState.hands[0].id;
      } else {
        await ensureBlackjackState();
        if (bjState?.current) trackedHandId = bjState.current.id;
      }
    }

    if (!stopReason && bjStopMode === "immediate") {
      stopReason = "已強制停止（若牌局尚未結束，可隨時再按開始接續打完）。";
    }
    bjTableEl.textContent = stopReason || "自動 21 點已結束。";
    status(stopReason || "自動 21 點已結束。", "blackjack");
  } catch (error) {
    const msg = error?.message || String(error);
    bjTableEl.textContent = `已停止：${msg}`;
    status(`自動 21 點中斷：${msg}`, "blackjack");
  } finally {
    endCasinoSessionUi(roleId);
  }
}

if (casinoSubtabsEl) {
  casinoSubtabsEl.onclick = event => {
    const btn = event.target.closest("[data-casino-game]");
    if (!btn || btn.disabled) return;
    selectCasinoGame(btn.dataset.casinoGame);
  };
}
if (diceQuickChipsEl && diceBetInput) {
  diceQuickChipsEl.onclick = event => {
    const btn = event.target.closest("[data-dice-bet]");
    if (!btn || bjFields?.disabled) return;
    diceBetInput.value = btn.dataset.diceBet;
    saveCasinoPrefs();
  };
}
if (bjFields) {
  bjFields.oninput = saveCasinoPrefs;
  bjFields.onchange = saveCasinoPrefs;
}
if (bjStart) bjStart.onclick = runActiveCasinoAuto;
if (bjStop) {
  bjStop.onclick = () => {
    if (!busy) return;
    if (bjStopMode === "after_round") {
      bjStopMode = "immediate";
      bjStop.disabled = true;
      bjStop.textContent = "停止中…";
    } else {
      bjStopMode = "after_round";
      bjStop.textContent = "立即強制停止";
      status("已排程於本局結束後停止（再按一次可強制立即停止）", "blackjack");
    }
  };
}
if (bjResetStats) {
  bjResetStats.onclick = () => {
    bjStats = {rounds: 0, wins: 0, blackjacks: 0, pushes: 0, losses: 0, net: 0, won: 0, startedAt: 0};
    bjLogs = [];
    renderBlackjackStats();
  };
}
loadCasinoPrefs();
renderBlackjackStats();

// ============================================================================
// Comodo Kachua (3-carat diamond equipment exchange) Auto-Runner
// ============================================================================

function kachuaItemDisplayName(itemId) {
  const id = Number(itemId);
  const name = mailItems?.names?.[id] || `#${id}`;
  const slots = marketSlots?.[id];
  return Number.isInteger(slots) && slots > 0 ? `${name} [${slots}]` : name;
}

function readKachuaPrefsFromUi() {
  return sanitizeKachuaPrefs({
    category: kachuaCategory?.value,
    batchQty: Number(kachuaBatch?.value),
    maxRolls: Number(kachuaMaxRolls?.value),
    keepMaxWeight: Number(kachuaKeepTier?.value),
    keepIds: [...kachuaKeepIds],
    keepAction: kachuaKeepAction?.value,
    trashAction: kachuaTrashAction?.value,
    useStorageDiamonds: kachuaUseStorage?.checked,
    stopOnTarget: kachuaStopTarget?.checked,
  });
}

function saveKachuaPrefs() {
  if (!kachuaCategory) return;
  try {
    localStorage.setItem(storageKeys.kachuaPrefs, JSON.stringify(readKachuaPrefsFromUi()));
  } catch {}
}

function loadKachuaPrefs() {
  if (!kachuaCategory) return;
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(storageKeys.kachuaPrefs) || "{}") || {};
  } catch {}
  const p = sanitizeKachuaPrefs(saved);
  kachuaCategory.value = p.category;
  if (kachuaBatch) kachuaBatch.value = String(p.batchQty);
  if (kachuaMaxRolls) kachuaMaxRolls.value = String(p.maxRolls);
  if (kachuaKeepTier) kachuaKeepTier.value = String(p.keepMaxWeight);
  if (kachuaKeepAction) kachuaKeepAction.value = p.keepAction;
  if (kachuaTrashAction) kachuaTrashAction.value = p.trashAction;
  if (kachuaUseStorage) kachuaUseStorage.checked = p.useStorageDiamonds;
  if (kachuaStopTarget) kachuaStopTarget.checked = p.stopOnTarget;
  kachuaKeepIds = new Set(p.keepIds);
  renderKachuaTargetList();
}

function updateKachuaTargetsSummary() {
  if (!kachuaTargetsSummary || !kachuaCategory) return;
  const cat = kachuaCategory.value || "weapon";
  const entries = getKachuaPoolEntries(cat);
  const selectedInCat = entries.filter(e => kachuaKeepIds.has(e.itemId)).length;
  const rareCount = entries.filter(e => e.isRare).length;
  kachuaTargetsSummary.textContent = `自選必留目標與獎池機率（本類已選 ${selectedInCat} 件 · 稀有 ${rareCount} / 共 ${entries.length} 件）`;
}

function renderKachuaTargetList() {
  if (!kachuaTargetList || !kachuaCategory) return;
  const cat = kachuaCategory.value || "weapon";
  const q = (kachuaTargetQuery?.value || "").trim().toLowerCase();
  const entries = getKachuaPoolEntries(cat);
  const frag = document.createDocumentFragment();
  const iconIds = [];
  for (const entry of entries) {
    const label = kachuaItemDisplayName(entry.itemId);
    if (q && !label.toLowerCase().includes(q) && !String(entry.itemId).includes(q)) continue;
    const row = document.createElement("label");
    row.className = "kachua-target-row" + (entry.isRare ? " is-rare" : "");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = kachuaKeepIds.has(entry.itemId);
    cb.onchange = () => {
      if (cb.checked) kachuaKeepIds.add(entry.itemId);
      else kachuaKeepIds.delete(entry.itemId);
      saveKachuaPrefs();
      updateKachuaTargetsSummary();
    };
    const icon = makeItemIconEl(entry.itemId);
    iconIds.push(entry.itemId);
    const nameSpan = document.createElement("span");
    nameSpan.className = "kachua-target-name";
    nameSpan.textContent = label;
    nameSpan.title = `${label} (#${entry.itemId})`;
    const rateSpan = document.createElement("span");
    rateSpan.className = "kachua-target-rate";
    rateSpan.textContent = formatKachuaRate(entry.ratePct);
    row.append(cb, icon, nameSpan, rateSpan);
    frag.append(row);
  }
  if (!frag.childNodes.length) {
    const empty = document.createElement("p");
    empty.className = "helper-text";
    empty.textContent = "沒有符合搜尋條件的裝備。";
    frag.append(empty);
  }
  kachuaTargetList.replaceChildren(frag);
  updateKachuaTargetsSummary();
  void hydrateItemIcons(iconIds);
}

function renderKachuaStats() {
  if (kachuaStatRolls) kachuaStatRolls.textContent = kachuaStats.rolls.toLocaleString();
  if (kachuaStatKept) kachuaStatKept.textContent = kachuaStats.kept.toLocaleString();
  if (kachuaStatZeny) kachuaStatZeny.textContent = `${kachuaStats.zenyEarned.toLocaleString()}z`;
  if (kachuaLogEl) {
    const frag = document.createDocumentFragment();
    for (const entry of kachuaLogs) {
      const p = document.createElement("p");
      p.className = entry.cls || "";
      p.textContent = entry.text;
      frag.append(p);
    }
    kachuaLogEl.replaceChildren(frag);
  }
}

function pushKachuaLog(text, cls = "") {
  kachuaLogs.unshift({text, cls});
  if (kachuaLogs.length > KACHUA_MAX_LOG_ROWS) kachuaLogs.length = KACHUA_MAX_LOG_ROWS;
  renderKachuaStats();
}

function renderKachuaPanel(preserveBanner = false) {
  if (!kachuaFields) return;
  const diamondLabel = mailItems?.names?.[KACHUA_DIAMOND_ID] || `#${KACHUA_DIAMOND_ID}`;
  const hasView = Boolean(view && !needsRefresh);
  const bagD = hasView ? countBagDiamonds(view.snapshot) : 0;
  const storD = storage ? countStorageDiamonds(storage) : null;
  if (kachuaDiamondBadge) {
    kachuaDiamondBadge.textContent = hasView
      ? `${diamondLabel}：包 ${bagD}${storD !== null ? ` / 倉 ${storD}` : ""}`
      : `${diamondLabel}：—`;
  }
  const inComodo = hasView && view.snapshot.mapId === KACHUA_MAP_ID;
  const canStart = hasView && !busy && !view.running && inComodo && (bagD > 0 || (kachuaUseStorage?.checked && (storD === null || storD > 0)));
  kachuaFields.disabled = busy || !hasView;
  if (kachuaStart) kachuaStart.disabled = !canStart;
  if (!busy && !preserveBanner && kachuaStateBanner) {
    if (!hasView) {
      kachuaStateBanner.textContent = "請先在遊戲分頁進入角色後再使用克魔島自動換裝。";
    } else if (view.running) {
      kachuaStateBanner.textContent = "角色目前正在掛機，請先停止掛機再找 Kachua 換裝。";
    } else if (!inComodo) {
      const curTownName = marketTowns?.[view.snapshot.mapId] || view.snapshot.mapId;
      const comodoName = marketTowns?.[KACHUA_MAP_ID] || KACHUA_MAP_ID;
      kachuaStateBanner.textContent = `目前位於「${curTownName}」，請先移動到「${comodoName}」才能找 Kachua 換裝。`;
    } else {
      const freeSlots = getFreeInventorySlots(view.snapshot);
      const freeWeight = getFreeWeight(view.snapshot);
      const freeWeightText = Number.isFinite(freeWeight) ? String(Math.round(freeWeight)) : "—";
      if (bagD <= 0 && (!kachuaUseStorage?.checked || storD === 0)) {
        kachuaStateBanner.textContent = `身上${kachuaUseStorage?.checked ? "與倉庫" : ""}皆無 ${diamondLabel}（#${KACHUA_DIAMOND_ID}）。`;
      } else if (freeSlots <= 0 || freeWeight < KACHUA_MIN_FREE_WEIGHT) {
        kachuaStateBanner.textContent = `背包剩餘 ${freeSlots} 格、剩餘負重 ${freeWeightText}（Kachua 需 ≥ ${KACHUA_MIN_FREE_WEIGHT} 負重與空格）。`;
      } else {
        const catLabel = KACHUA_CATEGORY_LABELS[kachuaCategory?.value] || "裝備";
        kachuaStateBanner.textContent = `就緒（${catLabel}）：剩餘 ${freeSlots} 格 / 負重 ${freeWeightText}，點擊下方開始自動換裝。`;
      }
    }
  }
  renderKachuaStats();
}

async function sendKachuaCommandWithRetry(roleId, command) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const reply = await gameRequest(
        `/api/characters/${roleId}/commands`,
        guardedCommand(view, command),
      );
      if (reply?.view) view = checkView(reply.view, roleId);
      if (Array.isArray(reply?.storage?.items)) storage = reply.storage;
      renderRoleMeta(view);
      return reply;
    } catch (error) {
      const msg = String(error?.message || "");
      const revisionConflict = error?.status === 409 && /revision|版本|CONFLICT/i.test(msg);
      if (attempt < 2 && revisionConflict && !kachuaCancelled) {
        view = checkView(await gameRequest(`/api/characters/${roleId}?deferCatchup=1`), roleId);
        renderRoleMeta(view);
        continue;
      }
      const retryable = [429, 502, 503, 504].includes(error?.status) ||
        /忙碌|稍後|catchup|RATE_LIMITED|SERVER_BUSY|BUSY/i.test(msg);
      if (attempt < 3 && retryable && !kachuaCancelled) {
        await bjSleep(700 * (attempt + 1));
        continue;
      }
      throw error;
    }
  }
  throw new Error("伺服器忙碌，重試後仍未成功。");
}

async function runKachuaAuto() {
  if (busy || needsRefresh || !view || !activeRole) return;
  saveKachuaPrefs();
  const prefs = readKachuaPrefsFromUi();
  const roleId = activeRole.id;
  const catLabel = KACHUA_CATEGORY_LABELS[prefs.category] || prefs.category;
  const diamondLabel = mailItems?.names?.[KACHUA_DIAMOND_ID] || `#${KACHUA_DIAMOND_ID}`;

  if (view.running) {
    status("請先停止角色掛機再執行自動賭克魔島。", "kachua");
    return;
  }
  if (view.snapshot.mapId !== KACHUA_MAP_ID) {
    status("請先移動到克魔島才能找 Kachua 換裝。", "kachua");
    return;
  }

  busy = true;
  kachuaCancelled = false;
  if (kachuaStart) kachuaStart.disabled = true;
  if (kachuaStop) {
    kachuaStop.disabled = false;
    kachuaStop.textContent = "本批後停止";
  }
  if (kachuaFields) kachuaFields.disabled = true;
  mode.disabled = target.disabled = gear.disabled = start.disabled = mailStart.disabled = $("market-fields").disabled = true;
  if (bjFields) bjFields.disabled = true;
  if (bjStart) bjStart.disabled = true;
  refresh.disabled = true;
  status(`自動賭克魔島（${catLabel}）執行中…`, "kachua");

  let stopReason = "";
  let sessionRolls = 0;

  try {
    // Load account protection list (fav/lock) so protected items are always kept
    const protectedIds = new Set();
    try {
      const guardRes = await gameRequest("/api/account/item-guard");
      const guard = guardRes?.guard || guardRes || {};
      for (const id of [...(guard.fav || []), ...(guard.lock || [])]) {
        const n = Number(id);
        if (Number.isInteger(n) && n > 0) protectedIds.add(n);
      }
    } catch {}

    if (prefs.useStorageDiamonds || prefs.keepAction === "storage") {
      try {
        storage = await getStorage();
      } catch (err) {
        if (prefs.useStorageDiamonds && countBagDiamonds(view.snapshot) === 0) {
          throw err;
        }
      }
    }

    const keepIdsSet = new Set(prefs.keepIds);

    while (!kachuaCancelled) {
      if (prefs.maxRolls > 0 && sessionRolls >= prefs.maxRolls) {
        stopReason = `已達成目標 ${prefs.maxRolls} 次換裝！`;
        break;
      }
      if (view.running) {
        stopReason = "偵測到角色已開始掛機，自動停止。";
        break;
      }
      if (view.snapshot.mapId !== KACHUA_MAP_ID) {
        stopReason = "角色已離開克魔島，自動停止。";
        break;
      }

      const remainingTarget = prefs.maxRolls > 0 ? (prefs.maxRolls - sessionRolls) : Infinity;
      const desiredBag = Math.min(prefs.batchQty, remainingTarget);

      // 1. Auto-withdraw diamonds from storage if needed
      if (prefs.useStorageDiamonds && countBagDiamonds(view.snapshot) < desiredBag) {
        if (!storage) storage = await getStorage();
        const withdrawal = planDiamondWithdrawal(view.snapshot, storage, desiredBag);
        if (withdrawal.totalQty > 0) {
          if (kachuaStateBanner) kachuaStateBanner.textContent = `正在從倉庫補領 ${diamondLabel} ×${withdrawal.totalQty}…`;
          const wReply = await sendKachuaCommandWithRetry(roleId, {type: "storageWithdraw", items: withdrawal.items});
          if (!Array.isArray(wReply?.storage?.items)) storage = await getStorage();
          renderKachuaPanel();
        }
      }

      // 2. Compute safe batch size
      const qty = computeKachuaBatchQty(view.snapshot, prefs.batchQty, remainingTarget);
      if (qty <= 0) {
        const bagD = countBagDiamonds(view.snapshot);
        const freeSlots = getFreeInventorySlots(view.snapshot);
        const freeWeight = getFreeWeight(view.snapshot);
        const freeWeightText = Number.isFinite(freeWeight) ? String(Math.round(freeWeight)) : "—";
        if (bagD <= 0) {
          stopReason = `${diamondLabel} 已全部用完。`;
        } else if (freeSlots <= 0 || freeWeight < KACHUA_MIN_FREE_WEIGHT) {
          stopReason = `背包空間或負重不足（剩 ${freeSlots} 格 / 負重 ${freeWeightText}），無法繼續換裝。`;
        } else {
          stopReason = "無法計算下一批換裝數量，已停止。";
        }
        break;
      }

      // 3. Execute Kachua exchange
      if (kachuaStateBanner) {
        kachuaStateBanner.textContent = `向 Kachua 兌換 ${catLabel} ×${qty}（本輪累計 ${sessionRolls} 次）…`;
      }
      const beforeInv = view.snapshot.inventory;
      const bagBefore = countBagDiamonds(view.snapshot);
      await sendKachuaCommandWithRetry(roleId, {type: "kachua", category: prefs.category, qty});
      const bagAfter = countBagDiamonds(view.snapshot);
      const newItems = diffNewKachuaItems(beforeInv, view.snapshot.inventory);
      const actualRolled = Math.max(newItems.length, bagBefore - bagAfter);

      if (actualRolled <= 0) {
        stopReason = "本次未換出裝備（可能背包已滿或剩餘負重不足 550），已停止。";
        break;
      }

      sessionRolls += actualRolled;
      kachuaStats.rolls += actualRolled;

      // 4. Classify drops into keep vs trash
      const {keep, trash, hitTargets} = classifyKachuaDrops(newItems, prefs.category, {
        keepMaxWeight: prefs.keepMaxWeight,
        keepIds: keepIdsSet,
        protectedIds,
      });
      kachuaStats.kept += keep.length;

      for (const rec of keep) {
        const name = kachuaItemDisplayName(rec.itemId);
        const rateTxt = formatKachuaRate(rec.ratePct);
        const badge = rec.reason === "target" ? "★ 目標" : rec.reason === "protected" ? "🔒 保護" : "◆ 稀有";
        pushKachuaLog(`#${kachuaStats.rolls} ${badge} ${name}（${rateTxt}）`, rec.reason === "target" || rec.weight <= 2000 ? "is-rare" : "is-win");
      }

      // 5. Auto-clean trash (sell / discard)
      if (trash.length > 0 && prefs.trashAction !== "none") {
        const verb = prefs.trashAction === "discard" ? "丟棄" : "賣出";
        if (kachuaStateBanner) kachuaStateBanner.textContent = `正在自動${verb} ${trash.length} 件常見裝備…`;
        const cmds = buildKachuaTrashCommands(trash, prefs.trashAction);
        const zenyBefore = Number(view.snapshot.character?.zeny) || 0;
        for (const cmd of cmds) {
          await sendKachuaCommandWithRetry(roleId, cmd);
        }
        if (prefs.trashAction === "sell") {
          const zenyAfter = Number(view.snapshot.character?.zeny) || 0;
          kachuaStats.zenyEarned += Math.max(0, zenyAfter - zenyBefore);
        }
      }

      // 6. Auto-deposit kept rare gear to storage
      if (keep.length > 0 && prefs.keepAction === "storage") {
        if (!storage) storage = await getStorage();
        const storeItems = buildKachuaStoreItems(keep, storage);
        if (storeItems.length > 0) {
          if (kachuaStateBanner) kachuaStateBanner.textContent = `正在將 ${storeItems.length} 件保留裝備存入倉庫…`;
          const dReply = await sendKachuaCommandWithRetry(roleId, {type: "storageDeposit", items: storeItems});
          if (!Array.isArray(dReply?.storage?.items)) {
            try { storage = await getStorage(); } catch {}
          }
        }
        if (storeItems.length < keep.length) {
          pushKachuaLog(`⚠ 倉庫空間不足，${keep.length - storeItems.length} 件保留裝備已留在背包。`, "is-lose");
        }
      }

      if (keep.length === 0) {
        pushKachuaLog(`#${kachuaStats.rolls} 本批 ${actualRolled} 件皆為常見裝（已${prefs.trashAction === "sell" ? "賣出" : prefs.trashAction === "discard" ? "丟棄" : "留背包"}）`, "is-push");
      }
      renderKachuaStats();

      if (prefs.stopOnTarget && hitTargets.length > 0) {
        const names = hitTargets.map(r => kachuaItemDisplayName(r.itemId)).join("、");
        stopReason = `★ 抽到目標裝備：${names}！已依設定停止。`;
        break;
      }

      if (actualRolled < qty && prefs.trashAction === "none") {
        stopReason = `本批僅換出 ${actualRolled}/${qty} 件（背包或負重已滿），已停止。`;
        break;
      }

      if (!kachuaCancelled && prefs.delayMs > 0) {
        await bjSleep(prefs.delayMs);
      }
    }

    if (!stopReason && kachuaCancelled) {
      stopReason = `已手動停止（本輪共換 ${sessionRolls} 次）。`;
    }
    const finalMsg = stopReason || "自動賭克魔島已完成。";
    if (kachuaStateBanner) kachuaStateBanner.textContent = finalMsg;
    if (sessionRolls === 0) pushKachuaLog(`ℹ ${finalMsg}`, "is-push");
    status(finalMsg, "kachua");
  } catch (error) {
    const msg = error?.message || String(error);
    if (kachuaStateBanner) kachuaStateBanner.textContent = `已中斷：${msg}`;
    pushKachuaLog(`⚠ 中斷：${msg}`, "is-lose");
    status(`自動賭克魔島中斷：${msg}`, "kachua");
  } finally {
    busy = false;
    kachuaCancelled = false;
    if (kachuaStop) {
      kachuaStop.disabled = true;
      kachuaStop.textContent = "本批後停止";
    }
    refresh.disabled = false;
    if (!needsRefresh) {
      mode.disabled = $("market-fields").disabled = false;
      if (bjFields) bjFields.disabled = false;
      if (bjStart) bjStart.disabled = false;
      updateMode(true);
      renderMailItems(true);
    }
    renderKachuaPanel(true);
  }
}

if (kachuaCategory) {
  kachuaCategory.onchange = () => {
    saveKachuaPrefs();
    renderKachuaTargetList();
    renderKachuaPanel();
  };
}
if (kachuaFields) {
  kachuaFields.oninput = event => {
    if (event.target === kachuaTargetQuery) {
      renderKachuaTargetList();
      return;
    }
    if (event.target?.closest?.("#kachua-target-list")) return;
    saveKachuaPrefs();
    renderKachuaPanel();
  };
  kachuaFields.onchange = event => {
    if (event.target === kachuaCategory || event.target === kachuaTargetQuery || event.target?.closest?.("#kachua-target-list")) return;
    saveKachuaPrefs();
    renderKachuaPanel();
    if (!busy && !needsRefresh && !storage && (kachuaUseStorage?.checked || kachuaKeepAction?.value === "storage")) {
      void loadGear(true, true);
    }
  };
}
if (kachuaTargetClear) {
  kachuaTargetClear.onclick = () => {
    const entries = getKachuaPoolEntries(kachuaCategory?.value || "weapon");
    for (const e of entries) kachuaKeepIds.delete(e.itemId);
    saveKachuaPrefs();
    renderKachuaTargetList();
  };
}
if (kachuaStart) kachuaStart.onclick = runKachuaAuto;
if (kachuaStop) {
  kachuaStop.onclick = () => {
    if (!busy) return;
    kachuaCancelled = true;
    kachuaStop.disabled = true;
    kachuaStop.textContent = "停止中…";
    status("已排程於本批處理完後停止…", "kachua");
  };
}
if (kachuaResetStats) {
  kachuaResetStats.onclick = () => {
    kachuaStats = {rolls: 0, kept: 0, zenyEarned: 0};
    kachuaLogs = [];
    renderKachuaStats();
  };
}
loadKachuaPrefs();
renderKachuaPanel();

// Initial saved tab is restored in initialize() after detectOwnerAccess() completes.

for (const tab of tabs) {
  tab.onclick = () => activateToolTab(tab);
  tab.onkeydown = event => {
    const vis = visibleTabs();
    const index = vis.indexOf(tab);
    if (index < 0) return;
    const next = {
      ArrowLeft: (index + vis.length - 1) % vis.length,
      ArrowRight: (index + 1) % vis.length,
      Home: 0,
      End: vis.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    activateToolTab(vis[next], true);
  };
}

all.onchange = () => {
  for (const row of equipmentItemRows()) {
    if (row.hidden) continue;
    if (all.checked && row.dataset.hasCards === "1") continue;
    const cb = equipmentRowCheckbox(row);
    if (cb) cb.checked = all.checked;
  }
  updatePlan();
};
selection.onchange = updatePlan;
query.oninput = applyEquipmentFilters;
locationFilter.onchange = () => { saveRefineUiPrefs(); applyEquipmentFilters(); };
refineOptions.ontoggle = saveRefineUiPrefs;
mode.onchange = () => updateMode(false);
refresh.onclick = () => initialize(true);
storageMaterials.onchange = storageWeapons.onchange = () => {
  saveRefineUiPrefs();
  updateRefineOptionsSummary();
  loadGear(true);
};
refineShopMetals.onchange = () => { saveRefineSupplyOptions(); updateRefineOptionsSummary(); updatePlan(); };
refineBuyMaterials.onchange = () => { saveRefineSupplyOptions(); updateRefineSupplyVisibility(); updatePlan(); };
for (const [, input] of refineMaxInputs) {
  input.oninput = () => { saveRefineSupplyOptions(); updateRefineOptionsSummary(); updatePlan(); };
}
loadRefineUiPrefs();
loadRefineSupplyOptions();
updateRefineSupplyVisibility();
target.onchange = () => renderEquipment(true);
autoEquip.onchange = () => { saveRefineUiPrefs(); updateRefineOptionsSummary(); renderEquipment(true); };
start.onclick = runBatch;
stop.onclick = () => { cancelled = true; stop.disabled = true; };

$("settings-export").onclick = async () => {
  const text = JSON.stringify(exportAllSettings(localStorage), null, 2);
  try {
    await navigator.clipboard.writeText(text);
    $("settings-status").textContent = "已複製設定 JSON 到剪貼簿，可貼到其他電腦匯入。";
  } catch {
    window.prompt("請複製以下設定 JSON：", text);
    $("settings-status").textContent = "已顯示設定 JSON 供複製。";
  }
};

$("settings-import").onclick = async () => {
  if (busy) return;
  const text = window.prompt("貼上從其他電腦複製的設定 JSON：");
  if (!text) return;
  try {
    const imported = importAllSettings(text, localStorage);
    loadTheme();
    loadKeepAwake();
    loadRefineUiPrefs();
    loadRefineSupplyOptions();
    updateRefineSupplyVisibility();
    loadMarketPrefs();
    loadMailPrefs();
    loadCasinoPrefs();
    loadKachuaPrefs();
    const savedTab = visibleTabs().find(tab => tab.id === imported.activeTab);
    if (savedTab) activateToolTab(savedTab);
    $("settings-status").textContent = "已匯入並套用所有設定。";
    if (catalog) await loadGear(true);
  } catch (error) {
    $("settings-status").textContent = error.message;
  }
};

function toolsVisible() {
  return !document.hidden && (!embedded || !window.frameElement?.closest("[hidden]"));
}

function scheduleSync(force = false) {
  if (isPreview || !toolsVisible()) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => void syncTools(force), 250);
}

async function syncTools(force = false) {
  if (isPreview || busy || loadingGear || checkingTools || refresh.disabled || !toolsVisible()) return;
  if (!force && !needsRefresh && Date.now() - lastChecked < 2000) return;
  checkingTools = true;
  const version = loadVersion;
  try {
    if (!catalog) { await initialize(true); return; }
    const tab = await findGameTab();
    if (version !== loadVersion || busy || !toolsVisible()) return;
    if (tab?.id == null || !isPlayableGameUrl(tab.url)) throw new Error("找不到遊戲分頁");
    tabId = tab.id;
    await loadGear(true, true);
  } catch {
    if (version !== loadVersion || busy) return;
    needsRefresh = true;
    casinoReady = false;
    mode.disabled = target.disabled = gear.disabled = start.disabled = mailGear.disabled =
      mailStart.disabled = $("market-fields").disabled = true;
    if (bjFields) bjFields.disabled = true;
    if (bjStart) bjStart.disabled = true;
    if (kachuaFields) kachuaFields.disabled = true;
    if (kachuaStart) kachuaStart.disabled = true;
    character.textContent = "等待遊戲分頁…";
    status("請開啟遊戲並進入角色，工具將自動同步。");
  } finally {
    checkingTools = false;
  }
}

mailItemsEl.addEventListener("focusout", () => {
  if (!deferredSync) return;
  deferredSync = false;
  scheduleSync(true);
});
window.addEventListener("focus", () => scheduleSync());
document.addEventListener("visibilitychange", () => scheduleSync(true));
if (!isPreview) {
  setInterval(() => void syncTools(), 15000);
  chrome.tabs?.onActivated?.addListener(() => scheduleSync(true));
}

function applyDynamicToolLabels() {
  const wsName = jobLabels?.whitesmith || "";
  const weaponOpt = mode?.querySelector?.('option[value="weapon"]');
  if (weaponOpt) weaponOpt.textContent = wsName ? `武器 · ${wsName}` : "武器 · 精練技能";
  const labelFallbacks = {
    984: "3/4級武器材料",
    985: "防具材料",
    1010: "一級金屬",
    1011: "二級金屬",
  };
  for (const [id, fallback] of Object.entries(labelFallbacks)) {
    const lblEl = $(`refine-label-${id}`);
    if (!lblEl) continue;
    const dyn = mailItems?.names?.[id] || "";
    lblEl.textContent = `${dyn || fallback}上限`;
  }
  updateRefineOptionsSummary();
  renderKachuaTargetList();
  renderKachuaPanel();
}

async function initialize(preserve = false) {
  refresh.disabled = true;
  document.body.classList.toggle("floating", floating);
  $("open-floating").hidden = floating || embedded;
  character.textContent = "讀取目前角色中…";
  try {
    await detectOwnerAccess();
    try {
      const savedTabId = localStorage.getItem(storageKeys.activeTab);
      const savedTab = visibleTabs().find(tab => tab.id === savedTabId);
      if (savedTab) activateToolTab(savedTab);
    } catch {}
    if (!isPreview) {
      if (!chrome.tabs?.query || !chrome.scripting?.executeScript) {
        throw new Error("擴充權限尚未載入，請在 chrome://extensions 重新載入。");
      }
      if (floating && !/^\d+$/.test(floatingTab)) throw new Error("浮動視窗找不到原本的遊戲分頁。");
      const tab = await findGameTab();
      if (!tab?.url || !isPlayableGameUrl(tab.url)) {
        throw new Error("找不到已開啟的 playpq.com 遊戲分頁，登入遊戲角色後會自動同步。");
      }
      tabId = tab.id;
    } else {
      tabId = 1;
    }
    renderKeepAwakeButton();
    if (!isPreview) syncKeepAwakeTimer(true);
    const catReply = await chrome.runtime.sendMessage({
      type: "ro-vault:get-catalogs",
      keys: ["toolsCatalog", "marketSlots", "marketTowns", "marketWeights", "mailItems", "jobLabels"],
    });
    if (!catReply?.ok || !catReply.catalogs?.toolsCatalog) {
      throw new Error(catReply?.error || "無法載入遊戲資料快取，請先開啟 playpq.com 後按更新。");
    }
    catalog = catReply.catalogs.toolsCatalog;
    marketSlots = catReply.catalogs.marketSlots || {};
    marketTowns = catReply.catalogs.marketTowns || {};
    marketWeights = catReply.catalogs.marketWeights || {};
    mailItems = catReply.catalogs.mailItems || {noTradeIds: [], nonStackableIds: [], categories: {}, names: {}};
    jobLabels = catReply.catalogs.jobLabels && typeof catReply.catalogs.jobLabels === "object" ? catReply.catalogs.jobLabels : {};
    applyDynamicToolLabels();
    setRefineSupplyDisabled(false);
    await loadGear(preserve);
  } catch (error) {
    character.textContent = "無法讀取目前角色";
    status(error.message);
  } finally {
    refresh.disabled = false;
  }
}

window.addEventListener("message", event => {
  const msg = event.data;
  if (event.source !== window.parent || event.origin !== location.origin || !msg || typeof msg !== "object") return;
  if (msg.type === "vault-tools:activate" && msg.tab) {
    const targetTab = visibleTabs().find(t => t.id === "tab-" + msg.tab);
    if (targetTab) activateToolTab(targetTab);
  } else if (msg.type === "vault-tools:refresh" && !busy) {
    scheduleSync(true);
  }
});

await initialize();
