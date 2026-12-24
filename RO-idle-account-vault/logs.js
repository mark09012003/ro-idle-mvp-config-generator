
const LOG_PREFS_KEY = "ro-vault-log-viewer-prefs-v1";
const RECORDER_VERSION = "1.12.1";
const rowsEl = document.querySelector("#rows");
const statusEl = document.querySelector("#status");
const moreEl = document.querySelector("#more");
const searchEl = document.querySelector("#search");
const searchClearEl = document.querySelector("#search-clear");
const kindEl = document.querySelector("#kind");
const timeRangeEl = document.querySelector("#time-range");
const sessionSummaryEl = document.querySelector("#session-summary");
const mvpFilterQueryEl = document.querySelector("#mvp-filter-query");
const mvpFilterResultEl = document.querySelector("#mvp-filter-result");
const mvpArchiveStatsEl = document.querySelector("#mvp-archive-stats");
const scrollEl = document.querySelector("#log-scroll");
const autoScrollEl = document.querySelector("#auto-scroll");
const fontSizeEl = document.querySelector("#font-size");
let displayedRows = [];
let selectedCharacterKey = "";
const characterEl = document.querySelector("#log-character");
const recordingEl = document.querySelector("#record-character");
const deleteCharacterEl = document.querySelector("#delete-character-logs");
let characterCatalog = [];
let catalogRevision = "";
let lastCatalogRefresh = 0;

function loadViewerPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(LOG_PREFS_KEY) || "null");
    if (!raw || typeof raw !== "object") return;
    if (["13", "14", "16", "18"].includes(String(raw.fontSize))) {
      fontSizeEl.value = String(raw.fontSize);
      document.documentElement.style.setProperty("--log-font-size", raw.fontSize + "px");
    }
    if (typeof raw.linePlayback === "boolean") document.querySelector("#line-playback").checked = raw.linePlayback;
    if (["50", "120", "250"].includes(String(raw.playbackSpeed))) document.querySelector("#playback-speed").value = String(raw.playbackSpeed);
    if (["遊戲文字", "事件 JSON", ""].includes(raw.kind)) kindEl.value = raw.kind;
    if (typeof raw.autoScroll === "boolean") autoScrollEl.checked = raw.autoScroll;
    if (["0", "900000", "3600000", "today", "86400000"].includes(String(raw.timeRange))) timeRangeEl.value = String(raw.timeRange);
  } catch {}
}

function saveViewerPrefs() {
  try {
    localStorage.setItem(LOG_PREFS_KEY, JSON.stringify({
      fontSize: fontSizeEl.value,
      linePlayback: document.querySelector("#line-playback").checked,
      playbackSpeed: document.querySelector("#playback-speed").value,
      kind: kindEl.value,
      autoScroll: autoScrollEl.checked,
      timeRange: timeRangeEl.value,
    }));
  } catch {}
}

function setHighlightedText(container, text, query) {
  const source = String(text || "");
  const term = (query || "").trim();
  if (!term) {
    container.textContent = source;
    return;
  }
  const lower = source.toLocaleLowerCase();
  const needle = term.toLocaleLowerCase();
  const frag = document.createDocumentFragment();
  let pos = 0;
  let idx = lower.indexOf(needle, pos);
  while (idx !== -1) {
    if (idx > pos) frag.append(document.createTextNode(source.slice(pos, idx)));
    const mark = document.createElement("mark");
    mark.className = "log-highlight";
    mark.textContent = source.slice(idx, idx + needle.length);
    frag.append(mark);
    pos = idx + needle.length;
    idx = lower.indexOf(needle, pos);
  }
  if (pos < source.length) frag.append(document.createTextNode(source.slice(pos)));
  container.replaceChildren(frag);
}

function timeRangeLowerBound() {
  const val = timeRangeEl.value;
  if (!val || val === "0") return 0;
  if (val === "today") {
    const todayStr = CombatLogs.dayKey(Date.now());
    const parsed = Date.parse(todayStr + "T00:00:00+08:00");
    return Number.isFinite(parsed) ? parsed : 0;
  }
  const ms = Number(val);
  return Number.isFinite(ms) && ms > 0 ? Math.max(0, Date.now() - ms) : 0;
}

loadViewerPrefs();

let logViewerPort;
let logViewerClosing = false;
function connectLogViewerPresence() {
  if (logViewerClosing) return;
  logViewerPort = chrome.runtime.connect({name: "ro-vault-log-viewer"});
  const publish = () => {
    try {logViewerPort.postMessage({type: "visibility", visible: document.visibilityState === "visible"});} catch {}
  };
  logViewerPort.onDisconnect.addListener(() => {
    logViewerPort = null;
    if (!logViewerClosing) setTimeout(connectLogViewerPresence, 500);
  });
  publish();
}
connectLogViewerPresence();
document.addEventListener("visibilitychange", () => {
  try {logViewerPort?.postMessage({type: "visibility", visible: document.visibilityState === "visible"});} catch {}
});
window.addEventListener("pagehide", () => {
  logViewerClosing = true;
  try {logViewerPort?.disconnect();} catch {}
});

function characterOptionText(character) {
  return (character.character || "舊紀錄（角色無法辨識）") +
    (character.account ? " · " + character.account : "") +
    (!character.hasLogs ? " · 尚無紀錄" : "") +
    (character.mvpArchive?.backfilled ? " · 補存 " + character.mvpArchive.backfilled + " 場" : "");
}

async function refreshCharacterCatalog(register = true) {
  lastCatalogRefresh = Date.now();
  if (register) {
    const stored = await chrome.storage.local.get({profiles: []});
    const characters = stored.profiles.flatMap(profile => (profile.characters || []).map(character => ({
      characterId: String(character.id), character: character.name, account: profile.account || profile.name || "",
    }))).filter(character => character.characterId !== "null" && character.characterId !== "undefined");
    await VaultLogs.registerCharacters(characters);
  }
  characterCatalog = await VaultLogs.charactersWithLogStatus();
  const available = characterCatalog.filter(character => character.key !== "unknown" || character.hasLogs);
  const revision = JSON.stringify(available.map(character => [character.key, characterOptionText(character)]));
  if (revision !== catalogRevision) {
    catalogRevision = revision;
    const options = available.map(character => new Option(characterOptionText(character), character.key));
    characterEl.replaceChildren(...(options.length ? options : [new Option("尚無保存紀錄", "")]));
  }
  characterEl.disabled = !available.length;
  if (!available.some(character => character.key === selectedCharacterKey)) selectedCharacterKey = available[0]?.key || "";
  characterEl.value = selectedCharacterKey;
  const selected = characterCatalog.find(character => character.key === selectedCharacterKey);
  recordingEl.checked = selected?.enabled === true;
  recordingEl.disabled = !selected || selected.key === "unknown";
  deleteCharacterEl.disabled = !selected;
}
let currentCharacterSelectionBusy = false;
async function selectCurrentLogCharacter(reloadView) {
  if (currentCharacterSelectionBusy) return;
  currentCharacterSelectionBusy = true;
  try {
    const tab = await chrome.tabs.getCurrent();
    const response = await chrome.runtime.sendMessage({type: "ro-vault:current-character", windowId: tab?.windowId});
    if (!response?.ok || !response.character) return;
    const current = response.character;
    if (!characterCatalog.some(character => character.key === current.key)) await refreshCharacterCatalog();
    const selected = characterCatalog.find(character => character.key === current.key);
    if (!selected || selectedCharacterKey === selected.key) return;
    selectedCharacterKey = selected.key;
    characterEl.value = selected.key;
    recordingEl.checked = selected.enabled;
    recordingEl.disabled = selected.key === "unknown";
    selectedMvpBattleId = "";
    revealedLogIds.clear();
    clearActiveMvpDetail();
    if (reloadView) {await load(true);await refreshCaptureStatus();}
  } catch (error) {
    statusEl.textContent = "目前角色辨識失敗：" + error.message;
  } finally {currentCharacterSelectionBusy = false;}
}
document.addEventListener("visibilitychange", async () => {
  if (document.visibilityState !== "visible") return;
  await characterSettingsReady;
  await selectCurrentLogCharacter(true);
  refreshLiveMvp(true);
});
window.addEventListener("focus", async () => {
  await characterSettingsReady;
  await selectCurrentLogCharacter(true);
});

const characterSettingsReady = (async () => {
  await refreshCharacterCatalog();
  await selectCurrentLogCharacter(false);
})().catch(error => {statusEl.textContent = error.message;});
characterEl.onchange = () => {
  selectedCharacterKey = characterEl.value;
  recordingEl.disabled = !selectedCharacterKey || selectedCharacterKey === "unknown";
  recordingEl.checked = characterCatalog.find(character => character.key === selectedCharacterKey)?.enabled === true;
  selectedMvpBattleId = "";revealedLogIds.clear();clearActiveMvpDetail();renderLiveMvp();refreshLiveMvp(true);load(true);refreshCaptureStatus();
};
recordingEl.onchange = async () => {
  recordingEl.disabled = true;
  try {
    await VaultLogs.setRecording(selectedCharacterKey, recordingEl.checked);
    await refreshCharacterCatalog();
    await refreshCaptureStatus();
  } catch(error) {statusEl.textContent = error.message;}
  finally {recordingEl.disabled = !selectedCharacterKey || selectedCharacterKey === "unknown";}
};
deleteCharacterEl.onclick = async () => {
  const selected = characterCatalog.find(character => character.key === selectedCharacterKey);
  if (!selected || !confirm("刪除「" + (selected.character || "未辨識角色") + "」的所有已保存紀錄？刪除後會關閉此角色記錄。")) return;
  deleteCharacterEl.disabled = true;
  try {
    await VaultLogs.deleteCharacter(selectedCharacterKey);
    refreshStorageUsage(true);
    selectedMvpBattleId = "";revealedLogIds.clear();clearActiveMvpDetail();
    await refreshCharacterCatalog();await load(true);await refreshCaptureStatus();
  } catch(error) {statusEl.textContent = "刪除失敗：" + error.message;}
  finally {deleteCharacterEl.disabled = !selectedCharacterKey;}
};

