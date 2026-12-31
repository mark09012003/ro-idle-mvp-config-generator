importScripts("logs-model.js", "logs-db.js", "catalog-cache.js", "lib.js");

const CATALOG_META_KEY = "pq_cat_meta_v1";
const CATALOG_SCHEMA_VERSION = 16;
const CATALOG_PACK_STATE_KEY = "pq_resource_pack_state_v1";
const CATALOG_SLICE_PREFIX = "pq_cat_slice_";
const CATALOG_CHECK_TTL_MS = 10 * 60 * 1000;
const CATALOG_SLICE_NAMES = [
  "roCatalog", "mapDrops", "monsterLabels", "monsterMeta", "monsterDetails", "skillLabels", "skillDetails", "skillTrees",
  "jobLabels", "homunLabels", "petCatalog", "itemSupplyMeta", "pharmacyCatalog", "craftCatalog", "worldMeta",
  "itemLabels", "itemDetails", "logEventLabels", "dropCatalog", "equipReq", "toolsCatalog",
  "mailItems", "marketSlots", "marketTowns", "marketWeights",
];
let catalogSyncInFlight = null;
let lastPackSyncTriggerAt = 0;

chrome.storage.local.get(CATALOG_SLICE_PREFIX + "jobLabels").then(raw => {
  const jl = raw?.[CATALOG_SLICE_PREFIX + "jobLabels"];
  if (jl && typeof jl === "object" && typeof AccountVault?.setJobLabels === "function") {
    AccountVault.setJobLabels(jl);
  }
}).catch(() => {});

async function readResourcePackFromOpenTabs(watchManifest = {}) {
  try {
    const tabs = await chrome.tabs.query({ url: "https://playpq.com/*" });
    for (const tab of tabs) {
      if (tab.id == null) continue;
      try {
        const res = await chrome.tabs.sendMessage(tab.id, {
          type: "ro-vault:read-resource-pack",
          watchManifest,
        });
        if (res?.ok && typeof res.packSig === "string" && Array.isArray(res.paths)) {
          const state = { packSig: res.packSig, paths: res.paths, updatedAt: Date.now() };
          await chrome.storage.local.set({ [CATALOG_PACK_STATE_KEY]: state }).catch(() => {});
          return state;
        }
      } catch {}
    }
  } catch {}
  try {
    const stored = await chrome.storage.local.get(CATALOG_PACK_STATE_KEY);
    const saved = stored?.[CATALOG_PACK_STATE_KEY];
    if (saved && typeof saved.packSig === "string" && Array.isArray(saved.paths)) {
      return saved;
    }
  } catch {}
  return { packSig: "none", paths: [], updatedAt: 0 };
}

async function readCatalogSlicesFromStorage(keys) {
  const validKeys = (Array.isArray(keys) && keys.length ? keys : CATALOG_SLICE_NAMES)
    .filter(k => CATALOG_SLICE_NAMES.includes(k));
  const storageKeys = validKeys.map(k => CATALOG_SLICE_PREFIX + k);
  if (validKeys.includes("dropCatalog") && !validKeys.includes("marketSlots")) {
    storageKeys.push(CATALOG_SLICE_PREFIX + "marketSlots");
  }
  const raw = await chrome.storage.local.get(storageKeys);
  const out = {};
  for (const k of validKeys) {
    out[k] = raw[CATALOG_SLICE_PREFIX + k];
  }
  if (out.dropCatalog?.items) {
    CatalogCache.restoreDropSlots(out.dropCatalog.items, raw[CATALOG_SLICE_PREFIX + "marketSlots"]);
  }
  return out;
}

