const { AccountVault, RouteApply } = globalThis;
const preview = new URLSearchParams(location.search).has("preview");

const listEl = document.querySelector("#list");
const listCountEl = document.querySelector("#list-count");
const toastEl = document.querySelector("#toast");
const routeApplyEl = document.querySelector("#route-apply");
const routeZipInputEl = document.querySelector("#route-zip-input");
const vaultBackupInputEl = document.querySelector("#vault-backup-input");
const accountSearchEl = document.querySelector("#account-search");


const state = {
  profiles: [],
  teams: [],
  viewTeam: "",
  current: null,
  toast: "",
  confirm: null,
  menuId: null,
  query: "",
  pendingTeam: "",
  awaitingTeam: false,
  scrollToActive: false,
  renamingTeam: false,
  routePack: null,
  routeRoles: {},
  routeApplied: {},
  routeTargetCharKey: "",
  routeLastLiveChar: "",
  routeBusy: false,
  routeCollapsed: false,
  routeStatus: "",
  routeStatusTone: "",
};

function isGameUrl(url) {
  if (typeof url !== "string" || !url.startsWith(AccountVault.SITE)) return false;
  try {
    return !new URL(url).pathname.startsWith("/info");
  } catch {
    return false;
  }
}

let awaitTimer = null;

function watchAwaitingAccount() {
  if (awaitTimer || !state.awaitingTeam) return;
  const started = Date.now();
  awaitTimer = setInterval(() => {
    if (!state.awaitingTeam || Date.now() - started > 10 * 60 * 1000) {
      clearInterval(awaitTimer);
      awaitTimer = null;
      return;
    }
    refresh().catch(() => {});
  }, 1500);
}

function guard(work) {
  return () => {
    Promise.resolve(work()).catch((error) => setToast(error.message || String(error)));
  };
}

function el(tag, attrs, children) {
  const node = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([key, value]) => {
    if (key === "class") node.className = value;
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (value != null) node.setAttribute(key, value);
  });
  (children || []).forEach((child) => {
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  });
  return node;
}

function formatTime(value) {
  return new Intl.DateTimeFormat("zh-TW", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(value);
}

let toastTimer = null;

function setToast(message, durationMs = 6000) {
  clearTimeout(toastTimer);
  toastTimer = null;
  state.toast = message;
  toastEl.textContent = message;
  toastEl.classList.remove("show");
  if (!message) return;
  void toastEl.offsetWidth;
  toastEl.classList.add("show");
  if (durationMs > 0) {
    toastTimer = setTimeout(() => {
      if (state.toast === message) {
        state.toast = "";
        toastEl.textContent = "";
        toastEl.classList.remove("show");
      }
    }, durationMs);
  }
}

toastEl.addEventListener("click", () => setToast("", 0));

async function readPageSnapshot() {
  const localStorageData = {};
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key) continue;
    localStorageData[key] = localStorage.getItem(key);
  }
  const sessionStorageData = {};
  try {
    for (let index = 0; index < sessionStorage.length; index += 1) {
      const key = sessionStorage.key(index);
      if (!key || key.startsWith("ro-ext:")) continue;
      sessionStorageData[key] = sessionStorage.getItem(key);
    }
  } catch (error) {}
  let me = null;
  let characters = null;
  let status = 0;
  let characterError = "";
  try {
    const meResponse = await fetch("/api/auth/me", { credentials: "same-origin" });
    status = meResponse.status;
    if (meResponse.ok) me = await meResponse.json();
  } catch (error) {
    return { localStorageData, status, error: String(error && error.message ? error.message : error) };
  }
  try {
    const characterResponse = await fetch("/api/characters", { credentials: "same-origin" });
    if (characterResponse.ok) characters = await characterResponse.json();
  } catch (error) {
    characterError = String(error && error.message ? error.message : error);
  }
  let altCharacters = [];
  let partyLeader = null;
  const primary = characters && Array.isArray(characters.characters) ? characters.characters : [];
  const seed = primary.find((character) => character && character.id != null);
  const fetchParty = async (charId) => {
    const partyResponse = await fetch(`/api/characters/${encodeURIComponent(charId)}/party`, { credentials: "same-origin" });
    if (!partyResponse.ok) return null;
    return partyResponse.json();
  };
  let seedParty = null;
  if (seed) {
    try {
      const partyData = await fetchParty(seed.id);
      if (partyData && Array.isArray(partyData.own)) altCharacters = partyData.own;
      if (partyData && partyData.party) seedParty = partyData.party;
    } catch (error) {
      altCharacters = [];
    }
  }
  const ownById = new Map();
  for (const ch of [...primary, ...altCharacters]) {
    if (ch && ch.id != null && !ownById.has(String(ch.id))) ownById.set(String(ch.id), ch);
  }
  const extractLeader = (partyObj) => {
    if (!partyObj || partyObj.leaderId == null) return null;
    const leaderChar = ownById.get(String(partyObj.leaderId));
    if (!leaderChar) return null;
    return {
      leaderId: leaderChar.id,
      leaderName: String(leaderChar.name || "").trim(),
      partyId: partyObj.id ?? null,
      partyName: String(partyObj.name || "").trim(),
      expShare: partyObj.expShare === "even" ? "even" : "each",
      itemShare: partyObj.itemShare === "random" ? "random" : "each",
    };
  };
  partyLeader = extractLeader(seedParty);
  if (!partyLeader && altCharacters.length) {
    const checkedPartyIds = new Set(seedParty?.id != null ? [String(seedParty.id)] : []);
    let extraChecks = 0;
    for (const alt of altCharacters) {
      if (extraChecks >= 2) break;
      if (!alt || alt.id == null || alt.partyId == null) continue;
      const pid = String(alt.partyId);
      if (checkedPartyIds.has(pid)) continue;
      checkedPartyIds.add(pid);
      extraChecks += 1;
      try {
        const partyData = await fetchParty(alt.id);
        partyLeader = extractLeader(partyData?.party);
        if (partyLeader) break;
      } catch {}
    }
  }
  const readActiveChar = () => {
    if (document.querySelector('ul[aria-label="角色列表"]')) return "";
    const captions = document.querySelectorAll(".xp-title .caption");
    for (const caption of captions) {
      const text = caption && caption.textContent ? caption.textContent.trim() : "";
      const match = text.match(/^.+? - \[([^\]]+)\]\s+.+?\s+Lv\.\d+\s*\/\s*Job\s+\d+$/) || text.match(/^P文字冒險Q - \[([^\]]+)\]/);
      if (match && match[1]) return match[1].trim().slice(0, 24);
    }
    const avatar = document.querySelector(".ui2-avatar [aria-label]");
    const avatarLabel = avatar ? String(avatar.getAttribute("aria-label") || "").trim() : "";
    const avatarMatch = avatarLabel.match(/^(.+?)\s*的形象$/);
    if (avatarMatch && avatarMatch[1]) return avatarMatch[1].trim().slice(0, 24);
    const narrowName = document.querySelector('.ui2-mstatus button[aria-label="打開完整狀態"] b');
    if (narrowName) {
      let text = "";
      for (const child of narrowName.childNodes) {
        if (child.nodeType === 3) text += child.nodeValue || "";
      }
      if (text.trim()) return text.trim().slice(0, 24);
    }
    const casinoSub = document.querySelector(".cz-brand-sub");
    const casinoName = casinoSub && casinoSub.textContent ? casinoSub.textContent.trim() : "";
    if (casinoName) return casinoName.slice(0, 24);
    return "";
  };
  return {
    localStorageData,
    sessionStorageData,
    me,
    characters,
    altCharacters,
    partyLeader,
    charactersKnown: Boolean(characters && Array.isArray(characters.characters)),

    activeCharacterName: readActiveChar(),
    status,
    error: characterError,
  };
}

async function enterSavedCharacter(rawTargetName) {
  const clean = (s) => String(s || "").trim();
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const directText = (node) => {
    if (!node) return "";
    let out = "";
    for (const child of node.childNodes) {
      if (child.nodeType === 3) out += child.nodeValue || "";
    }
    return out.trim();
  };
  const isVisible = (el) => {
    if (!el) return false;
    if (el.hidden || el.closest("[hidden]")) return false;
    if (typeof el.getClientRects === "function" && el.getClientRects().length === 0) return false;
    return true;
  };
  const readCurrentPlayingName = () => {
    if (document.querySelector('ul[aria-label="角色列表"]')) return "";
    const captions = document.querySelectorAll(".xp-title .caption");
    for (const caption of captions) {
      const text = clean(caption && caption.textContent);
      const match = text.match(/^.+? - \[([^\]]+)\]\s+.+?\s+Lv\.\d+\s*\/\s*Job\s+\d+$/) || text.match(/^P文字冒險Q - \[([^\]]+)\]/);
      if (match && match[1]) return clean(match[1]);
    }
    const avatar = document.querySelector(".ui2-avatar [aria-label]");
    const avatarLabel = clean(avatar && avatar.getAttribute("aria-label"));
    const avatarMatch = avatarLabel.match(/^(.+?)\s*的形象$/);
    if (avatarMatch && avatarMatch[1]) return clean(avatarMatch[1]);
    const narrowName = document.querySelector('.ui2-mstatus button[aria-label="打開完整狀態"] b');
    const narrowText = directText(narrowName);
    if (narrowText) return narrowText;
    const casinoName = clean(document.querySelector(".cz-brand-sub")?.textContent);
    if (casinoName) return casinoName;
    return "";
  };
  const findCharItem = (target) => {
    const list = document.querySelector('ul[aria-label="角色列表"]');
    if (!list) return { onSelect: false };
    const items = list.querySelectorAll(":scope > li");
    for (const li of items) {
      const primary = directText(li.querySelector(".font-bold"));
      const moveBtn = li.querySelector('button[aria-label^="把「"]');
      const moveLabel = clean(moveBtn && moveBtn.getAttribute("aria-label"));
      const fallbackMatch = moveLabel.match(/^把「(.+)」往/);
      const fallback = fallbackMatch && fallbackMatch[1] ? clean(fallbackMatch[1]) : "";
      if ((primary || fallback) === target) {
        const btn = li.querySelector("button.xp-btn.primary");
        if (!btn) return { onSelect: true, found: true, disabled: true, reason: "找不到進入按鈕。" };
        if (btn.disabled) return { onSelect: true, found: true, disabled: true, reason: "這個角色目前無法進入（可能資料異常或處理中）。" };
        return { onSelect: true, found: true, disabled: false, button: btn };
      }
    }
    return { onSelect: true, found: false, itemCount: items.length };
  };
  const findLeaveButton = () => {
    const labels = ["換角色", "返回選角", "回到角色選擇", "返回角色選擇"];
    const buttons = Array.from(document.querySelectorAll("button")).filter((btn) => !btn.disabled);
    for (const label of labels) {
      const exact = buttons.find((btn) => clean(btn.textContent) === label && isVisible(btn));
      if (exact) return exact;
    }
    for (const label of labels) {
      const any = buttons.find((btn) => clean(btn.textContent) === label);
      if (any) return any;
    }
    return null;
  };

  const target = clean(rawTargetName);
  if (!target) return { ok: false, reason: "缺少角色名稱。" };

  const deadline = Date.now() + 12000;
  let clickedLeave = false;
  let openedNarrowHelp = false;
  let selectSeenAt = 0;

  while (Date.now() < deadline) {
    const sel = findCharItem(target);
    if (sel.onSelect) {
      if (sel.found) {
        if (sel.disabled) return { ok: false, disabled: true, reason: sel.reason };
        sel.button.click();
        return { ok: true, switched: true, name: target };
      }
      if (!selectSeenAt) selectSeenAt = Date.now();
      if (sel.itemCount > 0 && Date.now() - selectSeenAt >= 800) {
        return { ok: false, notFound: true, reason: `選角畫面找不到「${target}」。` };
      }
      await sleep(120);
      continue;
    }
    if (document.querySelector('input[type="password"]')) {
      return { ok: false, loggedOut: true, reason: "目前尚未登入遊戲。" };
    }
    if (!clickedLeave) {
      if (readCurrentPlayingName() === target) {
        return { ok: true, alreadyPlaying: true, name: target };
      }
      const leaveBtn = findLeaveButton();
      if (leaveBtn) {
        leaveBtn.click();
        clickedLeave = true;
        await sleep(150);
        continue;
      }
      if (!openedNarrowHelp && document.querySelector(".ui2-narrow")) {
        const helpBtn = document.querySelector('button[aria-label="說明"]');
        if (helpBtn && !helpBtn.disabled) {
          if (helpBtn.getAttribute("aria-pressed") !== "true") helpBtn.click();
          openedNarrowHelp = true;
          await sleep(150);
          continue;
        }
      }
    }
    await sleep(150);
  }
  return { ok: false, reason: "等待角色選擇畫面逾時，請在遊戲分頁確認目前狀態。" };
}

function waitForTabComplete(tabId, { checkImmediately = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(onUpdated);
      resolve(ok);
    };
    const onUpdated = (id, info) => {
      if (id === tabId && info.status === "complete") finish(true);
    };
    const timer = setTimeout(() => finish(false), 20000);
    chrome.tabs.onUpdated.addListener(onUpdated);
    if (checkImmediately && chrome.tabs.get) {
      chrome.tabs.get(tabId).then((tab) => {
        if (tab && tab.status === "complete") finish(true);
      }).catch(() => {});
    }
  });
}

const memory = {
  profiles: [],
  teams: [],
  viewTeam: "",
  pendingTeam: "",
  awaitingTeam: false,
  scene: "alpha",
  routeApplyPack: null,
  routeCharacterRoles: {},
  routeAppliedBatches: {},
};

const previewScenes = {
  alpha: {
    loggedIn: true,
    account: null,
    accountId: 900001,
    characters: [
      { id: 1, name: "範例角色 A", baseLv: 60, jobLv: 50, job: "lord_knight", jobLabel: "職業 A", running: true },
      { id: 2, name: "範例角色 B", baseLv: 65, jobLv: 50, job: "high_priest", jobLabel: "職業 B", running: true },
    ],
    partyLeader: { leaderId: 1, leaderName: "範例角色 A", partyId: 1, partyName: "主隊推王", expShare: "even", itemShare: "random" },
    cookies: [{ name: "session", value: "alpha-session", domain: "playpq.com", hostOnly: true, path: "/", secure: true, httpOnly: true, sameSite: "lax" }],
    localStorageData: { "ro-idle:display": "{\"fontSize\":14}" },
    activeCharacterName: "範例角色 A",
  },
  beta: {
    loggedIn: true,
    account: null,
    accountId: 900002,
    characters: [{ id: 3, name: "範例角色 C", baseLv: 61, job: "blacksmith", jobLabel: "職業 C", running: false }],
    partyLeader: null,
    cookies: [{ name: "session", value: "beta-session", domain: "playpq.com", hostOnly: true, path: "/", secure: true, httpOnly: true, sameSite: "lax" }],
    localStorageData: { "ro-idle:display": "{\"fontSize\":16}" },
  },
  signedOut: {
    loggedIn: false,
    account: null,
    accountId: null,
    characters: [],
    cookies: [{ name: "ro_lb2", value: "lb", domain: "playpq.com", hostOnly: true, path: "/", secure: true, httpOnly: true, sameSite: "no_restriction" }],
    localStorageData: {},
  },
};

async function snapshotFromScene(scene) {
  const fingerprint = await AccountVault.fingerprintCookies(scene.cookies);
  return {
    loggedIn: scene.loggedIn,
    account: scene.account,
    accountId: scene.accountId,
    characters: scene.characters,
    cookies: scene.cookies,
    localStorageData: scene.localStorageData,
    cookieCount: scene.cookies.length,
    storageCount: Object.keys(scene.localStorageData).length,
    fingerprint,
    tabCount: 1,
    activeCharacterName: scene.activeCharacterName || "",
    partyLeader: scene.partyLeader ? { ...scene.partyLeader } : null,
    error: scene.loggedIn ? "" : "這個分頁目前沒有登入。",
  };
}

const chromeApi = {
  async loadVault() {
    const stored = await chrome.storage.local.get({
      profiles: [],
      teams: [],
      viewTeam: "",
      pendingTeam: "",
      awaitingTeam: false,
      routeApplyPack: null,
      routeCharacterRoles: {},
      routeAppliedBatches: {},
    });
    return {
      profiles: stored.profiles.map(AccountVault.googleAccountOnly),
      teams: stored.teams,
      viewTeam: stored.viewTeam,
      pendingTeam: stored.pendingTeam,
      awaitingTeam: stored.awaitingTeam,
      routeApplyPack: stored.routeApplyPack || null,
      routeCharacterRoles: stored.routeCharacterRoles && typeof stored.routeCharacterRoles === "object" ? stored.routeCharacterRoles : {},
      routeAppliedBatches: stored.routeAppliedBatches && typeof stored.routeAppliedBatches === "object" ? stored.routeAppliedBatches : {},
    };
  },
  async saveVault(vault) {
    await chrome.storage.local.set({
      profiles: vault.profiles.map(AccountVault.googleAccountOnly),
      teams: vault.teams,
      viewTeam: vault.viewTeam,
      pendingTeam: vault.pendingTeam || "",
      awaitingTeam: Boolean(vault.awaitingTeam),
    });
  },
  async saveRouteState(patch) {
    const payload = {};
    if (Object.prototype.hasOwnProperty.call(patch, "routePack")) payload.routeApplyPack = patch.routePack;
    if (Object.prototype.hasOwnProperty.call(patch, "routeRoles")) payload.routeCharacterRoles = patch.routeRoles;
    if (Object.prototype.hasOwnProperty.call(patch, "routeApplied")) payload.routeAppliedBatches = patch.routeApplied;
    if (Object.keys(payload).length) await chrome.storage.local.set(payload);
  },
  async readCurrent(targetTab, storeId) {
    const tabs = await chrome.tabs.query({ url: `${AccountVault.SITE}*` });
    const activeTabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const isGameTab = (item) => {
      if (!item || !item.url || !item.url.startsWith(AccountVault.SITE)) return false;
      try { return !new URL(item.url).pathname.startsWith("/info"); } catch { return true; }
    };
    const tab = targetTab
      || activeTabs.find(isGameTab)
      || tabs.find(isGameTab)
      || activeTabs.find((item) => item.url && item.url.startsWith(AccountVault.SITE))
      || tabs[0];
    if (tab?.incognito) throw new Error("請使用一般視窗。");
    if (tab && storeId == null) {
      storeId = (await chrome.cookies.getAllCookieStores()).find(s => s.tabIds.includes(tab.id))?.id;
      if (storeId == null) throw new Error("找不到遊戲 Cookie 儲存區。");
    }
    const cookies = AccountVault.durableCookies((await AccountVault.listSiteCookies()).filter(cookie => cookie.storeId === storeId));
    if (!tab || tab.id == null) {
      return {
        loggedIn: false,
        account: null,
        accountId: null,
        characters: [],
        cookies,
        localStorageData: {},
        cookieCount: cookies.length,
        storageCount: 0,
        fingerprint: await AccountVault.fingerprintCookies(cookies),
        tabCount: tabs.length,
        tabId: null,
        partyLeader: null,
        error: "請先打開 playpq.com。",
      };
    }
    const [injected] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readPageSnapshot });
    const snapshot = injected && injected.result ? injected.result : {};
    const loggedIn = snapshot.status === 200;
    const provider = AccountVault.pickProvider(snapshot.me) || "discord";
    const accountId = AccountVault.pickAccountId(snapshot.me);

    return {
      loggedIn,
      account: (AccountVault.isGoogleAccount({provider}) ? AccountVault.pickGoogleAccount(snapshot.me) : AccountVault.pickAccount(snapshot.me)) || null,
      accountId,
      provider,
      characters: AccountVault.pickCharacters(AccountVault.combineCharacters(snapshot.characters, snapshot.altCharacters)),
      partyLeader: snapshot.partyLeader || null,
      charactersKnown: snapshot.charactersKnown === true,
      cookies,
      localStorageData: snapshot.localStorageData || {},
      sessionStorageData: snapshot.sessionStorageData || {},
      cookieCount: cookies.length,
      storageCount: Object.keys(snapshot.localStorageData || {}).length,
      fingerprint: await AccountVault.fingerprintCookies(cookies),
      tabCount: tabs.length,
      tabId: tab.id,
      activeCharacterName: typeof snapshot.activeCharacterName === "string" ? snapshot.activeCharacterName.trim().slice(0, 24) : "",
      error: snapshot.error || (loggedIn ? "" : "這個分頁目前沒有登入。"),
    };
  },
  async applyProfile(profile) { await fillCredentials(profile); return {}; },
  async openFreshLogin() { await chrome.tabs.create({url:AccountVault.SITE,active:true}); },
};

