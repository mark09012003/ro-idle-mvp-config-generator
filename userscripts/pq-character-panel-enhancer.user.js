// ==UserScript==
// @name         PQ 人物頁面與六維儀表板增強器
// @namespace    https://github.com/mark09012003/ro-idle-mvp-config-generator
// @version      1.44.83
// @description  強化 playpq.com 人物頁面：整合裝備與形象、新增六維能力雷達圖、快速試算配點（+1／+5／+10／指定目標與批次送出），並以精簡角色儀表板取代冗長原生能力頁（含完整 HP／SP／負重／ATK／ASPD／Buff 細節）。
// @author       Mark Jheng
// @match        https://playpq.com/*
// @run-at       document-start
// @grant        none
// @noframes
// @downloadURL  https://raw.githubusercontent.com/mark09012003/ro-idle-mvp-config-generator/main/userscripts/pq-character-panel-enhancer.user.js
// @updateURL    https://raw.githubusercontent.com/mark09012003/ro-idle-mvp-config-generator/main/userscripts/pq-character-panel-enhancer.user.js
// ==/UserScript==

(function () {
  "use strict";

  if (window.__pqTmCharPanelLoaded) return;
  window.__pqTmCharPanelLoaded = true;

  if (!/^https:\/\/playpq\.com$/i.test(window.location.origin)) return;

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
          const match = url.pathname.match(/^\/api\/characters\/([^/]+)\/stream$/);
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
                    latestSnapshotMsg = {
                      source: "ro-vault-log-stream",
                      type: "snapshot",
                      characterId: match[1],
                      snapshot: snap,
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
      console.info("[PQ 人物頁面增強器] 偵測到 PQ小助手擴充功能已啟用，略過重複載入。");
      return;
    }

    if (!document.getElementById("pq-tm-char-panel-style")) {
      const style = document.createElement("style");
      style.id = "pq-tm-char-panel-style";
      style.textContent = "/* ── Character Page Container-Aware Layout & Native-Matched Dashboard ────── */\n.pq-char-hide-native {\n  display: none !important;\n}\n\n.pq-char-grid {\n  align-items: start;\n  min-width: 0;\n}\n\n.pq-char-grid > .xp-group {\n  min-width: 0;\n  max-width: 100%;\n  box-sizing: border-box;\n  overflow: hidden;\n}\n\n.pq-char-primary-equip > div {\n  max-width: 100% !important;\n  min-width: 0;\n  box-sizing: border-box;\n}\n\n.pq-char-primary-equip .xp-sunken {\n  max-width: 100%;\n  box-sizing: border-box;\n  overflow-x: auto;\n}\n\n/* Merged Equipment + Appearance visual flow (Classic multi-group view) */\n.pq-char-primary-equip.pq-char-has-merged-look {\n  border-bottom-left-radius: 3px;\n  border-bottom-right-radius: 3px;\n}\n\n.pq-char-look-group {\n  border-top-style: dashed !important;\n}\n\n/* Inline Appearance & Display block merged directly under EquipWindow (UI2) */\n.pq-char-inline-look {\n  margin-top: 8px;\n  padding: 7px 8px;\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n  font-size: 11.5px;\n  color: var(--text, inherit);\n}\n\n.pq-char-look-head {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 6px;\n}\n\n.pq-char-look-meta {\n  font-size: 11px;\n  color: var(--text-dim, #94a3b8);\n}\n\n.pq-char-look-more {\n  margin-left: auto;\n  font-size: 10.5px !important;\n  padding: 1px 6px !important;\n}\n\n.pq-char-look-checks {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 6px 12px;\n}\n\n.pq-char-look-check {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  cursor: pointer;\n  user-select: none;\n}\n\n.pq-char-look-check.is-disabled {\n  opacity: 0.55;\n  cursor: not-allowed;\n}\n\n.pq-char-look-check input[type=\"checkbox\"] {\n  margin: 0;\n}\n\n.pq-char-look-mounts {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 4px;\n}\n\n/* Stack cleanly as 1 column whenever container < 960px (e.g. UI2 + sidepanel) */\n.pq-char-grid:not(.is-wide),\n.pq-char-grid.pq-char-only-dashboard {\n  display: grid !important;\n  grid-template-columns: minmax(0, 1fr) !important;\n  gap: 10px !important;\n}\n\n.pq-char-grid:not(.is-wide) > .xp-group,\n.pq-char-grid.pq-char-only-dashboard > .xp-group {\n  grid-column: 1 !important;\n}\n\n/* Switch to side-by-side 2 columns when container itself is >= 960px:\n   Left Col = Merged Equipment + Appearance (+ Combos), Right Col = Character Dashboard */\n.pq-char-grid.is-wide:not(.pq-char-only-dashboard) {\n  display: grid !important;\n  grid-template-columns: minmax(0, 0.96fr) minmax(0, 1.04fr) !important;\n  gap: 10px !important;\n  align-items: start !important;\n}\n\n.pq-char-grid.is-wide:not(.pq-char-only-dashboard) > .pq-char-primary-equip,\n.pq-char-grid.is-wide:not(.pq-char-only-dashboard) > .pq-char-look-group,\n.pq-char-grid.is-wide:not(.pq-char-only-dashboard) > .pq-char-left-extra {\n  grid-column: 1 !important;\n}\n\n.pq-char-grid.is-wide:not(.pq-char-only-dashboard) > .pq-char-panel {\n  grid-column: 2 !important;\n  grid-row: 1 / span 6 !important;\n}\n\n.pq-char-panel {\n  container-type: inline-size;\n  min-width: 0;\n  max-width: 100%;\n  box-sizing: border-box;\n  overflow: hidden;\n  color: var(--text, inherit);\n}\n\n.pq-char-legend {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 6px;\n}\n\n.pq-char-legend-meta {\n  font-size: 11px;\n  font-weight: 500;\n  color: var(--text-dim, #94a3b8);\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-char-muted {\n  padding: 8px;\n  font-size: 12px;\n  color: var(--text-dim, #94a3b8);\n}\n\n.pq-char-body {\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n  margin-top: 6px;\n  font-size: 12px;\n  min-width: 0;\n}\n\n/* ── Top: Radar Chart + Core Vital/EXP/Weight Bars ──────────────────────── */\n.pq-char-top-grid {\n  display: grid;\n  grid-template-columns: 196px minmax(0, 1fr);\n  gap: 8px;\n  align-items: stretch;\n  min-width: 0;\n}\n\n@container (max-width: 460px) {\n  .pq-char-top-grid {\n    grid-template-columns: minmax(0, 1fr);\n  }\n}\n\n.pq-char-radar-box {\n  padding: 6px;\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  justify-content: center;\n  gap: 3px;\n  min-width: 0;\n}\n\n.pq-char-radar-svg {\n  width: 100%;\n  max-width: 190px;\n  height: auto;\n  display: block;\n}\n\n@media (max-height: 620px), (max-width: 680px) {\n  .pq-char-radar-box {\n    padding: 4px;\n  }\n  .pq-char-radar-svg {\n    max-width: 145px;\n  }\n}\n\n.pq-radar-ring {\n  fill: none;\n  stroke: var(--edge-mid, rgba(148, 163, 184, 0.28));\n  stroke-width: 1;\n}\n\n.pq-radar-axis {\n  stroke: var(--edge-mid, rgba(148, 163, 184, 0.24));\n  stroke-width: 1;\n}\n\n.pq-radar-poly-total {\n  fill: color-mix(in srgb, var(--select, #5a7fb8) 18%, transparent);\n  stroke: color-mix(in srgb, var(--select, #5a7fb8) 72%, var(--text, #cbd5e1));\n  stroke-width: 1.4;\n}\n\n.pq-radar-poly-base {\n  fill: color-mix(in srgb, var(--select, #5a7fb8) 32%, transparent);\n  stroke: var(--select, #5a7fb8);\n  stroke-width: 1.6;\n}\n\n.pq-radar-poly-preview {\n  fill: rgba(198, 148, 56, 0.16);\n  stroke: #c69438;\n  stroke-width: 1.6;\n  stroke-dasharray: 4 2;\n}\n\n.pq-radar-lbl-name {\n  font-size: 10px;\n  font-weight: 700;\n  fill: var(--text, currentColor);\n}\n\n.pq-radar-lbl-val {\n  font-size: 9.5px;\n  fill: var(--text-dim, #94a3b8);\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-char-radar-legend {\n  display: flex;\n  flex-wrap: wrap;\n  justify-content: center;\n  gap: 8px;\n  font-size: 10.5px;\n  color: var(--text-dim, #94a3b8);\n}\n\n.pq-rl-item {\n  display: inline-flex;\n  align-items: center;\n  gap: 3px;\n}\n\n.pq-rl-dot {\n  display: inline-block;\n  width: 8px;\n  height: 8px;\n  border-radius: 2px;\n}\n\n.pq-rl-dot.is-base { background: var(--select, #5a7fb8); }\n.pq-rl-dot.is-total {\n  background: color-mix(in srgb, var(--select, #5a7fb8) 35%, transparent);\n  border: 1px solid var(--select, #5a7fb8);\n}\n.pq-rl-dot.is-preview { background: transparent; border: 1.5px dashed #c69438; }\n\n.pq-char-vitals-box {\n  padding: 7px 8px;\n  display: flex;\n  flex-direction: column;\n  justify-content: center;\n  gap: 6px;\n  min-width: 0;\n}\n\n.pq-char-bar-item {\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n  min-width: 0;\n}\n\n.pq-char-bar-head {\n  display: flex;\n  justify-content: space-between;\n  align-items: baseline;\n  gap: 6px;\n  font-size: 11px;\n}\n\n.pq-char-bar-lbl {\n  font-weight: 700;\n  color: var(--text, inherit);\n  white-space: nowrap;\n}\n\n.pq-char-bar-val {\n  font-variant-numeric: tabular-nums;\n  color: var(--text, inherit);\n  text-align: right;\n}\n\n.pq-char-bar-track {\n  height: 6px;\n  border-radius: 3px;\n  background: var(--face-2, rgba(148, 163, 184, 0.18));\n  border: 1px solid var(--edge-mid, rgba(148, 163, 184, 0.22));\n  overflow: hidden;\n}\n\n.pq-char-bar-fill {\n  height: 100%;\n  border-radius: 2px;\n  transition: width 0.2s ease;\n}\n\n.pq-char-bar-fill.is-hp { background: var(--ok, #4c8c5e); }\n.pq-char-bar-fill.is-sp { background: var(--select, #4d77b0); }\n.pq-char-bar-fill.is-weight { background: var(--text-dim, #738299); }\n.pq-char-bar-fill.is-warn { background: #b58435; }\n.pq-char-bar-fill.is-danger { background: var(--danger, #b85454); }\n.pq-char-bar-fill.is-exp { background: #a88743; }\n.pq-char-bar-fill.is-job { background: #746fa6; }\n\n.pq-char-bar-sub {\n  font-size: 10px;\n  color: var(--text-dim, #94a3b8);\n  line-height: 1.3;\n}\n\n/* ── Quick Stat Point Allocator ─────────────────────────────────────────── */\n.pq-char-alloc-box {\n  padding: 7px 8px;\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n  min-width: 0;\n}\n\n.pq-char-alloc-head {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 6px;\n}\n\n.pq-char-pts-pill {\n  padding: 1px 7px;\n  border-radius: 4px;\n  font-size: 11px;\n  font-weight: 700;\n  background: var(--face-2, rgba(148, 163, 184, 0.14));\n  border: 1px solid var(--edge-mid, rgba(148, 163, 184, 0.28));\n  color: var(--text-dim, #94a3b8);\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-char-pts-pill.has-pts {\n  background: var(--tab-on, rgba(90, 127, 184, 0.18));\n  color: var(--text, inherit);\n  border-color: var(--select, #5a7fb8);\n}\n\n.pq-char-stat-rows {\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n}\n\n.pq-char-stat-row {\n  display: grid;\n  grid-template-columns: 32px minmax(78px, 1fr) auto 38px;\n  align-items: center;\n  gap: 5px;\n  padding: 3px 5px;\n  border-radius: 4px;\n  background: var(--face-2, rgba(148, 163, 184, 0.06));\n  border: 1px solid transparent;\n  min-width: 0;\n}\n\n.pq-char-stat-row.is-changed {\n  background: var(--tab-on, rgba(90, 127, 184, 0.14));\n  border-color: var(--select, rgba(90, 127, 184, 0.45));\n}\n\n.pq-char-stat-name {\n  font-weight: 700;\n  font-size: 11.5px;\n  color: var(--text, inherit);\n}\n\n.pq-char-stat-val-wrap {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  min-width: 0;\n}\n\n.pq-char-stat-input {\n  width: 44px !important;\n  padding: 1px 4px !important;\n  font-size: 11.5px !important;\n  font-weight: 700;\n  text-align: right;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-char-stat-bonus {\n  font-size: 11px;\n  font-weight: 600;\n  white-space: nowrap;\n}\n\n.pq-char-stat-bonus.is-pos { color: var(--ok, #4c9a62); }\n.pq-char-stat-bonus.is-neg { color: var(--danger, #c45454); }\n\n.pq-char-stat-add {\n  font-size: 10.5px;\n  font-weight: 700;\n  color: var(--select, #5a7fb8);\n  white-space: nowrap;\n}\n\n.pq-char-stat-btns {\n  display: inline-flex;\n  align-items: center;\n  gap: 2px;\n}\n\n.pq-char-qbtn {\n  min-width: 26px !important;\n  padding: 1px 4px !important;\n  font-size: 10.5px !important;\n  text-align: center;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-char-qbtn.is-max {\n  font-weight: 700;\n}\n\n.pq-char-stat-cost {\n  font-size: 10.5px;\n  text-align: right;\n  color: var(--text-dim, #94a3b8);\n  white-space: nowrap;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-char-alloc-foot {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 6px;\n  padding-top: 5px;\n  border-top: 1px solid var(--edge-mid, rgba(148, 163, 184, 0.22));\n}\n\n.pq-char-commit-btn {\n  background: var(--tab-on, rgba(90, 127, 184, 0.24)) !important;\n  border-color: var(--select, #5a7fb8) !important;\n  font-weight: 700;\n}\n\n.pq-char-commit-btn.is-confirm {\n  background: rgba(181, 132, 53, 0.22) !important;\n  border-color: #b58435 !important;\n}\n\n.pq-char-notice {\n  width: 100%;\n  font-size: 11px;\n  padding: 4px 6px;\n  border-radius: 4px;\n  border: 1px solid var(--edge-mid, rgba(148, 163, 184, 0.28));\n  background: var(--face-2, rgba(148, 163, 184, 0.08));\n}\n\n.pq-char-notice.is-ok {\n  border-color: color-mix(in srgb, var(--ok, #4c8c5e) 45%, transparent);\n  color: var(--ok, #58a66e);\n}\n\n.pq-char-notice.is-warn {\n  border-color: rgba(181, 132, 53, 0.45);\n  color: #c79a4b;\n}\n\n.pq-char-notice.is-error {\n  border-color: color-mix(in srgb, var(--danger, #b85454) 45%, transparent);\n  color: var(--danger, #d06666);\n}\n\n.pq-char-notice.is-busy {\n  border-color: color-mix(in srgb, var(--select, #5a7fb8) 45%, transparent);\n  color: var(--text-dim, #94a3b8);\n}\n\n/* ── Extended Character Details Card ────────────────────────────────────── */\n.pq-char-details-box {\n  padding: 7px 8px;\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n  min-width: 0;\n}\n\n.pq-char-det-head {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: baseline;\n  justify-content: space-between;\n  gap: 6px;\n}\n\n.pq-char-det-sub {\n  font-size: 11px;\n  color: var(--text-dim, #94a3b8);\n}\n\n.pq-char-kv-grid {\n  display: grid;\n  grid-template-columns: repeat(2, minmax(0, 1fr));\n  gap: 4px 8px;\n}\n\n@container (max-width: 410px) {\n  .pq-char-kv-grid { grid-template-columns: minmax(0, 1fr); }\n  .pq-char-stat-row {\n    grid-template-columns: 30px minmax(64px, 1fr) auto;\n  }\n  .pq-char-stat-cost { display: none; }\n}\n\n.pq-char-kv {\n  display: flex;\n  align-items: baseline;\n  justify-content: space-between;\n  gap: 6px;\n  padding: 3px 6px;\n  border-radius: 4px;\n  background: var(--face-2, rgba(148, 163, 184, 0.08));\n  border: 1px solid var(--edge-mid, rgba(148, 163, 184, 0.16));\n  font-size: 11px;\n  min-width: 0;\n}\n\n.pq-char-kv-k {\n  color: var(--text-dim, #94a3b8);\n  white-space: nowrap;\n}\n\n.pq-char-kv-v {\n  font-weight: 700;\n  color: var(--text, inherit);\n  text-align: right;\n  font-variant-numeric: tabular-nums;\n  overflow: hidden;\n  text-overflow: ellipsis;\n}\n\n.pq-char-atk-note {\n  font-size: 10.5px;\n  color: var(--text-dim, #94a3b8);\n  line-height: 1.38;\n}\n\n.pq-char-pill-row {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 4px;\n}\n\n.pq-char-chip {\n  padding: 1px 6px;\n  border-radius: 4px;\n  font-size: 10.5px;\n  font-weight: 600;\n  background: var(--face-2, rgba(148, 163, 184, 0.12));\n  border: 1px solid var(--edge-mid, rgba(148, 163, 184, 0.25));\n  color: var(--text, inherit);\n}\n\n.pq-char-chip.is-bonus {\n  border-color: color-mix(in srgb, var(--select, #5a7fb8) 40%, var(--edge-mid, rgba(148, 163, 184, 0.25)));\n  background: color-mix(in srgb, var(--select, #5a7fb8) 10%, var(--face-2, transparent));\n}\n\n.pq-char-chip.is-buff {\n  border-color: color-mix(in srgb, var(--ok, #4c8c5e) 40%, var(--edge-mid, rgba(148, 163, 184, 0.25)));\n  background: color-mix(in srgb, var(--ok, #4c8c5e) 10%, var(--face-2, transparent));\n}\n\n.pq-char-chip.is-ailment {\n  border-color: color-mix(in srgb, var(--danger, #b85454) 50%, transparent);\n  background: color-mix(in srgb, var(--danger, #b85454) 14%, var(--face-2, transparent));\n  color: var(--danger, #d06666);\n}";
      (document.head || document.documentElement).appendChild(style);
    }

    const IDB_CACHE_NAME = "pq-tm-char-panel-cache";
    const IDB_CACHE_STORE = "kv";
    const IDB_CACHE_KEY = "catalogs_v12";
    const CATALOG_SCHEMA_VERSION = 16;
    const CATALOG_CHECK_TTL_MS = 10 * 60 * 1000;
    const TRACKED_PATH_RE = /^(?:client\/(?:item|monster|skill|map)\/|client\/backdrop\/map\/|avatar\/manifest\.json)/;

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
            sigParts.push(`base:${cur.name || ""}:${cur.bytes || fileMap.size}`);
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
          sigParts.push(`w:${group}:${entry.digest || blob.size}`);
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
          memoryCache.catalogs?.jobLabels &&
          Object.keys(memoryCache.catalogs.jobLabels).length > 0
        ) {
          return memoryCache;
        }

        const htmlRes = await fetch("/", { cache: "no-store", credentials: "same-origin" });
        if (!htmlRes.ok) throw new Error("無法讀取首頁");
        const indexHtml = await htmlRes.text();
        const firstPass = CC.extractAssetFilenamesFromIndex(indexHtml, "");
        if (!firstPass.indexFile) throw new Error("找不到前端索引入口");

        const indexRes = await fetch(`/assets/${firstPass.indexFile}`, { cache: "default", credentials: "same-origin" });
        if (!indexRes.ok) throw new Error("無法讀取前端索引檔");
        const indexSrc = await indexRes.text();
        const assets = CC.extractAssetFilenamesFromIndex(indexHtml, indexSrc);
        if (!assets.packFile) throw new Error("找不到遊戲資料包");
        const watchManifest = CC.parseWatchManifestFromIndex(indexSrc);

        const packState = await readLocalResourcePackIndex(watchManifest);
        const assetKey = [CATALOG_SCHEMA_VERSION, assets.packFile, assets.petFile, assets.gameplayFile, packState.packSig].join("|");

        if (
          !forceRefresh &&
          memoryCache &&
          memoryCache.schemaVersion === CATALOG_SCHEMA_VERSION &&
          memoryCache.assetKey === assetKey &&
          memoryCache.catalogs?.jobLabels &&
          Object.keys(memoryCache.catalogs.jobLabels).length > 0
        ) {
          memoryCache = { ...memoryCache, checkedAt: Date.now(), watchManifest };
          void idbWrite(IDB_CACHE_KEY, memoryCache);
          return memoryCache;
        }

        const [packText, petText] = await Promise.all([
          fetch(`/assets/${assets.packFile}`, { cache: "default", credentials: "same-origin" }).then((r) => {
            if (!r.ok) throw new Error("無法讀取遊戲資料包");
            return r.text();
          }),
          assets.petFile
            ? fetch(`/assets/${assets.petFile}`, { cache: "default", credentials: "same-origin" }).then((r) => (r.ok ? r.text() : "")).catch(() => "")
            : Promise.resolve(""),
        ]);

        const parsedPack = CC.parsePackAsset(packText);
        const petLabels = CC.parsePetStatusAndBuffLabels(petText);
        const unlockedPaths = new Set(packState.paths || []);
        const built = CC.buildAllCatalogs(
          parsedPack,
          petLabels,
          unlockedPaths,
          [],
          [],
          null,
          []
        );

        const subset = {
          jobLabels: built.jobLabels,
          skillLabels: built.skillLabels,
          logEventLabels: built.logEventLabels,
          toolsCatalog: built.toolsCatalog,
          marketWeights: built.marketWeights,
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
          if (message?.type === "ro-vault:get-catalogs") {
            try {
              const payload = await loadRuntimeCatalogs(message.forceRefresh === true);
              const all = payload?.catalogs || {};
              const keys = Array.isArray(message.keys) ? message.keys : Object.keys(all);
              const catalogs = {};
              for (const k of keys) {
                if (Object.prototype.hasOwnProperty.call(all, k)) catalogs[k] = all[k];
              }
              return { ok: true, catalogs };
            } catch (err) {
              return { ok: false, error: err?.message || String(err) };
            }
          }
          return { ok: false };
        },
      },
      storage: null,
    };

    const sandboxRoot = {
      chrome: chromeShim,
      crypto: window.crypto,
    };

    // ── Bundled Modules (scoped to sandboxRoot, zero global pollution) ───────
    (function (globalThis, module, chrome) {
      // [Module 1/2] catalog-cache.js
(() => {
  const EXEMPT_SKILLS = new Set([
    "NPC_ANTIMAGIC", "NPC_CRITICALWOUND", "NPC_DRAGONFEAR", "NPC_EARTHQUAKE",
    "NPC_HELLJUDGEMENT", "NPC_PULSESTRIKE", "NPC_SLOWCAST", "NPC_STONESKIN",
    "NPC_WIDEBLEEDING", "NPC_WIDECURSE", "NPC_WIDESILENCE",
  ]);
  const EXEMPT_MONSTERS = new Set([1304, 1311, 1829, 1830]);

  function parseRegionRulesFromGameplay(gameplaySrc) {
    const rules = [];
    if (typeof gameplaySrc !== "string" || !gameplaySrc) return rules;
    const arrMatch = gameplaySrc.match(/\[(\{name:[`'"]([^`'"]+)[`'"],match:\/([^/]+)\/\}(?:,\{name:[`'"][^`'"]+[`'"],match:\/[^/]+\/\})+)\]/);
    if (!arrMatch) return rules;
    const itemRe = /\{name:[`'"]([^`'"]+)[`'"],match:\/([^/]+)\/\}/g;
    let m;
    while ((m = itemRe.exec(arrMatch[1])) !== null) {
      try {
        rules.push([m[1], new RegExp(m[2])]);
      } catch {}
    }
    return rules;
  }

  function parseContentStagesFromGameplay(gameplaySrc) {
    const stages = [];
    if (typeof gameplaySrc !== "string" || !gameplaySrc) return stages;
    const re = /\{stage:(\d+),[^}]*?ep:[`'"]([^`'"]+)[`'"],title:[`'"]([^`'"]*)[`'"],[^}]*?maps:\/([^/]+)\/([a-z]*)/g;
    let m;
    while ((m = re.exec(gameplaySrc)) !== null) {
      const stage = Number(m[1]);
      if (!Number.isInteger(stage) || stage <= 0) continue;
      try {
        new RegExp(m[4], m[5] || "");
        stages.push({ stage, ep: m[2], title: m[3], mapsPattern: m[4], mapsFlags: m[5] || "" });
      } catch {}
    }
    stages.sort((a, b) => a.stage - b.stage);
    return stages;
  }

  function parseWorldSwitchesFromGameplay(gameplaySrc) {
    const src = String(gameplaySrc || "");
    if (!src) return null;
    let stage = undefined;
    const mStage = src.match(/RO_CONTENT_STAGE\s*\?\s*Number\([^)]+\)\s*:\s*null\s*:\s*(\d+|null)\s*\}/)
      || src.match(/WORLD_STAGE\s*=\s*(\d+|null)\b/);
    if (mStage) {
      stage = mStage[1] === "null" ? null : Number(mStage[1]);
    }
    let mapRegions = null;
    const mReg = src.match(/mapRegions\s*:\s*\{([^}]+)\}/);
    if (mReg) {
      mapRegions = {};
      const entryRe = /(?:"([^"]+)"|'([^']+)'|([^\s:,{}]+))\s*:\s*(!0|!1|true|false)/g;
      let match;
      while ((match = entryRe.exec(mReg[1])) !== null) {
        const name = match[1] || match[2] || match[3];
        const val = match[4] === "!0" || match[4] === "true";
        if (name) mapRegions[name] = val;
      }
    }
    if (stage === undefined && !mapRegions) return null;
    return {
      stage: stage === undefined ? null : stage,
      mapRegions: mapRegions || {},
    };
  }

  function parseUniversalShopItemIdsFromGameplay(gameplaySrc) {
    const src = String(gameplaySrc || "");
    if (!src) return [];
    const m = src.match(/=\s*\[(1750\s*,\s*1751\s*,[\d,\s]+)\]/);
    if (!m) return [];
    return m[1]
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0);
  }

  function regionOfMap(mapId, regionRules = []) {
    const id = String(mapId || "");
    for (const [name, re] of regionRules) {
      if (re.test(id)) return name;
    }
    return "其他";
  }

  /**
   * Exact deterministic FNV-1a + Murmur finalizer used by playpq.com when a
   * local resource pack does not unlock an entity's name.
   */
  function hashMask(key) {
    const str = String(key);
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 16777619);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return "#" + ((h ^ (h >>> 16)) >>> 0).toString(36).toUpperCase().padStart(7, "0");
  }

  // --- Pure, eval-free recursive-descent JS data-literal parser ---
  // Strictly parses static literals (objects, arrays, strings, numbers, booleans,
  // null/undefined, JSON.parse("...")) with zero code execution (MV3 CSP compliant).
  function parseJsLiteral(src, startIdx = 0) {
    const len = src.length;
    let i = startIdx;

    function skipWs() {
      while (i < len) {
        const c = src.charCodeAt(i);
        if (c === 32 || c === 9 || c === 10 || c === 13 || c === 0xfeff) {
          i++;
        } else if (c === 47 && src.charCodeAt(i + 1) === 47) {
          i += 2;
          while (i < len && src.charCodeAt(i) !== 10) i++;
        } else if (c === 47 && src.charCodeAt(i + 1) === 42) {
          i += 2;
          while (i < len && !(src.charCodeAt(i) === 42 && src.charCodeAt(i + 1) === 47)) i++;
          i += 2;
        } else {
          break;
        }
      }
    }

    function readString(quote) {
      i++; // opening quote
      let out = "";
      let chunkStart = i;
      while (i < len) {
        const ch = src[i];
        if (ch === quote) {
          if (i > chunkStart) out += src.slice(chunkStart, i);
          i++;
          return out;
        }
        if (ch === "\\") {
          if (i > chunkStart) out += src.slice(chunkStart, i);
          i++;
          const esc = src[i++];
          if (esc === "n") out += "\n";
          else if (esc === "r") out += "\r";
          else if (esc === "t") out += "\t";
          else if (esc === "b") out += "\b";
          else if (esc === "f") out += "\f";
          else if (esc === "v") out += "\v";
          else if (esc === "0") out += "\0";
          else if (esc === "x") {
            out += String.fromCharCode(parseInt(src.slice(i, i + 2), 16));
            i += 2;
          } else if (esc === "u") {
            if (src[i] === "{") {
              const close = src.indexOf("}", i + 1);
              out += String.fromCodePoint(parseInt(src.slice(i + 1, close), 16));
              i = close + 1;
            } else {
              out += String.fromCharCode(parseInt(src.slice(i, i + 4), 16));
              i += 4;
            }
          } else if (esc === "\r") {
            if (src[i] === "\n") i++;
          } else if (esc === "\n") {
            // line continuation
          } else {
            out += esc;
          }
          chunkStart = i;
        } else {
          i++;
        }
      }
      throw new SyntaxError("Unterminated string literal");
    }

    function readNumber() {
      const start = i;
      if (src[i] === "-" || src[i] === "+") i++;
      if (src[i] === "0" && (src[i + 1] === "x" || src[i + 1] === "X")) {
        i += 2;
        while (i < len && /[0-9a-fA-F]/.test(src[i])) i++;
        return Number(src.slice(start, i));
      }
      while (i < len && src.charCodeAt(i) >= 48 && src.charCodeAt(i) <= 57) i++;
      if (src[i] === ".") {
        i++;
        while (i < len && src.charCodeAt(i) >= 48 && src.charCodeAt(i) <= 57) i++;
      }
      if (src[i] === "e" || src[i] === "E") {
        i++;
        if (src[i] === "+" || src[i] === "-") i++;
        while (i < len && src.charCodeAt(i) >= 48 && src.charCodeAt(i) <= 57) i++;
      }
      const raw = src.slice(start, i);
      const num = Number(raw);
      if (Number.isNaN(num)) throw new SyntaxError("Invalid number: " + raw);
      return num;
    }

    function readIdent() {
      const start = i;
      while (i < len) {
        const c = src.charCodeAt(i);
        const ok = (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95 || c === 36 || c > 127;
        if (!ok) break;
        i++;
      }
      return src.slice(start, i);
    }

    function readValue() {
      skipWs();
      if (i >= len) throw new SyntaxError("Unexpected end of input");
      const ch = src[i];
      if (ch === "{") return readObject();
      if (ch === "[") return readArray();
      if (ch === "\"" || ch === "'" || ch === "`") {
        const str = readString(ch);
        if (src.startsWith(".split(", i)) {
          i += 7;
          skipWs();
          const delim = readValue();
          skipWs();
          if (src[i] !== ")") throw new SyntaxError("Expected ')' after .split");
          i++;
          return str.split(String(delim));
        }
        return str;
      }
      if (ch === "!") {
        i++;
        const operand = readValue();
        return !operand;
      }
      if (ch === "-" || ch === "+" || ch === "." || (ch >= "0" && ch <= "9")) {
        if (src.startsWith("Infinity", i + (ch === "-" || ch === "+" ? 1 : 0))) {
          const sign = ch === "-" ? -1 : 1;
          i += (ch === "-" || ch === "+" ? 1 : 0) + 8;
          return sign * Infinity;
        }
        return readNumber();
      }
      if (src.startsWith("JSON.parse(", i)) {
        i += 11;
        skipWs();
        const jsonStr = readValue();
        skipWs();
        if (src[i] !== ")") throw new SyntaxError("Expected ')' after JSON.parse");
        i++;
        return JSON.parse(jsonStr);
      }
      if (src.startsWith("void", i) && !/[A-Za-z0-9_$]/.test(src[i + 4] || "")) {
        i += 4;
        readValue();
        return undefined;
      }
      const id = readIdent();
      if (id === "true") return true;
      if (id === "false") return false;
      if (id === "null") return null;
      if (id === "undefined") return undefined;
      if (id === "Infinity") return Infinity;
      if (id === "NaN") return NaN;
      throw new SyntaxError("Unexpected token '" + id + "' at " + i);
    }

    function readArray() {
      i++; // '['
      const arr = [];
      skipWs();
      while (i < len && src[i] !== "]") {
        if (src[i] === ",") {
          arr.push(undefined);
          i++;
          skipWs();
          continue;
        }
        arr.push(readValue());
        skipWs();
        if (src[i] === ",") {
          i++;
          skipWs();
        } else {
          break;
        }
      }
      if (src[i] !== "]") throw new SyntaxError("Expected ']' at " + i);
      i++;
      return arr;
    }

    function readObject() {
      i++; // '{'
      const obj = {};
      skipWs();
      while (i < len && src[i] !== "}") {
        let key;
        const ch = src[i];
        if (ch === "\"" || ch === "'" || ch === "`") {
          key = readString(ch);
        } else if (ch >= "0" && ch <= "9") {
          key = String(readNumber());
        } else {
          key = readIdent();
          if (!key) throw new SyntaxError("Expected property key at " + i);
        }
        skipWs();
        if (src[i] !== ":") throw new SyntaxError("Expected ':' after key '" + key + "' at " + i);
        i++;
        const val = readValue();
        obj[key] = val;
        skipWs();
        if (src[i] === ",") {
          i++;
          skipWs();
        } else {
          break;
        }
      }
      if (src[i] !== "}") throw new SyntaxError("Expected '}' at " + i);
      i++;
      return obj;
    }

    const value = readValue();
    return { value, end: i };
  }

  function findTopLevelKeyIndex(packSrc, targetKey) {
    const start = packSrc.indexOf("var e={");
    if (start < 0) return -1;
    let i = start + 6;
    const len = packSrc.length;
    let depth = 0;
    let inStr = false;
    let strCh = "";
    let esc = false;
    const prefix = targetKey + ":";
    for (; i < len; i++) {
      const ch = packSrc[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === "\\") esc = true;
        else if (ch === strCh) inStr = false;
        continue;
      }
      if (ch === "`" || ch === "\"" || ch === "'") {
        inStr = true;
        strCh = ch;
        continue;
      }
      if (ch === "{" || ch === "[") {
        depth++;
        continue;
      }
      if (ch === "}" || ch === "]") {
        depth--;
        if (depth === 0) break;
        continue;
      }
      if (depth === 1 && (packSrc[i - 1] === "{" || packSrc[i - 1] === ",")) {
        if (packSrc.startsWith(prefix, i)) {
          return i + prefix.length;
        }
      }
    }
    return -1;
  }

  function parsePackAsset(packSrc) {
    const readKey = (key, fallback) => {
      const idx = findTopLevelKeyIndex(packSrc, key);
      if (idx < 0) return fallback;
      return parseJsLiteral(packSrc, idx).value;
    };
    const items = readKey("items", []);
    const monsters = readKey("monsters", []);
    const maps = readKey("maps", []);
    const jobs = readKey("jobs", []);
    const skills = readKey("skills", []);
    const shops = readKey("shops", []);
    const homunculi = readKey("homunculi", []);
    const pets = readKey("pets", []);
    const produce = readKey("produce", []);
    const arrows = readKey("arrows", []);
    const refine = packSrc ? readKey("refine", {}) : {};
    const refineServices = readKey("refineServices", {});
    const cardAffix = readKey("cardAffix", {});
    return { items, monsters, maps, jobs, skills, shops, homunculi, pets, produce, arrows, refine, refineServices, cardAffix };
  }

  function parseWatchManifestFromIndex(indexSrc) {
    if (typeof indexSrc !== "string") return {};
    const marker = indexSrc.indexOf("playpq-watch-v1");
    if (marker < 0) return {};
    const searchFrom = Math.max(0, marker - 4000);
    const atlasIdx = indexSrc.indexOf("{atlas:{", searchFrom);
    if (atlasIdx < 0 || atlasIdx > marker) return {};
    try {
      const parsed = parseJsLiteral(indexSrc, atlasIdx).value;
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  function parsePetStatusAndBuffLabels(petSrc) {
    const statuses = {};
    const buffs = {};
    if (typeof petSrc !== "string" || !petSrc) return { statuses, buffs };

    // Extract status label map(s) containing known status keys (e.g. aeterna, adrenaline, assumptio)
    for (const anchor of ["adrenaline:", "aeterna:"]) {
      let pos = -1;
      while ((pos = petSrc.indexOf(anchor, pos + 1)) !== -1) {
        const brace = petSrc.lastIndexOf("{", pos);
        if (brace < 0 || pos - brace > 2000) continue;
        try {
          const obj = parseJsLiteral(petSrc, brace).value;
          if (obj && typeof obj === "object") {
            for (const [k, v] of Object.entries(obj)) {
              if (typeof v === "string" && v.length > 0 && v.length <= 40) {
                statuses[k] = v;
              }
            }
          }
        } catch {}
      }
    }

    // Extract food/consumable buff definitions (e.g. vitFood3:{id:`vitFood3`,name:`...`})
    const buffRe = /([A-Za-z0-9_]+):\{id:[`'"]\1[`'"],name:[`'"]([^`'"]+)[`'"]/g;
    let bm;
    while ((bm = buffRe.exec(petSrc)) !== null) {
      if (bm[2] && bm[2].length <= 40) buffs[bm[1]] = bm[2];
    }
    return { statuses, buffs };
  }

  function extractAssetFilenamesFromIndex(indexHtml, indexSrc) {
    const htmlStr = typeof indexHtml === "string" ? indexHtml : "";
    const idxStr = typeof indexSrc === "string" ? indexSrc : "";
    const indexMatch = htmlStr.match(/\/assets\/(index-[A-Za-z0-9_-]+\.js)/);
    const indexFile = indexMatch ? indexMatch[1] : "";
    const packMatch = idxStr.match(/pack-[A-Za-z0-9_-]+\.js/) || htmlStr.match(/pack-[A-Za-z0-9_-]+\.js/);
    const petMatch = idxStr.match(/pet-[A-Za-z0-9_-]+\.js/) || htmlStr.match(/pet-[A-Za-z0-9_-]+\.js/);
    const gameplayMatch = idxStr.match(/gameplay-[A-Za-z0-9_-]+\.js/) || htmlStr.match(/gameplay-[A-Za-z0-9_-]+\.js/);
    return {
      indexFile,
      packFile: packMatch ? packMatch[0] : "",
      petFile: petMatch ? petMatch[0] : "",
      gameplayFile: gameplayMatch ? gameplayMatch[0] : "",
    };
  }

  // Mirrors playpq.com src/client/assets.ts ticketFallback (SLOT_TICKET_ID 900045 -> GYM_PASS_ID 900016)
  const ITEM_ASSET_FALLBACKS = new Map([
    ["client/item/900045.png", "client/item/900016.png"],
  ]);

  /**
   * Mirrors playpq.com's exact resource-pack name unlocking logic.
   * When `unlockedPaths` has no matching asset, names resolve to `#XXXXXXX` hash codes.
   */
  function createNameResolver(pack, unlockedPaths) {
    const has = path => {
      if (!unlockedPaths || typeof unlockedPaths.has !== "function") return false;
      if (unlockedPaths.has(path)) return true;
      const fb = ITEM_ASSET_FALLBACKS.get(path);
      return fb ? unlockedPaths.has(fb) : false;
    };
    const itemMask = new Map();
    const monsterMask = new Map();
    const skillMask = new Map();
    const mapMask = new Map();

    const items = Array.isArray(pack.items) ? pack.items : [];
    const monsters = Array.isArray(pack.monsters) ? pack.monsters : [];
    const skills = Array.isArray(pack.skills) ? pack.skills : [];
    const maps = Array.isArray(pack.maps) ? pack.maps : [];

    for (const it of items) {
      if (!has(`client/item/${it.id}.png`)) {
        itemMask.set(it.id, hashMask(`item/${it.id}`));
      }
    }
    for (const m of monsters) {
      if (!has(`client/monster/${m.id}.png`)) {
        monsterMask.set(m.id, hashMask(`monster/${m.id}`));
      }
    }
    for (const s of skills) {
      if (!has(`client/skill/${s.id}.png`)) {
        skillMask.set(s.id, hashMask(`skill/${s.id}`));
      }
    }
    for (const mp of maps) {
      if (!has(`client/map/${mp.id}.png`) && !has(`client/backdrop/map/${mp.id}.jpg`)) {
        mapMask.set(mp.id, hashMask(`map/${mp.id}`));
      }
    }

    const canClearExempt = (list, mask, exempt) => (
      mask.size > 0 &&
      list.some(e => !exempt.has(e.id)) &&
      [...mask.keys()].every(id => exempt.has(id))
    );
    if (canClearExempt(skills, skillMask, EXEMPT_SKILLS)) skillMask.clear();
    if (canClearExempt(monsters, monsterMask, EXEMPT_MONSTERS)) monsterMask.clear();

    const hideRegions = mapMask.size > 0;
    const unlockedSkillCount = skills.length - skillMask.size;
    const unlockedMonsterCount = monsters.length - monsterMask.size;
    // Only hide generic statuses/buffs/homunculi when the base skill/monster pack itself is absent,
    // so adding a new supplemental pack (e.g. expanded jobs) does not re-mask all existing statuses!
    const hideStatuses = skills.length > 0 ? unlockedSkillCount <= 0 : true;
    const hideJobs = !has("avatar/manifest.json");
    const hideHomuns = hideStatuses || (monsters.length > 0 ? unlockedMonsterCount <= 0 : true);

    return {
      itemName(it) {
        if (!it) return "";
        return itemMask.get(it.id) ?? String(it.name ?? it.id);
      },
      itemNameById(id, fallback = "") {
        return itemMask.get(id) ?? (fallback || hashMask(`item/${id}`));
      },
      monsterName(m) {
        if (!m) return "";
        return monsterMask.get(m.id) ?? String(m.name ?? m.id);
      },
      skillName(s) {
        if (!s) return "";
        return skillMask.get(s.id) ?? String(s.name ?? s.id);
      },
      skillNameById(id, fallback = "") {
        return skillMask.get(id) ?? (fallback || hashMask(`skill/${id}`));
      },
      mapName(mp) {
        if (!mp) return "";
        return mapMask.get(mp.id) ?? String(mp.name ?? mp.id);
      },
      jobName(job) {
        if (!job) return "";
        const id = typeof job === "string" ? job : job.id;
        const name = typeof job === "string" ? job : (job.name ?? job.id);
        return hideJobs ? hashMask(`job/${id}`) : String(name);
      },
      homunName(h) {
        if (!h) return "";
        return hideHomuns ? hashMask(`homun/${h.id}`) : String(h.name ?? h.id);
      },
      regionName(region) {
        return hideRegions ? hashMask(`region/${region}`) : region;
      },
      stageTitle(title) {
        return hideRegions ? "" : String(title || "");
      },
      statusName(id, raw) {
        return hideStatuses ? hashMask(`status/${id}`) : raw;
      },
      buffName(id, raw) {
        if (skillMask.has(id)) return skillMask.get(id);
        return hideStatuses ? hashMask(`buff/${id}`) : raw;
      },
      stats: {
        patched: Boolean(unlockedPaths && unlockedPaths.size > 0),
        unlockedCount: unlockedPaths ? unlockedPaths.size : 0,
        hideJobs,
        maskedItems: itemMask.size,
        maskedMonsters: monsterMask.size,
        maskedSkills: skillMask.size,
        maskedMaps: mapMask.size,
      },
    };
  }

  function classifyItemTag(it) {
    if (it.category === "consumable") {
      const eff = it.effect;
      if (eff && typeof eff === "object") {
        if (eff.healHp && eff.healSp) return "hpsp";
        if (eff.healHp) return "hp";
        if (eff.healSp) return "sp";
        if (eff.buff) return "buff";
      }
      return "consumable";
    }
    return String(it.category || "etc");
  }

  function buildAllCatalogs(pack, petLabels = { statuses: {}, buffs: {} }, unlockedPaths = null, regionRules = [], stageDefs = [], defaultSwitches = null, universalShopItemIds = []) {
    const resolver = createNameResolver(pack, unlockedPaths);
    const items = Array.isArray(pack.items) ? pack.items : [];
    const monsters = Array.isArray(pack.monsters) ? pack.monsters : [];
    const maps = Array.isArray(pack.maps) ? pack.maps : [];
    const jobs = Array.isArray(pack.jobs) ? pack.jobs : [];
    const skills = Array.isArray(pack.skills) ? pack.skills : [];
    const shops = Array.isArray(pack.shops) ? pack.shops : [];
    const homunculi = Array.isArray(pack.homunculi) ? pack.homunculi : [];
    const pets = Array.isArray(pack.pets) ? pack.pets : [];
    const produce = Array.isArray(pack.produce) ? pack.produce : [];
    const arrows = Array.isArray(pack.arrows) ? pack.arrows : [];
    const refine = pack.refine && typeof pack.refine === "object" ? pack.refine : {};
    const refineServices = pack.refineServices && typeof pack.refineServices === "object" ? pack.refineServices : {};
    const cardAffix = pack.cardAffix && typeof pack.cardAffix === "object" ? pack.cardAffix : {};

    const itemById = new Map(items.map(it => [it.id, it]));
    const mobById = new Map(monsters.map(m => [m.id, m]));

    // 1. roCatalog & mapDrops & marketTowns & dropCatalog.maps
    const roCatalog = [];
    const mapDrops = {};
    const marketTowns = {};
    const dropCatalogMaps = [];

    const sortedMaps = [...maps].sort((a, b) => String(a.id).localeCompare(String(b.id)));
    for (const m of sortedMaps) {
      const mDisplayName = resolver.mapName(m);
      if (m.type === "town") {
        marketTowns[m.id] = mDisplayName;
        continue;
      }
      const monMap = new Map();
      for (const sp of (m.spawns || [])) {
        const mob = mobById.get(sp.monsterId);
        if (!mob || monMap.has(mob.id)) continue;
        monMap.set(mob.id, {
          id: mob.id,
          name: resolver.monsterName(mob),
          kind: mob.boss === "mvp" ? "mvp" : mob.boss === "boss" ? "boss" : "normal",
        });
      }
      for (const tm of (m.timed || [])) {
        const mob = mobById.get(tm.monsterId);
        if (!mob) continue;
        const resp = [Math.round((tm.respawnMs || 0) / 1000), Math.round((tm.varianceMs || 0) / 1000)];
        if (!monMap.has(mob.id)) {
          monMap.set(mob.id, {
            id: mob.id,
            name: resolver.monsterName(mob),
            kind: mob.boss === "mvp" ? "mvp" : mob.boss === "boss" ? "boss" : "normal",
            respawn: resp,
          });
        } else {
          const entry = monMap.get(mob.id);
          if (!entry.respawn) entry.respawn = resp;
          else {
            entry.additionalRespawns = entry.additionalRespawns || [];
            entry.additionalRespawns.push(resp);
          }
        }
      }
      const monList = [...monMap.values()];
      roCatalog.push({
        id: m.id,
        name: mDisplayName,
        monsters: monList,
        region: resolver.regionName(regionOfMap(m.id, regionRules)),
      });
      dropCatalogMaps.push([m.id, mDisplayName, monList.map(x => x.id)]);

      const cardRates = new Map();
      const normRates = new Map();
      for (const mobEntry of monList) {
        const mob = mobById.get(mobEntry.id);
        if (!mob) continue;
        if (mob.card && mob.card.itemId) {
          cardRates.set(mob.card.itemId, Math.max(cardRates.get(mob.card.itemId) || 0, mob.card.rate || 1));
        }
        for (const d of [...(mob.drops || []), ...(mob.mvpDrops || [])]) {
          if (!d || !d.itemId) continue;
          normRates.set(d.itemId, Math.max(normRates.get(d.itemId) || 0, d.rate || 0));
        }
      }
      const cards = [...cardRates.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([id, r]) => [id, r, 1]);
      const norms = [...normRates.entries()].filter(([id]) => !cardRates.has(id)).sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([id, r]) => [id, r, 0]);
      mapDrops[m.id] = [...cards, ...norms];
    }

    // 2. monsterLabels & monsterMeta & monsterDetails & dropCatalog.monsters
    const monsterLabels = {};
    const monsterMeta = {};
    const monsterDetails = {};
    const dropCatalogMonsters = {};
    for (const mob of monsters) {
      const name = resolver.monsterName(mob);
      const idStr = String(mob.id);
      const lv = Number(mob.lv) || 1;
      const st = mob.stats && typeof mob.stats === "object" ? mob.stats : {};
      const str = Number(st.str) || 0;
      const agi = Number(st.agi) || 0;
      const vit = Number(st.vit) || 0;
      const intl = Number(st.int) || 0;
      const dex = Number(st.dex) || 0;
      const luk = Number(st.luk) || 0;
      const atkMin = Array.isArray(mob.atk) ? (Number(mob.atk[0]) || 0) : 0;
      const atkMax = Array.isArray(mob.atk) ? (Number(mob.atk[1]) || atkMin) : atkMin;
      monsterLabels[idStr] = name;
      monsterMeta[idStr] = [name, lv, mob.behavior === "aggressive" ? 1 : 0, mob.boss || ""];
      monsterDetails[idStr] = [
        Number(mob.hp) || 0,
        atkMin,
        atkMax,
        Number(mob.def) || 0,
        Number(mob.mdef) || 0,
        Number(mob.elementLv) || 1,
        Number(mob.baseExp) || 0,
        Number(mob.jobExp) || 0,
        mob.mvpExp != null ? Number(mob.mvpExp) : 0,
        lv + dex,
        lv + agi,
        Number(mob.range) || 1,
        Number(mob.attackDelay) || 0,
        Number(mob.walkSpeed) || 0,
        mob.stationary ? 1 : 0,
        [str, agi, vit, intl, dex, luk],
      ];
      const bossCode = mob.boss === "mvp" ? 2 : mob.boss === "boss" ? 1 : 0;
      const aggro = mob.behavior === "aggressive" ? 1 : 0;
      const drops = [];
      for (const d of (mob.drops || [])) drops.push([d.itemId, d.rate || 0, 0]);
      if (mob.card && mob.card.itemId) drops.push([mob.card.itemId, mob.card.rate || 1, 1]);
      for (const d of (mob.mvpDrops || [])) drops.push([d.itemId, d.rate || 0, 2]);
      dropCatalogMonsters[idStr] = [
        name, lv, bossCode, aggro,
        mob.element || "neutral", mob.race || "formless", mob.size || "medium",
        drops,
      ];
    }

    // 3. skillLabels & skillDetails
    const skillLabels = {};
    const skillDetails = {};
    for (const s of skills) {
      skillLabels[s.id] = resolver.skillName(s);
      const statusKind = String(s.status?.kind || "ready");
      const detail = {
        descs: Array.isArray(s.descs) ? s.descs.map((d) => String(d || "")) : [],
      };
      if (statusKind !== "ready") {
        detail.status = statusKind;
        if (s.status?.reason) detail.reason = String(s.status.reason);
      }
      skillDetails[s.id] = detail;
    }

    // 4. itemLabels, itemDetails, dropCatalog.items, equipReq, marketSlots, marketWeights, mailItems, toolsCatalog
    const itemLabels = [];
    const itemDetails = {};
    const dropCatalogItems = {};
    const logItems = {};
    const marketSlots = {};
    const marketWeights = {};
    const mailNoTradeIds = [];
    const mailNonStackableIds = [];
    const mailCategories = {};
    const mailNames = {};

    const jobSetIndexByKey = new Map();
    const jobSets = [];
    const equipReqItems = {};

    const toolWeapon = {};
    const toolArmor = {};
    const toolWeaponIds = [];
    const toolWeights = {};
    const toolUnsellableIds = [];

    for (const it of items) {
      const idStr = String(it.id);
      const displayName = resolver.itemName(it);
      const tag = classifyItemTag(it);
      itemLabels.push([it.id, displayName, tag]);
      logItems[idStr] = displayName;
      dropCatalogItems[idStr] = [displayName, it.category || "etc", it.sell || 0, it.weight || 0, Number(it.cardSlots) || 0];
      const itemDet = {};
      if (it.desc) itemDet.desc = String(it.desc);
      if (it.atk) itemDet.atk = Number(it.atk);
      if (it.def !== undefined && it.def !== null) itemDet.def = Number(it.def);
      if (it.weaponLevel) itemDet.wLv = Number(it.weaponLevel);
      if (Array.isArray(it.slots) && it.slots.length) itemDet.slots = it.slots.map(String);
      if (it.slotType) itemDet.slotType = String(it.slotType);
      if (it.element) itemDet.ele = String(it.element);
      if (it.buy) itemDet.buy = Number(it.buy);
      if (it.noSell) itemDet.noSell = 1;
      if (it.noTrade) itemDet.noTrade = 1;
      if (it.refineable) itemDet.refineable = 1;
      if (it.useLevel) itemDet.useLv = Number(it.useLevel);
      if (it.unidentifiedName) itemDet.unid = String(it.unidentifiedName);
      if (it.weaponType) itemDet.wType = String(it.weaponType);
      if (it.twoHanded) itemDet.twoHand = 1;
      const af = cardAffix[idStr] || it.affix;
      if (af && typeof af === "object" && af.text) {
        itemDet.affix = [String(af.text), af.postfix ? 1 : 0];
      }
      if (it.category === "consumable" && it.effect && typeof it.effect === "object" && Object.keys(it.effect).length) {
        itemDet.usable = 1;
        if (((Array.isArray(it.effect.box?.items) && it.effect.box.items.length) || it.effect.bundle) && !it.effect.broadcast) {
          itemDet.box = 1;
        }
        if (it.effect.broadcast) itemDet.bcast = 1;
      }
      if (Object.keys(itemDet).length) itemDetails[idStr] = itemDet;

      const w = Number(it.weight) || 0;
      marketWeights[idStr] = w;
      toolWeights[idStr] = w;
      mailCategories[idStr] = it.category || "etc";
      mailNames[idStr] = displayName;
      if (it.noTrade) mailNoTradeIds.push(it.id);
      if (it.category === "equipment" || it.stackable === false) mailNonStackableIds.push(it.id);
      if (it.noSell || it.sell === 0) toolUnsellableIds.push(it.id);

      if (it.category === "equipment") {
        if (typeof it.cardSlots === "number") {
          marketSlots[idStr] = it.cardSlots;
        }
        let jobIdx = -1;
        if (Array.isArray(it.jobs)) {
          const sorted = [...it.jobs].sort();
          const key = sorted.join(",");
          if (!jobSetIndexByKey.has(key)) {
            jobSetIndexByKey.set(key, jobSets.length);
            jobSets.push(sorted);
          }
          jobIdx = jobSetIndexByKey.get(key);
        }
        const eqLv = Number(it.equipLevel) || 0;
        equipReqItems[idStr] = it.weaponType ? [eqLv, jobIdx, it.weaponType] : [eqLv, jobIdx];

        if (it.refineable) {
          const isWeapon = Array.isArray(it.slots) && it.slots.includes("weapon") && Number(it.weaponLevel) > 0;
          if (isWeapon) {
            toolWeapon[idStr] = [displayName, Number(it.weaponLevel), eqLv, Array.isArray(it.jobs) ? it.jobs : "all"];
            toolWeaponIds.push(it.id);
          } else {
            toolArmor[idStr] = [displayName, "armor", eqLv, Array.isArray(it.jobs) ? it.jobs : "all"];
          }
        }
      }
    }
    toolWeaponIds.sort((a, b) => a - b);

    // 5. Refine steps, metalShop, arrowShops
    const toolSteps = {};
    if (refine.weapon && typeof refine.weapon === "object") {
      for (const [lv, list] of Object.entries(refine.weapon)) {
        if (!Array.isArray(list)) continue;
        toolSteps[lv] = list.map(step => [
          step.material,
          resolver.itemNameById(step.material, step.materialName || String(step.material)),
          step.rate,
          step.price,
        ]);
      }
    }
    if (Array.isArray(refine.armor)) {
      toolSteps.armor = refine.armor.map(step => [
        step.material,
        resolver.itemNameById(step.material, step.materialName || String(step.material)),
        step.rate,
        step.price,
      ]);
    }

    let metalShop = null;
    const arrowGeneral = {};
    const arrowTowns = {};
    for (const sh of shops) {
      const shItems = Array.isArray(sh.items) ? sh.items : [];
      const has1010 = shItems.find(x => x.itemId === 1010);
      const has1011 = shItems.find(x => x.itemId === 1011);
      if (!metalShop && has1010 && has1011) {
        metalShop = {
          town: sh.town,
          shop: sh.id,
          name: sh.name,
          prices: { "1010": has1010.price, "1011": has1011.price },
        };
      }
      for (const entry of shItems) {
        const it = itemById.get(entry.itemId);
        if (!it || it.category !== "ammo") continue;
        const name = resolver.itemName(it);
        if (entry.itemId === 1750 || entry.itemId === 1751) {
          if (!arrowGeneral[String(entry.itemId)]) {
            arrowGeneral[String(entry.itemId)] = { name, price: entry.price };
          }
        } else if (sh.town) {
          arrowTowns[sh.town] = arrowTowns[sh.town] || {};
          if (!arrowTowns[sh.town][String(entry.itemId)]) {
            arrowTowns[sh.town][String(entry.itemId)] = { shop: sh.id, name, price: entry.price };
          }
        }
      }
    }

    // 6. logEventLabels (skills, statuses, buffs, items)
    const logStatuses = {};
    for (const [k, raw] of Object.entries(petLabels?.statuses || {})) {
      logStatuses[k] = resolver.statusName(k, raw);
    }
    const logBuffs = {};
    for (const [k, raw] of Object.entries(petLabels?.buffs || {})) {
      logBuffs[k] = resolver.buffName(k, raw);
    }
    for (const s of skills) {
      if (s.kind === "self" || s.kind === "support" || s.kind === "song" || s.kind === "ensemble" || s.kind === "buff") {
        logBuffs[s.id] = resolver.skillName(s);
      }
    }

    // 7. jobLabels, skillTrees, homunLabels, worldMeta
    const jobLabels = {};
    const skillTrees = {};
    for (const j of jobs) {
      if (!j || !j.id) continue;
      const jid = String(j.id);
      const jName = resolver.jobName(j);
      jobLabels[jid] = jName;
      skillTrees[jid] = {
        id: jid,
        name: jName,
        from: j.jobChange?.from ? String(j.jobChange.from) : null,
        maxJobLv: Number(j.maxJobLv) || 50,
        minChangeJobLv: j.jobChange?.minJobLv != null ? Number(j.jobChange.minJobLv) : null,
        entries: (Array.isArray(j.skillTree) ? j.skillTree : []).map((e) => {
          const out = { id: String(e.id), maxLv: Number(e.maxLv) || 1 };
          if (e.requires && typeof e.requires === "object" && Object.keys(e.requires).length) {
            const req = {};
            for (const [rk, rv] of Object.entries(e.requires)) {
              const lv = Number(rv);
              if (rk && Number.isFinite(lv) && lv > 0) req[String(rk)] = lv;
            }
            if (Object.keys(req).length) out.requires = req;
          }
          if (e.questJobLv != null && Number.isFinite(Number(e.questJobLv))) {
            out.questJobLv = Number(e.questJobLv);
          }
          if (e.minJobLv != null && Number.isFinite(Number(e.minJobLv))) {
            out.minJobLv = Number(e.minJobLv);
          }
          if (Array.isArray(e.questOneOf) && e.questOneOf.length) {
            out.questOneOf = e.questOneOf.map(String);
          }
          return out;
        }),
      };
    }

    const HOMUN_PREFIX_BY_KEY = {
      lif: "HLIF",
      amistr: "HAMI",
      filir: "HFLI",
      vanilmirth: "HVAN",
    };
    const homunLabels = {};
    for (const h of homunculi) {
      if (!h || h.id == null) continue;
      const disp = resolver.homunName(h);
      homunLabels[String(h.id)] = disp;
      const pref = HOMUN_PREFIX_BY_KEY[String(h.key || "").toLowerCase()];
      if (pref && !homunLabels[pref]) homunLabels[pref] = disp;
    }

    // 7b. petCatalog (mob -> food, shopBuyable, shopPrice, hunger params)
    const shopMinPriceByItem = new Map();
    for (const sh of shops) {
      if (!sh || !Array.isArray(sh.items)) continue;
      for (const entry of sh.items) {
        if (!entry || !entry.itemId) continue;
        const iid = Number(entry.itemId);
        const price = Number(entry.price);
        if (!Number.isInteger(iid) || iid <= 0 || !Number.isFinite(price)) continue;
        const prev = shopMinPriceByItem.get(iid);
        if (prev == null || price < prev) shopMinPriceByItem.set(iid, price);
      }
    }
    const universalShopSet = new Set(
      (Array.isArray(universalShopItemIds) ? universalShopItemIds : [])
        .map(Number)
        .filter((n) => Number.isInteger(n) && n > 0)
    );
    const petCatalog = {};
    for (const pt of pets) {
      if (!pt || pt.mob == null || !pt.food) continue;
      const mobId = Number(pt.mob);
      const foodId = Number(pt.food);
      if (!Number.isInteger(mobId) || !Number.isInteger(foodId) || foodId <= 0) continue;
      const mobRec = mobById.get(mobId);
      const foodItem = itemById.get(foodId);
      const inShop = shopMinPriceByItem.has(foodId);
      const inUniversal = universalShopSet.has(foodId);
      const shopBuyable = inShop || inUniversal;
      const shopPrice = inShop
        ? shopMinPriceByItem.get(foodId)
        : (inUniversal && Number.isFinite(Number(foodItem?.buy)) ? Number(foodItem.buy) : null);
      petCatalog[String(mobId)] = {
        mob: mobId,
        name: mobRec ? resolver.monsterName(mobRec) : String(pt.name || `#${mobId}`),
        egg: Number(pt.egg) || 0,
        foodId,
        foodName: foodItem ? resolver.itemName(foodItem) : `#${foodId}`,
        shopBuyable,
        shopPrice,
        fullness: Number(pt.fullness) || 0,
        hungryDelayMs: Number(pt.hungryDelayMs) || 60000,
        hungerIncrease: Number(pt.hungerIncrease) || 20,
      };
    }

    // 7c. itemSupplyMeta (per-item potion uses & shop buyability for backpack quick config)
    const itemSupplyMeta = {};
    for (const it of items) {
      if (!it || !Number.isInteger(Number(it.id)) || Number(it.id) <= 0) continue;
      const iid = Number(it.id);
      const cat = String(it.category || "etc");
      if (cat === "equipment") continue;
      const uses = [];
      if (cat === "consumable" && it.effect && typeof it.effect === "object") {
        if (it.effect.healHp || it.effect.healHpPercent || it.effect.castSkill?.skill === "AL_HEAL") uses.push("hp");
        if (it.effect.healSp || it.effect.healSpPercent) uses.push("sp");
        if (it.effect.buff) uses.push("buff");
      }
      const inShop = shopMinPriceByItem.has(iid);
      const inUniversal = universalShopSet.has(iid);
      const shopBuyable = inShop || inUniversal;
      const shopPrice = inShop
        ? shopMinPriceByItem.get(iid)
        : (inUniversal && Number.isFinite(Number(it.buy)) ? Number(it.buy) : null);
      itemSupplyMeta[String(iid)] = {
        n: resolver.itemName(it),
        c: cat,
        ...(uses.length ? { u: uses } : {}),
        ...(shopBuyable ? { s: 1 } : {}),
        ...(shopPrice != null ? { p: shopPrice } : {}),
      };
    }

    // 7d. craftCatalog (ALL produce recipes: Alchemist, Blacksmith, Priest, Assassin, Sage + Archer arrows + tools + shops)
    //     plus pharmacyCatalog slice preserved for backwards compatibility.
    const MEDICINE_BOWL_ID = 7134;
    const EXTRA_CRAFT_IDS = [MEDICINE_BOWL_ID, 986, 987, 988, 989, 994, 995, 996, 997, 1000];
    const skillById = new Map(skills.map((s) => [s.id, s]));
    const craftReferencedIds = new Set(EXTRA_CRAFT_IDS);
    const produceTools = [];
    for (const it of items) {
      if (it && it.produceTool != null && Number.isFinite(Number(it.produceTool))) {
        const tid = Number(it.id);
        craftReferencedIds.add(tid);
        produceTools.push({
          id: tid,
          lv: Number(it.produceTool),
          n: resolver.itemName(it),
          w: Number(it.weight) || 0,
        });
      }
    }
    produceTools.sort((a, b) => a.lv - b.lv || a.id - b.id);

    const quiverArrowsSet = new Set();
    for (const it of items) {
      if (
        it
        && it.category === "consumable"
        && it.effect?.bundle
        && Number(it.effect.bundle.qty) === 500
      ) {
        const target = itemById.get(Number(it.effect.bundle.itemId));
        if (target && target.category === "ammo") {
          quiverArrowsSet.add(Number(target.id));
          const tKey = String(target.id);
          if (!itemDetails[tKey]) itemDetails[tKey] = {};
          itemDetails[tKey].quiver = Number(it.id);
        }
      }
    }

    const produceRecipes = [];
    const pharmacyRecipes = [];
    for (const r of produce) {
      if (!r || !r.skill || !Number.isInteger(Number(r.item)) || Number(r.item) <= 0) continue;
      const prodId = Number(r.item);
      const prodItem = itemById.get(prodId);
      const skId = String(r.skill);
      const skRec = skillById.get(skId);
      const spArr = Array.isArray(skRec?.sp) ? skRec.sp.map((x) => Math.max(0, Number(x) || 0)) : [];
      const mats = (Array.isArray(r.mats) ? r.mats : [])
        .map((m) => ({
          item: Number(m?.item),
          qty: Math.max(0, Math.floor(Number(m?.qty) || 0)),
        }))
        .filter((m) => Number.isInteger(m.item) && m.item > 0);
      craftReferencedIds.add(prodId);
      for (const m of mats) craftReferencedIds.add(m.item);
      const entry = {
        item: prodId,
        name: prodItem ? resolver.itemName(prodItem) : `#${prodId}`,
        skill: skId,
        skillName: skRec ? resolver.skillName(skRec) : (skillLabels[skId] || skId),
        skillLv: Math.max(1, Math.floor(Number(r.skillLv) || 1)),
        itemLv: Math.max(0, Math.floor(Number(r.itemLv) || 0)),
        sp: spArr,
        weight: Number(prodItem?.weight) || 0,
        category: String(prodItem?.category || "etc"),
        mats,
      };
      produceRecipes.push(entry);
      if (skId === "AM_PHARMACY") {
        pharmacyRecipes.push({
          item: entry.item,
          name: entry.name,
          skillLv: entry.skillLv,
          weight: entry.weight,
          mats: entry.mats,
        });
      }
    }
    produceRecipes.sort((a, b) => a.skill.localeCompare(b.skill) || a.skillLv - b.skillLv || a.name.localeCompare(b.name, "zh-Hant") || a.item - b.item);
    pharmacyRecipes.sort((a, b) => a.skillLv - b.skillLv || a.name.localeCompare(b.name, "zh-Hant") || a.item - b.item);

    const arrowRecipes = [];
    for (const a of arrows) {
      const srcId = Number(a?.source);
      if (!Number.isInteger(srcId) || srcId <= 0 || !Array.isArray(a?.make) || !a.make.length) continue;
      const srcItem = itemById.get(srcId);
      craftReferencedIds.add(srcId);
      const make = [];
      for (const mk of a.make) {
        const aid = Number(mk?.itemId);
        const aq = Math.max(1, Math.floor(Number(mk?.qty) || 0));
        if (!Number.isInteger(aid) || aid <= 0) continue;
        craftReferencedIds.add(aid);
        const ait = itemById.get(aid);
        make.push({
          itemId: aid,
          name: ait ? resolver.itemName(ait) : `#${aid}`,
          qty: aq,
          sell: Number(ait?.sell) || 0,
          noSell: Boolean(ait?.noSell),
          quiverable: quiverArrowsSet.has(aid),
        });
      }
      if (make.length) {
        arrowRecipes.push({
          source: srcId,
          sourceName: srcItem ? resolver.itemName(srcItem) : `#${srcId}`,
          make,
        });
      }
    }
    arrowRecipes.sort((a, b) => a.sourceName.localeCompare(b.sourceName, "zh-Hant") || a.source - b.source);

    const craftItems = {};
    const craftShops = {};
    const townShopsByItem = new Map();
    for (const sh of shops) {
      if (!sh || !sh.town || !Array.isArray(sh.items)) continue;
      const townId = String(sh.town);
      const townName = marketTowns[townId] || townId;
      for (const entry of sh.items) {
        const iid = Number(entry?.itemId);
        const price = Number(entry?.price);
        if (!craftReferencedIds.has(iid) || !Number.isFinite(price)) continue;
        if (!townShopsByItem.has(iid)) townShopsByItem.set(iid, []);
        const list = townShopsByItem.get(iid);
        if (!list.some((x) => x.town === townId && x.shop === sh.id)) {
          list.push({
            town: townId,
            townName,
            shop: String(sh.id),
            name: String(sh.name || sh.id),
            price,
            noDiscount: Boolean(sh.noDiscount),
          });
        }
      }
    }
    for (const iid of craftReferencedIds) {
      const it = itemById.get(iid);
      const key = String(iid);
      craftItems[key] = {
        n: it ? resolver.itemName(it) : `#${iid}`,
        w: Number(it?.weight) || 0,
        buy: Number.isFinite(Number(it?.buy)) ? Number(it.buy) : 0,
        sell: Number.isFinite(Number(it?.sell)) ? Number(it.sell) : 0,
        ...(it?.noSell ? { noSell: 1 } : {}),
        ...(it?.category ? { c: String(it.category) } : {}),
      };
      const isGeneral = universalShopSet.has(iid);
      const tShops = townShopsByItem.get(iid) || [];
      if (isGeneral || tShops.length) {
        craftShops[key] = {
          general: isGeneral,
          generalPrice: isGeneral && Number.isFinite(Number(it?.buy)) ? Number(it.buy) : null,
          townShops: tShops,
        };
      }
    }

    const craftCatalog = {
      toolId: MEDICINE_BOWL_ID,
      produceTools,
      quiverArrows: [...quiverArrowsSet],
      produceRecipes,
      arrowRecipes,
      items: craftItems,
      shops: craftShops,
      towns: marketTowns,
    };
    const pharmacyCatalog = {
      toolId: MEDICINE_BOWL_ID,
      recipes: pharmacyRecipes,
      items: craftItems,
      shops: craftShops,
      towns: marketTowns,
    };

    const worldStages = (Array.isArray(stageDefs) ? stageDefs : []).map(s => ({
      stage: s.stage,
      ep: s.ep || "",
      title: resolver.stageTitle(s.title),
      mapsPattern: s.mapsPattern || "",
      ...(s.mapsFlags ? { mapsFlags: s.mapsFlags } : {}),
    }));
    const worldRegionRules = (Array.isArray(regionRules) ? regionRules : []).map(([rawName, re]) => [
      resolver.regionName(rawName),
      re instanceof RegExp ? re.source : String(re || ""),
      hashMask(`region/${rawName}`),
    ]);
    const hashedMapRegions = {};
    if (defaultSwitches?.mapRegions && typeof defaultSwitches.mapRegions === "object") {
      for (const [k, v] of Object.entries(defaultSwitches.mapRegions)) {
        hashedMapRegions[hashMask(`region/${k}`)] = Boolean(v);
      }
    }
    const worldMeta = {
      stages: worldStages,
      regionRules: worldRegionRules,
      defaultSwitches: defaultSwitches
        ? { stage: defaultSwitches.stage, mapRegionsHashed: hashedMapRegions }
        : null,
    };

    return {
      meta: resolver.stats,
      roCatalog,
      mapDrops,
      monsterLabels,
      monsterMeta,
      monsterDetails,
      skillLabels,
      skillDetails,
      skillTrees,
      jobLabels,
      homunLabels,
      petCatalog,
      itemSupplyMeta,
      pharmacyCatalog,
      craftCatalog,
      worldMeta,
      itemLabels,
      itemDetails,
      logEventLabels: {
        skills: skillLabels,
        statuses: logStatuses,
        buffs: logBuffs,
        items: logItems,
      },
      dropCatalog: {
        v: 1,
        maps: dropCatalogMaps,
        monsters: dropCatalogMonsters,
        items: dropCatalogItems,
      },
      equipReq: {
        jobSets,
        items: equipReqItems,
      },
      toolsCatalog: {
        weapon: toolWeapon,
        steps: toolSteps,
        armor: toolArmor,
        refineTowns: Object.keys(refineServices),
        weaponIds: toolWeaponIds,
        weights: toolWeights,
        metalShop,
        unsellableIds: toolUnsellableIds,
        arrowShops: { general: arrowGeneral, towns: arrowTowns },
      },
      mailItems: {
        noTradeIds: mailNoTradeIds,
        nonStackableIds: mailNonStackableIds,
        categories: mailCategories,
        names: mailNames,
      },
      marketSlots,
      marketTowns,
      marketWeights,
    };
  }

  // v1.25.0 stored slot counts only in the market slice.
  function restoreDropSlots(items, marketSlots) {
    for (const [id, slots] of Object.entries(marketSlots || {})) {
      const row = items?.[id];
      if (Array.isArray(row) && row[4] == null) row[4] = Number(slots) || 0;
    }
  }

  const api = {
    restoreDropSlots,
    hashMask,
    parseRegionRulesFromGameplay,
    parseContentStagesFromGameplay,
    parseWorldSwitchesFromGameplay,
    parseUniversalShopItemIdsFromGameplay,
    regionOfMap,
    parseJsLiteral,
    parsePackAsset,
    parseWatchManifestFromIndex,
    parsePetStatusAndBuffLabels,
    extractAssetFilenamesFromIndex,
    createNameResolver,
    buildAllCatalogs,
  };

  globalThis.CatalogCache = api;
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();


      // [Module 2/2] character-panel-enhancer.js
(function (root) {
  const RETRYABLE_CODES = new Set(["BUSY_CATCHING_UP", "SERVER_BUSY", "RATE_LIMITED", "REVISION_CONFLICT"]);
  const STAT_KEYS = ["str", "agi", "vit", "int", "dex", "luk"];
  const MAX_STAT = 99;

  const STAT_META = {
    str: { label: "STR", color: "#f87171", hint: "物理攻擊力、負重上限" },
    agi: { label: "AGI", color: "#38bdf8", hint: "攻擊速度（ASPD）、迴避（FLEE）" },
    vit: { label: "VIT", color: "#4ade80", hint: "最大 HP、VIT 防禦、HP 回復、補品效果" },
    int: { label: "INT", color: "#a78bfa", hint: "魔法攻擊（MATK）、最大 SP、SP 回復、魔防" },
    dex: { label: "DEX", color: "#fbbf24", hint: "命中（HIT）、武器最低傷害、詠唱速度" },
    luk: { label: "LUK", color: "#f472b6", hint: "暴擊（CRIT）、完全迴避、少量 ATK" },
  };

  const ELEMENT_LABELS = {
    neutral: "無", water: "水", earth: "地", fire: "火", wind: "風",
    poison: "毒", holy: "聖", dark: "暗", shadow: "暗", ghost: "念", undead: "不死",
  };

  const WEAPON_TYPE_LABELS = {
    fist: "空手", dagger: "短劍", "1hSword": "單手劍", "2hSword": "雙手劍",
    "1hSpear": "單手矛", "2hSpear": "雙手矛", "1hAxe": "單手斧", "2hAxe": "雙手斧",
    mace: "鈍器", "2hMace": "雙手鈍器", staff: "杖", "2hStaff": "雙手杖",
    bow: "弓", knuckle: "拳套", instrument: "樂器", whip: "鞭子", book: "書", katar: "拳刃",
    revolver: "左輪手槍", rifle: "來福槍", shotgun: "霰彈槍",
    gatling: "格林機關槍", grenade: "榴彈發射器", huuma: "風魔飛鏢",
  };

  function statRaiseCost(currentVal) {
    const v = Math.max(1, Math.min(MAX_STAT, Math.floor(Number(currentVal) || 1)));
    return Math.floor((v - 1) / 10) + 2;
  }

  function costToReachStat(fromVal, toVal) {
    const a = Math.max(1, Math.min(MAX_STAT, Math.floor(Number(fromVal) || 1)));
    const b = Math.max(a, Math.min(MAX_STAT, Math.floor(Number(toVal) || a)));
    let total = 0;
    for (let v = a; v < b; v += 1) total += statRaiseCost(v);
    return total;
  }

  function maxAffordableStat(currentVal, remainingPoints) {
    let cur = Math.max(1, Math.min(MAX_STAT, Math.floor(Number(currentVal) || 1)));
    let pts = Math.max(0, Math.floor(Number(remainingPoints) || 0));
    while (cur < MAX_STAT) {
      const c = statRaiseCost(cur);
      if (pts < c) break;
      pts -= c;
      cur += 1;
    }
    return cur;
  }

  function applyStatDraft(baseStats, basePoints, draftAdds = {}) {
    const stats = {};
    const added = {};
    let rem = Math.max(0, Math.floor(Number(basePoints) || 0));
    let spent = 0;
    let totalAdded = 0;

    for (const k of STAT_KEYS) {
      let cur = Math.max(1, Math.min(MAX_STAT, Math.floor(Number(baseStats?.[k]) || 1)));
      const want = Math.max(0, Math.floor(Number(draftAdds?.[k]) || 0));
      let did = 0;
      for (let i = 0; i < want && cur < MAX_STAT; i += 1) {
        const c = statRaiseCost(cur);
        if (rem < c) break;
        rem -= c;
        spent += c;
        cur += 1;
        did += 1;
      }
      stats[k] = cur;
      if (did > 0) {
        added[k] = did;
        totalAdded += did;
      }
    }
    return { stats, added, spentPoints: spent, remainingPoints: rem, totalAdded };
  }

  function stepStatDraft(baseStats, basePoints, draftAdds, statKey, delta) {
    if (!STAT_KEYS.includes(statKey)) return { ...(draftAdds || {}) };
    const next = {};
    for (const k of STAT_KEYS) {
      const n = Math.max(0, Math.floor(Number(draftAdds?.[k]) || 0));
      if (n > 0) next[k] = n;
    }
    const baseVal = Math.max(1, Math.min(MAX_STAT, Math.floor(Number(baseStats?.[statKey]) || 1)));
    const curState = applyStatDraft(baseStats, basePoints, next);
    const curAdd = curState.added[statKey] || 0;
    const curVal = curState.stats[statKey];

    if (delta === -Infinity) {
      delete next[statKey];
      return next;
    }
    if (delta === Infinity) {
      const maxVal = maxAffordableStat(curVal, curState.remainingPoints);
      const totalAdd = maxVal - baseVal;
      if (totalAdd > 0) next[statKey] = totalAdd;
      else delete next[statKey];
      return next;
    }
    const d = Math.trunc(Number(delta) || 0);
    if (d < 0) {
      const after = Math.max(0, curAdd + d);
      if (after > 0) next[statKey] = after;
      else delete next[statKey];
      return next;
    }
    if (d > 0) {
      const maxVal = maxAffordableStat(curVal, curState.remainingPoints);
      const target = Math.min(maxVal, curVal + d);
      const totalAdd = target - baseVal;
      if (totalAdd > 0) next[statKey] = totalAdd;
      return next;
    }
    return next;
  }

  function setTargetStatDraft(baseStats, basePoints, draftAdds, statKey, targetVal) {
    if (!STAT_KEYS.includes(statKey)) return { ...(draftAdds || {}) };
    const next = {};
    for (const k of STAT_KEYS) {
      if (k === statKey) continue;
      const n = Math.max(0, Math.floor(Number(draftAdds?.[k]) || 0));
      if (n > 0) next[k] = n;
    }
    const withoutThis = applyStatDraft(baseStats, basePoints, next);
    const baseVal = Math.max(1, Math.min(MAX_STAT, Math.floor(Number(baseStats?.[statKey]) || 1)));
    const clampedTarget = Math.max(baseVal, Math.min(MAX_STAT, Math.floor(Number(targetVal) || baseVal)));
    const maxVal = maxAffordableStat(baseVal, withoutThis.remainingPoints);
    const finalVal = Math.min(clampedTarget, maxVal);
    const add = finalVal - baseVal;
    if (add > 0) next[statKey] = add;
    return next;
  }

  function buildRadarChartModel(baseStats, bonusStats = {}, previewStats = null) {
    const cx = 110;
    const cy = 104;
    const radius = 68;
    const base = {};
    const bonus = {};
    const total = {};
    const previewTotal = {};
    let maxVal = 100;
    let hasPreview = false;

    for (const k of STAT_KEYS) {
      base[k] = Math.max(1, Math.floor(Number(baseStats?.[k]) || 1));
      bonus[k] = Math.floor(Number(bonusStats?.[k]) || 0);
      total[k] = Math.max(1, base[k] + bonus[k]);
      const pv = previewStats ? Math.max(1, Math.floor(Number(previewStats[k]) || base[k])) : base[k];
      if (pv !== base[k]) hasPreview = true;
      previewTotal[k] = Math.max(1, pv + bonus[k]);
      maxVal = Math.max(maxVal, total[k], previewTotal[k]);
    }
    const scaleMax = Math.ceil(maxVal / 10) * 10;

    const pointAt = (axisIdx, ratio) => {
      const angle = (-Math.PI / 2) + (axisIdx * Math.PI * 2) / 6;
      const r = radius * Math.max(0, Math.min(1, ratio));
      return {
        x: Math.round((cx + r * Math.cos(angle)) * 10) / 10,
        y: Math.round((cy + r * Math.sin(angle)) * 10) / 10,
      };
    };

    const polyStr = (values) => STAT_KEYS
      .map((k, idx) => {
        const pt = pointAt(idx, values[k] / scaleMax);
        return `${pt.x},${pt.y}`;
      })
      .join(" ");

    const rings = [0.25, 0.5, 0.75, 1].map((frac) =>
      STAT_KEYS.map((_, idx) => {
        const pt = pointAt(idx, frac);
        return `${pt.x},${pt.y}`;
      }).join(" ")
    );

    const axes = STAT_KEYS.map((k, idx) => {
      const outer = pointAt(idx, 1);
      const labelPt = pointAt(idx, 1.24);
      const bVal = previewStats ? Math.floor(Number(previewStats[k]) || base[k]) : base[k];
      const bon = bonus[k];
      return {
        key: k,
        label: STAT_META[k].label,
        color: STAT_META[k].color,
        x2: outer.x,
        y2: outer.y,
        lx: labelPt.x,
        ly: labelPt.y,
        valueText: bon !== 0 ? `${bVal}${bon > 0 ? `+${bon}` : bon}` : String(bVal),
      };
    });

    return {
      cx,
      cy,
      radius,
      scaleMax,
      rings,
      axes,
      basePolygon: polyStr(base),
      totalPolygon: polyStr(total),
      previewPolygon: hasPreview ? polyStr(previewTotal) : null,
    };
  }

  function formatDurationShort(ms) {
    const sec = Math.max(0, Math.floor(Number(ms) / 1000));
    if (sec >= 3600) return `${Math.floor(sec / 3600)}h${Math.floor((sec % 3600) / 60)}m`;
    if (sec >= 60) return `${Math.floor(sec / 60)}m${sec % 60 > 0 ? `${sec % 60}s` : ""}`;
    return `${sec}s`;
  }

  function summarizeCharacterDetails(snapshot, catalogs = {}) {
    if (!snapshot || !snapshot.character) return null;
    const c = snapshot.character;
    const d = snapshot.derived && typeof snapshot.derived === "object" ? snapshot.derived : {};
    const weights = catalogs?.toolsCatalog?.weights || catalogs?.marketWeights || {};
    const jobLabels = catalogs?.jobLabels || {};
    const buffLabels = catalogs?.logEventLabels?.buffs || {};
    const skillLabels = catalogs?.skillLabels || {};
    const statusLabels = catalogs?.logEventLabels?.statuses || {};

    // Weight calculations (bag + cart)
    let bagWeight = 0;
    for (const st of Array.isArray(snapshot.inventory) ? snapshot.inventory : []) {
      if (!st || !st.itemId || !(Number(st.qty) > 0)) continue;
      const w = Number(weights[String(st.itemId)] ?? 0);
      if (w > 0) bagWeight += w * Math.floor(Number(st.qty));
    }
    const weightMax = Math.max(1, Number(d.weightMax) || 2000);
    const weightPct = Math.round((bagWeight / weightMax) * 1000) / 10;
    const weightState = weightPct >= 90 ? "danger" : weightPct >= 50 ? "warn" : "ok";

    let cartWeight = null;
    if (snapshot.cart && Array.isArray(snapshot.cart.items)) {
      cartWeight = 0;
      for (const st of snapshot.cart.items) {
        if (!st || !st.itemId || !(Number(st.qty) > 0)) continue;
        const w = Number(weights[String(st.itemId)] ?? 0);
        if (w > 0) cartWeight += w * Math.floor(Number(st.qty));
      }
    }

    // Rebirth label
    let rebirthText = "0 轉";
    if (c.rebirth && typeof c.rebirth === "object") {
      const cnt = (Number(c.rebirth.count) || 0) + 1;
      rebirthText = `${cnt} 轉`;
    }

    // HP / SP / EXP
    const maxHp = Math.max(1, Number(d.maxHp) || Number(c.hp) || 1);
    const hp = Math.max(0, Math.min(maxHp, Math.floor(Number(c.hp) ?? maxHp)));
    const maxSp = Math.max(1, Number(d.maxSp) || Number(c.sp) || 1);
    const sp = Math.max(0, Math.min(maxSp, Math.floor(Number(c.sp) ?? maxSp)));

    const baseExp = Math.max(0, Math.floor(Number(c.baseExp) || 0));
    const baseExpNext = Number(snapshot.baseExpNext) > 0 ? Number(snapshot.baseExpNext) : null;
    const baseExpPct = baseExpNext ? Math.min(100, Math.round((baseExp / baseExpNext) * 1000) / 10) : 100;

    const jobExp = Math.max(0, Math.floor(Number(c.jobExp) || 0));
    const jobExpNext = Number(snapshot.jobExpNext) > 0 ? Number(snapshot.jobExpNext) : null;
    const jobExpPct = jobExpNext ? Math.min(100, Math.round((jobExp / jobExpNext) * 1000) / 10) : 100;

    // ATK / Combat details
    const phys = d.physicalBonuses && typeof d.physicalBonuses === "object" ? d.physicalBonuses : {};
    const statusAtk = Math.floor(Number(d.statusAtk) || 0);
    const weaponAtk = Math.floor(Number(d.weaponAtk) || 0);
    const atkBonus = Math.floor(Number(d.atkBonus) || 0);
    const refineAtk = Math.floor(Number(d.refineAtk) || 0);
    const atkRate = Math.floor(Number(phys.atkRate) || 0);
    const equipAtkRaw = weaponAtk + atkBonus + refineAtk;
    const statusAtkShown = atkRate ? Math.floor((statusAtk * (100 + atkRate)) / 100) : statusAtk;
    const equipAtkShown = atkRate ? Math.floor((equipAtkRaw * (100 + atkRate)) / 100) : equipAtkRaw;

    const intervalMs = Math.max(1, Number(d.attackIntervalMs) || 1000);
    const attacksPerSec = Math.round((1000 / intervalMs) * 100) / 100;
    const aspdExact = Number.isFinite(Number(d.aspd)) ? Math.round(Number(d.aspd) * 10) / 10 : 0;

    const hasMag = Array.isArray(snapshot.buffs) && snapshot.buffs.some((b) => b && b.id === "PR_MAGNIFICAT");
    const hpRegen = Math.floor(Number(d.hpRegen) || 0);
    const spRegen = Math.floor(Number(d.spRegen) || 0) * (hasMag ? 2 : 1);

    // Extra bonus pills (from derived.bonuses when present)
    const bonusPills = [];
    const b = d.bonuses && typeof d.bonuses === "object" ? d.bonuses : {};
    if (Number(b.castRate)) bonusPills.push(`詠唱 ${b.castRate > 0 ? "+" : ""}${b.castRate}%`);
    if (Number(b.delayRate)) bonusPills.push(`延遲 ${b.delayRate > 0 ? "+" : ""}${b.delayRate}%`);
    if (Number(b.spCostRate)) bonusPills.push(`SP耗 ${b.spCostRate > 0 ? "+" : ""}${b.spCostRate}%`);
    if (Number(b.critDamageRate)) bonusPills.push(`暴傷 +${b.critDamageRate}%`);
    if (Number(b.rangedAtkRate)) bonusPills.push(`遠距 +${b.rangedAtkRate}%`);
    if (Number(b.matkRate)) bonusPills.push(`MATK ${b.matkRate > 0 ? "+" : ""}${b.matkRate}%`);
    if (Number(d.overrefine) > 0) bonusPills.push(`過精煉 +1~${d.overrefine}`);
    if (Number(phys.masteryAtk) > 0) bonusPills.push(`熟練度 +${phys.masteryAtk}`);
    if (phys.leftMasteryAtk !== undefined && Number(phys.leftMasteryAtk) > 0) bonusPills.push(`左手熟練 +${phys.leftMasteryAtk}`);
    if (Number(phys.weaponResearchDamage) > 0) bonusPills.push(`武器研究 +${phys.weaponResearchDamage}`);
    if (Number(phys.demonbaneAtk) > 0) bonusPills.push(`天使之擊 +${phys.demonbaneAtk}`);
    if (Number(phys.beastbaneAtk) > 0) bonusPills.push(`動物殺手 +${phys.beastbaneAtk}`);
    if (phys.dualWield) bonusPills.push(`雙刀 右${phys.dualWield.rightPercent}%／左${phys.dualWield.leftPercent}%`);
    if (Number(phys.hitRatePercent) > 0) bonusPills.push(`相對命中 +${phys.hitRatePercent}%`);

    // Active buffs & ailments
    const nowSim = Number(snapshot.time) || 0;
    const buffs = (Array.isArray(snapshot.buffs) ? snapshot.buffs : [])
      .filter((bf) => bf && bf.id)
      .map((bf) => {
        const name = buffLabels[bf.id] || skillLabels[bf.id] || bf.id;
        const remMs = Number.isFinite(Number(bf.until)) && Number(bf.until) < 1e14
          ? Math.max(0, Number(bf.until) - nowSim)
          : null;
        return {
          id: bf.id,
          name,
          lv: Number(bf.lv) || 0,
          remText: remMs != null && remMs > 0 ? formatDurationShort(remMs) : "",
        };
      });

    const ailments = (Array.isArray(snapshot.ailments) ? snapshot.ailments : [])
      .filter((al) => al && al.id)
      .map((al) => statusLabels[al.id] || al.id);

    return {
      name: String(c.name || ""),
      jobId: String(c.job || ""),
      jobName: jobLabels[String(c.job || "")] || String(c.job || ""),
      baseLv: Math.floor(Number(c.baseLv) || 1),
      jobLv: Math.floor(Number(c.jobLv) || 1),
      rebirthText,
      zeny: Math.max(0, Math.floor(Number(c.zeny) || 0)),
      statPoints: Math.max(0, Math.floor(Number(c.statPoints) || 0)),
      skillPoints: Math.max(0, Math.floor(Number(c.skillPoints) || 0)),
      hp, maxHp, hpPct: Math.round((hp / maxHp) * 1000) / 10, hpRegen,
      sp, maxSp, spPct: Math.round((sp / maxSp) * 1000) / 10, spRegen,
      baseExp, baseExpNext, baseExpPct,
      jobExp, jobExpNext, jobExpPct,
      bagWeight, weightMax, weightPct, weightState,
      weightRemain: Math.max(0, weightMax - bagWeight),
      cartWeight,
      atkDisplay: `${statusAtkShown} + ${equipAtkShown}`,
      atkBreakdown: `素質 ${statusAtk} · 武器 ${weaponAtk}${atkBonus ? ` · 裝卡 ${atkBonus > 0 ? "+" : ""}${atkBonus}` : ""}${refineAtk ? ` · 精煉 +${refineAtk}` : ""}${atkRate ? ` · 倍率 ${atkRate > 0 ? "+" : ""}${atkRate}%` : ""}`,
      matkDisplay: `${Math.floor(Number(d.matkMin) || 0)} ~ ${Math.floor(Number(d.matkMax) || 0)}`,
      defDisplay: `${Math.floor(Number(d.hardDefShown ?? d.hardDef) || 0)} + ${Math.floor(Number(d.vitDefShown ?? Math.floor((Number(d.vitDef) || 0) / 2)) || 0)}`,
      defActual: Math.floor(Number(d.hardDef) || 0),
      mdefDisplay: `${Math.floor(Number(d.hardMdef) || 0)} + ${Math.floor(Number(d.softMdef) || 0)}`,
      hit: Math.floor(Number(d.hit) || 0),
      flee: Math.floor(Number(d.flee) || 0),
      perfectDodge: Math.round((Number(d.perfectDodge) || 0) * 10) / 10,
      crit: Math.floor(Number(d.crit) || 0),
      aspdExact,
      attacksPerSec,
      intervalSec: (intervalMs / 1000).toFixed(2),
      weaponTypeLabel: WEAPON_TYPE_LABELS[d.weaponType] || String(d.weaponType || "空手"),
      attackElementLabel: ELEMENT_LABELS[d.attackElement] || String(d.attackElement || "無"),
      defElementLabel: ELEMENT_LABELS[d.defElement] || String(d.defElement || "無"),
      attackRange: d.attackRange != null ? Number(d.attackRange) : null,
      moveSpeedMs: Number(d.moveSpeedMs) || 150,
      gymPass: Math.floor(Number(c.gymPass) || 0),
      activeComboCount: Array.isArray(d.activeItemCombos) ? d.activeItemCombos.length : 0,
      rates: snapshot.rates || null,
      pet: snapshot.pet || null,
      bonusPills,
      buffs,
      ailments,
    };
  }

  const exported = {
    STAT_KEYS,
    STAT_META,
    MAX_STAT,
    statRaiseCost,
    costToReachStat,
    maxAffordableStat,
    applyStatDraft,
    stepStatDraft,
    setTargetStatDraft,
    buildRadarChartModel,
    summarizeCharacterDetails,
  };

  root.PQCharacterPanelEnhancer = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }

  if (typeof document === "undefined" || typeof window === "undefined" || !root.chrome?.runtime?.getURL) {
    return;
  }
  if (!/^https:\/\/playpq\.com$/i.test(window.location.origin)) {
    return;
  }

  let catalogsCache = null;
  let catalogLoading = null;
  let liveSnapshot = null;
  let liveCharId = null;
  const charIdByName = new Map();
  let snapshotFetchInflight = null;
  let enhancing = false;
  let committing = false;
  let scheduleTimer = 0;
  let observedGrid = null;
  let gridResizeObserver = null;
  let draftCharKey = "";
  let statDraftAdds = {};
  let confirmArmed = false;
  let statusNotice = null; // { tone, text }

  async function ensureCatalogs() {
    if (catalogsCache) return true;
    if (catalogLoading) return catalogLoading;
    catalogLoading = (async () => {
      try {
        const res = await chrome.runtime.sendMessage({
          type: "ro-vault:get-catalogs",
          keys: ["jobLabels", "skillLabels", "logEventLabels", "toolsCatalog", "marketWeights"],
        });
        if (res?.ok && res.catalogs) catalogsCache = res.catalogs;
      } catch {}
      return Boolean(catalogsCache);
    })().finally(() => {
      catalogLoading = null;
    });
    return catalogLoading;
  }

  function detectCurrentCharName() {
    const classicName = [...document.querySelectorAll(".xp-title .caption")]
      .map((caption) => {
        const t = caption.textContent.trim();
        return t.match(/^.+? - \[([^\]]+)\]\s+.+?\s+Lv\.\d+\s*\/\s*Job\s+\d+$/)?.[1]
          || t.match(/^P文字冒險Q - \[([^\]]+)\]/)?.[1];
      })
      .find(Boolean);
    if (classicName) return classicName;
    const nameNode = document.querySelector(
      '.ui2-avatar + div > b:first-child, .ui2-mstatus button[aria-label="打開完整狀態"] > b:first-child, b[class*="text-[var(--ink-name"]'
    );
    if (nameNode) {
      const modern = [...nameNode.childNodes]
        .filter((node) => node.nodeType === 3)
        .map((node) => node.textContent)
        .join("")
        .trim();
      if (modern) return modern;
    }
    return document.querySelector(".cz-brand-sub")?.textContent?.trim() || "";
  }

  async function resolveActiveCharId() {
    const curName = detectCurrentCharName() || String(liveSnapshot?.character?.name || "").trim();
    if (liveCharId && (!curName || !liveSnapshot?.character?.name || liveSnapshot.character.name === curName)) {
      return String(liveCharId);
    }
    if (curName && charIdByName.has(curName)) {
      liveCharId = String(charIdByName.get(curName));
      return liveCharId;
    }
    const res = await fetch("/api/characters", { credentials: "same-origin", signal: AbortSignal.timeout(8000) });
    if (!res.ok) return liveCharId ? String(liveCharId) : null;
    const data = await res.json();
    const chars = Array.isArray(data?.characters) ? data.characters : [];
    for (const ch of chars) {
      if (ch && ch.id != null && ch.name) charIdByName.set(String(ch.name), String(ch.id));
    }
    const hit = (curName && chars.find((c) => c && c.name === curName)) || chars[0];
    if (hit && hit.id != null) {
      liveCharId = String(hit.id);
      return liveCharId;
    }
    return liveCharId ? String(liveCharId) : null;
  }

  async function fetchFreshSnapshot(charId) {
    const res = await fetch(`/api/characters/${encodeURIComponent(charId)}?deferCatchup=1`, {
      credentials: "same-origin",
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) throw new Error(`無法讀取角色資料（HTTP ${res.status}）`);
    const data = await res.json();
    const snap = data?.view?.snapshot || data?.snapshot || null;
    if (!snap?.character) throw new Error("伺服器未回傳角色快照");
    liveSnapshot = snap;
    liveCharId = String(charId);
    return snap;
  }

  async function ensureFallbackSnapshot() {
    if ((liveSnapshot?.character && liveCharId) || snapshotFetchInflight) return;
    snapshotFetchInflight = (async () => {
      try {
        const cid = await resolveActiveCharId();
        if (!cid) return;
        await fetchFreshSnapshot(cid);
        scheduleEnhance();
      } catch {}
    })().finally(() => {
      snapshotFetchInflight = null;
    });
  }

  async function sendCharacterCommand(charId, command) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        const commandId = globalThis.crypto?.randomUUID
          ? globalThis.crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
        const res = await fetch(`/api/characters/${encodeURIComponent(charId)}/commands`, {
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
        const text = await res.text();
        let body = {};
        try { body = text ? JSON.parse(text) : {}; } catch {}
        if (res.ok) {
          const view = body?.view && typeof body.view === "object" ? body.view : null;
          const snapshot = (view?.snapshot && typeof view.snapshot === "object")
            ? view.snapshot
            : (body?.snapshot && typeof body.snapshot === "object" ? body.snapshot : null);
          if (snapshot?.character) {
            liveSnapshot = snapshot;
            liveCharId = String(charId);
          }
          if (view?.snapshot || snapshot) {
            try {
              window.postMessage({
                source: "ro-vault-cmd-view",
                characterId: String(charId),
                view: view?.snapshot ? view : { snapshot },
              }, window.location.origin);
            } catch {}
          }
          return { ok: true, snapshot, view };
        }
        const code = body?.error?.code || `HTTP_${res.status}`;
        const message = body?.error?.message || `HTTP ${res.status}`;
        if (attempt + 1 < 4 && (RETRYABLE_CODES.has(code) || [429, 502, 503, 504].includes(res.status))) {
          await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
          continue;
        }
        return { ok: false, error: message };
      } catch (err) {
        if (attempt + 1 < 4) {
          await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
          continue;
        }
        return { ok: false, error: err?.message || String(err) };
      }
    }
    return { ok: false, error: "伺服器忙碌，重試後仍未成功" };
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || msg.source !== "ro-vault-log-stream") return;
    if (msg.type === "characters" && Array.isArray(msg.characters)) {
      for (const ch of msg.characters) {
        if (ch && ch.id != null && ch.name) charIdByName.set(String(ch.name), String(ch.id));
      }
      return;
    }
    if (msg.type === "snapshot" && msg.snapshot && typeof msg.snapshot === "object") {
      const ch = msg.snapshot.character;
      const incomingId = msg.characterId ?? ch?.id ?? null;
      const nextId = incomingId != null ? String(incomingId) : liveCharId;
      if (nextId && ch?.name) charIdByName.set(String(ch.name), nextId);
      const charChanged = liveCharId && nextId && String(liveCharId) !== String(nextId);
      if (msg.snapshot.character && typeof msg.snapshot.character === "object") {
        liveSnapshot = msg.snapshot;
      } else if (liveSnapshot) {
        liveSnapshot = { ...liveSnapshot, ...msg.snapshot };
      }
      if (nextId) liveCharId = nextId;
      if (charChanged) {
        statDraftAdds = {};
        confirmArmed = false;
        statusNotice = null;
      }
      if (findCharacterContainer()) scheduleEnhance();
    }
  });

  try {
    window.postMessage({ source: "ro-vault-ctx-req", type: "sync" }, window.location.origin);
  } catch {}

  const HIDE_GROUP_LEGENDS = new Set(["基本屬性", "能力值", "詳細能力值", "職業與經驗"]);

  function findCharacterContainer() {
    const strBtn = document.querySelector('button[aria-label="STR +1"]');
    let group = strBtn ? strBtn.closest(".xp-group") : null;
    if (!group) {
      for (const g of document.querySelectorAll(".xp-group")) {
        if (g.dataset.pqChar) continue;
        const leg = g.querySelector(":scope > .legend")?.textContent?.trim() || "";
        if (leg === "裝備欄" || leg === "基本屬性" || leg === "詳細能力值") {
          group = g;
          break;
        }
      }
    }
    const grid = group?.parentElement;
    if (!group || !grid || !grid.classList.contains("grid")) return null;

    // Collect sibling groups to classify Equipment, Appearance, and redundant native panels
    const groups = [...grid.querySelectorAll(":scope > .xp-group:not([data-pq-char])")];
    let equipGroup = null;
    let lookGroup = null;
    const hideGroups = [];
    const extraLeftGroups = [];

    for (const g of groups) {
      const leg = g.querySelector(":scope > .legend")?.textContent?.trim() || "";
      if (leg === "裝備欄" || leg === "裝備") {
        equipGroup = g;
      } else if (leg === "形象") {
        lookGroup = g;
      } else if (HIDE_GROUP_LEGENDS.has(leg)) {
        hideGroups.push(g);
      } else {
        extraLeftGroups.push(g);
      }
    }

    // Detect UI2 SectionNav for Character page (裝備與屬性 / 詳細能力值 / 形象)
    let sectionNav = null;
    let statsTabBtn = null;
    let lookTabBtn = null;
    const nav = grid.closest(".flex")?.querySelector(':scope > nav[aria-label="設定分類"]')
      || document.querySelector('nav[aria-label="設定分類"]');
    if (nav) {
      const navBtns = [...nav.querySelectorAll("button")];
      const hasEquipTab = navBtns.some((b) => b.textContent.trim().startsWith("裝備與屬性"));
      const statsBtn = navBtns.find((b) => b.textContent.trim().startsWith("詳細能力值"));
      const lookBtn = navBtns.find((b) => b.textContent.trim().startsWith("形象"));
      if (hasEquipTab && statsBtn && lookBtn) {
        sectionNav = nav;
        statsTabBtn = statsBtn;
        lookTabBtn = lookBtn;
      }
    }

    // Extract Guild name from native StatusWindow before hiding it
    let guildName = "";
    const statusBox = strBtn ? strBtn.closest(".xp-sunken") : null;
    if (statusBox) {
      for (const row of statusBox.querySelectorAll("div")) {
        const spans = row.querySelectorAll(":scope > span");
        if (spans.length === 2 && spans[0].textContent.trim() === "Guild") {
          const val = spans[1].textContent.trim();
          if (val && val !== "—") guildName = val;
          break;
        }
      }
    }

    return {
      grid,
      primaryGroup: equipGroup || group,
      equipGroup,
      lookGroup,
      hideGroups,
      extraLeftGroups,
      statusBox,
      sectionNav,
      statsTabBtn,
      lookTabBtn,
      guildName,
      isEquipWindow: Boolean(equipGroup),
    };
  }

  function applyCharacterDomMerge(info) {
    const { grid, equipGroup, lookGroup, hideGroups, extraLeftGroups, statusBox, statsTabBtn } = info;
    grid.classList.add("pq-char-grid");

    // 1. Hide redundant native panels (屬性數值 / 基本屬性 / 詳細能力值 / 職業與經驗) via CSS only (React-safe)
    for (const g of hideGroups) {
      g.classList.add("pq-char-hide-native");
    }
    if (statsTabBtn) {
      statsTabBtn.classList.add("pq-char-hide-native");
    }
    if (equipGroup && statusBox && equipGroup.contains(statusBox)) {
      statusBox.classList.add("pq-char-hide-native");
      const growthBar = equipGroup.querySelector('[aria-label="屬性點預覽"]');
      if (growthBar) growthBar.classList.add("pq-char-hide-native");
      for (const p of equipGroup.querySelectorAll("p")) {
        if (p.textContent.includes("屬性的 ▲")) p.classList.add("pq-char-hide-native");
      }
    }

    // 2. Mark Equipment & Appearance groups for unified Left Column placement
    if (equipGroup) {
      equipGroup.classList.add("pq-char-primary-equip");
      equipGroup.classList.toggle("pq-char-has-merged-look", Boolean(lookGroup));
    }
    if (lookGroup) {
      lookGroup.classList.add("pq-char-look-group");
    }
    for (const g of extraLeftGroups) {
      g.classList.add("pq-char-left-extra");
    }
  }

  async function runLookToggleCommand(command, label) {
    try {
      const charId = await resolveActiveCharId();
      if (!charId) return;
      const res = await sendCharacterCommand(charId, command);
      if (!res.ok) {
        statusNotice = { tone: "error", text: `${label}失敗：${res.error || "未知錯誤"}` };
      } else {
        if (!res.snapshot?.character) {
          try { await fetchFreshSnapshot(charId); } catch {}
        }
        statusNotice = { tone: "ok", text: `✓ 已更新「${label}」` };
      }
      void enhanceCharacterPage(true);
    } catch {}
  }

  function renderInlineLookMerge(info) {
    const { equipGroup, lookGroup, lookTabBtn } = info;
    if (!equipGroup) return;
    let box = equipGroup.querySelector(':scope > .pq-char-inline-look[data-pq-char="look"]');
    // If native AppearanceEditor (<Group title="形象">) is already mounted right in this grid (Classic),
    // merge via CSS instead of duplicating controls.
    if (lookGroup || !liveSnapshot?.character) {
      if (box) box.remove();
      return;
    }

    if (!box) {
      box = document.createElement("div");
      box.className = "xp-sunken pq-char-inline-look";
      box.dataset.pqChar = "look";
      equipGroup.append(box);
    }

    const s = liveSnapshot;
    const c = s.character;
    const app = s.appearance || { sex: "m", hair: 1, hairColor: 0 };
    const sig = JSON.stringify([
      app.sex, app.hair, app.hairColor, Boolean(s.appearanceLocked),
      Boolean(s.showLevel), Boolean(s.hideCostume), Boolean(s.gmHideCostume),
      Boolean(s.hideFalcon), Boolean(c.riding), Boolean(c.falcon), Boolean(lookTabBtn),
    ]);
    if (box.dataset.pqLookSig === sig && box.firstElementChild) return;
    box.dataset.pqLookSig = sig;
    box.replaceChildren();

    const head = document.createElement("div");
    head.className = "pq-char-look-head";
    const title = document.createElement("strong");
    title.textContent = "形象與顯示設定";
    const meta = document.createElement("span");
    meta.className = "pq-char-look-meta";
    meta.textContent = `${app.sex === "f" ? "女" : "男"} · 髮型 ${app.hair} · 髮色 ${(Number(app.hairColor) || 0) + 1}`;
    head.append(title, meta);
    if (lookTabBtn) {
      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "xp-btn small pq-char-look-more";
      moreBtn.textContent = "髮型券・稱號・改名 →";
      moreBtn.addEventListener("click", () => lookTabBtn.click());
      head.append(moreBtn);
    }
    box.append(head);

    const checks = document.createElement("div");
    checks.className = "pq-char-look-checks";
    const addCheck = (checked, disabled, text, onChange) => {
      const lbl = document.createElement("label");
      lbl.className = `pq-char-look-check${disabled ? " is-disabled" : ""}`;
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = checked;
      cb.disabled = disabled;
      cb.addEventListener("change", () => onChange(cb.checked));
      lbl.append(cb, document.createTextNode(text));
      checks.append(lbl);
    };

    addCheck(s.showLevel === true, false, "查看形象時顯示等級", (v) => {
      void runLookToggleCommand({ type: "setShowLevel", show: v }, "顯示等級");
    });
    addCheck(s.hideCostume === true, s.gmHideCostume === true, "對外隱藏時裝", (v) => {
      void runLookToggleCommand({ type: "setHideCostume", hide: v }, "隱藏時裝");
    });
    if (c.falcon || s.hideFalcon) {
      addCheck(s.hideFalcon === true, false, "形象不顯示獵鷹", (v) => {
        void runLookToggleCommand({ type: "setHideFalcon", hide: v }, "隱藏獵鷹");
      });
    }
    box.append(checks);

    if (c.riding || c.falcon) {
      const mountRow = document.createElement("div");
      mountRow.className = "pq-char-look-mounts";
      if (c.riding) {
        const sp = document.createElement("span");
        sp.className = "pq-char-chip is-buff";
        sp.textContent = "大嘴鳥：騎乘中";
        mountRow.append(sp);
      }
      if (c.falcon) {
        const sp = document.createElement("span");
        sp.className = "pq-char-chip is-buff";
        sp.textContent = "獵鷹：攜帶中";
        mountRow.append(sp);
      }
      box.append(mountRow);
    }
  }

  function svgEl(tag, attrs = {}) {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  }

  function buildRadarSvgElement(model) {
    const svg = svgEl("svg", {
      viewBox: "0 0 220 208",
      class: "pq-char-radar-svg",
      role: "img",
      "aria-label": "六維屬性雷達圖",
    });

    for (const ringPts of model.rings) {
      svg.append(svgEl("polygon", { points: ringPts, class: "pq-radar-ring" }));
    }
    for (const ax of model.axes) {
      svg.append(svgEl("line", { x1: model.cx, y1: model.cy, x2: ax.x2, y2: ax.y2, class: "pq-radar-axis" }));
    }

    svg.append(svgEl("polygon", { points: model.totalPolygon, class: "pq-radar-poly-total" }));
    svg.append(svgEl("polygon", { points: model.basePolygon, class: "pq-radar-poly-base" }));
    if (model.previewPolygon) {
      svg.append(svgEl("polygon", { points: model.previewPolygon, class: "pq-radar-poly-preview" }));
    }

    for (const ax of model.axes) {
      const g = svgEl("g");
      const nameTxt = svgEl("text", {
        x: ax.lx,
        y: ax.ly - 4,
        "text-anchor": "middle",
        class: "pq-radar-lbl-name",
      });
      nameTxt.textContent = ax.label;
      const valTxt = svgEl("text", {
        x: ax.lx,
        y: ax.ly + 8,
        "text-anchor": "middle",
        class: "pq-radar-lbl-val",
      });
      valTxt.textContent = ax.valueText;
      g.append(nameTxt, valTxt);
      svg.append(g);
    }

    return svg;
  }

  function buildProgressBar(label, valueText, pct, tone = "blue", subText = "") {
    const wrap = document.createElement("div");
    wrap.className = "pq-char-bar-item";
    const head = document.createElement("div");
    head.className = "pq-char-bar-head";
    const lbl = document.createElement("span");
    lbl.className = "pq-char-bar-lbl";
    lbl.textContent = label;
    const val = document.createElement("span");
    val.className = "pq-char-bar-val";
    val.textContent = valueText;
    head.append(lbl, val);

    const track = document.createElement("div");
    track.className = "pq-char-bar-track";
    const fill = document.createElement("div");
    fill.className = `pq-char-bar-fill is-${tone}`;
    fill.style.width = `${Math.max(0, Math.min(100, Number(pct) || 0))}%`;
    track.append(fill);

    wrap.append(head, track);
    if (subText) {
      const sub = document.createElement("div");
      sub.className = "pq-char-bar-sub";
      sub.textContent = subText;
      wrap.append(sub);
    }
    return wrap;
  }

  async function commitStatDraft() {
    if (committing || !liveSnapshot?.character) return;
    const baseStats = liveSnapshot.character.stats || {};
    const basePoints = liveSnapshot.character.statPoints || 0;
    const applied = applyStatDraft(baseStats, basePoints, statDraftAdds);
    if (applied.totalAdded <= 0) return;

    if (!confirmArmed) {
      confirmArmed = true;
      statusNotice = {
        tone: "warn",
        text: `請再次點擊「確認分配」送出（消耗 ${applied.spentPoints} 點，分配後須重置師才能重配）`,
      };
      void enhanceCharacterPage(true);
      return;
    }

    committing = true;
    confirmArmed = false;
    statusNotice = { tone: "busy", text: `正在分配 ${applied.totalAdded} 點素質…` };
    await enhanceCharacterPage(true);

    try {
      const charId = await resolveActiveCharId();
      if (!charId) throw new Error("無法確認目前角色 ID");
      const freshSnap = await fetchFreshSnapshot(charId);
      const freshApplied = applyStatDraft(freshSnap.character.stats, freshSnap.character.statPoints, statDraftAdds);
      if (freshApplied.totalAdded <= 0) {
        statDraftAdds = {};
        statusNotice = { tone: "error", text: "目前剩餘屬性點不足，已取消預覽" };
        return;
      }

      const res = await sendCharacterCommand(charId, { type: "allocateStats", stats: freshApplied.added });
      if (!res.ok) throw new Error(res.error || "分配失敗");
      if (!res.snapshot?.character) {
        try { await fetchFreshSnapshot(charId); } catch {}
      }

      statDraftAdds = {};
      const parts = STAT_KEYS
        .filter((k) => freshApplied.added[k] > 0)
        .map((k) => `${STAT_META[k].label} +${freshApplied.added[k]}`);
      statusNotice = {
        tone: "ok",
        text: `✓ 已分配 ${parts.join("、")}（消耗 ${freshApplied.spentPoints} 點）`,
      };
    } catch (err) {
      statusNotice = { tone: "error", text: `分配失敗：${err?.message || String(err)}` };
    } finally {
      committing = false;
      await enhanceCharacterPage(true);
    }
  }

  function syncGridWidthClass(grid) {
    if (!grid || !grid.isConnected) return;
    const w = grid.clientWidth || grid.getBoundingClientRect?.().width || 0;
    grid.classList.toggle("is-wide", w >= 960);
  }

  function observeGridWidth(grid) {
    syncGridWidthClass(grid);
    if (observedGrid === grid) return;
    if (gridResizeObserver) {
      try { gridResizeObserver.disconnect(); } catch {}
      gridResizeObserver = null;
    }
    observedGrid = grid;
    if (typeof ResizeObserver === "function") {
      gridResizeObserver = new ResizeObserver(() => syncGridWidthClass(grid));
      gridResizeObserver.observe(grid);
    }
  }

  function renderCharacterDashboard(info) {
    const { grid, primaryGroup, equipGroup, lookGroup, guildName } = info;
    applyCharacterDomMerge(info);
    observeGridWidth(grid);
    renderInlineLookMerge(info);

    let panel = grid.querySelector(':scope > .pq-char-panel[data-pq-char="panel"]');
    if (!panel) {
      panel = document.createElement("div");
      panel.className = "xp-group pq-char-panel";
      panel.dataset.pqChar = "panel";
      const anchor = equipGroup || primaryGroup;
      anchor.insertAdjacentElement("afterend", panel);
    }
    grid.classList.toggle("pq-char-only-dashboard", !equipGroup && !lookGroup);

    if (!liveSnapshot?.character) {
      const waitSig = "loading";
      if (panel.dataset.pqCharSig === waitSig) return;
      panel.dataset.pqCharSig = waitSig;
      panel.replaceChildren();
      const leg = document.createElement("span");
      leg.className = "legend";
      leg.textContent = "角色儀表板・六維圖・快速配點";
      const muted = document.createElement("div");
      muted.className = "pq-char-muted";
      muted.textContent = "讀取角色詳細資料中…";
      panel.append(leg, muted);
      return;
    }

    const c = liveSnapshot.character;
    const d = liveSnapshot.derived || {};
    const curKey = `${liveCharId || ""}:${c.name || ""}:${c.job || ""}`;
    if (draftCharKey !== curKey) {
      draftCharKey = curKey;
      statDraftAdds = {};
      confirmArmed = false;
      statusNotice = null;
    }

    const applied = applyStatDraft(c.stats || {}, c.statPoints || 0, statDraftAdds);
    const details = summarizeCharacterDetails(liveSnapshot, catalogsCache || {});
    const radarModel = buildRadarChartModel(c.stats || {}, d.bonus || {}, applied.totalAdded > 0 ? applied.stats : null);

    const sig = JSON.stringify([
      curKey,
      c.baseLv, c.jobLv, c.baseExp, c.jobExp, c.hp, c.sp, c.zeny, c.statPoints, c.skillPoints,
      c.stats, d.bonus, d.maxHp, d.maxSp, d.statusAtk, d.weaponAtk, d.atkBonus, d.refineAtk,
      d.matkMin, d.matkMax, d.hardDef, d.hardDefShown, d.vitDef, d.hardMdef, d.softMdef,
      d.hit, d.flee, d.perfectDodge, d.crit, d.aspd, d.attackIntervalMs, d.weightMax,
      details?.bagWeight, details?.cartWeight, details?.buffs?.length, details?.ailments?.length,
      applied.added, confirmArmed, committing, statusNotice,
    ]);
    if (panel.dataset.pqCharSig === sig && panel.firstElementChild) return;
    panel.dataset.pqCharSig = sig;
    panel.replaceChildren();

    // Legend header
    const legend = document.createElement("span");
    legend.className = "legend pq-char-legend";
    const legTitle = document.createElement("span");
    legTitle.textContent = "角色儀表板・六維圖・快速配點";
    const legMeta = document.createElement("span");
    legMeta.className = "pq-char-legend-meta";
    legMeta.textContent = `${details.jobName} · ${details.rebirthText} · Lv.${details.baseLv}/${details.jobLv} · ${details.zeny.toLocaleString()} Z`;
    legend.append(legTitle, legMeta);
    panel.append(legend);

    const body = document.createElement("div");
    body.className = "pq-char-body";

    // ── Section 1: 6-Stat Radar Chart + Core Vital/EXP/Weight Bars ─────────
    const topGrid = document.createElement("div");
    topGrid.className = "pq-char-top-grid";

    const radarBox = document.createElement("div");
    radarBox.className = "xp-sunken pq-char-radar-box";
    radarBox.append(buildRadarSvgElement(radarModel));
    const radarLegend = document.createElement("div");
    radarLegend.className = "pq-char-radar-legend";
    radarLegend.innerHTML =
      '<span class="pq-rl-item"><i class="pq-rl-dot is-base"></i>基礎</span>'
      + '<span class="pq-rl-item"><i class="pq-rl-dot is-total"></i>含加成</span>'
      + (radarModel.previewPolygon ? '<span class="pq-rl-item"><i class="pq-rl-dot is-preview"></i>預覽</span>' : "");
    radarBox.append(radarLegend);

    const vitalsBox = document.createElement("div");
    vitalsBox.className = "xp-sunken pq-char-vitals-box";
    vitalsBox.append(
      buildProgressBar(
        "HP",
        `${details.hp.toLocaleString()} / ${details.maxHp.toLocaleString()} (${details.hpPct}%)`,
        details.hpPct,
        "hp",
        `自然回復 ${details.hpRegen} / 6s（坐 3s）`
      ),
      buildProgressBar(
        "SP",
        `${details.sp.toLocaleString()} / ${details.maxSp.toLocaleString()} (${details.spPct}%)`,
        details.spPct,
        "sp",
        `自然回復 ${details.spRegen} / 8s（坐 4s）`
      ),
      buildProgressBar(
        "負重",
        `${details.bagWeight.toLocaleString()} / ${details.weightMax.toLocaleString()} (${details.weightPct}%)`,
        details.weightPct,
        details.weightState === "danger" ? "danger" : details.weightState === "warn" ? "warn" : "weight",
        details.weightState === "danger"
          ? "⚠ ≥90% 無法攻擊與回血"
          : details.weightState === "warn"
            ? `⚠ ≥50% 停止自然回復 · 餘 ${details.weightRemain.toLocaleString()}`
            : `可再攜帶 ${details.weightRemain.toLocaleString()} 重${details.cartWeight != null ? ` · 手推車 ${details.cartWeight.toLocaleString()}/8,000` : ""}`
      ),
      buildProgressBar(
        `Base Lv.${details.baseLv}`,
        details.baseExpNext ? `${details.baseExpPct}%` : "MAX",
        details.baseExpPct,
        "exp",
        details.baseExpNext
          ? `${details.baseExp.toLocaleString()} / ${details.baseExpNext.toLocaleString()}（差 ${(details.baseExpNext - details.baseExp).toLocaleString()}）`
          : "已達 Base 上限"
      ),
      buildProgressBar(
        `Job Lv.${details.jobLv}`,
        details.jobExpNext ? `${details.jobExpPct}%` : "MAX",
        details.jobExpPct,
        "job",
        details.jobExpNext
          ? `${details.jobExp.toLocaleString()} / ${details.jobExpNext.toLocaleString()}（差 ${(details.jobExpNext - details.jobExp).toLocaleString()}）`
          : "已達 Job 上限"
      )
    );

    topGrid.append(radarBox, vitalsBox);
    body.append(topGrid);

    // ── Section 2: Quick Batch Stat Point Allocator ────────────────────────
    const allocBox = document.createElement("div");
    allocBox.className = "xp-sunken pq-char-alloc-box";

    const allocHead = document.createElement("div");
    allocHead.className = "pq-char-alloc-head";
    const allocTitle = document.createElement("strong");
    allocTitle.textContent = "快速點數設定";
    const ptsBadge = document.createElement("span");
    ptsBadge.className = `pq-char-pts-pill${applied.remainingPoints > 0 ? " has-pts" : ""}`;
    ptsBadge.textContent = applied.spentPoints > 0
      ? `剩餘 ${applied.remainingPoints} 點（預覽用 ${applied.spentPoints}）`
      : `剩餘屬性點：${applied.remainingPoints}`;
    allocHead.append(allocTitle, ptsBadge);
    allocBox.append(allocHead);

    const rowsWrap = document.createElement("div");
    rowsWrap.className = "pq-char-stat-rows";

    const updateDraft = (nextDraft) => {
      statDraftAdds = nextDraft;
      confirmArmed = false;
      statusNotice = null;
      void enhanceCharacterPage(true);
    };

    for (const k of STAT_KEYS) {
      const meta = STAT_META[k];
      const baseVal = Math.max(1, Math.min(MAX_STAT, Math.floor(Number(c.stats?.[k]) || 1)));
      const curVal = applied.stats[k];
      const addVal = applied.added[k] || 0;
      const bonusVal = Math.floor(Number(d.bonus?.[k]) || 0);
      const nextCost = curVal < MAX_STAT ? statRaiseCost(curVal) : 0;
      const canAdd = curVal < MAX_STAT && applied.remainingPoints >= nextCost;
      const canSub = addVal > 0;

      const row = document.createElement("div");
      row.className = `pq-char-stat-row${addVal > 0 ? " is-changed" : ""}`;
      row.title = meta.hint;
      row.dataset.statKey = k;

      const nameEl = document.createElement("span");
      nameEl.className = "pq-char-stat-name";
      nameEl.textContent = meta.label;

      const valWrap = document.createElement("div");
      valWrap.className = "pq-char-stat-val-wrap";
      const targetInput = document.createElement("input");
      targetInput.type = "number";
      targetInput.min = String(baseVal);
      targetInput.max = String(MAX_STAT);
      targetInput.className = "xp-input pq-char-stat-input";
      targetInput.value = String(curVal);
      targetInput.disabled = committing || (baseVal >= MAX_STAT && addVal === 0);
      targetInput.setAttribute("aria-label", `${meta.label} 目標點數`);
      targetInput.addEventListener("change", () => {
        const next = setTargetStatDraft(c.stats || {}, c.statPoints || 0, statDraftAdds, k, Number(targetInput.value));
        updateDraft(next);
      });
      valWrap.append(targetInput);

      if (bonusVal !== 0) {
        const bonEl = document.createElement("span");
        bonEl.className = `pq-char-stat-bonus ${bonusVal > 0 ? "is-pos" : "is-neg"}`;
        bonEl.textContent = `${bonusVal > 0 ? "+" : ""}${bonusVal}`;
        valWrap.append(bonEl);
      }
      if (addVal > 0) {
        const addTag = document.createElement("span");
        addTag.className = "pq-char-stat-add";
        addTag.textContent = `(+${addVal})`;
        valWrap.append(addTag);
      }

      const btns = document.createElement("div");
      btns.className = "pq-char-stat-btns";
      const mkBtn = (text, disabled, onClick, extraCls = "") => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `xp-btn small pq-char-qbtn${extraCls ? ` ${extraCls}` : ""}`;
        b.textContent = text;
        b.disabled = committing || disabled;
        b.addEventListener("click", onClick);
        return b;
      };
      btns.append(
        mkBtn("−10", !canSub, () => updateDraft(stepStatDraft(c.stats || {}, c.statPoints || 0, statDraftAdds, k, -10))),
        mkBtn("−1", !canSub, () => updateDraft(stepStatDraft(c.stats || {}, c.statPoints || 0, statDraftAdds, k, -1))),
        mkBtn("+1", !canAdd, () => updateDraft(stepStatDraft(c.stats || {}, c.statPoints || 0, statDraftAdds, k, 1))),
        mkBtn("+10", !canAdd, () => updateDraft(stepStatDraft(c.stats || {}, c.statPoints || 0, statDraftAdds, k, 10))),
        mkBtn("滿", !canAdd, () => updateDraft(stepStatDraft(c.stats || {}, c.statPoints || 0, statDraftAdds, k, Infinity)), "is-max")
      );

      const costEl = document.createElement("span");
      costEl.className = "pq-char-stat-cost";
      costEl.textContent = curVal >= MAX_STAT ? "MAX" : `需 ${nextCost}`;

      row.append(nameEl, valWrap, btns, costEl);
      rowsWrap.append(row);
    }
    allocBox.append(rowsWrap);

    if (applied.totalAdded > 0 || statusNotice?.text) {
      const foot = document.createElement("div");
      foot.className = "pq-char-alloc-foot";

      if (applied.totalAdded > 0) {
        const commitBtn = document.createElement("button");
        commitBtn.type = "button";
        commitBtn.className = `xp-btn small pq-char-commit-btn${confirmArmed ? " is-confirm" : ""}`;
        commitBtn.disabled = committing;
        commitBtn.textContent = committing
          ? "分配中…"
          : confirmArmed
            ? `確認分配（消耗 ${applied.spentPoints} 點）`
            : `套用分配（+${applied.totalAdded}，耗 ${applied.spentPoints} 點）`;
        commitBtn.addEventListener("click", () => { void commitStatDraft(); });

        const resetBtn = document.createElement("button");
        resetBtn.type = "button";
        resetBtn.className = "xp-btn small";
        resetBtn.disabled = committing;
        resetBtn.textContent = "重設預覽";
        resetBtn.addEventListener("click", () => updateDraft({}));

        foot.append(commitBtn, resetBtn);
      }
      if (statusNotice?.text) {
        const note = document.createElement("div");
        note.className = `pq-char-notice is-${statusNotice.tone || "ok"}`;
        note.textContent = statusNotice.text;
        foot.append(note);
      }
      allocBox.append(foot);
    }
    body.append(allocBox);

    // ── Section 3: Extended Character Combat & Status Details ──────────────
    const detBox = document.createElement("div");
    detBox.className = "xp-sunken pq-char-details-box";

    const detHead = document.createElement("div");
    detHead.className = "pq-char-det-head";
    const detTitle = document.createElement("strong");
    detTitle.textContent = "更多角色細節";
    const detSub = document.createElement("span");
    detSub.className = "pq-char-det-sub";
    detSub.textContent = `${details.weaponTypeLabel} · 攻屬 ${details.attackElementLabel} ／ 防屬 ${details.defElementLabel}`;
    detHead.append(detTitle, detSub);
    detBox.append(detHead);

    const kvGrid = document.createElement("div");
    kvGrid.className = "pq-char-kv-grid";
    const addKv = (k, v, hint = "") => {
      const cell = document.createElement("div");
      cell.className = "pq-char-kv";
      if (hint) cell.title = hint;
      const ks = document.createElement("span");
      ks.className = "pq-char-kv-k";
      ks.textContent = k;
      const vs = document.createElement("strong");
      vs.className = "pq-char-kv-v";
      vs.textContent = v;
      cell.append(ks, vs);
      kvGrid.append(cell);
    };

    addKv("ATK（拆解）", details.atkDisplay, details.atkBreakdown);
    addKv("MATK", details.matkDisplay);
    addKv("精確 ASPD", `${details.aspdExact}（${details.attacksPerSec}/秒）`, `攻擊間隔 ${details.intervalSec} 秒`);
    addKv("HIT ／ CRIT", `${details.hit} ／ ${details.crit}`);
    addKv("FLEE ／ 完迴", `${details.flee} ＋ ${details.perfectDodge}`);
    addKv("DEF（實際減傷）", `${details.defDisplay}（實 ${details.defActual}%）`, "防具精煉每級顯示 +1、實際減傷每級 0.7%");
    addKv("MDEF", details.mdefDisplay);
    addKv("射程 ／ 移速", `${details.attackRange != null ? `${details.attackRange} 格` : "近戰"} ／ ${details.moveSpeedMs}ms`);
    addKv("技能點 ／ 套裝", `餘 ${details.skillPoints} 點 ／ ${details.activeComboCount} 套生效`);
    if (details.rates) {
      addKv("倍率 ／ 負重券", `經×${details.rates.exp} 寶×${details.rates.drop}${details.gymPass > 0 ? ` · 券Lv.${details.gymPass}` : ""}`);
    }
    if (guildName) {
      addKv("公會", guildName);
    }
    detBox.append(kvGrid);

    const atkNote = document.createElement("div");
    atkNote.className = "pq-char-atk-note";
    atkNote.textContent = `ATK 明細：${details.atkBreakdown}`;
    detBox.append(atkNote);

    if (details.bonusPills.length) {
      const pillsRow = document.createElement("div");
      pillsRow.className = "pq-char-pill-row";
      for (const txt of details.bonusPills) {
        const sp = document.createElement("span");
        sp.className = "pq-char-chip is-bonus";
        sp.textContent = txt;
        pillsRow.append(sp);
      }
      detBox.append(pillsRow);
    }

    if (details.buffs.length || details.ailments.length) {
      const statusRow = document.createElement("div");
      statusRow.className = "pq-char-pill-row";
      for (const al of details.ailments) {
        const sp = document.createElement("span");
        sp.className = "pq-char-chip is-ailment";
        sp.textContent = `⚠ ${al}`;
        statusRow.append(sp);
      }
      for (const bf of details.buffs.slice(0, 10)) {
        const sp = document.createElement("span");
        sp.className = "pq-char-chip is-buff";
        sp.textContent = `${bf.name}${bf.remText ? ` ${bf.remText}` : ""}`;
        statusRow.append(sp);
      }
      if (details.buffs.length > 10) {
        const more = document.createElement("span");
        more.className = "pq-char-chip";
        more.textContent = `+${details.buffs.length - 10} 個 Buff`;
        statusRow.append(more);
      }
      detBox.append(statusRow);
    }

    body.append(detBox);
    panel.append(body);
  }

  let observer = null;

  function applyCharacterEnhanceSync(freshInfo, force = false) {
    if (!freshInfo) return;
    enhancing = true;
    try {
      if (!force && Object.keys(statDraftAdds).length > 0) {
        const existing = freshInfo.grid.querySelector(':scope > .pq-char-panel[data-pq-char="panel"]');
        if (existing) {
          applyCharacterDomMerge(freshInfo);
          return;
        }
      }
      renderCharacterDashboard(freshInfo);
    } finally {
      if (observer) observer.takeRecords();
      enhancing = false;
    }
  }

  function enhanceCharacterPage(force = false, initialInfo = null) {
    if (enhancing) return;
    const info = initialInfo || findCharacterContainer();
    if (!info) return;

    if (!liveSnapshot?.character || !liveCharId) void ensureFallbackSnapshot();

    // Render synchronously before paint so native stat/job cards never flash!
    applyCharacterEnhanceSync(info, force);

    // If catalogs were not loaded yet, refresh once they resolve so dynamic labels fill in cleanly.
    if (!catalogsCache) {
      void ensureCatalogs().then(() => {
        const freshInfo = findCharacterContainer();
        if (freshInfo && !enhancing && !committing) applyCharacterEnhanceSync(freshInfo, force);
      });
    }
  }

  function scheduleEnhance(immediate = false) {
    if (enhancing || committing) return;
    if (immediate) {
      if (scheduleTimer) {
        window.clearTimeout(scheduleTimer);
        scheduleTimer = 0;
      }
      enhanceCharacterPage(false);
      return;
    }
    if (scheduleTimer) return;
    scheduleTimer = window.setTimeout(() => {
      scheduleTimer = 0;
      enhanceCharacterPage(false);
    }, 16);
  }

  observer = new MutationObserver((mutations) => {
    if (enhancing || committing) return;
    const info = findCharacterContainer();
    if (!info) return;
    const existing = info.grid.querySelector(':scope > .pq-char-panel[data-pq-char="panel"]');
    if (!existing) {
      enhanceCharacterPage(false, info);
      return;
    }
    for (const m of mutations) {
      const t = m.target;
      if (!t || t.nodeType !== 1) continue;
      if (t.closest?.('[data-pq-char], [data-pq-bag-cfg], [data-pq-pet], [data-pq-sk], #pq-ctx-menu, #pq-ctx-toast')) continue;
      if (m.type === "childList") {
        const nodes = [...m.addedNodes, ...m.removedNodes];
        if (nodes.length > 0 && nodes.every((n) => n.nodeType === 1 && n.hasAttribute?.("data-pq-char"))) continue;
      }
      if (info.grid.contains(t)) {
        enhanceCharacterPage(false, info);
        return;
      }
    }
  });

  observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true,
    characterData: false,
  });

  // Preload catalogs eagerly at page load so entering the character panel is 100% synchronous & zero-flash.
  void ensureCatalogs();
  if (findCharacterContainer()) {
    enhanceCharacterPage(false);
  }
})(typeof globalThis !== "undefined" ? globalThis : this);

    })(sandboxRoot, undefined, chromeShim);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootEnhancer, { once: true });
  } else {
    bootEnhancer();
  }
})();