async function syncRuntimeCatalogs(forceRefresh = false) {
  if (catalogSyncInFlight) return catalogSyncInFlight;
  catalogSyncInFlight = (async () => {
    const stored = await chrome.storage.local.get([CATALOG_META_KEY, CATALOG_PACK_STATE_KEY]);
    const prevMeta = stored?.[CATALOG_META_KEY] || null;
    const savedPackState = stored?.[CATALOG_PACK_STATE_KEY] || null;

    if (
      !forceRefresh &&
      prevMeta &&
      prevMeta.schemaVersion === CATALOG_SCHEMA_VERSION &&
      prevMeta.builtAt &&
      Date.now() - (prevMeta.checkedAt || 0) < CATALOG_CHECK_TTL_MS &&
      (!savedPackState || savedPackState.packSig === prevMeta.packSig)
    ) {
      return prevMeta;
    }

    try {
      const htmlRes = await fetch("https://playpq.com/", { cache: "no-store" });
      if (!htmlRes.ok) throw new Error("無法連線至 playpq.com");
      const indexHtml = await htmlRes.text();
      const firstPass = CatalogCache.extractAssetFilenamesFromIndex(indexHtml, "");
      if (!firstPass.indexFile) throw new Error("找不到前端主程式入口");

      const indexRes = await fetch(`https://playpq.com/assets/${firstPass.indexFile}`, { cache: "default" });
      if (!indexRes.ok) throw new Error("無法讀取前端索引檔");
      const indexSrc = await indexRes.text();
      const assets = CatalogCache.extractAssetFilenamesFromIndex(indexHtml, indexSrc);
      if (!assets.packFile) throw new Error("找不到遊戲資料包");
      const watchManifest = CatalogCache.parseWatchManifestFromIndex(indexSrc);

      const packState = await readResourcePackFromOpenTabs(watchManifest);
      const assetKey = [CATALOG_SCHEMA_VERSION, assets.packFile, assets.petFile, assets.gameplayFile, packState.packSig].join("|");

      if (!forceRefresh && prevMeta?.schemaVersion === CATALOG_SCHEMA_VERSION && prevMeta?.assetKey === assetKey && prevMeta.builtAt) {
        const refreshedMeta = { ...prevMeta, checkedAt: Date.now(), watchManifest };
        await chrome.storage.local.set({ [CATALOG_META_KEY]: refreshedMeta });
        return refreshedMeta;
      }

      const [packText, petText, gameplayText] = await Promise.all([
        fetch(`https://playpq.com/assets/${assets.packFile}`, { cache: "default" }).then(r => {
          if (!r.ok) throw new Error("無法讀取遊戲資料包");
          return r.text();
        }),
        assets.petFile
          ? fetch(`https://playpq.com/assets/${assets.petFile}`, { cache: "default" }).then(r => r.ok ? r.text() : "").catch(() => "")
          : Promise.resolve(""),
        assets.gameplayFile
          ? fetch(`https://playpq.com/assets/${assets.gameplayFile}`, { cache: "default" }).then(r => r.ok ? r.text() : "").catch(() => "")
          : Promise.resolve(""),
      ]);

      const parsedPack = CatalogCache.parsePackAsset(packText);
      const petLabels = CatalogCache.parsePetStatusAndBuffLabels(petText);
      const regionRules = CatalogCache.parseRegionRulesFromGameplay(gameplayText);
      const stageDefs = CatalogCache.parseContentStagesFromGameplay(gameplayText);
      const defaultSwitches = CatalogCache.parseWorldSwitchesFromGameplay(gameplayText);
      const universalShopItemIds = CatalogCache.parseUniversalShopItemIdsFromGameplay(gameplayText);
      const unlockedPaths = new Set(packState.paths || []);
      const built = CatalogCache.buildAllCatalogs(parsedPack, petLabels, unlockedPaths, regionRules, stageDefs, defaultSwitches, universalShopItemIds);
      if (built.jobLabels && typeof AccountVault?.setJobLabels === "function") {
        AccountVault.setJobLabels(built.jobLabels);
      }

      const nextMeta = {
        schemaVersion: CATALOG_SCHEMA_VERSION,
        assetKey,
        packFile: assets.packFile,
        petFile: assets.petFile,
        gameplayFile: assets.gameplayFile,
        watchManifest,
        packSig: packState.packSig,
        checkedAt: Date.now(),
        builtAt: Date.now(),
        stats: built.meta,
      };
      const toStore = { [CATALOG_META_KEY]: nextMeta };
      for (const k of CATALOG_SLICE_NAMES) {
        toStore[CATALOG_SLICE_PREFIX + k] = built[k];
      }
      await chrome.storage.local.set(toStore);
      return nextMeta;
    } catch (error) {
      if (prevMeta?.builtAt) return prevMeta;
      throw error;
    }
  })().finally(() => {
    catalogSyncInFlight = null;
  });
  return catalogSyncInFlight;
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (message?.type === "ro-vault:get-catalogs") {
    const keys = Array.isArray(message.keys) ? message.keys : CATALOG_SLICE_NAMES;
    syncRuntimeCatalogs(message.forceRefresh === true)
      .then(async meta => {
        const catalogs = await readCatalogSlicesFromStorage(keys);
        reply({ ok: true, catalogs, meta });
      })
      .catch(error => reply({ ok: false, error: error?.message || String(error) }));
    return true;
  }
  if (message?.type === "ro-vault:request-pack-sync") {
    const now = Date.now();
    if (now - lastPackSyncTriggerAt < 5000) {
      reply({ ok: true, skipped: true });
      return;
    }
    lastPackSyncTriggerAt = now;
    syncRuntimeCatalogs(true)
      .then(meta => reply({ ok: true, meta }))
      .catch(() => reply({ ok: false }));
    return true;
  }
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  chrome.alarms.create("refresh-live", { periodInMinutes: 5 });
  void syncRuntimeCatalogs(true).catch(() => {});
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create("refresh-live", { periodInMinutes: 5 });
  void syncRuntimeCatalogs(true).catch(() => {});
});

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type !== "ro-vault:open-item" || sender.id !== chrome.runtime.id) return;
  const windowId = sender.tab?.windowId;
  if (!Number.isInteger(windowId) || !sender.url?.startsWith("https://playpq.com/") ||
      !Number.isSafeInteger(message.itemId) || message.itemId <= 0 || !message.charName) {
    reply({ok: false, error: "無法確認角色或物品"});
    return;
  }
  // Open synchronously within the click gesture. Session storage also covers cold panel startup.
  chrome.sidePanel.open({windowId}).then(() => chrome.storage.session.set({
    ["open-item:" + windowId]: {
      charName: message.charName, charId: message.charId, itemId: message.itemId, at: Date.now(),
    },
  })).then(() => reply({ok: true})).catch(() => reply({ok: false, error: "無法開啟側邊欄，請更新 Chrome 後重試"}));
  return true;
});
chrome.alarms.create("refresh-live", { periodInMinutes: 5 });