const recordingManager = document.querySelector("#recording-manager");
document.querySelector("#open-recording-manager").onclick = async () => {
  const list = document.querySelector("#recording-role-list");
  list.textContent = "讀取角色中…";
  recordingManager.showModal();
  try {
    await refreshCharacterCatalog();
    const roles = characterCatalog.filter(character => character.key !== "unknown");
    list.replaceChildren(...roles.map(character => {
      const label = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.checked = character.enabled;
      checkbox.onchange = async () => {
        checkbox.disabled = true;
        try {
          await VaultLogs.setRecording(character.key, checkbox.checked);
          if (character.key === selectedCharacterKey) recordingEl.checked = checkbox.checked;
        } catch (error) {
          checkbox.checked = !checkbox.checked;
          statusEl.textContent = error.message;
        } finally {checkbox.disabled = false;}
      };
      label.append(checkbox, document.createTextNode(characterOptionText(character)));
      return label;
    }));
    if (!roles.length) list.textContent = "尚未找到角色，請先開啟遊戲並選角。";
  } catch (error) {list.textContent = "角色讀取失敗：" + error.message;}
};

const reloadExtensionEl = document.querySelector("#reload-extension");
reloadExtensionEl.onclick = () => chrome.runtime.reload();
const recordLimitEl = document.querySelector("#record-limit");
characterSettingsReady
  .then(() => VaultLogs.stats(selectedCharacterKey))
  .then(stats => {recordLimitEl.value = String(stats.limit);})
  .catch(error => {statusEl.textContent = error.message;});
recordLimitEl.onchange = async () => {
  if (!selectedCharacterKey) return;
  recordLimitEl.disabled = true;
  try {
    await VaultLogs.setLimit(Number(recordLimitEl.value), selectedCharacterKey);
    refreshStorageUsage(true);
    await load(true);
    await refreshCaptureStatus();
  } catch (error) {
    statusEl.textContent = "上限設定失敗：" + error.message;
    const stats = await VaultLogs.stats(selectedCharacterKey).catch(() => null);
    if (stats) recordLimitEl.value = String(stats.limit);
  } finally {recordLimitEl.disabled = false;}
};
const mvpLimitEl = document.querySelector("#mvp-record-limit");
mvpLimitEl.onchange = async () => {
  const key = selectedCharacterKey;
  if (!key) return;
  mvpLimitEl.disabled = true;
  try {
    await VaultLogs.setMvpArchiveLimit(Number(mvpLimitEl.value), key);
    if (key === selectedCharacterKey) await refreshMvpArchive(key);
    refreshStorageUsage(true);
  } catch (error) {
    statusEl.textContent = "王戰上限設定失敗：" + error.message;
  } finally {mvpLimitEl.disabled = false;}
};
document.querySelector("#settings-toggle").onclick = event => {
  const settings = document.querySelector("#display-settings");
  settings.hidden = !settings.hidden;
  event.target.setAttribute("aria-expanded", String(!settings.hidden));
};
fontSizeEl.onchange = event => {
  document.documentElement.style.setProperty("--log-font-size", event.target.value + "px");
  saveViewerPrefs();
};
autoScrollEl.onchange = () => {
  saveViewerPrefs();
  if (autoScrollEl.checked) {scrollEl.scrollTop = scrollEl.scrollHeight;load(true);}
};
scrollEl.addEventListener("scroll", () => {
  if (scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight > 32) {
    if (autoScrollEl.checked) {autoScrollEl.checked = false;saveViewerPrefs();}
  }
});
document.querySelector("#search-form").onsubmit = event => {event.preventDefault();clearTimeout(searchDebounceTimer);load(true);};
let searchDebounceTimer;
searchEl.oninput = () => {
  searchClearEl.hidden = !searchEl.value;
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(() => load(true), 220);
};
searchClearEl.onclick = () => {
  searchEl.value = "";
  searchClearEl.hidden = true;
  load(true);
  searchEl.focus();
};
timeRangeEl.onchange = () => {saveViewerPrefs();load(true);};

let selectedCategory = "all";
let mvpBattles = [];
const revealedLogIds = new Set();
let playbackTimer;
let selectedMvpBattleId = "";
let focusedMvpDetail = null;
let mvpHistoryScrollTop = 0;
const playbackEl = document.querySelector("#line-playback");
const playbackSpeedEl = document.querySelector("#playback-speed");

function pruneRevealedLogIds(rows) {
  if (revealedLogIds.size === 0) return;
  const active = new Set((Array.isArray(rows) ? rows : displayedRows).map(row => row.id));
  for (const id of revealedLogIds) {
    if (!active.has(id)) revealedLogIds.delete(id);
  }
}

function startLinePlayback() {
  clearInterval(playbackTimer);
  pruneRevealedLogIds(displayedRows);
  const pending = [...rowsEl.querySelectorAll(".saved-log")].filter(line => !revealedLogIds.has(line.dataset.recordId));
  for (const line of pending) line.hidden = playbackEl.checked;
  for (const section of rowsEl.querySelectorAll(".mvp-battle")) {
    section.hidden = !section.querySelector(".saved-log:not([hidden])");
  }
  function reveal(line) {
    line.hidden = false;
    revealedLogIds.add(line.dataset.recordId);
    const section = line.closest(".mvp-battle");
    if (section) section.hidden = false;
    if (autoScrollEl.checked) scrollEl.scrollTop = scrollEl.scrollHeight;
  }
  if (!playbackEl.checked) {
    pending.forEach(reveal);
    return;
  }
  if (!pending.length) return;
  let index = 0;
  playbackTimer = setInterval(() => {
    if (index >= pending.length) {clearInterval(playbackTimer);return;}
    reveal(pending[index++]);
  }, Number(playbackSpeedEl.value));
}
playbackEl.onchange = () => {saveViewerPrefs();startLinePlayback();};
playbackSpeedEl.onchange = () => {saveViewerPrefs();startLinePlayback();};