async function buildPreviewProfiles() {
  const alphaPrint = await AccountVault.fingerprintCookies(previewScenes.alpha.cookies);
  const cast = [
    ["範例角色 A", "lord_knight", "職業 A"],
    ["範例角色 B", "rogue", "職業 B"],
    ["範例角色 C", "rogue", "職業 C"],
    ["範例角色 D", "hunter", "職業 D"],
    ["範例角色 E", "monk", "職業 E"],
  ];
  const squads = ["主隊", "練功隊", "倉庫隊"];
  return Array.from({ length: 24 }, (_, index) => {
    const number = String(index + 1).padStart(2, "0");
    const [name, job, jobLabel] = cast[index % cast.length];
    const accountId = 900001 + index;
    return {
      id: `preview-${number}`,
      name: `範例帳號 ${number}`,
      account: `demo_user_${number}`,
      accountId,
      characters: index === 0
        ? previewScenes.alpha.characters.map((ch) => ({ ...ch }))
        : index === 4 ? [] : index === 2 ? [
        { id: 201, name, baseLv: 42, jobLv: 18, job, jobLabel, running: true },
        { id: 202, name: "測試角色 A", baseLv: 30, jobLv: 24, job: "thief", jobLabel: "職業 1", running: true },
        { id: 203, name: "測試角色 B", baseLv: 12, jobLv: 8, job: "novice", jobLabel: "職業 2", running: false },
        { id: 204, name: "測試角色 C", baseLv: 55, jobLv: 40, job: "assassin", jobLabel: "職業 3", running: false },
        { id: 205, name: "測試角色 D", baseLv: 7, jobLv: 3, job: "novice", jobLabel: "職業 2", running: false },
      ] : [{ id: index + 1, name, baseLv: 40 + (index % 21), jobLv: 10 + (index % 40), job, jobLabel, running: index % 5 === 0 }],
      cookies: index === 0
        ? previewScenes.alpha.cookies
        : [{ name: "session", value: `session-${number}`, domain: "playpq.com", hostOnly: true, path: "/", secure: true, httpOnly: true, sameSite: "lax" }],
      localStorageData: {},
      fingerprint: index === 0 ? alphaPrint : `fp-${number}`,
      team: squads[Math.floor(index / 8)],
      jobLabel: jobLabel,
      pinned: index === 2 || index === 11,
      createdAt: Date.now() - index * 1000,
      updatedAt: Date.now() - index * 1000,
    };
  });
}

const previewApi = {
  async loadVault() {
    if (!memory.profiles.length) {
      memory.profiles = await buildPreviewProfiles();
      memory.teams = ["主隊", "練功隊", "倉庫隊"];
      memory.viewTeam = "主隊";
    }
    return {
      profiles: memory.profiles,
      teams: memory.teams,
      viewTeam: memory.viewTeam,
      pendingTeam: memory.pendingTeam || "",
      awaitingTeam: Boolean(memory.awaitingTeam),
      routeApplyPack: memory.routeApplyPack,
      routeCharacterRoles: memory.routeCharacterRoles,
      routeAppliedBatches: memory.routeAppliedBatches,
    };
  },
  async saveVault(vault) {
    memory.profiles = vault.profiles;
    memory.teams = vault.teams;
    memory.viewTeam = vault.viewTeam;
    memory.pendingTeam = vault.pendingTeam || "";
    memory.awaitingTeam = Boolean(vault.awaitingTeam);
  },
  async saveRouteState(patch) {
    if (Object.prototype.hasOwnProperty.call(patch, "routePack")) memory.routeApplyPack = patch.routePack;
    if (Object.prototype.hasOwnProperty.call(patch, "routeRoles")) memory.routeCharacterRoles = patch.routeRoles;
    if (Object.prototype.hasOwnProperty.call(patch, "routeApplied")) memory.routeAppliedBatches = patch.routeApplied;
  },
  async readCurrent() {
    return snapshotFromScene(previewScenes[memory.scene]);
  },
  async applyProfile(profile, chosenCharacter) {
    const match = Object.entries(previewScenes).find(([, scene]) => scene.accountId != null && scene.accountId === profile.accountId);
    if (match) {
      memory.scene = match[0];
      previewScenes[match[0]].activeCharacterName = chosenCharacter ? (chosenCharacter.name || "") : "";
    } else {
      memory.scene = "custom";
      previewScenes.custom = {
        loggedIn: true,
        account: profile.account,
        accountId: profile.accountId,
        characters: profile.characters,
        cookies: profile.cookies,
        localStorageData: profile.localStorageData || {},
        activeCharacterName: chosenCharacter ? (chosenCharacter.name || "") : "",
      };
    }
    if (chosenCharacter) return { tabCount: 1, entered: chosenCharacter.name || "", select: false };
    return { tabCount: 1, entered: "", select: true };
  },
  async openFreshLogin() {
    memory.scene = "signedOut";
  },
};

const api = preview ? previewApi : chromeApi;

function activeProfile() {
  if (!state.current) return null;
  return AccountVault.findLoginProfile(state.profiles, state.current);
}

function characterJobLabel(character) {
  const key = character && typeof character.job === "string" ? character.job.trim() : "";
  const named = key ? AccountVault.jobName(key) : "";
  if (named) return named;
  const stored = cleanLabel(character && character.jobLabel, 16);
  const storedNamed = stored ? AccountVault.jobName(stored) : "";
  if (storedNamed) return storedNamed;
  if (stored && stored !== key) return stored;
  return stored;
}

function labelFromCharacters(characters) {
  const list = Array.isArray(characters) ? characters : [];
  const chosen = list.find((character) => character && character.running) || list[0];
  if (!chosen) return { name: "", jobLabel: "" };
  return {
    name: cleanLabel(chosen.name, 24),
    jobLabel: cleanLabel(characterJobLabel(chosen), 16),
  };
}

function shownAccount(profile) {
  const account = cleanLabel(profile && profile.account, 24);
  if (account && !account.startsWith("編號")) return account;
  const name = cleanLabel(profile && profile.name, 24);
  const characterNames = (profile && profile.characters || []).map((character) => cleanLabel(character && character.name, 24));
  if (name && name !== "未命名帳號" && name !== "帳號未記錄" && !name.startsWith("編號") && !characterNames.includes(name)) return name;
  return "";
}

function shownLabel(profile) {
  return cleanLabel(profile && profile.label, 24);
}

function mentionName(profile) {
  return shownLabel(profile) || cleanLabel(profile && profile.account, 24) || "這個帳號";
}

function playingCharacterName() {
  return cleanLabel(state.current && state.current.activeCharacterName, 24);
}

function shownJob(profile) {
  return labelFromCharacters(profile.characters).jobLabel || cleanLabel(characterJobLabel({ job: "", jobLabel: profile && profile.jobLabel }), 16);
}

function characterCaption(character) {
  const name = (character && character.name) || "未命名";
  const job = characterJobLabel(character);
  const level = character && character.baseLv != null ? `Lv.${character.baseLv}` : "";
  const jobLevel = character && character.jobLv != null ? `Job ${character.jobLv}` : "";
  const stats = [job, level].filter(Boolean).join(" ");
  const tail = [stats, jobLevel].filter(Boolean).join(" / ");
  return tail ? `[${name}] ${tail}` : `[${name}]`;
}

function shownDetail(profile) {
  const list = Array.isArray(profile.characters) ? profile.characters : [];
  const running = list.filter((character) => character && character.running).length;
  return `${list.length} 隻角色 · ${running} 隻掛機中`;
}