function readPageSnapshot() {
  const localStorageData = {};
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (key) localStorageData[key] = localStorage.getItem(key);
  }
  const sessionStorageData = {};
  try {
    for (let index = 0; index < sessionStorage.length; index += 1) {
      const key = sessionStorage.key(index);
      if (!key || key.startsWith("ro-ext:")) continue;
      sessionStorageData[key] = sessionStorage.getItem(key);
    }
  } catch (error) {}
  return fetch("/api/auth/me", { credentials: "same-origin" }).then(async (meResponse) => {
    const status = meResponse.status;
    const me = meResponse.ok ? await meResponse.json() : null;
    if (!meResponse.ok) return { localStorageData, me, status };
    const characterResponse = await fetch("/api/characters", { credentials: "same-origin" });
    const characters = characterResponse.ok ? await characterResponse.json() : null;
    let altCharacters = [];
    const primary = characters && Array.isArray(characters.characters) ? characters.characters : [];
    const seed = primary.find((character) => character && character.id != null);
    if (seed) {
      try {
        const partyResponse = await fetch(`/api/characters/${seed.id}/party`, { credentials: "same-origin" });
        if (partyResponse.ok) {
          const party = await partyResponse.json();
          if (party && Array.isArray(party.own)) altCharacters = party.own;
        }
      } catch (error) {
        altCharacters = [];
      }
    }
    const readActiveName = () => {
      if (document.querySelector('ul[aria-label="角色列表"]')) return "";
      for (const cap of document.querySelectorAll(".xp-title .caption")) {
        const t = cap?.textContent?.trim() || "";
        const m = t.match(/^.+? - \[([^\]]+)\]\s+.+?\s+Lv\.\d+\s*\/\s*Job\s+\d+$/) || t.match(/^P文字冒險Q - \[([^\]]+)\]/);
        if (m && m[1]) return m[1].trim().slice(0, 24);
      }
      const avatar = document.querySelector(".ui2-avatar [aria-label]");
      const am = (avatar?.getAttribute("aria-label") || "").trim().match(/^(.+?)\s*的形象$/);
      if (am && am[1]) return am[1].trim().slice(0, 24);
      const narrow = document.querySelector('.ui2-mstatus button[aria-label="打開完整狀態"] b');
      if (narrow) {
        let out = "";
        for (const n of narrow.childNodes) if (n.nodeType === 3) out += n.nodeValue || "";
        if (out.trim()) return out.trim().slice(0, 24);
      }
      const casinoSub = document.querySelector(".cz-brand-sub")?.textContent?.trim();
      if (casinoSub) return casinoSub.slice(0, 24);
      return "";
    };
    return {
      localStorageData,
      sessionStorageData,
      me,
      characters,
      altCharacters,
      charactersKnown: Boolean(characters && Array.isArray(characters.characters)),

      activeCharacterName: readActiveName(),
      status,
    };
  }).catch(() => ({ localStorageData, status: 0 }));
}