const taipeiTimeFmt = new Intl.DateTimeFormat("zh-TW", {timeZone: "Asia/Taipei", hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit"});
const taipeiDateTimeFmt = new Intl.DateTimeFormat("zh-TW", {timeZone: "Asia/Taipei", hour12: false, year: "numeric", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit"});
const formatTaipeiTime = ms => taipeiTimeFmt.format(ms);
const formatTaipeiDateTime = ms => taipeiDateTimeFmt.format(ms);

let logEventLabels = {};
let logEventLabelsVersion = 0;
let monsterNamesMap = new Map();
let monsterNamesVersion = 0;
function formatDisplayLineText(row) {
  const raw = (row?.text || "").replace(/^\[\d{1,2}:\d{2}:\d{2}\]\s*/, "");
  return CombatLogs.translateMonsterIds(CombatLogs.translateSkillCodes(raw, logEventLabels), monsterNamesMap);
}
const runtimeLogCatalogsReady = (typeof chrome !== "undefined" && chrome.runtime?.sendMessage
  ? chrome.runtime.sendMessage({
      type: "ro-vault:get-catalogs",
      keys: ["logEventLabels", "roCatalog", "monsterLabels"],
    }).then(res => (res?.ok && res.catalogs ? res.catalogs : {})).catch(() => ({}))
  : Promise.resolve({}));

const logEventLabelsReady = runtimeLogCatalogsReady
  .then(data => {
    const labels = data.logEventLabels && typeof data.logEventLabels === "object" ? data.logEventLabels : {};
    logEventLabels = labels;
    logEventLabelsVersion++;
    if (displayedRows.length) renderLogRows(displayedRows);
    return labels;
  })
  .catch(() => {});

const tabLiveLogsEl = document.querySelector("#tab-live-logs");
const tabMvpDetailEl = document.querySelector("#tab-mvp-detail");
const liveLogViewEl = document.querySelector("#live-log-view");
const mvpDetailViewEl = document.querySelector("#mvp-detail-view");
const mvpPaneTitleEl = document.querySelector("#mvp-pane-title");
const mvpPaneResultEl = document.querySelector("#mvp-pane-result");
const mvpPaneMetaEl = document.querySelector("#mvp-pane-meta");
const mvpPrevEl = document.querySelector("#mvp-prev");
const mvpNextEl = document.querySelector("#mvp-next");
const mvpBackLiveEl = document.querySelector("#mvp-back-live");
const mvpPaneEmptyEl = document.querySelector("#mvp-pane-empty");
const mvpPaneContentEl = document.querySelector("#mvp-pane-content");
const mvpDetailModeEl = document.querySelector("#mvp-detail-mode");
const mvpDetailBossOnlyEl = document.querySelector("#mvp-detail-boss-only");
const mvpDetailSearchEl = document.querySelector("#mvp-detail-search");
const mvpDetailJumpEl = document.querySelector("#mvp-detail-jump");
const mvpDetailCopyEl = document.querySelector("#mvp-detail-copy");
const mvpDetailMoreEl = document.querySelector("#mvp-detail-more");
const mvpBattleSummaryEl = document.querySelector("#mvp-battle-summary");
const mvpRoleFiltersEl = document.querySelector("#mvp-role-filters");
const mvpDetailStatusEl = document.querySelector("#mvp-detail-status");
const mvpDetailRowsEl = document.querySelector("#mvp-detail-rows");

let activeRightTab = "live";
let activeMvpBattle = null;
let activeMvpCardMeta = null;
let filteredMvpEntries = [];
let mvpDetailRevision = 0;
let mvpDetailLimit = 500;
let mvpDetailFromEnd = false;
let mvpDetailRole = "all";
let mvpDetailData = null;
let mvpDetailNames = new Map();
let mvpDetailLabels = {};
let mvpDetailSummary = null;
let mvpDetailFormatted = [];
const mvpRoleButtons = new Map();

function renderMvpBattleSummary(box, stats) {
  if (!stats || !stats.totalRows) {
    box.hidden = true;
    box.replaceChildren();
    return;
  }
  box.hidden = false;
  const grid = document.createElement("div");
  grid.className = "mvp-summary-grid";
  const addMetric = (label, value, danger = false) => {
    const span = document.createElement("span");
    if (danger) span.className = "is-danger";
    const strong = document.createElement("strong");
    strong.textContent = value;
    span.append(document.createTextNode(label + " "), strong);
    grid.append(span);
  };
  if (stats.durationMs > 0) addMetric("耗時", CombatLogs.formatDuration(stats.durationMs));
  if (stats.damageDealt > 0) {
    const outLabel = stats.bossOnly ? "對王輸出" : "總輸出";
    addMetric(outLabel, stats.damageDealt.toLocaleString("zh-TW") + (stats.dps > 0 ? `（約 ${stats.dps.toLocaleString("zh-TW")}/秒）` : ""));
  }
  if (stats.otherDamageDealt > 0) {
    addMetric("小怪／其他", stats.otherDamageDealt.toLocaleString("zh-TW"));
  }
  if (stats.attackCount > 0) {
    const hitRate = Math.round(((stats.attackCount - stats.missCount) / stats.attackCount) * 100);
    addMetric("命中/暴擊", `${hitRate}% / ${stats.critCount} 次`);
  }
  if (stats.damageTaken > 0) {
    addMetric("承傷", `${stats.damageTaken.toLocaleString("zh-TW")}（最高 ${stats.maxHitTaken.toLocaleString("zh-TW")}）`, stats.deaths > 0);
  }
  if (stats.deaths > 0) addMetric("死亡", `${stats.deaths} 次`, true);
  if (stats.mvpExp > 0) addMetric("MVP EXP", stats.mvpExp.toLocaleString("zh-TW"));

  const extras = [];
  if (stats.topSources.length) {
    const line = document.createElement("div");
    line.className = "mvp-summary-extra";
    line.textContent = "主要輸出：" + stats.topSources.map(s => `${s.name} ${s.share}%`).join(" · ");
    extras.push(line);
  }
  if (stats.bossSkills?.length) {
    const line = document.createElement("div");
    line.className = "mvp-summary-extra";
    line.textContent = "王招紀錄：" + stats.bossSkills.map(s => `${s.name} ×${s.count}`).join(" · ");
    extras.push(line);
  }
  if (stats.drops.length) {
    const line = document.createElement("div");
    line.className = "mvp-summary-extra";
    line.textContent = "掉寶／獎勵：" + stats.drops.slice(0, 8).map(d => `${d.name}×${d.qty}`).join("、") +
      (stats.drops.length > 8 ? ` 等 ${stats.drops.length} 項` : "");
    extras.push(line);
  }
  box.replaceChildren(grid, ...extras);
}

const MVP_ROLE_FILTERS = [
  ["all", "全部"],
  ["dealt", "我方輸出"],
  ["boss", "怪物・承傷"],
  ["support", "輔助・狀態"],
  ["milestone", "掉寶・結算"],
];

for (const [roleKey, label] of MVP_ROLE_FILTERS) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "mvp-role-btn";
  btn.dataset.role = roleKey;
  btn.dataset.label = label;
  btn.textContent = label;
  btn.setAttribute("aria-pressed", String(roleKey === mvpDetailRole));
  btn.onclick = () => {
    mvpDetailRole = roleKey;
    for (const [k, b] of mvpRoleButtons) b.setAttribute("aria-pressed", String(k === mvpDetailRole));
    renderActiveMvpDetailRows();
  };
  mvpRoleButtons.set(roleKey, btn);
  mvpRoleFiltersEl.append(btn);
}

function mvpRoleBadgeInfo(row, role, text) {
  const type = row.data?.body?.type || "";
  if (role === "milestone") {
    if (type === "death" || (/角色死亡|倒下/.test(text) && !/怪物|打倒|擊敗/.test(text))) {
      return {label: "陣亡", badge: "death"};
    }
    if (type === "drop" || type === "pickup" || /掉落|撿到|撿取/.test(text)) {
      return {label: "掉寶", badge: "loot"};
    }
    return {label: "結算", badge: "milestone"};
  }
  if (role === "dealt") return {label: "輸出", badge: "dealt"};
  if (role === "boss") {
    if (type === "monsterAttack" || (row.tone === "taken" && !/使用|詠唱|召喚|自爆|被激怒/.test(text))) {
      return {label: "承傷", badge: "boss"};
    }
    return {label: "王招", badge: "boss"};
  }
  if (role === "support") return {label: "輔助", badge: "support"};
  return {label: "系統", badge: "other"};
}

function mvpResultPillMeta(result) {
  if (result === "取得 MVP 獎勵") return {label: "MVP 獎勵", cls: "is-mvp"};
  if (result === "隊伍獲勝") return {label: "隊伍獲勝", cls: "is-won"};
  if (result === "其他隊伍獲勝") return {label: "其他隊伍", cls: "is-lost"};
  return result ? {label: result, cls: ""} : null;
}

function updateMvpNavButtons() {
  const idx = activeMvpBattle ? filteredMvpEntries.findIndex(item => item.battle.id === activeMvpBattle.id) : -1;
  mvpPrevEl.disabled = idx <= 0;
  mvpNextEl.disabled = idx === -1 || idx >= filteredMvpEntries.length - 1;
}

function syncMvpArchiveSelectionUI() {
  const activeId = activeMvpBattle?.id || "";
  for (const btn of document.querySelectorAll("#mvp-archive-list > .mvp-entry")) {
    btn.setAttribute("aria-pressed", String(Boolean(activeId && btn.dataset.battleId === activeId)));
  }
  updateMvpNavButtons();
}

function setRightTab(tab) {
  activeRightTab = tab === "mvp" ? "mvp" : "live";
  tabLiveLogsEl.setAttribute("aria-selected", String(activeRightTab === "live"));
  tabMvpDetailEl.setAttribute("aria-selected", String(activeRightTab === "mvp"));
  liveLogViewEl.hidden = activeRightTab !== "live";
  mvpDetailViewEl.hidden = activeRightTab !== "mvp";
  timeRangeEl.hidden = activeRightTab !== "live";
  if (activeRightTab === "mvp" && !activeMvpBattle && filteredMvpEntries.length) {
    const first = filteredMvpEntries[0];
    openMvpBattleInRightPane(first.battle, first.meta, {switchTab: false});
  } else if (activeRightTab === "live" && autoScrollEl.checked) {
    scrollEl.scrollTop = scrollEl.scrollHeight;
  }
}

function clearActiveMvpDetail() {
  mvpDetailRevision++;
  activeMvpBattle = null;
  activeMvpCardMeta = null;
  mvpDetailData = null;
  mvpDetailFormatted = [];
  mvpDetailSummary = null;
  tabMvpDetailEl.textContent = "MVP 對戰詳情";
  mvpPaneTitleEl.textContent = "尚未選擇 MVP 戰鬥";
  mvpPaneResultEl.hidden = true;
  mvpPaneMetaEl.textContent = "";
  mvpPaneEmptyEl.hidden = false;
  mvpPaneContentEl.hidden = true;
  mvpBattleSummaryEl.hidden = true;
  mvpRoleFiltersEl.hidden = true;
  mvpDetailRowsEl.replaceChildren();
  mvpDetailStatusEl.textContent = "";
  setRightTab("live");
  syncMvpArchiveSelectionUI();
}

function renderActiveMvpDetailRows() {
  if (!mvpDetailData || !activeMvpBattle) return;
  const rawQuery = mvpDetailSearchEl.value;
  const term = rawQuery.trim().toLocaleLowerCase();
  const visible = mvpDetailFormatted.filter(item => {
    if (mvpDetailRole !== "all" && item.role !== mvpDetailRole) return false;
    if (term && !item.lowerText.includes(term)) return false;
    return true;
  });
  const frag = document.createDocumentFragment();
  for (const {row, role, timeText, text, badgeInfo} of visible) {
    const line = document.createElement("div");
    line.className = "saved-log";
    line.dataset.category = CombatLogs.category(row);
    line.dataset.role = role;
    line.dataset.badge = badgeInfo.badge;
    if (row.tone) line.dataset.tone = row.tone;
    const time = document.createElement("time");
    time.className = "log-time";
    time.textContent = timeText;
    const badge = document.createElement("span");
    badge.className = "mvp-role-badge";
    badge.dataset.badge = badgeInfo.badge;
    badge.textContent = badgeInfo.label;
    const message = document.createElement("pre");
    setHighlightedText(message, text, rawQuery);
    line.append(time, badge, message);
    frag.append(line);
  }
  mvpDetailRowsEl.replaceChildren(frag);
  const activeLabel = mvpRoleButtons.get(mvpDetailRole)?.dataset.label || "";
  const filterNotes = [
    mvpDetailRole !== "all" ? `分類「${activeLabel}」` : "",
    term ? `關鍵字「${rawQuery.trim()}」` : "",
  ].filter(Boolean);
  mvpDetailStatusEl.textContent = visible.length
    ? (filterNotes.length
      ? `篩選（${filterNotes.join("、")}）顯示 ${visible.length}／${mvpDetailData.rows.length} 筆`
      : `顯示${mvpDetailFromEnd && mvpDetailData.more ? "最後" : ""} ${visible.length}／${mvpDetailData.total ?? visible.length} 筆`)
    : "這個範圍沒有可顯示的紀錄。";
  mvpDetailMoreEl.hidden = !mvpDetailData.more;
}

async function loadActiveMvpDetails() {
  if (!activeMvpBattle || !selectedCharacterKey) return;
  const battle = activeMvpBattle;
  const characterKey = selectedCharacterKey;
  const request = ++mvpDetailRevision;
  mvpDetailStatusEl.textContent = "讀取中…";
  mvpDetailMoreEl.hidden = true;
  try {
    const [data, names, labels] = await Promise.all([
      VaultLogs.readMvpDetails(characterKey, battle, mvpDetailModeEl.value === "related", mvpDetailLimit, mvpDetailFromEnd),
      monsterNamesReady, logEventLabelsReady,
    ]);
    if (request !== mvpDetailRevision || activeMvpBattle?.id !== battle.id) return;
    mvpDetailData = data;
    mvpDetailNames = new Map([...names, ...Object.entries(data.monsterNames ?? {}).map(([id, name]) => [Number(id), name])]);
    mvpDetailLabels = labels ?? {};
    mvpDetailSummary = CombatLogs.summarizeMvpBattle(data.rows, battle, mvpDetailNames, mvpDetailLabels, {
      bossOnly: mvpDetailBossOnlyEl.checked,
    });
    renderMvpBattleSummary(mvpBattleSummaryEl, mvpDetailSummary);

    const counts = {all: 0, dealt: 0, boss: 0, support: 0, milestone: 0};
    mvpDetailFormatted = data.rows.map(row => {
      const role = CombatLogs.mvpRowRole(row);
      counts.all++;
      if (role in counts) counts[role]++;
      const text = CombatLogs.describeArchivedEvent(row, mvpDetailNames, mvpDetailLabels, battle).replace(/^\[\d{1,2}:\d{2}:\d{2}\]\s*/, "");
      return {
        row,
        role,
        timeText: formatTaipeiTime(CombatLogs.eventTime(row)),
        text,
        lowerText: text.toLocaleLowerCase(),
        badgeInfo: mvpRoleBadgeInfo(row, role, text),
      };
    });
    mvpRoleFiltersEl.hidden = mvpDetailFormatted.length === 0;
    for (const [roleKey, btn] of mvpRoleButtons) {
      const count = counts[roleKey] ?? 0;
      btn.textContent = `${btn.dataset.label} (${count})`;
      btn.disabled = roleKey !== "all" && count === 0;
    }
    renderActiveMvpDetailRows();
    mvpDetailRowsEl.scrollTop = mvpDetailFromEnd ? mvpDetailRowsEl.scrollHeight : 0;
  } catch (error) {
    if (request === mvpDetailRevision) mvpDetailStatusEl.textContent = "詳細紀錄讀取失敗：" + error.message;
  }
}

function openMvpBattleInRightPane(battle, cardMeta, {switchTab = true} = {}) {
  const sameBattle = activeMvpBattle?.id === battle.id;
  activeMvpBattle = battle;
  activeMvpCardMeta = cardMeta;
  const monsterName = cardMeta.monsterName || battle.monsterName || (battle.monsterId != null ? CombatLogs.monsterName(battle.monsterId, monsterNamesMap) : "MVP 訊息");
  tabMvpDetailEl.textContent = `MVP 對戰詳情 · ${monsterName}`;
  mvpPaneTitleEl.textContent = monsterName;
  const pillMeta = mvpResultPillMeta(cardMeta.result ?? battle.result);
  if (pillMeta) {
    mvpPaneResultEl.className = "mvp-result-pill" + (pillMeta.cls ? " " + pillMeta.cls : "");
    mvpPaneResultEl.textContent = pillMeta.label;
    mvpPaneResultEl.hidden = false;
  } else {
    mvpPaneResultEl.hidden = true;
  }
  mvpPaneMetaEl.textContent = [cardMeta.when, cardMeta.character, cardMeta.dur, cardMeta.backfilled ? "舊紀錄補存" : ""].filter(Boolean).join(" · ");
  mvpPaneEmptyEl.hidden = true;
  mvpPaneContentEl.hidden = false;
  syncMvpArchiveSelectionUI();
  if (switchTab) setRightTab("mvp");
  if (!sameBattle || !mvpDetailData) {
    mvpDetailLimit = 500;
    mvpDetailFromEnd = false;
    mvpDetailRole = "all";
    mvpDetailSearchEl.value = "";
    mvpDetailJumpEl.textContent = "跳到結算";
    for (const [k, b] of mvpRoleButtons) b.setAttribute("aria-pressed", String(k === mvpDetailRole));
    loadActiveMvpDetails();
  }
}

tabLiveLogsEl.onclick = () => setRightTab("live");
tabMvpDetailEl.onclick = () => setRightTab("mvp");
mvpBackLiveEl.onclick = () => setRightTab("live");
mvpPrevEl.onclick = () => {
  const idx = activeMvpBattle ? filteredMvpEntries.findIndex(item => item.battle.id === activeMvpBattle.id) : -1;
  if (idx > 0) {
    const prev = filteredMvpEntries[idx - 1];
    openMvpBattleInRightPane(prev.battle, prev.meta, {switchTab: true});
  }
};
mvpNextEl.onclick = () => {
  const idx = activeMvpBattle ? filteredMvpEntries.findIndex(item => item.battle.id === activeMvpBattle.id) : -1;
  if (idx >= 0 && idx < filteredMvpEntries.length - 1) {
    const next = filteredMvpEntries[idx + 1];
    openMvpBattleInRightPane(next.battle, next.meta, {switchTab: true});
  }
};
mvpDetailModeEl.onchange = () => {mvpDetailLimit = 500; loadActiveMvpDetails();};
mvpDetailBossOnlyEl.onchange = () => {
  if (!mvpDetailData || !activeMvpBattle) return;
  mvpDetailSummary = CombatLogs.summarizeMvpBattle(mvpDetailData.rows, activeMvpBattle, mvpDetailNames, mvpDetailLabels, {
    bossOnly: mvpDetailBossOnlyEl.checked,
  });
  renderMvpBattleSummary(mvpBattleSummaryEl, mvpDetailSummary);
};
let mvpDetailSearchTimer;
mvpDetailSearchEl.oninput = () => {
  clearTimeout(mvpDetailSearchTimer);
  mvpDetailSearchTimer = setTimeout(renderActiveMvpDetailRows, 80);
};
mvpDetailMoreEl.onclick = () => {mvpDetailLimit += 500; loadActiveMvpDetails();};
mvpDetailJumpEl.onclick = () => {
  mvpDetailFromEnd = !mvpDetailFromEnd;
  mvpDetailLimit = 500;
  mvpDetailJumpEl.textContent = mvpDetailFromEnd ? "回到開頭" : "跳到結算";
  loadActiveMvpDetails();
};
mvpDetailCopyEl.onclick = async () => {
  if (!mvpDetailData || !activeMvpBattle) return;
  const title = activeMvpCardMeta?.title || mvpPaneTitleEl.textContent;
  const headerLines = [`【MVP 戰報】${title}`];
  if (mvpDetailSummary) {
    const parts = [
      mvpDetailSummary.durationMs > 0 ? `耗時 ${CombatLogs.formatDuration(mvpDetailSummary.durationMs)}` : "",
      mvpDetailSummary.damageDealt > 0 ? `總輸出 ${mvpDetailSummary.damageDealt.toLocaleString("zh-TW")}${mvpDetailSummary.dps ? `（約 ${mvpDetailSummary.dps.toLocaleString("zh-TW")}/秒）` : ""}` : "",
      mvpDetailSummary.damageTaken > 0 ? `承傷 ${mvpDetailSummary.damageTaken.toLocaleString("zh-TW")}（最高 ${mvpDetailSummary.maxHitTaken.toLocaleString("zh-TW")}）` : "",
      mvpDetailSummary.deaths > 0 ? `死亡 ${mvpDetailSummary.deaths} 次` : "",
    ].filter(Boolean);
    if (parts.length) headerLines.push(parts.join(" · "));
    if (mvpDetailSummary.bossSkills?.length) headerLines.push("王招：" + mvpDetailSummary.bossSkills.map(s => `${s.name}×${s.count}`).join("、"));
    if (mvpDetailSummary.drops.length) headerLines.push("掉寶：" + mvpDetailSummary.drops.map(d => `${d.name}×${d.qty}`).join("、"));
  }
  const bodyLines = mvpDetailFormatted.map(item => `[${item.timeText}] ${item.text}`);
  try {
    await navigator.clipboard.writeText([...headerLines, "---", ...bodyLines].join("\n"));
    const orig = mvpDetailCopyEl.textContent;
    mvpDetailCopyEl.textContent = "已複製";
    setTimeout(() => {mvpDetailCopyEl.textContent = orig;}, 1400);
  } catch {
    mvpDetailStatusEl.textContent = "剪貼簿寫入失敗。";
  }
};

function createMvpArchiveCard(battle, meta) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "mvp-entry";
  button.dataset.battleId = battle.id;
  button.title = meta.title;
  button.setAttribute("aria-pressed", String(activeMvpBattle?.id === battle.id));

  const entryBody = document.createElement("div");
  entryBody.className = "mvp-entry-body";
  const topRow = document.createElement("div");
  topRow.className = "mvp-entry-top";
  const nameEl = document.createElement("span");
  nameEl.className = "mvp-entry-name";
  nameEl.textContent = meta.monsterName;
  topRow.append(nameEl);
  const pillMeta = mvpResultPillMeta(meta.result);
  if (pillMeta) {
    const pill = document.createElement("span");
    pill.className = "mvp-result-pill" + (pillMeta.cls ? " " + pillMeta.cls : "");
    pill.textContent = pillMeta.label;
    topRow.append(pill);
  }
  if (meta.dur) {
    const durEl = document.createElement("span");
    durEl.className = "mvp-entry-dur";
    durEl.textContent = meta.dur;
    topRow.append(durEl);
  }
  const metaRow = document.createElement("div");
  metaRow.className = "mvp-entry-meta";
  metaRow.textContent = [meta.when, meta.character].filter(Boolean).join(" · ");
  if (meta.backfilled) {
    const tag = document.createElement("span");
    tag.className = "mvp-entry-tag";
    tag.textContent = "舊紀錄補存";
    metaRow.append(" ", tag);
  }
  entryBody.append(topRow, metaRow);
  button.append(entryBody);
  button.onclick = () => openMvpBattleInRightPane(battle, meta, {switchTab: true});
  return button;
}

function renderMvpArchive() {
  const list = document.querySelector("#mvp-archive-list");
  const filterQuery = mvpFilterQueryEl.value.trim().toLocaleLowerCase();
  const filterResult = mvpFilterResultEl.value;
  const resolveMonsterName = battle => battle.monsterName || (battle.monsterId != null ? CombatLogs.monsterName(battle.monsterId, monsterNamesMap) : "MVP 訊息");
  const revision = JSON.stringify([activeMvpBattle?.id || "", mvpLimitEl.value, filterQuery, filterResult, monsterNamesVersion, mvpBattles.map(battle => [battle.id, resolveMonsterName(battle), battle.result, battle.startedAt, battle.endedAt, battle.character])]);
  if (list.dataset.revision === revision) return;
  list.dataset.revision = revision;
  const history = document.querySelector("#mvp-archive");
  const previousScroll = history.scrollTop;
  document.querySelector("#mvp-archive-summary").textContent = "已保存 MVP 戰鬥（" + mvpBattles.length + "／" + mvpLimitEl.value + " 場）";

  // Overall MVP win/loss stats bar
  if (mvpBattles.length) {
    let mvpRewardCount = 0;
    let partyWonCount = 0;
    let lostCount = 0;
    for (const b of mvpBattles) {
      if (b.result === "取得 MVP 獎勵") mvpRewardCount++;
      else if (b.result === "隊伍獲勝") partyWonCount++;
      else if (b.result === "其他隊伍獲勝") lostCount++;
    }
    const decided = mvpRewardCount + partyWonCount + lostCount;
    const winRate = decided ? Math.round(((mvpRewardCount + partyWonCount) / decided) * 100) : 0;
    mvpArchiveStatsEl.hidden = false;
    mvpArchiveStatsEl.replaceChildren();
    const mk = (text, cls = "") => {
      const s = document.createElement("span");
      if (cls) s.className = cls;
      s.textContent = text;
      return s;
    };
    mvpArchiveStatsEl.append(
      mk(`MVP ${mvpRewardCount}`, "stat-win"),
      mk(`隊伍勝 ${partyWonCount}`, "stat-win"),
      mk(`被搶 ${lostCount}`, lostCount ? "stat-loss" : ""),
      mk(`勝率 ${winRate}%`),
    );
  } else {
    mvpArchiveStatsEl.hidden = true;
  }

  const filtered = mvpBattles
    .filter(battle => {
      if (filterResult === "won" && !["取得 MVP 獎勵", "隊伍獲勝"].includes(battle.result)) return false;
      if (filterResult === "lost" && battle.result !== "其他隊伍獲勝") return false;
      if (filterQuery) {
        const hay = [resolveMonsterName(battle), battle.monsterId, battle.character, battle.result].filter(Boolean).join(" ").toLocaleLowerCase();
        if (!hay.includes(filterQuery)) return false;
      }
      return true;
    })
    .sort((a, b) => (b.startedAt || 0) - (a.startedAt || 0));

  filteredMvpEntries = filtered.map(battle => {
    const monsterName = resolveMonsterName(battle);
    const when = battle.startedAt ? formatTaipeiDateTime(battle.startedAt) : "日期未記錄";
    const dur = battle.startedAt && battle.endedAt && battle.endedAt > battle.startedAt
      ? CombatLogs.formatDuration(battle.endedAt - battle.startedAt) : "";
    const character = battle.character || battle.characterId || "";
    const title = [when, character, monsterName, battle.result || "", dur, battle.backfilled ? "舊紀錄補存" : ""].filter(Boolean).join(" · ");
    return {
      battle,
      meta: {monsterName, when, dur, character, result: battle.result || "", backfilled: Boolean(battle.backfilled), title},
    };
  });

  const frag = document.createDocumentFragment();
  for (const {battle, meta} of filteredMvpEntries) {
    frag.append(createMvpArchiveCard(battle, meta));
  }
  if (!filteredMvpEntries.length) {
    const empty = document.createElement("p");
    empty.className = "mvp-archive-empty";
    empty.textContent = mvpBattles.length ? "沒有符合篩選條件的 MVP 戰鬥。" : "目前保存的紀錄中尚未辨識到 MVP 戰鬥。";
    frag.append(empty);
  }
  list.replaceChildren(frag);
  updateMvpNavButtons();
  history.scrollTop = previousScroll;
}
mvpFilterQueryEl.oninput = renderMvpArchive;
mvpFilterResultEl.onchange = renderMvpArchive;

const mvpOnlyEl = document.querySelector("#mvp-only");
const categoriesEl = document.querySelector("#categories");
for (const [value, label] of Object.entries(CombatLogs.categories)) {
  const button = document.createElement("button");
  button.className = "btn tiny";
  button.type = "button";
  button.dataset.category = value;
  button.textContent = label;
  button.setAttribute("aria-pressed", String(value === selectedCategory));
  button.onclick = () => selectCategoryTab(value);
  categoriesEl.append(button);
}
mvpOnlyEl.onchange = () => load(true);

const logCatalogReady = runtimeLogCatalogsReady
  .then(data => (Array.isArray(data.roCatalog) ? data.roCatalog : []))
  .catch(() => []);
const monsterLabelsReady = runtimeLogCatalogsReady
  .then(data => (data.monsterLabels && typeof data.monsterLabels === "object" ? data.monsterLabels : {}))
  .catch(() => ({}));
const monsterNamesReady = logCatalogReady
  .then(async maps => {
    const labels = await monsterLabelsReady;
    const merged = new Map([
      ...Object.entries(labels).map(([id, name]) => [Number(id), name]),
      ...maps.flatMap(map => map.monsters.map(monster => [Number(monster.id), monster.name])),
    ]);
    monsterNamesMap = merged;
    monsterNamesVersion++;
    if (displayedRows.length) renderLogRows(displayedRows);
    if (mvpBattles.length) renderMvpArchive();
    return merged;
  });

let liveMvpContext = null;
let liveMvpRequest = 0;
let lastMvpStatusCheck = 0;
const mvpDate = new Intl.DateTimeFormat("zh-TW", {
  timeZone: "Asia/Taipei", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
});
function renderLiveMvp() {
  const mapLabel = document.querySelector("#live-mvp-map");
  const target = document.querySelector("#live-mvp-target");
  const list = document.querySelector("#live-mvp-list");
  const state = liveMvpContext?.key === selectedCharacterKey ? liveMvpContext.state : null;
  if (!state) {
    mapLabel.textContent = "開啟目前角色的遊戲分頁後，可查看地圖與重生狀態。";
    target.hidden = true;
    list.replaceChildren();
    return;
  }
  const {map, maps, snapshot} = state;
  mapLabel.textContent = "目前地圖 · " + (map?.name ?? snapshot.mapId);
  const monsters = map?.monsters.filter(monster => monster.kind === "mvp") ?? [];
  const configured = snapshot.whitelist.length ? snapshot.whitelist : snapshot.priority;
  const hunted = monsters.filter(monster => configured.some(id => Number(id) === Number(monster.id)));
  target.textContent = "設定狩獵的 MVP · " + (hunted.map(monster => monster.name).join("、") || "未指定");
  target.hidden = false;
  const now = Date.now();
  const entries = monsters.map(monster => {
    const gameKill = snapshot.lastKills.find(record => record.name === monster.name);
    const reportedAt = typeof gameKill?.at === "number" ? gameKill.at : Date.parse(gameKill?.at);
    const singleMap = maps.filter(candidate => candidate.monsters.some(entry => entry.id === monster.id)).length === 1;
    const local = singleMap && mvpCharacterKey === selectedCharacterKey ? mvpBattles.filter(battle =>
      (Number(battle.monsterId) === Number(monster.id) || battle.monsterName === monster.name) &&
      ["取得 MVP 獎勵", "隊伍獲勝"].includes(battle.result))
        .sort((a, b) => (b.endedAt || 0) - (a.endedAt || 0))[0] : null;
    const lastKill = Number.isFinite(reportedAt) ? reportedAt : local?.endedAt;
    const status = CombatLogs.mvpRespawn(monster.respawn, lastKill, now, {
      encountered: Number(snapshot.target?.id) === Number(monster.id) || snapshot.target?.name === monster.name,
      unavailable: Boolean(gameKill),
      noCooldown: !gameKill && !Number.isFinite(lastKill),
    });
    const row = document.createElement("li");
    if (status.state) row.dataset.state = status.state;
    const title = document.createElement("strong");
    title.textContent = monster.name + " · " + status.label;
    const detail = document.createElement("span");
    const kill = Number.isFinite(lastKill)
      ? "上次擊倒 " + mvpDate.format(lastKill) + (gameKill?.by ? "（" + gameKill.by + "）" : gameKill ? "（遊戲）" : "（本機紀錄）")
      : "上次擊倒未記錄";
    detail.textContent = kill + (status.start == null ? "" : " · 預估重生 " + mvpDate.format(status.start) +
      (status.end === status.start ? "" : "～" + mvpDate.format(status.end)));
    row.append(title, detail);
    if (status.countdownText) {
      const cd = document.createElement("span");
      cd.className = "mvp-countdown";
      cd.textContent = status.countdownText;
      row.append(cd);
    }
    return row;
  });
  if (!entries.length) {
    const empty = document.createElement("li");
    empty.textContent = map ? "這張地圖的圖鑑沒有列出 MVP。" : "此地圖未收錄於內建圖鑑。";
    entries.push(empty);
  }
  list.replaceChildren(...entries);
}

async function refreshLiveMvp(force = false) {
  const key = selectedCharacterKey;
  if (!key || (!force && Date.now() - lastMvpStatusCheck < 60000)) return;
  lastMvpStatusCheck = Date.now();
  const request = ++liveMvpRequest;
  try {
    const tab = await chrome.tabs.getCurrent();
    const [response, maps] = await Promise.all([
      chrome.runtime.sendMessage({type: "ro-vault:mvp-status", characterKey: key, windowId: tab?.windowId}),
      logCatalogReady,
    ]);
    if (request !== liveMvpRequest || key !== selectedCharacterKey) return;
    const snapshot = response?.ok ? response.state : null;
    const map = maps.find(item => item.id === snapshot?.mapId);
    liveMvpContext = {key, state: snapshot ? {snapshot, map, maps} : null};
  } catch {
    if (request !== liveMvpRequest || key !== selectedCharacterKey) return;
    liveMvpContext = null;
  }
  renderLiveMvp();
}

let mvpCharacterKey = "";
let mvpReadVersion = 0;
let mvpIndexDeferTimer = 0;
let lastMvpBattlesSig = "";
function mvpBattlesSignature(battles) {
  return JSON.stringify(battles.map(b => [b.id, b.monsterName, b.result, b.startedAt, b.endedAt]));
}
async function refreshMvpArchive(characterKey) {
  const requestVersion = ++mvpReadVersion;
  clearTimeout(mvpIndexDeferTimer);
  const apply = (battles, refreshFilteredRows) => {
    if (selectedCharacterKey !== characterKey || requestVersion !== mvpReadVersion) return;
    const sig = characterKey + ":" + mvpBattlesSignature(battles);
    const changed = sig !== lastMvpBattlesSig;
    lastMvpBattlesSig = sig;
    mvpCharacterKey = characterKey;
    mvpBattles = battles;
    renderMvpArchive();
    renderLiveMvp();
    if (!changed) return;
    if (refreshFilteredRows && (mvpOnlyEl.checked || selectedMvpBattleId)) {
      if (!loading) load(true, false, false);
    }
    else if (displayedRows.length) renderLogRows(displayedRows);
  };
  try {
    const monsterNames = await monsterNamesReady;
    if (selectedCharacterKey !== characterKey || requestVersion !== mvpReadVersion) return;
    apply(await VaultLogs.indexedMvpBattles(characterKey, monsterNames), true);
    mvpIndexDeferTimer = setTimeout(async () => {
      if (selectedCharacterKey !== characterKey || requestVersion !== mvpReadVersion) return;
      try {
        await VaultLogs.refreshMvpIndex(characterKey);
        if (selectedCharacterKey !== characterKey || requestVersion !== mvpReadVersion) return;
        const [battles, archive] = await Promise.all([
          VaultLogs.indexedMvpBattles(characterKey, monsterNames), VaultLogs.mvpArchiveStatus(characterKey),
        ]);
        if (selectedCharacterKey !== characterKey || requestVersion !== mvpReadVersion) return;
        mvpLimitEl.value = String(archive?.limit ?? 20);
        const character = characterCatalog.find(item => item.key === characterKey);
        const option = [...characterEl.options].find(item => item.value === characterKey);
        if (character && option) {
          character.mvpArchive = archive;
          option.textContent = characterOptionText(character);
        }
        apply(battles, true);
      } catch (error) {
        if (selectedCharacterKey === characterKey && requestVersion === mvpReadVersion) {
          document.querySelector("#mvp-archive-summary").textContent = "MVP 索引讀取失敗：" + error.message;
        }
      }
    }, 250);
  } catch (error) {
    if (selectedCharacterKey === characterKey && requestVersion === mvpReadVersion) {
      document.querySelector("#mvp-archive-summary").textContent = "MVP 索引讀取失敗：" + error.message;
    }
  }
}
let offset = 0;
let exhausted = false;
let loading = false;
let pendingReset = false;
let pendingAnimateNew = true;
let latestSavedAt = 0;
const pendingMvpRefreshKeys = new Set();
function selectCategoryTab(value) {
  selectedCategory = value;
  for (const btn of categoriesEl.children) {
    btn.setAttribute("aria-pressed", String(btn.dataset.category === value));
  }
  load(true);
}

function renderSessionSummary(rows) {
  if (!rows.length) {
    sessionSummaryEl.hidden = true;
    sessionSummaryEl.replaceChildren();
    for (const btn of categoriesEl.children) {
      btn.textContent = CombatLogs.categories[btn.dataset.category] ?? btn.dataset.category;
    }
    return;
  }
  const s = CombatLogs.summarizeDisplayedRows(rows);
  for (const btn of categoriesEl.children) {
    const key = btn.dataset.category;
    const base = CombatLogs.categories[key] ?? key;
    const cnt = s.categoryCounts[key] ?? 0;
    btn.textContent = key === "all" || cnt > 0 ? `${base} (${cnt})` : base;
  }

  const chips = [];
  const mkChip = (label, value, {cls = "", onClick = null} = {}) => {
    const el = document.createElement(onClick ? "button" : "span");
    if (onClick) {
      el.type = "button";
      el.onclick = onClick;
    }
    el.className = ["summary-chip", cls, onClick ? "is-clickable" : ""].filter(Boolean).join(" ");
    const st = document.createElement("strong");
    st.textContent = value;
    el.append(document.createTextNode(label + " "), st);
    return el;
  };

  if (s.spanMs > 0) chips.push(mkChip("跨度", CombatLogs.formatDuration(s.spanMs)));
  if (s.kills > 0) {
    chips.push(mkChip("擊殺", `${s.kills.toLocaleString("zh-TW")}` + (s.killsPerHour ? `（${s.killsPerHour.toLocaleString("zh-TW")}/時）` : "")));
  }
  if (s.baseExp > 0 || s.jobExp > 0) {
    const expStr = `B ${s.baseExp.toLocaleString("zh-TW")}` +
      (s.baseExpPerHour ? `（${s.baseExpPerHour.toLocaleString("zh-TW")}/時）` : "") +
      (s.jobExp > 0 ? ` / J ${s.jobExp.toLocaleString("zh-TW")}` : "");
    chips.push(mkChip("EXP", expStr));
  }
  if (s.lootCount > 0) {
    chips.push(mkChip("掉寶", `${s.lootCount}${s.cardCount ? `（含卡 ${s.cardCount}）` : ""}`, {
      cls: "is-loot",
      onClick: () => selectCategoryTab("loot"),
    }));
  }
  if (s.deaths > 0 || s.warnCount > 0) {
    chips.push(mkChip(s.deaths > 0 ? "死亡／警告" : "警告", s.deaths > 0 ? `${s.deaths} 死 / ${s.warnCount}` : String(s.warnCount), {
      cls: "is-warn",
      onClick: () => selectCategoryTab("warn"),
    }));
  }

  if (!chips.length) {
    sessionSummaryEl.hidden = true;
    sessionSummaryEl.replaceChildren();
    return;
  }
  sessionSummaryEl.hidden = false;
  sessionSummaryEl.replaceChildren(...chips);
}

function buildMatchContext() {
  return {
    characterKey: selectedCharacterKey,
    kind: kindEl.value,
    minTime: timeRangeLowerBound(),
    category: selectedCategory,
    mvpBattleId: selectedMvpBattleId,
    mvpOnly: mvpOnlyEl.checked,
    query: searchEl.value.trim().toLocaleLowerCase(),
  };
}

function matches(row, ctx = buildMatchContext()) {
  if (row.characterKey !== ctx.characterKey) return false;
  if (ctx.kind && row.kind !== ctx.kind) return false;
  if (ctx.minTime) {
    const rowTime = Number.isFinite(row.receivedAt) ? row.receivedAt : CombatLogs.eventTime(row);
    if (rowTime < ctx.minTime) return false;
  }
  if (ctx.category !== "all" && CombatLogs.category(row) !== ctx.category) return false;
  if (ctx.mvpBattleId && CombatLogs.battle(row, mvpBattles)?.id !== ctx.mvpBattleId) return false;
  if (ctx.mvpOnly && !CombatLogs.battle(row, mvpBattles)) return false;
  if (ctx.query) {
    const hay = [row.account, row.character, row.characterId, formatDisplayLineText(row)].join(" ").toLocaleLowerCase();
    if (!hay.includes(ctx.query)) return false;
  }
  return true;
}
function reconcileLogChildren(parent, wanted) {
  const keep = new Set(wanted);
  for (const node of [...parent.children]) if (!keep.has(node)) node.remove();
  let next = parent.firstElementChild;
  for (const node of wanted) {
    if (node === next) next = next.nextElementSibling;
    else parent.insertBefore(node, next);
  }
}

function renderLogRows(rows) {
  const articles = new Map([...rowsEl.querySelectorAll(".saved-log")].map(node => [node.dataset.recordId, node]));
  const sections = new Map([...rowsEl.querySelectorAll(".mvp-battle")].map(node => [node.dataset.renderKey, node]));
  const dividers = new Map([...rowsEl.querySelectorAll(".day-divider")].map(node => [node.dataset.day, node]));
  const queryRaw = searchEl.value;
  const textRenderKey = `${logEventLabelsVersion}:${monsterNamesVersion}:${queryRaw}`;
  const wanted = [];
  const sectionRows = new Map();
  let previousDay = "";
  let activeSection = null;
  for (const row of rows.slice().reverse()) {
    const eventAt = CombatLogs.eventTime(row);
    const receivedAt = Number.isFinite(row.receivedAt) ? row.receivedAt : eventAt;
    const day = CombatLogs.dayKey(receivedAt);
    if (day !== previousDay) {
      const divider = dividers.get(day) || document.createElement("div");
      divider.className = "day-divider";divider.dataset.day = day;
      divider.textContent = day + "（接收日期・台北時間）";
      wanted.push(divider);previousDay = day;activeSection = null;
    }
    let article = articles.get(row.id);
    if (!article) {
      article = document.createElement("article");
      article.className = "saved-log";article.dataset.recordId = row.id;
      const cat = CombatLogs.category(row);
      article.dataset.category = cat;
      if (row.tone) article.dataset.tone = row.tone;
      article.title = ["原始事件時間 " + formatTaipeiDateTime(eventAt), "接收時間 " + formatTaipeiDateTime(receivedAt), row.text, row.account, row.character || row.characterId, CombatLogs.categories[cat]].filter(Boolean).join(" · ");
      const caption = document.createElement("time");caption.className = "log-time";
      caption.dateTime = new Date(receivedAt).toISOString();
      caption.textContent = "[" + formatTaipeiTime(receivedAt) + "]";
      const text = document.createElement("pre");
      const translated = formatDisplayLineText(row);
      setHighlightedText(text, translated, queryRaw);
      article.dataset.textKey = textRenderKey;
      if (row.kind === "事件 JSON") {
        const details = document.createElement("details");
        const summary = document.createElement("summary");summary.textContent = row.event || "事件 JSON";
        details.append(summary, text);article.append(caption, details);
      } else article.append(caption, text);
    } else if (row.kind !== "事件 JSON" && article.dataset.textKey !== textRenderKey) {
      const text = article.querySelector(":scope > pre");
      if (text) {
        setHighlightedText(text, formatDisplayLineText(row), queryRaw);
        article.dataset.textKey = textRenderKey;
      }
    }
    const battle = CombatLogs.battle(row, mvpBattles);
    if (battle) {
      if (!activeSection || activeSection.dataset.battleId !== battle.id) {
        const key = day + ":" + battle.id + ":" + row.id;
        activeSection = sections.get(key) || document.createElement("section");
        activeSection.className = "mvp-battle";
        activeSection.dataset.battleId = battle.id;activeSection.dataset.renderKey = key;
        const headingText = battle.notice && (!battle.textContext || battle.startedAt === battle.endedAt)
          ? "MVP 訊息"
          : "MVP 戰鬥" + (battle.monsterName ? " · " + battle.monsterName : battle.monsterId != null ? " · " + CombatLogs.monsterName(battle.monsterId, monsterNamesMap) : "");
        if (!activeSection.firstElementChild) {
          const heading = document.createElement("h2");
          heading.className = "mvp-battle-heading";
          heading.title = "點此在右側開啟完整 MVP 對戰詳情";
          heading.textContent = headingText;
          heading.onclick = () => {
            const matched = filteredMvpEntries.find(item => item.battle.id === battle.id);
            if (matched) {
              openMvpBattleInRightPane(matched.battle, matched.meta, {switchTab: true});
            } else {
              const monsterName = battle.monsterName || (battle.monsterId != null ? CombatLogs.monsterName(battle.monsterId, monsterNamesMap) : "MVP 訊息");
              const when = battle.startedAt ? formatTaipeiDateTime(battle.startedAt) : "日期未記錄";
              const dur = battle.startedAt && battle.endedAt && battle.endedAt > battle.startedAt
                ? CombatLogs.formatDuration(battle.endedAt - battle.startedAt) : "";
              const character = battle.character || battle.characterId || "";
              const title = [when, character, monsterName, battle.result || "", dur].filter(Boolean).join(" · ");
              openMvpBattleInRightPane(battle, {monsterName, when, dur, character, result: battle.result || "", backfilled: Boolean(battle.backfilled), title}, {switchTab: true});
            }
          };
          activeSection.append(heading);
        } else if (activeSection.firstElementChild.textContent !== headingText) {
          activeSection.firstElementChild.textContent = headingText;
        }
        sectionRows.set(activeSection, [activeSection.firstElementChild]);
        wanted.push(activeSection);
      }
      sectionRows.get(activeSection).push(article);
    } else {wanted.push(article);activeSection = null;}
  }
  for (const [section, children] of sectionRows) reconcileLogChildren(section, children);
  reconcileLogChildren(rowsEl, wanted);
  renderSessionSummary(rows);
}

let lastCursorUpperTime = Number.MAX_SAFE_INTEGER;

async function load(reset = false, animateNew = false, refreshArchive = true) {
  await characterSettingsReady;
  if (loading) {
    if (reset) {
      pendingAnimateNew = pendingReset ? pendingAnimateNew && animateNew : animateNew;
      pendingReset = true;
    }
    return;
  }
  loading = true;
  moreEl.disabled = true;
  const previousTop = scrollEl.scrollTop;
  const previousHeight = scrollEl.scrollHeight;
  if (reset) {offset = 0; exhausted = false; lastCursorUpperTime = Number.MAX_SAFE_INTEGER;}
  const skip = offset;
  const seenIds = reset ? null : new Set(displayedRows.map(row => row.id));
  try {
    if (!selectedCharacterKey) {
      displayedRows = [];
      mvpBattles = [];
      mvpCharacterKey = "";
      renderMvpArchive();
      renderLiveMvp();
      renderLogRows(displayedRows);
      statusEl.textContent = "請選擇角色";
      moreEl.hidden = true;
      return;
    }
    const key = selectedCharacterKey;
    if (mvpCharacterKey !== key) {mvpBattles = []; lastMvpBattlesSig = "";}
    const ctx = buildMatchContext();
    const selected = mvpBattles.find(battle => battle.id === ctx.mvpBattleId);
    const result = await VaultLogs.withCharacterTx(key, ["logs"], "readonly", (transaction, done) => {
      const store = transaction.objectStore("logs");
      const useKindIndex = !selected && Boolean(ctx.kind) && store.indexNames.contains("characterKindReceivedAt");
      const indexName = selected ? "characterEventAt" : useKindIndex ? "characterKindReceivedAt" : "characterReceivedAt";
      const minTime = selected ? (selected.startedAt ?? 0) : ctx.minTime;
      const maxTime = selected ? (selected.endedAt ?? selected.startedAt) : lastCursorUpperTime;
      const range = useKindIndex
        ? IDBKeyRange.bound([key, ctx.kind, minTime], [key, ctx.kind, maxTime])
        : IDBKeyRange.bound([key, minTime], [key, maxTime]);
      const request = store.index(indexName).openCursor(range, "prev");
      const found = [];
      let reachedEnd = false;
      let nextUpper = lastCursorUpperTime;
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) {reachedEnd = true; done({found, reachedEnd, nextUpper}); return;}
        const value = cursor.value;
        if ((!seenIds || !seenIds.has(value.id)) && matches(value, ctx)) {
          found.push(value);
          const t = selected ? CombatLogs.eventTime(value) : (Number.isFinite(value.receivedAt) ? value.receivedAt : CombatLogs.eventTime(value));
          if (Number.isFinite(t)) nextUpper = t;
          if (found.length >= 200) {done({found, reachedEnd, nextUpper}); return;}
        }
        cursor.continue();
      };
    });
    if (key !== selectedCharacterKey) return;
    if (result.reachedEnd) exhausted = true;
    if (Number.isFinite(result.nextUpper)) lastCursorUpperTime = result.nextUpper;
    const rows = result.found;
    offset += rows.length;
    displayedRows = reset ? rows : displayedRows.concat(rows);
    if (!animateNew) for (const row of displayedRows) revealedLogIds.add(row.id);
    renderLogRows(displayedRows);
    statusEl.textContent = offset ? "目前顯示 " + offset + " 筆" : "目前篩選沒有紀錄";
    if (autoScrollEl.checked) scrollEl.scrollTop = scrollEl.scrollHeight;
    else scrollEl.scrollTop = reset ? previousTop : previousTop + scrollEl.scrollHeight - previousHeight;
    moreEl.hidden = exhausted;
    startLinePlayback();
    if (refreshArchive && (reset || skip === 0)) refreshMvpArchive(selectedCharacterKey);
  } catch (error) {statusEl.textContent = "讀取失敗：" + error.message;}
  finally {
    loading = false; moreEl.disabled = false;
    if (pendingReset) {
      const animate = pendingAnimateNew;
      pendingReset = false;pendingAnimateNew = true;
      load(true, animate);
    }
  }
}