function cleanLabel(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function orderedTeams() {
  const names = [];
  state.teams.forEach((team) => {
    const name = cleanLabel(team, 16);
    if (name && !names.includes(name)) names.push(name);
  });
  state.profiles.forEach((profile) => {
    const name = cleanLabel(profile.team, 16);
    if (name && !names.includes(name)) names.push(name);
  });
  return names;
}

function profileHaystack(profile) {
  const characters = (profile.characters || [])
    .map((character) => `${character.name || ""} ${character.jobLabel || ""} ${character.job || ""}`)
    .join(" ");
  return `${shownLabel(profile)} ${shownJob(profile)} ${profile.team || ""} ${profile.account || ""} ${profile.accountId ?? ""} ${characters}`.toLowerCase();
}

function compareProfiles(a, b) {
  if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
  const leftOrder = Number.isFinite(a.sortOrder) ? a.sortOrder : null;
  const rightOrder = Number.isFinite(b.sortOrder) ? b.sortOrder : null;
  if (leftOrder !== null || rightOrder !== null) {
    const fallback = Number.MAX_SAFE_INTEGER;
    if ((leftOrder ?? fallback) !== (rightOrder ?? fallback)) return (leftOrder ?? fallback) - (rightOrder ?? fallback);
  }
  const left = shownLabel(a) || String(a.account || "");
  const right = shownLabel(b) || String(b.account || "");
  return left.localeCompare(right, "zh-Hant", { numeric: true, sensitivity: "base" });
}

function withoutSortOrder(profile) {
  const {sortOrder, ...rest} = profile;
  return rest;
}

function visibleProfiles() {
  const query = state.query.trim().toLowerCase();
  return state.profiles
    .filter((profile) => !state.viewTeam || profile.team === state.viewTeam)
    .filter((profile) => !query || profileHaystack(profile).includes(query))
    .sort(compareProfiles);
}

let teamTabKey = "";

function renderTeamTabs() {
  const teams = orderedTeams();
  if (state.viewTeam && !teams.includes(state.viewTeam)) state.viewTeam = "";
  const key = `${state.viewTeam}\n${teams.join("\n")}`;
  const bar = document.querySelector("#team-tabs");
  if (key === teamTabKey && bar.childElementCount) return;
  teamTabKey = key;
  const allTab = el("button", {
    class: state.viewTeam ? "tab" : "tab on",
    type: "button",
    role: "tab",
    onClick: () => selectTeam(""),
  }, ["全部"]);
  const tabs = [allTab];
  teams.forEach((team) => {
    const on = state.viewTeam === team;
    const button = el("button", {
      class: on ? "tab on" : "tab",
      type: "button",
      role: "tab",
      title: "拖動可調整順序",
      onClick: () => {
        if (suppressTeamClick) {
          suppressTeamClick = false;
          return;
        }
        selectTeam(team);
      },
    }, [team]);
    if (!on) {
      bindTeamDrag(button);
      tabs.push(button);
      return;
    }
    const wrap = el("div", { class: "tab-wrap" }, [
      button,
      el("span", { class: "tab-tools" }, [
        el("button", {
          class: "tab-rename",
          type: "button",
          title: "改名",
          draggable: "false",
          onDragStart: (event) => event.preventDefault(),
          onClick: () => openTeamRename(),
        }, ["改"]),
        el("button", {
          class: "tab-x",
          type: "button",
          title: "移除這隊",
          draggable: "false",
          onDragStart: (event) => event.preventDefault(),
          onClick: () => askRemoveTeam(team),
        }, ["×"]),
      ]),
    ]);
    bindTeamDrag(wrap, team);
    tabs.push(wrap);
  });
  const addTab = el("button", {
    class: "tab add",
    type: "button",
    title: "建立隊伍",
    onClick: () => {
      const form = document.querySelector("#team-form");
      form.hidden = false;
      document.querySelector("#team-name").focus();
    },
  }, ["＋"]);
  tabs.push(addTab);
  bar.replaceChildren(...tabs);
  bindTeamEdge(allTab, "after");
  bindTeamEdge(addTab, "before");
  renderTeamConfirm();
  renderTeamRename();
}

let teamDragName = "";
let teamDragMoved = false;
let suppressTeamClick = false;

function teamTabNodes() {
  return [...document.querySelectorAll("#team-tabs [data-team]")];
}

function bindTeamDrag(node, team) {
  const name = team || node.textContent.trim();
  node.dataset.team = name;
  node.draggable = true;
  node.addEventListener("dragstart", onTeamDragStart);
  node.addEventListener("dragover", onTeamDragOver);
  node.addEventListener("drop", onTeamDrop);
  node.addEventListener("dragend", onTeamDragEnd);
}

function bindTeamEdge(node, place) {
  node.addEventListener("dragover", (event) => {
    if (!teamDragName) return;
    event.preventDefault();
    const dragged = teamTabNodes().find((item) => item.dataset.team === teamDragName);
    if (!dragged) return;
    if (place === "after" && node.nextSibling !== dragged) {
      node.after(dragged);
      teamDragMoved = true;
    }
    if (place === "before" && dragged.nextSibling !== node) {
      node.before(dragged);
      teamDragMoved = true;
    }
  });
  node.addEventListener("drop", onTeamDrop);
}

function onTeamDragStart(event) {
  const team = event.currentTarget.dataset.team;
  if (!team) {
    event.preventDefault();
    return;
  }
  teamDragName = team;
  teamDragMoved = false;
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", team);
  event.currentTarget.classList.add("dragging");
}

function onTeamDragOver(event) {
  if (!teamDragName) return;
  event.preventDefault();
  const target = event.currentTarget;
  const dragged = teamTabNodes().find((item) => item.dataset.team === teamDragName);
  if (!dragged || dragged === target) return;
  const rect = target.getBoundingClientRect();
  const before = event.clientX < rect.left + rect.width / 2;
  const reference = before ? target : target.nextSibling;
  if (reference === dragged) return;
  target.parentElement.insertBefore(dragged, reference);
  teamDragMoved = true;
}

function onTeamDrop(event) {
  event.preventDefault();
}

function onTeamDragEnd(event) {
  event.currentTarget.classList.remove("dragging");
  const moved = teamDragMoved;
  teamDragName = "";
  teamDragMoved = false;
  if (!moved) return;
  suppressTeamClick = true;
  const names = teamTabNodes().map((item) => item.dataset.team);
  persist({ teams: names }).catch((error) => setToast(error.message || String(error)));
}

function renderTeamConfirm() {
  const box = document.querySelector("#team-confirm");
  const removing = state.confirm && state.confirm.type === "remove-team" ? state.confirm.team : "";
  box.replaceChildren();
  if (!removing) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  const count = state.profiles.filter((profile) => profile.team === removing).length;
  box.append(el("p", null, [count
    ? `移除「${removing}」？這 ${count} 個帳號會留在清單，改到「全部」。`
    : `移除「${removing}」？這隊目前沒有帳號。`]));
  box.append(el("div", { class: "card-actions" }, [
    el("button", { class: "btn tiny danger", type: "button", onClick: guard(() => removeTeam(removing)) }, ["移除隊伍"]),
    el("button", { class: "btn tiny", type: "button", onClick: () => { state.confirm = null; renderTeamConfirm(); } }, ["取消"]),
  ]));
}

function openTeamRename() {
  if (!state.viewTeam) return;
  state.renamingTeam = true;
  document.querySelector("#team-form").hidden = true;
  renderTeamRename();
  const input = document.querySelector("#team-rename-name");
  input.focus();
  input.select();
}

function renderTeamRename() {
  const form = document.querySelector("#team-rename");
  const input = document.querySelector("#team-rename-name");
  if (!form || !input) return;
  if (!state.viewTeam || !state.renamingTeam) {
    form.hidden = true;
    return;
  }
  form.hidden = false;
  if (document.activeElement !== input) input.value = state.viewTeam;
}

async function renameTeam(name) {
  const from = state.viewTeam;
  const next = cleanLabel(name, 16);
  if (!from) return;
  if (!next) {
    setToast("請輸入隊伍名稱。");
    return;
  }
  if (next === from) return;
  if (orderedTeams().includes(next)) {
    setToast(`「${next}」已經有了。`);
    return;
  }
  const teams = orderedTeams().map((team) => (team === from ? next : team));
  const profiles = state.profiles.map((profile) => (profile.team === from ? { ...profile, team: next } : profile));
  state.renamingTeam = false;
  await persist({
    teams,
    profiles,
    viewTeam: next,
  }, `已把隊伍改成「${next}」。`);
}

function selectTeam(team) {
  if (team === state.viewTeam && !(state.confirm && state.confirm.type === "remove-team")) return;
  state.renamingTeam = false;
  state.confirm = state.confirm && state.confirm.type === "remove-team" ? null : state.confirm;
  persist({ viewTeam: team }).catch((error) => setToast(error.message || String(error)));
}

function askRemoveTeam(team) {
  state.confirm = { type: "remove-team", team };
  renderTeamConfirm();
}

async function removeTeam(team) {
  const teams = orderedTeams().filter((name) => name !== team);
  const profiles = state.profiles.map((profile) => (profile.team === team ? { ...profile, team: "" } : profile));
  state.confirm = null;
  await persist({
    teams,
    profiles,
    viewTeam: state.viewTeam === team ? "" : state.viewTeam,
  }, `已移除「${team}」。帳號改到「全部」。`);
}

function characterViewKey(profile) {
  const live = Boolean(state.current?.loggedIn && activeProfile()?.id === profile.id);
  const playing = live ? playingCharacterName() : "";
  const batchId = state.routePack ? state.routePack.batchId : "";
  return (profile.characters || []).map((character) => {
    const inUse = Boolean(playing) && cleanLabel(character && character.name, 24) === playing;
    const key = RouteApply ? RouteApply.characterKey(character) : "";
    const role = key ? (state.routeRoles[key] || "") : "";
    const applied = Boolean(batchId && key && state.routeApplied[key]?.batchId === batchId);
    return `${live}:${character.id}:${characterCaption(character)}\n${character && character.running ? 1 : 0}\n${inUse ? 1 : 0}\n${role}\n${applied ? 1 : 0}`;
  }).join("\n");
}

function renderProfileRow(profile) {
  const isActive = Boolean(activeProfile() && activeProfile().id === profile.id);
  const row = el("article", { class: isActive ? "row active" : "row" });
  row.dataset.profileId = profile.id;
  row.dataset.active = isActive ? "true" : "false";
  row.dataset.chars = characterViewKey(profile);
  const head = el("header", { class: "row-head" });
  const titleChildren = [el("span", { class: "row-title" }, [shownLabel(profile) || shownAccount(profile) || profile.name])];
  if (isActive) titleChildren.push(el("span", { class: "badge live-acct" }, ["登入中"]));
  const title = el("span", { class: "row-name" }, titleChildren);
  head.append(el("button", {
    class: profile.pinned ? "icon-btn on" : "icon-btn",
    type: "button",
    title: profile.pinned ? "取消釘選" : "釘選到最上面",
    "data-pin": "1",
    onClick: guard(() => togglePin(profile)),
  }, [profile.pinned ? "★" : "☆"]));
  head.append(el("div", { class: "row-main" }, [title]));
  head.append(el("span", { class: "row-count" }, [shownDetail(profile)]));
  const actions = el("div", { class: "row-actions" });
  if (AccountVault.isGoogleAccount(profile)) {
    actions.append(el("span", {
      class: "google-account-icon",
      title: "Google 帳號（手動登入）",
      "aria-label": "Google 帳號",
    }, ["G"]));
  } else {
    actions.append(el("button", {
      class: "btn tiny switch",
      type: "button",
      title: "還原 playpq.com 登入並重新載入所有遊戲分頁",
      onClick: () => requestSwitch(profile),
    }, ["切換"]));
  }
actions.append(el("button", {
    class: "icon-btn",
    type: "button",
    title: "更多",
    onClick: () => toggleMenu(profile),
  }, ["⋯"]));
  head.append(actions);
  row.append(head);
  if ((profile.characters || []).length) row.append(renderCharacterList(profile));
  if (state.menuId === profile.id || (state.confirm && state.confirm.id === profile.id)) {
    const menu = el("div", { class: "row-menu" });
    if (state.confirm && state.confirm.id === profile.id) menu.append(renderConfirm(profile));
    else {
      const labelInput = el("input", {
        type: "text",
        maxlength: "24",
        value: profile.label || "",
        placeholder: "可留空",
      });
      const teamSelect = el("select", {}, [
        el("option", { value: "" }, ["未分隊"]),
        ...orderedTeams().map((team) => el("option", { value: team }, [team])),
      ]);
      teamSelect.value = profile.team || "";
      menu.append(el("div", { class: "menu-fields" }, [
        el("label", { class: "field" }, ["顯示名稱", labelInput]),
        el("label", { class: "field" }, ["隊伍", teamSelect]),
      ]));
      menu.append(el("div", {class:"card-actions"}, [
        el("button", {class:"btn tiny primary", type:"button", onClick:guard(async () => {
          state.menuId = null;
          const profiles = state.profiles.map(item => item.id === profile.id
            ? {...item, label: cleanLabel(labelInput.value, 24), team: teamSelect.value} : item);
          await persist({profiles}, "已保存帳號設定。");
        })}, ["保存"]),
      ]));
      const move = profileMoveState(profile);
      menu.append(el("div", { class: "card-actions sort-actions" }, [
        el("span", { class: "sort-label" }, ["排序位置"]),
        el("button", {
          class: "btn tiny",
          type: "button",
          title: "在目前隊伍中上移",
          ...(move.up ? {} : { disabled: "" }),
          onClick: guard(() => moveProfile(profile, -1)),
        }, ["上移"]),
        el("button", {
          class: "btn tiny",
          type: "button",
          title: "在目前隊伍中下移",
          ...(move.down ? {} : { disabled: "" }),
          onClick: guard(() => moveProfile(profile, 1)),
        }, ["下移"]),
      ]));
      menu.append(el("div", { class: "card-actions" }, [
        el("button", { class: "btn tiny danger", type: "button", onClick: () => askDelete(profile) }, ["刪除"]),
      ]));
    }
    row.append(menu);
  }
  return row;
}

function renderCharacterList(profile) {
  const isLiveAcctProfile = Boolean(state.current?.loggedIn && activeProfile()?.id === profile.id);
  const playing = isLiveAcctProfile ? playingCharacterName() : "";
  const isGoogle = AccountVault.isGoogleAccount(profile);
  const list = el("div", { class: "char-list" });
  (profile.characters || []).forEach((character) => {
    const charName = cleanLabel(character && character.name, 24);
    const inUse = Boolean(playing) && charName === playing;
    const enterTitle = inUse
      ? `目前已使用「${charName}」，點擊切回遊戲分頁`
      : isLiveAcctProfile
        ? `點擊快速切換到「${charName}」`
        : isGoogle
          ? "Google 帳號需先手動登入後再切角"
          : `點擊切換到「${mentionName(profile)}」並進入「${charName}」`;
    const row = el("div", { class: inUse ? "char-row in-use" : "char-row" });
    const enter = el("button", {
      class: "char-enter",
      type: "button",
      title: enterTitle,
      onClick: () => requestEnter(profile, character),
    }, character.running ? [
      el("span", { class: "idle-dot", title: "掛機中" }),
    ] : []);
    const name = el("span", { class: "char-name" }, [
      el("span", { class: "char-caption" }, [characterCaption(character)]),
    ]);
    if (inUse) name.append(el("span", { class: "badge using" }, ["使用中"]));
    if (RouteApply) {
      const charKey = RouteApply.characterKey(character);
      const savedRole = charKey ? state.routeRoles[charKey] : "";
      const applied = Boolean(state.routePack && charKey && state.routeApplied[charKey]?.batchId === state.routePack.batchId);
      if (savedRole) {
        name.append(el("span", { class: "badge route-role", title: `記住的巡迴身分：${RouteApply.roleLabel(savedRole)}` }, [RouteApply.roleShort(savedRole)]));
      }
      if (applied) {
        name.append(el("span", { class: "badge route-applied", title: "已套用目前匯入的巡迴配置包" }, ["✓ 已套用"]));
      }
    }
    enter.append(name);
    row.append(enter);
    const rowBtns = [];
    if (isLiveAcctProfile && character.id != null && charName) {
      rowBtns.push(el("button", {
        class: "btn tiny char-qc-btn char-studio-btn",
        type: "button",
        title: `將「${charName}」的角色資料匯入 Studio 試算 DPS`,
        "aria-label": `匯入 Studio ${charName}`,
        onClick: guard(() => openCharacterStudio(profile.id, character.id, charName)),
      }, ["⚔︎"]));
    }
    if (isLiveAcctProfile && character.id != null && globalThis.QuickConfigUI) {
      rowBtns.push(el("button", {
        class: "btn tiny char-qc-btn",
        type: "button",
        title: `快速設定「${character.name || character.id}」的掛機配置`,
        "aria-label": `快速設定 ${character.name || character.id}`,
        onClick: () => openQuickConfigFor(character),
      }, ["⚙"]));
    }
    if (character.name) {
      rowBtns.push(el("button", {
        class: "btn tiny copy",
        type: "button",
        title: "複製角色名稱",
        onClick: guard(() => copyText(character.name)),
      }, ["複製"]));
    }
    if (rowBtns.length) {
      row.append(el("span", { class: "char-row-actions" }, rowBtns));
    }
    list.append(row);
  });
  return list;
}

function renderAddAccount(team) {
  return el("button", {class:"btn add-team", type:"button", onClick:guard(() => changeSession(null, team))},
    ["用 Discord 加入另一個帳號"]);
}

function renderTeamBlock(team, profiles) {
  const block = el("section", { class: "team-block" });
  if (!state.viewTeam) block.append(el("h3", { class: "team-label" }, [team]));
  if (!profiles.length) {
    block.append(el("p", { class: "empty" }, [
      state.query.trim() ? `沒有符合「${state.query.trim()}」的帳號。` : "這一隊還沒有帳號。",
    ]));
  } else {
    profiles.forEach((profile) => block.append(renderProfileRow(profile)));
  }
  block.append(renderAddAccount(team));
  return block;
}

let listStructure = "";

function listStructureKey() {
  const shown = visibleProfiles();
  const teams = state.viewTeam ? [state.viewTeam] : orderedTeams();
  const blocks = [];
  teams.forEach((team) => {
    const ids = shown.filter((profile) => profile.team === team).map((profile) => profile.id);
    if (!state.viewTeam && state.query.trim() && !ids.length) return;
    blocks.push(`${team}:${ids.join(",")}`);
  });
  const loose = state.viewTeam ? [] : shown.filter((profile) => !cleanLabel(profile.team, 16)).map((profile) => profile.id);
  const confirm = state.confirm ? `${state.confirm.type}:${state.confirm.id || ""}:${state.confirm.team || ""}` : "";
  return JSON.stringify({ blocks, loose, menu: state.menuId || "", confirm, view: state.viewTeam, query: state.query });
}

function expectedIds() {
  const shown = visibleProfiles();
  const teams = state.viewTeam ? [state.viewTeam] : orderedTeams();
  const ids = [];
  teams.forEach((team) => {
    const teamIds = shown.filter((profile) => profile.team === team).map((profile) => profile.id);
    if (!state.viewTeam && state.query.trim() && !teamIds.length) return;
    ids.push(...teamIds);
  });
  if (!state.viewTeam) ids.push(...shown.filter((profile) => !cleanLabel(profile.team, 16)).map((profile) => profile.id));
  return ids;
}

function patchProfileRow(row, profile) {
  const isActive = Boolean(activeProfile() && activeProfile().id === profile.id);
  row.classList.toggle("active", isActive);
  row.dataset.active = isActive ? "true" : "false";
  const title = row.querySelector(".row-title");
  const titleText = shownLabel(profile) || shownAccount(profile) || profile.name;
  if (title && title.textContent !== titleText) title.textContent = titleText;
  const rowName = row.querySelector(".row-name");
  if (rowName) {
    const badge = rowName.querySelector(".badge.live-acct");
    if (isActive && !badge) rowName.append(el("span", { class: "badge live-acct" }, ["登入中"]));
    else if (!isActive && badge) badge.remove();
  }
  const count = row.querySelector(".row-count");
  const detail = shownDetail(profile);
  if (count && count.textContent !== detail) count.textContent = detail;
  const pin = row.querySelector("[data-pin]");
  if (pin) {
    const mark = profile.pinned ? "★" : "☆";
    if (pin.textContent !== mark) {
      pin.textContent = mark;
      pin.classList.toggle("on", Boolean(profile.pinned));
      pin.title = profile.pinned ? "取消釘選" : "釘選到最上面";
    }
  }
  const key = characterViewKey(profile);
  if (row.dataset.chars === key) return;
  row.dataset.chars = key;
  const existing = row.querySelector(".char-list");
  const next = (profile.characters || []).length ? renderCharacterList(profile) : null;
  if (existing && next) existing.replaceWith(next);
  else if (existing) existing.remove();
  else if (next) {
    const menu = row.querySelector(".row-menu");
    if (menu) menu.before(next);
    else row.append(next);
  }
}

function renderList() {
  const scrollTop = listEl.scrollTop;
  const structure = listStructureKey();
  const ids = expectedIds();
  const currentIds = [...listEl.querySelectorAll("[data-profile-id]")].map((node) => node.dataset.profileId);
  const sameShape = structure === listStructure && ids.length === currentIds.length && ids.every((id, index) => id === currentIds[index]);
  const shown = visibleProfiles();
  const teams = state.viewTeam ? [state.viewTeam] : orderedTeams();
  const pool = state.viewTeam
    ? state.profiles.filter((profile) => profile.team === state.viewTeam).length
    : state.profiles.length;
  listCountEl.textContent = !pool && !state.viewTeam
    ? ""
    : (shown.length === pool && !state.query.trim() ? `${pool} 個` : `${shown.length} / ${pool}`);
  if (sameShape && listEl.childElementCount) {
    ids.forEach((id) => {
      const profile = state.profiles.find((item) => item.id === id);
      const row = listEl.querySelector(`[data-profile-id="${CSS.escape(id)}"]`);
      if (profile && row) patchProfileRow(row, profile);
    });
    return;
  }
  listStructure = structure;
  listEl.replaceChildren();
  if (!teams.length) {
    listEl.append(renderAddAccount(""));
  } else {
    teams.forEach((team) => {
      const profiles = shown.filter((profile) => profile.team === team);
      if (!state.viewTeam && state.query.trim() && !profiles.length) return;
      listEl.append(renderTeamBlock(team, profiles));
    });
    if (!listEl.childElementCount) {
      listEl.append(el("p", { class: "empty" }, [`沒有符合「${state.query.trim()}」的帳號。`]));
    }
  }
  if (!state.viewTeam) {
    const loose = shown.filter((profile) => !cleanLabel(profile.team, 16));
    if (loose.length) {
      const block = el("section", { class: "team-block" });
      block.append(el("h3", { class: "team-label" }, ["未分隊"]));
      loose.forEach((profile) => block.append(renderProfileRow(profile)));
      listEl.append(block);
    }
  }
  if (state.scrollToActive) {
    const activeRow = listEl.querySelector("[data-active='true']");
    if (activeRow) activeRow.scrollIntoView({ block: "nearest" });
    state.scrollToActive = false;
  } else {
    listEl.scrollTop = scrollTop;
  }
}

function renderConfirm(profile) {
  const deleting = state.confirm.type === "delete";
  const character = characterById(profile, state.confirm.characterId);
  const target = character && character.name ? character.name : profile.name;
  const box = el("div", { class: "confirm" });
  box.append(el("p", null, [deleting
    ? `從清單刪除「${profile.name}」？遊戲帳號不會被刪掉。`
    : `切換到「${target}」？這個瀏覽器的所有遊戲分頁都會變成這個帳號。`]));
  const actions = el("div", { class: "card-actions" });
  if (!deleting && state.current && state.current.loggedIn && !activeProfile()) {
    actions.append(el("button", { class: "btn", type: "button", onClick: guard(() => saveThenSwitch(profile)) }, ["先存再切換"]));
  }
  actions.append(el("button", {
    class: deleting ? "btn danger" : "btn primary",
    type: "button",
    onClick: guard(() => (deleting ? removeProfile(profile) : switchTo(profile, character))),
  }, [deleting ? "確定刪除" : "直接切換"]));
  actions.append(el("button", { class: "btn", type: "button", onClick: () => { state.confirm = null; renderList(); } }, ["取消"]));
  box.append(actions);
  return box;
}

let partyShareBusy = false;

async function updatePartyShare({ expShare, itemShare } = {}) {
  const leader = state.current?.partyLeader;
  if (!leader || leader.leaderId == null) {
    return { ok: false, error: "目前帳號沒有擔任隊伍隊長的角色。" };
  }
  if (partyShareBusy) return { ok: false, error: "隊伍分配更新中…" };
  const nextExp = expShare === "even" || expShare === "each" ? expShare : (leader.expShare === "even" ? "even" : "each");
  const nextItem = itemShare === "random" || itemShare === "each" ? itemShare : (leader.itemShare === "random" ? "random" : "each");
  if (nextExp === leader.expShare && nextItem === leader.itemShare) {
    return { ok: true, partyLeader: { ...leader } };
  }
  partyShareBusy = true;
  renderLiveIdentity();
  try {
    let resData = null;
    if (preview || !globalThis.chrome?.scripting) {
      if (previewScenes[memory.scene]?.partyLeader) {
        previewScenes[memory.scene].partyLeader.expShare = nextExp;
        previewScenes[memory.scene].partyLeader.itemShare = nextItem;
      }
      resData = { ok: true, party: { expShare: nextExp, itemShare: nextItem } };
    } else {
      const tab = await findActiveGameTab();
      const body = { expShare: nextExp, itemShare: nextItem };
      const leaderId = String(leader.leaderId);
      if (tab && tab.id != null && !tab.discarded) {
        try {
          const [inj] = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            args: [leaderId, body],
            func: async (id, payload) => {
              const r = await fetch(`/api/characters/${encodeURIComponent(id)}/party/settings`, {
                method: "POST",
                credentials: "same-origin",
                headers: { "content-type": "application/json", "x-ro-client": "1" },
                body: JSON.stringify(payload),
                signal: AbortSignal.timeout(10000),
              });
              const data = await r.json().catch(() => null);
              if (!r.ok) {
                const errMsg = data?.error?.message || data?.message || (typeof data?.error === "string" ? data.error : `HTTP ${r.status}`);
                return { ok: false, error: errMsg };
              }
              return { ok: true, party: data?.party || null };
            },
          });
          resData = inj?.result || null;
        } catch {
          resData = null;
        }
      }
      if (!resData) {
        const r = await fetch(`${AccountVault.SITE}api/characters/${encodeURIComponent(leaderId)}/party/settings`, {
          method: "POST",
          credentials: "include",
          headers: { "content-type": "application/json", "x-ro-client": "1" },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(10000),
        });
        const data = await r.json().catch(() => null);
        if (!r.ok) {
          const errMsg = data?.error?.message || data?.message || (typeof data?.error === "string" ? data.error : `HTTP ${r.status}`);
          resData = { ok: false, error: errMsg };
        } else {
          resData = { ok: true, party: data?.party || null };
        }
      }
    }
    if (!resData?.ok) {
      const msg = typeof resData?.error === "string" ? resData.error : (resData?.error?.message || "更新隊伍分配失敗。");
      setToast(msg);
      return { ok: false, error: msg };
    }
    const serverParty = resData.party;
    state.current.partyLeader = {
      ...leader,
      expShare: serverParty?.expShare === "even" || serverParty?.expShare === "each" ? serverParty.expShare : nextExp,
      itemShare: serverParty?.itemShare === "random" || serverParty?.itemShare === "each" ? serverParty.itemShare : nextItem,
    };
    setToast(`已更新隊伍分配（經驗${state.current.partyLeader.expShare === "even" ? "均分" : "各自"}／掉落${state.current.partyLeader.itemShare === "random" ? "隨機" : "各自"}）。`);
    return { ok: true, partyLeader: { ...state.current.partyLeader } };
  } catch (err) {
    const msg = err?.message || String(err);
    setToast(`更新隊伍分配失敗：${msg}`);
    return { ok: false, error: msg };
  } finally {
    partyShareBusy = false;
    renderLiveIdentity();
  }
}

