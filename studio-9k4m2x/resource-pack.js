// Studio optional local resource-pack loader (IndexedDB-backed, 100% client-side).
// Supports standard playpq.com base resource pack ZIPs as well as playpq-watch-v1
// archives (atlas / watch / motion / supplement) with lazy on-demand slicing.

const DB_NAME = "studio-resource-pack";
const DB_VERSION = 1;
const STORE_NAME = "packs";

const MIME_BY_EXT = {
  png: "image/png",
  webp: "image/webp",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  json: "application/json",
};

function mimeForPath(path) {
  const dot = path.lastIndexOf(".");
  if (dot < 0) return "application/octet-stream";
  return MIME_BY_EXT[path.slice(dot + 1).toLowerCase()] || "application/octet-stream";
}

function normalizePath(raw) {
  return String(raw || "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "")
    .replace(/^\.\//, "");
}

// ── Zero-dependency ZIP Central Directory Indexer ───────────────────────────
// Works for both standard ZIP files and playpq-watch-v1 files (which are
// standard ZIP archives with a 15-byte "playpq-watch-v1" trailer).
export async function indexZipBlob(blob) {
  const size = blob.size;
  if (size < 22) throw new Error("檔案過小，不是有效的資源包 ZIP");

  const tailLen = Math.min(size, 65536 + 128);
  const tailBuf = await blob.slice(size - tailLen, size).arrayBuffer();
  const tailView = new DataView(tailBuf);

  // Scan backwards for End of Central Directory (PK\x05\x06 = 0x06054b50)
  let eocdPos = -1;
  for (let i = tailLen - 22; i >= 0; i -= 1) {
    if (tailView.getUint32(i, true) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) {
    throw new Error("找不到 ZIP 索引區段，請確認選擇的是正確的 playpq.com 資源包檔案");
  }

  let cdSize = tailView.getUint32(eocdPos + 12, true);
  let cdOffset = tailView.getUint32(eocdPos + 16, true);
  let totalEntries = tailView.getUint16(eocdPos + 10, true);

  // ZIP64 EOCD Locator check (PK\x06\x07 = 0x07064b50) 20 bytes before EOCD
  if (cdOffset === 0xffffffff || cdSize === 0xffffffff || totalEntries === 0xffff) {
    const locPos = eocdPos - 20;
    if (locPos >= 0 && tailView.getUint32(locPos, true) === 0x07064b50) {
      const z64Off = Number(tailView.getBigUint64(locPos + 8, true));
      if (z64Off >= 0 && z64Off + 56 <= size) {
        const z64View = new DataView(await blob.slice(z64Off, z64Off + 56).arrayBuffer());
        if (z64View.getUint32(0, true) === 0x06064b50) {
          totalEntries = Number(z64View.getBigUint64(32, true));
          cdSize = Number(z64View.getBigUint64(40, true));
          cdOffset = Number(z64View.getBigUint64(48, true));
        }
      }
    }
  }

  if (cdOffset < 0 || cdSize <= 0 || cdOffset + cdSize > size) {
    throw new Error("資源包 ZIP 中央目錄範圍異常");
  }

  const cdBuf = await blob.slice(cdOffset, cdOffset + cdSize).arrayBuffer();
  const cdView = new DataView(cdBuf);
  const cdBytes = new Uint8Array(cdBuf);
  const decoder = new TextDecoder("utf-8", { fatal: false });

  // entries: path -> [localHeaderOffset, compSize, uncompSize, method]
  const entries = Object.create(null);
  let pos = 0;
  let count = 0;
  while (pos + 46 <= cdBytes.length) {
    if (cdView.getUint32(pos, true) !== 0x02014b50) break;
    const method = cdView.getUint16(pos + 10, true);
    let compSize = cdView.getUint32(pos + 20, true);
    let uncompSize = cdView.getUint32(pos + 24, true);
    const nameLen = cdView.getUint16(pos + 28, true);
    const extraLen = cdView.getUint16(pos + 30, true);
    const commentLen = cdView.getUint16(pos + 32, true);
    let localOff = cdView.getUint32(pos + 42, true);

    const nameStart = pos + 46;
    const rawName = decoder.decode(cdBytes.subarray(nameStart, nameStart + nameLen));

    // Handle ZIP64 extra field if needed
    if (localOff === 0xffffffff || compSize === 0xffffffff || uncompSize === 0xffffffff) {
      let ep = nameStart + nameLen;
      const eEnd = ep + extraLen;
      while (ep + 4 <= eEnd) {
        const hdrId = cdView.getUint16(ep, true);
        const dataLen = cdView.getUint16(ep + 2, true);
        if (hdrId === 0x0001) {
          let cursor = ep + 4;
          if (uncompSize === 0xffffffff && cursor + 8 <= ep + 4 + dataLen) {
            uncompSize = Number(cdView.getBigUint64(cursor, true));
            cursor += 8;
          }
          if (compSize === 0xffffffff && cursor + 8 <= ep + 4 + dataLen) {
            compSize = Number(cdView.getBigUint64(cursor, true));
            cursor += 8;
          }
          if (localOff === 0xffffffff && cursor + 8 <= ep + 4 + dataLen) {
            localOff = Number(cdView.getBigUint64(cursor, true));
          }
          break;
        }
        ep += 4 + dataLen;
      }
    }

    pos = nameStart + nameLen + extraLen + commentLen;
    if (!rawName || rawName.endsWith("/")) continue;
    if (method !== 0 && method !== 8) continue;

    const clean = normalizePath(rawName);
    if (!clean) continue;
    entries[clean] = [localOff, compSize, uncompSize, method];
    count += 1;
  }

  // Fallback: if archive has a playpq-watch-v1 trailer and standard ZIP CD had 0 entries
  // (custom packed archive with embedded JSON index), check for known index format
  if (count === 0) {
    throw new Error("資源包內沒有可讀取的圖檔或設定檔");
  }

  return { entries, count };
}

async function extractZipEntryBlob(archiveBlob, meta, assetPath) {
  const [localOff, compSize, _uncompSize, method] = meta;
  const lhBuf = await archiveBlob.slice(localOff, localOff + 30).arrayBuffer();
  const lhView = new DataView(lhBuf);
  if (lhView.getUint32(0, true) !== 0x04034b50) {
    throw new Error(`Invalid local header for ${assetPath}`);
  }
  const nameLen = lhView.getUint16(26, true);
  const extraLen = lhView.getUint16(28, true);
  const dataStart = localOff + 30 + nameLen + extraLen;
  const rawSlice = archiveBlob.slice(dataStart, dataStart + compSize);
  const mime = mimeForPath(assetPath);

  if (method === 0) {
    return rawSlice.type === mime ? rawSlice : rawSlice.slice(0, rawSlice.size, mime);
  }
  if (method === 8) {
    if (typeof DecompressionStream !== "function") {
      throw new Error("瀏覽器不支援 DecompressionStream，請更新瀏覽器後再匯入資源包");
    }
    const stream = rawSlice.stream().pipeThrough(new DecompressionStream("deflate-raw"));
    const ab = await new Response(stream).arrayBuffer();
    return new Blob([ab], { type: mime });
  }
  throw new Error(`Unsupported ZIP compression method ${method}`);
}

function classifyPack(entries, fileName = "") {
  const keys = Object.keys(entries);
  const hasItems = keys.some((k) => k.startsWith("client/item/"));
  const hasSkills = keys.some((k) => k.startsWith("client/skill/"));
  const hasMobJson = keys.some((k) => k.startsWith("client/mob/") && k.endsWith(".json"));
  const hasBattleAvatar = Object.prototype.hasOwnProperty.call(entries, "avatar/battle/index.json")
    || keys.some((k) => k.startsWith("avatar/battle/"));
  const hasBackdrop = keys.some((k) => k.startsWith("client/backdrop/map/") || k.startsWith("client/watch/"));
  const hasManifest = Object.prototype.hasOwnProperty.call(entries, "avatar/manifest.json");

  if (hasItems || hasSkills) {
    return { key: "base", label: "基礎資源包（道具／技能／圖示）" };
  }
  if (hasBattleAvatar || hasMobJson) {
    return { key: "watch", label: "觀看動畫包（角色與魔物動作）" };
  }
  if (hasBackdrop || hasManifest) {
    return { key: "atlas", label: "形象與地圖包（背景／角色圖）" };
  }
  const safeName = String(fileName || "extra").replace(/[^A-Za-z0-9_.-]/g, "_").slice(0, 48);
  return { key: `extra:${safeName}`, label: `補充資源包（${fileName || "自訂"}）` };
}

// ── IndexedDB Persistence ───────────────────────────────────────────────────
function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("瀏覽器不支援 IndexedDB"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    req.onerror = () => reject(req.error || new Error("無法開啟本機資源包資料庫"));
    req.onsuccess = () => resolve(req.result);
  });
}

async function idbPutRecord(record) {
  const db = await openDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error("寫入中斷"));
    });
  } catch (err) {
    // Fallback for browsers that fail structured-cloning File/Blob directly
    if (err instanceof DOMException && (err.name === "DataCloneError" || err.name === "UnknownError") && record.blob instanceof Blob) {
      const bytes = await record.blob.arrayBuffer();
      const fallbackRec = { ...record, blob: null, bytes };
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(fallbackRec);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } else {
      throw err;
    }
  } finally {
    db.close();
  }
}