function canAppendLiveRows() {
  return autoScrollEl.checked && offset <= 200 && !selectedMvpBattleId && !mvpOnlyEl.checked && !searchEl.value.trim();
}

function appendReceivedRows(incoming) {
  const selected = characterCatalog.find(character => character.key === selectedCharacterKey);
  const current = incoming.flatMap(row => {
    if (row.characterKey === selectedCharacterKey) return [row];
    if (selected?.character && row.character === selected.character) return [{...row, characterKey: selectedCharacterKey}];
    return [];
  });
  if (!current.length) return false;
  if (!lastSavedCharacterKey) lastSavedCharacterKey = selectedCharacterKey;
  if (recordingEl.checked) {
    latestSavedAt = Math.max(latestSavedAt, ...current.map(row => row.receivedAt || 0));
  }
  if (current.some(row => CombatLogs.mvpIndexRelevant(row))) pendingMvpRefreshKeys.add(selectedCharacterKey);
  if (!canAppendLiveRows()) {
    document.querySelector("#latest").textContent = "回到最新（有新訊息）";
    return true;
  }
  const known = new Set(displayedRows.map(row => row.id));
  const added = current.filter(row => !known.has(row.id) && matches(row));
  if (added.length) {
    const addedIds = new Set(added.map(row => row.id));
    displayedRows = CombatLogs.mergeLiveRowsDescending(displayedRows, added, 200);
    offset = displayedRows.length;
    for (const row of displayedRows) if (!addedIds.has(row.id)) revealedLogIds.add(row.id);
    renderLogRows(displayedRows);
    statusEl.textContent = "目前顯示 " + offset + " 筆" + (!recordingEl.checked ? "（即時預覽・未開啟保存）" : "");
    scrollEl.scrollTop = scrollEl.scrollHeight;
    startLinePlayback();
  }
  document.querySelector("#latest").textContent = "回到最新";
  return true;
}