async function refreshSavedLogin() {
  if (await AccountVault.switchLocked()) return;
  const site = AccountVault.SITE;
  const tabs = await chrome.tabs.query({ url: `${site}*` });
  if (!tabs.length) return;
  const activeTabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = activeTabs.find((item) => item.url && item.url.startsWith(site)) || tabs[0];
  if (!tab || tab.incognito || tab.id == null) return;
  let snapshot;
  try {
    const [injected] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readPageSnapshot });
    snapshot = injected && injected.result;
  } catch (error) {
    return;
  }
  if (!snapshot || snapshot.status !== 200) return;
  const charactersKnown = snapshot.charactersKnown === true;

  const characters = charactersKnown
    ? AccountVault.pickCharacters(AccountVault.combineCharacters(snapshot.characters, snapshot.altCharacters))
    : null;
  if (!charactersKnown) return;
  const provider = AccountVault.pickProvider(snapshot.me) || "discord";
  const google = AccountVault.isGoogleAccount({provider});
  const store = (await chrome.cookies.getAllCookieStores()).find(s => s.tabIds.includes(tab.id));
  if (!store) return;
  const cookies = google ? [] : AccountVault.durableCookies((await AccountVault.listSiteCookies()).filter(c => c.storeId === store.id));
  const fingerprint = google ? "" : await AccountVault.fingerprintCookies(cookies);
  const accountId = AccountVault.pickAccountId(snapshot.me);
  const stored = await chrome.storage.local.get({ profiles: [] });
  const profiles = Array.isArray(stored.profiles) ? stored.profiles : [];
  const account = (google ? AccountVault.pickGoogleAccount(snapshot.me) : AccountVault.pickAccount(snapshot.me)) || (google ? "Google 帳號" : "");
  const match = AccountVault.findLoginProfile(profiles, {
    fingerprint,
    accountId,
    provider,
    account,
    characters: characters || [],
  });
  const index = match ? profiles.indexOf(match) : -1;
  if (index < 0) return;
  const current = profiles[index];
  if (AccountVault.isGoogleAccount(current)) {
    const updated = AccountVault.updateGoogleCharacters(current, {accountId, characters, charactersKnown});
    if (updated === current || await AccountVault.switchLocked()) return;
    profiles[index] = updated;
    await chrome.storage.local.set({profiles});
    return;
  }
  if (current.accountId != null && accountId != null && String(current.accountId) !== String(accountId)) return;
  const nextCharacters = charactersKnown ? characters : (current.characters || []);
  const chosen = nextCharacters.find((character) => character && character.running) || nextCharacters[0];
  const nextAccount = current.account || account || "";
  const keptName = typeof current.name === "string" && !current.name.startsWith("編號") ? current.name : "";
  const nextProvider = provider || current.provider || "";
  const name = nextAccount || keptName || current.name || (nextProvider === "google" ? "Google 帳號" : "");
  const jobLabel = (chosen && (AccountVault.jobName(chosen.job) || chosen.jobLabel)) || current.jobLabel || "";
  const localStorageData = AccountVault.keepAccountStorage(current.localStorageData, snapshot.localStorageData, nextCharacters);
  const sessionStorageData = snapshot.sessionStorageData || current.sessionStorageData || {};
  const nextFingerprint = fingerprint || current.fingerprint;
  const nextCookies = cookies.length ? cookies : current.cookies;
  if (JSON.stringify(current.characters || []) === JSON.stringify(nextCharacters)
    && current.name === name
    && (current.account || "") === nextAccount
    && (current.provider || "") === nextProvider
    && (current.jobLabel || "") === jobLabel
    && current.fingerprint === nextFingerprint
    && JSON.stringify(current.cookies || []) === JSON.stringify(nextCookies || [])
    && JSON.stringify(current.localStorageData || {}) === JSON.stringify(localStorageData)
    && JSON.stringify(current.sessionStorageData || {}) === JSON.stringify(sessionStorageData)) return;
  if (await AccountVault.switchLocked()) return;
  profiles[index] = {
    ...current,
    name,
    account: nextAccount || current.account || null,
    provider: nextProvider,
    jobLabel,
    characters: nextCharacters,
    localStorageData,
    sessionStorageData,
    cookies: nextCookies,
    fingerprint: nextFingerprint,
    accountId: accountId != null ? accountId : current.accountId,
    updatedAt: Date.now(),
  };
  await chrome.storage.local.set({ profiles });
}