function renderLiveIdentity() {
  const accountEl = document.querySelector("#live-account-name");
  const characterEl = document.querySelector("#live-character-name");
  const dotEl = document.querySelector("#live-status-dot");
  const noteEl = document.querySelector("#live-status-note");
  if (!accountEl || !characterEl) return;
  const current = state.current;
  let account = "讀取中…", character = "讀取中…";
  let dotState = "";
  let note = "";
  if (current) {
    if (!current.loggedIn) {
      account = current.error && /讀取失敗|Failed|fetch|permission/i.test(current.error) ? "無法讀取" : "未登入";
      character = "—";
      if (current.tabCount === 0 && account !== "無法讀取") account = "未開啟遊戲";
      if (account === "無法讀取") dotState = "warn";
    } else {
      const profile = activeProfile();
      dotState = profile ? "online" : "warn";
      const providerLabel = AccountVault.isGoogleAccount(current) ? "Google 帳號" : "帳號 ID";
      account = (profile && (shownLabel(profile) || profile.account)) || current.account || (current.accountId != null ? providerLabel + "：" + current.accountId : "已登入（帳號無法辨識）");
      character = current.activeCharacterName || "選角畫面（尚未進入角色）";
      if (!current.charactersKnown) note = "已登入，角色資料同步中，稍後自動重試。";
      else if (!profile) note = AccountVault.isGoogleAccount(current) ? "請改用 Discord 登入。" : "此登入帳號尚未加入帳號櫃。";
    }
  }
  accountEl.textContent = account;
  accountEl.title = account;
  characterEl.textContent = character;
  characterEl.title = character;
  if (dotEl) dotEl.dataset.state = dotState;
  if (noteEl) {
    noteEl.textContent = note;
    noteEl.hidden = !note;
  }
  const remember = document.querySelector("#remember-current");
  if (remember) {
    remember.hidden = !current?.loggedIn || AccountVault.isGoogleAccount(current) || Boolean(activeProfile());
  }
  const qcBtn = document.querySelector("#open-quick-config");
  if (qcBtn) {
    const canQc = Boolean(preview || (current?.loggedIn && liveApplyCharacters().length));
    qcBtn.disabled = !canQc;
    qcBtn.title = canQc
      ? "快速調整目前登入帳號下任一角色的掛機設定"
      : "請先開啟並登入 playpq.com 即可快速調整角色掛機設定";
  }
  const shareEl = document.querySelector("#live-party-share");
  if (shareEl) {
    const leader = current?.loggedIn ? current.partyLeader : null;
    if (!leader) {
      shareEl.hidden = true;
      shareEl.replaceChildren();
    } else {
      shareEl.hidden = false;
      const makeSeg = (opts, activeVal, onPick) => el("span", { class: "qc-seg" }, opts.map(([val, label]) =>
        el("button", {
          type: "button",
          class: `qc-seg-btn${activeVal === val ? " is-active" : ""}`,
          ...(partyShareBusy ? { disabled: "" } : {}),
          onClick: () => { if (activeVal !== val) updatePartyShare(onPick(val)); },
        }, [label])
      ));
      const tagTitle = `隊伍「${leader.partyName || "目前隊伍"}」・隊長：${leader.leaderName || "本帳號角色"}`;
      shareEl.replaceChildren(
        el("span", { class: "live-party-tag", title: tagTitle }, ["★ 隊伍"]),
        el("span", { class: "live-party-group" }, [
          el("span", { class: "live-party-lbl" }, ["經驗"]),
          makeSeg([["even", "均分"], ["each", "各自"]], leader.expShare, (v) => ({ expShare: v })),
        ]),
        el("span", { class: "live-party-group" }, [
          el("span", { class: "live-party-lbl" }, ["掉落"]),
          makeSeg([["random", "隨機"], ["each", "各自"]], leader.itemShare, (v) => ({ itemShare: v })),
        ]),
      );
    }
  }
}

function render() {
  renderLiveIdentity();
  renderRouteApply();
  renderTeamTabs();
  renderList();
}

let refreshInFlight = null;
let refreshQueued = false;
let playingHold = "";
let playingHoldTimer = 0;
let playingWatchTimer = 0;

function holdPlaying(name) {
  const next = cleanLabel(name, 24);
  if (!next) return;
  playingHold = next;
  clearTimeout(playingHoldTimer);
  clearInterval(playingWatchTimer);
  if (state.current) {
    state.current.activeCharacterName = next;
    render();
  }
  playingWatchTimer = setInterval(() => {
    if (!playingHold) {
      clearInterval(playingWatchTimer);
      return;
    }
    if (!refreshInFlight) refresh().catch(() => {});
  }, 2500);
  playingHoldTimer = setTimeout(() => {
    playingHold = "";
    clearInterval(playingWatchTimer);
    refresh().catch(() => {});
  }, 20000);
}

function notePlayingFromLive(liveName) {
  const live = cleanLabel(liveName, 24);
  if (!playingHold) return live;
  if (live === playingHold) {
    playingHold = "";
    clearTimeout(playingHoldTimer);
    clearInterval(playingWatchTimer);
    return live;
  }
  return playingHold;
}

function clearPlayingHold() {
  playingHold = "";
  clearTimeout(playingHoldTimer);
  clearInterval(playingWatchTimer);
}

async function refresh() {
  if (refreshInFlight) {
    refreshQueued = true;
    return refreshInFlight;
  }
  const run = (async () => {
    try {
      await refreshBody();
    } finally {
      refreshInFlight = null;
      if (refreshQueued) {
        refreshQueued = false;
        void refresh().catch(() => {});
      }
    }
  })();
  refreshInFlight = run;
  return run;
}

async function refreshBody() {
  if (await AccountVault.switchLocked()) return;
  const vault = await api.loadVault();
  state.profiles = vault.profiles;
  state.teams = Array.isArray(vault.teams) ? vault.teams : [];
  state.viewTeam = cleanLabel(vault.viewTeam, 16);
  state.pendingTeam = cleanLabel(vault.pendingTeam, 16);
  state.awaitingTeam = Boolean(vault.awaitingTeam);
  if (!state.routeBusy) {
    state.routePack = vault.routeApplyPack || null;
    state.routeRoles = vault.routeCharacterRoles && typeof vault.routeCharacterRoles === "object" ? vault.routeCharacterRoles : {};
    state.routeApplied = vault.routeAppliedBatches && typeof vault.routeAppliedBatches === "object" ? vault.routeAppliedBatches : {};
  }
  try {
    state.current = await api.readCurrent();
    if (state.current && playingHold) state.current.activeCharacterName = notePlayingFromLive(state.current.activeCharacterName);
  } catch (error) {
    state.current = {
      loggedIn: false,
      account: null,
      accountId: null,
      characters: [],
      cookies: [],
      localStorageData: {},
      cookieCount: 0,
      storageCount: 0,
      fingerprint: "",
      tabCount: 0,
      tabId: null,
      error: `讀取失敗：${error.message || error}`,
    };
  }
  const liveCharSig = `${state.current?.accountId ?? ""}:${cleanLabel(state.current?.activeCharacterName, 24)}`;
  if (liveCharSig !== state.routeLastLiveChar) {
    state.routeLastLiveChar = liveCharSig;
    state.routeTargetCharKey = "";
  }
  if (await AccountVault.switchLocked()) return;
  const captured = await captureAwaitingAccount();
  if (!captured) {
    const updated = await rememberLiveCharacters();
    if (!updated) render();
  }
  if (!sessionBusy) listEl.classList.remove("session-switching");
  if (state.awaitingTeam) watchAwaitingAccount();
}

async function captureAwaitingAccount() {
  if (await AccountVault.switchLocked()) return false;
  if (!state.awaitingTeam || !state.current || !state.current.loggedIn || AccountVault.isGoogleAccount(state.current) || !state.current.cookies.length || state.current.accountId == null) return false;
  const existing = activeProfile();
  if (existing) {
    await rememberCurrent();
    return true;
  }
  const profile = profileFromCurrent(null);
  await persist({
    profiles: [profile, ...state.profiles],
    pendingTeam: "",
    awaitingTeam: false,
  }, `已把「${profile.name}」放進${profile.team ? `「${profile.team}」` : "清單"}。`);
  return true;
}

async function rememberLiveCharacters() {
  if (await AccountVault.switchLocked()) return false;
  const active = activeProfile();
  if (!active || !state.current || !state.current.loggedIn) return false;
  if (active.accountId != null && state.current.accountId != null && String(active.accountId) !== String(state.current.accountId)) return false;
  if (AccountVault.isGoogleAccount(active)) {
    const updated = AccountVault.updateGoogleCharacters(active, state.current);
    if (updated === active) return false;
    await persist({profiles: state.profiles.map(item => item.id === active.id ? updated : item)});
    return true;
  }
  const known = state.current.charactersKnown === true;
  const characters = known ? (state.current.characters || []) : (active.characters || []);
  const account = active.account || cleanLabel(state.current.account, 64) || "";
  const label = labelFromCharacters(characters);
  const keptName = cleanLabel(active.name, 64);
  const provider = state.current.provider || active.provider || "";
  const name = account || (keptName && !keptName.startsWith("編號") ? keptName : "") || (provider === "google" ? "Google 帳號" : "帳號未記錄");
  const jobLabel = label.jobLabel || active.jobLabel || "";
  const localStorageData = AccountVault.keepAccountStorage(active.localStorageData, state.current.localStorageData, characters);
  const sessionStorageData = state.current.sessionStorageData || active.sessionStorageData || {};
  const fingerprint = state.current.fingerprint || active.fingerprint;
  const cookies = state.current.cookies && state.current.cookies.length ? state.current.cookies : active.cookies;
  const same = JSON.stringify(active.characters || []) === JSON.stringify(characters)
    && active.name === name
    && (active.account || "") === account
    && (active.provider || "") === provider
    && (active.jobLabel || "") === jobLabel
    && active.fingerprint === fingerprint
    && JSON.stringify(active.cookies || []) === JSON.stringify(cookies || [])
    && JSON.stringify(active.localStorageData || {}) === JSON.stringify(localStorageData)
    && JSON.stringify(active.sessionStorageData || {}) === JSON.stringify(sessionStorageData);
  if (same) return false;
  if (await AccountVault.switchLocked()) return false;
  const profiles = state.profiles.map((item) => (item.id === active.id ? {
    ...item,
    name,
    account: account || item.account || null,
    provider,
    jobLabel,
    characters,
    localStorageData,
    sessionStorageData,
    cookies,
    fingerprint,
    accountId: state.current.accountId != null ? state.current.accountId : item.accountId,
    updatedAt: Date.now(),
  } : item));
  await persist({ profiles });
  return true;
}

function profileFromCurrent(existing) {
  const now = Date.now();
  const label = labelFromCharacters(state.current.characters);
  const provider = state.current.provider || (existing && existing.provider) || "";
  const account = cleanLabel(state.current.account, 64) || existing?.account || "Discord #" + state.current.accountId;
  const keptName = cleanLabel(existing && existing.name, 64);
  const name = account || (keptName && !keptName.startsWith("編號") && keptName !== label.name ? keptName : "") || (provider === "google" ? "Google 帳號" : "帳號未記錄");
  return AccountVault.googleAccountOnly({
    id: existing ? existing.id : crypto.randomUUID(),
    name,
    jobLabel: label.jobLabel || (existing && existing.jobLabel) || "",
    pinned: existing ? Boolean(existing.pinned) : false,
    team: existing ? cleanLabel(existing.team, 16) : (state.awaitingTeam ? state.pendingTeam : state.viewTeam),
    account: account || null,
    provider,
    label: existing && typeof existing.label === "string" ? existing.label : "",
    accountId: state.current.accountId != null ? state.current.accountId : (existing && existing.accountId),
    characters: state.current.characters,
    cookies: state.current.cookies,
    localStorageData: AccountVault.keepAccountStorage(existing && existing.localStorageData, state.current.localStorageData, state.current.characters),
    sessionStorageData: state.current.sessionStorageData || (existing && existing.sessionStorageData) || {},
    fingerprint: state.current.fingerprint,
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
  });
}

async function persist(patch, message) {
  const next = {
    profiles: "profiles" in patch ? patch.profiles : state.profiles,
    teams: "teams" in patch ? patch.teams : state.teams,
    viewTeam: "viewTeam" in patch ? patch.viewTeam : state.viewTeam,
    pendingTeam: "pendingTeam" in patch ? patch.pendingTeam : state.pendingTeam,
    awaitingTeam: "awaitingTeam" in patch ? patch.awaitingTeam : state.awaitingTeam,
  };
  await api.saveVault(next);
  state.profiles = next.profiles;
  state.teams = next.teams;
  state.viewTeam = next.viewTeam;
  state.pendingTeam = next.pendingTeam;
  state.awaitingTeam = next.awaitingTeam;
  if (message) setToast(message);
  render();
}

async function rememberCurrent() {
  state.current = await api.readCurrent();
  const current = state.current;
  if (!current.loggedIn || current.accountId == null || !current.cookies.length || AccountVault.isGoogleAccount(current)) {
    throw new Error("請先在 playpq.com 完成 Discord 登入。");
  }
  const existing = activeProfile();
  const profile = {...existing, ...profileFromCurrent(existing)};
  if (!current.charactersKnown && existing) profile.characters = existing.characters;
  const profiles = existing ? state.profiles.map(p => p.id === profile.id ? profile : p) : [profile, ...state.profiles];
  await persist({profiles, pendingTeam:"", awaitingTeam:false}, "已記住目前遊戲登入。");
}

function toggleMenu(profile) {
  state.menuId = state.menuId === profile.id ? null : profile.id;
  if (state.confirm && state.confirm.id !== profile.id) state.confirm = null;
  renderList();
}

async function togglePin(profile) {
  const profiles = state.profiles.map((item) => (item.id === profile.id ? { ...withoutSortOrder(item), pinned: !item.pinned } : item));
  await persist({ profiles }, profile.pinned ? `已取消釘選「${profile.name}」。` : `已把「${profile.name}」釘在最上面。`);
}

function sortablePeers(profile) {
  const team = cleanLabel(profile.team, 16);
  return state.profiles
    .filter((item) => cleanLabel(item.team, 16) === team && Boolean(item.pinned) === Boolean(profile.pinned))
    .sort(compareProfiles);
}

function profileMoveState(profile) {
  const peers = sortablePeers(profile);
  const index = peers.findIndex((item) => item.id === profile.id);
  return { up: index > 0, down: index >= 0 && index < peers.length - 1 };
}

async function moveProfile(profile, offset) {
  const peers = sortablePeers(profile);
  const index = peers.findIndex((item) => item.id === profile.id);
  const target = index + offset;
  if (index < 0 || target < 0 || target >= peers.length) return;
  [peers[index], peers[target]] = [peers[target], peers[index]];
  const orderById = new Map(peers.map((item, position) => [item.id, position]));
  const profiles = state.profiles.map((item) => orderById.has(item.id)
    ? { ...item, sortOrder: orderById.get(item.id) }
    : item);
  await persist({ profiles }, `已移動「${mentionName(profile)}」的排序位置。`);
}

function askDelete(profile) {
  state.menuId = profile.id;
  state.confirm = { type: "delete", id: profile.id };
  renderList();
}

async function copyText(name) {
  const fallback = () => {
    const area = document.createElement("textarea");
    area.value = name;
    area.setAttribute("readonly", "true");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.focus();
    area.select();
    let copied = false;
    try {
      copied = document.execCommand("copy");
    } catch (error) {
      copied = false;
    }
    area.remove();
    return copied;
  };
  let copied = false;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    copied = await Promise.race([
      navigator.clipboard.writeText(name).then(() => true).catch(() => false),
      new Promise((resolve) => setTimeout(() => resolve(false), 400)),
    ]);
  }
  if (!copied) copied = fallback();
  setToast(copied ? `已複製「${name}」。` : "沒能複製角色名稱。");
}

function characterById(profile, id) {
  if (!profile || id == null) return null;
  return (profile.characters || []).find((character) => character && String(character.id) === String(id)) || null;
}

function requestSwitch(profile) { switchTo(profile).catch(error=>setToast(error.message)); }
function requestEnter(profile, character) {
  enterCharacter(profile, character).catch((error) => setToast(error.message || String(error)));
}

async function enterCharacterInTab(tabId, charName) {
  if (tabId == null || !chrome.scripting) {
    return { ok: false, reason: "無法在遊戲分頁執行切角。" };
  }
  const [injected] = await chrome.scripting.executeScript({
    target: { tabId },
    func: enterSavedCharacter,
    args: [charName],
  });
  return injected && injected.result ? injected.result : { ok: false, reason: "無法在遊戲分頁執行切角。" };
}

async function findBestGameTab() {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  const allGames = (await chrome.tabs.query({ url: AccountVault.SITE + "*" }))
    .filter((t) => !t.incognito && isGameUrl(t.url));
  const lastTabId = state.current?.tabId;
  const tab = tabs.find((t) => t.active && isGameUrl(t.url))
    || tabs.find((t) => t.id === lastTabId && isGameUrl(t.url))
    || tabs.find((t) => isGameUrl(t.url))
    || allGames.find((t) => t.id === lastTabId)
    || allGames[0];
  return { tabs, tab };
}

async function enterCharacter(profile, character) {
  const charName = cleanLabel(character && character.name, 24);
  if (!profile || !charName) {
    setToast("找不到角色資料。");
    return;
  }
  if (state.routeBusy || sessionBusy) {
    setToast("請等目前操作完成。");
    return;
  }
  if (preview) {
    await api.applyProfile(profile, character);
    setToast(`已切換到「${charName}」。`);
    return refresh();
  }
  return changeSession(profile, "", { targetCharacter: character });
}


async function removeProfile(profile) {
  state.confirm = null;
  if (state.menuId === profile.id) state.menuId = null;
  if (!preview && globalThis.chrome?.storage?.local) {
    await chrome.storage.local.remove("credentials:" + profile.id);
  }
  const profiles = state.profiles.filter((item) => item.id !== profile.id);
  await persist({ profiles }, `已從清單移除「${mentionName(profile)}」。`);
}

let sessionBusy = false;
async function switchTo(profile) {
  state.confirm = null;
  return changeSession(profile);
}

async function focusGameTab(tab) {
  if (!tab || tab.id == null) return false;
  await chrome.tabs.update(tab.id, { active: true }).catch(() => {});
  if (tab.windowId != null && chrome.windows) {
    await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
  }
  return true;
}