function refreshPendingMvpArchive(key) {
  if (!pendingMvpRefreshKeys.delete(key)) return;
  refreshMvpArchive(key);
}

async function appendLiveRows(since) {
  await characterSettingsReady;
  if (loading || !selectedCharacterKey || !canAppendLiveRows()) return false;
  loading = true;
  moreEl.disabled = true;
  try {
    const key = selectedCharacterKey;
    const kindFilter = kindEl.value;
    const incoming = await VaultLogs.withCharacterTx(key, ["logs"], "readonly", (tx, done) => {
      const store = tx.objectStore("logs");
      const useKindIndex = Boolean(kindFilter) && store.indexNames.contains("characterKindReceivedAt");
      const start = Math.max(0, since || 0);
      const range = useKindIndex
        ? IDBKeyRange.bound([key, kindFilter, start], [key, kindFilter, Number.MAX_SAFE_INTEGER])
        : IDBKeyRange.bound([key, start], [key, Number.MAX_SAFE_INTEGER]);
      const request = store.index(useKindIndex ? "characterKindReceivedAt" : "characterReceivedAt").openCursor(range, "prev");
      const found = [];
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) {done(found);return;}
        found.push(cursor.value);
        if (found.length >= 200) {done(found);return;}
        cursor.continue();
      };
    });
    if (key !== selectedCharacterKey || !canAppendLiveRows()) return false;
    appendReceivedRows(incoming);
    if (incoming.some(row => CombatLogs.mvpIndexRelevant(row))) pendingMvpRefreshKeys.add(key);
    refreshPendingMvpArchive(key);
    return true;
  } catch (error) {
    statusEl.textContent = "增量讀取失敗：" + error.message;
    return false;
  } finally {
    loading = false;
    moreEl.disabled = false;
  }
}
chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type !== "ro-vault:logs-received" || sender.id !== chrome.runtime.id || !Array.isArray(message.rows)) return;
  appendReceivedRows(message.rows);
});
document.querySelector("#refresh").onclick = () => load(true);
document.querySelector("#latest").onclick = () => {
  selectedMvpBattleId = "";selectedCategory = "all";
  for (const category of categoriesEl.children) category.setAttribute("aria-pressed", String(category.dataset.category === "all"));
  mvpOnlyEl.checked = false;searchEl.value = "";searchClearEl.hidden = true;kindEl.value = "遊戲文字";timeRangeEl.value = "0";
  document.querySelector("#latest").textContent = "回到最新";
  autoScrollEl.checked = true;saveViewerPrefs();setRightTab("live");load(true);
};
moreEl.onclick = () => load();
kindEl.onchange = () => {saveViewerPrefs();load(true);};