const liveRefreshIntervalMs = 5 * 60 * 1000;
const liveRefreshStampKey = "last-live-refresh-at";
let liveRefreshWork;
async function refreshSavedLoginIfDue() {
  if (liveRefreshWork) return liveRefreshWork;
  liveRefreshWork = (async () => {
    const stored = await chrome.storage.session.get({[liveRefreshStampKey]: 0});
    const now = Date.now();
    if (now - stored[liveRefreshStampKey] < liveRefreshIntervalMs) return;
    await chrome.storage.session.set({[liveRefreshStampKey]: now});
    await refreshSavedLogin();
  })().finally(() => {liveRefreshWork = null;});
  return liveRefreshWork;
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "refresh-live") refreshSavedLoginIfDue().catch(() => {});
});

refreshSavedLoginIfDue().catch(() => {});

const logViewerPorts = new Map();
let logViewerPreparedUntil = 0;
let logViewerPresence = false;
let logViewerPrepareTimer;

function logViewerShouldKeepGameVisible() {
  return Date.now() < logViewerPreparedUntil || [...logViewerPorts.values()].some(Boolean);
}

async function publishLogViewerPresence(force = false) {
  const enabled = logViewerShouldKeepGameVisible();
  if (!force && enabled === logViewerPresence) return;
  logViewerPresence = enabled;
  const tabs = await chrome.tabs.query({url: AccountVault.SITE + "*"});
  await Promise.all(tabs.filter(tab => tab.id != null).map(tab =>
    chrome.tabs.sendMessage(tab.id, {type: "ro-vault:background-presence", enabled}).catch(() => {})
  ));
}