async function verifyAccountSession(tab) {
  if (tab && tab.id != null && !tab.discarded && chrome.scripting) {
    try {
      const [result] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: async () => {
          const response = await fetch("/api/auth/me", {
            credentials: "same-origin",
            cache: "no-store",
            signal: AbortSignal.timeout(10000),
          });
          return response.ok ? response.json() : null;
        },
      });
      const id = AccountVault.pickAccountId(result?.result);
      if (id != null) return id;
    } catch {}
  }
  const response = await fetch(AccountVault.SITE + "api/auth/me", {
    credentials: "include",
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  return response.ok ? AccountVault.pickAccountId(await response.json()) : null;
}

async function changeSession(profile, team = "", options = {}) {
  const targetChar = options && options.targetCharacter ? options.targetCharacter : null;
  const targetCharName = targetChar ? cleanLabel(targetChar.name, 24) : "";
  if (state.routeBusy || sessionBusy) return setToast("請等目前操作完成。");
  if (preview) {
    if (profile) await api.applyProfile(profile, targetChar || undefined);
    else await api.openFreshLogin();
    return refresh();
  }
  sessionBusy = true;
  listEl.classList.add("session-switching");
  let fastSwitched = false;
  try {
    await navigator.locks.request("playpq-session", async () => {
      // Fast path: if sidepanel already knows we are logged into this exact account,
      // switch character immediately without waiting for an upfront full refresh().
      // Falls back automatically to full refresh() if the page logged out or switched account.
      const cachedSameAccount = Boolean(
        profile
        && targetCharName
        && state.current?.loggedIn
        && state.current.accountId != null
        && String(state.current.accountId) === String(profile.accountId)
      );
      if (cachedSameAccount) {
        const { tabs: fastTabs, tab: fastTab } = await findBestGameTab();
        const fastActive = fastTab || fastTabs.find((t) => t.active);
        const fastStore = (await chrome.cookies.getAllCookieStores()).find((s) => s.tabIds.includes(fastActive?.id));
        if (fastTab && fastStore && !fastActive.incognito) {
          await focusGameTab(fastTab);
          setToast(`正在切換到「${targetCharName}」…`);
          const result = await enterCharacterInTab(fastTab.id, targetCharName);
          if (result?.alreadyPlaying) {
            fastSwitched = true;
            if (!cleanLabel(state.current?.activeCharacterName, 24)) holdPlaying(targetCharName);
            return setToast(`已在「${targetCharName}」遊戲畫面。`);
          }
          if (result?.ok) {
            fastSwitched = true;
            holdPlaying(targetCharName);
            notifyToolsRefresh();
            setToast(`已切換到「${targetCharName}」。`);
            setTimeout(() => refresh().catch(() => {}), 800);
            return;
          }
          if (result?.disabled) {
            fastSwitched = true;
            return setToast(result.reason || "這個角色目前無法進入。");
          }
          // notFound / loggedOut / timeout -> fall through to verified full refresh()
        }
      }

      await refresh();
      const { tabs, tab } = await findBestGameTab();
      const active = tab || tabs.find((t) => t.active);
      const store = (await chrome.cookies.getAllCookieStores()).find((s) => s.tabIds.includes(active?.id));
      if (!store || !active || active.incognito) throw new Error("請在一般視窗切換帳號。");
      if (tab) {
        let live = null;
        try {
          live = state.current?.tabId === tab.id ? state.current : await api.readCurrent(tab, store.id);
        } catch {
          live = null;
        }
        if (live?.loggedIn) {
          const sameAccount = Boolean(profile && live.accountId != null && String(live.accountId) === String(profile.accountId));
          if (sameAccount) {
            await focusGameTab(tab);
            if (targetCharName) {
              setToast(`正在切換到「${targetCharName}」…`);
              const result = await enterCharacterInTab(tab.id, targetCharName);
              if (result?.alreadyPlaying) {
                if (!cleanLabel(state.current?.activeCharacterName, 24)) holdPlaying(targetCharName);
                return setToast(`已在「${targetCharName}」遊戲畫面。`);
              }
              if (result?.ok) {
                holdPlaying(targetCharName);
                notifyToolsRefresh();
                setToast(`已切換到「${targetCharName}」。`);
                setTimeout(() => refresh().catch(() => {}), 800);
                return;
              }
              return setToast(result?.reason || "沒能自動切換角色，請在遊戲頁面確認。");
            }
            return setToast("目前已登入這個帳號，已切回遊戲分頁。");
          }
          if (!AccountVault.findLoginProfile(state.profiles, live)) {
            await focusGameTab(tab);
            throw new Error("請先按「記住目前登入」保存現在的帳號。");
          }
          if (live !== state.current) {
            state.current = live;
            await rememberLiveCharacters();
          }
        }
      }
      if (profile && AccountVault.isGoogleAccount(profile)) {
        if (tab) await focusGameTab(tab);
        throw new Error(`Google 帳號無法自動切換，請先手動登入「${mentionName(profile)}」再點角色名稱。`);
      }
      if (tab) await focusGameTab(tab);
      let pendingEnterTab = null;
      let pendingEnterLoaded = null;
      await AccountVault.setSwitchLock(true);
      try {
        if (profile) {
          const saved = state.profiles.find((item) => item.id === profile.id);
          if (!saved) throw new Error("帳號已移除，請重新同步。");
          profile = saved;
        }
        await AccountVault.replaceSession(store.id, profile, () => verifyAccountSession(tab));
        await persist({ pendingTeam: team, awaitingTeam: !profile, viewTeam: team || state.viewTeam });
        clearPlayingHold();
        const games = (await chrome.tabs.query({ url: AccountVault.SITE + "*" }))
          .filter((t) => store.tabIds.includes(t.id) && isGameUrl(t.url));
        const targetTab = tab || games[0];
        if (targetCharName && targetTab?.id != null) {
          pendingEnterLoaded = waitForTabComplete(targetTab.id);
          pendingEnterTab = targetTab;
        }
        for (const game of games) await chrome.tabs.reload(game.id);
        if (targetTab) {
          await focusGameTab(targetTab);
        } else {
          const created = await chrome.tabs.create({ url: AccountVault.SITE, active: true });
          if (created?.windowId != null && chrome.windows) {
            await chrome.windows.update(created.windowId, { focused: true }).catch(() => {});
          }
          if (targetCharName && created?.id != null) {
            pendingEnterLoaded = waitForTabComplete(created.id, { checkImmediately: true });
            pendingEnterTab = created;
          }
        }
        setToast(
          targetCharName
            ? `正在切換帳號並進入「${targetCharName}」…`
            : (profile ? "已切換到「" + mentionName(profile) + "」。" : "請在遊戲用 Discord 登入，完成後會自動加入清單。")
        );
        notifyToolsRefresh();
      } finally {
        await AccountVault.setSwitchLock(false);
      }
      if (targetCharName && pendingEnterTab?.id != null) {
        if (pendingEnterLoaded) await pendingEnterLoaded;
        await focusGameTab(pendingEnterTab);
        const result = await enterCharacterInTab(pendingEnterTab.id, targetCharName);
        if (result?.ok) {
          holdPlaying(targetCharName);
          notifyToolsRefresh();
          setToast(`已切換到「${mentionName(profile)}」並進入「${targetCharName}」。`);
        } else {
          setToast(`已切換到「${mentionName(profile)}」，但沒能自動進角：${result?.reason || "請在遊戲頁面點進入"}`);
        }
      }
      if (!profile) watchAwaitingAccount();
      setTimeout(() => refresh().catch(() => {}), 1200);
    });
  } finally {
    sessionBusy = false;
    listEl.classList.remove("session-switching");
    if (!fastSwitched) await refresh().catch(() => {});
  }
}

async function openInfoPage() {
  const url = "https://playpq.com/info";
  if (preview || !globalThis.chrome || !chrome.tabs) {
    setToast("請在擴充功能側邊欄打開官方網站。");
    return;
  }
  const here = await chrome.tabs.query({ url: `${url}*`, currentWindow: true });
  const elsewhere = here.length ? [] : await chrome.tabs.query({ url: `${url}*` });
  const tab = here[0] || elsewhere[0];
  if (tab && tab.id != null) {
    await chrome.tabs.update(tab.id, { active: true });
    if (tab.windowId != null && chrome.windows) await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
    setToast("已切到官方網站。");
    return;
  }
  await chrome.tabs.create({ url, active: true });
  setToast("已打開官方網站。");
}

async function openGamePage() {
  if (preview || !globalThis.chrome || !chrome.tabs) {
    setToast("請在擴充功能側邊欄打開遊戲。");
    return;
  }
  const here = await chrome.tabs.query({ url: `${AccountVault.SITE}*`, currentWindow: true });
  const elsewhere = here.length ? [] : await chrome.tabs.query({ url: `${AccountVault.SITE}*` });
  const tab = here[0] || elsewhere[0];
  if (tab && tab.id != null) {
    await chrome.tabs.update(tab.id, { active: true });
    if (tab.windowId != null && chrome.windows) await chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
    setToast("已切到遊戲分頁。");
    return;
  }
  await chrome.tabs.create({ url: AccountVault.SITE, active: true });
  setToast("已打開遊戲。");
}

async function saveThenSwitch(profile) {
  if (!state.current || !state.current.loggedIn) {
    setToast("目前沒有可保存的登入。");
    return;
  }
  const character = state.confirm && characterById(profile, state.confirm.characterId);
  const saved = profileFromCurrent(null);
  state.profiles = [saved, ...state.profiles];
  await api.saveVault({ profiles: state.profiles, teams: state.teams, viewTeam: state.viewTeam, pendingTeam: state.pendingTeam, awaitingTeam: state.awaitingTeam });
  await switchTo(profile, character);
  setToast(`已先保存「${saved.name}」，並切換到「${profile.name}」。`);
}

async function setLabel(profile, value) {
  const label = cleanLabel(value, 24);
  if ((profile.label || "") === label) return;
  const profiles = state.profiles.map((item) => (item.id === profile.id ? { ...item, label } : item));
  await persist({ profiles }, label ? `已把顯示名稱改成「${label}」。` : "已清掉顯示名稱。");
}

async function assignTeam(profile, team) {
  const name = cleanLabel(team, 16);
  const profiles = state.profiles.map((item) => (item.id === profile.id ? { ...withoutSortOrder(item), team: name } : item));
  await persist({ profiles }, name ? `已把「${mentionName(profile)}」分到「${name}」。` : `已把「${mentionName(profile)}」移出隊伍。`);
}

async function createTeam(name) {
  const team = cleanLabel(name, 16);
  if (!team) return;
  if (orderedTeams().includes(team)) {
    await persist({ viewTeam: team });
    return;
  }
  await persist({ teams: [...orderedTeams(), team], viewTeam: team }, `已建立「${team}」。`);
}

document.querySelector("#remember-current").addEventListener("click", guard(rememberCurrent));

document.querySelector("#open-game").addEventListener("click", () => {
  openGamePage().catch((error) => setToast(error.message || String(error)));
});
document.querySelector("#open-info").addEventListener("click", () => {
  openInfoPage().catch((error) => setToast(error.message || String(error)));
});
(() => {
  const moreBtn = document.querySelector("#toolbar-more-btn");
  const moreMenu = document.querySelector("#toolbar-more-menu");
  if (!moreBtn || !moreMenu) return;
  const setOpen = (open, { focusBtn = false } = {}) => {
    moreMenu.hidden = !open;
    moreBtn.setAttribute("aria-expanded", open ? "true" : "false");
    if (!open && focusBtn) moreBtn.focus();
  };
  moreBtn.addEventListener("click", (event) => {
    event.stopPropagation();
    setOpen(moreMenu.hidden);
  });
  moreMenu.addEventListener("click", (event) => {
    if (event.target.closest(".toolbar-menu-item")) {
      setOpen(false);
    }
  });
  document.addEventListener("click", (event) => {
    if (moreMenu.hidden) return;
    if (!moreMenu.contains(event.target) && !moreBtn.contains(event.target)) {
      setOpen(false);
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !moreMenu.hidden) {
      event.preventDefault();
      setOpen(false, { focusBtn: true });
    }
  });
})();
document.querySelector("#team-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const input = document.querySelector("#team-name");
  createTeam(input.value).then(() => {
    input.value = "";
    document.querySelector("#team-form").hidden = true;
  }).catch((error) => setToast(error.message || String(error)));
});
document.querySelector("#team-rename").addEventListener("submit", (event) => {
  event.preventDefault();
  renameTeam(document.querySelector("#team-rename-name").value).catch((error) => setToast(error.message || String(error)));
});
document.querySelector("#cancel-rename").addEventListener("click", () => {
  state.renamingTeam = false;
  renderTeamRename();
});
document.querySelector("#cancel-team").addEventListener("click", () => {
  document.querySelector("#team-form").hidden = true;
  document.querySelector("#team-name").value = "";
});

if (!preview && globalThis.chrome && chrome.tabs) {
  let identityRefreshTimer;
  chrome.runtime.onMessage.addListener((message,sender)=>{
    if(message && message.type==="ro-vault:identity-changed" && sender.tab && sender.url && sender.url.startsWith(AccountVault.SITE)){
      clearTimeout(identityRefreshTimer);
      identityRefreshTimer=setTimeout(()=>refresh().catch(error=>setToast(error.message)),250);
    }
  });
  chrome.tabs.onUpdated.addListener((_id, info, tab) => {
    if (info.status === "complete" && tab.url && tab.url.startsWith(AccountVault.SITE)) refresh().catch(() => {});
  });
  chrome.tabs.onActivated.addListener(() => {
    refresh().catch(() => {});
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refresh().catch(() => {});
  });
  setInterval(() => {
    refresh().catch(() => {});
  }, 300000);
}


refresh().catch((error) => setToast(error.message || String(error)));


const watchSmoothInput = document.querySelector("#watch-smooth");
if (watchSmoothInput && !preview) {
  const WATCH_SMOOTH_KEY = "pq_watch_smooth_v1";
  chrome.storage.local.get({ [WATCH_SMOOTH_KEY]: true }).then(stored => {
    watchSmoothInput.checked = stored[WATCH_SMOOTH_KEY] !== false;
  }).catch(() => {});
  watchSmoothInput.addEventListener("change", async () => {
    const enabled = watchSmoothInput.checked;
    try {
      await chrome.storage.local.set({ [WATCH_SMOOTH_KEY]: enabled });
      setToast(enabled
        ? "已開啟平滑觀看：將依戰鬥真實時間軸平滑播放（即時生效）。"
        : "已關閉平滑觀看：已還原原本播放節奏與文字速度。");
    } catch (error) {
      watchSmoothInput.checked = !enabled;
      setToast(error.message);
    }
  });
}

const roDamageFxInput = document.querySelector("#ro-damage-fx");
if (roDamageFxInput && !preview) {
  const RO_DAMAGE_FX_KEY = "pq_ro_damage_fx_v1";
  chrome.storage.local.get({ [RO_DAMAGE_FX_KEY]: true }).then(stored => {
    roDamageFxInput.checked = stored[RO_DAMAGE_FX_KEY] !== false;
  }).catch(() => {});
  roDamageFxInput.addEventListener("change", async () => {
    const enabled = roDamageFxInput.checked;
    try {
      await chrome.storage.local.set({ [RO_DAMAGE_FX_KEY]: enabled });
      setToast(enabled
        ? "已開啟 RO 傷害特效：2D 拋物線連擊數字與 2D／3D 命中閃光即時生效。"
        : "已關閉 RO 傷害特效：已還原遊戲原生顯示。");
    } catch (error) {
      roDamageFxInput.checked = !enabled;
      setToast(error.message);
    }
  });
}

const roCritShakeInput = document.querySelector("#ro-crit-shake");
if (roCritShakeInput && !preview) {
  const RO_CRIT_SHAKE_KEY = "pq_ro_crit_shake_v1";
  chrome.storage.local.get({ [RO_CRIT_SHAKE_KEY]: true }).then(stored => {
    roCritShakeInput.checked = stored[RO_CRIT_SHAKE_KEY] !== false;
  }).catch(() => {});
  roCritShakeInput.addEventListener("change", async () => {
    const enabled = roCritShakeInput.checked;
    try {
      await chrome.storage.local.set({ [RO_CRIT_SHAKE_KEY]: enabled });
      setToast(enabled
        ? "已開啟爆擊晃動：暴擊與多段終結技將微震畫面。"
        : "已關閉爆擊晃動：畫面維持穩定，保留 RO 跳字與命中閃光。");
    } catch (error) {
      roCritShakeInput.checked = !enabled;
      setToast(error.message);
    }
  });
}

const pointerActivityInput = document.querySelector("#pointer-activity");
if (pointerActivityInput && !pointerActivityInput.closest("[hidden]") && !preview) {
  chrome.storage.local.get({ pointerActivityEnabled: true }).then(stored => {
    pointerActivityInput.checked = stored.pointerActivityEnabled;
  }).catch(error => setToast(error.message));
  pointerActivityInput.addEventListener("change", async () => {
    try {
      await chrome.storage.local.set({ pointerActivityEnabled: pointerActivityInput.checked });
    } catch (error) {
      pointerActivityInput.checked = !pointerActivityInput.checked;
      setToast(error.message);
    }
  });
}

document.querySelector("#open-config-generator").addEventListener("click", guard(async () => {
  await chrome.tabs.create({url: "https://mark09012003.github.io/ro-idle-mvp-config-generator/"});
}));

document.querySelector("#open-logs").addEventListener("click", guard(async () => {
  const tabs = await chrome.tabs.query({active: true, currentWindow: true});
  const tab = tabs[0];
  if (tab?.url?.startsWith(AccountVault.SITE) && !new URL(tab.url).pathname.startsWith("/info")) {
    await chrome.storage.session.set({["last-game-tab:" + tab.windowId]: tab.id});
  }
  await chrome.runtime.sendMessage({type: "ro-vault:prepare-log-viewer"}).catch(() => {});
  await chrome.tabs.create({url: chrome.runtime.getURL("logs.html")});
}));

function setRouteStatus(text, tone = "") {
  state.routeStatus = text;
  state.routeStatusTone = tone;
  renderRouteApply();
}

function liveApplyCharacters() {
  if (!state.current?.loggedIn) return [];
  return (Array.isArray(state.current.characters) ? state.current.characters : []).filter(
    (character) => character && character.id != null && String(character.id).trim() !== ""
  );
}