function formatVisibleRowsAsText() {
  return displayedRows.slice().reverse().map(row => {
    const ts = formatTaipeiDateTime(Number.isFinite(row.receivedAt) ? row.receivedAt : CombatLogs.eventTime(row));
    const txt = formatDisplayLineText(row);
    return `[${ts}] ${txt}`;
  }).join("\n");
}

document.querySelector("#copy-visible").onclick = async event => {
  if (!displayedRows.length) {statusEl.textContent = "目前沒有可複製的紀錄";return;}
  try {
    await navigator.clipboard.writeText(formatVisibleRowsAsText());
    const orig = event.target.textContent;
    event.target.textContent = "已複製";
    setTimeout(() => {event.target.textContent = orig;}, 1400);
    statusEl.textContent = `已複製目前顯示的 ${displayedRows.length} 筆紀錄`;
  } catch (error) {statusEl.textContent = "複製失敗：" + error.message;}
};

document.querySelector("#export-text").onclick = event => {
  if (!displayedRows.length) {statusEl.textContent = "目前沒有可匯出的紀錄";return;}
  const name = characterCatalog.find(c => c.key === selectedCharacterKey)?.character || "角色";
  const url = URL.createObjectURL(new Blob([formatVisibleRowsAsText() + "\n"], {type: "text/plain;charset=utf-8"}));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `RO-LOG-${name}-${CombatLogs.dayKey(Date.now())}.txt`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};