async function idbGetAllRecords() {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      tx.oncomplete = () => resolve(req.result || []);
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function idbDeleteKey(key) {
  const db = await openDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function idbClearAll() {
  const db = await openDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

// ── Runtime Manager (shared singleton across any query-stringed ES imports) ─
const _shared = globalThis.__studioResourcePackState || (globalThis.__studioResourcePackState = {
  loadedPacks: new Map(),
  pathLookup: new Map(),
  urlCache: new Map(),
  resolvedUrlMap: new Map(),
  jsonCache: new Map(),
  createdObjectUrls: new Set(),
  listeners: new Set(),
  initPromise: null,
});
const {
  loadedPacks,
  pathLookup,
  urlCache,
  resolvedUrlMap,
  jsonCache,
  createdObjectUrls,
  listeners,
} = _shared;

function rebuildPathLookup() {
  pathLookup.clear();
  // Priority: base first, then atlas, watch, extras (later overrides earlier if duplicate)
  const order = ["base", "atlas", "watch"];
  const sortedKeys = [...loadedPacks.keys()].sort((a, b) => {
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    return a.localeCompare(b);
  });
  for (const key of sortedKeys) {
    const pack = loadedPacks.get(key);
    if (!pack?.entries) continue;
    for (const [p, meta] of Object.entries(pack.entries)) {
      pathLookup.set(p, { packKey: key, meta });
    }
  }
}

function revokeCaches() {
  for (const u of createdObjectUrls) {
    try { URL.revokeObjectURL(u); } catch {}
  }
  createdObjectUrls.clear();
  urlCache.clear();
  resolvedUrlMap.clear();
  jsonCache.clear();
}

function notifyListeners() {
  const summary = getPackSummary();
  for (const fn of listeners) {
    try { fn(summary); } catch {}
  }
}

export function subscribeResourcePack(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function initResourcePack() {
  if (_shared.initPromise) return _shared.initPromise;
  _shared.initPromise = (async () => {
    try {
      const records = await idbGetAllRecords();
      loadedPacks.clear();
      for (const rec of records) {
        if (!rec || !rec.key || !rec.entries) continue;
        const blob = rec.blob instanceof Blob
          ? rec.blob
          : (rec.bytes ? new Blob([rec.bytes], { type: "application/zip" }) : null);
        if (!blob) continue;
        loadedPacks.set(rec.key, {
          key: rec.key,
          label: rec.label || rec.key,
          fileName: rec.fileName || "",
          size: rec.size || blob.size,
          count: rec.count || Object.keys(rec.entries).length,
          importedAt: rec.importedAt || 0,
          blob,
          entries: rec.entries,
        });
      }
      rebuildPathLookup();
      notifyListeners();
    } catch {
      // IndexedDB unavailable or empty; degrade silently
    }
    return getPackSummary();
  })();
  return _shared.initPromise;
}

export function getPackSummary() {
  const packs = [...loadedPacks.values()].map((p) => ({
    key: p.key,
    label: p.label,
    fileName: p.fileName,
    size: p.size,
    count: p.count,
    importedAt: p.importedAt,
  }));
  let hasItems = false;
  let hasSkills = false;
  let hasBattleAvatar = false;
  let hasStandingAvatar = false;
  let hasMobAnim = false;
  let hasMobPortrait = false;
  let hasSkillEffects = false;
  for (const k of pathLookup.keys()) {
    if (!hasItems && k.startsWith("client/item/")) hasItems = true;
    if (!hasSkills && k.startsWith("client/skill/")) hasSkills = true;
    if (!hasBattleAvatar && k === "avatar/battle/index.json") hasBattleAvatar = true;
    if (!hasStandingAvatar && k === "avatar/manifest.json") hasStandingAvatar = true;
    if (!hasMobAnim && k.startsWith("client/mob/") && k.endsWith(".json")) hasMobAnim = true;
    if (!hasMobPortrait && (k.startsWith("client/monster/") || k.startsWith("client/mob/"))) hasMobPortrait = true;
    if (!hasSkillEffects && k.startsWith("client/effect/") && k.endsWith(".json")) hasSkillEffects = true;
    if (hasItems && hasSkills && hasBattleAvatar && hasStandingAvatar && hasMobAnim && hasMobPortrait && hasSkillEffects) break;
  }
  return {
    loaded: packs.length > 0,
    totalFiles: pathLookup.size,
    packs,
    hasItems,
    hasSkills,
    hasBattleAvatar,
    hasStandingAvatar,
    hasMobAnim,
    hasMobPortrait,
    hasSkillEffects,
  };
}

export async function importPackFiles(fileList, onProgress = null) {
  const files = Array.from(fileList || []).filter((f) => f && f.size > 0);
  if (!files.length) return [];
  const results = [];
  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    onProgress?.(`正在解析 ${file.name}（${i + 1}/${files.length}）…`);
    const { entries, count } = await indexZipBlob(file);
    const { key, label } = classifyPack(entries, file.name);
    const blob = file.slice(0, file.size, "application/zip");
    const rec = {
      key,
      label,
      fileName: file.name,
      size: file.size,
      count,
      importedAt: Date.now(),
      blob,
      entries,
    };
    onProgress?.(`正在寫入本機快取：${file.name}…`);
    await idbPutRecord(rec);
    loadedPacks.set(key, rec);
    results.push({ key, label, fileName: file.name, count, size: file.size });
  }
  revokeCaches();
  rebuildPathLookup();
  notifyListeners();
  return results;
}

export async function removePack(key) {
  if (!loadedPacks.has(key)) return;
  await idbDeleteKey(key);
  loadedPacks.delete(key);
  revokeCaches();
  rebuildPathLookup();
  notifyListeners();
}

export async function clearAllPacks() {
  await idbClearAll();
  loadedPacks.clear();
  revokeCaches();
  rebuildPathLookup();
  notifyListeners();
}

export function hasAsset(rawPath) {
  return pathLookup.has(normalizePath(rawPath));
}

export function getCachedUrlSync(rawPath) {
  return resolvedUrlMap.get(normalizePath(rawPath)) || null;
}

export function getAssetUrl(rawPath) {
  const p = normalizePath(rawPath);
  if (!pathLookup.has(p)) return Promise.resolve(null);
  if (urlCache.has(p)) return urlCache.get(p);
  const hit = pathLookup.get(p);
  const pack = loadedPacks.get(hit.packKey);
  if (!pack?.blob) return Promise.resolve(null);
  const prom = extractZipEntryBlob(pack.blob, hit.meta, p)
    .then((blob) => {
      const url = URL.createObjectURL(blob);
      createdObjectUrls.add(url);
      resolvedUrlMap.set(p, url);
      return url;
    })
    .catch(() => null);
  urlCache.set(p, prom);
  return prom;
}

export function getAssetJson(rawPath) {
  const p = normalizePath(rawPath);
  if (!pathLookup.has(p)) return Promise.resolve(null);
  if (jsonCache.has(p)) return jsonCache.get(p);
  const hit = pathLookup.get(p);
  const pack = loadedPacks.get(hit.packKey);
  if (!pack?.blob) return Promise.resolve(null);
  const prom = extractZipEntryBlob(pack.blob, hit.meta, p)
    .then((blob) => blob.text())
    .then((txt) => JSON.parse(txt))
    .catch(() => null);
  jsonCache.set(p, prom);
  return prom;
}

export function getSkillIconUrl(skillId) {
  if (!skillId) return Promise.resolve(null);
  const id = String(skillId);
  if (hasAsset(`client/skill/${id}.png`)) return getAssetUrl(`client/skill/${id}.png`);
  if (hasAsset(`client/skill/${id.toLowerCase()}.png`)) return getAssetUrl(`client/skill/${id.toLowerCase()}.png`);
  return Promise.resolve(null);
}

export function getSkillIconUrlSync(skillId) {
  if (!skillId) return null;
  const id = String(skillId);
  return getCachedUrlSync(`client/skill/${id}.png`) || getCachedUrlSync(`client/skill/${id.toLowerCase()}.png`);
}

export function getItemIconUrl(itemId) {
  const id = Number(itemId);
  if (!Number.isInteger(id) || id <= 0) return Promise.resolve(null);
  return getAssetUrl(`client/item/${id}.png`);
}

export function getItemIconUrlSync(itemId) {
  const id = Number(itemId);
  if (!Number.isInteger(id) || id <= 0) return null;
  return getCachedUrlSync(`client/item/${id}.png`);
}

export function getMobPortraitUrl(mobId) {
  const id = Number(mobId);
  if (!Number.isInteger(id) || id <= 0) return Promise.resolve(null);
  if (hasAsset(`client/monster/${id}.png`)) return getAssetUrl(`client/monster/${id}.png`);
  return Promise.resolve(null);
}

export async function loadMobSpriteBundle(mobId) {
  const id = Number(mobId);
  if (!Number.isInteger(id) || id <= 0) return null;
  if (hasAsset(`client/mob/${id}.png`) && hasAsset(`client/mob/${id}.json`)) {
    const [sheetUrl, anims] = await Promise.all([
      getAssetUrl(`client/mob/${id}.png`),
      getAssetJson(`client/mob/${id}.json`),
    ]);
    if (sheetUrl && anims) return { kind: "sheet", sheetUrl, anims };
  }
  const portraitUrl = await getMobPortraitUrl(id);
  if (portraitUrl) return { kind: "portrait", portraitUrl };
  return null;
}

export async function loadDamageNumberSprites() {
  const base = "client/arena/numbers";
  const hasAny = hasAsset(`${base}/classic-0.png`)
    || hasAsset(`${base}/critical-0.png`)
    || hasAsset(`${base}/red-0.png`)
    || hasAsset(`${base}/miss.png`)
    || hasAsset(`${base}/critbg.png`);
  if (!hasAny) return null;

  const loadSet = async (prefix) => {
    const urls = await Promise.all(
      Array.from({ length: 10 }, (_, d) => getAssetUrl(`${base}/${prefix}-${d}.png`))
    );
    return urls.every(Boolean) ? urls : null;
  };

  const [classic, critical, red, miss, guard, critbg] = await Promise.all([
    loadSet("classic"),
    loadSet("critical"),
    loadSet("red"),
    getAssetUrl(`${base}/miss.png`),
    getAssetUrl(`${base}/guard.png`),
    getAssetUrl(`${base}/critbg.png`),
  ]);

  if (!classic && !critical && !red && !miss && !guard && !critbg) return null;
  return { classic, critical, red, miss, guard, critbg };
}

export async function loadEffectBundle(effectName) {
  const name = String(effectName || "").trim();
  if (!/^[a-z0-9_-]+$/i.test(name)) return null;
  const jsonPath = `client/effect/${name}.json`;
  if (!hasAsset(jsonPath)) return null;
  const data = await getAssetJson(jsonPath);
  if (!data || !Array.isArray(data.layers)) return null;
  const texNames = [...new Set(data.layers.flatMap((layer) => Array.isArray(layer?.textures) ? layer.textures : []))]
    .filter((t) => /^tex\/[a-z0-9_-]+\.png$/i.test(String(t || "")));
  const pairs = await Promise.all(
    texNames.map(async (t) => [t, await getAssetUrl(`client/effect/${t}`)])
  );
  const textureUrls = new Map(pairs.filter(([, url]) => Boolean(url)));
  if (texNames.length > 0 && textureUrls.size === 0) return null;
  return { data, textureUrls };
}

export async function getMapBackdropUrl(mapId) {
  const id = String(mapId || "").trim();
  const candidates = [];
  if (id) {
    candidates.push(`client/watch/${id}.jpg`, `client/backdrop/map/${id}.jpg`, `client/map/${id}.png`);
  }
  candidates.push("client/watch/izlude.jpg", "client/backdrop/map/prt_fild08.jpg", "client/backdrop/map/prontera.jpg");
  for (const c of candidates) {
    if (hasAsset(c)) {
      const u = await getAssetUrl(c);
      if (u) return u;
    }
  }
  return null;
}

function resolveAvatarSex(jobId, rawSex) {
  const j = String(jobId || "").toLowerCase();
  if (j === "dancer" || j === "gypsy") return "f";
  if (j === "bard" || j === "clown") return "m";
  return String(rawSex || "m").toLowerCase() === "f" ? "f" : "m";
}

function resolveBodyKey(bodyMap, jobId, sex, riding = false) {
  if (!bodyMap || typeof bodyMap !== "object") return null;
  const s = resolveAvatarSex(jobId, sex);
  const altS = s === "f" ? "m" : "f";
  const baseCandidates = [];
  if (riding) {
    baseCandidates.push(`${jobId}_riding_${s}`, `${jobId}_riding_${altS}`);
  }
  baseCandidates.push(`${jobId}_${s}`, `${jobId}_${altS}`);
  // Fall back from *_high to base 1st job if needed
  if (String(jobId).endsWith("_high")) {
    const plain = String(jobId).replace(/_high$/, "");
    baseCandidates.push(`${plain}_${s}`, `${plain}_${altS}`);
  }
  for (const k of baseCandidates) {
    if (bodyMap[k]) return { key: k, sex: k.endsWith("_f") ? "f" : "m" };
  }
  return null;
}

async function loadFxOverlayLayers(manifest, { cart = false, falcon = false, jobId = "", dir = 7 } = {}) {
  const behind = [];
  const front = [];
  if (!manifest?.fx) return { behind, front };
  const readDirTuple = (entry, d) => entry?.d?.[d] ?? [0, entry.left, entry.top, entry.w, entry.h, entry.ax, entry.ay];
  const CART_OFF = [[0, -30], [30, -10], [40, 0], [30, 10], [0, 20], [-30, 10], [-40, 0], [-30, -10]];
  const FALCON_OFF = [0, -44];

  if (cart && manifest.fx.cart) {
    const t = readDirTuple(manifest.fx.cart, dir);
    const url = await getAssetUrl("avatar/fx/cart.png");
    if (url && t && t[3] > 0 && t[4] > 0) {
      const off = CART_OFF[dir] || CART_OFF[7];
      behind.push({ url, sx: t[0], left: t[1] + off[0], top: t[2] + off[1], w: t[3], h: t[4] });
    }
  }
  if (falcon) {
    const fKey = String(jobId).toLowerCase() === "sniper" && manifest.fx.falcon2 ? "falcon2" : "falcon";
    const fEntry = manifest.fx[fKey];
    const url = await getAssetUrl(`avatar/fx/${fKey}.png`);
    if (fEntry && url) {
      const nFrames = fEntry.n || 1;
      const t = readDirTuple(fEntry, dir * nFrames);
      if (t && t[3] > 0 && t[4] > 0) {
        front.push({ url, sx: t[0], left: t[1] + FALCON_OFF[0], top: t[2] + FALCON_OFF[1], w: t[3], h: t[4] });
      }
    }
  }
  return { behind, front };
}

export async function loadBattleAvatarBundle(jobId, sex = "m", hair = 1, hairColor = 0, weaponId = null, {
  riding = false,
  headgear = {},
  cart = false,
  falcon = false,
} = {}) {
  const idx = await getAssetJson("avatar/battle/index.json");
  if (!idx || !idx.body) return null;
  const resolved = resolveBodyKey(idx.body, jobId, sex, riding);
  if (!resolved) return null;
  const { key: bodyKey, sex: finalSex } = resolved;
  const bodyAnim = idx.body[bodyKey];
  const bodyUrl = await getAssetUrl(`avatar/battle/body/${bodyKey}.png`);
  if (!bodyUrl) return null;

  const headKey = `${hair}_${finalSex}_${hairColor}`;
  const fallbackHeadKey = Object.keys(idx.head || {}).find((k) => k.includes(`_${finalSex}_`)) || Object.keys(idx.head || {})[0];
  const finalHeadKey = idx.head?.[headKey] ? headKey : fallbackHeadKey;
  const headAnim = finalHeadKey ? idx.head?.[finalHeadKey] : null;
  const headUrl = finalHeadKey ? await getAssetUrl(`avatar/battle/head/${finalHeadKey}.png`) : null;

  // Equipped headgear layers (low -> mid -> top)
  const accLayers = [];
  const seenAcc = new Set();
  for (const itemId of [headgear?.low, headgear?.mid, headgear?.top]) {
    if (itemId == null) continue;
    const accId = idx.items?.[itemId];
    if (accId == null || seenAcc.has(accId)) continue;
    seenAcc.add(accId);
    const accKey = `${accId}_${finalSex}`;
    const accAnim = idx.acc?.[accKey] || await getAssetJson(`avatar/battle/acc/${accKey}.json`);
    const accUrl = accAnim ? await getAssetUrl(`avatar/battle/acc/${accKey}.png`) : null;
    if (accAnim && accUrl) accLayers.push({ anim: accAnim, url: accUrl });
  }

  // Equipped weapon + slash trail layers
  let weaponAnim = null;
  let weaponUrl = null;
  let trailAnim = null;
  let trailUrl = null;
  let swing = "attack";
  if (weaponId != null && idx.weaponItems?.[weaponId] !== undefined) {
    const wCode = idx.weaponItems[weaponId];
    const wKey = `${bodyKey}_${wCode}`;
    if (idx.weapon?.[wKey]) {
      weaponAnim = idx.weapon[wKey];
      weaponUrl = await getAssetUrl(`avatar/battle/weapon/${wKey}.png`);
      if (weaponAnim.swing === "attack3") swing = "attack3";
    }
    if (idx.trail?.[wKey]) {
      trailAnim = idx.trail[wKey];
      trailUrl = await getAssetUrl(`avatar/battle/trail/${wKey}.png`);
    }
  }

  // Optional cart / falcon FX overlays from standing manifest
  const manifest = (cart || falcon) ? await getAssetJson("avatar/manifest.json") : null;
  const fx = manifest ? await loadFxOverlayLayers(manifest, { cart, falcon, jobId, dir: 7 }) : { behind: [], front: [] };

  return {
    kind: "battle",
    bodyAnim,
    bodyUrl,
    headAnim,
    headUrl,
    accLayers,
    weaponAnim,
    weaponUrl,
    trailAnim,
    trailUrl,
    swing,
    fxBehind: fx.behind,
    fxFront: fx.front,
  };
}

// Mirrors playpq.com's standing avatar composer (avatar/manifest.json from base/atlas pack)
export async function loadStandingAvatarBundle(jobId, sex = "m", hair = 1, hairColor = 0, {
  riding = false,
  headgear = {},
  cart = false,
  falcon = false,
  dir = 7, // 7 = 右前 (facing right toward target monster)
} = {}) {
  const manifest = await getAssetJson("avatar/manifest.json");
  if (!manifest || !manifest.body) return null;
  const resolved = resolveBodyKey(manifest.body, jobId, sex, riding);
  if (!resolved) return null;
  const { key: bodyKey, sex: finalSex } = resolved;
  const bodyDef = manifest.body[bodyKey];
  const readDirTuple = (entry, d) => entry?.d?.[d] ?? [0, entry.left, entry.top, entry.w, entry.h, entry.ax, entry.ay];
  const g = readDirTuple(bodyDef, dir);
  if (!g || !(g[3] > 0) || !(g[4] > 0)) return null;

  const bodyPath = `avatar/${bodyDef.file || `body/${bodyKey}`}.png`;
  const bodyUrl = await getAssetUrl(bodyPath);
  if (!bodyUrl) return null;

  const fx = await loadFxOverlayLayers(manifest, { cart, falcon, jobId, dir });
  const layers = [...fx.behind, {
    url: bodyUrl,
    sx: g[0],
    left: g[1],
    top: g[2],
    w: g[3],
    h: g[4],
  }];

  const addAnchoredLayer = async (entry, assetPath) => {
    if (!entry) return;
    const n = readDirTuple(entry, dir);
    if (!n || !(n[3] > 0) || !(n[4] > 0)) return;
    const url = await getAssetUrl(assetPath);
    if (!url) return;
    layers.push({
      url,
      sx: n[0],
      left: n[1] + (g[5] - n[5]),
      top: n[2] + (g[6] - n[6]),
      w: n[3],
      h: n[4],
    });
  };

  // Head / Hair layer
  const headEntryKey = manifest.head?.[`${hair}_${finalSex}`]
    ? `${hair}_${finalSex}`
    : Object.keys(manifest.head || {}).find((k) => k.endsWith(`_${finalSex}`));
  if (headEntryKey) {
    const hNum = headEntryKey.split("_")[0];
    const headPath = hasAsset(`avatar/head/${hNum}_${finalSex}_${hairColor}.png`)
      ? `avatar/head/${hNum}_${finalSex}_${hairColor}.png`
      : `avatar/head/${hNum}_${finalSex}_0.png`;
    await addAnchoredLayer(manifest.head[headEntryKey], headPath);
  }

  // Headgear layers (low -> mid -> top)
  const seenAcc = new Set();
  for (const itemId of [headgear?.low, headgear?.mid, headgear?.top]) {
    if (itemId == null) continue;
    const accId = manifest.items?.[itemId];
    if (accId == null || seenAcc.has(accId)) continue;
    seenAcc.add(accId);
    const accEntry = manifest.acc?.[`${accId}_${finalSex}`];
    if (accEntry) {
      await addAnchoredLayer(accEntry, `avatar/acc/${accId}_${finalSex}.png`);
    }
  }

  layers.push(...fx.front);
  return { kind: "standing", layers };
}