function notifyLogViewerOpenState(open) {
  chrome.tabs.query({url: AccountVault.SITE + "*"}).then(tabs => {
    for (const tab of tabs) {
      if (tab.id != null) {
        chrome.tabs.sendMessage(tab.id, {type: "ro-vault:log-viewer-state", open}).catch(() => {});
      }
    }
  }).catch(() => {});
}

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== "ro-vault-log-viewer" || port.sender?.id !== chrome.runtime.id) return;
  const wasEmpty = logViewerPorts.size === 0;
  logViewerPorts.set(port, false);
  if (wasEmpty) notifyLogViewerOpenState(true);
  port.onMessage.addListener(message => {
    if (message?.type !== "visibility") return;
    logViewerPorts.set(port, message.visible === true);
    publishLogViewerPresence().catch(() => {});
  });
  port.onDisconnect.addListener(() => {
    logViewerPorts.delete(port);
    if (logViewerPorts.size === 0) notifyLogViewerOpenState(false);
    publishLogViewerPresence().catch(() => {});
  });
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (message?.type === "ro-vault:background-presence-status") {
    reply({enabled: logViewerShouldKeepGameVisible()});
    return;
  }
  if (message?.type !== "ro-vault:prepare-log-viewer") return;
  logViewerPreparedUntil = Date.now() + 5000;
  clearTimeout(logViewerPrepareTimer);
  logViewerPrepareTimer = setTimeout(() => publishLogViewerPresence().catch(() => {}), 5100);
  publishLogViewerPresence().then(() => reply({ok: true}), error => reply({ok: false, error: error.message}));
  return true;
});


const activityAlarm = "random-pointer-activity";
const backgroundPresenceEnabled = false;

async function schedulePointerActivity() {
  if (!backgroundPresenceEnabled) {
    await chrome.alarms.clear(activityAlarm);
    return;
  }
  const { pointerActivityEnabled = true } = await chrome.storage.local.get("pointerActivityEnabled");
  if (!pointerActivityEnabled) {
    await chrome.alarms.clear(activityAlarm);
    return;
  }
  await chrome.alarms.create(activityAlarm, { delayInMinutes: 0.5 + Math.random() * 0.5 });
}

async function dispatchPointerActivity() {
  if (!backgroundPresenceEnabled) return;
  const { pointerActivityEnabled = true } = await chrome.storage.local.get("pointerActivityEnabled");
  if (!pointerActivityEnabled) return;
  if (await AccountVault.switchLocked()) return;
  const tabs = await chrome.tabs.query({ url: AccountVault.SITE + "*" });
  await Promise.all(tabs.filter(tab => tab.id != null && tab.status === "complete").map(async tab => {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: "MAIN",
        func: () => {
          if (document.querySelector('input[type="password"]')) return;
          const x = 1 + Math.floor(Math.random() * Math.max(1, innerWidth - 2));
          const y = 1 + Math.floor(Math.random() * Math.max(1, innerHeight - 2));
          window.dispatchEvent(new PointerEvent("pointermove", {
            bubbles: true,
            pointerType: "mouse",
            pointerId: 1,
            isPrimary: true,
            buttons: 0,
            clientX: x,
            clientY: y,
            screenX: window.screenX + x,
            screenY: window.screenY + y
          }));
        }
      });
    } catch (error) {
      // A closing or navigating tab can be retried at the next interval.
    }
  }));
}

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name !== activityAlarm) return;
  dispatchPointerActivity().finally(schedulePointerActivity).catch(() => {});
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.pointerActivityEnabled) schedulePointerActivity().catch(() => {});
});

chrome.runtime.onInstalled.addListener(() => schedulePointerActivity().catch(() => {}));
chrome.runtime.onStartup.addListener(() => schedulePointerActivity().catch(() => {}));
chrome.alarms.get(activityAlarm).then(alarm => {
  if (!backgroundPresenceEnabled || !alarm || alarm.scheduledTime - Date.now() > 60000) return schedulePointerActivity();
}).catch(() => {});

let cachedProfileCharIndex = null;

function buildProfileCharIndex(profiles) {
  const byId = new Map();
  const byName = new Map();
  for (const profile of (Array.isArray(profiles) ? profiles : [])) {
    const account = profile?.account || "";
    for (const character of (profile?.characters || [])) {
      if (!character) continue;
      const entry = {
        id: character.id != null ? String(character.id) : "",
        name: character.name || "",
        account,
      };
      if (entry.id) {
        if (!byId.has(entry.id)) byId.set(entry.id, []);
        byId.get(entry.id).push(entry);
      }
      if (entry.name) {
        if (!byName.has(entry.name)) byName.set(entry.name, []);
        byName.get(entry.name).push(entry);
      }
    }
  }
  return { byId, byName };
}

