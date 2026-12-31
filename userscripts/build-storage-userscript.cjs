#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const repoDir = path.resolve(__dirname, "..");
const extDir = path.join(repoDir, "RO-idle-account-vault");
const outDir = path.join(repoDir, "userscripts");
const outFile = path.join(outDir, "pq-storage-enhancer.user.js");

const manifest = JSON.parse(fs.readFileSync(path.join(extDir, "manifest.json"), "utf8"));
const version = String(manifest.version || "1.0.0");

function readExtFile(relPath) {
  return fs.readFileSync(path.join(extDir, relPath), "utf8").replace(/\r\n/g, "\n");
}

const catalogCacheSrc = readExtFile("catalog-cache.js");
const storageEnhancerSrc = readExtFile("storage-enhancer.js");
const storageEnhancerCss = readExtFile("storage-enhancer.css").trim();

const RAW_DOWNLOAD_URL = "https://raw.githubusercontent.com/mark09012003/ro-idle-mvp-config-generator/main/userscripts/pq-storage-enhancer.user.js";

const userscript = `// ==UserScript==
// @name         PQ 卡普拉倉庫與好友寄送增強器
// @namespace    https://github.com/mark09012003/ro-idle-mvp-config-generator
// @version      ${version}
// @description  全面重製 playpq.com 個人卡普拉倉庫與好友寄送介面：同名裝備分組折疊、強大搜尋／分類／篩選／排序、雙欄快捷存取與即時負重格數計算、自動縮減至可拿上限、安全倉庫賣出模式，並整合工具級一鍵收信進倉與跨背包＋倉庫自動分批寄信。
// @author       Mark Jheng
// @match        https://playpq.com/*
// @run-at       document-start
// @grant        none
// @noframes
// @downloadURL  ${RAW_DOWNLOAD_URL}
// @updateURL    ${RAW_DOWNLOAD_URL}
// ==/UserScript==

(function () {
  "use strict";

  if (window.__pqTmStorageEnhancerLoaded) return;
  window.__pqTmStorageEnhancerLoaded = true;

  if (!/^https:\\/\\/playpq\\.com$/i.test(window.location.origin)) return;

  // ── 1. Passive SSE snapshot tap (document-start, zero interference) ────────
  let latestSnapshotMsg = null;
  let lastSseSnapAt = 0;
  const SSE_SNAP_THROTTLE_MS = 1000;

  if (typeof window.EventSource === "function" && !window.__pqTmEventSourceHooked) {
    window.__pqTmEventSourceHooked = true;
    const NativeEventSource = window.EventSource;
    const nativeAddEventListener = NativeEventSource.prototype.addEventListener;

    window.EventSource = new Proxy(NativeEventSource, {
      construct(target, args, newTarget) {
        const stream = Reflect.construct(target, args, newTarget);
        try {
          const url = new URL(String(args[0]), window.location.href);
          const match = url.pathname.match(/^\\/api\\/characters\\/([^/]+)\\/stream$/);
          if (url.origin === window.location.origin && match) {
            nativeAddEventListener.call(stream, "snapshot", (event) => {
              if (window.__roVaultLogStreamActive) return;
              try {
                if (document.hidden) return;
                const now = Date.now();
                if (now - lastSseSnapAt < SSE_SNAP_THROTTLE_MS) return;
                lastSseSnapAt = now;
                if (typeof event.data === "string" && event.data.length <= 2000000) {
                  const parsed = JSON.parse(event.data);
                  const snap = parsed && typeof parsed === "object" ? (parsed.snapshot || parsed) : null;
                  if (snap && typeof snap === "object") {
                    let mergedSnap = snap;
                    const prevSnap = latestSnapshotMsg && String(latestSnapshotMsg.characterId) === String(match[1])
                      ? latestSnapshotMsg.snapshot
                      : null;
                    if (prevSnap && typeof prevSnap === "object") {
                      for (const k of [...(Array.isArray(parsed?.kept) ? parsed.kept : []), "config", "profiles", "stats"]) {
                        if (mergedSnap[k] === undefined && prevSnap[k] !== undefined) {
                          if (mergedSnap === snap) mergedSnap = { ...snap };
                          mergedSnap[k] = prevSnap[k];
                        }
                      }
                    }
                    latestSnapshotMsg = {
                      source: "ro-vault-log-stream",
                      type: "snapshot",
                      characterId: match[1],
                      snapshot: mergedSnap,
                      ...(Array.isArray(parsed?.kept) ? { kept: parsed.kept } : {}),
                    };
                    window.postMessage(latestSnapshotMsg, window.location.origin);
                  }
                }
              } catch {}
            });
          }
        } catch {}
        return stream;
      },
    });
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    if (window.__roVaultLogStreamActive) return;
    if (event.data?.source === "ro-vault-ctx-req" && event.data?.type === "sync" && latestSnapshotMsg) {
      window.postMessage(latestSnapshotMsg, window.location.origin);
    }
  });

  // ── 2. Boot UI enhancer once DOM is ready ──────────────────────────────────
  function bootEnhancer() {
    let forceRun = false;
    try {
      forceRun = window.localStorage?.getItem("pq_tm_force") === "1";
    } catch {}
    if (window.__roVaultLogStreamActive && !forceRun) {
      console.info("[PQ 卡普拉倉庫增強器] 偵測到 PQ小助手擴充功能已啟用，略過重複載入。");
      return;
    }

    if (!document.getElementById("pq-tm-storage-enhancer-style")) {
      const style = document.createElement("style");
      style.id = "pq-tm-storage-enhancer-style";
      style.textContent = ${JSON.stringify(storageEnhancerCss)};
      (document.head || document.documentElement).appendChild(style);
    }

    const IDB_CACHE_NAME = "pq-tm-storage-cache";
    const IDB_CACHE_STORE = "kv";
    const IDB_CACHE_KEY = "catalogs_v12";
    const CATALOG_SCHEMA_VERSION = 16;
    const CATALOG_CHECK_TTL_MS = 10 * 60 * 1000;
    const TRACKED_PATH_RE = /^(?:client\\/(?:item|monster|skill|map)\\/|client\\/backdrop\\/map\\/|avatar\\/manifest\\.json)/;

    let memoryCache = null;
    let catalogSyncInFlight = null;

    function idbRead(key) {
      return new Promise((resolve) => {
        if (typeof indexedDB === "undefined") { resolve(null); return; }
        try {
          const req = indexedDB.open(IDB_CACHE_NAME, 1);
          req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains(IDB_CACHE_STORE)) {
              req.result.createObjectStore(IDB_CACHE_STORE);
            }
          };
          req.onerror = () => resolve(null);
          req.onblocked = () => resolve(null);
          req.onsuccess = () => {
            const db = req.result;
            try {
              const tx = db.transaction(IDB_CACHE_STORE, "readonly");
              const getReq = tx.objectStore(IDB_CACHE_STORE).get(key);
              tx.oncomplete = () => { db.close(); resolve(getReq.result || null); };
              tx.onerror = () => { db.close(); resolve(null); };
              tx.onabort = () => { db.close(); resolve(null); };
            } catch { db.close(); resolve(null); }
          };
        } catch { resolve(null); }
      });
    }

    function idbWrite(key, value) {
      return new Promise((resolve) => {
        if (typeof indexedDB === "undefined") { resolve(); return; }
        try {
          const req = indexedDB.open(IDB_CACHE_NAME, 1);
          req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains(IDB_CACHE_STORE)) {
              req.result.createObjectStore(IDB_CACHE_STORE);
            }
          };
          req.onerror = () => resolve();
          req.onblocked = () => resolve();
          req.onsuccess = () => {
            const db = req.result;
            try {
              const tx = db.transaction(IDB_CACHE_STORE, "readwrite");
              tx.objectStore(IDB_CACHE_STORE).put(value, key);
              tx.oncomplete = () => { db.close(); resolve(); };
              tx.onerror = () => { db.close(); resolve(); };
              tx.onabort = () => { db.close(); resolve(); };
            } catch { db.close(); resolve(); }
          };
        } catch { resolve(); }
      });
    }

    async function readLocalResourcePackIndex(watchManifest = {}) {
      try {
        if (typeof indexedDB === "undefined") return { packSig: "none", paths: [] };
        if (typeof indexedDB.databases === "function") {
          const dbs = await indexedDB.databases().catch(() => null);
          if (Array.isArray(dbs) && !dbs.some((d) => d && d.name === "norn-resource-pack")) {
            return { packSig: "none", paths: [] };
          }
        }
        const records = await new Promise((resolve) => {
          let aborted = false;
          const req = indexedDB.open("norn-resource-pack", 1);
          req.onupgradeneeded = () => { aborted = true; try { req.transaction?.abort(); } catch {} };
          req.onerror = () => resolve(null);
          req.onblocked = () => resolve(null);
          req.onsuccess = () => {
            const db = req.result;
            if (aborted || !db.objectStoreNames.contains("packs")) { db.close(); resolve(null); return; }
            try {
              const tx = db.transaction("packs", "readonly");
              const store = tx.objectStore("packs");
              const keysReq = store.getAllKeys();
              const valsReq = store.getAll();
              tx.oncomplete = () => {
                db.close();
                const keys = keysReq.result || [];
                const vals = valsReq.result || [];
                const map = new Map();
                for (let i = 0; i < keys.length; i += 1) map.set(String(keys[i]), vals[i]);
                resolve(map);
              };
              tx.onerror = () => { db.close(); resolve(null); };
              tx.onabort = () => { db.close(); resolve(null); };
            } catch { db.close(); resolve(null); }
          };
        });
        if (!records || records.size === 0) return { packSig: "none", paths: [] };
        const paths = new Set();
        const sigParts = [];
        const cur = records.get("current");
        if (cur && cur.enabled !== false) {
          const fileMap = cur.files instanceof Map ? cur.files : (cur.data instanceof Map ? cur.data : null);
          if (fileMap) {
            sigParts.push(\`base:\${cur.name || ""}:\${cur.bytes || fileMap.size}\`);
            for (const key of fileMap.keys()) {
              if (typeof key === "string" && TRACKED_PATH_RE.test(key)) paths.add(key);
            }
          }
        }
        const watchKeys = [...records.keys()].filter((k) => k.startsWith("watch:")).sort();
        for (const wk of watchKeys) {
          const entry = records.get(wk);
          if (!entry || typeof entry !== "object") continue;
          const group = String(entry.group || wk.slice(6));
          const meta = watchManifest && typeof watchManifest === "object" ? watchManifest[group] : null;
          const blob = entry.archive instanceof Blob
            ? entry.archive
            : (entry.bytes ? new Blob([entry.bytes]) : null);
          if (!blob) continue;
          sigParts.push(\`w:\${group}:\${entry.digest || blob.size}\`);
          if (meta && Number.isFinite(meta.offset) && Number.isFinite(meta.length) && blob.size >= meta.offset + meta.length) {
            try {
              const indexObj = JSON.parse(await blob.slice(meta.offset, meta.offset + meta.length).text());
              if (indexObj && typeof indexObj === "object") {
                for (const p of Object.keys(indexObj)) {
                  if (TRACKED_PATH_RE.test(p)) paths.add(p);
                }
              }
            } catch {}
          }
        }
        return { packSig: sigParts.length ? sigParts.join("|") : "none", paths: [...paths] };
      } catch {
        return { packSig: "none", paths: [] };
      }
    }

    async function loadRuntimeCatalogs(forceRefresh = false) {
      if (catalogSyncInFlight) return catalogSyncInFlight;
      catalogSyncInFlight = (async () => {
        const CC = sandboxRoot.CatalogCache;
        const saved = memoryCache || await idbRead(IDB_CACHE_KEY);
        if (saved && saved.schemaVersion === CATALOG_SCHEMA_VERSION && saved.catalogs) {
          memoryCache = saved;
        }
        const quickPackState = await readLocalResourcePackIndex(memoryCache?.watchManifest || {});
        if (
          !forceRefresh &&
          memoryCache &&
          memoryCache.schemaVersion === CATALOG_SCHEMA_VERSION &&
          memoryCache.builtAt &&
          Date.now() - (memoryCache.checkedAt || 0) < CATALOG_CHECK_TTL_MS &&
          memoryCache.packSig === quickPackState.packSig &&
          memoryCache.catalogs?.dropCatalog?.items
        ) {
          return memoryCache;
        }

        const htmlRes = await fetch("/", { cache: "no-store", credentials: "same-origin" });
        if (!htmlRes.ok) throw new Error("無法讀取首頁");
        const indexHtml = await htmlRes.text();
        const firstPass = CC.extractAssetFilenamesFromIndex(indexHtml, "");
        if (!firstPass.indexFile) throw new Error("找不到前端索引入口");

        const indexRes = await fetch(\`/assets/\${firstPass.indexFile}\`, { cache: "default", credentials: "same-origin" });
        if (!indexRes.ok) throw new Error("無法讀取前端索引檔");
        const indexSrc = await indexRes.text();
        const assets = CC.extractAssetFilenamesFromIndex(indexHtml, indexSrc);
        if (!assets.packFile) throw new Error("找不到遊戲資料包");
        const watchManifest = CC.parseWatchManifestFromIndex(indexSrc);

        const packState = await readLocalResourcePackIndex(watchManifest);
        const assetKey = [CATALOG_SCHEMA_VERSION, assets.packFile, assets.gameplayFile, packState.packSig].join("|");
        if (
          !forceRefresh &&
          memoryCache &&
          memoryCache.schemaVersion === CATALOG_SCHEMA_VERSION &&
          memoryCache.assetKey === assetKey &&
          memoryCache.catalogs?.dropCatalog?.items
        ) {
          memoryCache = { ...memoryCache, checkedAt: Date.now(), watchManifest };
          void idbWrite(IDB_CACHE_KEY, memoryCache);
          return memoryCache;
        }

        const packText = await fetch(\`/assets/\${assets.packFile}\`, { cache: "default", credentials: "same-origin" }).then((r) => {
          if (!r.ok) throw new Error("無法讀取遊戲資料包");
          return r.text();
        });

        const parsedPack = CC.parsePackAsset(packText);
        const unlockedPaths = new Set(packState.paths || []);
        const built = CC.buildAllCatalogs(parsedPack, { statuses: {}, buffs: {} }, unlockedPaths, [], [], null, []);

        const subset = {
          dropCatalog: { items: built.dropCatalog.items },
          itemDetails: built.itemDetails,
          mailItems: built.mailItems,
          marketSlots: built.marketSlots,
          marketWeights: built.marketWeights,
          marketTowns: built.marketTowns,
          equipReq: built.equipReq,
          jobLabels: built.jobLabels,
        };
        memoryCache = {
          schemaVersion: CATALOG_SCHEMA_VERSION,
          assetKey,
          packSig: packState.packSig,
          watchManifest,
          checkedAt: Date.now(),
          builtAt: Date.now(),
          catalogs: subset,
        };
        void idbWrite(IDB_CACHE_KEY, memoryCache);
        return memoryCache;
      })().finally(() => {
        catalogSyncInFlight = null;
      });
      return catalogSyncInFlight;
    }

    const chromeShim = {
      runtime: {
        getURL(p) { return String(p || ""); },
        async sendMessage(message) {
          if (message?.type === "ro-vault:get-catalogs") {
            try {
              const payload = await loadRuntimeCatalogs(message.forceRefresh === true);
              const all = payload?.catalogs || {};
              const keys = Array.isArray(message.keys) ? message.keys : Object.keys(all);
              const catalogs = {};
              for (const k of keys) {
                if (Object.prototype.hasOwnProperty.call(all, k)) catalogs[k] = all[k];
              }
              return { ok: true, catalogs, meta: { watchManifest: payload?.watchManifest || {} } };
            } catch (err) {
              return { ok: false, error: err?.message || String(err) };
            }
          }
          return { ok: false };
        },
      },
      storage: null,
    };

    const sandboxRoot = { chrome: chromeShim, crypto: window.crypto };

    (function (globalThis, module, chrome) {
      // [Module 1/2] catalog-cache.js
${catalogCacheSrc}

      // [Module 2/2] storage-enhancer.js
${storageEnhancerSrc}
    })(sandboxRoot, undefined, chromeShim);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootEnhancer, { once: true });
  } else {
    bootEnhancer();
  }
})();
`;

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outFile, userscript, "utf8");
console.log(`Built ${outFile} (${Buffer.byteLength(userscript, "utf8")} bytes, v${version})`);