document.querySelector("#export").onclick = async event => {
  event.target.disabled = true;
  try {
    const key = selectedCharacterKey;
    if (!key) return;
    const chunks = await VaultLogs.withCharacterTx(key, ["logs"], "readonly", (tx, done) => {
      const parts = [];
      const request = tx.objectStore("logs").index("eventAt").openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) {done(parts);return;}
        if (cursor.value.characterKey === key) parts.push(JSON.stringify(cursor.value) + "\n");
        cursor.continue();
      };
    }, true);
    const url = URL.createObjectURL(new Blob(chunks, {type: "application/x-ndjson;charset=utf-8"}));
    const anchor = document.createElement("a");anchor.href = url;
    anchor.download = "RO-LOG-" + (characterCatalog.find(character => character.key === key)?.character || "角色") + "-" + CombatLogs.dayKey(Date.now()) + ".jsonl";
    anchor.click();setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch(error) {statusEl.textContent = "匯出失敗：" + error.message;}
  finally {event.target.disabled = false;}
};
load(true);

let lastStorageUsageCheck = 0;
function formatStorageBytes(bytes) {
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(units.length - 1, bytes > 0 ? Math.floor(Math.log(bytes) / Math.log(1024)) : 0);
  return new Intl.NumberFormat("zh-TW", {maximumFractionDigits: index ? 1 : 0})
    .format(bytes / 1024 ** index) + " " + units[index];
}