async function getProfileCharIndex() {
  if (cachedProfileCharIndex) return cachedProfileCharIndex;
  const stored = await chrome.storage.local.get({profiles: []});
  cachedProfileCharIndex = buildProfileCharIndex(stored.profiles);
  return cachedProfileCharIndex;
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.profiles) cachedProfileCharIndex = null;
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type !== "ro-vault:save-logs") return;
  if (!sender.tab || !sender.url?.startsWith(AccountVault.SITE) || !Array.isArray(message.rows) || message.rows.length > 100) return;
  const rows = message.rows.filter(row => row && typeof row.id === "string" && row.id.length < 300 && typeof row.text === "string" && row.text.length <= 2000000 && Number.isFinite(row.receivedAt));
  getProfileCharIndex().then(index => {
    for (const row of rows) {
      const matches = row.characterId
        ? (index.byId.get(String(row.characterId)) || [])
        : (row.character ? (index.byName.get(row.character) || []) : []);
      if (matches.length === 1) {
        row.characterId = matches[0].id;
        row.character = matches[0].name;
        row.account = matches[0].account || row.account || "";
      }
    }
    return VaultLogs.save(rows);
  }).then(saved => reply({ok: true, saved, viewerOpen: logViewerPorts.size > 0})).catch(error => reply({ok: false, error: error.message}));
  return true;
});


async function activateBattleLogCapture(tabId) {
  const target = {tabId};
  await chrome.scripting.executeScript({target, files: ["logs-model.js", "logs-capture.js"]});
  await chrome.scripting.executeScript({target, files: ["logs-stream.js"], world: "MAIN"});
}

async function battleLogStatus() {
  const tabs = await chrome.tabs.query({url: AccountVault.SITE + "*"});
  const captures = await Promise.all(tabs.filter(tab => tab.id != null).map(async tab => {
    try {
      let status;
      try {status = await chrome.tabs.sendMessage(tab.id, {type: "ro-vault:capture-status"});} catch {}
      if (status?.recorderVersion !== "1.12.1") await activateBattleLogCapture(tab.id);
      const result = await chrome.tabs.sendMessage(tab.id, {type: "ro-vault:capture-status"});
      return {tabId: tab.id, ...result};
    } catch (error) {return {tabId: tab.id, error: error.message};}
  }));
  return {captures, recorderVersion: "1.12.1"};
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type !== "ro-vault:log-status" || sender.id !== chrome.runtime.id) return;
  battleLogStatus().then(status => reply({ok: true, ...status})).catch(error => reply({ok: false, error: error.message}));
  return true;
});

chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.status === "complete" && tab.url?.startsWith(AccountVault.SITE)) activateBattleLogCapture(tabId).catch(() => {});
});

chrome.tabs.query({url: AccountVault.SITE + "*"}).then(tabs =>
  Promise.all(tabs.filter(tab => tab.id != null && tab.status === "complete").map(tab => activateBattleLogCapture(tab.id).catch(() => {})))
).catch(() => {});


