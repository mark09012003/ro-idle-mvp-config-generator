#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const repoDir = path.resolve(__dirname, "..");
const extDir = path.join(repoDir, "RO-idle-account-vault");
const outDir = path.join(repoDir, "userscripts");
const outFile = path.join(outDir, "pq-bag-item-info-enhancer.user.js");

const manifest = JSON.parse(fs.readFileSync(path.join(extDir, "manifest.json"), "utf8"));
const version = String(manifest.version || "1.0.0");

function readExtFile(relPath) {
  return fs.readFileSync(path.join(extDir, relPath), "utf8").replace(/\r\n/g, "\n");
}

const catalogCacheSrc = readExtFile("catalog-cache.js");
const quickConfigModelSrc = readExtFile("quick-config-model.js");
const bagEnhancerSrc = readExtFile("bag-item-config-enhancer.js");
const bagEnhancerCss = readExtFile("bag-item-config-enhancer.css").trim();
const invEnhancerSrc = readExtFile("inventory-enhancer.js");
const invEnhancerCss = readExtFile("inventory-enhancer.css").trim();

const RAW_DOWNLOAD_URL = "https://raw.githubusercontent.com/mark09012003/ro-idle-mvp-config-generator/main/userscripts/pq-bag-item-info-enhancer.user.js";