function resolveRouteTargetCharacter() {
  const characters = liveApplyCharacters();
  if (!characters.length || !RouteApply) return null;
  if (state.routeTargetCharKey) {
    const manual = characters.find((character) => RouteApply.characterKey(character) === state.routeTargetCharKey);
    if (manual) return manual;
  }
  const activeName = cleanLabel(state.current?.activeCharacterName, 24);
  if (activeName) {
    const activeMatch = characters.find((character) => cleanLabel(character.name, 24) === activeName);
    if (activeMatch) return activeMatch;
  }
  if (characters.length === 1) return characters[0];
  return characters.find((character) => character.running) || characters[0];
}

function findNextUnappliedCharacter(pack, appliedMap, currentKey) {
  if (!pack || !RouteApply) return null;
  const characters = liveApplyCharacters();
  if (characters.length < 2) return null;
  const startIdx = characters.findIndex((character) => RouteApply.characterKey(character) === currentKey);
  const ordered = startIdx >= 0
    ? [...characters.slice(startIdx + 1), ...characters.slice(0, startIdx)]
    : characters;
  return ordered.find((character) => {
    const key = RouteApply.characterKey(character);
    return key && key !== currentKey && appliedMap?.[key]?.batchId !== pack.batchId;
  }) || null;
}

function effectiveRoleForCharacter(character, pack) {
  if (!pack || !RouteApply) return "";
  if (pack.kind === "single") return "single";
  const available = RouteApply.ROLES
    .map((role) => role.id)
    .filter((id) => Array.isArray(pack.roles?.[id]) && pack.roles[id].length > 0);
  if (!available.length) return "";
  const key = RouteApply.characterKey(character);
  const saved = key ? state.routeRoles[key] : "";
  if (saved && available.includes(saved)) return saved;
  const guessed = RouteApply.guessRoleForJob(character?.job);
  if (guessed && available.includes(guessed)) return guessed;
  return available[0];
}

function countAppliedSummary() {
  const batchId = state.routePack?.batchId;
  if (!batchId || !RouteApply) return { applied: 0, total: 0, scoped: false };
  if (state.viewTeam) {
    const teamProfiles = state.profiles.filter((profile) => profile.team === state.viewTeam);
    const keys = [...new Set(teamProfiles.flatMap((profile) => (profile.characters || []).map((c) => RouteApply.characterKey(c))).filter(Boolean))];
    const applied = keys.filter((key) => state.routeApplied[key]?.batchId === batchId).length;
    return { applied, total: keys.length, scoped: true };
  }
  const applied = Object.values(state.routeApplied || {}).filter((record) => record && record.batchId === batchId).length;
  return { applied, total: 0, scoped: false };
}

async function selectCharacterRole(character, roleId) {
  if (!RouteApply || !character) return;
  const key = RouteApply.characterKey(character);
  if (!key) return;
  const nextRoles = { ...state.routeRoles, [key]: roleId };
  state.routeRoles = nextRoles;
  await api.saveRouteState({ routeRoles: nextRoles });
  renderRouteApply();
  renderList();
}

async function handleRouteZipFile(file) {
  if (!file || !RouteApply) return;
  try {
    const pack = await RouteApply.parseUploadedFile(file);
    state.routePack = pack;
    state.routeCollapsed = false;
    await api.saveRouteState({ routePack: pack });
    setRouteStatus(`已載入「${pack.fileName}」，請確認角色身分並點擊套用。`, "ok");
    renderList();
  } catch (error) {
    setRouteStatus(error.message || String(error), "error");
  }
}

async function clearRoutePack() {
  state.routePack = null;
  state.routeCollapsed = false;
  state.routeStatus = "";
  state.routeStatusTone = "";
  await api.saveRouteState({ routePack: null });
  renderRouteApply();
  renderList();
}

async function findActiveGameTab() {
  const tabs = await chrome.tabs.query({ url: `${AccountVault.SITE}*` });
  const activeTabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return activeTabs.find((item) => isGameUrl(item.url))
    || tabs.find((item) => item.id === state.current?.tabId && isGameUrl(item.url))
    || tabs.find((item) => isGameUrl(item.url))
    || tabs[0]
    || null;
}

let importingStudio = false;
async function openCharacterStudio(profileId, charId, name) {
  const canImport = () => !sessionBusy && state.current?.loggedIn && activeProfile()?.id === profileId;
  if (!canImport()) return setToast("請等待帳號切換完成。");
  if (preview) return setToast("請在實際登入遊戲後使用 Studio 匯入。");
  if (importingStudio) return setToast("正在匯入角色，請稍候。");
  importingStudio = true;
  try {
    const tab = await findActiveGameTab();
    if (tab?.id == null) throw new Error("請先開啟 playpq.com 並登入角色所屬帳號。");
    setToast(`正在讀取「${name}」的 Studio 資料…`);
    const [reply] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: readGameCharacterConfigInTab,
      args: [String(charId), name, true],
    });
    if (!canImport()) return setToast("登入帳號已變更，已取消匯入。");
    const data = reply?.result;
    if (!data?.ok || !data.studioHash) throw new Error(data?.error || "無法讀取 Studio 角色資料，請重新整理遊戲分頁。");
    const url = "https://mark09012003.github.io/ro-idle-mvp-config-generator/studio-9k4m2x/";
    try {
      await chrome.tabs.create({url: url + data.studioHash});
    } catch {
      throw new Error("無法開啟 Studio 分頁，請稍後再試。");
    }
    setToast(`已為「${name}」開啟 Studio${data.towerMissing ? "（未取得終結塔設定）" : ""}。`);
  } finally {
    importingStudio = false;
  }
}

async function readGameCharacterConfigInTab(charId, expectedName, forStudio = false) {
  try {
    const response = await fetch(`/api/characters/${encodeURIComponent(charId)}?deferCatchup=1`, {
      credentials: "same-origin",
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) {
      return { ok: false, status: response.status, error: `讀取角色設定失敗（HTTP ${response.status}），請確認已登入正確帳號。` };
    }
    const payload = await response.json();
    const snapshot = payload && payload.snapshot;
    if (!snapshot || typeof snapshot !== "object" || !snapshot.character) {
      return { ok: false, error: "伺服器未回傳有效的角色設定快照。" };
    }
    const liveName = String(snapshot.character.name || "").trim();
    if (expectedName && liveName && liveName !== expectedName) {
      return { ok: false, error: `角色不符（目前伺服器回傳「${liveName}」，非「${expectedName}」），請重新整理後再試。` };
    }
    if (forStudio) {
      const {character, inventory, equipment, buffs, ailments, cart, config, mapId, heldItems, pet, boostMs} = snapshot;
      if (!liveName || !config || !Array.isArray(inventory) || !equipment ||
          (character.id != null && String(character.id) !== String(charId))) {
        return {ok: false, error: "角色資料不完整或角色 ID 不符，請重新整理帳號櫃。"};
      }
      // Match Studio's bookmarklet, without including the account or response envelope.
      const snap = {character, inventory, equipment, buffs, ailments, cart, config, mapId, heldItems, pet, boostMs};
      let towerMissing = false;
      try {
        const tower = await fetch("/api/tower/settings/" + encodeURIComponent(charId), {
          credentials: "same-origin", signal: AbortSignal.timeout(5000),
        });
        if (!tower.ok) towerMissing = true;
        else snap.towerSettings = (await tower.json())?.settings ?? undefined;
      } catch { towerMissing = true; }
      const stream = new Blob([JSON.stringify(snap)]).stream().pipeThrough(new CompressionStream("gzip"));
      const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 8192) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
      }
      return {ok: true, studioHash: "#gz=" + btoa(binary), towerMissing};
    }
    const inv = Array.isArray(snapshot.inventory)
      ? snapshot.inventory
          .filter((it) => it && it.uid != null && it.itemId != null)
          .slice(0, 200)
          .map((it) => ({
            uid: it.uid,
            itemId: it.itemId,
            refine: it.refine || 0,
            cards: Array.isArray(it.cards) ? it.cards : [],
            qty: it.qty || 1,
          }))
      : [];
    const learnedSkills = snapshot.character.skills && typeof snapshot.character.skills === "object"
      ? snapshot.character.skills
      : {};
    const rawStats = snapshot.character.stats && typeof snapshot.character.stats === "object"
      ? snapshot.character.stats
      : {};
    return {
      ok: true,
      name: liveName || expectedName || "",
      job: snapshot.character.job || "",
      baseLv: Number(snapshot.character.baseLv) || 1,
      statPoints: Number(snapshot.character.statPoints) || 0,
      stats: {
        str: Number(rawStats.str) || 1,
        agi: Number(rawStats.agi) || 1,
        vit: Number(rawStats.vit) || 1,
        int: Number(rawStats.int) || 1,
        dex: Number(rawStats.dex) || 1,
        luk: Number(rawStats.luk) || 1,
      },
      currentMap: snapshot.character.mapId || snapshot.mapId || "",
      running: Boolean(payload.running ?? snapshot.running ?? snapshot.character?.running),
      learnedSkills,
      equipment: snapshot.equipment && typeof snapshot.equipment === "object" ? snapshot.equipment : {},
      inventory: inv,
      petMob: Number(snapshot.pet?.mob) || null,
      config: snapshot.config && typeof snapshot.config === "object" ? snapshot.config : {},
      profiles: Array.isArray(snapshot.profiles) ? snapshot.profiles : [],
      activeProfile: snapshot.activeProfile || null,
    };
  } catch (error) {
    return { ok: false, error: `讀取角色設定失敗：${error && error.message ? error.message : String(error)}` };
  }
}

async function sendGameCharacterCommandInTab(charId, command) {
  const retryableCodes = new Set(["BUSY_CATCHING_UP", "SERVER_BUSY", "RATE_LIMITED", "REVISION_CONFLICT"]);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const commandId = globalThis.crypto && typeof globalThis.crypto.randomUUID === "function"
        ? globalThis.crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const response = await fetch(`/api/characters/${encodeURIComponent(charId)}/commands`, {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "content-type": "application/json",
          "x-ro-client": "1",
          "x-ro-config-level": "11",
        },
        body: JSON.stringify({ commandId, command }),
        signal: AbortSignal.timeout(20000),
      });
      const text = await response.text();
      let body = {};
      try { body = text ? JSON.parse(text) : {}; } catch { body = {}; }
      if (response.ok) {
        const view = body?.view && typeof body.view === "object" ? body.view : null;
        const snapshot = (view?.snapshot && typeof view.snapshot === "object")
          ? view.snapshot
          : (body?.snapshot && typeof body.snapshot === "object" ? body.snapshot : null);
        if (view?.snapshot || snapshot) {
          try {
            window.postMessage({
              source: "ro-vault-cmd-view",
              characterId: String(charId),
              view: view?.snapshot ? view : { snapshot },
            }, window.location.origin);
          } catch {}
        }
        return { ok: true };
      }
      const code = body?.error?.code || `HTTP_${response.status}`;
      const message = body?.error?.message || `伺服器拒絕請求（HTTP ${response.status}）`;
      if (attempt < 3 && (retryableCodes.has(code) || [429, 502, 503, 504].includes(response.status))) {
        await new Promise((resolve) => setTimeout(resolve, 750 * (attempt + 1)));
        continue;
      }
      return { ok: false, status: response.status, code, error: message };
    } catch (error) {
      if (attempt < 3) {
        await new Promise((resolve) => setTimeout(resolve, 750 * (attempt + 1)));
        continue;
      }
      return { ok: false, error: error && error.message ? error.message : String(error) };
    }
  }
  return { ok: false, error: "伺服器忙碌，重試後仍未成功，請稍後再試。" };
}

async function applyCurrentRoutePack() {
  if (state.routeBusy || !RouteApply) return;
  if (sessionBusy) {
    setRouteStatus("目前正在切換帳號，請完成登入後再套用配置。", "error");
    return;
  }
  const pack = state.routePack;
  if (!pack) {
    setRouteStatus("請先匯入巡迴配置 ZIP 檔。", "error");
    return;
  }
  const target = resolveRouteTargetCharacter();
  if (!target) {
    setRouteStatus("找不到可套用的遊戲角色，請先開啟並登入 playpq.com。", "error");
    return;
  }
  const roleId = effectiveRoleForCharacter(target, pack);
  const entries = roleId ? pack.roles?.[roleId] : null;
  if (!Array.isArray(entries) || !entries.length) {
    setRouteStatus("此配置包沒有對應身分的設定檔。", "error");
    return;
  }

  const charKey = RouteApply.characterKey(target);
  if (pack.kind === "multi" && charKey && state.routeRoles[charKey] !== roleId) {
    state.routeRoles = { ...state.routeRoles, [charKey]: roleId };
    await api.saveRouteState({ routeRoles: state.routeRoles });
  }

  state.routeBusy = true;
  const range = RouteApply.describeRange(entries);
  const roleTag = pack.kind === "multi" ? `（${RouteApply.roleShort(roleId)}）` : "";
  setRouteStatus(`正在讀取「${target.name}」伺服器設定…`);

  try {
    if (preview || !globalThis.chrome?.scripting) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      const nextApplied = {
        ...state.routeApplied,
        [charKey]: { batchId: pack.batchId, role: roleId, appliedAt: Date.now(), range, deletedCount: 0 },
      };
      state.routeApplied = nextApplied;
      await api.saveRouteState({ routeApplied: nextApplied });
      const nextChar = findNextUnappliedCharacter(pack, nextApplied, charKey);
      if (nextChar) {
        state.routeTargetCharKey = RouteApply.characterKey(nextChar);
      }
      const nextNote = nextChar ? `，已自動切換至下一隻「${nextChar.name}」` : "";
      state.routeBusy = false;
      setRouteStatus(`✓ 預覽模擬：已為「${target.name}」${roleTag}套用 ${range}${nextNote}。`, "ok");
      renderList();
      return;
    }

    const tab = await findActiveGameTab();
    if (!tab || tab.id == null) {
      throw new Error("找不到已開啟的 playpq.com 遊戲分頁。");
    }

    const [snapInjected] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: readGameCharacterConfigInTab,
      args: [String(target.id), cleanLabel(target.name, 24)],
    });
    const snap = snapInjected?.result;
    if (!snap || !snap.ok) {
      if (snap && [401, 403, 404].includes(snap.status)) {
        refresh().catch(() => {});
        throw new Error("遊戲分頁的登入帳號可能剛切換，已重新同步狀態，請確認目標角色後再按一次。");
      }
      throw new Error(snap?.error || "無法讀取角色設定，請確認遊戲分頁已登入。");
    }

    const plan = RouteApply.planProfileOperations(snap.profiles, entries, { cleanExtraNumeric: true });
    if (!plan.ok) {
      throw new Error(plan.error);
    }

    const mergedItems = plan.toSave.map((entry) => ({
      name: entry.name,
      config: RouteApply.mergeAutoconfigOntoBase(snap.config, entry.profile),
    }));

    const sendCommand = async (command, stepLabel) => {
      const [cmdInjected] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: sendGameCharacterCommandInTab,
        args: [String(target.id), command],
      });
      const result = cmdInjected?.result;
      if (!result || !result.ok) {
        throw new Error(`${stepLabel}失敗：${result?.error || "未知錯誤"}`);
      }
    };

    for (let i = 0; i < plan.toDelete.length; i += 1) {
      const delName = plan.toDelete[i];
      setRouteStatus(`清除「${target.name}」多餘舊配置 ${delName}（${i + 1}/${plan.toDelete.length}）…`);
      await sendCommand({ type: "profileDelete", name: delName }, `清除舊配置 ${delName}`);
      await new Promise((resolve) => setTimeout(resolve, 120));
    }

    for (let i = 0; i < mergedItems.length; i += 1) {
      const item = mergedItems[i];
      setRouteStatus(`寫入「${target.name}」配置 ${item.name}（${i + 1}/${mergedItems.length}）…`);
      await sendCommand({ type: "profileSave", name: item.name, config: item.config }, `寫入配置 ${item.name}`);
      await new Promise((resolve) => setTimeout(resolve, 120));
    }

    setRouteStatus(`套用「${target.name}」配置 ${plan.applyName}…`);
    await sendCommand({ type: "profileApply", name: plan.applyName }, `套用配置 ${plan.applyName}`);

    const nextApplied = {
      ...state.routeApplied,
      [charKey]: {
        batchId: pack.batchId,
        role: roleId,
        appliedAt: Date.now(),
        range,
        deletedCount: plan.toDelete.length,
      },
    };
    state.routeApplied = nextApplied;
    await api.saveRouteState({ routeApplied: nextApplied });

    const nextChar = findNextUnappliedCharacter(pack, nextApplied, charKey);
    if (nextChar) {
      state.routeTargetCharKey = RouteApply.characterKey(nextChar);
    }
    const nextNote = nextChar ? `，已自動切換至下一隻「${nextChar.name}」` : "";
    const modeTag = pack.summary?.isOfficialRotation ? "官方輪替" : "巡迴";
    const cleanedNote = plan.toDelete.length ? `，並清除舊配置 ${plan.toDelete.join("、")}` : "";
    state.routeBusy = false;
    setRouteStatus(`✓ 已為「${target.name}」${roleTag}寫入 ${range}${cleanedNote}，並套用 ${plan.applyName}${nextNote}。`, "ok");
    setToast(`已套用「${target.name}」${modeTag}配置（${range}）${nextNote}。`);
    renderList();
  } catch (error) {
    state.routeBusy = false;
    setRouteStatus(error.message || String(error), "error");
  }
}