async function currentGameCharacter(message, sender) {
  const windowId = sender.tab?.windowId ?? message.windowId;
  if (!Number.isInteger(windowId)) return null;
  const tabs = await chrome.tabs.query({windowId, url: AccountVault.SITE + "*"});
  const games = tabs.filter(tab => tab.id != null && !new URL(tab.url).pathname.startsWith("/info"));
  const key = "last-game-tab:" + windowId;
  const remembered = await chrome.storage.session.get(key);
  const tab = games.find(tab => tab.id === remembered[key]) || games.find(tab => tab.active) || games.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0))[0];
  if (!tab) return null;
  const [injected] = await chrome.scripting.executeScript({
    target: {tabId: tab.id},
    func: () => {
      if (document.querySelector('ul[aria-label="角色列表"]')) return null;
      for (const cap of document.querySelectorAll(".xp-title .caption")) {
        const t = cap?.textContent?.trim() || "";
        const m = t.match(/^.+? - \[([^\]]+)\]\s+.+?\s+Lv\.\d+\s*\/\s*Job\s+\d+$/) || t.match(/^P文字冒險Q - \[([^\]]+)\]/);
        if (m && m[1]) return m[1].trim();
      }
      const avatar = document.querySelector(".ui2-avatar [aria-label]");
      const am = (avatar?.getAttribute("aria-label") || "").trim().match(/^(.+?)\s*的形象$/);
      if (am && am[1]) return am[1].trim();
      const narrow = document.querySelector('.ui2-mstatus button[aria-label="打開完整狀態"] b');
      if (narrow) {
        let out = "";
        for (const n of narrow.childNodes) if (n.nodeType === 3) out += n.nodeValue || "";
        if (out.trim()) return out.trim();
      }
      const casinoSub = document.querySelector(".cz-brand-sub")?.textContent?.trim();
      return casinoSub || null;
    }
  });
  const character = injected?.result;
  if (!character) return null;
  const stored = await chrome.storage.local.get({profiles: []});
  const matches = stored.profiles.flatMap(profile => (profile.characters || []).map(item => ({item, profile}))).filter(match => match.item.name === character);
  if (matches.length === 1) return {key: "id:" + matches[0].item.id, character, tabId: tab.id};
  const catalog = await VaultLogs.characters();
  const known = catalog.filter(item => item.character === character);
  return known.length === 1 ? {key: known[0].key, character, tabId: tab.id} : null;
}

chrome.tabs.onActivated.addListener(async info => {
  try {
    const tab = await chrome.tabs.get(info.tabId);
    if (tab.url?.startsWith(AccountVault.SITE) && !new URL(tab.url).pathname.startsWith("/info")) {
      await chrome.storage.session.set({["last-game-tab:" + info.windowId]: info.tabId});
    }
  } catch (error) {}
});
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type !== "ro-vault:current-character" || sender.id !== chrome.runtime.id) return;
  currentGameCharacter(message, sender).then(character => reply({ok: true, character}))
    .catch(error => reply({ok: false, error: error.message}));
  return true;
});

async function currentMvpStatus(message, sender) {
  const character = await currentGameCharacter(message, sender);
  if (!character || character.key !== message.characterKey || !/^id:[a-z0-9_-]{1,100}$/i.test(character.key)) return null;
  const [injected] = await chrome.scripting.executeScript({
    target: {tabId: character.tabId},
    args: [character.key.slice(3), character.character],
    func: async (id, name) => {
      const caption = document.querySelector(".xp-title .caption")?.textContent || "";
      if (caption.match(/^P文字冒險Q - \[([^\]]+)\]/)?.[1].trim() !== name) return null;
      const response = await fetch("/api/characters/" + encodeURIComponent(id) + "?deferCatchup=1", {
        credentials: "same-origin",
        signal: AbortSignal.timeout(7000),
      });
      if (!response.ok) return null;
      const {snapshot} = await response.json();
      if (!snapshot || typeof snapshot.mapId !== "string") return null;
      const config = snapshot.config ?? {};
      return {
        mapId: snapshot.mapId,
        target: snapshot.target ? {name: snapshot.target.name, id: snapshot.target.monsterId} : null,
        whitelist: Array.isArray(config.targets?.whitelist) ? config.targets.whitelist : [],
        priority: (Array.isArray(config.monsterRules) ? config.monsterRules : [])
          .filter(rule => rule.action === "priority" && rule.escape !== "sight").map(rule => rule.monsterId),
        lastKills: (Array.isArray(snapshot.mvpLastKill) ? snapshot.mvpLastKill : [])
          .filter(record => !record.noMvp)
          .map(record => ({name: record.name, by: record.by, at: record.at})),
      };
    },
  });
  return injected?.result ?? null;
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message?.type !== "ro-vault:mvp-status" || sender.id !== chrome.runtime.id) return;
  currentMvpStatus(message, sender).then(state => reply({ok: true, state}))
    .catch(() => reply({ok: false}));
  return true;
});
