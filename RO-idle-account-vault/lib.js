(function (root) {
  const SITE = "https://playpq.com/";
  const LB_COOKIE = "ro_lb2";

  function cookieHost(cookie) {
    return String(cookie.domain || "playpq.com").replace(/^\./, "");
  }

  function cookieUrl(cookie) {
    const protocol = "https";
    const path = cookie.path || "/";
    return `${protocol}://${cookieHost(cookie)}${path}`;
  }

function isHostOnly(cookie) {
  if (typeof cookie.hostOnly === "boolean") return cookie.hostOnly;
  return !String(cookie.domain || "").startsWith(".");
}

function cookieSetDetails(cookie) {
  const details = {
    url: cookieUrl(cookie),
    name: cookie.name,
    value: cookie.value,
    path: cookie.path || "/",
    secure: Boolean(cookie.secure),
    httpOnly: Boolean(cookie.httpOnly),
  };
  if (cookie.storeId) details.storeId = cookie.storeId;
  if (!isHostOnly(cookie) && cookie.domain) details.domain = cookie.domain;
  if (typeof cookie.expirationDate === "number") details.expirationDate = cookie.expirationDate;
  if (cookie.sameSite === "lax" || cookie.sameSite === "strict" || cookie.sameSite === "no_restriction") {
    details.sameSite = cookie.sameSite;
  }
  if (cookie.partitionKey) details.partitionKey = cookie.partitionKey;
  if (String(cookie.name || "").startsWith("__Host-")) {
    details.secure = true;
    details.path = "/";
    details.url = `https://${cookieHost(cookie)}/`;
    delete details.domain;
  }
  return details;
}

  function cookieRemoveDetails(cookie) {
    const details = { url: cookieUrl(cookie), name: cookie.name };
    if (cookie.storeId) details.storeId = cookie.storeId;
    if (cookie.partitionKey) details.partitionKey = cookie.partitionKey;
    return details;
  }

let dynamicJobLabels = {};

function setJobLabels(labels) {
  dynamicJobLabels = labels && typeof labels === "object" ? { ...labels } : {};
}

function getJobLabels() {
  return dynamicJobLabels;
}

function jobName(job) {
  if (typeof job !== "string") return "";
  const key = job.trim();
  return dynamicJobLabels[key] || "";
}

function authBags(me) {
  if (!me || typeof me !== "object") return [];
  return [me, me.user, me.account, me.google, me.profile].filter((bag) => bag && typeof bag === "object");
}

function pickAccount(me) {
  const keys = ["discordUsername", "discordName", "username", "account", "name", "email", "displayName", "googleEmail", "googleName", "nickname"];
  for (const bag of authBags(me)) {
    for (const key of keys) {
      const value = bag[key];
      if (typeof value === "string" && value.trim()) return value.trim().slice(0, 64);
    }
  }
  return null;
}

function pickGoogleAccount(me) {
  for (const bag of authBags(me)) {
    for (const key of ["googleEmail", "email"]) {
      if (typeof bag[key] === "string" && bag[key].trim()) return bag[key].trim().slice(0, 64);
    }
  }
  return pickAccount(me);
}

function parseAccountId(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && /^[0-9]{1,24}$/.test(value.trim())) return value.trim();
  return null;
}

function pickAccountId(me) {
  const keys = ["accountId", "userId", "uid", "id"];
  for (const bag of authBags(me)) {
    for (const key of keys) {
      const id = parseAccountId(bag[key]);
      if (id != null) return id;
    }
  }
  return null;
}

function pickProvider(me) {
  if (!me || typeof me !== "object") return "";
  if (typeof me.provider === "string" && me.provider.trim()) return me.provider.trim().slice(0, 16);
  if (me.discordId || me.discordLinked || me.discord) return "discord";
  if (me.googleLinked || me.google) return "google";
  return "";
}

function combineCharacters(payload, alts) {
  const primary = payload && Array.isArray(payload.characters) ? payload.characters : [];
  const extra = Array.isArray(alts) ? alts : [];
  const seen = new Set();
  const list = [];
  [...primary, ...extra].forEach((character) => {
    if (!character || character.id == null) return;
    const id = String(character.id);
    if (seen.has(id)) return;
    seen.add(id);
    list.push(character);
  });
  return { characters: list };
}

function pickCharacters(payload) {
  const list = payload && Array.isArray(payload.characters) ? payload.characters : [];
  return list.map((character) => {
    const jobKey = [character && character.job, character && character.jobName].find((value) => typeof value === "string" && value.trim());
    const level = character && (typeof character.baseLv === "number" ? character.baseLv : character.baseLevel);
    const jobLevel = character && (typeof character.jobLv === "number" ? character.jobLv : character.jobLevel);
    const job = jobKey ? jobKey.trim() : null;
    return {
      id: character && character.id != null ? character.id : null,
      name: character && typeof character.name === "string" && character.name.trim() ? character.name.trim().slice(0, 24) : "未命名",
      baseLv: typeof level === "number" ? level : null,
      jobLv: typeof jobLevel === "number" ? jobLevel : null,
      job,
      jobLabel: job ? (jobName(job) || job) : null,
      running: Boolean(character && character.running),
    };
  });
}

  function volatileCookie(cookie) {
    const name = cookie && cookie.name ? String(cookie.name) : "";
    return name === "ro_google" || name.startsWith("ro_lb");
  }

  function durableCookies(cookies) {
    return (cookies || []).filter((cookie) => cookie && !volatileCookie(cookie));
  }

  function isSiteCookie(cookie) {
    return cookie?.name && typeof cookie.value === "string" &&
      ["playpq.com", ".playpq.com"].includes(cookie.domain) &&
      (!cookie.partitionKey || cookie.partitionKey.topLevelSite === "https://playpq.com");
  }

  async function replaceSession(storeId, profile, verify) {
    const next = durableCookies(profile?.cookies).filter(cookie =>
      isSiteCookie(cookie) && (cookie.storeId == null || cookie.storeId === storeId) &&
      (cookie.expirationDate == null || cookie.expirationDate > Date.now() / 1000));
    if (profile && (!next.length || profile.accountId == null)) {
      throw new Error("沒有可用的遊戲 Cookie，請用 Discord 重新登入並記住帳號。");
    }
    const read = async () => (await listSiteCookies()).filter(c => c.storeId === storeId);
    const previous = await read();
    async function replace(current, saved) {
      for (const cookie of current) {
        if (!await chrome.cookies.remove(cookieRemoveDetails(cookie))) throw new Error("無法清除遊戲 Cookie。");
      }
      for (const cookie of saved) {
        const result = await chrome.cookies.set(cookieSetDetails({...cookie, storeId}));
        if (!result || result.value !== cookie.value) throw new Error("無法還原遊戲 Cookie。");
      }
    }
    try {
      await replace(previous, next);
      if (profile && String(await verify()) !== String(profile.accountId)) {
        throw new Error("登入已失效或帳號不符，請用 Discord 重新登入並記住帳號。");
      }
    } catch (error) {
      try { await replace(await read(), previous); }
      catch { throw new Error("切換失敗且無法還原原帳號，請重新登入。"); }
      throw error;
    }
  }

  async function listSiteCookies() {
    const domain = "playpq.com";
    const plain = await chrome.cookies.getAll({ domain });
    const partitioned = await chrome.cookies.getAll({
      domain,
      partitionKey: { topLevelSite: "https://playpq.com" },
    }).catch(() => []);
    const seen = new Set();
    const merged = [];
    [...plain, ...partitioned].forEach((cookie) => {
      if (!isSiteCookie(cookie)) return;
      const key = [
        cookie.name,
        cookie.domain,
        cookie.path,
        cookie.storeId || "",
        cookie.partitionKey ? JSON.stringify(cookie.partitionKey) : "",
      ].join("\n");
      if (seen.has(key)) return;
      seen.add(key);
      merged.push(cookie);
    });
    return merged;
  }

  async function setSwitchLock(locked) {
    if (!globalThis.chrome || !chrome.storage || !chrome.storage.session) return;
    if (locked) await chrome.storage.session.set({ switchLockUntil: Date.now() + 60000 });
    else await chrome.storage.session.remove("switchLockUntil");
  }

  async function switchLocked() {
    if (!globalThis.chrome || !chrome.storage || !chrome.storage.session) return false;
    const stored = await chrome.storage.session.get({ switchLockUntil: 0 });
    return typeof stored.switchLockUntil === "number" && stored.switchLockUntil > Date.now();
  }

  async function fingerprintCookies(cookies) {
    const source = durableCookies(cookies)
      .map((cookie) => `${cookie.name}=${cookie.path || "/"}\n${cookie.value}`)
      .sort()
      .join("\n");
    const encoded = new TextEncoder().encode(source);
    const digest = await crypto.subtle.digest("SHA-256", encoded);
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("").slice(0, 16);
  }

function characterIds(characters) {
  return new Set((characters || []).map((character) => (character && character.id != null ? String(character.id) : "")).filter(Boolean));
}

function sameAccountId(left, right) {
  if (left == null || right == null || left === "" || right === "") return false;
  return String(left) === String(right);
}

function idsDiffer(profile, login) {
  if (!profile || !login) return false;
  if (profile.accountId == null || profile.accountId === "" || login.accountId == null || login.accountId === "") return false;
  return String(profile.accountId) !== String(login.accountId);
}

function characterSubset(profile, login) {
  const live = characterIds(login && login.characters);
  const saved = characterIds(profile && profile.characters);
  if (!live.size || !saved.size) return false;
  for (const id of live) {
    if (!saved.has(id)) return false;
  }
  return true;
}

function isGoogleAccount(profile) {
  return String(profile?.provider ?? "").trim().toLowerCase() === "google";
}

function googleAccountOnly(profile) {
  if (!isGoogleAccount(profile)) return profile;
  const {id, name, account, accountId, label, team, pinned, sortOrder, createdAt, updatedAt} = profile;
  const characters = pickCharacters({characters: profile.characters});
  return {id, name, account, accountId, label, team, pinned, ...(Number.isFinite(sortOrder) ? {sortOrder} : {}), createdAt, updatedAt, provider: "google", characters};
}

function updateGoogleCharacters(profile, {accountId, characters, charactersKnown}) {
  if (!isGoogleAccount(profile) || !charactersKnown || idsDiffer(profile, {accountId})) return profile;
  const next = googleAccountOnly({...profile, accountId: accountId ?? profile.accountId, characters});
  if (sameAccountId(next.accountId, profile.accountId) === false && next.accountId != null ||
      JSON.stringify(next.characters) !== JSON.stringify(profile.characters ?? [])) {
    return {...next, updatedAt: Date.now()};
  }
  return profile;
}

function findLoginProfile(profiles, login) {
  if (!login) return null;
  const list = (Array.isArray(profiles) ? profiles : []).filter(profile =>
    !login.provider || isGoogleAccount(profile) === isGoogleAccount(login));
  if (login.accountId != null && login.accountId !== "") {
    const byId = list.filter((profile) => sameAccountId(profile.accountId, login.accountId));
    if (byId.length === 1) return byId[0];
    if (byId.length > 1) return null;
  }
  if (login.fingerprint) {
    const byFingerprint = list.filter((profile) => profile.fingerprint && profile.fingerprint === login.fingerprint && !idsDiffer(profile, login));
    if (byFingerprint.length === 1) return byFingerprint[0];
    if (byFingerprint.length > 1) return null;
  }
  const account = typeof login.account === "string" ? login.account.trim() : "";
  if (account && account !== "Google 帳號") {
    const byAccount = list.filter((profile) => typeof profile.account === "string" && profile.account === account && !idsDiffer(profile, login));
    if (byAccount.length === 1) return byAccount[0];
  }
  const loginName = typeof login.loginName === "string" ? login.loginName.trim() : "";
  if (loginName) {
    const byLoginName = list.filter(profile => profile.account === loginName && !idsDiffer(profile, login));
    if (byLoginName.length === 1) return byLoginName[0];
  }
  const byCharacters = list.filter((profile) => characterSubset(profile, login) && !idsDiffer(profile, login));
  if (byCharacters.length === 1) return byCharacters[0];
  return null;
}

function profileMatchesLogin(profile, login) {
  if (!profile || !login || idsDiffer(profile, login)) return false;
  if (sameAccountId(profile.accountId, login.accountId)) return true;
  if (profile.fingerprint && login.fingerprint && profile.fingerprint === login.fingerprint) return true;
  return false;
}

function storageCharacterId(key) {
  if (key.startsWith("ro-idle:lastSeen:")) return key.slice("ro-idle:lastSeen:".length);
  if (key.startsWith("ro-idle:statsBase:")) return key.slice("ro-idle:statsBase:".length);
  return "";
}

function keepAccountStorage(existingStorage, liveStorage, characters) {
  const ids = new Set((characters || []).map((character) => (character && character.id != null ? String(character.id) : "")).filter(Boolean));
  const existing = existingStorage || {};
  const live = liveStorage || {};
  const liveIds = new Set();
  Object.keys(live).forEach((key) => {
    const id = storageCharacterId(key);
    if (id) liveIds.add(id);
  });
  const matchesAccount = !liveIds.size || [...liveIds].some((id) => ids.has(id));
  if (!matchesAccount) return { ...existing };
  const next = {};
  Object.entries(existing).forEach(([key, value]) => {
    const id = storageCharacterId(key);
    if (id && ids.has(id)) next[key] = value;
  });
  Object.entries(live).forEach(([key, value]) => {
    const id = storageCharacterId(key);
    if (!id || ids.has(id)) next[key] = value;
  });
  return next;
}

  function describeCharacters(characters) {
  if (!characters || !characters.length) return "還沒有角色";
  return characters
    .map((character) => {
      const job = character.jobLabel ? ` ${character.jobLabel}` : "";
      const level = character.baseLv != null ? ` Lv.${character.baseLv}` : "";
      const running = character.running ? "・掛機中" : "";
      return `${character.name}${job}${level}${running}`;
    })
    .join("、");
}

const VALID_ROUTE_ROLES = new Set(["output", "support", "assist"]);

function cleanBackupText(value, max) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function normalizeBackupProfile(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const id = cleanBackupText(raw.id, 80) || (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : `imp-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`);
  const provider = cleanBackupText(raw.provider, 16);
  const account = cleanBackupText(raw.account, 64) || null;
  const name = cleanBackupText(raw.name, 64) || account || (provider === "google" ? "Google 帳號" : "帳號未記錄");
  const accountId = parseAccountId(raw.accountId);
  const characters = pickCharacters({ characters: raw.characters });
  const base = {
    id,
    name,
    account,
    accountId,
    provider,
    label: cleanBackupText(raw.label, 24),
    team: cleanBackupText(raw.team, 16),
    jobLabel: cleanBackupText(raw.jobLabel, 16),
    pinned: Boolean(raw.pinned),
    ...(Number.isFinite(raw.sortOrder) ? { sortOrder: raw.sortOrder } : {}),
    characters,
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now(),
  };
  return googleAccountOnly(base);
}

function buildVaultBackup(storageDump) {
  const dump = storageDump && typeof storageDump === "object" ? storageDump : {};
  const profiles = (Array.isArray(dump.profiles) ? dump.profiles : [])
    .map(normalizeBackupProfile)
    .filter(Boolean);
  const validIds = new Set(profiles.map((item) => item.id));
  const teams = [...new Set(
    (Array.isArray(dump.teams) ? dump.teams : [])
      .map((team) => cleanBackupText(team, 16))
      .filter(Boolean)
  )];
  const credentials = {};
  for (const [key, value] of Object.entries(dump)) {
    if (!key.startsWith("credentials:")) continue;
    const id = key.slice("credentials:".length);
    if (!validIds.has(id) || !value || typeof value !== "object") continue;
    const account = cleanBackupText(value.account, 128);
    const password = typeof value.password === "string" ? value.password : "";
    if (account && password) credentials[key] = { account, password };
  }
  const routeCharacterRoles = {};
  if (dump.routeCharacterRoles && typeof dump.routeCharacterRoles === "object") {
    for (const [key, role] of Object.entries(dump.routeCharacterRoles)) {
      if (typeof key === "string" && key.trim() && VALID_ROUTE_ROLES.has(role)) {
        routeCharacterRoles[key.trim()] = role;
      }
    }
  }
  const mapOverrideStash = Array.isArray(dump.pq_map_override_stash_v1)
    ? dump.pq_map_override_stash_v1
    : (Array.isArray(dump.mapOverrideStash) ? dump.mapOverrideStash : []);
  return {
    format: "ro-idle-account-vault-backup",
    version: 1,
    exportedAt: Date.now(),
    teams,
    viewTeam: cleanBackupText(dump.viewTeam, 16),
    profiles,
    credentials,
    routeCharacterRoles,
    ...(mapOverrideStash.length ? { mapOverrideStash } : {}),
  };
}

function parseVaultBackup(input) {
  let data = input;
  if (typeof input === "string") {
    try {
      data = JSON.parse(input.replace(/^\uFEFF/, ""));
    } catch {
      throw new Error("備份檔不是有效的 JSON 格式。");
    }
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("備份檔格式不正確。");
  }
  const isStructured = data.format === "ro-idle-account-vault-backup";
  if (isStructured && (typeof data.version !== "number" || data.version > 1)) {
    throw new Error("這個備份檔來自較新的版本，請更新擴充功能後再匯入。");
  }
  const rawProfiles = Array.isArray(data.profiles) ? data.profiles : null;
  const rawTeams = Array.isArray(data.teams) ? data.teams : [];
  if (!rawProfiles && !rawTeams.length) {
    throw new Error("這不是帳號櫃備份檔（找不到 profiles 或 teams 資料）。");
  }
  const profiles = (rawProfiles || []).map(normalizeBackupProfile).filter(Boolean);
  const validIds = new Set(profiles.map((item) => item.id));
  const teams = [...new Set(rawTeams.map((team) => cleanBackupText(team, 16)).filter(Boolean))];
  profiles.forEach((profile) => {
    if (profile.team && !teams.includes(profile.team)) teams.push(profile.team);
  });

  const credentials = {};
  const credSource = isStructured && data.credentials && typeof data.credentials === "object" ? data.credentials : data;
  for (const [key, value] of Object.entries(credSource)) {
    if (!key.startsWith("credentials:")) continue;
    const id = key.slice("credentials:".length);
    if (!validIds.has(id) || !value || typeof value !== "object") continue;
    const account = cleanBackupText(value.account, 128);
    const password = typeof value.password === "string" ? value.password : "";
    if (account && password) credentials[key] = { account, password };
  }

  const routeCharacterRoles = {};
  if (data.routeCharacterRoles && typeof data.routeCharacterRoles === "object") {
    for (const [key, role] of Object.entries(data.routeCharacterRoles)) {
      if (typeof key === "string" && key.trim() && VALID_ROUTE_ROLES.has(role)) {
        routeCharacterRoles[key.trim()] = role;
      }
    }
  }

  const mapOverrideStash = Array.isArray(data.mapOverrideStash)
    ? data.mapOverrideStash
    : (Array.isArray(data.pq_map_override_stash_v1) ? data.pq_map_override_stash_v1 : []);

  return {
    teams,
    viewTeam: cleanBackupText(data.viewTeam, 16),
    profiles,
    credentials,
    routeCharacterRoles,
    mapOverrideStash,
  };
}

function mergeVaultBackup(current, backup) {
  const existingProfiles = Array.isArray(current?.profiles) ? current.profiles.slice() : [];
  const existingTeams = Array.isArray(current?.teams) ? current.teams.slice() : [];
  const existingRoles = current?.routeRoles && typeof current.routeRoles === "object" ? { ...current.routeRoles } : {};

  const mergedTeams = [...existingTeams];
  let teamsAdded = 0;
  for (const team of backup.teams || []) {
    if (team && !mergedTeams.includes(team)) {
      mergedTeams.push(team);
      teamsAdded += 1;
    }
  }

  const mergedProfiles = existingProfiles.slice();
  const credentialsToSet = {};
  let added = 0;
  let updated = 0;
  let credentialsImported = 0;

  for (const incoming of backup.profiles || []) {
    const matchIndex = mergedProfiles.findIndex((item) => {
      if (item.id === incoming.id) return true;
      if (isGoogleAccount(item) !== isGoogleAccount(incoming)) return false;
      if (sameAccountId(item.accountId, incoming.accountId)) return true;
      if (!isGoogleAccount(incoming) && item.account && incoming.account && item.account === incoming.account && !idsDiffer(item, incoming)) return true;
      return false;
    });
    const oldCred = backup.credentials?.[`credentials:${incoming.id}`];
    if (matchIndex >= 0) {
      const target = mergedProfiles[matchIndex];
      const combined = googleAccountOnly({
        ...target,
        ...incoming,
        id: target.id,
        label: incoming.label || target.label || "",
        team: incoming.team || target.team || "",
        characters: incoming.characters?.length ? incoming.characters : (target.characters || []),
        updatedAt: Math.max(target.updatedAt || 0, incoming.updatedAt || 0, Date.now()),
      });
      mergedProfiles[matchIndex] = combined;
      if (oldCred && !isGoogleAccount(combined)) {
        credentialsToSet[`credentials:${target.id}`] = oldCred;
        credentialsImported += 1;
      }
      updated += 1;
    } else {
      mergedProfiles.push(incoming);
      if (oldCred && !isGoogleAccount(incoming)) {
        credentialsToSet[`credentials:${incoming.id}`] = oldCred;
        credentialsImported += 1;
      }
      added += 1;
    }
  }

  const mergedRoles = { ...existingRoles, ...(backup.routeCharacterRoles || {}) };
  const viewTeam = cleanBackupText(current?.viewTeam, 16) || cleanBackupText(backup.viewTeam, 16) || "";
  const existingStash = Array.isArray(current?.mapOverrideStash) ? current.mapOverrideStash : [];
  const incomingStash = Array.isArray(backup.mapOverrideStash) ? backup.mapOverrideStash : [];
  const stashById = new Map();
  for (const item of existingStash) {
    if (item && typeof item === "object" && item.id) stashById.set(String(item.id), item);
  }
  let stashAdded = 0;
  for (const item of incomingStash) {
    if (!item || typeof item !== "object" || !item.id) continue;
    const key = String(item.id);
    if (!stashById.has(key)) stashAdded += 1;
    const prev = stashById.get(key);
    if (!prev || (Number(item.savedAt) || 0) >= (Number(prev.savedAt) || 0)) {
      stashById.set(key, item);
    }
  }
  const mergedStash = [...stashById.values()].sort((a, b) => (Number(b.savedAt) || 0) - (Number(a.savedAt) || 0));

  return {
    profiles: mergedProfiles,
    teams: mergedTeams,
    viewTeam,
    credentialsToSet,
    routeRoles: mergedRoles,
    mapOverrideStash: mergedStash,
    stats: { added, updated, teamsAdded, credentialsImported, stashAdded },
  };
}

  root.AccountVault = {
    SITE,
    LB_COOKIE,
    cookieUrl,
    isHostOnly,
    cookieSetDetails,
    cookieRemoveDetails,
    pickAccount,
    pickAccountId,
    parseAccountId,
    pickProvider,
    isGoogleAccount,
    googleAccountOnly,
    updateGoogleCharacters,
    pickGoogleAccount,
    jobName,
    setJobLabels,
    getJobLabels,
    combineCharacters,
    pickCharacters,
    profileMatchesLogin,
    findLoginProfile,
    fingerprintCookies,
    volatileCookie,
    durableCookies,
    replaceSession,
    listSiteCookies,
    setSwitchLock,
    switchLocked,
    keepAccountStorage,
    describeCharacters,
    buildVaultBackup,
    parseVaultBackup,
    mergeVaultBackup,
  };
})(globalThis);