function renderRouteApply() {
  if (!routeApplyEl || !RouteApply) return;
  const pack = state.routePack;
  routeApplyEl.replaceChildren();
  const topRouteBtn = document.querySelector("#top-route-zip");

  if (!pack) {
    if (topRouteBtn) {
      topRouteBtn.textContent = "巡迴 ZIP";
      topRouteBtn.classList.remove("primary");
    }
    if (!state.routeStatus) {
      routeApplyEl.hidden = true;
      return;
    }
    routeApplyEl.hidden = false;
    routeApplyEl.append(el("p", {
      class: "route-apply-status",
      "data-tone": state.routeStatusTone || "",
    }, [state.routeStatus]));
    return;
  }

  routeApplyEl.hidden = false;
  if (topRouteBtn) {
    topRouteBtn.textContent = state.routeCollapsed ? "巡迴 ●" : "收合巡迴";
  }

  const head = el("div", { class: "route-apply-head" }, [
    el("h2", { class: "route-apply-title" }, ["巡迴配置套用"]),
  ]);

  const progress = countAppliedSummary();
  const progressText = progress.scoped && progress.total
    ? `本隊 ${progress.applied}/${progress.total}`
    : (progress.applied ? `已套用 ${progress.applied} 隻` : "");

  head.append(
    el("span", { class: "route-apply-summary-pill", title: pack.fileName }, [progressText || pack.fileName]),
    el("button", {
      class: "btn tiny",
      type: "button",
      ...(state.routeBusy ? { disabled: "" } : {}),
      onClick: () => {
        state.routeCollapsed = !state.routeCollapsed;
        renderRouteApply();
      },
    }, [state.routeCollapsed ? "展開" : "收合"]),
    el("button", {
      class: "btn tiny",
      type: "button",
      ...(state.routeBusy ? { disabled: "" } : {}),
      onClick: () => routeZipInputEl && routeZipInputEl.click(),
    }, ["換檔"]),
    el("button", {
      class: "btn tiny",
      type: "button",
      ...(state.routeBusy ? { disabled: "" } : {}),
      onClick: guard(clearRoutePack),
    }, ["清除"])
  );
  routeApplyEl.append(head);

  if (state.routeCollapsed) return;

  const metaParts = [RouteApply.describePackSummary(pack)];
  if (progressText) metaParts.push(progressText);
  routeApplyEl.append(el("div", { class: "route-apply-pack" }, [
    el("div", { class: "route-apply-file", title: pack.fileName }, [pack.fileName]),
    el("div", { class: "route-apply-meta" }, [metaParts.join(" · ")]),
  ]));

  const characters = liveApplyCharacters();
  const target = resolveRouteTargetCharacter();
  if (!target) {
    routeApplyEl.append(el("p", { class: "route-apply-status" }, [
      state.current?.loggedIn ? "尚未讀取到目前帳號的角色清單。" : "請先開啟並登入 playpq.com，即可一鍵寫入 01～末份並套用 01。",
    ]));
    if (state.routeStatus) {
      routeApplyEl.append(el("p", {
        class: "route-apply-status",
        "data-tone": state.routeStatusTone || "",
      }, [state.routeStatus]));
    }
    return;
  }

  const targetKey = RouteApply.characterKey(target);
  const charRow = el("div", { class: "route-apply-row" }, [
    el("span", { class: "route-apply-row-label" }, ["目標角色"]),
  ]);
  if (characters.length === 1) {
    charRow.append(el("span", { class: "route-apply-char-name", title: characterCaption(target) }, [characterCaption(target)]));
  } else {
    const activeName = cleanLabel(state.current?.activeCharacterName, 24);
    const select = el("select", {
      class: "route-apply-select",
      "aria-label": "選擇要套用巡迴配置的角色",
      ...(state.routeBusy ? { disabled: "" } : {}),
    });
    characters.forEach((character) => {
      const key = RouteApply.characterKey(character);
      const isLive = Boolean(activeName) && cleanLabel(character.name, 24) === activeName;
      const isDone = Boolean(state.routeApplied[key]?.batchId === pack.batchId);
      const text = `${characterCaption(character)}${isLive ? "（使用中）" : ""}${isDone ? " ✓" : ""}`;
      const option = el("option", { value: key }, [text]);
      if (key === targetKey) option.selected = true;
      select.append(option);
    });
    select.addEventListener("change", () => {
      state.routeTargetCharKey = select.value;
      renderRouteApply();
    });
    charRow.append(select);
  }
  routeApplyEl.append(charRow);

  const selectedRole = effectiveRoleForCharacter(target, pack);
  if (pack.kind === "multi") {
    const pills = el("div", { class: "route-role-pills", role: "group", "aria-label": "角色巡迴身分" });
    RouteApply.ROLES.forEach((role) => {
      const entries = pack.roles?.[role.id];
      const available = Array.isArray(entries) && entries.length > 0;
      const pressed = selectedRole === role.id;
      pills.append(el("button", {
        class: "route-role-pill",
        type: "button",
        "aria-pressed": pressed ? "true" : "false",
        ...(!available || state.routeBusy ? { disabled: "" } : {}),
        onClick: guard(() => selectCharacterRole(target, role.id)),
      }, [role.short]));
    });
    routeApplyEl.append(el("div", { class: "route-apply-row" }, [
      el("span", { class: "route-apply-row-label" }, ["角色身分"]),
      pills,
    ]));
  }

  const savedRole = targetKey ? state.routeRoles[targetKey] : "";
  const warningText = RouteApply.checkRoleWarning(pack, selectedRole, target, savedRole);
  if (warningText) {
    routeApplyEl.append(el("p", { class: "route-apply-warn" }, [warningText]));
  }

  const entries = selectedRole ? pack.roles?.[selectedRole] : null;
  const range = RouteApply.describeRange(entries);
  const applyName = entries?.some((item) => item.name === "01") ? "01" : (entries?.[0]?.name || "");
  const appliedRecord = targetKey ? state.routeApplied[targetKey] : null;
  const isAppliedCurrent = Boolean(appliedRecord && appliedRecord.batchId === pack.batchId);
  const sameRoleApplied = Boolean(isAppliedCurrent && appliedRecord.role === selectedRole);

  const buttonLabel = state.routeBusy
    ? "寫入套用中…"
    : (sameRoleApplied ? `重新寫入 ${range} 並套用 ${applyName}` : `寫入 ${range} 並套用 ${applyName}`);

  const actions = el("div", { class: "route-apply-actions" }, [
    el("button", {
      class: "btn primary route-apply-run",
      type: "button",
      ...(state.routeBusy || !entries?.length ? { disabled: "" } : {}),
      onClick: guard(applyCurrentRoutePack),
    }, [buttonLabel]),
  ]);
  if (isAppliedCurrent) {
    const appliedRoleNote = pack.kind === "multi" && appliedRecord.role && appliedRecord.role !== selectedRole
      ? `（先前套用：${RouteApply.roleShort(appliedRecord.role)}）`
      : "";
    actions.append(el("span", {
      class: "badge route-applied",
      title: `已套用 ${appliedRecord.range || range}${appliedRoleNote}`,
    }, ["✓ 已套用"]));
  }
  routeApplyEl.append(actions);

  if (state.routeStatus) {
    routeApplyEl.append(el("p", {
      class: "route-apply-status",
      "data-tone": state.routeStatusTone || "",
    }, [state.routeStatus]));
  }
}

async function exportVaultBackupFile() {
  let dump;
  if (preview || !globalThis.chrome?.storage?.local) {
    dump = {
      profiles: state.profiles,
      teams: state.teams,
      viewTeam: state.viewTeam,
      routeCharacterRoles: state.routeRoles,
    };
  } else {
    dump = await chrome.storage.local.get(["profiles","teams","viewTeam","routeCharacterRoles","pq_map_override_stash_v1"]);
  }
  const backup = AccountVault.buildVaultBackup(dump);
  const stamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify(backup, null, 2) + "\n"], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `ro-vault-backup-${stamp}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  setToast(`已匯出備份（${backup.profiles.length} 個帳號、${backup.teams.length} 個隊伍）。`);
}

async function importVaultBackupFile(file) {
  if (!file) return;
  const text = await file.text();
  const parsed = AccountVault.parseVaultBackup(text);
  parsed.credentials = {};
  const stashCur = (await chrome.storage.local.get(["pq_map_override_stash_v1"])).pq_map_override_stash_v1 || [];
  const merged = AccountVault.mergeVaultBackup(
    { profiles: state.profiles, teams: state.teams, viewTeam: state.viewTeam, routeRoles: state.routeRoles, mapOverrideStash: stashCur },
    parsed
  );
  if (Array.isArray(merged.mapOverrideStash) && merged.mapOverrideStash.length) {
    await chrome.storage.local.set({ pq_map_override_stash_v1: merged.mapOverrideStash });
  }
  state.routeRoles = merged.routeRoles;
  await api.saveRouteState({ routeRoles: merged.routeRoles });
  const { added, updated, teamsAdded, stashAdded } = merged.stats;
  const parts = [];
  if (added) parts.push(`新增 ${added} 個帳號`);
  if (updated) parts.push(`更新 ${updated} 個帳號`);
  if (teamsAdded) parts.push(`${teamsAdded} 個隊伍`);
  if (stashAdded) parts.push(`${stashAdded} 筆單圖暫存`);
  await persist(
    { profiles: merged.profiles, teams: merged.teams, viewTeam: merged.viewTeam },
    parts.length ? `備份匯入完成：${parts.join("、")}。` : "備份檔內容與目前相同，未變更。"
  );
}

if (routeZipInputEl) {
  routeZipInputEl.addEventListener("change", () => {
    const file = routeZipInputEl.files && routeZipInputEl.files[0];
    routeZipInputEl.value = "";
    if (file) handleRouteZipFile(file);
  });
}

if (accountSearchEl) {
  accountSearchEl.addEventListener("input", () => {
    state.query = accountSearchEl.value;
    renderList();
  });
}

const refreshLiveBtn = document.querySelector("#refresh-live");
if (refreshLiveBtn) {
  refreshLiveBtn.addEventListener("click", guard(async () => {
    await refresh();
    setToast("已重新同步目前遊戲狀態。", 3000);
  }));
}

const exportBackupBtn = document.querySelector("#export-backup");
if (exportBackupBtn) {
  exportBackupBtn.addEventListener("click", guard(exportVaultBackupFile));
}

const importBackupBtn = document.querySelector("#import-backup");
if (importBackupBtn && vaultBackupInputEl) {
  importBackupBtn.addEventListener("click", () => vaultBackupInputEl.click());
  vaultBackupInputEl.addEventListener("change", () => {
    const file = vaultBackupInputEl.files && vaultBackupInputEl.files[0];
    vaultBackupInputEl.value = "";
    if (file) {
      importVaultBackupFile(file).catch((error) => setToast(error.message || String(error)));
    }
  });
}

const cookieInfoBtn = document.querySelector("#live-cookie-info");
const cookieInfoNote = document.querySelector("#live-cookie-note");
if (cookieInfoBtn && cookieInfoNote) {
  cookieInfoBtn.addEventListener("click", () => {
    const nextOpen = cookieInfoNote.hidden;
    cookieInfoNote.hidden = !nextOpen;
    cookieInfoBtn.setAttribute("aria-expanded", String(nextOpen));
  });
}

const topRouteZipBtn = document.querySelector("#top-route-zip");
if (topRouteZipBtn) {
  topRouteZipBtn.addEventListener("click", () => {
    if (!state.routePack) {
      if (routeZipInputEl) routeZipInputEl.click();
    } else {
      state.routeCollapsed = !state.routeCollapsed;
      renderRouteApply();
    }
  });
}

// ============================================================================
// Quick Auto-Config Sub-View Wiring
// ============================================================================
const previewQuickConfigStore = new Map();

function buildPreviewSnapshot(charId, charName) {
  const key = String(charId || "preview-1");
  if (!previewQuickConfigStore.has(key)) {
    const baseCfg = {
      lockMap: "gl_knt02",
      mapRotation: {
        enabled: true,
        maps: [
          { mapId: "gl_knt02", minutes: 10 },
          { mapId: "gl_cas02", minutes: 10 },
          { mapId: "lhz_dun02", minutes: 15 },
        ],
        bossWait: true,
        bossWaitMin: 10,
        leaveAfterMvp: true,
        stayForMvp: false,
        stayForMvpMin: 10,
        skipMvpDown: true,
      },
      autoLoot: true,
      autoIdentify: true,
      autoRepair: "onReturn",
      supplyWeightPercent: 55,
      autoStorage: { enabled: true, abovePercent: 70, onReturn: true, items: [984, 985], keep: { 984: 2 } },
      autoBuy: { wings: true, glass: true, quivers: [1751], quiverBelow: 300, gems: [{ itemId: 717, below: 20, upTo: 80 }], reserveZeny: 100000, budget: 0, stopOnShortage: false, potions: [547], arrows: { enabled: false, qty: 500 } },
      lootFilter: { mode: "except", items: [909] },
      lootPriority: { rare: true, items: [984] },
      townBuy: [{ itemId: 1751, below: 200, qty: 1000 }, { itemId: 547, below: 30, qty: 120 }],
      restock: [{ itemId: 717, below: 20, qty: 80 }],
      autoSell: [909, 914],
      rarePickup: [4147],
      hpPotion: { enabled: true, belowPercent: 55, items: [547, 504] },
      spPotion: { enabled: true, belowPercent: 25, items: [505] },
      buffPotion: { enabled: true, belowPercent: 0, items: [656] },
      sit: { enabled: false, hpBelow: 40, hpUntil: 90, spBelow: 0, spUntil: 90 },
      recovery: { order: "itemFirst", hysteresis: 5 },
      escape: { lowHp: { action: "fly", belowPercent: 25 }, siege: "fly", danger: "fly", noTarget: "none", searchTimeoutSec: 15, dangerMonsters: [], dangerLvGap: 0, avoidMvp: false, lootFirstSec: 0 },
      siegeThreshold: 4,
      autoReturnAfterWing: true,
      combat: { skillOnly: false, unavailable: "recover" },
      partyAssist: true,
      partyAssistNames: ["範例隊友"],
      partySupport: true,
      autoBerserk: false,
      autoResumeAfterDeath: true,
      deathLimit: 3,
      stopOnOverweight: false,
      stopOnNoIncome: false,
      homun: { feedBelow: 25, restWhenStarving: true, fightAboveHp: 50, skills: [{ skill: "HLIF_HEAL", lv: 5, percent: 60 }] },
      pet: { autoFeed: true, feedBelow: 75, capture: [{ monsterId: 1002, hpBelow: 30 }] },
      statsAddAuto: { enabled: true, list: [{ stat: "agi", target: 90 }, { stat: "dex", target: 99 }] },
      targets: { whitelist: [], blacklist: [1080], minLv: 0, maxLv: 99, avoidAggressive: false, priority: "arrival" },
      lureCount: 3,
      skills: [
        { skill: "AC_DOUBLE", lv: 10, use: "attack", percent: 15 },
        { skill: "SN_SIGHT", lv: 10, use: "buff", percent: 0, cond: { spAbove: 30 } },
        { skill: "AL_HEAL", lv: 10, use: "heal", percent: 65, enabled: false },
      ],
      equipRules: [
        { monsters: [1219], weapon: 1001, ammo: 1002 },
        { whileSitting: true, gear: [1005], enabled: false },
      ],
      monsterRules: [
        { monsterId: 1219, action: "priority", weight: 2 },
        { monsterId: 1268, action: "defend", escape: "sight" },
      ],
      mapOverrides: [{ maps: ["gl_knt02"], lootPriority: { rare: true, items: [] }, rarePickup: [4147] }],
      profileSwitch: [{ profile: "02", cond: { weightAbove: 75 } }],
      macros: [{ name: "滿重回城存倉", cooldownSec: 60, cond: { weightAbove: 80 }, steps: [{ do: "town", storage: true }, { do: "wait", sec: 3 }] }],
    };
    previewQuickConfigStore.set(key, {
      ok: true,
      name: charName || "範例角色",
      job: "sniper",
      baseLv: 99,
      statPoints: 250,
      stats: { str: 1, agi: 90, vit: 20, int: 10, dex: 99, luk: 1 },
      currentMap: "gl_knt02",
      running: true,
      activeProfile: "01",
      learnedSkills: { AC_DOUBLE: 10, SN_SIGHT: 10, SN_SHARPSHOOTING: 5, SN_WINDWALK: 10, AL_HEAL: 10, AL_BLESSING: 10, AL_INCAGI: 10, AC_OWL: 10, BD_RICHMANKIM: 5, BA_POEMBRAGI: 10, BD_ADAPTATION: 1 },
      equipment: { weapon: 1001, ammo: 1002, shield: 1003 },
      petMob: String(charId) === "1" ? 1208 : null,
      inventory: [
        { uid: 1001, itemId: 1722, refine: 7, cards: [4069, 4069], qty: 1 },
        { uid: 1002, itemId: 1751, refine: 0, cards: [], qty: 1000 },
        { uid: 1003, itemId: 2104, refine: 4, cards: [4058], qty: 1 },
        { uid: 1010, itemId: 2317, refine: 6, cards: [], qty: 1 },
        { uid: 1004, itemId: 547, refine: 0, cards: [], qty: 85 },
        { uid: 1005, itemId: 505, refine: 0, cards: [], qty: 40 },
        { uid: 1006, itemId: 656, refine: 0, cards: [], qty: 12 },
        { uid: 1007, itemId: 601, refine: 0, cards: [], qty: 60 },
        { uid: 1008, itemId: 909, refine: 0, cards: [], qty: 24 },
        { uid: 1009, itemId: 4069, refine: 0, cards: [], qty: 1 },
      ],
      config: JSON.parse(JSON.stringify(baseCfg)),
      profiles: [
        { name: "01", config: JSON.parse(JSON.stringify(baseCfg)) },
        { name: "02", config: JSON.parse(JSON.stringify({ ...baseCfg, lockMap: "gl_cas02" })) },
        { name: "03", config: JSON.parse(JSON.stringify({ ...baseCfg, lockMap: "lhz_dun02" })) },
      ],
    });
  }
  return JSON.parse(JSON.stringify(previewQuickConfigStore.get(key)));
}

async function readAccountCharactersInTab() {
  try {
    const res = await fetch("/api/characters", { credentials: "same-origin", signal: AbortSignal.timeout(12000) });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}`, characters: [] };
    const data = await res.json();
    const list = Array.isArray(data?.characters) ? data.characters : [];
    return {
      ok: true,
      characters: list
        .filter((c) => c && c.id != null)
        .map((c) => ({ id: c.id, name: String(c.name || "").trim(), job: c.job || "" })),
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err), characters: [] };
  }
}