async function refreshStorageUsage(force = false) {
  if (!force && Date.now() - lastStorageUsageCheck < 15000) return;
  lastStorageUsageCheck = Date.now();
  const element = document.querySelector("#storage-usage");
  try {
    const estimate = await navigator.storage?.estimate?.();
    const usage = estimate?.usage;
    element.textContent = Number.isFinite(usage) && usage >= 0
      ? "本機占用（估算） " + formatStorageBytes(usage)
      : "瀏覽器未提供占用容量";
  } catch {
    element.textContent = "目前無法取得占用容量";
  }
}

let lastSavedRevision = "";
let lastSavedCharacterKey = "";
async function refreshCaptureStatus() {
  refreshStorageUsage();
  const element = document.querySelector("#capture-status");
  try {
    await characterSettingsReady;
    if (Date.now() - lastCatalogRefresh >= 15000) {
      const previous = selectedCharacterKey;
      await refreshCharacterCatalog(false);
      if (previous !== selectedCharacterKey) {revealedLogIds.clear();load(true);}
    }
    const requestedCharacterKey = selectedCharacterKey;
    refreshLiveMvp();
    const local = await VaultLogs.stats(requestedCharacterKey);
    let status;
    try {
      status = await chrome.runtime.sendMessage({type: "ro-vault:log-status"});
      if (!status?.ok) throw new Error(status?.error || "無法連接紀錄服務");
    } catch (error) {
      reloadExtensionEl.hidden = false;
      element.textContent = "本機已保存 " + local.count + " 筆。背景紀錄服務未回應：" + error.message + "。請確認已重新載入 " + RECORDER_VERSION + " 版擴充。";
      return;
    }
    if (requestedCharacterKey !== selectedCharacterKey) return;
    const errors = status.captures.filter(capture => capture.error);
    const outdated = status.recorderVersion !== RECORDER_VERSION || errors.some(capture => /version.*less than|VersionError|版本/i.test(capture.error));
    reloadExtensionEl.hidden = !outdated;
    const saved = local.lastSavedAt ? "，最後保存 " + new Date(local.lastSavedAt).toLocaleString("zh-TW") : "";
    const selected = characterCatalog.find(character => character.key === selectedCharacterKey);
    if (!recordLimitEl.disabled && requestedCharacterKey) recordLimitEl.value = String(local.limit);
    element.textContent = (selected?.character || "請選角色") + " · " + (recordingEl.checked ? "記錄中" : "未開啟記錄") + " · 此角色 " + local.count.toLocaleString() + " / " + local.limit.toLocaleString() + " 筆" + saved +
      (status.captures.length ? "，監看 " + status.captures.length + " 個遊戲分頁" : "，請開啟遊戲分頁") +
      (outdated ? "。背景程式仍是舊版，請按「重新載入擴充」後重開紀錄頁。" : "") +
      (errors.length ? "。保存錯誤：" + errors.map(capture => capture.error).join(" / ") : "");
    const revision = selectedCharacterKey + ":" + local.count + ":" + local.lastSavedAt;
    if (lastSavedCharacterKey !== selectedCharacterKey) {
      lastSavedCharacterKey = selectedCharacterKey;
      latestSavedAt = local.lastSavedAt;
      lastSavedRevision = revision;
    } else if (!lastSavedRevision) {
      latestSavedAt = Math.max(latestSavedAt, local.lastSavedAt);
      lastSavedRevision = revision;
    } else if (lastSavedRevision !== revision) {
      if (local.lastSavedAt && local.lastSavedAt <= latestSavedAt) {
        lastSavedRevision = revision;
        refreshPendingMvpArchive(selectedCharacterKey);
      } else if (canAppendLiveRows()) {
        if (await appendLiveRows(latestSavedAt)) {
          latestSavedAt = local.lastSavedAt;
          lastSavedRevision = revision;
        }
      } else {
        document.querySelector("#latest").textContent = "回到最新（有新訊息）";
        latestSavedAt = local.lastSavedAt;
        lastSavedRevision = revision;
      }
    }
  } catch (error) {element.textContent = "保存狀態讀取失敗：" + error.message;}
}
refreshCaptureStatus();
let statusRefreshBusy = false;
setInterval(async () => {
  if (document.visibilityState === "hidden" || statusRefreshBusy) return;
  statusRefreshBusy = true;
  try {await refreshCaptureStatus();} finally {statusRefreshBusy = false;}
}, 3000);
setInterval(() => {
  if (document.visibilityState !== "hidden" && liveMvpContext?.state) renderLiveMvp();
}, 15000);