const userscript = `// ==UserScript==
// @name         PQ 背包物品資訊與快速補給增強器
// @namespace    https://github.com/mark09012003/ro-idle-mvp-config-generator
// @version      ${version}
// @description  重製 playpq.com 背包「物品資訊」面板（緊湊規格卡、自然比例物品圖、統一快捷動作列、淺色／夜間高對比），整合掛機用途・順位・補給快速設定，並支援點「進階設定」自動展開與聚焦道具規則。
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

  if (window.__pqTmBagItemInfoLoaded) return;
  window.__pqTmBagItemInfoLoaded = true;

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
                    const keptKeys = Array.isArray(parsed?.kept) ? parsed.kept : [];
                    if (prevSnap && typeof prevSnap === "object") {
                      for (const k of [...keptKeys, "config", "profiles", "stats"]) {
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
                      ...(keptKeys.length ? { kept: keptKeys } : {}),
                    };
                    let wireSnap = snap;
                    if (prevSnap && typeof prevSnap === "object") {
                      for (const k of [...keptKeys.filter((x) => x !== "config" && x !== "profiles"), "stats"]) {
                        if (wireSnap[k] === undefined && prevSnap[k] !== undefined) {
                          if (wireSnap === snap) wireSnap = { ...snap };
                          wireSnap[k] = prevSnap[k];
                        }
                      }
                    }
                    window.postMessage({
                      source: "ro-vault-log-stream",
                      type: "snapshot",
                      characterId: match[1],
                      snapshot: wireSnap,
                      ...(keptKeys.length ? { kept: keptKeys } : {}),
                    }, window.location.origin);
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
      console.info("[PQ 背包物品資訊增強器] 偵測到 PQ小助手擴充功能已啟用，略過重複載入。");
      return;
    }

    if (!document.getElementById("pq-tm-bag-item-info-style")) {
      const style = document.createElement("style");
      style.id = "pq-tm-bag-item-info-style";
      style.textContent = ${JSON.stringify(bagEnhancerCss + "\n\n" + invEnhancerCss)};
      (document.head || document.documentElement).appendChild(style);
    }

    const IDB_CACHE_NAME = "pq-tm-bag-item-cache";
    const IDB_CACHE_STORE = "kv";
    const IDB_CACHE_KEY = "catalogs_v15";
    const CATALOG_SCHEMA_VERSION = 17;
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
            } catch {
              db.close();
              resolve(null);
            }
          };
        } catch {
          resolve(null);
        }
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
            } catch {
              db.close();
              resolve();
            }
          };
        } catch {
          resolve();
        }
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
          req.onupgradeneeded = () => {
            aborted = true;
            try { req.transaction?.abort(); } catch {}
          };
          req.onerror = () => resolve(null);
          req.onblocked = () => resolve(null);
          req.onsuccess = () => {
            const db = req.result;
            if (aborted || !db.objectStoreNames.contains("packs")) {
              db.close();
              resolve(null);
              return;
            }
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
            } catch {
              db.close();
              resolve(null);
            }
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

        if (paths.size === 0 && sigParts.length === 0) {
          return { packSig: "none", paths: [] };
        }
        return {
          packSig: sigParts.length ? sigParts.join("|") : "none",
          paths: [...paths],
        };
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
          memoryCache.catalogs?.itemSupplyMeta &&
          Object.keys(memoryCache.catalogs.itemSupplyMeta).length > 0 &&
          Array.isArray(memoryCache.catalogs?.itemLabels) &&
          memoryCache.catalogs.itemLabels.length > 0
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
          memoryCache.catalogs?.itemSupplyMeta &&
          Object.keys(memoryCache.catalogs.itemSupplyMeta).length > 0 &&
          memoryCache.catalogs?.equipReq?.items
        ) {
          memoryCache = { ...memoryCache, checkedAt: Date.now(), watchManifest };
          void idbWrite(IDB_CACHE_KEY, memoryCache);
          return memoryCache;
        }

        const [packText, gameplayText] = await Promise.all([
          fetch(\`/assets/\${assets.packFile}\`, { cache: "default", credentials: "same-origin" }).then((r) => {
            if (!r.ok) throw new Error("無法讀取遊戲資料包");
            return r.text();
          }),
          assets.gameplayFile
            ? fetch(\`/assets/\${assets.gameplayFile}\`, { cache: "default", credentials: "same-origin" }).then((r) => (r.ok ? r.text() : "")).catch(() => "")
            : Promise.resolve(""),
        ]);

        const parsedPack = CC.parsePackAsset(packText);
        const universalShopItemIds = CC.parseUniversalShopItemIdsFromGameplay(gameplayText);
        const unlockedPaths = new Set(packState.paths || []);
        const built = CC.buildAllCatalogs(
          parsedPack,
          { statuses: {}, buffs: {} },
          unlockedPaths,
          [],
          [],
          null,
          universalShopItemIds
        );

        const subset = {
          dropCatalog: built.dropCatalog,
          itemDetails: built.itemDetails,
          mailItems: built.mailItems,
          marketSlots: built.marketSlots,
          marketWeights: built.marketWeights,
          marketTowns: built.marketTowns,
          itemSupplyMeta: built.itemSupplyMeta,
          itemLabels: built.itemLabels,
          toolsCatalog: built.toolsCatalog,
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
        getURL(p) {
          return String(p || "");
        },
        async sendMessage(message) {
          if (message?.type === "pqEnsureCatalogs") {
            try { await loadRuntimeCatalogs(false); return { ok: true }; } catch { return { ok: false }; }
          }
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
      storage: {
        local: {
          async get(keys) {
            const payload = await loadRuntimeCatalogs(false);
            const all = payload?.catalogs || {};
            const reqKeys = Array.isArray(keys) ? keys : (typeof keys === "string" ? [keys] : Object.keys(all).map((k) => "pq_cat_" + k));
            const out = {};
            for (const k of reqKeys) {
              if (k === "pq_cat_meta_v1") {
                out[k] = { watchManifest: payload?.watchManifest || {} };
              } else if (k.startsWith("pq_cat_")) {
                const sub = k.slice(7);
                if (Object.prototype.hasOwnProperty.call(all, sub)) out[k] = all[sub];
              }
            }
            return out;
          },
        },
      },
    };

    const sandboxRoot = {
      chrome: chromeShim,
      crypto: window.crypto,
    };

    // ── Bundled Modules (scoped to sandboxRoot, zero global pollution) ───────
    (function (globalThis, module, chrome) {
      // [Module 1/4] catalog-cache.js
${catalogCacheSrc}

      // [Module 2/4] quick-config-model.js
${quickConfigModelSrc}

      // [Module 3/4] bag-item-config-enhancer.js
${bagEnhancerSrc}

      // [Module 4/4] inventory-enhancer.js
${invEnhancerSrc}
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