async function runTeamProfileOperation({ scope, teamName, action, profileName, onProgress }) {
  const cleanProfName = String(profileName || "").trim();
  const actionLabel = action === "switchProfile"
    ? "切換配置"
    : action === "deleteProfile"
      ? "刪除配置"
      : action === "startAll"
        ? "開始掛機"
        : action === "stopAll"
          ? "停止掛機"
          : "存當前配置";
  if (action === "switchProfile" && !cleanProfName) {
    throw new Error("全隊切換配置請先指定目標配置檔名稱（例如 01、練功、掛王）。");
  }
  if (action === "deleteProfile" && !cleanProfName) {
    throw new Error("全隊刪除配置請先指定要刪除的配置檔名稱（例如 01、練功、掛王）。");
  }

  const report = (msg) => {
    if (typeof onProgress === "function") onProgress(msg);
  };

  const applyToCharactersInTab = async (tab, chars, acctLabel) => {
    const out = [];
    for (const ch of chars) {
      const cid = String(ch.id);
      const cname = String(ch.name || cid);
      const prefix = acctLabel ? `${acctLabel}/${cname}` : cname;
      report(`處理中：${prefix}…`);
      let snap;
      if (preview || !globalThis.chrome?.scripting) {
        snap = buildPreviewSnapshot(cid, cname);
      } else {
        const [inj] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: readGameCharacterConfigInTab,
          args: [cid, cleanLabel(cname, 24)],
        });
        snap = inj?.result;
      }
      if (!snap || !snap.ok) {
        out.push(`✕ ${prefix}（讀取失敗）`);
        continue;
      }
      let cmd = null;
      let targetName = cleanProfName;
      if (action === "startAll") {
        if (snap.running) {
          out.push(`－ ${prefix}（已在掛機）`);
          continue;
        }
        cmd = { type: "start" };
      } else if (action === "stopAll") {
        if (!snap.running) {
          out.push(`－ ${prefix}（已停止）`);
          continue;
        }
        cmd = { type: "stop" };
      } else if (action === "saveCurrent") {
        targetName = cleanProfName || snap.activeProfile || "01";
        cmd = { type: "profileSave", name: targetName, config: snap.config || {} };
      } else if (action === "deleteProfile") {
        const hasProf = Array.isArray(snap.profiles) && snap.profiles.some((p) => p && p.name === cleanProfName);
        if (!hasProf) {
          out.push(`－ ${prefix}（無「${cleanProfName}」）`);
          continue;
        }
        cmd = { type: "profileDelete", name: cleanProfName };
      } else {
        const hasProf = Array.isArray(snap.profiles) && snap.profiles.some((p) => p && p.name === cleanProfName);
        if (!hasProf) {
          out.push(`－ ${prefix}（無「${cleanProfName}」）`);
          continue;
        }
        cmd = { type: "profileApply", name: cleanProfName };
      }

      let cmdRes;
      if (preview || !globalThis.chrome?.scripting) {
        const storeSnap = buildPreviewSnapshot(cid, cname);
        if (cmd.type === "start" || cmd.type === "stop") {
          storeSnap.running = cmd.type === "start";
        } else if (cmd.type === "profileSave") {
          const idx = storeSnap.profiles.findIndex((p) => p.name === cmd.name);
          if (idx >= 0) storeSnap.profiles[idx].config = JSON.parse(JSON.stringify(cmd.config));
          else storeSnap.profiles.push({ name: cmd.name, config: JSON.parse(JSON.stringify(cmd.config)) });
          storeSnap.activeProfile = cmd.name;
        } else if (cmd.type === "profileDelete") {
          storeSnap.profiles = (storeSnap.profiles || []).filter((p) => p.name !== cmd.name);
          if (storeSnap.activeProfile === cmd.name) storeSnap.activeProfile = null;
        } else {
          const found = storeSnap.profiles.find((p) => p.name === cmd.name);
          if (found) {
            storeSnap.activeProfile = found.name;
            storeSnap.config = JSON.parse(JSON.stringify(found.config));
          }
        }
        previewQuickConfigStore.set(cid, storeSnap);
        cmdRes = { ok: true };
      } else {
        const [inj] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: sendGameCharacterCommandInTab,
          args: [cid, cmd],
        });
        cmdRes = inj?.result;
      }
      if (cmdRes?.ok) {
        if (action === "startAll") out.push(`✓ ${prefix} 已開始`);
        else if (action === "stopAll") out.push(`✓ ${prefix} 已停止`);
        else if (action === "deleteProfile") out.push(`✓ ${prefix} 已刪「${targetName}」`);
        else out.push(`✓ ${prefix}→${targetName}`);
      } else {
        out.push(`✕ ${prefix}（${cmdRes?.error || "失敗"}）`);
      }
    }
    return out;
  };

  if (scope === "currentAccount") {
    const chars = liveApplyCharacters();
    if (!chars.length) throw new Error("目前帳號沒有可操作的角色。");
    const tab = (preview || !globalThis.chrome?.scripting) ? null : await findActiveGameTab();
    if (!preview && (!tab || tab.id == null)) throw new Error("找不到已開啟的 playpq.com 遊戲分頁。");
    const results = await applyToCharactersInTab(tab, chars, "");
    return { summary: `目前帳號${actionLabel}完成`, results };
  }

  // scope === "vaultTeam" (cross-account across saved Vault team profiles)
  const targetProfiles = (state.profiles || []).filter((p) => {
    if (!p) return false;
    if (!teamName || teamName === "__ALL__") return true;
    if (teamName === "__NONE__") return !cleanLabel(p.team, 16);
    return p.team === teamName;
  });
  if (!targetProfiles.length) throw new Error("選取的隊伍沒有已保存的帳號。");

  if (preview || !globalThis.chrome?.scripting) {
    const allResults = [];
    for (const prof of targetProfiles) {
      const label = shownLabel(prof) || prof.name || prof.id;
      if (AccountVault.isGoogleAccount(prof)) {
        allResults.push(`－ ${label}（跳過 Google 帳號）`);
        continue;
      }
      const chars = Array.isArray(prof.characters) ? prof.characters.filter((c) => c && c.id != null) : [];
      if (!chars.length) {
        allResults.push(`－ ${label}（無角色資料）`);
        continue;
      }
      allResults.push(...await applyToCharactersInTab(null, chars, label));
    }
    return { summary: `整隊${actionLabel}完成（${targetProfiles.length} 帳）`, results: allResults };
  }

  // Live extension cross-account switching with full restore in finally
  if (state.routeBusy || sessionBusy) throw new Error("請等目前帳號切換或批次操作完成。");
  sessionBusy = true;
  listEl.classList.add("session-switching");
  const allResults = [];
  try {
    await navigator.locks.request("playpq-session", async () => {
      const tabs = await chrome.tabs.query({ currentWindow: true });
      const tab = tabs.find((t) => t.active && isGameUrl(t.url))
        || tabs.find((t) => isGameUrl(t.url))
        || (await chrome.tabs.query({ url: AccountVault.SITE + "*" })).find((t) => !t.incognito && isGameUrl(t.url));
      if (!tab || tab.id == null) throw new Error("找不到已開啟的 playpq.com 遊戲分頁。");
      const store = (await chrome.cookies.getAllCookieStores()).find((s) => s.tabIds.includes(tab.id));
      if (!store || tab.incognito) throw new Error("請在一般視窗執行整隊跨帳號操作。");

      const originalProfile = activeProfile();
      const verifyAccountInTab = () => verifyAccountSession(tab);

      await AccountVault.setSwitchLock(true);
      let switchedAway = false;
      try {
        for (const prof of targetProfiles) {
          const label = shownLabel(prof) || prof.name || prof.id;
          if (AccountVault.isGoogleAccount(prof)) {
            allResults.push(`－ ${label}（跳過 Google 帳號）`);
            continue;
          }
          report(`切換帳號：${label}…`);
          try {
            await AccountVault.replaceSession(store.id, prof, verifyAccountInTab);
            switchedAway = true;
          } catch (err) {
            allResults.push(`✕ ${label}（切換失敗：${err?.message || "錯誤"}）`);
            continue;
          }
          const [charsInj] = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            func: readAccountCharactersInTab,
          });
          const liveChars = charsInj?.result?.ok ? charsInj.result.characters : [];
          if (!liveChars.length) {
            allResults.push(`－ ${label}（讀不到角色清單）`);
            continue;
          }
          allResults.push(...await applyToCharactersInTab(tab, liveChars, label));
        }
      } finally {
        if (switchedAway && originalProfile && !AccountVault.isGoogleAccount(originalProfile)) {
          report(`還原原帳號：${shownLabel(originalProfile) || originalProfile.name}…`);
          await AccountVault.replaceSession(store.id, originalProfile, verifyAccountInTab).catch(() => {});
        }
        await AccountVault.setSwitchLock(false);
      }
    });
  } finally {
    sessionBusy = false;
    listEl.classList.remove("session-switching");
    await refresh().catch(() => {});
  }
  return { summary: `整隊${actionLabel}完成（${targetProfiles.length} 帳）`, results: allResults };
}

const quickConfigController = globalThis.QuickConfigUI
  ? globalThis.QuickConfigUI.createQuickConfigController({
      getCurrentAccount: () => ({
        id: state.current?.accountId != null ? String(state.current.accountId) : "",
        name: cleanLabel(state.current?.account, 64) || "",
      }),
      getLiveCharacters: () => liveApplyCharacters(),
      getVaultTeams: () => ({
        teams: orderedTeams(),
        viewTeam: state.viewTeam || "",
        profiles: (state.profiles || []).map((p) => ({
          id: p.id,
          name: shownLabel(p) || p.name || p.id,
          team: cleanLabel(p.team, 16),
          provider: p.provider || "",
          characters: Array.isArray(p.characters) ? p.characters : [],
        })),
      }),
      runTeamProfileOp: runTeamProfileOperation,
      getPartyLeader: () => (state.current?.loggedIn && state.current?.partyLeader ? { ...state.current.partyLeader } : null),
      updatePartyShare: (patch) => updatePartyShare(patch),
      getVaultCharacterNames: () => {
        const names = [];
        for (const p of (state.profiles || [])) {
          for (const c of (p?.characters || [])) {
            if (c?.name) names.push(String(c.name));
          }
        }
        return names;
      },
      getDefaultCharacter: () => {
        const chars = liveApplyCharacters();
        const activeName = cleanLabel(state.current?.activeCharacterName, 24);
        return chars.find((c) => activeName && cleanLabel(c.name, 24) === activeName) || chars[0] || null;
      },
      readRotationParty: async charId => {
        if (preview) return { party: null };
        const tab = await findActiveGameTab();
        if (tab?.id == null) throw new Error("找不到遊戲分頁");
        const [result] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          args: [String(charId)],
          func: async id => {
            const response = await fetch("/api/characters/" + encodeURIComponent(id) + "/party", {
              credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(8000),
            });
            const data = await response.json();
            if (!response.ok) return { error: data?.error?.message || "讀取隊伍失敗" };
            return data;
          },
        });
        return result?.result;
      },
      readCharacter: async (charId, charName) => {
        if (preview || !globalThis.chrome?.scripting) {
          return buildPreviewSnapshot(charId, charName);
        }
        const tab = await findActiveGameTab();
        if (!tab || tab.id == null) {
          return { ok: false, error: "找不到已開啟的 playpq.com 遊戲分頁。" };
        }
        const [injected] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: readGameCharacterConfigInTab,
          args: [String(charId), cleanLabel(charName, 24)],
        });
        return injected?.result || { ok: false, error: "無法從遊戲分頁讀取角色設定。" };
      },
      sendCommand: async (charId, command) => {
        if (preview || !globalThis.chrome?.scripting) {
          const snap = buildPreviewSnapshot(charId);
          if (command.type === "start") snap.running = true;
          else if (command.type === "stop") snap.running = false;
          else if (command.type === "selectMap") snap.config.lockMap = command.mapId;
          else if (command.type === "updateConfig") snap.config = JSON.parse(JSON.stringify(command.config));
          else if (command.type === "profileSave") {
            const idx = snap.profiles.findIndex((p) => p.name === command.name);
            if (idx >= 0) snap.profiles[idx].config = JSON.parse(JSON.stringify(command.config));
            else snap.profiles.push({ name: command.name, config: JSON.parse(JSON.stringify(command.config)) });
          } else if (command.type === "profileDelete") {
            snap.profiles = snap.profiles.filter((p) => p.name !== command.name);
            if (snap.activeProfile === command.name) snap.activeProfile = null;
          } else if (command.type === "profileApply") {
            const found = snap.profiles.find((p) => p.name === command.name);
            if (found) {
              snap.activeProfile = found.name;
              snap.config = JSON.parse(JSON.stringify(found.config));
            }
          }
          previewQuickConfigStore.set(String(charId), snap);
          return { ok: true };
        }
        const tab = await findActiveGameTab();
        if (!tab || tab.id == null) {
          return { ok: false, error: "找不到已開啟的 playpq.com 遊戲分頁。" };
        }
        const [injected] = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: sendGameCharacterCommandInTab,
          args: [String(charId), command],
        });
        return injected?.result || { ok: false, error: "送出指令失敗。" };
      },
      onToast: (msg) => setToast(msg, 3500),
      onClose: () => {
        if (!preview) refresh().catch(() => {});
      },
    })
  : null;

function openQuickConfigFor(character) {
  if (!quickConfigController) return;
  quickConfigController.openForCharacter(character).catch((err) => {
    setToast(err?.message || String(err));
  });
}

const openQuickConfigBtn = document.querySelector("#open-quick-config");
if (openQuickConfigBtn) {
  openQuickConfigBtn.addEventListener("click", () => openQuickConfigFor(null));
}
const openTeamOpsBtn = document.querySelector("#open-team-ops");
if (openTeamOpsBtn) {
  openTeamOpsBtn.addEventListener("click", () => {
    if (!quickConfigController) return;
    quickConfigController.openForCharacter(null, { openTeamOps: true }).catch((err) => {
      setToast(err?.message || String(err));
    });
  });
}

// ==========================================================================
// Integrated Tools Sub-view (Batch Refine / Market Buy / Quick Mail)
// ==========================================================================
const toolsViewEl = document.querySelector("#tools-view");
const toolsFrameEl = document.querySelector("#tools-frame");
const mainCaptionEl = document.querySelector("#main-caption");
const vaultViewEl = document.querySelector("#vault-view");
const qcViewEl = document.querySelector("#quick-config-view");
let toolsFrameLoaded = false;

function notifyToolsRefresh() {
  if (toolsFrameLoaded && toolsFrameEl?.contentWindow) {
    try { toolsFrameEl.contentWindow.postMessage({ type: "vault-tools:refresh" }, "*"); } catch {}
  }
}

let toolsUnloadTimer = 0;

function openToolsView(initialTab = "") {
  if (!toolsViewEl || !toolsFrameEl) return;
  clearTimeout(toolsUnloadTimer);
  if (qcViewEl) qcViewEl.hidden = true;
  if (vaultViewEl) vaultViewEl.hidden = true;
  if (mainCaptionEl) mainCaptionEl.hidden = true;
  toolsViewEl.hidden = false;
  if (!toolsFrameLoaded) {
    toolsFrameLoaded = true;
    const qs = new URLSearchParams({ embed: "1" });
    if (preview) qs.set("preview", "1");
    toolsFrameEl.src = `tools/tools.html?${qs.toString()}`;
    if (initialTab) {
      toolsFrameEl.addEventListener("load", () => {
        try { toolsFrameEl.contentWindow?.postMessage({ type: "vault-tools:activate", tab: initialTab }, "*"); } catch {}
      }, { once: true });
    }
  } else {
    if (initialTab) {
      try { toolsFrameEl.contentWindow?.postMessage({ type: "vault-tools:activate", tab: initialTab }, "*"); } catch {}
    }
    notifyToolsRefresh();
  }
}

function closeToolsView() {
  if (!toolsViewEl) return;
  toolsViewEl.hidden = true;
  if (mainCaptionEl) mainCaptionEl.hidden = false;
  if (vaultViewEl) vaultViewEl.hidden = false;
  clearTimeout(toolsUnloadTimer);
  if (toolsFrameLoaded && toolsFrameEl) {
    toolsUnloadTimer = setTimeout(() => {
      if (toolsViewEl?.hidden && toolsFrameEl) {
        toolsFrameLoaded = false;
        toolsFrameEl.src = "about:blank";
      }
    }, 60000);
  }
  if (!preview) refresh().catch(() => {});
}

async function bindItemShortcuts() {
  const {id} = await chrome.windows.getCurrent();
  const key = "open-item:" + id;
  let pending = Promise.resolve();
  const consume = () => {
    pending = pending.then(async () => {
      const request = (await chrome.storage.session.get(key))[key];
      if (!request) return;
      await chrome.storage.session.remove(key);
      if (Date.now() - request.at > 30000) return;
      if (sessionBusy || state.routeBusy) throw new Error("帳號切換中，請稍後再試。");
      await refresh();
      const character = liveApplyCharacters().find(c => c.name === request.charName &&
        (request.charId == null || String(c.id) === String(request.charId)));
      if (!character || sessionBusy || (playingCharacterName() && playingCharacterName() !== character.name)) {
        throw new Error("無法確認目前角色，請在遊戲中重新開啟右鍵選單。");
      }
      if (toolsViewEl) toolsViewEl.hidden = true;
      await quickConfigController.openItem(character, request.itemId);
    }).catch(error => setToast(error.message || String(error)));
  };
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "session" && changes[key]?.newValue) consume();
  });
  consume();
}
async function syncJobLabelsFromCatalog() {
  if (preview || !globalThis.chrome?.runtime?.sendMessage) return;
  try {
    const res = await chrome.runtime.sendMessage({ type: "ro-vault:get-catalogs", keys: ["jobLabels"] });
    if (res?.ok && res.catalogs?.jobLabels && typeof AccountVault?.setJobLabels === "function") {
      AccountVault.setJobLabels(res.catalogs.jobLabels);
      render();
    }
  } catch {}
}
if (!preview) {
  void syncJobLabelsFromCatalog();
  if (globalThis.chrome?.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.pq_cat_meta_v1) void syncJobLabelsFromCatalog();
    });
  }
}

if (!preview && quickConfigController) bindItemShortcuts().catch(error => setToast(error.message));

const openToolsBtn = document.querySelector("#open-tools");
if (openToolsBtn) openToolsBtn.addEventListener("click", () => openToolsView());
(() => {
  if (preview || !globalThis.chrome?.identity?.getProfileUserInfo || !globalThis.crypto?.subtle?.digest) return;
  const OWNER_HASH = "155b9869bead2344e0d3ab1784613934748b675bf3ed4815747911b008d89b56";
  const getProfile = () => new Promise((resolve) => {
    try {
      const maybePromise = chrome.identity.getProfileUserInfo({ accountStatus: "ANY" }, (info) => resolve(info || null));
      if (maybePromise && typeof maybePromise.then === "function") maybePromise.then(resolve, () => resolve(null));
    } catch { resolve(null); }
  });
  getProfile().then(async (info) => {
    const email = String(info?.email || "").trim().toLowerCase();
    if (!email) return;
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(email));
    const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    if (hex !== OWNER_HASH) return;
    if (openToolsBtn) openToolsBtn.title = "批次裝備精練・攤位購買・快速寄信・娛樂場";
    const titleEl = document.querySelector("#tools-view .tools-title");
    if (titleEl) titleEl.textContent = "實用工具（精練・攤位・寄信・娛樂場）";
  }).catch(() => {});
})();
const toolsBackBtn = document.querySelector("#tools-back");
if (toolsBackBtn) toolsBackBtn.addEventListener("click", closeToolsView);
const toolsPopoutBtn = document.querySelector("#tools-popout");
if (toolsPopoutBtn) {
  toolsPopoutBtn.addEventListener("click", async () => {
    const qs = preview ? "?preview=1" : "";
    const url = globalThis.chrome?.runtime?.getURL ? chrome.runtime.getURL(`tools/tools.html${qs}`) : `tools/tools.html${qs}`;
    if (globalThis.chrome?.windows?.create) {
      await chrome.windows.create({ url, type: "popup", width: 420, height: 740, focused: true }).catch(() => {});
    } else {
      window.open(url, "_blank", "width=420,height=740");
    }
  });
}
