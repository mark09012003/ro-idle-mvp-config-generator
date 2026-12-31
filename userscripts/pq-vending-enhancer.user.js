// ==UserScript==
// @name         PQ 手推車與攤位增強器
// @namespace    https://github.com/mark09012003/ro-idle-mvp-config-generator
// @version      1.44.83
// @description  全面重製 playpq.com 手推車與攤位頁面：逛攤位全服搜尋自動補全／書籤／只看本城與比價、手推車雙欄快選／滑選／同名分組、開攤一鍵查市價／快捷定價／扣稅試算／上架範本、收購商店身上有貨自動匹配與範本。
// @author       Mark Jheng
// @match        https://playpq.com/*
// @run-at       document-start
// @grant        none
// @noframes
// @downloadURL  https://raw.githubusercontent.com/mark09012003/ro-idle-mvp-config-generator/main/userscripts/pq-vending-enhancer.user.js
// @updateURL    https://raw.githubusercontent.com/mark09012003/ro-idle-mvp-config-generator/main/userscripts/pq-vending-enhancer.user.js
// ==/UserScript==

(function () {
  "use strict";

  if (window.__pqTmVendingEnhancerLoaded) return;
  window.__pqTmVendingEnhancerLoaded = true;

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
    try { forceRun = window.localStorage?.getItem("pq_tm_force") === "1"; } catch {}
    if (window.__roVaultLogStreamActive && !forceRun) {
      console.info("[PQ 手推車與攤位增強器] 偵測到 PQ小助手擴充功能已啟用，略過重複載入。");
      return;
    }

    if (!document.getElementById("pq-tm-vending-enhancer-style")) {
      const style = document.createElement("style");
      style.id = "pq-tm-vending-enhancer-style";
      style.textContent = "/* PQ小助手：手推車與攤位頁面全面重製樣式（貼近遊戲原生 Classic / Night 色票，兼顧手機窄螢幕與短視窗） */\n\n.pq-vd-native-hidden {\n  display: none !important;\n}\n\nbody.pq-vd-dragging,\nbody.pq-vd-dragging * {\n  user-select: none !important;\n  -webkit-user-select: none !important;\n  cursor: ns-resize !important;\n}\n\n.pq-vd-shell {\n  --pq-vd-bg: var(--face, #ece9d8);\n  --pq-vd-bg2: var(--face-2, #f5f3ea);\n  --pq-vd-inset: var(--sunken-bg, rgba(128, 128, 128, 0.08));\n  --pq-vd-border: var(--edge-mid, #aca899);\n  --pq-vd-border-soft: rgba(128, 128, 128, 0.28);\n  --pq-vd-text: var(--text, #1b1b1b);\n  --pq-vd-dim: var(--text-dim, #575757);\n  --pq-vd-accent: var(--accent, #2b5b9e);\n  --pq-vd-accent-bg: color-mix(in srgb, var(--accent, #2b5b9e) 12%, transparent);\n  --pq-vd-accent-bd: color-mix(in srgb, var(--accent, #2b5b9e) 48%, var(--edge-mid, #aca899));\n  --pq-vd-tab-on: var(--tab-on, #d4d0c8);\n  --pq-vd-ok: #1f6f43;\n  --pq-vd-ok-bg: rgba(31, 111, 67, 0.11);\n  --pq-vd-ok-bd: rgba(31, 111, 67, 0.44);\n  --pq-vd-warn: #8a5300;\n  --pq-vd-warn-bg: rgba(184, 134, 11, 0.12);\n  --pq-vd-warn-bd: rgba(184, 134, 11, 0.45);\n  --pq-vd-danger: var(--danger, #a61d1d);\n  --pq-vd-danger-bg: rgba(185, 28, 28, 0.1);\n  --pq-vd-danger-bd: rgba(185, 28, 28, 0.42);\n  --pq-vd-card: #5b3b8c;\n  --pq-vd-card-bg: rgba(91, 59, 140, 0.1);\n  --pq-vd-card-bd: rgba(91, 59, 140, 0.36);\n  --pq-vd-hover: color-mix(in srgb, var(--accent, #2b5b9e) 8%, var(--face-2, #f5f3ea));\n  --pq-vd-picked: color-mix(in srgb, var(--accent, #2b5b9e) 16%, var(--face, #ece9d8));\n\n  width: 100%;\n  max-width: 100%;\n  min-width: 0;\n  display: flex;\n  flex-direction: column;\n  gap: 5px;\n  height: var(--pq-vd-max-h, calc(100dvh - 88px));\n  max-height: var(--pq-vd-max-h, calc(100dvh - 88px));\n  min-height: 320px;\n  overflow: hidden;\n  color: var(--pq-vd-text);\n  font-size: 12px;\n  line-height: 1.38;\n}\n\n.pq-vd-shell.is-native-mode {\n  height: auto;\n  max-height: none;\n  min-height: 0;\n  overflow: visible;\n}\n\n.pq-vd-shell,\n.pq-vd-shell * {\n  box-sizing: border-box;\n}\n\nhtml.night .pq-vd-shell {\n  --pq-vd-bg: var(--face, #1e222b);\n  --pq-vd-bg2: var(--face-2, #252a35);\n  --pq-vd-inset: rgba(8, 11, 18, 0.42);\n  --pq-vd-border: var(--edge-mid, #444d63);\n  --pq-vd-border-soft: rgba(148, 163, 184, 0.2);\n  --pq-vd-text: var(--text, #dde2ec);\n  --pq-vd-dim: var(--text-dim, #98a0b3);\n  --pq-vd-accent: var(--accent, #8ab4f8);\n  --pq-vd-tab-on: var(--tab-on, #313847);\n  --pq-vd-ok: #5ec28f;\n  --pq-vd-ok-bg: rgba(94, 194, 143, 0.13);\n  --pq-vd-ok-bd: rgba(94, 194, 143, 0.4);\n  --pq-vd-warn: #e2b053;\n  --pq-vd-warn-bg: rgba(226, 176, 83, 0.12);\n  --pq-vd-warn-bd: rgba(226, 176, 83, 0.38);\n  --pq-vd-danger: var(--danger, #e57373);\n  --pq-vd-danger-bg: rgba(229, 115, 115, 0.13);\n  --pq-vd-danger-bd: rgba(229, 115, 115, 0.42);\n  --pq-vd-card: #c4a7f5;\n  --pq-vd-card-bg: rgba(196, 167, 245, 0.12);\n  --pq-vd-card-bd: rgba(196, 167, 245, 0.36);\n  --pq-vd-hover: rgba(255, 255, 255, 0.05);\n  --pq-vd-picked: rgba(138, 180, 248, 0.16);\n}\n\n/* Header & Navigation Tabs */\n.pq-vd-header,\n.pq-vd-restore-bar {\n  flex: 0 0 auto;\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 5px 8px;\n  padding: 5px 8px;\n  border: 1px solid var(--pq-vd-border);\n  border-radius: 3px;\n  background: var(--pq-vd-bg);\n  min-width: 0;\n  max-width: 100%;\n}\n\n.pq-vd-head-l,\n.pq-vd-head-r {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 5px 7px;\n  min-width: 0;\n}\n\n.pq-vd-title {\n  font-size: 13px;\n  font-weight: 700;\n  letter-spacing: 0.2px;\n}\n\n.pq-vd-town-pill {\n  display: inline-flex;\n  align-items: center;\n  padding: 1px 6px;\n  border-radius: 2px;\n  border: 1px solid var(--pq-vd-ok-bd);\n  background: var(--pq-vd-ok-bg);\n  color: var(--pq-vd-ok);\n  font-size: 11px;\n  font-weight: 600;\n}\n\n.pq-vd-town-pill.is-warn {\n  border-color: var(--pq-vd-warn-bd);\n  background: var(--pq-vd-warn-bg);\n  color: var(--pq-vd-warn);\n}\n\n.pq-vd-zeny-pill {\n  font-size: 11.5px;\n  font-weight: 700;\n  font-variant-numeric: tabular-nums;\n  color: var(--pq-vd-text);\n}\n\n.pq-vd-fmt-toggle {\n  display: inline-flex;\n  align-items: center;\n  gap: 2px;\n}\n\n.pq-vd-mode-tabs {\n  display: inline-flex;\n  flex-wrap: wrap;\n  gap: 3px;\n  min-width: 0;\n}\n\n.pq-vd-mode-tab {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  height: 24px;\n  padding: 0 9px;\n  border-radius: 3px;\n  border: 1px solid var(--pq-vd-border);\n  background: var(--pq-vd-bg2);\n  color: var(--pq-vd-text);\n  font-family: inherit;\n  font-size: 11.5px;\n  font-weight: 600;\n  cursor: pointer;\n  white-space: nowrap;\n}\n\n@media (min-width: 781px) and (hover: hover) and (pointer: fine) {\n  :where(.pq-vd-shell:not(.is-narrow)) .pq-vd-mode-tab:hover {\n    background: var(--pq-vd-hover);\n    border-color: var(--pq-vd-accent-bd);\n  }\n}\n\n.pq-vd-mode-tab.is-active {\n  border-color: var(--pq-vd-accent-bd);\n  background: var(--pq-vd-tab-on);\n  color: var(--pq-vd-accent);\n  font-weight: 700;\n}\n\n.pq-vd-tab-badge {\n  display: inline-flex;\n  align-items: center;\n  padding: 0 4px;\n  height: 15px;\n  border-radius: 999px;\n  font-size: 10px;\n  font-weight: 700;\n  background: var(--pq-vd-ok-bg);\n  border: 1px solid var(--pq-vd-ok-bd);\n  color: var(--pq-vd-ok);\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-vd-tab-badge.is-warn {\n  background: var(--pq-vd-warn-bg);\n  border-color: var(--pq-vd-warn-bd);\n  color: var(--pq-vd-warn);\n}\n\n/* Status Toast */\n.pq-vd-status {\n  flex: 0 0 auto;\n  padding: 4px 8px;\n  border-radius: 3px;\n  border: 1px solid var(--pq-vd-ok-bd);\n  background: var(--pq-vd-ok-bg);\n  color: var(--pq-vd-ok);\n  font-size: 11.5px;\n  font-weight: 600;\n}\n\n.pq-vd-status.is-error {\n  border-color: var(--pq-vd-danger-bd);\n  background: var(--pq-vd-danger-bg);\n  color: var(--pq-vd-danger);\n}\n\n.pq-vd-status.is-warn {\n  border-color: var(--pq-vd-warn-bd);\n  background: var(--pq-vd-warn-bg);\n  color: var(--pq-vd-warn);\n}\n\n/* Main Body Wrapper */\n.pq-vd-body {\n  flex: 1 1 0;\n  min-height: 0;\n  min-width: 0;\n  max-width: 100%;\n  display: flex;\n  flex-direction: column;\n  gap: 5px;\n  overflow: hidden;\n  container-type: inline-size;\n  container-name: vd-body;\n}\n\n/* Common Controls */\n.pq-vd-in {\n  height: 24px;\n  padding: 1px 6px;\n  border-radius: 2px;\n  border: 1px solid var(--pq-vd-border);\n  background: var(--pq-vd-bg2);\n  color: var(--pq-vd-text);\n  font-family: inherit;\n  font-size: 11.5px;\n  min-width: 0;\n}\n\n.pq-vd-in:focus {\n  outline: 1px solid var(--pq-vd-accent);\n  outline-offset: -1px;\n}\n\n.pq-vd-sel {\n  cursor: pointer;\n}\n\n.pq-vd-btn {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 4px;\n  height: 24px;\n  padding: 0 9px;\n  border-radius: 3px;\n  border: 1px solid var(--pq-vd-border);\n  background: var(--pq-vd-bg2);\n  color: var(--pq-vd-text);\n  font-family: inherit;\n  font-size: 11.5px;\n  font-weight: 600;\n  cursor: pointer;\n  white-space: nowrap;\n}\n\n@media (min-width: 781px) and (hover: hover) and (pointer: fine) {\n  :where(.pq-vd-shell:not(.is-narrow)) .pq-vd-btn:hover:not(:disabled) {\n    background: var(--pq-vd-hover);\n    border-color: var(--pq-vd-accent-bd);\n  }\n}\n\n.pq-vd-btn.is-primary {\n  border-color: var(--pq-vd-accent-bd);\n  background: var(--pq-vd-accent-bg);\n  color: var(--pq-vd-accent);\n  font-weight: 700;\n}\n\n.pq-vd-btn.is-ok {\n  border-color: var(--pq-vd-ok-bd);\n  background: var(--pq-vd-ok-bg);\n  color: var(--pq-vd-ok);\n  font-weight: 700;\n}\n\n.pq-vd-btn.is-danger {\n  border-color: var(--pq-vd-danger-bd);\n  background: var(--pq-vd-danger-bg);\n  color: var(--pq-vd-danger);\n  font-weight: 700;\n}\n\n.pq-vd-btn:disabled,\n.pq-vd-pill:disabled,\n.pq-vd-chip:disabled {\n  opacity: 0.45;\n  cursor: not-allowed;\n}\n\n.pq-vd-pill,\n.pq-vd-chip {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 3px;\n  height: 21px;\n  padding: 0 6px;\n  border-radius: 2px;\n  border: 1px solid var(--pq-vd-border);\n  background: var(--pq-vd-bg2);\n  color: var(--pq-vd-text);\n  font-family: inherit;\n  font-size: 11px;\n  font-weight: 500;\n  cursor: pointer;\n  white-space: nowrap;\n}\n\n@media (min-width: 781px) and (hover: hover) and (pointer: fine) {\n  :where(.pq-vd-shell:not(.is-narrow)) .pq-vd-pill:hover:not(:disabled),\n  :where(.pq-vd-shell:not(.is-narrow)) .pq-vd-chip:hover:not(:disabled) {\n    border-color: var(--pq-vd-accent-bd);\n    background: var(--pq-vd-hover);\n  }\n}\n\n.pq-vd-pill.is-active,\n.pq-vd-chip.is-active {\n  border-color: var(--pq-vd-accent-bd);\n  background: var(--pq-vd-tab-on);\n  color: var(--pq-vd-text);\n  font-weight: 700;\n}\n\n.pq-vd-pill.is-ok {\n  border-color: var(--pq-vd-ok-bd);\n  background: var(--pq-vd-ok-bg);\n  color: var(--pq-vd-ok);\n  font-weight: 700;\n}\n\n.pq-vd-pill.is-warn {\n  border-color: var(--pq-vd-warn-bd);\n  background: var(--pq-vd-warn-bg);\n  color: var(--pq-vd-warn);\n  font-weight: 600;\n}\n\n.pq-vd-pill.is-danger {\n  border-color: var(--pq-vd-danger-bd);\n  background: var(--pq-vd-danger-bg);\n  color: var(--pq-vd-danger);\n  font-weight: 600;\n}\n\n.pq-vd-icon-btn {\n  width: 20px;\n  height: 20px;\n  padding: 0;\n  border-radius: 2px;\n  border: 1px solid var(--pq-vd-border);\n  background: var(--pq-vd-bg2);\n  color: var(--pq-vd-dim);\n  font-size: 11px;\n  cursor: pointer;\n  flex-shrink: 0;\n}\n\n@media (min-width: 781px) and (hover: hover) and (pointer: fine) {\n  :where(.pq-vd-shell:not(.is-narrow)) .pq-vd-icon-btn:hover {\n    border-color: var(--pq-vd-accent-bd);\n    color: var(--pq-vd-text);\n  }\n}\n\n/* Panels & Cards */\n.pq-vd-card {\n  display: flex;\n  flex-direction: column;\n  min-width: 0;\n  max-width: 100%;\n  min-height: 0;\n  border: 1px solid var(--pq-vd-border);\n  border-radius: 3px;\n  background: var(--pq-vd-bg);\n  overflow: hidden;\n}\n\n.pq-vd-card.is-grow {\n  flex: 1 1 0;\n}\n\n.pq-vd-card.is-pad {\n  padding: 6px 8px;\n  gap: 5px;\n}\n\n.pq-vd-card-head {\n  position: relative;\n  z-index: 2;\n  flex: 0 0 auto;\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 4px 8px;\n  padding: 5px 8px;\n  border-bottom: 1px solid var(--pq-vd-border);\n  background: var(--pq-vd-bg2);\n  min-width: 0;\n  max-width: 100%;\n}\n\n.pq-vd-card-title {\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n  font-weight: 700;\n  font-size: 12px;\n}\n\n.pq-vd-card-tools {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 4px;\n  min-width: 0;\n}\n\n.pq-vd-card-foot {\n  flex: 0 0 auto;\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 6px;\n  padding: 6px 8px;\n  border-top: 1px solid var(--pq-vd-border);\n  background: var(--pq-vd-bg2);\n}\n\n.pq-vd-scroll {\n  flex: 1 1 0;\n  min-height: 0;\n  overflow-y: auto;\n  overflow-x: hidden;\n  padding: 6px 8px;\n}\n\n/* Flush top padding for sticky table headers so scrolling rows NEVER peek above <thead> */\n.pq-vd-scroll.is-table-scroll {\n  padding: 0 8px 6px;\n}\n\n.pq-vd-scroll.is-table-scroll > * + * {\n  margin-top: 0;\n}\n\n.pq-vd-scroll > * + * {\n  margin-top: 4px;\n}\n\n.pq-vd-dim {\n  color: var(--pq-vd-dim);\n  font-size: 11px;\n}\n\n.pq-vd-danger-txt {\n  color: var(--pq-vd-danger);\n  font-size: 11px;\n  font-weight: 600;\n}\n\n.pq-vd-ok-txt {\n  color: var(--pq-vd-ok);\n  font-size: 11px;\n  font-weight: 600;\n}\n\n.pq-vd-empty {\n  padding: 18px 8px;\n  text-align: center;\n  color: var(--pq-vd-dim);\n  font-size: 11.5px;\n}\n\n/* Search Box & Autocomplete */\n.pq-vd-filter-card {\n  flex: 0 0 auto;\n  display: grid;\n  grid-template-columns: minmax(0, 1fr);\n  gap: 5px;\n  min-width: 0;\n  max-width: 100%;\n  padding: 6px 8px;\n  border: 1px solid var(--pq-vd-border);\n  border-radius: 3px;\n  background: var(--pq-vd-bg);\n}\n\n.pq-vd-filter-row {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 5px;\n  min-width: 0;\n  max-width: 100%;\n}\n\n.pq-vd-search-wrap {\n  position: relative;\n  flex: 1 1 200px;\n  min-width: 140px;\n  display: flex;\n}\n\n.pq-vd-search-in {\n  width: 100%;\n  padding-right: 22px;\n}\n\n.pq-vd-search-clr {\n  position: absolute;\n  right: 3px;\n  top: 50%;\n  transform: translateY(-50%);\n  border: 0;\n  background: transparent;\n  color: var(--pq-vd-dim);\n  cursor: pointer;\n  font-size: 11px;\n  padding: 2px 4px;\n}\n\n.pq-vd-ac-menu {\n  position: absolute;\n  left: 0;\n  right: 0;\n  top: calc(100% + 2px);\n  z-index: 40;\n  max-height: 220px;\n  overflow-y: auto;\n  border: 1px solid var(--pq-vd-accent-bd);\n  border-radius: 3px;\n  background: var(--pq-vd-bg);\n  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.25);\n  padding: 2px;\n}\n\n.pq-vd-ac-item {\n  width: 100%;\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  padding: 4px 6px;\n  border: 0;\n  border-radius: 2px;\n  background: transparent;\n  color: var(--pq-vd-text);\n  font-family: inherit;\n  font-size: 11.5px;\n  text-align: left;\n  cursor: pointer;\n}\n\n@media (min-width: 781px) and (hover: hover) and (pointer: fine) {\n  :where(.pq-vd-shell:not(.is-narrow)) .pq-vd-ac-item:hover {\n    background: var(--pq-vd-hover);\n  }\n}\n\n.pq-vd-ac-cat {\n  margin-left: auto;\n  font-size: 10.5px;\n  color: var(--pq-vd-dim);\n}\n\n.pq-vd-chip-strip {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 3px;\n  min-width: 0;\n  max-width: 100%;\n}\n\n.pq-vd-check-lbl {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  font-size: 11px;\n  cursor: pointer;\n  white-space: nowrap;\n}\n\n/* Item Icons */\n.pq-vd-ico {\n  width: 18px;\n  height: 18px;\n  flex-shrink: 0;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n}\n\n.pq-vd-ico img {\n  width: 18px;\n  height: 18px;\n  object-fit: contain;\n  image-rendering: pixelated;\n}\n\n.pq-vd-ico.is-placeholder {\n  width: 6px;\n  height: 6px;\n  border-radius: 50%;\n  background: var(--pq-vd-border);\n  opacity: 0.45;\n}\n\n/* Tags / Badges */\n.pq-vd-tag {\n  display: inline-flex;\n  align-items: center;\n  padding: 0 4px;\n  height: 16px;\n  border-radius: 2px;\n  font-size: 10px;\n  font-weight: 600;\n  border: 1px solid var(--pq-vd-border-soft);\n  background: var(--pq-vd-inset);\n  color: var(--pq-vd-dim);\n  white-space: nowrap;\n}\n\n.pq-vd-tag.is-ok {\n  border-color: var(--pq-vd-ok-bd);\n  background: var(--pq-vd-ok-bg);\n  color: var(--pq-vd-ok);\n}\n\n.pq-vd-tag.is-warn {\n  border-color: var(--pq-vd-warn-bd);\n  background: var(--pq-vd-warn-bg);\n  color: var(--pq-vd-warn);\n}\n\n.pq-vd-tag.is-danger {\n  border-color: var(--pq-vd-danger-bd);\n  background: var(--pq-vd-danger-bg);\n  color: var(--pq-vd-danger);\n}\n\n.pq-vd-tag.is-card {\n  border-color: var(--pq-vd-card-bd);\n  background: var(--pq-vd-card-bg);\n  color: var(--pq-vd-card);\n}\n\n/* Browse Summary Strip */\n.pq-vd-stats-bar {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 6px 12px;\n  padding: 4px 8px;\n  border-bottom: 1px solid var(--pq-vd-border-soft);\n  background: var(--pq-vd-inset);\n  font-size: 11px;\n  font-variant-numeric: tabular-nums;\n}\n\n/* Listing & Search Rows */\n.pq-vd-listing-row {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr) auto;\n  align-items: center;\n  gap: 6px 10px;\n  padding: 6px 8px;\n  border: 1px solid var(--pq-vd-border-soft);\n  border-radius: 3px;\n  background: var(--pq-vd-bg2);\n}\n\n@media (min-width: 781px) and (hover: hover) and (pointer: fine) {\n  :where(.pq-vd-shell:not(.is-narrow)) .pq-vd-listing-row:hover {\n    border-color: var(--pq-vd-accent-bd);\n  }\n}\n\n.pq-vd-listing-row.is-match {\n  border-color: var(--pq-vd-border-soft);\n  background: var(--pq-vd-bg2);\n}\n\n.pq-vd-listing-main {\n  min-width: 0;\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n}\n\n.pq-vd-row-top {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 4px;\n  min-width: 0;\n}\n\n.pq-vd-item-name {\n  font-weight: 700;\n  font-size: 12px;\n  cursor: pointer;\n  overflow-wrap: anywhere;\n}\n\n@media (min-width: 781px) and (hover: hover) and (pointer: fine) {\n  :where(.pq-vd-shell:not(.is-narrow)) .pq-vd-item-name:hover {\n    text-decoration: underline dotted;\n  }\n}\n\n.pq-vd-submeta {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 4px 8px;\n  font-size: 11px;\n  color: var(--pq-vd-dim);\n}\n\n.pq-vd-listing-side {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: flex-end;\n  gap: 5px;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-vd-price-col {\n  display: flex;\n  flex-direction: column;\n  align-items: flex-end;\n  line-height: 1.25;\n  min-width: 78px;\n}\n\n.pq-vd-price {\n  font-weight: 700;\n  font-size: 12px;\n  color: var(--pq-vd-text);\n}\n\n.pq-vd-price.is-low {\n  color: var(--pq-vd-ok);\n}\n\n/* Compact Centered Listing Table */\n.pq-vd-table {\n  width: 100%;\n  min-width: 0;\n  max-width: 880px;\n  margin: 0 auto;\n  border-collapse: separate;\n  border-spacing: 0;\n  font-size: 12px;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-vd-table.is-nested {\n  width: 100%;\n  min-width: 0;\n  max-width: none;\n  margin: 0;\n}\n\n.pq-vd-table.is-nested thead th {\n  position: static;\n}\n\n.pq-vd-table.is-nested thead th,\n.pq-vd-table.is-nested tbody td {\n  padding: 5px 7px;\n}\n\n.pq-vd-table thead th {\n  position: sticky;\n  top: 0;\n  z-index: 5;\n  padding: 6px 8px;\n  background: var(--pq-vd-bg);\n  background-clip: padding-box;\n  box-shadow: inset 0 -1px 0 var(--pq-vd-border);\n  color: var(--pq-vd-dim);\n  font-size: 11px;\n  font-weight: 700;\n  text-align: left;\n  white-space: nowrap;\n}\n\n.pq-vd-table thead th.is-col-price,\n.pq-vd-table thead th.is-col-qty,\n.pq-vd-table thead th.is-col-act {\n  text-align: right;\n}\n\n.pq-vd-table tbody td {\n  padding: 6px 8px;\n  vertical-align: middle;\n  background: transparent;\n  border-bottom: 1px solid var(--pq-vd-border-soft);\n  transition: background-color 0.08s ease;\n}\n\n.pq-vd-table tbody tr:last-child td {\n  border-bottom: 0;\n}\n\n@media (min-width: 781px) and (hover: hover) and (pointer: fine) {\n  :where(.pq-vd-shell:not(.is-narrow)) .pq-vd-table tbody tr:hover td,\n  :where(.pq-vd-shell:not(.is-narrow)) .pq-vd-table tbody tr:focus-within td {\n    background: color-mix(in srgb, var(--pq-vd-accent) 12%, var(--pq-vd-bg));\n  }\n}\n\n@media (min-width: 781px) and (hover: hover) and (pointer: fine) {\n  :where(.pq-vd-shell:not(.is-narrow)) .pq-vd-table tbody tr:hover td:first-child,\n  :where(.pq-vd-shell:not(.is-narrow)) .pq-vd-table tbody tr:focus-within td:first-child {\n    box-shadow: inset 3px 0 0 var(--pq-vd-accent);\n  }\n}\n\n.pq-vd-table tbody td.is-col-item {\n  width: 100%;\n}\n\n.pq-vd-table tbody td.is-col-price {\n  text-align: right;\n  white-space: nowrap;\n  padding-left: 12px;\n}\n\n.pq-vd-table tbody td.is-col-qty {\n  text-align: right;\n  white-space: nowrap;\n  color: var(--pq-vd-dim);\n  font-size: 11.5px;\n  padding-left: 10px;\n}\n\n.pq-vd-table tbody td.is-col-act {\n  text-align: right;\n  white-space: nowrap;\n  padding-left: 10px;\n}\n\n.pq-vd-act-cell {\n  display: inline-flex;\n  align-items: center;\n  justify-content: flex-end;\n  gap: 5px;\n}\n\n.pq-vd-qty-stock {\n  font-size: 10.5px;\n  color: var(--pq-vd-ok);\n  font-weight: 600;\n  margin-top: 1px;\n}\n\n/* Color-Coded Price Text (no background fill) */\n.pq-vd-price-val {\n  font-weight: 700;\n  font-size: 12.5px;\n  color: var(--pq-vd-text);\n  white-space: nowrap;\n}\n\n.pq-vd-price-val.is-low {\n  text-decoration: underline dotted;\n  text-underline-offset: 3px;\n}\n\n/* 1萬 ~ 99萬: Blue */\n.pq-vd-price-val.is-tier-wan {\n  color: #214e8a;\n}\n\n/* 100萬 ~ 999萬: Gold / Amber */\n.pq-vd-price-val.is-tier-baiwan {\n  color: #8a5300;\n}\n\n/* 1,000萬 ~ 9,999萬: Orange / Coral */\n.pq-vd-price-val.is-tier-qianwan {\n  color: #b5380d;\n}\n\n/* 1億+: Purple / Magenta */\n.pq-vd-price-val.is-tier-yi {\n  color: #771f94;\n}\n\nhtml.night .pq-vd-price-val.is-tier-wan {\n  color: #8cc4ff;\n}\n\nhtml.night .pq-vd-price-val.is-tier-baiwan {\n  color: #f3ca6b;\n}\n\nhtml.night .pq-vd-price-val.is-tier-qianwan {\n  color: #ff9c73;\n}\n\nhtml.night .pq-vd-price-val.is-tier-yi {\n  color: #e0a6ff;\n}\n\n.pq-vd-qty-in {\n  width: 54px;\n  text-align: center;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-vd-price-in {\n  width: 102px;\n  text-align: right;\n  font-variant-numeric: tabular-nums;\n}\n\n/* Town Stall Grid & Card (2 stalls per row when panel width >= 960px) */\n.pq-vd-stall-grid {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr);\n  gap: 8px;\n  align-items: start;\n  width: 100%;\n  min-width: 0;\n}\n\n@container vd-body (min-width: 960px) {\n  .pq-vd-stall-grid {\n    grid-template-columns: repeat(2, minmax(0, 1fr));\n  }\n}\n\n.pq-vd-stall-card {\n  min-width: 0;\n  border: 1px solid var(--pq-vd-border);\n  border-radius: 3px;\n  background: var(--pq-vd-bg2);\n  overflow: hidden;\n}\n\n.pq-vd-stall-grid > .pq-vd-stall-card + .pq-vd-stall-card {\n  margin-top: 0;\n}\n\n.pq-vd-stall-card + .pq-vd-stall-card {\n  margin-top: 6px;\n}\n\n.pq-vd-stall-hd {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 4px 8px;\n  padding: 5px 8px;\n  border-bottom: 1px solid var(--pq-vd-border-soft);\n  background: var(--pq-vd-inset);\n}\n\n.pq-vd-stall-items {\n  display: block;\n  padding: 4px 6px;\n}\n\n.pq-vd-stall-items > .pq-vd-listing-row {\n  border: 0;\n  border-bottom: 1px dashed var(--pq-vd-border-soft);\n  border-radius: 0;\n  background: transparent;\n  padding: 4px 2px;\n}\n\n.pq-vd-stall-items > .pq-vd-listing-row:last-child {\n  border-bottom: 0;\n}\n\n.pq-vd-stall-ft {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: flex-end;\n  gap: 8px;\n  padding: 4px 8px;\n  border-top: 1px solid var(--pq-vd-border-soft);\n  background: var(--pq-vd-inset);\n  font-size: 11.5px;\n}\n\n/* Cart Dual-Pane & Meters */\n.pq-vd-meters {\n  flex: 0 0 auto;\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 6px 14px;\n  padding: 5px 8px;\n  border: 1px solid var(--pq-vd-border);\n  border-radius: 3px;\n  background: var(--pq-vd-bg);\n  font-size: 11.5px;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-vd-meter-box {\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n}\n\n.pq-vd-bar {\n  width: 72px;\n  height: 7px;\n  border-radius: 2px;\n  background: var(--pq-vd-inset);\n  border: 1px solid var(--pq-vd-border-soft);\n  overflow: hidden;\n}\n\n.pq-vd-bar-fill {\n  height: 100%;\n  background: var(--pq-vd-accent);\n}\n\n.pq-vd-bar-fill.is-warn {\n  background: var(--pq-vd-warn);\n}\n\n.pq-vd-bar-fill.is-danger {\n  background: var(--pq-vd-danger);\n}\n\n.pq-vd-mobile-switch {\n  display: none;\n  grid-template-columns: 1fr 1fr;\n  gap: 4px;\n  flex: 0 0 auto;\n}\n\n.pq-vd-mob-btn {\n  padding: 4px 6px;\n  border-radius: 3px;\n  border: 1px solid var(--pq-vd-border);\n  background: var(--pq-vd-bg2);\n  color: var(--pq-vd-text);\n  font-family: inherit;\n  font-size: 11.5px;\n  font-weight: 600;\n  cursor: pointer;\n}\n\n.pq-vd-mob-btn.is-active {\n  border-color: var(--pq-vd-accent-bd);\n  background: var(--pq-vd-tab-on);\n  font-weight: 700;\n}\n\n.pq-vd-dual {\n  flex: 1 1 0;\n  min-height: 140px;\n  min-width: 0;\n  display: grid;\n  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);\n  gap: 6px;\n  align-items: stretch;\n  overflow: hidden;\n}\n\n.pq-vd-item-row {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  padding: 4px 6px;\n  border-radius: 2px;\n  border: 1px solid var(--pq-vd-border-soft);\n  background: var(--pq-vd-bg2);\n  min-width: 0;\n}\n\n@media (min-width: 781px) and (hover: hover) and (pointer: fine) {\n  :where(.pq-vd-shell:not(.is-narrow)) .pq-vd-item-row:hover {\n    background: var(--pq-vd-hover);\n  }\n}\n\n.pq-vd-item-row.is-picked {\n  border-color: var(--pq-vd-accent-bd);\n  background: var(--pq-vd-picked);\n}\n\n.pq-vd-item-row-main {\n  flex: 1 1 auto;\n  min-width: 0;\n  display: flex;\n  flex-direction: column;\n  gap: 1px;\n}\n\n.pq-vd-item-row-right {\n  flex: 0 0 auto;\n  display: flex;\n  align-items: center;\n  gap: 4px;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-vd-group {\n  border: 1px solid var(--pq-vd-border-soft);\n  border-radius: 2px;\n  background: var(--pq-vd-bg2);\n}\n\n.pq-vd-group-head {\n  display: flex;\n  align-items: center;\n  gap: 5px;\n  padding: 4px 6px;\n  background: var(--pq-vd-inset);\n}\n\n.pq-vd-group-toggle {\n  flex: 1 1 auto;\n  min-width: 0;\n  display: flex;\n  align-items: center;\n  gap: 5px;\n  border: 0;\n  background: transparent;\n  color: var(--pq-vd-text);\n  font-family: inherit;\n  font-size: 11.5px;\n  font-weight: 700;\n  cursor: pointer;\n  text-align: left;\n  padding: 0;\n}\n\n.pq-vd-group-body {\n  display: block;\n  padding: 3px 4px 4px 14px;\n  border-top: 1px dashed var(--pq-vd-border-soft);\n}\n\n.pq-vd-group-body > * + * {\n  margin-top: 3px;\n}\n\n/* Ore Purification & Utility Strip */\n.pq-vd-util-strip {\n  flex: 0 0 auto;\n  display: grid;\n  grid-template-columns: minmax(0, 1fr);\n  gap: 4px;\n  padding: 6px 8px;\n  border: 1px solid var(--pq-vd-border);\n  border-radius: 3px;\n  background: var(--pq-vd-bg);\n}\n\n.pq-vd-util-title {\n  font-weight: 700;\n  font-size: 11.5px;\n  cursor: pointer;\n}\n\n.pq-vd-ore-row {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: flex-start;\n  gap: 6px;\n  padding-top: 4px;\n  border-top: 1px dashed var(--pq-vd-border-soft);\n  font-size: 11.5px;\n}\n\n.pq-vd-ore-row > span:first-child {\n  margin-right: auto;\n}\n\n/* Sell & Buying Setup Rows */\n.pq-vd-setup-row {\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n  padding: 6px 8px;\n  border: 1px solid var(--pq-vd-border-soft);\n  border-radius: 3px;\n  background: var(--pq-vd-bg2);\n}\n\n.pq-vd-setup-row.is-picked {\n  border-color: var(--pq-vd-accent-bd);\n  background: var(--pq-vd-picked);\n}\n\n.pq-vd-setup-top {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 6px;\n}\n\n.pq-vd-setup-controls {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 5px;\n  padding-top: 4px;\n  border-top: 1px dashed var(--pq-vd-border-soft);\n  font-size: 11px;\n}\n\n.pq-vd-mkt-hint {\n  display: inline-flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 4px;\n  padding: 2px 6px;\n  border-radius: 2px;\n  background: var(--pq-vd-inset);\n  border: 1px solid var(--pq-vd-border-soft);\n  font-size: 11px;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-vd-log-list {\n  display: block;\n  max-height: 130px;\n  overflow-y: auto;\n  font-size: 11px;\n  margin-top: 4px;\n}\n\n.pq-vd-log-row {\n  padding: 2px 0;\n  border-top: 1px dashed var(--pq-vd-border-soft);\n}\n\n/* Re-laid Out My Stall (Active Stall + Open Stall Setup Workspace) */\n.pq-vd-sell-split,\n.pq-vd-sell-workspace {\n  flex: 1 1 0;\n  min-height: 0;\n  min-width: 0;\n  display: grid;\n  grid-template-columns: minmax(0, 1fr);\n  gap: 6px;\n  align-items: stretch;\n  overflow: hidden;\n}\n\n.pq-vd-wide-only {\n  display: none !important;\n}\n\n.pq-vd-sell-split > .pq-vd-sell-sales-card,\n.pq-vd-sell-workspace > .pq-vd-narrow-sales-only {\n  display: none;\n}\n\n.pq-vd-sell-split.is-show-sales > .pq-vd-sell-main-card,\n.pq-vd-sell-workspace.is-show-sales > .pq-vd-sell-main-card {\n  display: none;\n}\n\n.pq-vd-sell-split.is-show-sales > .pq-vd-sell-sales-card,\n.pq-vd-sell-workspace.is-show-sales > .pq-vd-narrow-sales-only {\n  display: flex;\n}\n\n@container vd-body (min-width: 900px) {\n  .pq-vd-wide-only {\n    display: flex !important;\n  }\n\n  .pq-vd-narrow-only {\n    display: none !important;\n  }\n\n  .pq-vd-sell-split.has-sales {\n    grid-template-columns: minmax(0, 1.35fr) minmax(280px, 0.9fr);\n  }\n\n  .pq-vd-sell-split > .pq-vd-sell-main-card,\n  .pq-vd-sell-split > .pq-vd-sell-sales-card {\n    display: flex !important;\n  }\n\n  .pq-vd-sell-workspace {\n    grid-template-columns: minmax(0, 1fr) 310px;\n  }\n\n  .pq-vd-sell-workspace > .pq-vd-sell-main-card {\n    display: flex !important;\n  }\n\n  .pq-vd-sell-workspace > .pq-vd-narrow-sales-only {\n    display: none !important;\n  }\n}\n\n.pq-vd-sell-fbar {\n  flex: 0 0 auto;\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n  padding: 5px 8px;\n  border-bottom: 1px solid var(--pq-vd-border-soft);\n  background: var(--pq-vd-bg);\n}\n\n.pq-vd-sell-cats {\n  flex: 1 1 200px;\n  flex-wrap: nowrap;\n  overflow-x: auto;\n  overscroll-behavior-x: contain;\n  -webkit-overflow-scrolling: touch;\n  padding-bottom: 1px;\n}\n\n.pq-vd-sell-cats > * {\n  flex: 0 0 auto;\n}\n\n.pq-vd-sell-drawer {\n  flex: 0 0 auto;\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n  padding: 6px 8px;\n  border-bottom: 1px solid var(--pq-vd-border);\n  background: var(--pq-vd-inset);\n}\n\n.pq-vd-sell-side-body {\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n}\n\n.pq-vd-side-block {\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n}\n\n.pq-vd-side-lbl {\n  font-size: 11px;\n  font-weight: 700;\n  color: var(--pq-vd-dim);\n}\n\n.pq-vd-side-summary {\n  display: flex;\n  flex-direction: column;\n  gap: 3px;\n  padding: 6px 8px;\n  border: 1px solid var(--pq-vd-border-soft);\n  border-radius: 3px;\n  background: var(--pq-vd-bg2);\n  font-size: 11.5px;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-vd-side-summary > div {\n  display: flex;\n  justify-content: space-between;\n  align-items: center;\n  gap: 8px;\n}\n\n.pq-vd-sale-row {\n  display: flex;\n  align-items: flex-start;\n  justify-content: space-between;\n  gap: 8px;\n  padding: 5px 4px;\n  border-bottom: 1px solid var(--pq-vd-border-soft);\n  font-size: 11.5px;\n}\n\n.pq-vd-sale-row:last-child {\n  border-bottom: 0;\n}\n\n.pq-vd-sale-main {\n  min-width: 0;\n  flex: 1 1 auto;\n  display: flex;\n  flex-direction: column;\n  gap: 1px;\n}\n\n.pq-vd-sale-items {\n  font-weight: 600;\n  color: var(--pq-vd-text);\n  overflow-wrap: anywhere;\n}\n\n.pq-vd-sale-zeny {\n  flex: 0 0 auto;\n  text-align: right;\n  white-space: nowrap;\n  font-variant-numeric: tabular-nums;\n}\n\n/* Active Stall 3-col table: stays sleek 1-line horizontal rows even on narrow windows! */\n.pq-vd-table.is-compact-3col {\n  max-width: none;\n  margin: 0;\n  width: 100%;\n}\n\n/* Buying Dual Split */\n.pq-vd-buying-tabs {\n  display: inline-flex;\n  gap: 4px;\n}\n\n/* Item Detail Modal */\n.pq-vd-modal-bd {\n  position: fixed;\n  inset: 0;\n  z-index: 99990;\n  background: rgba(0, 0, 0, 0.45);\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  padding: 12px;\n}\n\n.pq-vd-modal {\n  width: min(420px, 100%);\n  max-height: 86dvh;\n  overflow-y: auto;\n  display: grid;\n  gap: 7px;\n  padding: 8px 10px;\n  border-radius: 3px;\n  border: 1px solid var(--pq-vd-border);\n  background: var(--pq-vd-bg);\n  color: var(--pq-vd-text);\n  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);\n}\n\n.pq-vd-modal-hd {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  padding-bottom: 5px;\n  border-bottom: 1px solid var(--pq-vd-border);\n}\n\n.pq-vd-detail-art {\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  padding: 6px 8px;\n  border-radius: 3px;\n  border: 1px solid var(--pq-vd-border-soft);\n  background: var(--pq-vd-bg2);\n}\n\n.pq-vd-detail-art[hidden] {\n  display: none !important;\n}\n\n.pq-vd-detail-art img {\n  display: block;\n  max-height: 112px;\n  max-width: 100%;\n  width: auto;\n  height: auto;\n  object-fit: contain;\n}\n\n.pq-vd-detail-art.is-card img {\n  max-height: 192px;\n  border-radius: 3px;\n}\n\n.pq-vd-spec-grid {\n  display: grid;\n  grid-template-columns: repeat(2, minmax(0, 1fr));\n  gap: 4px;\n}\n\n.pq-vd-spec-cell {\n  display: flex;\n  justify-content: space-between;\n  gap: 6px;\n  padding: 3px 6px;\n  border-radius: 2px;\n  background: var(--pq-vd-bg2);\n  border: 1px solid var(--pq-vd-border-soft);\n  font-size: 11px;\n}\n\n.pq-vd-spec-cell span {\n  color: var(--pq-vd-dim);\n}\n\n.pq-vd-desc-box {\n  padding: 5px 7px;\n  border-radius: 2px;\n  border: 1px solid var(--pq-vd-border-soft);\n  background: var(--pq-vd-inset);\n  font-size: 11.5px;\n  white-space: pre-line;\n  word-break: break-word;\n}\n\n.pq-vd-modal-acts {\n  display: flex;\n  flex-wrap: wrap;\n  justify-content: flex-end;\n  gap: 5px;\n  padding-top: 4px;\n}\n\n/* Compact Scroll Mode (Mobile, Short Y-Axis, OR Narrow Desktop Pane) */\n.pq-vd-shell.is-compact-scroll {\n  height: auto;\n  max-height: none;\n  min-height: 0;\n  overflow-x: clip;\n  overflow-y: visible;\n  gap: 4px;\n}\n\n.pq-vd-shell.is-compact-scroll .pq-vd-body,\n.pq-vd-shell.is-compact-scroll .pq-vd-card,\n.pq-vd-shell.is-compact-scroll .pq-vd-card.is-grow,\n.pq-vd-shell.is-compact-scroll .pq-vd-dual,\n.pq-vd-shell.is-compact-scroll .pq-vd-sell-split,\n.pq-vd-shell.is-compact-scroll .pq-vd-sell-workspace {\n  flex: none;\n  height: auto;\n  max-height: none;\n  min-height: 0;\n  min-width: 0;\n  max-width: 100%;\n  overflow-x: clip;\n  overflow-y: visible;\n}\n\n.pq-vd-shell.is-compact-scroll .pq-vd-scroll {\n  flex: none;\n  min-height: 160px;\n  max-height: clamp(220px, 52dvh, 460px);\n  overflow-y: auto;\n  -webkit-overflow-scrolling: touch;\n}\n\n.pq-vd-shell.is-compact-scroll .pq-vd-chip-strip {\n  flex: 1 1 100%;\n  width: 100%;\n  min-width: 0;\n  max-width: 100%;\n  flex-wrap: nowrap;\n  overflow-x: auto;\n  overscroll-behavior-x: contain;\n  -webkit-overflow-scrolling: touch;\n  padding-bottom: 2px;\n}\n\n.pq-vd-shell.is-compact-scroll .pq-vd-chip-strip > * {\n  flex: 0 0 auto;\n}\n\n.pq-vd-shell.is-compact-scroll .pq-vd-card-foot {\n  position: sticky;\n  bottom: 0;\n  z-index: 6;\n}\n\n/* Narrow Pane Layout (applies both on narrow viewport and narrow split-pane container — horizontal only, never caps tall Y height) */\n.pq-vd-shell.is-narrow .pq-vd-title {\n  display: none;\n}\n\n.pq-vd-shell.is-narrow .pq-vd-header {\n  padding: 4px 6px;\n  gap: 4px 6px;\n}\n\n.pq-vd-shell.is-narrow .pq-vd-chip-strip {\n  flex: 1 1 100%;\n  width: 100%;\n  min-width: 0;\n  max-width: 100%;\n  flex-wrap: nowrap;\n  overflow-x: auto;\n  overscroll-behavior-x: contain;\n  -webkit-overflow-scrolling: touch;\n  padding-bottom: 2px;\n}\n\n.pq-vd-shell.is-narrow .pq-vd-chip-strip > * {\n  flex: 0 0 auto;\n}\n\n.pq-vd-shell.is-narrow .pq-vd-mobile-switch {\n  display: grid;\n}\n\n.pq-vd-shell.is-narrow .pq-vd-dual {\n  grid-template-columns: minmax(0, 1fr);\n}\n\n.pq-vd-shell.is-narrow .pq-vd-dual.is-mob-bag .pq-vd-card.is-cart-pane {\n  display: none;\n}\n\n.pq-vd-shell.is-narrow .pq-vd-dual.is-mob-cart .pq-vd-card.is-bag-pane {\n  display: none;\n}\n\n.pq-vd-shell.is-narrow .pq-vd-search-wrap {\n  flex: 1 1 100%;\n  min-width: 0;\n  width: 100%;\n}\n\n.pq-vd-shell.is-narrow .pq-vd-filter-row > select {\n  flex: 1 1 calc(50% - 4px);\n  min-width: 0;\n  max-width: 100%;\n}\n\n.pq-vd-shell.is-narrow .pq-vd-listing-row {\n  grid-template-columns: minmax(0, 1fr);\n  gap: 5px;\n}\n\n.pq-vd-shell.is-narrow .pq-vd-listing-side {\n  justify-content: space-between;\n  padding-top: 4px;\n  border-top: 1px dashed var(--pq-vd-border-soft);\n}\n\n.pq-vd-shell.is-narrow .pq-vd-price-col {\n  align-items: flex-start;\n}\n\n.pq-vd-shell.is-narrow .pq-vd-table:not(.is-compact-3col),\n.pq-vd-shell.is-narrow .pq-vd-table.is-nested {\n  min-width: 0;\n  max-width: none;\n  width: 100%;\n  margin: 0;\n  display: block;\n}\n\n.pq-vd-shell.is-narrow .pq-vd-table:not(.is-compact-3col) thead {\n  display: none;\n}\n\n.pq-vd-shell.is-narrow .pq-vd-table:not(.is-compact-3col) tbody {\n  display: block;\n}\n\n.pq-vd-shell.is-narrow .pq-vd-table:not(.is-compact-3col) tbody tr {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr) auto;\n  gap: 4px 8px;\n  padding: 6px;\n  border-bottom: 1px solid var(--pq-vd-border-soft);\n}\n\n.pq-vd-shell.is-narrow .pq-vd-table:not(.is-compact-3col) tbody tr:last-child {\n  border-bottom: 0;\n}\n\n.pq-vd-shell.is-narrow .pq-vd-table:not(.is-compact-3col) tbody td {\n  display: block;\n  padding: 0 !important;\n  max-width: none !important;\n  text-align: left !important;\n  border-bottom: 0 !important;\n}\n\n.pq-vd-shell.is-narrow .pq-vd-table:not(.is-compact-3col) tbody td.is-col-item {\n  grid-column: 1 / -1;\n}\n\n.pq-vd-shell.is-narrow .pq-vd-table:not(.is-compact-3col) tbody td.is-col-price {\n  align-self: center;\n}\n\n.pq-vd-shell.is-narrow .pq-vd-table:not(.is-compact-3col) tbody td.is-col-qty {\n  text-align: right !important;\n  align-self: center;\n}\n\n.pq-vd-shell.is-narrow .pq-vd-table:not(.is-compact-3col) tbody td.is-col-act {\n  grid-column: 1 / -1;\n  padding-top: 4px !important;\n  border-top: 1px dashed var(--pq-vd-border-soft);\n}\n\n.pq-vd-shell.is-narrow .pq-vd-act-cell {\n  width: 100%;\n  justify-content: flex-end;\n}\n\n/* Short Y-Axis Responsive Rules (height-only: never caps tall narrow desktop windows) */\n@media (max-height: 620px) {\n  .pq-vd-shell {\n    height: auto;\n    max-height: none;\n    min-height: 0;\n    overflow-x: clip;\n    overflow-y: visible;\n    gap: 4px;\n  }\n\n  .pq-vd-body,\n  .pq-vd-card,\n  .pq-vd-card.is-grow,\n  .pq-vd-dual,\n  .pq-vd-sell-split,\n  .pq-vd-sell-workspace {\n    flex: none;\n    height: auto;\n    max-height: none;\n    min-height: 0;\n    min-width: 0;\n    max-width: 100%;\n    overflow-x: clip;\n    overflow-y: visible;\n  }\n\n  .pq-vd-scroll {\n    flex: none;\n    min-height: 160px;\n    max-height: clamp(220px, 52dvh, 440px);\n    overflow-y: auto;\n    -webkit-overflow-scrolling: touch;\n  }\n\n  .pq-vd-chip-strip {\n    flex: 1 1 100%;\n    width: 100%;\n    min-width: 0;\n    max-width: 100%;\n    flex-wrap: nowrap;\n    overflow-x: auto;\n    overscroll-behavior-x: contain;\n    -webkit-overflow-scrolling: touch;\n    padding-bottom: 2px;\n  }\n\n  .pq-vd-chip-strip > * {\n    flex: 0 0 auto;\n  }\n\n  .pq-vd-card-foot {\n    position: sticky;\n    bottom: 0;\n    z-index: 6;\n  }\n\n  .pq-vd-modal {\n    max-height: 92dvh;\n    padding: 7px 9px;\n  }\n}\n\n@media (max-width: 780px) {\n  .pq-vd-title {\n    display: none;\n  }\n\n  .pq-vd-header {\n    padding: 4px 6px;\n    gap: 4px 6px;\n  }\n\n  .pq-vd-chip-strip {\n    flex: 1 1 100%;\n    width: 100%;\n    min-width: 0;\n    max-width: 100%;\n    flex-wrap: nowrap;\n    overflow-x: auto;\n    overscroll-behavior-x: contain;\n    -webkit-overflow-scrolling: touch;\n    padding-bottom: 2px;\n  }\n\n  .pq-vd-chip-strip > * {\n    flex: 0 0 auto;\n  }\n\n  .pq-vd-modal {\n    max-height: 92dvh;\n    padding: 7px 9px;\n  }\n\n  .pq-vd-mobile-switch {\n    display: grid;\n  }\n\n  .pq-vd-dual {\n    grid-template-columns: minmax(0, 1fr);\n  }\n\n  .pq-vd-dual.is-mob-bag .pq-vd-card.is-cart-pane {\n    display: none;\n  }\n\n  .pq-vd-dual.is-mob-cart .pq-vd-card.is-bag-pane {\n    display: none;\n  }\n\n  .pq-vd-search-wrap {\n    flex: 1 1 100%;\n    min-width: 0;\n    width: 100%;\n  }\n\n  .pq-vd-filter-row > select {\n    flex: 1 1 calc(50% - 4px);\n    min-width: 0;\n    max-width: 100%;\n  }\n\n  .pq-vd-listing-row {\n    grid-template-columns: minmax(0, 1fr);\n    gap: 5px;\n  }\n\n  .pq-vd-listing-side {\n    justify-content: space-between;\n    padding-top: 4px;\n    border-top: 1px dashed var(--pq-vd-border-soft);\n  }\n\n  .pq-vd-price-col {\n    align-items: flex-start;\n  }\n\n  .pq-vd-table:not(.is-compact-3col),\n  .pq-vd-table.is-nested {\n    min-width: 0;\n    max-width: none;\n    width: 100%;\n    margin: 0;\n    display: block;\n  }\n\n  .pq-vd-table:not(.is-compact-3col) thead {\n    display: none;\n  }\n\n  .pq-vd-table:not(.is-compact-3col) tbody {\n    display: block;\n  }\n\n  .pq-vd-table:not(.is-compact-3col) tbody tr {\n    display: grid;\n    grid-template-columns: minmax(0, 1fr) auto;\n    gap: 4px 8px;\n    padding: 6px;\n    border-bottom: 1px solid var(--pq-vd-border-soft);\n  }\n\n  .pq-vd-table:not(.is-compact-3col) tbody tr:last-child {\n    border-bottom: 0;\n  }\n\n  .pq-vd-table:not(.is-compact-3col) tbody td {\n    display: block;\n    padding: 0 !important;\n    max-width: none !important;\n    text-align: left !important;\n    border-bottom: 0 !important;\n  }\n\n  .pq-vd-table:not(.is-compact-3col) tbody td.is-col-item {\n    grid-column: 1 / -1;\n  }\n\n  .pq-vd-table:not(.is-compact-3col) tbody td.is-col-price {\n    align-self: center;\n  }\n\n  .pq-vd-table:not(.is-compact-3col) tbody td.is-col-qty {\n    text-align: right !important;\n    align-self: center;\n  }\n\n  .pq-vd-table:not(.is-compact-3col) tbody td.is-col-act {\n    grid-column: 1 / -1;\n    padding-top: 4px !important;\n    border-top: 1px dashed var(--pq-vd-border-soft);\n  }\n\n  .pq-vd-act-cell {\n    width: 100%;\n    justify-content: flex-end;\n  }\n}\n\n/* Keep the main tabs and the list switch accessible while browsing on phones. */\n.pq-vd-shell .pq-vd-fold { display: none; }\n.pq-vd-shell.is-narrow .pq-vd-fold { display: inline-flex; }\n.pq-vd-shell.is-narrow.is-browse-folded .pq-vd-head-r,\n.pq-vd-shell.is-narrow.is-browse-folded .pq-vd-town-pill,\n.pq-vd-shell.is-narrow.is-browse-folded .pq-vd-filter-card,\n.pq-vd-shell.is-narrow.is-browse-folded .pq-vd-card-head > .pq-vd-card-tools:last-child {\n  display: none;\n}\n.pq-vd-shell.is-narrow.is-browse-folded.is-compact-scroll .pq-vd-scroll {\n  max-height: 75dvh;\n}";
      (document.head || document.documentElement).appendChild(style);
    }

    const IDB_CACHE_NAME = "pq-tm-vending-cache";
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
            if (!req.result.objectStoreNames.contains(IDB_CACHE_STORE)) req.result.createObjectStore(IDB_CACHE_STORE);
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
            if (!req.result.objectStoreNames.contains(IDB_CACHE_STORE)) req.result.createObjectStore(IDB_CACHE_STORE);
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
        if (saved && saved.schemaVersion === CATALOG_SCHEMA_VERSION && saved.catalogs) memoryCache = saved;
        const quickPackState = await readLocalResourcePackIndex(memoryCache?.watchManifest || {});
        if (
          !forceRefresh
          && memoryCache
          && memoryCache.schemaVersion === CATALOG_SCHEMA_VERSION
          && memoryCache.builtAt
          && Date.now() - (memoryCache.checkedAt || 0) < CATALOG_CHECK_TTL_MS
          && memoryCache.packSig === quickPackState.packSig
          && memoryCache.catalogs?.dropCatalog?.items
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
        const assetKey = [CATALOG_SCHEMA_VERSION, assets.packFile, assets.gameplayFile, packState.packSig].join("|");
        if (
          !forceRefresh
          && memoryCache
          && memoryCache.schemaVersion === CATALOG_SCHEMA_VERSION
          && memoryCache.assetKey === assetKey
          && memoryCache.catalogs?.dropCatalog?.items
        ) {
          memoryCache = { ...memoryCache, checkedAt: Date.now(), watchManifest };
          void idbWrite(IDB_CACHE_KEY, memoryCache);
          return memoryCache;
        }

        const packText = await fetch(`/assets/${assets.packFile}`, { cache: "default", credentials: "same-origin" }).then((r) => {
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


      // [Module 2/2] vending-enhancer.js
// PQ小助手：手推車與攤位頁面全面重製（逛攤位搜尋／書籤／自動補全／比價、手推車雙欄快選、開攤查市價／試算扣稅／範本、收購商店身上有貨自動匹配與範本）
// 支援經典版與新版（UI2）及手機窄螢幕／短視窗，保留一鍵切換原版介面。
(function (root) {
  "use strict";

  const VEND_TAX_THRESHOLD = 1000000;
  const VEND_TAX_BPS = 300; // 3%
  const NEW_STALL_COOLDOWN_MS = 30000;
  const MAX_CART_PUT_BATCH = 100;
  const MAX_BUY_STORE_ITEMS = 5;
  const MAX_STACK = 30000;
  const MAX_PRICE = 100000000000;
  const WARP_FEE_TOWN = 1000;
  const WARP_FEE_FREE_MAX_LV = 50;
  const BLUE_GEMSTONE_ID = 717;
  const BLUE_GEMSTONE_PRICE = 600;
  const WARP_PORTAL_SKILL = "AL_WARP";

  const ORE_RECIPES = [
    { toId: 984, oreId: 756, fallbackTo: "神之金屬", fallbackOre: "神之金屬原石" },
    { toId: 985, oreId: 757, fallbackTo: "鋁", fallbackOre: "鋁原石" },
  ];

  const CART_RENT_FEES = {
    alberta: 850,
    aldebaran: 600,
    amatsu: 700,
    ayothaya: 700,
    comodo: 1000,
    einbech: 850,
    einbroch: 800,
    geffen: 750,
    gonryun: 700,
    izlude: 820,
    hugel: 800,
    rachel: 800,
    lighthalzen: 800,
    louyang: 700,
    moc_ruins: 1200,
    morocc: 930,
    pay_arche: 1200,
    payon: 930,
    prontera: 800,
    yuno: 800,
  };

  const FALLBACK_TOWNS = [
    ["prontera", "普隆德拉"],
    ["geffen", "吉芬"],
    ["morocc", "夢羅克"],
    ["payon", "斐揚"],
    ["alberta", "艾爾貝塔"],
    ["izlude", "依斯魯得"],
    ["aldebaran", "艾爾帕蘭"],
    ["comodo", "克魔島"],
    ["yuno", "朱諾"],
    ["amatsu", "天津"],
    ["gonryun", "崑崙"],
    ["louyang", "洛陽"],
    ["ayothaya", "哎喲泰雅"],
    ["einbroch", "艾音布羅克"],
    ["einbech", "艾音貝赫"],
    ["lighthalzen", "里希塔樂鎮"],
    ["hugel", "毀葛"],
    ["rachel", "拉赫"],
    ["veins", "菲音斯"],
    ["umbala", "汶巴拉"],
    ["niflheim", "尼芙菲姆"],
    ["moscovia", "莫斯科比亞"],
    ["xmas", "薑餅城"],
    ["jawaii", "爪哇夷"],
  ];

  const FALLBACK_TOWN_MAP = Object.fromEntries(FALLBACK_TOWNS);

  function resolveBrowseTownMapId({ overrideTown = "", curMapId = "", savedTown = "", isTownFn = null } = {}) {
    const check = typeof isTownFn === "function"
      ? isTownFn
      : (id) => Boolean(id && Object.prototype.hasOwnProperty.call(FALLBACK_TOWN_MAP, String(id)));
    if (overrideTown && check(overrideTown)) return String(overrideTown);
    if (curMapId && check(curMapId)) return String(curMapId);
    if (savedTown && check(savedTown)) return String(savedTown);
    return "prontera";
  }

  function computeTownWarpInfo(targetMapId, snapshot) {
    const mapId = String(targetMapId || "");
    const curMapId = String(snapshot?.mapId || "");
    const sameMap = Boolean(mapId && curMapId && mapId === curMapId);
    const dead = snapshot?.activity === "dead";
    if (!mapId) return { sameMap: false, fee: 0, portalReady: false, label: "", blocker: "找不到目標城鎮" };
    if (sameMap) return { sameMap: true, fee: 0, portalReady: false, label: "已在當地", blocker: "" };

    const baseLv = Number(snapshot?.character?.baseLv || 0);
    const saveMap = String(snapshot?.saveMap || "");
    const zeny = Number(snapshot?.character?.zeny ?? Infinity);
    const isSave = Boolean(saveMap && saveMap === mapId);
    const rawFee = (baseLv > 0 && baseLv <= WARP_FEE_FREE_MAX_LV) || isSave ? 0 : WARP_FEE_TOWN;

    const lv = Math.min(4, Math.floor(Number(snapshot?.character?.skills?.[WARP_PORTAL_SKILL] ?? 0)));
    const slotCount = Math.max(0, Math.min(3, lv - 1));
    const usableMemo = (Array.isArray(snapshot?.warpMemo) ? snapshot.warpMemo : []).slice(0, slotCount).filter(Boolean);
    const gems = (Array.isArray(snapshot?.inventory) ? snapshot.inventory : [])
      .filter((st) => Number(st?.itemId) === BLUE_GEMSTONE_ID)
      .reduce((acc, st) => acc + (Number(st?.qty) || 0), 0);
    const portalReady = rawFee > BLUE_GEMSTONE_PRICE
      && snapshot?.config?.autoWarpPortal !== false
      && !dead
      && lv >= 2
      && usableMemo.includes(mapId)
      && gems > 0;

    const fee = portalReady ? 0 : rawFee;
    const label = portalReady
      ? "傳送之陣（免 Zeny）"
      : fee <= 0
        ? (isSave ? "免費（儲存點）" : "免費")
        : `${fee.toLocaleString()} z`;

    let blocker = "";
    if (dead) blocker = "角色死亡狀態無法傳送";
    else if (!portalReady && Number.isFinite(zeny) && fee > zeny) blocker = `身上 Zeny 不足傳送費（${fee.toLocaleString()} z）`;

    return { sameMap: false, fee, portalReady, label, blocker };
  }

  function getCartRentFee(mapId) {
    const fee = CART_RENT_FEES[String(mapId || "")];
    return Number.isFinite(fee) && fee > 0 ? fee : 0;
  }

  function getReturnCartBlocker(snapshot) {
    if (!snapshot?.cart) return "尚未租用手推車";
    if (snapshot.vend || snapshot.buyStore) return "要先收攤、收掉收購商店才能歸還。";
    if (Array.isArray(snapshot.cart.items) && snapshot.cart.items.length > 0) return "要先把手推車清空才能歸還。";
    return "";
  }

  const STORAGE_CATEGORIES = [
    { id: "all", label: "全部" },
    { id: "consumable", label: "消耗品" },
    { id: "weapon", label: "武器" },
    { id: "shield", label: "盾牌" },
    { id: "head", label: "頭飾" },
    { id: "armor", label: "鎧甲" },
    { id: "garment", label: "披肩" },
    { id: "shoes", label: "鞋子" },
    { id: "accessory", label: "飾品" },
    { id: "ammo", label: "箭矢" },
    { id: "card", label: "卡片" },
    { id: "material", label: "材料" },
    { id: "etc", label: "其他" },
  ];

  const VENDING_KINDS = [
    {
      id: "card",
      name: "卡片",
      parts: [
        { id: "card:weapon", name: "插在武器" },
        { id: "card:shield", name: "插在盾牌" },
        { id: "card:armor", name: "插在鎧甲" },
        { id: "card:garment", name: "插在披肩" },
        { id: "card:shoes", name: "插在鞋子" },
        { id: "card:headgear", name: "插在頭飾" },
        { id: "card:accessory", name: "插在飾品" },
      ],
    },
    {
      id: "weapon",
      name: "武器",
      parts: [
        { id: "weapon:dagger", name: "短劍" },
        { id: "weapon:1hSword", name: "單手劍" },
        { id: "weapon:2hSword", name: "雙手劍" },
        { id: "weapon:1hSpear", name: "單手矛" },
        { id: "weapon:2hSpear", name: "雙手矛" },
        { id: "weapon:1hAxe", name: "單手斧" },
        { id: "weapon:2hAxe", name: "雙手斧" },
        { id: "weapon:mace", name: "鈍器" },
        { id: "weapon:2hMace", name: "雙手鈍器" },
        { id: "weapon:staff", name: "手杖" },
        { id: "weapon:2hStaff", name: "雙手杖" },
        { id: "weapon:bow", name: "弓" },
        { id: "weapon:knuckle", name: "拳套" },
        { id: "weapon:instrument", name: "樂器" },
        { id: "weapon:whip", name: "鞭子" },
        { id: "weapon:book", name: "書" },
        { id: "weapon:katar", name: "拳刃" },
        { id: "weapon:revolver", name: "左輪手槍" },
        { id: "weapon:rifle", name: "來福槍" },
        { id: "weapon:shotgun", name: "霰彈槍" },
        { id: "weapon:gatling", name: "格林機關槍" },
        { id: "weapon:grenade", name: "榴彈發射器" },
        { id: "weapon:huuma", name: "風魔飛鏢" },
      ],
    },
    {
      id: "armor",
      name: "防具",
      parts: [
        { id: "slot:headTop", name: "頭上" },
        { id: "slot:headMid", name: "頭中" },
        { id: "slot:headLow", name: "頭下" },
        { id: "slot:armor", name: "鎧甲" },
        { id: "slot:shield", name: "盾牌" },
        { id: "slot:garment", name: "披肩" },
        { id: "slot:shoes", name: "鞋子" },
      ],
    },
    { id: "accessory", name: "飾品", parts: [] },
    { id: "consumable", name: "消耗品", parts: [] },
    { id: "ammo", name: "箭矢與彈藥", parts: [] },
    { id: "material", name: "材料", parts: [] },
    { id: "pet", name: "寵物蛋與寵物用品", parts: [] },
    { id: "etc", name: "其他", parts: [] },
  ];

  const BUYING_KINDS = [
    { id: "material", name: "材料" },
    { id: "consumable", name: "消耗品" },
    { id: "card", name: "卡片" },
    { id: "ammo", name: "箭矢與彈藥" },
    { id: "pet", name: "寵物蛋與寵物用品" },
    { id: "etc", name: "其他" },
  ];

  const REFINE_SUPPORTED_KINDS = new Set(["weapon", "armor"]);
  const RETRYABLE_CODES = new Set(["REVISION_CONFLICT", "RATE_LIMITED", "CONFLICT", "LOCK_TIMEOUT", "TRY_AGAIN", "BUSY"]);
  const ITEM_ICON_PATH_RE = /^\/?client\/item\/(\d+)\.(png|webp|jpg|jpeg)$/i;
  const ITEM_DETAIL_ART_PATH_RE = /^\/?client\/(collection|card)\/(\d+)\.(png|webp|jpg|jpeg)$/i;

  function mimeFromImageExt(ext) {
    const e = String(ext || "").toLowerCase();
    if (e === "webp") return "image/webp";
    if (e === "jpg" || e === "jpeg") return "image/jpeg";
    return "image/png";
  }

  function toAssetBlob(raw, mimeType = "image/png") {
    if (!raw || typeof Blob === "undefined") return null;
    if (raw instanceof Blob) {
      if (!raw.size) return null;
      return raw.type ? raw : raw.slice(0, raw.size, mimeType);
    }
    if (raw instanceof Uint8Array || raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) {
      const b = new Blob([raw], { type: mimeType });
      return b.size ? b : null;
    }
    if (typeof raw === "object") {
      if (raw.blob instanceof Blob) {
        if (!raw.blob.size) return null;
        return raw.blob.type ? raw.blob : raw.blob.slice(0, raw.blob.size, mimeType);
      }
      if (raw.bytes) {
        const b = new Blob([raw.bytes], { type: raw.type || mimeType });
        return b.size ? b : null;
      }
    }
    return null;
  }

  function collectPackAssets({ baseRecord = null, watchEntries = [] } = {}) {
    const icons = new Map();
    const detailArt = new Map();

    const addPath = (p, getter) => {
      const mIcon = p.match(ITEM_ICON_PATH_RE);
      if (mIcon) {
        const id = Number(mIcon[1]);
        if (Number.isInteger(id) && id > 0 && !icons.has(id)) icons.set(id, getter);
        return;
      }
      const mArt = p.match(ITEM_DETAIL_ART_PATH_RE);
      if (mArt) {
        const key = `${mArt[1].toLowerCase()}:${Number(mArt[2])}`;
        if (!detailArt.has(key)) detailArt.set(key, getter);
      }
    };

    if (baseRecord && baseRecord.enabled !== false) {
      const rawSource = baseRecord.files ?? baseRecord.data ?? null;
      const pairs = rawSource instanceof Map
        ? rawSource.entries()
        : (rawSource && typeof rawSource === "object" ? Object.entries(rawSource) : []);
      for (const [p, raw] of pairs) {
        if (typeof p !== "string") continue;
        const ext = p.slice(p.lastIndexOf(".") + 1);
        const mime = mimeFromImageExt(ext);
        addPath(p, () => toAssetBlob(raw, mime));
      }
    }

    const sortedWatch = (Array.isArray(watchEntries) ? watchEntries : [])
      .slice()
      .sort((a, b) => String(a?.group || "").localeCompare(String(b?.group || "")));
    for (const w of sortedWatch) {
      const archive = w?.archive;
      const table = w?.indexTable;
      if (!archive || typeof archive.slice !== "function" || !table || typeof table !== "object") continue;
      for (const [p, range] of Object.entries(table)) {
        if (!Array.isArray(range) || range.length < 2) continue;
        const start = Number(range[0]);
        const size = Number(range[1]);
        if (!Number.isFinite(start) || !Number.isFinite(size) || start < 0 || size <= 0) continue;
        const ext = String(p).slice(String(p).lastIndexOf(".") + 1);
        const mime = mimeFromImageExt(ext);
        addPath(String(p), () => archive.slice(start, start + size, mime));
      }
    }

    return { icons, detailArt };
  }

  function toWeight10(w) {
    return Math.round((Number(w) || 0) * 10);
  }

  function formatWeight(weight10) {
    const val = (Number(weight10) || 0) / 10;
    return Number.isInteger(val) ? val.toLocaleString() : val.toLocaleString(undefined, { maximumFractionDigits: 1 });
  }

  function formatZenyShort(n) {
    const v = Number(n) || 0;
    if (v >= 1e8) return `${(v / 1e8).toFixed(v % 1e8 === 0 ? 0 : 2).replace(/\.?0+$/, "")}億`;
    if (v >= 1e4) return `${(v / 1e4).toFixed(v % 1e4 === 0 ? 0 : 1).replace(/\.?0+$/, "")}萬`;
    return v.toLocaleString();
  }

  function describePriceDisplay(price) {
    const v = Math.max(0, Math.floor(Number(price) || 0));
    const exact = `${v.toLocaleString()} z`;
    let tier = "base";
    if (v >= 1e8) tier = "yi";
    else if (v >= 1e7) tier = "qianwan";
    else if (v >= 1e6) tier = "baiwan";
    else if (v >= 1e4) tier = "wan";

    let zh = exact;
    if (v >= 1e8) {
      const yi = Math.floor(v / 1e8);
      const remAfterYi = v % 1e8;
      if (remAfterYi === 0) {
        zh = `${yi.toLocaleString()}億 z`;
      } else if (remAfterYi % 1e6 === 0) {
        const dec = (v / 1e8).toFixed(2).replace(/\.?0+$/, "");
        zh = `${dec}億 z`;
      } else {
        const wan = Math.floor(remAfterYi / 1e4);
        const tail = remAfterYi % 1e4;
        zh = `${yi.toLocaleString()}億${wan > 0 ? `${wan.toLocaleString()}萬` : ""}${tail > 0 ? tail.toLocaleString() : ""} z`;
      }
    } else if (v >= 1e4) {
      const wan = Math.floor(v / 1e4);
      const tail = v % 1e4;
      if (tail === 0) {
        zh = `${wan.toLocaleString()}萬 z`;
      } else if (tail % 1000 === 0 && v < 1e7) {
        const dec = (v / 1e4).toFixed(1).replace(/\.0$/, "");
        zh = `${dec}萬 z`;
      } else {
        zh = `${wan.toLocaleString()}萬${tail.toLocaleString()} z`;
      }
    }

    const unit = tier === "base" ? "" : zh.replace(/\s*z$/, "");
    return { exact, zh, unit, tier };
  }

  function formatPriceByMode(price, mode = "num") {
    const d = describePriceDisplay(price);
    return mode === "zh" ? d.zh : d.exact;
  }

  function formatOpenedAgo(ts) {
    const mins = Math.max(0, Math.floor((Date.now() - (Number(ts) || 0)) / 60000));
    if (mins < 1) return "剛剛開攤";
    if (mins < 60) return `${mins} 分鐘前`;
    if (mins < 1440) return `${Math.floor(mins / 60)} 小時前`;
    return `${Math.floor(mins / 1440)} 天前`;
  }

  function formatLogTime(ts) {
    if (!ts || !(Number(ts) > 0)) return "—";
    try {
      return new Date(Number(ts)).toLocaleString("zh-TW", {
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
    } catch {
      return "—";
    }
  }

  function getSocketedCardIds(item) {
    if (!Array.isArray(item?.cards)) return [];
    return item.cards.map((c) => Number(c)).filter((id) => Number.isInteger(id) && id > 0);
  }

  function mergeHeldItemsIntoMap(targetMap, ...sources) {
    let added = false;
    for (const src of sources) {
      const list = Array.isArray(src) ? src : (Array.isArray(src?.heldItems) ? src.heldItems : null);
      if (!list) continue;
      for (const def of list) {
        const id = Number(def?.id);
        if (!Number.isInteger(id) || id <= 0) continue;
        targetMap.set(id, def);
        added = true;
      }
    }
    return added;
  }

  function getItemMeta(itemId, catalogs) {
    const idNum = Number(itemId);
    const idStr = String(itemId);
    const dropEntry = catalogs?.dropCatalog?.items?.[idStr];
    const det = catalogs?.itemDetails?.[idStr] || null;
    const held = catalogs?.heldItemsById instanceof Map
      ? catalogs.heldItemsById.get(idNum) || null
      : (catalogs?.heldItemsById?.[idStr] || null);

    const mailName = catalogs?.mailItems?.names?.[idStr];
    const mailCat = catalogs?.mailItems?.categories?.[idStr];
    const weight = Number.isFinite(Number(catalogs?.marketWeights?.[idStr]))
      ? Number(catalogs.marketWeights[idStr])
      : (Array.isArray(dropEntry)
        ? Number(dropEntry[3]) || 0
        : (Number.isFinite(Number(held?.weight)) ? Number(held.weight) : 0));
    const name = String(mailName || (Array.isArray(dropEntry) ? dropEntry[0] : "") || held?.name || `#${idStr}`);
    const category = String(mailCat || (Array.isArray(dropEntry) ? dropEntry[1] : "") || held?.category || "etc");
    const sell = Array.isArray(dropEntry)
      ? (Number(dropEntry[2]) || 0)
      : (Number.isFinite(Number(held?.sell)) ? Number(held.sell) : 0);
    const cardSlots = [catalogs?.marketSlots?.[idStr], held?.cardSlots, det?.cardSlots, dropEntry?.[4]]
      .find(n => Number.isInteger(n) && n >= 0) ?? null;
    const slots = Array.isArray(det?.slots)
      ? det.slots
      : (Array.isArray(held?.slots) ? held.slots.map(String) : []);
    const noTrade = Boolean(det?.noTrade ?? held?.noTrade ?? (Array.isArray(catalogs?.mailItems?.noTradeIds) && catalogs.mailItems.noTradeIds.includes(idNum)));
    const noSell = Boolean(det?.noSell ?? held?.noSell);
    const iconId = Number(held?.iconId ?? held?.orig ?? held?.of ?? 0) || idNum;

    return {
      id: idNum,
      iconId,
      name,
      category,
      sell,
      weight,
      cardSlots,
      slots,
      noTrade,
      noSell,
      desc: det?.desc || held?.desc || "",
      atk: det?.atk ?? held?.atk ?? null,
      def: det?.def ?? held?.def ?? null,
      wLv: det?.wLv ?? held?.weaponLevel ?? 0,
      ele: det?.ele || held?.element || "",
      slotType: det?.slotType || held?.slotType || "",
      refineable: Boolean(det?.refineable ?? held?.refineable),
    };
  }

  function classifyCategory(meta) {
    if (!meta) return "etc";
    if (meta.category !== "equipment") {
      return ["consumable", "ammo", "card", "material", "etc"].includes(meta.category) ? meta.category : "etc";
    }
    const slots = Array.isArray(meta.slots) ? meta.slots : [];
    const hasPrefix = (p) => slots.some((s) => String(s).startsWith(p));
    if (hasPrefix("weapon")) return "weapon";
    if (hasPrefix("shield")) return "shield";
    if (hasPrefix("head")) return "head";
    if (hasPrefix("armor")) return "armor";
    if (hasPrefix("garment")) return "garment";
    if (hasPrefix("shoes")) return "shoes";
    return "accessory";
  }

  function resolveCardNames(item, catalogs) {
    const ids = getSocketedCardIds(item);
    if (!ids.length) return [];
    const counts = new Map();
    for (const cid of ids) counts.set(cid, (counts.get(cid) || 0) + 1);
    return [...counts.entries()].map(([cid, n]) => {
      const nm = getItemMeta(cid, catalogs).name;
      return n > 1 ? `${nm}×${n}` : nm;
    });
  }

  function equipmentLabel(name, meta) {
    if (meta.category !== "equipment") return name;
    const match = name.match(/\s*\[(\d+)\]$/);
    const count = meta.cardSlots ?? match?.[1] ?? "?";
    return name.slice(0, match?.index ?? name.length) + " [" + count + "]";
  }

  function formatItemLabel(item, catalogs, legacyPriceKey = false) {
    const meta = getItemMeta(item.itemId, catalogs);
    const baseName = item.name && meta.name.startsWith("#") ? item.name : meta.name;
    const refine = Number(item.refine) > 0 ? `+${item.refine} ` : "";
    // Existing saved prices and templates use the original label without [0].
    const display = legacyPriceKey
      ? baseName + (meta.category === "equipment" && meta.cardSlots > 0 ? ` [${meta.cardSlots}]` : "")
      : equipmentLabel(baseName, meta);
    const flags = [
      item.unidentified && "未鑑定",
      item.broken && "損壞",
    ].filter(Boolean);
    const suffix = flags.length ? `（${flags.join("、")}）` : "";
    return `${refine}${display}${suffix}`;
  }

  function itemPriceSig(item, catalogs) {
    return `${Number(item.itemId)}:${formatItemLabel(item, catalogs, true)}`;
  }

  // Matches playpq.com BD(): 3% tax on items with unit price >= 1,000,000 Zeny
  function computeVendTax(lines) {
    let total = 0;
    let taxable = 0;
    for (const line of Array.isArray(lines) ? lines : []) {
      const qty = Math.floor(Number(line?.qty) || 0);
      const price = Math.floor(Number(line?.price) || 0);
      if (qty > 0 && price > 0) {
        const sub = qty * price;
        total += sub;
        if (price >= VEND_TAX_THRESHOLD) taxable += sub;
      }
    }
    const tax = Math.floor((taxable * VEND_TAX_BPS) / 10000);
    return { total, tax, received: total - tax };
  }

  function buildVendingSearchUrl(params, offset = 0) {
    const p = params || {};
    const sp = new URLSearchParams();
    const q = String(p.q || "").trim();
    if (q) sp.set("q", q);
    if (p.kind) sp.set("kind", p.kind);
    if (p.kind && p.part) sp.set("part", p.part);
    if (p.order === "desc") sp.set("order", "desc");
    if (p.cards) sp.set("cards", "1");
    if (Number(p.refine) > 0 && REFINE_SUPPORTED_KINDS.has(p.kind)) {
      sp.set("refine", String(Math.floor(Number(p.refine))));
    }
    if (Number(offset) > 0) sp.set("offset", String(Math.floor(Number(offset))));
    return `/api/vending?${sp.toString()}`;
  }

  function buildBuyingSearchUrl(q, kind) {
    const sp = new URLSearchParams();
    const cleanQ = String(q || "").trim();
    if (cleanQ) sp.set("q", cleanQ);
    if (kind) sp.set("kind", kind);
    return `/api/buying?${sp.toString()}`;
  }

  function suggestItemNames(query, catalogs, limit = 10) {
    const raw = String(query || "").trim().toLowerCase();
    if (!raw) return [];
    const seen = new Set();
    const prefixHits = [];
    const subHits = [];
    const dropItems = catalogs?.dropCatalog?.items || {};
    const mailNames = catalogs?.mailItems?.names || {};

    const consider = (id, name, category, slots) => {
      const idNum = Number(id);
      if (!Number.isInteger(idNum) || idNum <= 0 || !name) return;
      const cleanName = String(name);
      const count = catalogs?.marketSlots?.[idNum] ?? slots ?? null;
      const dedupeKey = `${cleanName}|${count ?? "?"}`;
      if (seen.has(dedupeKey)) return;
      const low = cleanName.toLowerCase();
      const idStr = String(idNum);
      if (low.startsWith(raw) || idStr === raw) {
        seen.add(dedupeKey);
        prefixHits.push({ id: idNum, name: cleanName, category: String(category || "etc"), cardSlots: count });
      } else if (low.includes(raw)) {
        seen.add(dedupeKey);
        subHits.push({ id: idNum, name: cleanName, category: String(category || "etc"), cardSlots: count });
      }
    };

    for (const [idStr, row] of Object.entries(dropItems)) {
      if (!Array.isArray(row)) continue;
      consider(idStr, mailNames[idStr] || row[0], row[1], row[4]);
    }
    if (catalogs?.heldItemsById instanceof Map) {
      for (const [id, def] of catalogs.heldItemsById.entries()) {
        consider(id, def?.name, def?.category, def?.cardSlots);
      }
    }

    prefixHits.sort((a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name, "zh-Hant"));
    subHits.sort((a, b) => a.name.length - b.name.length || a.name.localeCompare(b.name, "zh-Hant"));
    return [...prefixHits, ...subHits].slice(0, limit);
  }

  function summarizeMarketPrices(shops, { selfVendorId = null, itemId = null, refine = null, cardCount = null, townMapId = "" } = {}) {
    const prices = [];
    const townPrices = [];
    let totalQty = 0;
    let listingCount = 0;

    for (const shop of Array.isArray(shops) ? shops : []) {
      if (selfVendorId != null && String(shop.vendorId) === String(selfVendorId)) continue;
      for (const it of Array.isArray(shop.items) ? shop.items : []) {
        if (itemId != null && Number(it.itemId) !== Number(itemId)) continue;
        if (refine != null && Number(it.refine || 0) !== Number(refine)) continue;
        if (cardCount != null && getSocketedCardIds(it).length !== Number(cardCount)) continue;
        const p = Number(it.price) || 0;
        const q = Number(it.qty) || 0;
        if (p <= 0 || q <= 0) continue;
        prices.push(p);
        if (townMapId && shop.mapId === townMapId) townPrices.push(p);
        totalQty += q;
        listingCount += 1;
      }
    }
    if (!prices.length) return null;
    prices.sort((a, b) => a - b);
    townPrices.sort((a, b) => a - b);
    const mid = Math.floor(prices.length / 2);
    const median = prices.length % 2 === 1 ? prices[mid] : Math.round((prices[mid - 1] + prices[mid]) / 2);
    return {
      min: prices[0],
      median,
      max: prices[prices.length - 1],
      townMin: townPrices.length ? townPrices[0] : null,
      totalQty,
      listingCount,
    };
  }

  // Matches playpq.com FD(): only clean stacks with no extra properties can be sold to buying stores (supports both bag uid and storage sid)
  function isCleanBuyStoreStack(stack) {
    if (!stack || typeof stack !== "object") return false;
    for (const [k, v] of Object.entries(stack)) {
      if (k === "uid" || k === "sid" || k === "itemId" || k === "qty") continue;
      if (v == null || v === false || v === 0 || (Array.isArray(v) && v.length === 0)) continue;
      return false;
    }
    return true;
  }

  function extractApiError(body, fallback = "操作失敗") {
    const errObj = body && typeof body.error === "object" && body.error !== null ? body.error : null;
    const code = String(errObj?.code || body?.code || "").trim();
    const candidates = [
      errObj?.message,
      errObj?.detail,
      body?.message,
      typeof body?.error === "string" ? body.error : "",
      body?.detail,
      code,
    ];
    for (const c of candidates) {
      if (typeof c === "string" && c.trim()) return { code, message: c.trim() };
    }
    return { code, message: fallback };
  }

  function findSellableBagStacks(snapshot, itemId) {
    if (!snapshot || !Array.isArray(snapshot.inventory)) return [];
    const eqUids = new Set(Object.values(snapshot.equipment || {}).filter((u) => u != null));
    return snapshot.inventory
      .filter((it) => Number(it.itemId) === Number(itemId) && !eqUids.has(it.uid) && isCleanBuyStoreStack(it) && (Number(it.qty) || 0) > 0)
      .sort((a, b) => (Number(b.qty) || 0) - (Number(a.qty) || 0));
  }

  function findSellableBagStack(snapshot, itemId) {
    return findSellableBagStacks(snapshot, itemId)[0] || null;
  }

  function buildBuyingSellOrdersFromBag(snapshot, itemId, price, needQty) {
    let rem = Math.max(0, Math.floor(Number(needQty) || 0));
    const p = Math.max(0, Math.floor(Number(price) || 0));
    const id = Number(itemId);
    const orders = [];
    if (rem <= 0) return orders;
    for (const st of findSellableBagStacks(snapshot, id)) {
      if (rem <= 0) break;
      const avail = Math.floor(Number(st.qty) || 0);
      if (avail <= 0) continue;
      const take = Math.min(avail, rem);
      orders.push({ uid: st.uid, itemId: id, qty: take, price: p });
      rem -= take;
    }
    return orders;
  }

  function findSellableStorageStacks(storage, itemId) {
    if (!storage || !Array.isArray(storage.items)) return [];
    return storage.items
      .filter((it) => Number(it.itemId) === Number(itemId) && isCleanBuyStoreStack(it) && (Number(it.qty) || 0) > 0)
      .sort((a, b) => (Number(b.qty) || 0) - (Number(a.qty) || 0));
  }

  function getKafraStorageFee(snapshot, storage, overrideMapId = "") {
    const mapId = String(overrideMapId || snapshot?.mapId || "");
    if (!mapId || !storage?.fees || typeof storage.fees !== "object") return null;
    const f = storage.fees[mapId];
    return Number.isFinite(Number(f)) ? Number(f) : null;
  }

  function computeMaxSellToBuyingStore(bagQty, line, shopLimit) {
    const bq = Math.max(0, Math.floor(Number(bagQty) || 0));
    const lq = Math.max(0, Math.floor(Number(line?.qty) || 0));
    const price = Math.max(0, Math.floor(Number(line?.price) || 0));
    const lim = Math.max(0, Math.floor(Number(shopLimit) || 0));
    if (bq <= 0 || lq <= 0 || price <= 0) return 0;
    return Math.max(0, Math.min(bq, lq, Math.floor(lim / price)));
  }

  function planBuyingStoreSellFromBagAndStorage(snapshot, storage, shop, line, requestedQty, catalogs, { targetMapId = "" } = {}) {
    const destMapId = String(targetMapId || snapshot?.mapId || "");
    const needsWarp = Boolean(destMapId && destMapId !== String(snapshot?.mapId || ""));
    const warpInfo = needsWarp ? computeTownWarpInfo(destMapId, snapshot) : { sameMap: true, fee: 0, portalReady: false, label: "", blocker: "" };
    if (needsWarp && warpInfo.blocker) {
      return { ok: false, error: warpInfo.blocker, bagQty: 0, storageQty: 0, maxSellTotal: 0 };
    }
    const itemId = Number(line?.itemId);
    const price = Math.max(0, Math.floor(Number(line?.price) || 0));
    const shopCap = computeMaxSellToBuyingStore(Number.MAX_SAFE_INTEGER, line, shop?.limit);
    const bagStack = findSellableBagStack(snapshot, itemId);
    const bagQty = bagStack ? Math.floor(Number(bagStack.qty) || 0) : 0;
    const storageStacks = findSellableStorageStacks(storage, itemId);
    const storageQty = storageStacks.reduce((s, it) => s + (Math.floor(Number(it.qty) || 0)), 0);
    const kafraFee = getKafraStorageFee(snapshot, storage, destMapId);
    const canWithdrawStorage = kafraFee !== null && snapshot?.activity !== "dead" && storageQty > 0;
    const totalAvail = bagQty + (canWithdrawStorage ? storageQty : 0);
    const maxSellTotal = Math.min(totalAvail, shopCap);
    const sellQty = Math.min(Math.max(0, Math.floor(Number(requestedQty) || 0)), maxSellTotal);
    if (sellQty <= 0) {
      return { ok: false, error: "沒有可賣出的數量", bagQty, storageQty, maxSellTotal };
    }

    const fromBag = Math.min(sellQty, bagQty);
    const fromStorage = Math.max(0, sellQty - fromBag);
    const waves = [];

    if (fromStorage > 0) {
      if (kafraFee === null) {
        return { ok: false, error: "目標城鎮沒有卡普拉倉庫，無法從倉庫領出賣出。", bagQty, storageQty, maxSellTotal };
      }
      if (snapshot?.activity === "dead") {
        return { ok: false, error: "角色死亡狀態無法操作倉庫。", bagQty, storageQty, maxSellTotal };
      }
      const meta = getItemMeta(itemId, catalogs);
      const unitW10 = toWeight10(meta.weight);
      const invCount = Array.isArray(snapshot?.inventory) ? snapshot.inventory.length : 0;
      // After selling fromBag first, bag weight decreases by fromBag * unitW10, and if all bagQty is sold we free 1 slot
      const invCountAfterBagSell = invCount - (bagQty > 0 && fromBag === bagQty ? 1 : 0);
      const hasExistingCleanStack = bagQty > fromBag;
      if (!hasExistingCleanStack && invCountAfterBagSell >= 100) {
        return { ok: false, error: "背包格數已滿（100/100），無法從倉庫領出道具。", bagQty, storageQty, maxSellTotal };
      }
      const baseWeight10 = Math.max(0, toWeight10(snapshot?.weight ?? 0) - fromBag * unitW10);
      const maxWeight10 = toWeight10(snapshot?.derived?.weightMax ?? 0);
      const freeW10 = Math.max(0, maxWeight10 - baseWeight10);
      const maxPerWave = unitW10 > 0 ? Math.floor(freeW10 / unitW10) : fromStorage;
      if (maxPerWave < 1) {
        return { ok: false, error: "角色剩餘負重不足，連 1 個都無法從倉庫領出。", bagQty, storageQty, maxSellTotal };
      }

      // Slice storageStacks across waves respecting maxPerWave (each wave withdraws then sells immediately!)
      const pool = storageStacks.map((st) => ({ sid: st.sid, left: Math.floor(Number(st.qty) || 0) }));
      let remaining = fromStorage;
      while (remaining > 0) {
        let waveCap = Math.min(remaining, maxPerWave);
        const waveItems = [];
        let waveQty = 0;
        for (const p of pool) {
          if (waveCap <= 0) break;
          if (p.left <= 0) continue;
          const take = Math.min(p.left, waveCap);
          waveItems.push({ sid: p.sid, qty: take });
          p.left -= take;
          waveCap -= take;
          waveQty += take;
          remaining -= take;
        }
        if (waveQty <= 0) break;
        waves.push({ items: waveItems, qty: waveQty });
      }
    }

    const withdrawFeeTotal = waves.length * (kafraFee ?? 0);
    const taxInfo = computeVendTax([{ qty: sellQty, price }]);
    const zeny = Number(snapshot?.character?.zeny ?? 0);
    const upfrontNeed = warpInfo.fee + (waves.length > 0 && fromBag === 0 ? (kafraFee ?? 0) : 0);
    if (upfrontNeed > 0 && zeny < upfrontNeed) {
      return { ok: false, error: `身上 Zeny 不足支付前置費用（需 ${upfrontNeed.toLocaleString()} z）。`, bagQty, storageQty, maxSellTotal };
    }

    return {
      ok: true,
      itemId,
      price,
      sellQty,
      fromBag,
      fromStorage,
      bagQty,
      storageQty,
      maxSellTotal,
      waves,
      needsWarp,
      destMapId,
      warpFee: warpInfo.fee,
      warpLabel: warpInfo.label,
      kafraFee: kafraFee ?? 0,
      withdrawFeeTotal,
      total: taxInfo.total,
      tax: taxInfo.tax,
      received: taxInfo.received,
      netProfit: taxInfo.received - withdrawFeeTotal - warpInfo.fee,
    };
  }

  function listBuyingStoreMatches(snapshot, buyingShops, storage = null, { includeStorage = true } = {}) {
    const curMapId = String(snapshot?.mapId || "");
    const alive = snapshot?.activity !== "dead";
    const results = [];
    for (const shop of Array.isArray(buyingShops) ? buyingShops : []) {
      const sameTown = Boolean(curMapId && shop.mapId === curMapId);
      const kafraAtShop = includeStorage && alive && getKafraStorageFee(snapshot, storage, shop.mapId || curMapId) !== null;
      for (const line of Array.isArray(shop.items) ? shop.items : []) {
        const stack = findSellableBagStack(snapshot, line.itemId);
        const bagQty = stack ? Number(stack.qty) || 0 : 0;
        const stStacks = includeStorage ? findSellableStorageStacks(storage, line.itemId) : [];
        const storageQty = stStacks.reduce((s, it) => s + (Number(it.qty) || 0), 0);
        const maxSellBag = bagQty > 0 ? computeMaxSellToBuyingStore(bagQty, line, shop.limit) : 0;
        const maxSell = computeMaxSellToBuyingStore(bagQty + (kafraAtShop ? storageQty : 0), line, shop.limit);
        if (maxSell > 0) {
          results.push({ shop, line, bagQty, storageQty, maxSellBag, maxSell, sameTown });
        }
      }
    }
    return results.sort((a, b) => Number(b.sameTown) - Number(a.sameTown) || (b.line.price - a.line.price));
  }

  function listOpenBuyingCandidates(snapshot, catalogs) {
    const totals = new Map();
    const eqUids = new Set(Object.values(snapshot?.equipment || {}).filter((u) => u != null));
    for (const it of Array.isArray(snapshot?.inventory) ? snapshot.inventory : []) {
      if (eqUids.has(it.uid)) continue;
      totals.set(Number(it.itemId), (totals.get(Number(it.itemId)) || 0) + (Number(it.qty) || 0));
    }
    for (const it of Array.isArray(snapshot?.cart?.items) ? snapshot.cart.items : []) {
      totals.set(Number(it.itemId), (totals.get(Number(it.itemId)) || 0) + (Number(it.qty) || 0));
    }
    const list = [];
    for (const [id, held] of totals.entries()) {
      const meta = getItemMeta(id, catalogs);
      if (meta.category === "equipment" || meta.noTrade) continue;
      list.push({ itemId: id, held, meta, storageCategory: classifyCategory(meta) });
    }
    return list.sort((a, b) => a.meta.name.localeCompare(b.meta.name, "zh-Hant"));
  }

  function computeCartRemainingTakeQty(snapshot, itemId, stackQty, catalogs) {
    const meta = getItemMeta(itemId, catalogs);
    const unitW10 = toWeight10(meta.weight);
    const remW10 = Math.max(0, toWeight10(snapshot?.derived?.weightMax ?? 0) - toWeight10(snapshot?.weight ?? 0));
    if (unitW10 <= 0) return Math.max(0, Math.floor(Number(stackQty) || 0));
    return Math.max(0, Math.min(Math.floor(Number(stackQty) || 0), Math.floor(remW10 / unitW10)));
  }

  function listPurifiableOresInCart(cartItems, catalogs) {
    const byId = new Map();
    for (const it of Array.isArray(cartItems) ? cartItems : []) {
      if (it.locked) continue;
      byId.set(Number(it.itemId), (byId.get(Number(it.itemId)) || 0) + (Number(it.qty) || 0));
    }
    const out = [];
    for (const r of ORE_RECIPES) {
      const qty = byId.get(r.oreId) || 0;
      const maxMake = Math.floor(qty / 5);
      if (maxMake > 0) {
        const oreMeta = getItemMeta(r.oreId, catalogs);
        const toMeta = getItemMeta(r.toId, catalogs);
        out.push({
          ...r,
          oreQty: qty,
          maxMake,
          oreName: oreMeta.name.startsWith("#") ? r.fallbackOre : oreMeta.name,
          toName: toMeta.name.startsWith("#") ? r.fallbackTo : toMeta.name,
        });
      }
    }
    return out;
  }

  function filterAndSortItems(items, {
    query = "",
    category = "all",
    favOnly = false,
    traitFilter = "all",
    sortBy = "name",
    favIds = null,
    catalogs = null,
    keyField = "uid",
  } = {}) {
    const favSet = favIds instanceof Set ? favIds : new Set(Array.isArray(favIds) ? favIds.map(Number) : []);
    const kw = String(query || "").trim().toLowerCase();
    const tokens = kw ? kw.split(/\s+/).filter(Boolean) : [];
    const entries = [];

    for (const item of Array.isArray(items) ? items : []) {
      const meta = getItemMeta(item.itemId, catalogs);
      const storageCategory = classifyCategory(meta);
      if (category !== "all" && storageCategory !== category) continue;
      if (favOnly && !favSet.has(Number(item.itemId))) continue;
      const cardNames = resolveCardNames(item, catalogs);
      const refine = Number(item.refine) || 0;
      if (traitFilter === "carded" && cardNames.length === 0) continue;
      if (traitFilter === "refined" && !(refine > 0)) continue;
      const label = formatItemLabel(item, catalogs);
      if (tokens.length > 0) {
        const hay = [
          label,
          meta.name,
          String(item.itemId),
          ...cardNames,
          refine > 0 ? `+${refine}` : "",
          meta.category === "equipment" ? `[${meta.cardSlots ?? "?"}]` : "",
        ].join(" ").toLowerCase();
        if (!tokens.every((tk) => hay.includes(tk))) continue;
      }
      const qty = Math.max(1, Number(item.qty) || 1);
      const totalWeight10 = toWeight10(meta.weight) * qty;
      entries.push({
        key: item[keyField],
        item,
        meta,
        storageCategory,
        label,
        cardNames,
        refine,
        totalWeight10,
        isFav: favSet.has(Number(item.itemId)),
      });
    }

    entries.sort((a, b) => {
      if (sortBy === "qty") return (b.item.qty - a.item.qty) || a.meta.name.localeCompare(b.meta.name, "zh-Hant");
      if (sortBy === "weight") return (b.totalWeight10 - a.totalWeight10) || a.meta.name.localeCompare(b.meta.name, "zh-Hant");
      if (sortBy === "refine") return (b.refine - a.refine) || (b.cardNames.length - a.cardNames.length) || a.meta.name.localeCompare(b.meta.name, "zh-Hant");
      if (sortBy === "id") return (a.item.itemId - b.item.itemId) || (a.refine - b.refine);
      return a.meta.name.localeCompare(b.meta.name, "zh-Hant") || (a.refine - b.refine);
    });
    return entries;
  }

  function groupEntriesByName(entries) {
    const byId = new Map();
    const order = [];
    for (const e of entries) {
      const gid = Number(e.item.itemId);
      if (!byId.has(gid)) {
        const g = { groupId: gid, itemId: gid, name: e.meta.name, entries: [] };
        byId.set(gid, g);
        order.push(g);
      }
      byId.get(gid).entries.push(e);
    }
    return order;
  }

  function sellEntrySpecKey(e) {
    const it = e.item;
    const cards = getSocketedCardIds(it).slice().sort((a, b) => a - b).join(",");
    return `${Number(it.itemId)}|${Number(it.refine) || 0}|${cards}|${it.broken ? 1 : 0}|${it.unidentified ? 1 : 0}|${it.forged ? 1 : 0}`;
  }

  function groupSellEntries(entries) {
    const byKey = new Map();
    const order = [];
    for (const e of Array.isArray(entries) ? entries : []) {
      const specKey = sellEntrySpecKey(e);
      if (!byKey.has(specKey)) {
        const g = {
          specKey,
          itemId: Number(e.item.itemId),
          label: e.label,
          refine: e.refine,
          cardNames: e.cardNames,
          entries: [],
        };
        byKey.set(specKey, g);
        order.push(g);
      }
      byKey.get(specKey).entries.push(e);
    }
    return order;
  }

  function setSellGroupSelection(sellPicked, groupEntries, targetCount, maxSlots, defaultPrice = "") {
    const next = { ...(sellPicked || {}) };
    const list = Array.isArray(groupEntries) ? groupEntries : [];
    const groupUidSet = new Set(list.map((e) => String(e.item.uid)));
    const otherCount = Object.keys(next).filter((k) => !groupUidSet.has(String(k))).length;
    const maxAllowed = Math.max(0, Math.min(list.length, (Number(maxSlots) || 0) - otherCount));
    const want = Math.max(0, Math.min(maxAllowed, Math.floor(Number(targetCount) || 0)));

    // Keep already-picked items first so their existing prices/qty are preserved
    const pickedNow = list.filter((e) => Object.prototype.hasOwnProperty.call(next, e.item.uid));
    const unpickedNow = list.filter((e) => !Object.prototype.hasOwnProperty.call(next, e.item.uid));
    const ordered = [...pickedNow, ...unpickedNow];

    // Inherit existing group price if any item in this group already has a price set
    const existingPrice = pickedNow.map((e) => Number(next[e.item.uid]?.price) || 0).find((p) => p > 0) || defaultPrice;

    for (let i = 0; i < ordered.length; i += 1) {
      const it = ordered[i].item;
      if (i < want) {
        if (!Object.prototype.hasOwnProperty.call(next, it.uid)) {
          next[it.uid] = { qty: it.qty, price: existingPrice };
        }
      } else {
        delete next[it.uid];
      }
    }
    return next;
  }

  function applyBatchPriceToSellPicked(sellPicked, uids, price) {
    const p = Math.max(0, Math.min(MAX_PRICE, Math.floor(Number(price) || 0)));
    const next = { ...(sellPicked || {}) };
    for (const uid of Array.isArray(uids) ? uids : []) {
      if (Object.prototype.hasOwnProperty.call(next, uid)) {
        next[uid] = { ...next[uid], price: p };
      }
    }
    return next;
  }

  function findVendingPageRoot(doc) {
    if (!doc) return null;
    // 1. UI2 (gK): nav[aria-label="設定分類"] with 手推車 / 開攤與銷售 / 逛攤位／搜尋 / 收購商店
    for (const nav of doc.querySelectorAll('nav[aria-label="設定分類"]')) {
      const labels = [...nav.querySelectorAll("button")].map((b) => (b.textContent || "").trim());
      if (
        labels.includes("手推車")
        && labels.includes("開攤與銷售")
        && labels.includes("逛攤位／搜尋")
        && labels.includes("收購商店")
      ) {
        const container = nav.parentElement;
        if (!container) continue;
        const activeBtn = nav.querySelector('button[aria-current="page"]');
        const activeText = (activeBtn?.textContent || "").trim();
        const modeMap = { "手推車": "cart", "開攤與銷售": "sell", "逛攤位／搜尋": "browse", "收購商店": "buying" };
        return { container, uiMode: "ui2", nav, initialTab: modeMap[activeText] || "browse" };
      }
    }
    // 2. Classic (nO): div[role="tablist"][aria-label="擺攤或收購"]
    const tablist = doc.querySelector('div[role="tablist"][aria-label="擺攤或收購"]');
    if (tablist?.parentElement) {
      const activeBtn = tablist.querySelector('[aria-selected="true"]');
      const isBuying = (activeBtn?.textContent || "").includes("收購");
      return { container: tablist.parentElement, uiMode: "classic", nav: tablist, initialTab: isBuying ? "buying" : "browse" };
    }
    return null;
  }

  const exported = {
    VENDING_KINDS,
    BUYING_KINDS,
    STORAGE_CATEGORIES,
    CART_RENT_FEES,
    VEND_TAX_THRESHOLD,
    VEND_TAX_BPS,
    getCartRentFee,
    getReturnCartBlocker,
    resolveBrowseTownMapId,
    computeTownWarpInfo,
    toAssetBlob,
    collectPackAssets,
    mergeHeldItemsIntoMap,
    getItemMeta,
    classifyCategory,
    formatItemLabel,
    itemPriceSig,
    describePriceDisplay,
    formatPriceByMode,
    computeVendTax,
    buildVendingSearchUrl,
    buildBuyingSearchUrl,
    suggestItemNames,
    summarizeMarketPrices,
    isCleanBuyStoreStack,
    extractApiError,
    findSellableBagStacks,
    findSellableBagStack,
    buildBuyingSellOrdersFromBag,
    findSellableStorageStacks,
    getKafraStorageFee,
    computeMaxSellToBuyingStore,
    planBuyingStoreSellFromBagAndStorage,
    listBuyingStoreMatches,
    listOpenBuyingCandidates,
    computeCartRemainingTakeQty,
    listPurifiableOresInCart,
    filterAndSortItems,
    groupEntriesByName,
    groupSellEntries,
    setSellGroupSelection,
    applyBatchPriceToSellPicked,
    findVendingPageRoot,
  };

  root.PQVendingEnhancer = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }

  if (typeof document === "undefined" || typeof window === "undefined" || !root.chrome?.runtime?.getURL) {
    return;
  }
  if (!/^https:\/\/playpq\.com$/i.test(window.location.origin)) {
    return;
  }

  // =========================================================================
  // Live Browser Runtime (Zero-FOUC Cart, Vending & Buying Store Enhancer)
  // =========================================================================
  const LS_BOOKMARKS = "pq_vd_bookmarks_v1";
  const LS_HISTORY = "pq_vd_history_v1";
  const LS_SELL_TEMPLATES = "pq_vd_sell_tpl_v1";
  const LS_BUY_TEMPLATES = "pq_vd_buy_tpl_v1";
  const LS_CART_GROUP = "pq_vd_cart_group_v1";
  const LS_CART_SORT = "pq_vd_cart_sort_v1";
  const LS_BUYING_INC_STORAGE = "pq_vd_buying_inc_st_v1";
  const LS_PRICE_MODE = "pq_vd_price_mode_v1";
  const LS_BROWSE_TOWN = "pq_vd_browse_town_v1";

  function readLs(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v == null ? fallback : v;
    } catch { return fallback; }
  }
  function writeLs(key, val) {
    try { localStorage.setItem(key, String(val)); } catch {}
  }
  function readJsonLs(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch { return fallback; }
  }
  function writeJsonLs(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }
  function loadNativeVendPrices(charId) {
    const raw = readJsonLs(`ro-idle.vendPrices.${charId || 0}`, {});
    return raw && typeof raw === "object" ? raw : {};
  }
  function saveNativeVendPrices(charId, additions) {
    if (!charId || !additions || typeof additions !== "object") return;
    const prev = loadNativeVendPrices(charId);
    const next = { ...prev, ...additions };
    writeJsonLs(`ro-idle.vendPrices.${charId}`, next);
  }

  const state = {
    charId: "",
    snapshot: null,
    storage: null,
    storageFetching: null,
    guard: {},
    heldItemsById: new Map(),
    catalogs: null,
    catalogPromise: null,
    watchManifest: {},
    iconPackPromise: null,
    iconPackMap: null,
    detailArtPackMap: null,
    iconPackKey: "",
    iconUrlCache: new Map(),
    detailArtUrlCache: new Map(),
    useNativeView: false,
    mode: "browse", // "browse" | "cart" | "sell" | "buying"
    priceMode: readLs(LS_PRICE_MODE, "zh") === "num" ? "num" : "zh", // "num" | "zh"

    // Browse tab state
    browseSub: "town", // "town" | "search"
    searchParams: { q: "", kind: "", part: "", refine: 0, order: "asc", cards: false },
    searchOnlyTown: false,
    searchMaxPrice: "",
    searchLoading: false,
    searchResult: null, // { params, shops, total, truncated, limit, maxDepth, next }
    searchError: "",
    searchAcOpen: false,
    searchBuyQty: {}, // "vendorId:cartUid" -> qty
    townStalls: [],
    townStallsCut: null,
    townStallsMapId: "",
    townStallsLoading: false,
    browseTownOverride: "",
    savedBrowseTown: readLs(LS_BROWSE_TOWN, "prontera"),
    townLocalFilter: "",
    townStallQty: {}, // "vendorId:cartUid" -> qty
    bookmarks: readJsonLs(LS_BOOKMARKS, []),
    history: readJsonLs(LS_HISTORY, []),

    // Cart tab state
    cartMobilePane: "cart", // "bag" | "cart"
    cartQuery: "",
    cartCategory: "all",
    cartFavOnly: false,
    cartTraitFilter: "all",
    cartGroupByName: readLs(LS_CART_GROUP, "1") !== "0",
    cartSortBy: readLs(LS_CART_SORT, "name"),
    cartExpandedGroups: new Set(),
    cartPutPicked: {}, // uid -> qty
    cartTakePicked: {}, // uid -> qty
    cartPutAnchor: null,
    cartTakeAnchor: null,

    // Sell (Open Stall) tab state
    sellSub: "stall", // "stall" | "sales" (used on narrow single-column layouts)
    sellToolsOpen: false,
    sellTitle: "",
    sellQuery: "",
    sellCategory: "all",
    sellGroupBySpec: true,
    sellExpandedGroups: new Set(),
    sellBatchPrice: "",
    sellPicked: {}, // cartUid -> { qty, price }
    sellMarketCache: {}, // key -> { loading, stats, error }
    sellTemplates: readJsonLs(LS_SELL_TEMPLATES, []),

    // Buying Store tab state
    buyingSub: "browse", // "browse" | "mine"
    buyingIncludeStorage: readLs(LS_BUYING_INC_STORAGE, "1") !== "0",
    buyingRunning: false,
    buyingCancelled: false,
    buyingProgressText: "",
    buyingTownShops: [],
    buyingTownCut: null,
    buyingTownMapId: "",
    buyingTownLoading: false,
    buyingTownOverride: "",
    buyingSearchQ: "",
    buyingSearchKind: "",
    buyingSearchLoading: false,
    buyingSearchResult: null,
    buyingOnlyMatch: false,
    buyingSellQty: {}, // "ownerId:itemId" -> qty
    buyingOpenTitle: "",
    buyingOpenLimit: "",
    buyingOpenQuery: "",
    buyingOpenPicked: {}, // itemId -> { qty, price }
    buyingTemplates: readJsonLs(LS_BUY_TEMPLATES, []),

    // Common UI state
    busy: false,
    statusText: "",
    statusTone: "ok",
    statusTimer: 0,
    detailModal: null, // { item, price, vendorName, mapId }
    mountedContainer: null,
    mountedShell: null,
    mountedUiMode: "",
    enhancing: false,
    observer: null,
  };

  function setStatus(text, tone = "ok", ttlMs = 4500) {
    state.statusText = text || "";
    state.statusTone = tone || "ok";
    clearTimeout(state.statusTimer);
    if (text && ttlMs > 0) {
      state.statusTimer = window.setTimeout(() => {
        state.statusText = "";
        renderShell();
      }, ttlMs);
    }
    renderShell();
  }

  function ingestHeldItems(...sources) {
    const changed = mergeHeldItemsIntoMap(state.heldItemsById, ...sources);
    if (!state.catalogs) state.catalogs = { heldItemsById: state.heldItemsById };
    else if (state.catalogs.heldItemsById !== state.heldItemsById) {
      state.catalogs.heldItemsById = state.heldItemsById;
    }
    return changed;
  }

  function townLabel(mapId) {
    if (!mapId) return "未知地點";
    return state.catalogs?.marketTowns?.[mapId] || FALLBACK_TOWN_MAP[String(mapId)] || String(mapId);
  }

  function shortTownLabel(mapId) {
    const full = townLabel(mapId);
    if (full.length <= 6) return full;
    const parts = full.trim().split(/\s+/);
    const last = parts[parts.length - 1] || full;
    return last.replace(/^首都/, "");
  }

  function isInTown(mapId) {
    if (!mapId) return false;
    if (state.catalogs?.marketTowns && Object.prototype.hasOwnProperty.call(state.catalogs.marketTowns, mapId)) {
      return true;
    }
    return Object.prototype.hasOwnProperty.call(FALLBACK_TOWN_MAP, String(mapId));
  }

  function getSelectableTowns() {
    const seen = new Set();
    const list = [];
    for (const [id, fallbackName] of FALLBACK_TOWNS) {
      seen.add(id);
      list.push({ id, name: state.catalogs?.marketTowns?.[id] || fallbackName });
    }
    const mt = state.catalogs?.marketTowns;
    if (mt && typeof mt === "object") {
      for (const [id, name] of Object.entries(mt)) {
        if (seen.has(id)) continue;
        seen.add(id);
        list.push({ id, name: String(name || id) });
      }
    }
    return list;
  }

  function getActiveBrowseTown() {
    return resolveBrowseTownMapId({
      overrideTown: state.browseTownOverride,
      curMapId: state.snapshot?.mapId || "",
      savedTown: state.savedBrowseTown,
      isTownFn: isInTown,
    });
  }

  function getActiveBuyingTown() {
    return resolveBrowseTownMapId({
      overrideTown: state.buyingTownOverride,
      curMapId: state.snapshot?.mapId || "",
      savedTown: state.savedBrowseTown,
      isTownFn: isInTown,
    });
  }

  function makeTownPickerSelect(selectedTown, curMapId, onPick) {
    const sel = document.createElement("select");
    sel.className = "pq-vd-in pq-vd-sel";
    sel.title = "切換要瀏覽的城鎮（不在城鎮也能跨城查看攤位與收購）";
    for (const t of getSelectableTowns()) {
      const label = t.id === curMapId ? `${shortTownLabel(t.id)}（目前所在）` : shortTownLabel(t.id);
      sel.append(new Option(label, t.id));
    }
    sel.value = selectedTown;
    sel.addEventListener("change", () => onPick(sel.value));
    return sel;
  }

  // ── Catalog & Resource Pack Icons + Detail Art ────────────────────────────
  function clearNegativeIconCache() {
    for (const [id, u] of state.iconUrlCache.entries()) { if (!u) state.iconUrlCache.delete(id); }
    for (const [k, u] of state.detailArtUrlCache.entries()) { if (!u) state.detailArtUrlCache.delete(k); }
  }

  async function ensureCatalogs() {
    if (state.catalogs?.dropCatalog?.items) return state.catalogs;
    if (state.catalogPromise) return state.catalogPromise;
    state.catalogPromise = (async () => {
      try {
        const res = await chrome.runtime.sendMessage({
          type: "ro-vault:get-catalogs",
          keys: ["dropCatalog", "itemDetails", "mailItems", "marketSlots", "marketWeights", "marketTowns"],
        });
        if (res?.ok && res.catalogs) {
          state.catalogs = { ...res.catalogs, heldItemsById: state.heldItemsById };
          if (res.meta?.watchManifest) {
            const nextKey = Object.keys(res.meta.watchManifest).sort().join(",");
            if (nextKey !== state.iconPackKey) {
              state.watchManifest = res.meta.watchManifest;
              state.iconPackPromise = null;
              clearNegativeIconCache();
              void loadLocalIconPack().then(() => hydratePendingIcons());
            }
          }
        }
      } catch {}
      return state.catalogs;
    })().finally(() => {
      state.catalogPromise = null;
      renderShell();
    });
    return state.catalogPromise;
  }

  async function loadLocalIconPack() {
    const key = Object.keys(state.watchManifest || {}).sort().join(",");
    if (state.iconPackPromise && state.iconPackKey === key) return state.iconPackPromise;
    state.iconPackKey = key;
    const emptyPack = () => ({ icons: new Map(), detailArt: new Map() });
    const p = (async () => {
      if (typeof indexedDB === "undefined") return emptyPack();
      try {
        if (typeof indexedDB.databases === "function") {
          const dbs = await indexedDB.databases().catch(() => null);
          if (Array.isArray(dbs) && !dbs.some((d) => d && d.name === "norn-resource-pack")) return emptyPack();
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
        if (!records || records.size === 0) return emptyPack();

        const baseRecord = records.get("current") || null;
        const watchEntries = [];
        const wm = state.watchManifest && typeof state.watchManifest === "object" ? state.watchManifest : {};
        const watchKeys = [...records.keys()].filter((k) => k.startsWith("watch:")).sort();
        for (const wk of watchKeys) {
          const entry = records.get(wk);
          if (!entry || typeof entry !== "object") continue;
          const group = String(entry.group || wk.slice(6));
          const meta = wm[group];
          const archive = entry.archive instanceof Blob
            ? entry.archive
            : (entry.bytes ? new Blob([entry.bytes], { type: "application/zip" }) : null);
          if (!archive || !meta || !Number.isFinite(meta.offset) || !Number.isFinite(meta.length)) continue;
          if (archive.size < meta.offset + meta.length) continue;
          try {
            const indexTable = JSON.parse(await archive.slice(meta.offset, meta.offset + meta.length).text());
            if (indexTable && typeof indexTable === "object") {
              watchEntries.push({ group, archive, indexTable });
            }
          } catch {}
        }
        return collectPackAssets({ baseRecord, watchEntries });
      } catch {
        return emptyPack();
      }
    })();
    state.iconPackPromise = p;
    const res = await p;
    if (res.icons.size > 0 || res.detailArt.size > 0) {
      state.iconPackMap = res.icons;
      state.detailArtPackMap = res.detailArt;
      clearNegativeIconCache();
    } else if (state.iconPackPromise === p) {
      state.iconPackPromise = null;
    }
    return res;
  }

  function resolveItemIconUrl(itemId) {
    const id = Number(itemId);
    if (!id) return null;
    if (state.iconUrlCache.has(id)) return state.iconUrlCache.get(id);
    if (state.iconPackMap && state.iconPackMap.size > 0) {
      const getter = state.iconPackMap.get(id);
      if (typeof getter !== "function") { state.iconUrlCache.set(id, ""); return ""; }
      const blob = getter();
      if (!blob || !blob.size) { state.iconUrlCache.set(id, ""); return ""; }
      const url = URL.createObjectURL(blob);
      state.iconUrlCache.set(id, url);
      return url;
    }
    return undefined;
  }

  async function ensureItemIconUrl(itemId) {
    const id = Number(itemId);
    if (!id) return "";
    const hit = resolveItemIconUrl(id);
    if (hit !== undefined) return hit || "";
    const pack = await loadLocalIconPack();
    if (!pack?.icons?.size) return "";
    return resolveItemIconUrl(id) || "";
  }

  function createIconImg(wrap, iconId, url) {
    const img = document.createElement("img");
    img.src = url;
    img.alt = "";
    img.loading = "lazy";
    img.decoding = "async";
    img.draggable = false;
    img.addEventListener("error", () => {
      if (img.dataset.pqRetried === "1") {
        wrap.classList.add("is-placeholder");
        wrap.replaceChildren();
        return;
      }
      img.dataset.pqRetried = "1";
      const prev = state.iconUrlCache.get(iconId);
      if (prev && prev === url) {
        try { URL.revokeObjectURL(prev); } catch {}
        state.iconUrlCache.delete(iconId);
      }
      void ensureItemIconUrl(iconId).then((freshUrl) => {
        if (!wrap.isConnected) return;
        if (freshUrl && freshUrl !== url) img.src = freshUrl;
        else { wrap.classList.add("is-placeholder"); wrap.replaceChildren(); }
      });
    });
    return img;
  }

  function hydratePendingIcons() {
    const shell = state.mountedShell;
    if (!shell || !shell.isConnected) return;
    for (const wrap of shell.querySelectorAll(".pq-vd-ico.is-placeholder[data-pq-ico-id]")) {
      const iconId = Number(wrap.dataset.pqIcoId);
      if (!iconId) continue;
      const url = resolveItemIconUrl(iconId);
      if (!url) continue;
      wrap.classList.remove("is-placeholder");
      delete wrap.dataset.pqIcoId;
      wrap.replaceChildren(createIconImg(wrap, iconId, url));
    }
  }

  function makeItemIconEl(itemId) {
    const meta = getItemMeta(itemId, state.catalogs);
    const iconId = meta.iconId || Number(itemId);
    const wrap = document.createElement("span");
    wrap.className = "pq-vd-ico";
    const cached = resolveItemIconUrl(iconId);
    if (cached) {
      wrap.append(createIconImg(wrap, iconId, cached));
    } else if (cached === undefined) {
      wrap.classList.add("is-placeholder");
      wrap.dataset.pqIcoId = String(iconId);
      void ensureItemIconUrl(iconId).then((url) => {
        if (!url || !wrap.isConnected) return;
        wrap.classList.remove("is-placeholder");
        delete wrap.dataset.pqIcoId;
        wrap.replaceChildren(createIconImg(wrap, iconId, url));
      });
    } else {
      wrap.classList.add("is-placeholder");
      wrap.dataset.pqIcoId = String(iconId);
    }
    return wrap;
  }

  function resolveItemDetailArtUrl(itemId, isCard) {
    const id = Number(itemId);
    if (!id) return null;
    const primaryKey = `${isCard ? "card" : "collection"}:${id}`;
    if (state.detailArtUrlCache.has(primaryKey)) return state.detailArtUrlCache.get(primaryKey);
    if (state.detailArtPackMap && (state.detailArtPackMap.size > 0 || (state.iconPackMap && state.iconPackMap.size > 0))) {
      const candidates = isCard ? [`card:${id}`, `collection:${id}`] : [`collection:${id}`];
      for (const k of candidates) {
        const getter = state.detailArtPackMap.get(k);
        if (typeof getter !== "function") continue;
        const blob = getter();
        if (blob && blob.size) {
          const url = URL.createObjectURL(blob);
          state.detailArtUrlCache.set(primaryKey, url);
          return url;
        }
      }
      const small = resolveItemIconUrl(id) || "";
      state.detailArtUrlCache.set(primaryKey, small);
      return small;
    }
    return undefined;
  }

  function makeItemDetailArtEl(itemId, isCard) {
    const meta = getItemMeta(itemId, state.catalogs);
    const iconId = meta.iconId || Number(itemId);
    const wrap = document.createElement("div");
    wrap.className = `pq-vd-detail-art${isCard ? " is-card" : ""}`;
    wrap.hidden = true;
    const mountImg = (url) => {
      if (!url) { wrap.hidden = true; wrap.replaceChildren(); return; }
      const img = document.createElement("img");
      img.src = url;
      img.alt = "";
      img.decoding = "async";
      img.draggable = false;
      img.addEventListener("error", () => { wrap.hidden = true; wrap.replaceChildren(); });
      wrap.replaceChildren(img);
      wrap.hidden = false;
    };
    const cached = resolveItemDetailArtUrl(iconId, isCard);
    if (cached) mountImg(cached);
    else if (cached === undefined) {
      void loadLocalIconPack().then(() => {
        if (!wrap.isConnected) return;
        mountImg(resolveItemDetailArtUrl(iconId, isCard) || "");
      });
    }
    return wrap;
  }

  // ── API Layer ─────────────────────────────────────────────────────────────
  function detectCurrentCharName() {
    const classicName = [...document.querySelectorAll(".xp-title .caption")]
      .map((c) => {
        const t = (c.textContent || "").trim();
        return t.match(/^.+? - \[([^\]]+)\]\s+.+?\s+Lv\.\d+\s*\/\s*Job\s+\d+$/)?.[1]
          || t.match(/^P文字冒險Q - \[([^\]]+)\]/)?.[1];
      })
      .find(Boolean);
    if (classicName) return classicName;
    const ui2 = document.querySelector(
      '.ui2-avatar + div > b:first-child, .ui2-mstatus button[aria-label="打開完整狀態"] > b:first-child, b[class*="text-[var(--ink-name"]'
    );
    return (ui2?.textContent || "").replace(/^[★☆✦✧✪✫✬✭✮✯]\s*/, "").trim();
  }

  async function resolveCharId() {
    if (state.charId) return state.charId;
    try {
      const res = await fetch("/api/characters", { credentials: "same-origin", signal: AbortSignal.timeout(8000) });
      if (!res.ok) return "";
      const data = await res.json();
      const list = Array.isArray(data?.characters) ? data.characters : [];
      const curName = detectCurrentCharName();
      const hit = (curName ? list.find((c) => String(c?.name || "").trim() === curName) : null) || list[0];
      if (hit?.id != null) {
        state.charId = String(hit.id);
        return state.charId;
      }
    } catch {}
    return "";
  }

  async function fetchFreshSnapshot() {
    const cid = await resolveCharId();
    if (!cid) return null;
    try {
      const res = await fetch(`/api/characters/${encodeURIComponent(cid)}`, {
        credentials: "same-origin",
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return null;
      const body = await res.json();
      const snap = body?.view?.snapshot || body?.snapshot || (body?.character ? body : null);
      if (snap && typeof snap === "object") {
        ingestHeldItems(body, body?.view, snap);
        state.snapshot = snap;
        renderShell();
        return snap;
      }
    } catch {}
    return null;
  }

  async function fetchGuard() {
    try {
      const res = await fetch("/api/account/item-guard", {
        credentials: "same-origin",
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.guard) state.guard = data.guard;
        else if (data && typeof data === "object") state.guard = data;
        renderShell();
      }
    } catch {}
  }

  async function fetchStorage(force = false) {
    if (!force && state.storage) return state.storage;
    if (state.storageFetching) return state.storageFetching;
    state.storageFetching = (async () => {
      try {
        const res = await fetch("/api/storage", {
          credentials: "same-origin",
          signal: AbortSignal.timeout(12000),
        });
        if (!res.ok) return state.storage;
        const data = await res.json().catch(() => ({}));
        ingestHeldItems(data, data?.storage);
        if (data?.storage && typeof data.storage === "object") {
          state.storage = data.storage;
          renderShell();
        }
      } catch {}
      return state.storage;
    })().finally(() => {
      state.storageFetching = null;
    });
    return state.storageFetching;
  }

  async function sendCommand(command, { maxAttempts = 3 } = {}) {
    const cid = await resolveCharId();
    if (!cid) throw new Error("找不到目前角色 ID");
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      const commandId = globalThis.crypto?.randomUUID
        ? globalThis.crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const res = await fetch(`/api/characters/${encodeURIComponent(cid)}/commands`, {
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
        const snap = body?.view?.snapshot || body?.snapshot || null;
        ingestHeldItems(body, body?.view, snap);
        if (snap) state.snapshot = snap;
        if (body?.storage && typeof body.storage === "object") state.storage = body.storage;
        return body;
      }
      const apiErr = extractApiError(body, `指令失敗 (HTTP ${res.status})`);
      const retryable = res.status === 409 || res.status === 429 || RETRYABLE_CODES.has(apiErr.code);
      if (retryable && attempt + 1 < maxAttempts) {
        await new Promise((r) => setTimeout(r, 320 * (attempt + 1)));
        continue;
      }
      const err = new Error(apiErr.message);
      err.code = apiErr.code;
      err.status = res.status;
      throw err;
    }
    throw new Error("指令重試後仍失敗");
  }

  async function fetchTownStalls(force = false) {
    const mapId = getActiveBrowseTown();
    if (!mapId) return;
    if (!force && state.townStallsLoading && state.townStallsMapId === mapId) return;
    state.townStallsLoading = true;
    renderShell();
    try {
      const res = await fetch(`/api/vending?mapId=${encodeURIComponent(mapId)}`, {
        credentials: "same-origin",
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      ingestHeldItems(data);
      const cid = String(state.charId || "");
      state.townStalls = (Array.isArray(data?.shops) ? data.shops : []).filter((s) => String(s.vendorId) !== cid);
      state.townStallsCut = data?.truncated && data?.total != null
        ? { total: data.total, limit: data.limit ?? state.townStalls.length }
        : null;
      state.townStallsMapId = mapId;
    } catch (err) {
      setStatus(`讀取城鎮攤位失敗：${err?.message || String(err)}`, "error");
    } finally {
      state.townStallsLoading = false;
      renderShell();
    }
  }

  let lastVendSearchSig = "";
  let lastVendSearchAt = 0;

  async function runVendingSearch(append = false) {
    const p = state.searchParams;
    if (!String(p.q || "").trim() && !p.kind) {
      state.searchError = "請輸入道具名稱，或選擇種類。";
      renderShell();
      return;
    }
    if (state.searchLoading) return;
    const url = buildVendingSearchUrl(p, append && state.searchResult ? (state.searchResult.next || 0) : 0);
    const now = Date.now();
    if (!append && url === lastVendSearchSig && now - lastVendSearchAt < 600) return;
    lastVendSearchSig = url;
    lastVendSearchAt = now;
    state.searchError = "";
    state.searchLoading = true;
    state.browseSub = "search";
    state.searchAcOpen = false;
    const offset = append && state.searchResult ? (state.searchResult.next || 0) : 0;
    renderShell();
    try {
      const res = await fetch(url, { credentials: "same-origin", signal: AbortSignal.timeout(15000) });
      const data = await res.json();
      if (!res.ok) throw new Error(extractApiError(data, `HTTP ${res.status}`).message);
      ingestHeldItems(data);
      const cid = String(state.charId || "");
      const shops = (Array.isArray(data?.shops) ? data.shops : []).filter((s) => String(s.vendorId) !== cid);
      const addedCount = shops.reduce((acc, s) => acc + (Array.isArray(s.items) ? s.items.length : 0), 0);
      const nextOffset = offset + addedCount;
      state.searchResult = {
        params: { ...p },
        shops: append && state.searchResult ? [...state.searchResult.shops, ...shops] : shops,
        total: data?.total,
        truncated: Boolean(data?.truncated),
        limit: data?.limit,
        maxDepth: data?.maxDepth,
        next: nextOffset,
      };
      if (!append) {
        state.searchBuyQty = {};
        recordSearchHistory(p);
      }
    } catch (err) {
      state.searchError = err?.message || String(err);
    } finally {
      state.searchLoading = false;
      renderShell();
    }
  }

  function recordSearchHistory(params) {
    const label = [
      params.q.trim(),
      params.kind ? (VENDING_KINDS.find((k) => k.id === params.kind)?.name || params.kind) : "",
      params.refine > 0 ? `+${params.refine}` : "",
    ].filter(Boolean).join(" · ");
    if (!label) return;
    const entry = { label, params: { ...params } };
    state.history = [entry, ...state.history.filter((h) => h.label !== label)].slice(0, 8);
    writeJsonLs(LS_HISTORY, state.history);
  }

  async function buyFromVendor(vendorId, orders) {
    if (state.busy || !orders.length) return;
    const cid = await resolveCharId();
    if (!cid) return;
    state.busy = true;
    renderShell();
    try {
      const res = await fetch(`/api/characters/${encodeURIComponent(cid)}/vending/buy`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json", "x-ro-client": "1" },
        body: JSON.stringify({ vendorId, orders }),
        signal: AbortSignal.timeout(15000),
      });
      const text = await res.text();
      let body = {};
      try { body = text ? JSON.parse(text) : {}; } catch {}
      if (!res.ok) throw new Error(extractApiError(body, `購買失敗 (HTTP ${res.status})`).message);
      const paid = Number(body?.result?.paid || 0);
      setStatus(`購買完成，花費 ${paid.toLocaleString()} Zeny`, "ok");
      state.searchBuyQty = {};
      state.townStallQty = {};
      await Promise.all([
        fetchFreshSnapshot(),
        fetchTownStalls(true),
        state.browseSub === "search" && state.searchResult ? runVendingSearch(false) : Promise.resolve(),
      ]);
    } catch (err) {
      setStatus(`購買失敗：${err?.message || String(err)}`, "error");
    } finally {
      state.busy = false;
      renderShell();
    }
  }

  async function fetchTownBuyingShops(force = false) {
    const mapId = getActiveBuyingTown();
    if (!mapId) return;
    if (!force && state.buyingTownLoading && state.buyingTownMapId === mapId) return;
    state.buyingTownLoading = true;
    renderShell();
    try {
      const res = await fetch(`/api/buying?mapId=${encodeURIComponent(mapId)}`, {
        credentials: "same-origin",
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      ingestHeldItems(data);
      const cid = String(state.charId || "");
      state.buyingTownShops = (Array.isArray(data?.shops) ? data.shops : []).filter((s) => String(s.ownerId) !== cid);
      state.buyingTownCut = data?.truncated && data?.total != null
        ? { total: data.total, limit: data.limit ?? state.buyingTownShops.length }
        : null;
      state.buyingTownMapId = mapId;
    } catch (err) {
      setStatus(`讀取城鎮收購商店失敗：${err?.message || String(err)}`, "error");
    } finally {
      state.buyingTownLoading = false;
      renderShell();
    }
  }

  let lastBuySearchSig = "";
  let lastBuySearchAt = 0;

  async function runBuyingSearch() {
    const q = String(state.buyingSearchQ || "").trim();
    const kind = state.buyingSearchKind;
    if (!q && !kind) {
      state.buyingSearchResult = null;
      renderShell();
      return;
    }
    if (state.buyingSearchLoading) return;
    const url = buildBuyingSearchUrl(q, kind);
    const now = Date.now();
    if (url === lastBuySearchSig && now - lastBuySearchAt < 600) return;
    lastBuySearchSig = url;
    lastBuySearchAt = now;
    state.buyingSearchLoading = true;
    renderShell();
    try {
      const res = await fetch(url, {
        credentials: "same-origin",
        signal: AbortSignal.timeout(15000),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(extractApiError(data, `HTTP ${res.status}`).message);
      ingestHeldItems(data);
      const cid = String(state.charId || "");
      const shops = (Array.isArray(data?.shops) ? data.shops : []).filter((s) => String(s.ownerId) !== cid);
      state.buyingSearchResult = { q, kind, shops, total: data?.total, truncated: Boolean(data?.truncated) };
    } catch (err) {
      setStatus(`搜尋收購商店失敗：${err?.message || String(err)}`, "error");
    } finally {
      state.buyingSearchLoading = false;
      renderShell();
    }
  }

  async function sellToBuyingStoreRaw(cid, ownerId, orders) {
    const res = await fetch(`/api/characters/${encodeURIComponent(cid)}/buying/sell`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json", "x-ro-client": "1" },
      body: JSON.stringify({ ownerId, orders }),
      signal: AbortSignal.timeout(15000),
    });
    const text = await res.text();
    let body = {};
    try { body = text ? JSON.parse(text) : {}; } catch {}
    if (!res.ok) {
      const apiErr = extractApiError(body, `賣出失敗 (HTTP ${res.status})`);
      const err = new Error(apiErr.message);
      err.code = apiErr.code;
      err.status = res.status;
      throw err;
    }
    const snap = body?.view?.snapshot || body?.snapshot || null;
    if (snap && typeof snap === "object") {
      ingestHeldItems(body, body?.view, snap);
      state.snapshot = snap;
    }
    const tax = Number(body?.result?.tax || 0);
    const recv = Number(body?.result?.received ?? (Number(body?.result?.paid || 0) - tax));
    return { body, tax, recv };
  }

  async function warpToTown(targetMapId, { confirm = true } = {}) {
    if (!targetMapId || state.busy || state.buyingRunning) return false;
    const info = computeTownWarpInfo(targetMapId, state.snapshot);
    if (info.sameMap) return true;
    if (info.blocker) {
      setStatus(info.blocker, "error");
      return false;
    }
    const destName = townLabel(targetMapId);
    const huntingNote = state.snapshot?.activity === "hunting" ? "\n（會中斷目前掛機並立即傳送）" : "";
    if (confirm && !window.confirm(`確定要傳送至「${destName}」？\n傳送費：${info.label}${huntingNote}`)) {
      return false;
    }
    state.busy = true;
    renderShell();
    try {
      const body = await sendCommand({ type: "selectMap", mapId: targetMapId }, { maxAttempts: 2 });
      if (!(body?.view?.snapshot || body?.snapshot)) await fetchFreshSnapshot();
      state.browseTownOverride = "";
      state.buyingTownOverride = "";
      state.savedBrowseTown = targetMapId;
      writeLs(LS_BROWSE_TOWN, targetMapId);
      setStatus(`已傳送至「${destName}」`, "ok", 3500);
      await Promise.all([
        state.mode === "browse" ? fetchTownStalls(true) : Promise.resolve(),
        state.mode === "buying" ? fetchTownBuyingShops(true) : Promise.resolve(),
      ]);
      return true;
    } catch (err) {
      setStatus(`傳送失敗：${err?.message || String(err)}`, "error", 5000);
      return false;
    } finally {
      state.busy = false;
      renderShell();
    }
  }

  async function sellToBuyingStoreWithStorage(shop, line, requestedQty) {
    if (state.busy || state.buyingRunning) return;
    const cid = await resolveCharId();
    if (!cid) return;

    if (state.buyingIncludeStorage && !state.storage) {
      await fetchStorage(true);
    }
    const destMapId = shop?.mapId || state.snapshot?.mapId || "";
    const plan = planBuyingStoreSellFromBagAndStorage(
      state.snapshot,
      state.buyingIncludeStorage ? state.storage : null,
      shop,
      line,
      requestedQty,
      state.catalogs,
      { targetMapId: destMapId },
    );
    if (!plan.ok) {
      setStatus(plan.error || "無法賣出給收購商店", "error");
      return;
    }

    const itemName = getItemMeta(line.itemId, state.catalogs).name;
    const destName = townLabel(destMapId);
    if (plan.needsWarp || plan.fromStorage > 0) {
      const parts = [];
      if (plan.needsWarp) {
        const huntNote = state.snapshot?.activity === "hunting" ? "，會中斷目前掛機" : "";
        parts.push(`・先傳送至「${destName}」（傳送費：${plan.warpLabel}${huntNote}）`);
      }
      if (plan.fromBag > 0) parts.push(`・背包直接賣：${plan.fromBag.toLocaleString()} 個`);
      if (plan.fromStorage > 0) parts.push(`・倉庫自動分 ${plan.waves.length} 波領出並賣：${plan.fromStorage.toLocaleString()} 個（倉庫費 ${plan.withdrawFeeTotal.toLocaleString()} z）`);
      if (plan.tax > 0) parts.push(`・預估交易稅：${plan.tax.toLocaleString()} z`);
      parts.push(`・預計淨實收：${plan.netProfit.toLocaleString()} Zeny`);
      const ok = window.confirm(`確定${plan.needsWarp ? `飛往「${shortTownLabel(destMapId)}」並` : ""}賣出 ${itemName} ×${plan.sellQty.toLocaleString()} 給「${shop.title}」？\n${parts.join("\n")}`);
      if (!ok) return;
    }

    state.busy = true;
    state.buyingRunning = true;
    state.buyingCancelled = false;
    state.buyingProgressText = "";
    renderShell();

    let totalSold = 0;
    let totalRecv = 0;
    let totalTax = 0;
    let totalFee = 0;
    let warped = false;
    try {
      // Step 0: warp to target town first if currently in another town or field
      if (plan.needsWarp) {
        state.buyingProgressText = `正在傳送至「${destName}」…`;
        renderShell();
        const warpBody = await sendCommand({ type: "selectMap", mapId: destMapId }, { maxAttempts: 2 });
        if (!(warpBody?.view?.snapshot || warpBody?.snapshot)) {
          await fetchFreshSnapshot();
        }
        if (String(state.snapshot?.mapId || "") !== String(destMapId)) {
          throw new Error(`傳送至「${destName}」未完成，請確認角色狀態`);
        }
        warped = true;
        state.buyingTownOverride = "";
        state.browseTownOverride = "";
        state.savedBrowseTown = destMapId;
        writeLs(LS_BROWSE_TOWN, destMapId);
      }

      // Step 1: sell from bag first to free weight & slot
      if (plan.fromBag > 0) {
        state.buyingProgressText = `正在從背包賣出 ${itemName} ×${plan.fromBag.toLocaleString()}…`;
        renderShell();
        const bagOrders = buildBuyingSellOrdersFromBag(state.snapshot, line.itemId, line.price, plan.fromBag);
        if (!bagOrders.length) throw new Error("背包內找不到對應的可賣出道具堆疊");
        const r = await sellToBuyingStoreRaw(cid, shop.ownerId, bagOrders);
        totalSold += bagOrders.reduce((s, o) => s + o.qty, 0);
        totalRecv += r.recv;
        totalTax += r.tax;
      }

      // Step 2: withdraw wave from storage -> immediately sell wave to buying store
      for (let i = 0; i < plan.waves.length; i += 1) {
        if (state.buyingCancelled) break;
        const w = plan.waves[i];
        state.buyingProgressText = `第 ${i + 1}/${plan.waves.length} 波：從倉庫領出 ${w.qty.toLocaleString()} 個…`;
        renderShell();
        const wdBody = await sendCommand({ type: "storageWithdraw", items: w.items }, { maxAttempts: 2 });
        if (!(wdBody?.view?.snapshot || wdBody?.snapshot)) {
          await fetchFreshSnapshot();
        }
        totalFee += plan.kafraFee;

        state.buyingProgressText = `第 ${i + 1}/${plan.waves.length} 波：正在賣出 ${w.qty.toLocaleString()} 個…`;
        renderShell();
        const waveOrders = buildBuyingSellOrdersFromBag(state.snapshot, line.itemId, line.price, w.qty);
        if (!waveOrders.length) throw new Error("倉庫領出後在背包找不到可賣出的道具堆疊");
        const r = await sellToBuyingStoreRaw(cid, shop.ownerId, waveOrders);
        totalSold += waveOrders.reduce((s, o) => s + o.qty, 0);
        totalRecv += r.recv;
        totalTax += r.tax;
      }

      const warpPrefix = warped ? `已飛往「${shortTownLabel(destMapId)}」並` : "";
      const cancelNote = state.buyingCancelled ? "（已手動停止）" : "";
      const feeNote = totalFee > 0 ? `，倉庫費 ${totalFee.toLocaleString()}` : "";
      const taxNote = totalTax > 0 ? `，稅 ${totalTax.toLocaleString()}` : "";
      setStatus(
        `${warpPrefix}賣出 ${itemName} ×${totalSold.toLocaleString()} 完成${cancelNote}，實收 ${totalRecv.toLocaleString()} Zeny${taxNote || feeNote ? `（${(taxNote + feeNote).replace(/^，/, "")}）` : ""}`,
        state.buyingCancelled ? "warn" : "ok",
        5500,
      );
      state.buyingSellQty = {};
    } catch (err) {
      const doneNote = totalSold > 0 ? `（已完成 ${totalSold.toLocaleString()} 個、實收 ${totalRecv.toLocaleString()} z）` : "";
      if (err?.status === 409) {
        setStatus(`收購商店內容已變更（${err.message}）${doneNote}，已重新整理`, "warn", 6000);
      } else {
        setStatus(`賣出中止：${err?.message || String(err)}${doneNote}`, "error", 6000);
      }
    } finally {
      state.busy = false;
      state.buyingRunning = false;
      state.buyingCancelled = false;
      state.buyingProgressText = "";
      await Promise.all([
        fetchFreshSnapshot(),
        plan.fromStorage > 0 ? fetchStorage(true) : Promise.resolve(),
        fetchTownBuyingShops(true),
        state.buyingSearchResult ? runBuyingSearch() : Promise.resolve(),
      ]);
      renderShell();
    }
  }

  async function lookupItemMarketPrice(item) {
    const meta = getItemMeta(item.itemId, state.catalogs);
    const cacheKey = `${item.itemId}:${Number(item.refine) || 0}:${getSocketedCardIds(item).length}`;
    state.sellMarketCache[cacheKey] = { loading: true, stats: null, error: "" };
    renderShell();
    try {
      const q = meta.name.startsWith("#") ? "" : meta.name;
      if (!q) throw new Error("無法識別品名");
      const url = buildVendingSearchUrl({ q, order: "asc" }, 0);
      const res = await fetch(url, { credentials: "same-origin", signal: AbortSignal.timeout(12000) });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.message || `HTTP ${res.status}`);
      ingestHeldItems(data);
      const stats = summarizeMarketPrices(data?.shops || [], {
        selfVendorId: state.charId,
        itemId: item.itemId,
        refine: Number(item.refine) || 0,
        cardCount: getSocketedCardIds(item).length,
        townMapId: state.snapshot?.mapId || "",
      });
      state.sellMarketCache[cacheKey] = { loading: false, stats, error: stats ? "" : "目前無同規格在售" };
    } catch (err) {
      state.sellMarketCache[cacheKey] = { loading: false, stats: null, error: err?.message || "查詢失敗" };
    } finally {
      renderShell();
    }
  }

  // ── Cart & Vending Actions ────────────────────────────────────────────────
  async function runCartPutMany(pairs) {
    if (state.busy || !pairs.length) return;
    state.busy = true;
    renderShell();
    try {
      for (let i = 0; i < pairs.length; i += MAX_CART_PUT_BATCH) {
        const chunk = pairs.slice(i, i + MAX_CART_PUT_BATCH);
        await sendCommand({ type: "cartPutMany", items: chunk });
      }
      state.cartPutPicked = {};
      setStatus(`已放入手推車 ${pairs.length} 項`, "ok");
    } catch (err) {
      setStatus(`放入手推車失敗：${err?.message || String(err)}`, "error");
    } finally {
      state.busy = false;
      renderShell();
    }
  }

  async function runCartTakeList(pairs) {
    if (state.busy || !pairs.length) return;
    state.busy = true;
    renderShell();
    let done = 0;
    try {
      for (const p of pairs) {
        await sendCommand({ type: "cartTake", uid: p.uid, qty: p.qty });
        done += 1;
        delete state.cartTakePicked[p.uid];
      }
      setStatus(`已從手推車取出 ${done} 項`, "ok");
    } catch (err) {
      setStatus(`取出手推車失敗（已取出 ${done} 項）：${err?.message || String(err)}`, "error");
    } finally {
      state.busy = false;
      renderShell();
    }
  }

  async function runRentCart() {
    if (state.busy) return;
    state.busy = true;
    renderShell();
    try {
      await sendCommand({ type: "rentCart" }, { maxAttempts: 1 });
      setStatus("已租用手推車", "ok");
    } catch (err) {
      setStatus(`租用手推車失敗：${err?.message || String(err)}`, "error");
    } finally {
      state.busy = false;
      renderShell();
    }
  }

  async function runReturnCart() {
    if (state.busy) return;
    const blocker = getReturnCartBlocker(state.snapshot);
    if (blocker) {
      setStatus(blocker, "warn");
      return;
    }
    if (!window.confirm("歸還手推車？\n歸還不退費，之後要再用需要重新付租金。")) return;
    state.busy = true;
    renderShell();
    try {
      await sendCommand({ type: "returnCart" }, { maxAttempts: 1 });
      state.cartPutPicked = {};
      state.cartTakePicked = {};
      state.sellPicked = {};
      setStatus("已歸還手推車", "ok");
    } catch (err) {
      setStatus(`歸還手推車失敗：${err?.message || String(err)}`, "error");
    } finally {
      state.busy = false;
      renderShell();
    }
  }

  async function runPurifyCartOre(toId, qty) {
    if (state.busy || !(qty > 0)) return;
    state.busy = true;
    renderShell();
    try {
      await sendCommand({ type: "purifyOre", itemId: toId, qty, where: "cart" }, { maxAttempts: 1 });
      setStatus(`已在手推車合成 ${getItemMeta(toId, state.catalogs).name} ×${qty}`, "ok");
    } catch (err) {
      setStatus(`原石合成失敗：${err?.message || String(err)}`, "error");
    } finally {
      state.busy = false;
      renderShell();
    }
  }

  async function runVendOpen() {
    const title = state.sellTitle.trim();
    const cartItems = state.snapshot?.cart?.items || [];
    const byUid = new Map(cartItems.map((it) => [it.uid, it]));
    const items = [];
    const priceUpdates = {};
    for (const [uidStr, cfg] of Object.entries(state.sellPicked)) {
      const uid = Number(uidStr);
      const it = byUid.get(uid);
      if (!it) continue;
      const qty = Math.floor(Number(cfg?.qty) || 0);
      const price = Math.floor(Number(cfg?.price) || 0);
      if (qty < 1 || qty > it.qty || price < 1 || price > MAX_PRICE) {
        setStatus(`請確認「${formatItemLabel(it, state.catalogs)}」的數量與單價`, "error");
        return;
      }
      items.push({ cartUid: uid, qty, price });
      priceUpdates[itemPriceSig(it, state.catalogs)] = price;
    }
    if (!title || !items.length) {
      setStatus("請填寫攤位名稱並至少勾選 1 件商品", "error");
      return;
    }
    state.busy = true;
    renderShell();
    try {
      saveNativeVendPrices(state.charId, priceUpdates);
      await sendCommand({ type: "vendOpen", title, items }, { maxAttempts: 1 });
      state.sellPicked = {};
      setStatus(`攤位「${title}」已開張（${items.length} 件商品）`, "ok");
    } catch (err) {
      setStatus(`開攤失敗：${err?.message || String(err)}`, "error");
    } finally {
      state.busy = false;
      renderShell();
    }
  }

  async function runVendClose() {
    if (state.busy) return;
    state.busy = true;
    renderShell();
    try {
      await sendCommand({ type: "vendClose" }, { maxAttempts: 1 });
      setStatus("已收攤", "ok");
    } catch (err) {
      setStatus(`收攤失敗：${err?.message || String(err)}`, "error");
    } finally {
      state.busy = false;
      renderShell();
    }
  }

  async function runBuyStoreOpen() {
    const title = state.buyingOpenTitle.trim();
    const limit = Math.floor(Number(state.buyingOpenLimit) || 0);
    const items = [];
    for (const [idStr, cfg] of Object.entries(state.buyingOpenPicked)) {
      const itemId = Number(idStr);
      const qty = Math.floor(Number(cfg?.qty) || 0);
      const price = Math.floor(Number(cfg?.price) || 0);
      if (qty < 1 || qty > MAX_STACK || price < 1 || price > MAX_PRICE) {
        setStatus(`請確認「${getItemMeta(itemId, state.catalogs).name}」的收購數量與單價`, "error");
        return;
      }
      items.push({ itemId, qty, price });
    }
    if (!title || !items.length || limit < 1) {
      setStatus("請填寫店名、預算上限並至少選擇 1 種收購道具", "error");
      return;
    }
    state.busy = true;
    renderShell();
    try {
      await sendCommand({ type: "buyOpen", title, limit, items }, { maxAttempts: 1 });
      state.buyingOpenPicked = {};
      state.buyingOpenTitle = "";
      state.buyingOpenLimit = "";
      setStatus(`收購商店「${title}」已開張`, "ok");
    } catch (err) {
      setStatus(`開收購商店失敗：${err?.message || String(err)}`, "error");
    } finally {
      state.busy = false;
      renderShell();
    }
  }

  async function runBuyStoreClose() {
    if (state.busy) return;
    state.busy = true;
    renderShell();
    try {
      await sendCommand({ type: "buyClose" }, { maxAttempts: 1 });
      setStatus("已關閉收購商店", "ok");
    } catch (err) {
      setStatus(`收店失敗：${err?.message || String(err)}`, "error");
    } finally {
      state.busy = false;
      renderShell();
    }
  }

  // ── Drag-to-Select Support for Cart Dual Pane ─────────────────────────────
  let dragSelect = null;
  window.addEventListener("pointerup", () => {
    if (!dragSelect) return;
    dragSelect = null;
    document.body.classList.remove("pq-vd-dragging");
  });

  function setCartRowPicked(pane, key, maxQty, on) {
    const map = pane === "put" ? state.cartPutPicked : state.cartTakePicked;
    if (on) {
      if (!(key in map)) map[key] = maxQty;
    } else {
      delete map[key];
    }
  }

  function applyCartRange(pane, entries, fromKey, toKey, on) {
    const keys = entries.map((e) => e.key);
    const i1 = keys.indexOf(fromKey);
    const i2 = keys.indexOf(toKey);
    if (i1 < 0 || i2 < 0) return;
    const [lo, hi] = i1 <= i2 ? [i1, i2] : [i2, i1];
    for (let i = lo; i <= hi; i += 1) {
      const e = entries[i];
      const maxQ = pane === "put"
        ? e.item.qty
        : computeCartRemainingTakeQty(state.snapshot, e.item.itemId, e.item.qty, state.catalogs);
      if (pane === "take" && maxQ <= 0) continue;
      setCartRowPicked(pane, e.key, Math.max(1, maxQ), on);
    }
  }

  // ── Shell Height Locking & Narrow-Pane Auto-Compact ───────────────────────
  let shellResizeObserver = null;
  let shellResizeRaf = 0;

  function syncShellMaxHeight(shell) {
    if (!shell || !shell.isConnected) return;
    if (shell.classList.contains("is-native-mode")) {
      shell.classList.remove("is-compact-scroll", "is-narrow");
      shell.style.removeProperty("--pq-vd-max-h");
      return;
    }

    const rect = shell.getBoundingClientRect();
    const paneW = rect.width || shell.parentElement?.getBoundingClientRect?.().width || window.innerWidth;
    const isNarrow = window.innerWidth <= 780 || (paneW > 0 && paneW <= 780);
    shell.classList.toggle("is-narrow", isNarrow);
    if (!isNarrow) shell.classList.remove("is-browse-folded");
    const fold = shell.querySelector(".pq-vd-fold");
    if (fold) {
      const expanded = !shell.classList.contains("is-browse-folded");
      const label = expanded ? "收起" : "展開";
      if (fold.textContent !== label) fold.textContent = label;
      fold.setAttribute("aria-expanded", String(expanded));
    }

    let bottom = window.innerHeight - 10;
    for (let el = shell.parentElement; el && el !== document.body; el = el.parentElement) {
      const ov = getComputedStyle(el).overflowY;
      if (/auto|scroll|hidden|clip/.test(ov)) {
        const er = el.getBoundingClientRect();
        if (er.height > 120) bottom = Math.min(bottom, er.top + el.clientHeight - 6);
      }
    }
    const availH = Math.floor(bottom - rect.top);

    // Check whether header + top filter/meter bars leave enough vertical space for the main results card
    let fixedChromeH = 0;
    for (const sel of [".pq-vd-header", ".pq-vd-status", ".pq-vd-filter-card", ".pq-vd-meters", ".pq-vd-util-strip"]) {
      const node = shell.querySelector(sel);
      if (node) fixedChromeH += node.getBoundingClientRect().height + 6;
    }
    const cramped = availH - fixedChromeH < 240;
    // Only drop fixed-height fill when vertical height itself is short/cramped — tall narrow windows still fill full Y height!
    const isCompact = window.innerHeight <= 620 || availH < 420 || cramped;

    shell.classList.toggle("is-compact-scroll", isCompact);
    if (isCompact) {
      shell.style.removeProperty("--pq-vd-max-h");
    } else {
      const h = Math.max(320, availH);
      shell.style.setProperty("--pq-vd-max-h", `${h}px`);
    }

    if (typeof ResizeObserver === "function" && shell.parentElement) {
      if (!shellResizeObserver) {
        shellResizeObserver = new ResizeObserver(() => {
          if (shellResizeRaf) return;
          shellResizeRaf = requestAnimationFrame(() => {
            shellResizeRaf = 0;
            if (state.mountedShell?.isConnected) syncShellMaxHeight(state.mountedShell);
          });
        });
      }
      if (shell.__pqObservedParent !== shell.parentElement) {
        if (shell.__pqObservedParent) {
          try { shellResizeObserver.unobserve(shell.__pqObservedParent); } catch {}
        }
        shell.__pqObservedParent = shell.parentElement;
        try { shellResizeObserver.observe(shell.parentElement); } catch {}
      }
    }
  }

  // ── Rendering Helpers ─────────────────────────────────────────────────────
  function openDetailModal(item, extra = {}) {
    state.detailModal = { item, ...extra };
    renderShell();
  }

  function makePriceTextEl(price, { isLow = false } = {}) {
    const d = describePriceDisplay(price);
    const el = document.createElement("span");
    el.className = `pq-vd-price-val is-tier-${d.tier}${isLow ? " is-low" : ""}`;
    el.textContent = state.priceMode === "zh" ? d.zh : d.exact;
    el.title = state.priceMode === "zh" ? `精準金額：${d.exact}` : (d.unit ? `約 ${d.zh}` : d.exact);
    return el;
  }

  function makeListingTable(headers) {
    const tbl = document.createElement("table");
    tbl.className = "pq-vd-table";
    const thead = document.createElement("thead");
    const tr = document.createElement("tr");
    for (const h of headers) {
      const th = document.createElement("th");
      th.textContent = h.label;
      if (h.cls) th.className = h.cls;
      tr.append(th);
    }
    thead.append(tr);
    const tbody = document.createElement("tbody");
    tbl.append(thead, tbody);
    return { tbl, tbody };
  }

  function appendListingTable(scroll, headers, rows, buildTr) {
    scroll.classList.add("is-table-scroll");
    const { tbl, tbody } = makeListingTable(headers);
    for (const r of rows) tbody.append(buildTr(r));
    scroll.append(tbl);
  }

  function renderBrowseTab(body, restoredTop = 0) {
    const snap = state.snapshot;
    const curMapId = snap?.mapId || "";
    const inTown = isInTown(curMapId);

    // 1. Search & Filters Card
    const fCard = document.createElement("div");
    fCard.className = "pq-vd-filter-card";

    const row1 = document.createElement("div");
    row1.className = "pq-vd-filter-row";

    const sWrap = document.createElement("div");
    sWrap.className = "pq-vd-search-wrap";
    const sIn = document.createElement("input");
    sIn.type = "search";
    sIn.className = "pq-vd-in pq-vd-search-in";
    sIn.placeholder = "搜尋全服攤位道具名稱（選好條件後按 Enter 或點「搜尋全服」）…";
    sIn.maxLength = 40;
    sIn.value = state.searchParams.q;
    sIn.dataset.pqFocusKey = "vd-search-q";

    const clr = document.createElement("button");
    clr.type = "button";
    clr.className = "pq-vd-search-clr";
    clr.textContent = "✕";
    clr.hidden = !state.searchParams.q;

    const acHost = document.createElement("div");
    let sComposing = false;

    const searchBtn = document.createElement("button");
    searchBtn.type = "button";
    searchBtn.className = "pq-vd-btn is-primary";
    searchBtn.disabled = state.searchLoading;
    searchBtn.textContent = state.searchLoading ? "搜尋中…" : "搜尋全服";
    searchBtn.addEventListener("click", () => void runVendingSearch(false));

    const saveBmBtn = document.createElement("button");
    saveBmBtn.type = "button";
    saveBmBtn.className = "pq-vd-btn";
    saveBmBtn.title = "將目前搜尋條件存成常用書籤";
    saveBmBtn.disabled = !state.searchParams.q.trim() && !state.searchParams.kind;
    saveBmBtn.textContent = "★ 存為書籤";

    const refreshAutocompleteInPlace = () => {
      acHost.replaceChildren();
      clr.hidden = !state.searchParams.q;
      saveBmBtn.disabled = !state.searchParams.q.trim() && !state.searchParams.kind;
      if (!state.searchAcOpen || !state.searchParams.q.trim()) return;
      const suggestions = suggestItemNames(state.searchParams.q, state.catalogs, 10);
      if (!suggestions.length) return;
      const ac = document.createElement("div");
      ac.className = "pq-vd-ac-menu";
      for (const sg of suggestions) {
        const opt = document.createElement("button");
        opt.type = "button";
        opt.className = "pq-vd-ac-item";
        opt.append(makeItemIconEl(sg.id));
        const nm = document.createElement("span");
        nm.textContent = equipmentLabel(sg.name, sg);
        const cat = document.createElement("span");
        cat.className = "pq-vd-ac-cat";
        cat.textContent = `#${sg.id}`;
        opt.append(nm, cat);
        opt.addEventListener("mousedown", (ev) => {
          ev.preventDefault();
          state.searchParams.q = sg.name;
          sIn.value = sg.name;
          state.searchAcOpen = false;
          refreshAutocompleteInPlace();
        });
        ac.append(opt);
      }
      acHost.append(ac);
    };

    sIn.addEventListener("compositionstart", () => { sComposing = true; });
    sIn.addEventListener("compositionend", () => {
      sComposing = false;
      state.searchParams.q = sIn.value;
      state.searchAcOpen = Boolean(sIn.value.trim());
      refreshAutocompleteInPlace();
    });
    sIn.addEventListener("input", () => {
      state.searchParams.q = sIn.value;
      if (sComposing) return;
      state.searchAcOpen = Boolean(sIn.value.trim());
      refreshAutocompleteInPlace();
    });
    sIn.addEventListener("blur", () => {
      if (state.searchAcOpen) {
        state.searchAcOpen = false;
        refreshAutocompleteInPlace();
      }
    });
    sIn.addEventListener("keydown", (e) => {
      if (e.isComposing || sComposing || e.keyCode === 229) return;
      if (e.key === "Enter") {
        e.preventDefault();
        state.searchAcOpen = false;
        refreshAutocompleteInPlace();
        void runVendingSearch(false);
      } else if (e.key === "Escape") {
        state.searchAcOpen = false;
        refreshAutocompleteInPlace();
      }
    });
    clr.addEventListener("click", () => {
      state.searchParams.q = "";
      sIn.value = "";
      state.searchAcOpen = false;
      refreshAutocompleteInPlace();
      sIn.focus({ preventScroll: true });
    });

    sWrap.append(sIn, clr, acHost);
    refreshAutocompleteInPlace();

    saveBmBtn.addEventListener("click", () => {
      const p = state.searchParams;
      const label = [
        p.q.trim(),
        p.kind ? (VENDING_KINDS.find((k) => k.id === p.kind)?.name || p.kind) : "",
        p.refine > 0 ? `+${p.refine}` : "",
      ].filter(Boolean).join(" · ");
      if (!label) return;
      state.bookmarks = [{ label, params: { ...p } }, ...state.bookmarks.filter((b) => b.label !== label)].slice(0, 12);
      writeJsonLs(LS_BOOKMARKS, state.bookmarks);
      setStatus(`已加入常用搜尋「${label}」`, "ok", 2500);
    });

    row1.append(sWrap, searchBtn, saveBmBtn);
    fCard.append(row1);

    // Filter selects row (changing dropdowns NEVER auto-fires API — user clicks 搜尋全服 when ready)
    const row2 = document.createElement("div");
    row2.className = "pq-vd-filter-row";

    const kindSel = document.createElement("select");
    kindSel.className = "pq-vd-in pq-vd-sel";
    kindSel.append(new Option("全部種類", ""));
    for (const k of VENDING_KINDS) kindSel.append(new Option(k.name, k.id));
    kindSel.value = state.searchParams.kind;
    kindSel.addEventListener("change", () => {
      state.searchParams.kind = kindSel.value;
      state.searchParams.part = "";
      if (!REFINE_SUPPORTED_KINDS.has(kindSel.value)) state.searchParams.refine = 0;
      renderShell();
    });
    row2.append(kindSel);

    const curKindObj = VENDING_KINDS.find((k) => k.id === state.searchParams.kind);
    if (curKindObj && curKindObj.parts.length > 0) {
      const partSel = document.createElement("select");
      partSel.className = "pq-vd-in pq-vd-sel";
      partSel.append(new Option("全部部位", ""));
      for (const pt of curKindObj.parts) partSel.append(new Option(pt.name, pt.id));
      partSel.value = state.searchParams.part;
      partSel.addEventListener("change", () => {
        state.searchParams.part = partSel.value;
        renderShell();
      });
      row2.append(partSel);
    }

    if (REFINE_SUPPORTED_KINDS.has(state.searchParams.kind)) {
      const refSel = document.createElement("select");
      refSel.className = "pq-vd-in pq-vd-sel";
      refSel.append(new Option("不限精煉", "0"));
      for (const r of [4, 5, 6, 7, 8, 9, 10]) refSel.append(new Option(`精煉 +${r} 以上`, String(r)));
      refSel.value = String(state.searchParams.refine || 0);
      refSel.addEventListener("change", () => {
        state.searchParams.refine = Number(refSel.value) || 0;
        renderShell();
      });
      row2.append(refSel);
    }

    const orderSel = document.createElement("select");
    orderSel.className = "pq-vd-in pq-vd-sel";
    orderSel.append(new Option("單價低→高", "asc"), new Option("單價高→低", "desc"));
    orderSel.value = state.searchParams.order;
    orderSel.addEventListener("change", () => {
      state.searchParams.order = orderSel.value;
      if (state.searchResult) {
        state.searchResult.params = { ...state.searchResult.params, order: orderSel.value };
      }
      renderShell();
    });
    row2.append(orderSel);

    const maxPIn = document.createElement("input");
    maxPIn.type = "number";
    maxPIn.className = "pq-vd-in pq-vd-price-in";
    maxPIn.placeholder = "最高單價過濾";
    maxPIn.value = state.searchMaxPrice;
    maxPIn.dataset.pqFocusKey = "vd-max-p";
    maxPIn.addEventListener("input", () => {
      state.searchMaxPrice = maxPIn.value;
      renderShell({ preserveFocusKey: "vd-max-p" });
    });
    row2.append(maxPIn);

    const cardsLbl = document.createElement("label");
    cardsLbl.className = "pq-vd-check-lbl";
    const cardsCb = document.createElement("input");
    cardsCb.type = "checkbox";
    cardsCb.checked = state.searchParams.cards;
    cardsCb.addEventListener("change", () => {
      state.searchParams.cards = cardsCb.checked;
      renderShell();
    });
    cardsLbl.append(cardsCb, document.createTextNode("含已插此卡裝備"));
    row2.append(cardsLbl);

    const townOnlyBtn = document.createElement("button");
    townOnlyBtn.type = "button";
    townOnlyBtn.className = `pq-vd-chip${state.searchOnlyTown ? " is-active" : ""}`;
    townOnlyBtn.textContent = "只看本城可買";
    townOnlyBtn.addEventListener("click", () => {
      state.searchOnlyTown = !state.searchOnlyTown;
      renderShell();
    });
    row2.append(townOnlyBtn);
    fCard.append(row2);

    // Bookmarks & Recent History strip
    if (state.bookmarks.length > 0 || state.history.length > 0) {
      const strip = document.createElement("div");
      strip.className = "pq-vd-chip-strip";
      if (state.bookmarks.length > 0) {
        const bLbl = document.createElement("span");
        bLbl.className = "pq-vd-dim";
        bLbl.textContent = "書籤：";
        strip.append(bLbl);
        for (const bm of state.bookmarks) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "pq-vd-pill is-warn";
          b.textContent = `★ ${bm.label}`;
          b.title = "點一下立即搜尋；右鍵刪除書籤";
          b.addEventListener("click", () => {
            state.searchParams = { ...state.searchParams, ...bm.params };
            void runVendingSearch(false);
          });
          b.addEventListener("contextmenu", (ev) => {
            ev.preventDefault();
            state.bookmarks = state.bookmarks.filter((x) => x.label !== bm.label);
            writeJsonLs(LS_BOOKMARKS, state.bookmarks);
            renderShell();
          });
          strip.append(b);
        }
      }
      if (state.history.length > 0) {
        const hLbl = document.createElement("span");
        hLbl.className = "pq-vd-dim";
        hLbl.textContent = "最近：";
        strip.append(hLbl);
        for (const h of state.history.slice(0, 6)) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "pq-vd-pill";
          b.textContent = h.label;
          b.addEventListener("click", () => {
            state.searchParams = { ...state.searchParams, ...h.params };
            void runVendingSearch(false);
          });
          strip.append(b);
        }
      }
      fCard.append(strip);
    }

    if (state.searchError) {
      const errEl = document.createElement("div");
      errEl.className = "pq-vd-danger-txt";
      errEl.textContent = state.searchError;
      fCard.append(errEl);
    }

    body.append(fCard);

    // 2. Results / Town Stalls Main Card
    const mainCard = document.createElement("div");
    mainCard.className = "pq-vd-card is-grow";

    const hd = document.createElement("div");
    hd.className = "pq-vd-card-head";
    const subTabs = document.createElement("div");
    subTabs.className = "pq-vd-card-tools";

    const viewTown = getActiveBrowseTown();
    const viewingCurrentTown = Boolean(curMapId && viewTown === curMapId);

    const townBtn = document.createElement("button");
    townBtn.type = "button";
    townBtn.className = `pq-vd-pill${state.browseSub === "town" ? " is-active" : ""}`;
    townBtn.textContent = `${viewingCurrentTown ? "本城" : shortTownLabel(viewTown)}攤位（${state.townStalls.length}）`;
    townBtn.addEventListener("click", () => {
      state.browseSub = "town";
      if (state.townStallsMapId !== viewTown) void fetchTownStalls(true);
      else renderShell();
    });

    const searchResCount = state.searchResult
      ? state.searchResult.shops.reduce((a, s) => a + (s.items?.length || 0), 0)
      : 0;
    const resBtn = document.createElement("button");
    resBtn.type = "button";
    resBtn.className = `pq-vd-pill${state.browseSub === "search" ? " is-active" : ""}`;
    resBtn.textContent = state.searchResult ? `搜尋結果（${searchResCount}）` : "搜尋結果";
    resBtn.addEventListener("click", () => {
      state.browseSub = "search";
      renderShell();
    });
    const fold = document.createElement("button");
    fold.type = "button";
    fold.className = "pq-vd-pill pq-vd-fold";
    fold.title = "切換上方搜尋與篩選";
    subTabs.append(townBtn, resBtn, fold);

    const rightTools = document.createElement("div");
    rightTools.className = "pq-vd-card-tools";
    if (state.browseSub === "town") {
      const townSel = makeTownPickerSelect(viewTown, curMapId, (pickedId) => {
        state.browseTownOverride = pickedId === curMapId ? "" : pickedId;
        state.savedBrowseTown = pickedId;
        writeLs(LS_BROWSE_TOWN, pickedId);
        state.townStallQty = {};
        void fetchTownStalls(true);
      });
      const localIn = document.createElement("input");
      localIn.type = "search";
      localIn.className = "pq-vd-in";
      localIn.placeholder = "篩選攤名／店主／品名…";
      localIn.value = state.townLocalFilter;
      localIn.dataset.pqFocusKey = "vd-town-filter";
      localIn.addEventListener("input", () => {
        state.townLocalFilter = localIn.value;
        renderShell({ preserveFocusKey: "vd-town-filter" });
      });
      const refBtn = document.createElement("button");
      refBtn.type = "button";
      refBtn.className = "pq-vd-pill";
      refBtn.disabled = state.townStallsLoading;
      refBtn.textContent = state.townStallsLoading ? "讀取中…" : "重新整理";
      refBtn.addEventListener("click", () => void fetchTownStalls(true));
      rightTools.append(townSel, localIn, refBtn);
    } else if (state.searchResult) {
      const refBtn = document.createElement("button");
      refBtn.type = "button";
      refBtn.className = "pq-vd-pill";
      refBtn.disabled = state.searchLoading;
      refBtn.textContent = "重新搜尋";
      refBtn.addEventListener("click", () => void runVendingSearch(false));
      rightTools.append(refBtn);
    }
    hd.append(subTabs, rightTools);
    mainCard.append(hd);

    const scroll = document.createElement("div");
    scroll.className = "pq-vd-scroll";

    if (state.browseSub === "search") {
      renderVendingSearchResults(mainCard, scroll, curMapId);
    } else {
      renderTownStallsList(scroll, curMapId, viewTown);
    }

    // Keep the live list mounted during gestures so momentum and selection survive.
    const shell = state.mountedShell;
    const setFolded = folded => {
      if (!scroll.isConnected || !shell.classList.contains("is-narrow") ||
          shell.classList.contains("is-browse-folded") === folded) return;
      shell.classList.toggle("is-browse-folded", folded);
      syncShellMaxHeight(shell);
    };
    fold.addEventListener("click", () => setFolded(!shell.classList.contains("is-browse-folded")));
    let lastTop = restoredTop;
    scroll.addEventListener("scroll", () => {
      const top = Math.max(0, scroll.scrollTop);
      if (top > lastTop && top >= 12) setFolded(true);
      // A taller list can clamp scrollTop to zero without a reverse gesture.
      if (top <= 1 && lastTop > top && scroll.scrollHeight > scroll.clientHeight) setFolded(false);
      lastTop = top;
    }, { passive: true });
    let start = null;
    scroll.addEventListener("touchstart", e => {
      start = e.touches.length === 1 ? e.touches[0] : null;
    }, { passive: true });
    scroll.addEventListener("touchmove", e => {
      if (!start || e.touches.length !== 1) return;
      const dy = start.clientY - e.touches[0].clientY;
      if (Math.abs(dy) < 14 || Math.abs(dy) <= Math.abs(start.clientX - e.touches[0].clientX)) return;
      if (dy > 0 || scroll.scrollTop <= 1) setFolded(dy > 0);
      start = null;
    }, { passive: true });
    mainCard.append(scroll);
    body.append(mainCard);
  }

  function renderVendingSearchResults(card, scroll, curMapId) {
    const res = state.searchResult;
    if (!res) {
      scroll.innerHTML = '<div class="pq-vd-empty">在上方輸入道具名稱或選擇種類，點「搜尋全服」即可比價並直接購買。</div>';
      return;
    }

    const maxPriceCap = Number(state.searchMaxPrice) > 0 ? Number(state.searchMaxPrice) : Infinity;
    const seen = new Set();
    let rows = [];
    for (const shop of res.shops || []) {
      for (const it of shop.items || []) {
        const key = `${shop.vendorId}:${it.cartUid}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (state.searchOnlyTown && shop.mapId !== curMapId) continue;
        if (Number(it.price) > maxPriceCap) continue;
        rows.push({ shop, item: it, key, sameTown: shop.mapId === curMapId });
      }
    }
    rows.sort((a, b) => res.params.order === "desc" ? (b.item.price - a.item.price) : (a.item.price - b.item.price));

    // Summary stats bar
    if (rows.length > 0) {
      const prices = rows.map((r) => Number(r.item.price) || 0).filter((p) => p > 0).sort((a, b) => a - b);
      const minP = prices[0] || 0;
      const midP = prices[Math.floor(prices.length / 2)] || 0;
      const totalQty = rows.reduce((s, r) => s + (Number(r.item.qty) || 0), 0);
      const townCnt = rows.filter((r) => r.sameTown).length;
      const bar = document.createElement("div");
      bar.className = "pq-vd-stats-bar";
      bar.innerHTML = `<span>顯示 <b>${rows.length}</b> 筆（共 ${totalQty.toLocaleString()} 件）</span>`
        + `<span>最低 <b style="color:var(--pq-vd-ok)">${formatPriceByMode(minP, state.priceMode)}</b></span>`
        + `<span>中位 <b>${formatPriceByMode(midP, state.priceMode)}</b></span>`
        + `<span>本城可買 <b>${townCnt}</b> 筆</span>`
        + (res.total != null ? `<span class="pq-vd-dim">全服符合 ${res.total.toLocaleString()} 筆</span>` : "");
      card.append(bar);
    }

    if (!rows.length) {
      scroll.innerHTML = '<div class="pq-vd-empty">目前沒有符合篩選條件的攤位商品。</div>';
      return;
    }

    const lowestPrice = Math.min(...rows.map((r) => Number(r.item.price) || Infinity));
    const searchHeaders = [
      { label: "道具／攤位", cls: "is-col-item" },
      { label: "單價", cls: "is-col-price" },
      { label: "庫存", cls: "is-col-qty" },
      { label: "購買", cls: "is-col-act" },
    ];

    appendListingTable(scroll, searchHeaders, rows, (r) => {
      const { shop, item, key, sameTown } = r;
      const cooling = Date.now() - (Number(shop.openedAt) || 0) < NEW_STALL_COOLDOWN_MS;
      const cards = resolveCardNames(item, state.catalogs);

      const tr = document.createElement("tr");

      // Col 1: Item & stall subline
      const tdItem = document.createElement("td");
      tdItem.className = "is-col-item";
      const top = document.createElement("div");
      top.className = "pq-vd-row-top";
      top.append(makeItemIconEl(item.itemId));
      const nm = document.createElement("span");
      nm.className = "pq-vd-item-name";
      nm.textContent = formatItemLabel(item, state.catalogs);
      nm.addEventListener("click", () => openDetailModal(item, { price: item.price, vendorName: shop.vendorName, mapId: shop.mapId }));
      top.append(nm);
      if (cards.length > 0) {
        const cTag = document.createElement("span");
        cTag.className = "pq-vd-tag is-card";
        cTag.textContent = cards.join("／");
        top.append(cTag);
      }
      const sub = document.createElement("div");
      sub.className = "pq-vd-submeta";
      const tTag = document.createElement("span");
      tTag.className = `pq-vd-tag${sameTown ? " is-ok" : ""}`;
      tTag.textContent = sameTown ? "本城" : townLabel(shop.mapId);
      sub.append(tTag);
      if (cooling) {
        const cTag = document.createElement("span");
        cTag.className = "pq-vd-tag is-warn";
        cTag.textContent = "冷卻中";
        sub.append(cTag);
      }
      sub.append(document.createTextNode(`「${shop.title}」— ${shop.vendorName} · ${formatOpenedAgo(shop.openedAt)}`));
      tdItem.append(top, sub);

      // Col 2: Price
      const tdPrice = document.createElement("td");
      tdPrice.className = "is-col-price";
      tdPrice.dataset.label = "單價";
      tdPrice.append(makePriceTextEl(item.price, { isLow: Number(item.price) === lowestPrice }));

      // Col 3: Qty
      const tdQty = document.createElement("td");
      tdQty.className = "is-col-qty";
      tdQty.dataset.label = "庫存";
      tdQty.textContent = `剩 ${Number(item.qty).toLocaleString()}`;

      // Col 4: Actions
      const tdAct = document.createElement("td");
      tdAct.className = "is-col-act";
      const actWrap = document.createElement("div");
      actWrap.className = "pq-vd-act-cell";

      const infoBtn = document.createElement("button");
      infoBtn.type = "button";
      infoBtn.className = "pq-vd-icon-btn";
      infoBtn.textContent = "i";
      infoBtn.title = "檢視物品資訊與大圖";
      infoBtn.addEventListener("click", () => openDetailModal(item, { price: item.price, vendorName: shop.vendorName, mapId: shop.mapId }));
      actWrap.append(infoBtn);

      if (sameTown) {
        const curQty = state.searchBuyQty[key] ?? 1;
        const qIn = document.createElement("input");
        qIn.type = "number";
        qIn.className = "pq-vd-in pq-vd-qty-in";
        qIn.min = "1";
        qIn.max = String(item.qty);
        qIn.value = String(curQty);
        qIn.disabled = state.busy || cooling;
        qIn.addEventListener("input", () => {
          const v = Math.max(1, Math.min(item.qty, Math.floor(Number(qIn.value) || 1)));
          state.searchBuyQty[key] = v;
        });

        const buyBtn = document.createElement("button");
        buyBtn.type = "button";
        buyBtn.className = "pq-vd-pill is-ok";
        buyBtn.disabled = state.busy || cooling;
        buyBtn.textContent = "購買";
        buyBtn.addEventListener("click", () => {
          const q = Math.max(1, Math.min(item.qty, Math.floor(Number(state.searchBuyQty[key] ?? 1) || 1)));
          const cost = q * Number(item.price);
          if (cost >= 1000000 && !window.confirm(`確定向 ${shop.vendorName} 購買 ${formatItemLabel(item, state.catalogs)} ×${q}，花費 ${cost.toLocaleString()} Zeny？`)) {
            return;
          }
          void buyFromVendor(shop.vendorId, [{ cartUid: item.cartUid, qty: q, price: item.price }]);
        });
        actWrap.append(qIn, buyBtn);
      } else {
        const wInfo = computeTownWarpInfo(shop.mapId, state.snapshot);
        const flyBtn = document.createElement("button");
        flyBtn.type = "button";
        flyBtn.className = "pq-vd-pill";
        flyBtn.disabled = state.busy || Boolean(wInfo.blocker);
        flyBtn.textContent = `飛往${shortTownLabel(shop.mapId)}`;
        flyBtn.title = wInfo.blocker || `傳送至「${townLabel(shop.mapId)}」（${wInfo.label}）`;
        flyBtn.addEventListener("click", () => void warpToTown(shop.mapId, { confirm: true }));
        actWrap.append(flyBtn);
      }
      tdAct.append(actWrap);

      tr.append(tdItem, tdPrice, tdQty, tdAct);
      return tr;
    });

    const canLoadMore = Boolean(res.truncated && res.maxDepth != null && (res.next || 0) < res.maxDepth);
    if (canLoadMore) {
      const moreWrap = document.createElement("div");
      moreWrap.style.textAlign = "center";
      moreWrap.style.padding = "6px 0";
      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "pq-vd-btn";
      moreBtn.disabled = state.searchLoading;
      moreBtn.textContent = state.searchLoading ? "載入中…" : "載入更多結果";
      moreBtn.addEventListener("click", () => void runVendingSearch(true));
      moreWrap.append(moreBtn);
      scroll.append(moreWrap);
    }
  }

  function renderTownStallsList(scroll, curMapId, viewTown) {
    if (state.townStallsLoading && !state.townStalls.length) {
      scroll.innerHTML = `<div class="pq-vd-empty">正在讀取「${townLabel(viewTown)}」攤位…</div>`;
      return;
    }
    const viewingRemote = Boolean(viewTown && viewTown !== curMapId);
    if (viewingRemote) {
      const wInfo = computeTownWarpInfo(viewTown, state.snapshot);
      const remoteNote = document.createElement("div");
      remoteNote.className = "pq-vd-filter-row";
      remoteNote.style.padding = "2px 0 4px";
      const txt = document.createElement("span");
      txt.className = "pq-vd-dim";
      txt.textContent = `遠端瀏覽「${townLabel(viewTown)}」（目前人在 ${townLabel(curMapId)}；回到該城即可購買）。`;
      const flyBtn = document.createElement("button");
      flyBtn.type = "button";
      flyBtn.className = "pq-vd-pill is-active";
      flyBtn.disabled = state.busy || Boolean(wInfo.blocker);
      flyBtn.textContent = `飛往${shortTownLabel(viewTown)}（${wInfo.label}）`;
      flyBtn.title = wInfo.blocker || `立即傳送至「${townLabel(viewTown)}」`;
      flyBtn.addEventListener("click", () => void warpToTown(viewTown, { confirm: true }));
      remoteNote.append(txt, flyBtn);
      scroll.append(remoteNote);
    }
    if (state.townStallsCut) {
      const note = document.createElement("div");
      note.className = "pq-vd-danger-txt";
      note.textContent = `「${shortTownLabel(viewTown)}」共有 ${state.townStallsCut.total.toLocaleString()} 個攤位，僅顯示最新 ${state.townStallsCut.limit.toLocaleString()} 個；找特定道具請用上方全服搜尋。`;
      scroll.append(note);
    }

    const kw = state.townLocalFilter.trim().toLowerCase();
    const stalls = kw
      ? state.townStalls.filter((s) => {
        if (String(s.title || "").toLowerCase().includes(kw)) return true;
        if (String(s.vendorName || "").toLowerCase().includes(kw)) return true;
        return (s.items || []).some((it) => formatItemLabel(it, state.catalogs).toLowerCase().includes(kw));
      })
      : state.townStalls;

    if (!stalls.length) {
      scroll.innerHTML = `<div class="pq-vd-empty">${kw ? "此城鎮沒有符合篩選的攤位。" : `「${townLabel(viewTown)}」目前沒有其他人的攤位，可切換上方城鎮選單瀏覽其他城鎮。`}</div>`;
      return;
    }

    const grid = document.createElement("div");
    grid.className = "pq-vd-stall-grid";
    const frag = document.createDocumentFragment();
    for (const shop of stalls) {
      const shopMapId = shop.mapId || viewTown;
      const sameTown = String(shopMapId) === String(curMapId || "");
      const cooling = Date.now() - (Number(shop.openedAt) || 0) < NEW_STALL_COOLDOWN_MS;
      const card = document.createElement("div");
      card.className = "pq-vd-stall-card";

      const hd = document.createElement("div");
      hd.className = "pq-vd-stall-hd";
      const hdL = document.createElement("div");
      hdL.className = "pq-vd-row-top";
      const tt = document.createElement("b");
      tt.textContent = `「${shop.title}」`;
      const own = document.createElement("span");
      own.className = "pq-vd-dim";
      own.textContent = `— ${shop.vendorName} · ${formatOpenedAgo(shop.openedAt)}`;
      hdL.append(tt, own);
      if (cooling) {
        const cTag = document.createElement("span");
        cTag.className = "pq-vd-tag is-warn";
        cTag.textContent = "剛開張（30 秒後可買）";
        hdL.append(cTag);
      }
      hd.append(hdL);
      card.append(hd);

      const { tbl, tbody } = makeListingTable([
        { label: "道具", cls: "is-col-item" },
        { label: "單價", cls: "is-col-price" },
        { label: "剩餘", cls: "is-col-qty" },
        { label: sameTown ? "購買數量" : "資訊", cls: "is-col-act" },
      ]);
      tbl.classList.add("is-nested");
      let stallTotal = 0;
      const orders = [];

      for (const item of shop.items || []) {
        const key = `${shop.vendorId}:${item.cartUid}`;
        const pickedQ = sameTown ? Math.max(0, Math.min(item.qty, Math.floor(Number(state.townStallQty[key]) || 0))) : 0;
        if (pickedQ > 0) {
          stallTotal += pickedQ * Number(item.price);
          orders.push({ cartUid: item.cartUid, qty: pickedQ, price: item.price });
        }

        const tr = document.createElement("tr");
        const tdItem = document.createElement("td");
        tdItem.className = "is-col-item";
        const top = document.createElement("div");
        top.className = "pq-vd-row-top";
        top.append(makeItemIconEl(item.itemId));
        const nm = document.createElement("span");
        nm.className = "pq-vd-item-name";
        nm.textContent = formatItemLabel(item, state.catalogs);
        nm.addEventListener("click", () => openDetailModal(item, { price: item.price, vendorName: shop.vendorName, mapId: shopMapId }));
        top.append(nm);
        const cards = resolveCardNames(item, state.catalogs);
        if (cards.length > 0) {
          const cTag = document.createElement("span");
          cTag.className = "pq-vd-tag is-card";
          cTag.textContent = cards.join("／");
          top.append(cTag);
        }
        tdItem.append(top);

        const tdPrice = document.createElement("td");
        tdPrice.className = "is-col-price";
        tdPrice.dataset.label = "單價";
        tdPrice.append(makePriceTextEl(item.price));

        const tdQty = document.createElement("td");
        tdQty.className = "is-col-qty";
        tdQty.dataset.label = "剩餘";
        tdQty.textContent = `剩 ${Number(item.qty).toLocaleString()}`;

        const tdAct = document.createElement("td");
        tdAct.className = "is-col-act";
        const actWrap = document.createElement("div");
        actWrap.className = "pq-vd-act-cell";

        const infoBtn = document.createElement("button");
        infoBtn.type = "button";
        infoBtn.className = "pq-vd-icon-btn";
        infoBtn.textContent = "i";
        infoBtn.title = "檢視物品資訊與大圖";
        infoBtn.addEventListener("click", () => openDetailModal(item, { price: item.price, vendorName: shop.vendorName, mapId: shopMapId }));
        actWrap.append(infoBtn);

        if (sameTown) {
          const qIn = document.createElement("input");
          qIn.type = "number";
          qIn.className = "pq-vd-in pq-vd-qty-in";
          qIn.min = "0";
          qIn.max = String(item.qty);
          qIn.value = String(pickedQ);
          qIn.disabled = state.busy || cooling;
          qIn.addEventListener("input", () => {
            state.townStallQty[key] = Math.max(0, Math.min(item.qty, Math.floor(Number(qIn.value) || 0)));
            renderShell();
          });

          const allBtn = document.createElement("button");
          allBtn.type = "button";
          allBtn.className = "pq-vd-pill";
          allBtn.textContent = pickedQ === item.qty ? "歸零" : "全";
          allBtn.disabled = state.busy || cooling;
          allBtn.addEventListener("click", () => {
            state.townStallQty[key] = pickedQ === item.qty ? 0 : item.qty;
            renderShell();
          });

          actWrap.append(qIn, allBtn);
        }

        tdAct.append(actWrap);
        tr.append(tdItem, tdPrice, tdQty, tdAct);
        tbody.append(tr);
      }
      card.append(tbl);

      const ft = document.createElement("div");
      ft.className = "pq-vd-stall-ft";
      if (sameTown) {
        const sumEl = document.createElement("span");
        sumEl.textContent = stallTotal > 0 ? `小計 ${formatPriceByMode(stallTotal, state.priceMode)}` : "填寫欲購數量後結帳";
        const buyBtn = document.createElement("button");
        buyBtn.type = "button";
        buyBtn.className = "pq-vd-btn is-ok";
        buyBtn.disabled = state.busy || cooling || !orders.length;
        buyBtn.textContent = stallTotal > 0 ? `購買（${formatPriceByMode(stallTotal, state.priceMode)}）` : "購買";
        buyBtn.addEventListener("click", () => {
          if (stallTotal >= 1000000 && !window.confirm(`確定向「${shop.title}」購買 ${orders.length} 項商品，共花費 ${stallTotal.toLocaleString()} Zeny？`)) {
            return;
          }
          void buyFromVendor(shop.vendorId, orders);
        });
        ft.append(sumEl, buyBtn);
      } else {
        const tipEl = document.createElement("span");
        tipEl.className = "pq-vd-dim";
        tipEl.textContent = `需回到「${shortTownLabel(shopMapId)}」才能向此攤購買`;
        ft.append(tipEl);
      }
      card.append(ft);
      frag.append(card);
    }
    grid.append(frag);
    scroll.append(grid);
  }

  function renderCartTab(body) {
    const snap = state.snapshot;
    if (!snap) {
      body.innerHTML = '<div class="pq-vd-card is-pad"><div class="pq-vd-empty">正在同步角色資料…</div></div>';
      return;
    }

    const hasSkill = (snap.character?.skills?.MC_PUSHCART || 0) > 0;
    const rentFee = getCartRentFee(snap.mapId);
    if (!snap.cart) {
      const card = document.createElement("div");
      card.className = "pq-vd-card is-pad";
      const msg = document.createElement("div");
      msg.textContent = !hasSkill
        ? "需要學會商人的「手推車使用」技能才能使用手推車。"
        : (rentFee > 0
          ? `目前尚未租用手推車，可向「${townLabel(snap.mapId)}」卡普拉租用（租金 ${rentFee.toLocaleString()} Zeny）。`
          : "到有卡普拉的城鎮即可租用手推車（例如普隆德拉 800 z、艾爾帕蘭 600 z）。");
      card.append(msg);
      if (hasSkill && rentFee > 0) {
        const zeny = Number(snap.character?.zeny || 0);
        const rentBtn = document.createElement("button");
        rentBtn.type = "button";
        rentBtn.className = "pq-vd-btn is-primary";
        rentBtn.style.alignSelf = "flex-start";
        rentBtn.disabled = state.busy || zeny < rentFee;
        rentBtn.textContent = `向卡普拉租用手推車（${rentFee.toLocaleString()} Zeny）`;
        rentBtn.addEventListener("click", () => void runRentCart());
        card.append(rentBtn);
      }
      body.append(card);
      return;
    }

    const cartLockedByVend = Boolean(snap.vend);
    const cartItems = Array.isArray(snap.cart.items) ? snap.cart.items : [];
    const eqUids = new Set(Object.values(snap.equipment || {}).filter((u) => u != null));
    const bagRaw = (Array.isArray(snap.inventory) ? snap.inventory : []).filter((it) => !eqUids.has(it.uid));

    // Meters strip
    const meters = document.createElement("div");
    meters.className = "pq-vd-meters";
    const mkMeter = (label, cur, max, suffix = "") => {
      const pct = max > 0 ? Math.min(100, Math.round((cur / max) * 100)) : 0;
      const box = document.createElement("div");
      box.className = "pq-vd-meter-box";
      const lbl = document.createElement("span");
      lbl.innerHTML = `${label} <b>${cur.toLocaleString()}</b> / ${max.toLocaleString()}${suffix} (${pct}%)`;
      const bar = document.createElement("div");
      bar.className = "pq-vd-bar";
      const fill = document.createElement("div");
      fill.className = `pq-vd-bar-fill${pct >= 90 ? " is-danger" : pct >= 70 ? " is-warn" : ""}`;
      fill.style.width = `${pct}%`;
      bar.append(fill);
      box.append(lbl, bar);
      return box;
    };
    meters.append(
      mkMeter("手推車格數", cartItems.length, Number(snap.cart.maxSlots || 100)),
      mkMeter("手推車負重", Number(snap.cart.weight || 0), Number(snap.cart.maxWeight || 8000)),
      mkMeter("角色負重", Number(snap.weight || 0), Number(snap.derived?.weightMax || 0)),
    );
    if (cartLockedByVend) {
      const warn = document.createElement("span");
      warn.className = "pq-vd-tag is-warn";
      warn.textContent = "擺攤營業中，暫停存取";
      meters.append(warn);
    }
    const returnBlocker = getReturnCartBlocker(snap);
    const returnBtn = document.createElement("button");
    returnBtn.type = "button";
    returnBtn.className = "pq-vd-pill is-danger";
    returnBtn.style.marginLeft = "auto";
    returnBtn.disabled = state.busy || Boolean(returnBlocker);
    returnBtn.textContent = "歸還手推車";
    returnBtn.title = returnBlocker || "歸還不退費；使用轉職券前須先歸還手推車";
    returnBtn.addEventListener("click", () => void runReturnCart());
    meters.append(returnBtn);
    body.append(meters);

    // Filter card
    const fCard = document.createElement("div");
    fCard.className = "pq-vd-filter-card";
    const fRow = document.createElement("div");
    fRow.className = "pq-vd-filter-row";

    const qWrap = document.createElement("div");
    qWrap.className = "pq-vd-search-wrap";
    const qIn = document.createElement("input");
    qIn.type = "search";
    qIn.className = "pq-vd-in pq-vd-search-in";
    qIn.placeholder = "搜尋背包／手推車道具名稱、ID、插卡、+精煉…";
    qIn.value = state.cartQuery;
    qIn.dataset.pqFocusKey = "vd-cart-q";
    qIn.addEventListener("input", () => {
      state.cartQuery = qIn.value;
      renderShell({ preserveFocusKey: "vd-cart-q" });
    });
    qWrap.append(qIn);

    const sortSel = document.createElement("select");
    sortSel.className = "pq-vd-in pq-vd-sel";
    for (const [v, l] of [["name", "排序：名稱"], ["qty", "排序：數量"], ["weight", "排序：總重"], ["refine", "排序：精煉／插卡"], ["id", "排序：ID"]]) {
      sortSel.append(new Option(l, v));
    }
    sortSel.value = state.cartSortBy;
    sortSel.addEventListener("change", () => {
      state.cartSortBy = sortSel.value;
      writeLs(LS_CART_SORT, state.cartSortBy);
      renderShell();
    });

    const qStrip = document.createElement("div");
    qStrip.className = "pq-vd-chip-strip";
    const addChip = (label, active, fn) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `pq-vd-chip${active ? " is-active" : ""}`;
      b.textContent = label;
      b.addEventListener("click", fn);
      qStrip.append(b);
    };
    addChip("★ 收藏", state.cartFavOnly, () => { state.cartFavOnly = !state.cartFavOnly; renderShell(); });
    addChip("已插卡", state.cartTraitFilter === "carded", () => { state.cartTraitFilter = state.cartTraitFilter === "carded" ? "all" : "carded"; renderShell(); });
    addChip("已精煉", state.cartTraitFilter === "refined", () => { state.cartTraitFilter = state.cartTraitFilter === "refined" ? "all" : "refined"; renderShell(); });
    addChip("同名分組", state.cartGroupByName, () => {
      state.cartGroupByName = !state.cartGroupByName;
      writeLs(LS_CART_GROUP, state.cartGroupByName ? "1" : "0");
      renderShell();
    });
    fRow.append(qWrap, sortSel, qStrip);

    const cStrip = document.createElement("div");
    cStrip.className = "pq-vd-chip-strip";
    for (const c of STORAGE_CATEGORIES) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `pq-vd-chip${state.cartCategory === c.id ? " is-active" : ""}`;
      b.textContent = c.label;
      b.addEventListener("click", () => { state.cartCategory = c.id; renderShell(); });
      cStrip.append(b);
    }
    fCard.append(fRow, cStrip);
    body.append(fCard);

    const favIds = Array.isArray(state.guard?.fav) ? state.guard.fav : [];
    const bagEntries = filterAndSortItems(bagRaw, {
      query: state.cartQuery,
      category: state.cartCategory,
      favOnly: state.cartFavOnly,
      traitFilter: state.cartTraitFilter,
      sortBy: state.cartSortBy,
      favIds,
      catalogs: state.catalogs,
      keyField: "uid",
    });
    const cartEntries = filterAndSortItems(cartItems, {
      query: state.cartQuery,
      category: state.cartCategory,
      favOnly: state.cartFavOnly,
      traitFilter: state.cartTraitFilter,
      sortBy: state.cartSortBy,
      favIds,
      catalogs: state.catalogs,
      keyField: "uid",
    });

    // Mobile pane switch
    const mobSw = document.createElement("div");
    mobSw.className = "pq-vd-mobile-switch";
    for (const [id, lbl] of [["bag", `背包（${bagEntries.length}）`], ["cart", `手推車（${cartEntries.length}）`]]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `pq-vd-mob-btn${state.cartMobilePane === id ? " is-active" : ""}`;
      b.textContent = lbl;
      b.addEventListener("click", () => { state.cartMobilePane = id; renderShell(); });
      mobSw.append(b);
    }
    body.append(mobSw);

    // Dual pane
    const dual = document.createElement("div");
    dual.className = `pq-vd-dual is-mob-${state.cartMobilePane}`;

    const buildCartPane = (paneKind, entries, paneTitle) => {
      const isPut = paneKind === "put";
      const pickedMap = isPut ? state.cartPutPicked : state.cartTakePicked;
      const pane = document.createElement("div");
      pane.className = `pq-vd-card ${isPut ? "is-bag-pane" : "is-cart-pane"}`;

      const hd = document.createElement("div");
      hd.className = "pq-vd-card-head";
      const tt = document.createElement("span");
      tt.className = "pq-vd-card-title";
      tt.textContent = `${paneTitle}（${entries.length} 項）`;
      const tools = document.createElement("div");
      tools.className = "pq-vd-card-tools";

      const selAllBtn = document.createElement("button");
      selAllBtn.type = "button";
      selAllBtn.className = "pq-vd-pill";
      selAllBtn.disabled = cartLockedByVend || !entries.length;
      selAllBtn.textContent = "全選";
      selAllBtn.addEventListener("click", () => {
        for (const e of entries) {
          const maxQ = isPut ? e.item.qty : computeCartRemainingTakeQty(snap, e.item.itemId, e.item.qty, state.catalogs);
          if (maxQ > 0) pickedMap[e.key] = maxQ;
        }
        renderShell();
      });

      const invBtn = document.createElement("button");
      invBtn.type = "button";
      invBtn.className = "pq-vd-pill";
      invBtn.disabled = cartLockedByVend || !entries.length;
      invBtn.textContent = "反選";
      invBtn.addEventListener("click", () => {
        for (const e of entries) {
          if (e.key in pickedMap) delete pickedMap[e.key];
          else {
            const maxQ = isPut ? e.item.qty : computeCartRemainingTakeQty(snap, e.item.itemId, e.item.qty, state.catalogs);
            if (maxQ > 0) pickedMap[e.key] = maxQ;
          }
        }
        renderShell();
      });

      const clrBtn = document.createElement("button");
      clrBtn.type = "button";
      clrBtn.className = "pq-vd-pill";
      clrBtn.disabled = !Object.keys(pickedMap).length;
      clrBtn.textContent = "取消";
      clrBtn.addEventListener("click", () => {
        if (isPut) state.cartPutPicked = {};
        else state.cartTakePicked = {};
        renderShell();
      });
      tools.append(selAllBtn, invBtn, clrBtn);
      hd.append(tt, tools);
      pane.append(hd);

      const listEl = document.createElement("div");
      listEl.className = "pq-vd-scroll";

      const renderRow = (e) => {
        const maxQ = isPut ? e.item.qty : computeCartRemainingTakeQty(snap, e.item.itemId, e.item.qty, state.catalogs);
        const isPicked = e.key in pickedMap;
        const row = document.createElement("div");
        row.className = `pq-vd-item-row${isPicked ? " is-picked" : ""}`;
        row.dataset.pqItemId = String(e.item.itemId);
        row.dataset.pqItemName = e.meta.name;
        row.dataset.pqItemWhere = isPut ? "bag" : "cart";
        if (e.refine > 0) row.dataset.pqItemRefine = String(e.refine);

        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = isPicked;
        cb.disabled = cartLockedByVend || state.busy || maxQ <= 0;
        cb.addEventListener("pointerdown", (ev) => {
          if (cb.disabled) return;
          if (ev.shiftKey) return;
          dragSelect = { pane: paneKind, targetOn: !isPicked };
          document.body.classList.add("pq-vd-dragging");
        });
        cb.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const wantOn = !isPicked;
          const anchor = isPut ? state.cartPutAnchor : state.cartTakeAnchor;
          if (ev.shiftKey && anchor != null) {
            applyCartRange(paneKind, entries, anchor, e.key, wantOn);
          } else {
            setCartRowPicked(paneKind, e.key, Math.max(1, maxQ), wantOn);
          }
          if (isPut) state.cartPutAnchor = e.key;
          else state.cartTakeAnchor = e.key;
          renderShell();
        });
        row.addEventListener("pointerenter", () => {
          if (!dragSelect || dragSelect.pane !== paneKind || cb.disabled) return;
          setCartRowPicked(paneKind, e.key, Math.max(1, maxQ), dragSelect.targetOn);
          renderShell();
        });

        const main = document.createElement("div");
        main.className = "pq-vd-item-row-main";
        const top = document.createElement("div");
        top.className = "pq-vd-row-top";
        top.append(makeItemIconEl(e.item.itemId));
        const nm = document.createElement("span");
        nm.className = "pq-vd-item-name";
        nm.textContent = e.label;
        nm.addEventListener("click", () => openDetailModal(e.item));
        top.append(nm);
        if (e.item.locked) {
          const lTag = document.createElement("span");
          lTag.className = "pq-vd-tag is-danger";
          lTag.textContent = "鎖";
          top.append(lTag);
        }
        if (e.cardNames.length > 0) {
          const cTag = document.createElement("span");
          cTag.className = "pq-vd-tag is-card";
          cTag.textContent = e.cardNames.join("／");
          top.append(cTag);
        }
        main.append(top);
        if (!isPut && maxQ < e.item.qty) {
          const limTxt = document.createElement("div");
          limTxt.className = "pq-vd-danger-txt";
          limTxt.textContent = maxQ > 0 ? `負重上限最多可取 ${maxQ}` : "角色負重已滿";
          main.append(limTxt);
        }

        const right = document.createElement("div");
        right.className = "pq-vd-item-row-right";
        if (isPicked && maxQ > 1) {
          const qIn = document.createElement("input");
          qIn.type = "number";
          qIn.className = "pq-vd-in pq-vd-qty-in";
          qIn.min = "1";
          qIn.max = String(maxQ);
          qIn.value = String(Math.min(maxQ, pickedMap[e.key]));
          qIn.addEventListener("click", (ev) => ev.stopPropagation());
          qIn.addEventListener("input", () => {
            pickedMap[e.key] = Math.max(1, Math.min(maxQ, Math.floor(Number(qIn.value) || 1)));
          });
          right.append(qIn);
        } else {
          const qSpan = document.createElement("span");
          qSpan.className = "pq-vd-dim";
          qSpan.textContent = `×${e.item.qty} (${formatWeight(e.totalWeight10)}w)`;
          right.append(qSpan);
        }

        const quickBtn = document.createElement("button");
        quickBtn.type = "button";
        quickBtn.className = "pq-vd-pill";
        quickBtn.disabled = cartLockedByVend || state.busy || maxQ <= 0;
        quickBtn.textContent = isPut ? "放→" : "←取";
        quickBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const qty = isPicked ? Math.min(maxQ, pickedMap[e.key]) : maxQ;
          if (isPut) void runCartPutMany([{ uid: e.item.uid, qty }]);
          else void runCartTakeList([{ uid: e.item.uid, qty }]);
        });
        right.append(quickBtn);

        row.append(cb, main, right);
        return row;
      };

      if (!entries.length) {
        listEl.innerHTML = `<div class="pq-vd-empty">${isPut ? "背包沒有符合的可放入物品" : "手推車目前沒有符合的物品"}</div>`;
      } else if (state.cartGroupByName) {
        const groups = groupEntriesByName(entries);
        const frag = document.createDocumentFragment();
        for (const g of groups) {
          if (g.entries.length === 1) {
            frag.append(renderRow(g.entries[0]));
            continue;
          }
          const gKey = `${paneKind}:${g.groupId}`;
          const expanded = state.cartExpandedGroups.has(gKey);
          const allPicked = g.entries.every((e) => e.key in pickedMap);
          const grpEl = document.createElement("div");
          grpEl.className = "pq-vd-group";
          const gh = document.createElement("div");
          gh.className = "pq-vd-group-head";
          const gCb = document.createElement("input");
          gCb.type = "checkbox";
          gCb.checked = allPicked;
          gCb.disabled = cartLockedByVend || state.busy;
          gCb.addEventListener("change", () => {
            for (const e of g.entries) {
              const mq = isPut ? e.item.qty : computeCartRemainingTakeQty(snap, e.item.itemId, e.item.qty, state.catalogs);
              if (gCb.checked && mq > 0) pickedMap[e.key] = mq;
              else delete pickedMap[e.key];
            }
            renderShell();
          });
          const tog = document.createElement("button");
          tog.type = "button";
          tog.className = "pq-vd-group-toggle";
          tog.append(
            document.createTextNode(expanded ? "▾" : "▸"),
            makeItemIconEl(g.itemId),
            document.createTextNode(`${equipmentLabel(g.name, g.entries[0].meta)}（${g.entries.length} 件）`),
          );
          tog.addEventListener("click", () => {
            if (expanded) state.cartExpandedGroups.delete(gKey);
            else state.cartExpandedGroups.add(gKey);
            renderShell();
          });
          gh.append(gCb, tog);
          grpEl.append(gh);
          if (expanded) {
            const gb = document.createElement("div");
            gb.className = "pq-vd-group-body";
            for (const e of g.entries) gb.append(renderRow(e));
            grpEl.append(gb);
          }
          frag.append(grpEl);
        }
        listEl.append(frag);
      } else {
        const frag = document.createDocumentFragment();
        for (const e of entries) frag.append(renderRow(e));
        listEl.append(frag);
      }

      pane.append(listEl);

      // Footer
      const pickedList = Object.entries(pickedMap)
        .map(([k, q]) => {
          const hit = (isPut ? bagRaw : cartItems).find((it) => String(it.uid) === String(k));
          if (!hit) return null;
          const mq = isPut ? hit.qty : computeCartRemainingTakeQty(snap, hit.itemId, hit.qty, state.catalogs);
          const qty = Math.max(0, Math.min(mq, Math.floor(Number(q) || 0)));
          return qty > 0 ? { uid: hit.uid, qty } : null;
        })
        .filter(Boolean);

      const ft = document.createElement("div");
      ft.className = "pq-vd-card-foot";
      const sum = document.createElement("span");
      sum.className = "pq-vd-dim";
      sum.textContent = pickedList.length ? `已選 ${pickedList.length} 項` : "勾選或點擊拖曳可快速多選";
      const actBtn = document.createElement("button");
      actBtn.type = "button";
      actBtn.className = "pq-vd-btn is-primary";
      actBtn.disabled = cartLockedByVend || state.busy || !pickedList.length;
      actBtn.textContent = isPut ? `放入手推車 (${pickedList.length})` : `取出到背包 (${pickedList.length})`;
      actBtn.addEventListener("click", () => {
        if (isPut) void runCartPutMany(pickedList);
        else void runCartTakeList(pickedList);
      });
      ft.append(sum, actBtn);
      pane.append(ft);
      return pane;
    };

    dual.append(
      buildCartPane("put", bagEntries, "背包"),
      buildCartPane("take", cartEntries, "手推車"),
    );
    body.append(dual);

    // Optional Cart Ore Purification Strip
    const ores = listPurifiableOresInCart(cartItems, state.catalogs);
    if (ores.length > 0) {
      const oreCard = document.createElement("div");
      oreCard.className = "pq-vd-util-strip";
      const hd = document.createElement("span");
      hd.className = "pq-vd-util-title";
      hd.textContent = "手推車原石合成（每 5 顆換 1 顆，免手續費）";
      oreCard.append(hd);
      for (const o of ores) {
        const row = document.createElement("div");
        row.className = "pq-vd-ore-row";
        const sp = document.createElement("span");
        sp.innerHTML = `${o.oreName} ×${o.oreQty.toLocaleString()} → <b>${o.toName}</b>（最多 ${o.maxMake} 顆）`;
        const b1 = document.createElement("button");
        b1.type = "button";
        b1.className = "pq-vd-pill";
        b1.textContent = "合成 1 顆";
        b1.disabled = state.busy || cartLockedByVend || snap.activity === "dead";
        b1.addEventListener("click", () => void runPurifyCartOre(o.toId, 1));
        const bAll = document.createElement("button");
        bAll.type = "button";
        bAll.className = "pq-vd-pill is-active";
        bAll.textContent = `全部合成 (${o.maxMake})`;
        bAll.disabled = state.busy || cartLockedByVend || snap.activity === "dead";
        bAll.addEventListener("click", () => void runPurifyCartOre(o.toId, o.maxMake));
        row.append(sp, b1, bAll);
        oreCard.append(row);
      }
      body.append(oreCard);
    }
  }

  function renderSellTab(body) {
    const snap = state.snapshot;
    if (!snap) {
      body.innerHTML = '<div class="pq-vd-card is-pad"><div class="pq-vd-empty">正在同步角色資料…</div></div>';
      return;
    }

    const vendLv = Number(snap.character?.skills?.MC_VENDING || 0);
    const maxSlots = 2 + vendLv;
    const sales = Array.isArray(snap.vendSales) ? snap.vendSales : [];
    const totalSalesRecv = sales.reduce((a, s) => a + (Number(s.zeny) || 0), 0);
    if (!sales.length && state.sellSub === "sales") state.sellSub = "stall";

    const buildSalesCard = ({ showBackBtn = false } = {}) => {
      const sCard = document.createElement("div");
      sCard.className = "pq-vd-card is-grow pq-vd-sell-sales-card";
      const sHd = document.createElement("div");
      sHd.className = "pq-vd-card-head";
      const sTitle = document.createElement("span");
      sTitle.className = "pq-vd-card-title";
      sTitle.textContent = `賣出紀錄（最近 ${sales.length} 筆）`;
      const sTools = document.createElement("div");
      sTools.className = "pq-vd-card-tools";
      const sTotal = document.createElement("span");
      sTotal.className = "pq-vd-ok-txt";
      sTotal.textContent = `共實收 ${formatPriceByMode(totalSalesRecv, state.priceMode)}`;
      sTools.append(sTotal);
      if (showBackBtn) {
        const backBtn = document.createElement("button");
        backBtn.type = "button";
        backBtn.className = "pq-vd-pill is-active pq-vd-narrow-only";
        backBtn.textContent = "回我的攤位";
        backBtn.addEventListener("click", () => { state.sellSub = "stall"; renderShell(); });
        sTools.append(backBtn);
      }
      sHd.append(sTitle, sTools);
      sCard.append(sHd);

      const sScroll = document.createElement("div");
      sScroll.className = "pq-vd-scroll";
      if (!sales.length) {
        sScroll.innerHTML = '<div class="pq-vd-empty">目前還沒有賣出紀錄。</div>';
      } else {
        for (const s of sales) {
          const li = document.createElement("div");
          li.className = "pq-vd-sale-row";
          const left = document.createElement("div");
          left.className = "pq-vd-sale-main";
          const itTxt = (s.items || []).map((x) => `${getItemMeta(x.itemId, state.catalogs).name} ×${x.qty}`).join("、");
          const topLine = document.createElement("div");
          topLine.className = "pq-vd-sale-items";
          topLine.textContent = itTxt || "商品";
          const subLine = document.createElement("div");
          subLine.className = "pq-vd-dim";
          subLine.textContent = `${formatLogTime(s.at)} · 買家 ${s.buyer || "—"}`;
          left.append(topLine, subLine);

          const right = document.createElement("div");
          right.className = "pq-vd-sale-zeny";
          const amt = document.createElement("div");
          amt.className = "pq-vd-ok-txt";
          amt.textContent = `+${formatPriceByMode(s.zeny || 0, state.priceMode)}`;
          right.append(amt);
          if (s.tax) {
            const tx = document.createElement("div");
            tx.className = "pq-vd-dim";
            tx.textContent = `稅 ${formatPriceByMode(s.tax, state.priceMode)}`;
            right.append(tx);
          }
          li.append(left, right);
          sScroll.append(li);
        }
      }
      sCard.append(sScroll);
      return sCard;
    };

    // 1. Active Stall View (Wide: 2-pane Stall + Sales; Narrow: full-height clean 1-line rows + tab switch)
    if (snap.vend) {
      const split = document.createElement("div");
      split.className = `pq-vd-sell-split${sales.length ? " has-sales" : ""}${state.sellSub === "sales" ? " is-show-sales" : ""}`;

      const card = document.createElement("div");
      card.className = "pq-vd-card is-grow pq-vd-sell-main-card";
      const hd = document.createElement("div");
      hd.className = "pq-vd-card-head";
      const tt = document.createElement("span");
      tt.className = "pq-vd-card-title";
      tt.textContent = `營業中：「${snap.vend.title}」`;

      const hdTools = document.createElement("div");
      hdTools.className = "pq-vd-card-tools";
      if (sales.length > 0) {
        const salesSwBtn = document.createElement("button");
        salesSwBtn.type = "button";
        salesSwBtn.className = "pq-vd-pill pq-vd-narrow-only";
        salesSwBtn.textContent = `賣出紀錄 (${sales.length})`;
        salesSwBtn.addEventListener("click", () => { state.sellSub = "sales"; renderShell(); });
        hdTools.append(salesSwBtn);
      }
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "pq-vd-btn is-danger";
      closeBtn.disabled = state.busy;
      closeBtn.textContent = "收攤";
      closeBtn.addEventListener("click", () => void runVendClose());
      hdTools.append(closeBtn);
      hd.append(tt, hdTools);
      card.append(hd);

      const vendItems = snap.vend.items || [];
      const stockTotal = vendItems.reduce((a, v) => a + (Number(v.price) || 0) * (Number(v.qty) || 0), 0);
      const bar = document.createElement("div");
      bar.className = "pq-vd-stats-bar";
      bar.innerHTML = `<span>已賣出 <b>${Number(snap.vend.soldQty || 0).toLocaleString()}</b> 件</span>`
        + `<span>已實收 <b style="color:var(--pq-vd-ok)">${formatPriceByMode(snap.vend.soldZeny || 0, state.priceMode)}</b></span>`
        + `<span>架上 <b>${vendItems.length}</b> 項（總值 <b>${formatPriceByMode(stockTotal, state.priceMode)}</b>）</span>`;
      card.append(bar);

      const list = document.createElement("div");
      list.className = "pq-vd-scroll is-table-scroll";
      const cartByUid = new Map((snap.cart?.items || []).map((it) => [it.uid, it]));
      const { tbl, tbody } = makeListingTable([
        { label: "架上商品", cls: "is-col-item" },
        { label: "單價", cls: "is-col-price" },
        { label: "剩餘", cls: "is-col-qty" },
      ]);
      tbl.classList.add("is-compact-3col");
      for (const vIt of vendItems) {
        const st = cartByUid.get(vIt.cartUid);
        const tr = document.createElement("tr");
        const tdItem = document.createElement("td");
        tdItem.className = "is-col-item";
        const top = document.createElement("div");
        top.className = "pq-vd-row-top";
        if (st) top.append(makeItemIconEl(st.itemId));
        const nm = document.createElement("span");
        nm.className = "pq-vd-item-name";
        nm.textContent = st ? formatItemLabel(st, state.catalogs) : `#${vIt.cartUid}`;
        if (st) nm.addEventListener("click", () => openDetailModal(st, { price: vIt.price }));
        top.append(nm);
        tdItem.append(top);
        const tdPrice = document.createElement("td");
        tdPrice.className = "is-col-price";
        tdPrice.dataset.label = "單價";
        tdPrice.append(makePriceTextEl(vIt.price));
        const tdQty = document.createElement("td");
        tdQty.className = "is-col-qty";
        tdQty.dataset.label = "剩餘";
        tdQty.textContent = `剩 ${Number(vIt.qty).toLocaleString()}`;
        tr.append(tdItem, tdPrice, tdQty);
        tbody.append(tr);
      }
      list.append(tbl);
      card.append(list);

      split.append(card);
      if (sales.length > 0) split.append(buildSalesCard({ showBackBtn: true }));
      body.append(split);
      return;
    }

    if (vendLv < 1 || snap.buyStore || !snap.cart) {
      const card = document.createElement("div");
      card.className = "pq-vd-card is-pad";
      const reason = vendLv < 1
        ? "需要學會商人的「露天商店」技能才能擺攤。"
        : snap.buyStore
          ? "目前開著收購商店，無法同時擺攤（請先收店）。"
          : "需要先租用手推車；擺攤商品取自手推車內物品。";
      const msg = document.createElement("div");
      msg.className = "pq-vd-empty";
      msg.textContent = reason;
      card.append(msg);
      const rentFee = getCartRentFee(snap.mapId);
      if (vendLv >= 1 && !snap.buyStore && !snap.cart && (snap.character?.skills?.MC_PUSHCART || 0) > 0 && rentFee > 0) {
        const rentWrap = document.createElement("div");
        rentWrap.style.textAlign = "center";
        const rentBtn = document.createElement("button");
        rentBtn.type = "button";
        rentBtn.className = "pq-vd-btn is-primary";
        rentBtn.disabled = state.busy || Number(snap.character?.zeny || 0) < rentFee;
        rentBtn.textContent = `向卡普拉租用手推車（${rentFee.toLocaleString()} Zeny）`;
        rentBtn.addEventListener("click", () => void runRentCart());
        rentWrap.append(rentBtn);
        card.append(rentWrap);
      }
      body.append(card);
      if (sales.length > 0) body.append(buildSalesCard());
      return;
    }

    // 2. Open Stall Setup Workspace (Wide: 2-col List + Right Settings Sidebar; Narrow: spacious list + collapsible tools)
    const nativePrices = loadNativeVendPrices(state.charId);
    const vendableItems = filterAndSortItems(
      (snap.cart?.items || []).filter((it) => !it.locked && !getItemMeta(it.itemId, state.catalogs).noTrade),
      { query: state.sellQuery, category: state.sellCategory, catalogs: state.catalogs, keyField: "uid" },
    );
    const pickedCount = Object.keys(state.sellPicked).length;
    const taxPreview = computeVendTax(Object.values(state.sellPicked));
    const allValid = pickedCount > 0 && Object.values(state.sellPicked).every((c) => Number(c.qty) >= 1 && Number(c.price) >= 1);

    const workspace = document.createElement("div");
    workspace.className = `pq-vd-sell-workspace${state.sellSub === "sales" ? " is-show-sales" : ""}`;

    // Left / Main Card: Cart Items Selection & Pricing
    const listCard = document.createElement("div");
    listCard.className = "pq-vd-card is-grow pq-vd-sell-main-card";

    const lHd = document.createElement("div");
    lHd.className = "pq-vd-card-head";
    const lTitle = document.createElement("span");
    lTitle.className = "pq-vd-card-title";
    lTitle.textContent = `待售商品（已選 ${pickedCount} / ${maxSlots} 格）`;

    const lTools = document.createElement("div");
    lTools.className = "pq-vd-card-tools";

    const grpToggle = document.createElement("button");
    grpToggle.type = "button";
    grpToggle.className = `pq-vd-chip${state.sellGroupBySpec ? " is-active" : ""}`;
    grpToggle.textContent = "同規格分組";
    grpToggle.title = "把相同名稱／精煉／插卡的武器與裝備折疊成同組，一次勾選與統一設價";
    grpToggle.addEventListener("click", () => {
      state.sellGroupBySpec = !state.sellGroupBySpec;
      renderShell();
    });

    const toolsToggle = document.createElement("button");
    toolsToggle.type = "button";
    toolsToggle.className = `pq-vd-pill pq-vd-narrow-only${state.sellToolsOpen ? " is-active" : ""}`;
    toolsToggle.textContent = state.sellToolsOpen ? "收合設定" : "批次／範本";
    toolsToggle.addEventListener("click", () => {
      state.sellToolsOpen = !state.sellToolsOpen;
      renderShell();
    });

    lTools.append(grpToggle, toolsToggle);
    if (sales.length > 0) {
      const salesSw = document.createElement("button");
      salesSw.type = "button";
      salesSw.className = "pq-vd-pill pq-vd-narrow-only";
      salesSw.textContent = `紀錄 (${sales.length})`;
      salesSw.addEventListener("click", () => { state.sellSub = "sales"; renderShell(); });
      lTools.append(salesSw);
    }
    lHd.append(lTitle, lTools);
    listCard.append(lHd);

    // Compact filter bar: 1 search input + 1 horizontal category strip (and on narrow: inline title + open btn)
    const fBar = document.createElement("div");
    fBar.className = "pq-vd-sell-fbar";

    const narrowQuickRow = document.createElement("div");
    narrowQuickRow.className = "pq-vd-filter-row pq-vd-narrow-only";
    const nTitleIn = document.createElement("input");
    nTitleIn.type = "text";
    nTitleIn.className = "pq-vd-in";
    nTitleIn.style.flex = "1 1 120px";
    nTitleIn.maxLength = 36;
    nTitleIn.placeholder = "攤位名稱（1–36 字）";
    nTitleIn.value = state.sellTitle;
    nTitleIn.dataset.pqFocusKey = "vd-sell-title-mob";
    let ntComp = false;
    nTitleIn.addEventListener("compositionstart", () => { ntComp = true; });
    nTitleIn.addEventListener("compositionend", () => { ntComp = false; state.sellTitle = nTitleIn.value; renderShell({ preserveFocusKey: "vd-sell-title-mob" }); });
    nTitleIn.addEventListener("input", () => {
      state.sellTitle = nTitleIn.value;
      if (!ntComp) renderShell({ preserveFocusKey: "vd-sell-title-mob" });
    });

    const nOpenBtn = document.createElement("button");
    nOpenBtn.type = "button";
    nOpenBtn.className = "pq-vd-btn is-ok";
    nOpenBtn.disabled = state.busy || !state.sellTitle.trim() || !allValid || !isInTown(snap.mapId);
    nOpenBtn.textContent = !isInTown(snap.mapId) ? "需在城鎮" : `開攤 (${pickedCount})`;
    nOpenBtn.addEventListener("click", () => void runVendOpen());
    narrowQuickRow.append(nTitleIn, nOpenBtn);
    fBar.append(narrowQuickRow);

    const searchCatRow = document.createElement("div");
    searchCatRow.className = "pq-vd-filter-row";
    const qIn = document.createElement("input");
    qIn.type = "search";
    qIn.className = "pq-vd-in";
    qIn.style.flex = "0 1 190px";
    qIn.style.minWidth = "120px";
    qIn.placeholder = "篩選手推車商品…";
    qIn.value = state.sellQuery;
    qIn.dataset.pqFocusKey = "vd-sell-q";
    let qComp = false;
    qIn.addEventListener("compositionstart", () => { qComp = true; });
    qIn.addEventListener("compositionend", () => { qComp = false; state.sellQuery = qIn.value; renderShell({ preserveFocusKey: "vd-sell-q" }); });
    qIn.addEventListener("input", () => {
      state.sellQuery = qIn.value;
      if (!qComp) renderShell({ preserveFocusKey: "vd-sell-q" });
    });

    const catStrip = document.createElement("div");
    catStrip.className = "pq-vd-chip-strip pq-vd-sell-cats";
    for (const c of STORAGE_CATEGORIES) {
      const cbBtn = document.createElement("button");
      cbBtn.type = "button";
      cbBtn.className = `pq-vd-chip${state.sellCategory === c.id ? " is-active" : ""}`;
      cbBtn.textContent = c.label;
      cbBtn.addEventListener("click", () => {
        state.sellCategory = c.id;
        renderShell();
      });
      catStrip.append(cbBtn);
    }
    searchCatRow.append(qIn, catStrip);
    fBar.append(searchCatRow);
    listCard.append(fBar);

    // Helper: shared setup controls (rendered in Right Sidebar on wide, or collapsible panel on narrow)
    const buildSetupPanelContent = (isSidebar) => {
      const frag = document.createDocumentFragment();

      if (isSidebar) {
        const tGrp = document.createElement("div");
        tGrp.className = "pq-vd-side-block";
        const tLbl = document.createElement("div");
        tLbl.className = "pq-vd-side-lbl";
        tLbl.textContent = "攤位名稱";
        const titleIn = document.createElement("input");
        titleIn.type = "text";
        titleIn.className = "pq-vd-in";
        titleIn.style.width = "100%";
        titleIn.maxLength = 36;
        titleIn.placeholder = "輸入攤位名稱（1–36 字）";
        titleIn.value = state.sellTitle;
        titleIn.dataset.pqFocusKey = "vd-sell-title";
        let tComp = false;
        titleIn.addEventListener("compositionstart", () => { tComp = true; });
        titleIn.addEventListener("compositionend", () => { tComp = false; state.sellTitle = titleIn.value; renderShell({ preserveFocusKey: "vd-sell-title" }); });
        titleIn.addEventListener("input", () => {
          state.sellTitle = titleIn.value;
          if (!tComp) renderShell({ preserveFocusKey: "vd-sell-title" });
        });
        tGrp.append(tLbl, titleIn);
        frag.append(tGrp);
      }

      // Quick actions
      const actGrp = document.createElement("div");
      actGrp.className = "pq-vd-side-block";
      const actRow = document.createElement("div");
      actRow.className = "pq-vd-card-tools";

      const pickFullBtn = document.createElement("button");
      pickFullBtn.type = "button";
      pickFullBtn.className = "pq-vd-pill";
      pickFullBtn.disabled = !vendableItems.length || pickedCount >= maxSlots;
      pickFullBtn.textContent = "全選至滿格";
      pickFullBtn.addEventListener("click", () => {
        const next = { ...state.sellPicked };
        for (const e of vendableItems) {
          if (Object.keys(next).length >= maxSlots) break;
          if (!Object.prototype.hasOwnProperty.call(next, e.item.uid)) {
            const savedPrice = nativePrices[itemPriceSig(e.item, state.catalogs)] || "";
            next[e.item.uid] = { qty: e.item.qty, price: savedPrice };
          }
        }
        state.sellPicked = next;
        renderShell();
      });

      const clearPickedBtn = document.createElement("button");
      clearPickedBtn.type = "button";
      clearPickedBtn.className = "pq-vd-pill";
      clearPickedBtn.disabled = !pickedCount;
      clearPickedBtn.textContent = "清空勾選";
      clearPickedBtn.addEventListener("click", () => { state.sellPicked = {}; renderShell(); });

      const batchPriceBtn = document.createElement("button");
      batchPriceBtn.type = "button";
      batchPriceBtn.className = "pq-vd-pill is-active";
      batchPriceBtn.disabled = !pickedCount;
      batchPriceBtn.textContent = "批次查已選市價";
      batchPriceBtn.addEventListener("click", async () => {
        const cartByUid = new Map((snap.cart?.items || []).map((it) => [it.uid, it]));
        const seenKeys = new Set();
        for (const uidStr of Object.keys(state.sellPicked)) {
          const it = cartByUid.get(Number(uidStr));
          if (!it) continue;
          const mktKey = `${it.itemId}:${Number(it.refine) || 0}:${getSocketedCardIds(it).length}`;
          if (seenKeys.has(mktKey)) continue;
          seenKeys.add(mktKey);
          await lookupItemMarketPrice(it);
        }
      });

      const saveTplBtn = document.createElement("button");
      saveTplBtn.type = "button";
      saveTplBtn.className = "pq-vd-pill";
      saveTplBtn.disabled = !pickedCount;
      saveTplBtn.textContent = "存為範本";
      saveTplBtn.addEventListener("click", () => {
        const cartByUid = new Map((snap.cart?.items || []).map((it) => [it.uid, it]));
        const name = (state.sellTitle.trim() || `範本 ${state.sellTemplates.length + 1}`).slice(0, 24);
        const items = Object.entries(state.sellPicked)
          .map(([uidStr, cfg]) => {
            const it = cartByUid.get(Number(uidStr));
            if (!it) return null;
            return { sig: itemPriceSig(it, state.catalogs), itemId: it.itemId, qty: cfg.qty, price: cfg.price };
          })
          .filter(Boolean);
        state.sellTemplates = [{ name, title: state.sellTitle.trim() || name, items }, ...state.sellTemplates.filter((t) => t.name !== name)].slice(0, 10);
        writeJsonLs(LS_SELL_TEMPLATES, state.sellTemplates);
        setStatus(`已儲存上架範本「${name}」（${items.length} 項）`, "ok", 2500);
      });

      actRow.append(pickFullBtn, clearPickedBtn, batchPriceBtn, saveTplBtn);
      actGrp.append(actRow);
      frag.append(actGrp);

      // Batch unified pricing
      if (pickedCount >= 2) {
        const bpGrp = document.createElement("div");
        bpGrp.className = "pq-vd-side-block";
        const bpRow = document.createElement("div");
        bpRow.className = "pq-vd-filter-row";
        const bpIn = document.createElement("input");
        bpIn.type = "number";
        bpIn.className = "pq-vd-in pq-vd-price-in";
        bpIn.style.flex = "1 1 90px";
        bpIn.min = "1";
        bpIn.max = String(MAX_PRICE);
        bpIn.placeholder = "統一單價 Zeny";
        bpIn.value = state.sellBatchPrice;
        bpIn.dataset.pqFocusKey = isSidebar ? "vd-sell-batch-p" : "vd-sell-batch-p-mob";
        bpIn.addEventListener("input", () => { state.sellBatchPrice = bpIn.value; });

        const applyAllBtn = document.createElement("button");
        applyAllBtn.type = "button";
        applyAllBtn.className = "pq-vd-pill is-ok";
        applyAllBtn.textContent = `套用 ${pickedCount} 項`;
        applyAllBtn.addEventListener("click", () => {
          const p = Math.floor(Number(state.sellBatchPrice) || 0);
          if (p < 1) { setStatus("請先輸入大於 0 的統一單價", "warn", 2500); return; }
          state.sellPicked = applyBatchPriceToSellPicked(state.sellPicked, Object.keys(state.sellPicked), p);
          setStatus(`已將已選 ${pickedCount} 項商品統一設價為 ${p.toLocaleString()} z`, "ok", 2500);
        });

        const applyMktBtn = document.createElement("button");
        applyMktBtn.type = "button";
        applyMktBtn.className = "pq-vd-pill is-active";
        applyMktBtn.textContent = "全套市價 -1z";
        applyMktBtn.addEventListener("click", () => {
          const cartByUid = new Map((snap.cart?.items || []).map((it) => [it.uid, it]));
          let updated = 0;
          const next = { ...state.sellPicked };
          for (const uidStr of Object.keys(next)) {
            const it = cartByUid.get(Number(uidStr));
            if (!it) continue;
            const mktKey = `${it.itemId}:${Number(it.refine) || 0}:${getSocketedCardIds(it).length}`;
            const minP = state.sellMarketCache[mktKey]?.stats?.min;
            if (minP && minP > 1) {
              next[uidStr] = { ...next[uidStr], price: Math.max(1, minP - 1) };
              updated += 1;
            }
          }
          if (!updated) {
            setStatus("尚未查到市價，請先點「批次查已選市價」", "warn", 3000);
            return;
          }
          state.sellPicked = next;
          setStatus(`已依市價 (-1z) 更新 ${updated} 項商品定價`, "ok", 2500);
        });

        bpRow.append(bpIn, applyAllBtn, applyMktBtn);
        bpGrp.append(bpRow);
        frag.append(bpGrp);
      }

      // Saved templates
      if (state.sellTemplates.length > 0) {
        const tplGrp = document.createElement("div");
        tplGrp.className = "pq-vd-side-block";
        const tplStrip = document.createElement("div");
        tplStrip.className = "pq-vd-chip-strip";
        const lbl = document.createElement("span");
        lbl.className = "pq-vd-dim";
        lbl.textContent = "範本：";
        tplStrip.append(lbl);
        for (const tpl of state.sellTemplates) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "pq-vd-pill is-warn";
          b.textContent = `${tpl.name} (${tpl.items.length})`;
          b.title = "點一下套用符合的手推車商品與定價；右鍵刪除範本";
          b.addEventListener("click", () => {
            if (tpl.title) state.sellTitle = tpl.title;
            const next = {};
            const usedUids = new Set();
            for (const ti of tpl.items) {
              if (Object.keys(next).length >= maxSlots) break;
              const match = (snap.cart?.items || []).find((it) => !usedUids.has(it.uid) && !it.locked && itemPriceSig(it, state.catalogs) === ti.sig);
              if (match) {
                usedUids.add(match.uid);
                next[match.uid] = { qty: Math.min(match.qty, Math.max(1, Number(ti.qty) || match.qty)), price: Number(ti.price) || "" };
              }
            }
            state.sellPicked = next;
            setStatus(`已套用範本「${tpl.name}」，配對 ${Object.keys(next).length} 項商品`, "ok", 3000);
          });
          b.addEventListener("contextmenu", (ev) => {
            ev.preventDefault();
            state.sellTemplates = state.sellTemplates.filter((x) => x.name !== tpl.name);
            writeJsonLs(LS_SELL_TEMPLATES, state.sellTemplates);
            renderShell();
          });
          tplStrip.append(b);
        }
        tplGrp.append(tplStrip);
        frag.append(tplGrp);
      }

      return frag;
    };

    // Collapsible narrow tools drawer (only shown when user clicks 批次／範本 on narrow screens)
    if (state.sellToolsOpen) {
      const drawer = document.createElement("div");
      drawer.className = "pq-vd-sell-drawer pq-vd-narrow-only";
      drawer.append(buildSetupPanelContent(false));
      listCard.append(drawer);
    }

    // Cart items list for pricing (grouped by identical spec or flat)
    const scroll = document.createElement("div");
    scroll.className = "pq-vd-scroll";

    const renderSingleSellRow = (e) => {
      const it = e.item;
      const cfg = state.sellPicked[it.uid];
      const isPicked = Boolean(cfg);
      const mktKey = `${it.itemId}:${e.refine}:${e.cardNames.length}`;
      const mkt = state.sellMarketCache[mktKey];

      const row = document.createElement("div");
      row.className = `pq-vd-setup-row${isPicked ? " is-picked" : ""}`;
      row.dataset.pqItemId = String(it.itemId);
      row.dataset.pqItemName = e.meta.name;
      row.dataset.pqItemWhere = "cart";
      if (e.refine > 0) row.dataset.pqItemRefine = String(e.refine);

      const top = document.createElement("div");
      top.className = "pq-vd-setup-top";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = isPicked;
      cb.disabled = !isPicked && pickedCount >= maxSlots;
      cb.addEventListener("change", () => {
        if (isPicked) {
          delete state.sellPicked[it.uid];
        } else if (Object.keys(state.sellPicked).length < maxSlots) {
          const savedPrice = nativePrices[itemPriceSig(it, state.catalogs)] || "";
          state.sellPicked[it.uid] = { qty: it.qty, price: savedPrice };
        }
        renderShell();
      });

      const nm = document.createElement("span");
      nm.className = "pq-vd-item-name";
      nm.textContent = `${e.label} ×${it.qty}`;
      nm.addEventListener("click", () => openDetailModal(it));

      const chkBtn = document.createElement("button");
      chkBtn.type = "button";
      chkBtn.className = "pq-vd-pill";
      chkBtn.style.marginLeft = "auto";
      chkBtn.disabled = Boolean(mkt?.loading);
      chkBtn.textContent = mkt?.loading ? "查價中…" : "查市價";
      chkBtn.addEventListener("click", () => void lookupItemMarketPrice(it));

      top.append(cb, makeItemIconEl(it.itemId), nm);
      if (e.cardNames.length > 0) {
        const cTag = document.createElement("span");
        cTag.className = "pq-vd-tag is-card";
        cTag.textContent = e.cardNames.join("／");
        top.append(cTag);
      }
      top.append(chkBtn);
      row.append(top);

      if (mkt && !mkt.loading) {
        const hint = document.createElement("div");
        hint.className = "pq-vd-mkt-hint";
        if (mkt.stats) {
          hint.innerHTML = `<span>全服最低 <b style="color:var(--pq-vd-ok)">${mkt.stats.min.toLocaleString()} z</b></span>`
            + `<span>· 中位 ${mkt.stats.median.toLocaleString()} z（${mkt.stats.listingCount} 筆 / ${mkt.stats.totalQty.toLocaleString()} 件）</span>`;
          const applyPrice = (val) => {
            const p = Math.max(1, Math.min(MAX_PRICE, Math.floor(val)));
            if (!state.sellPicked[it.uid]) {
              if (Object.keys(state.sellPicked).length >= maxSlots) return;
              state.sellPicked[it.uid] = { qty: it.qty, price: p };
            } else {
              state.sellPicked[it.uid].price = p;
            }
            renderShell();
          };
          const bEq = document.createElement("button");
          bEq.type = "button"; bEq.className = "pq-vd-pill"; bEq.textContent = "同低價";
          bEq.addEventListener("click", () => applyPrice(mkt.stats.min));
          const bM1 = document.createElement("button");
          bM1.type = "button"; bM1.className = "pq-vd-pill is-ok"; bM1.textContent = "-1z";
          bM1.addEventListener("click", () => applyPrice(mkt.stats.min - 1));
          const bM1p = document.createElement("button");
          bM1p.type = "button"; bM1p.className = "pq-vd-pill"; bM1p.textContent = "-1%";
          bM1p.addEventListener("click", () => applyPrice(Math.floor(mkt.stats.min * 0.99)));
          hint.append(bEq, bM1, bM1p);
        } else {
          hint.textContent = mkt.error || "目前無同規格在售";
        }
        row.append(hint);
      }

      if (isPicked) {
        const ctrl = document.createElement("div");
        ctrl.className = "pq-vd-setup-controls";
        const qLbl = document.createElement("span"); qLbl.textContent = "數量";
        const qIn = document.createElement("input");
        qIn.type = "number";
        qIn.className = "pq-vd-in pq-vd-qty-in";
        qIn.min = "1"; qIn.max = String(it.qty);
        qIn.value = String(cfg.qty);
        qIn.dataset.pqFocusKey = `vd-sq-${it.uid}`;
        qIn.addEventListener("input", () => {
          cfg.qty = Math.max(1, Math.min(it.qty, Math.floor(Number(qIn.value) || 1)));
          renderShell({ preserveFocusKey: `vd-sq-${it.uid}` });
        });

        const pLbl = document.createElement("span"); pLbl.textContent = "單價";
        const pIn = document.createElement("input");
        pIn.type = "number";
        pIn.className = "pq-vd-in pq-vd-price-in";
        pIn.min = "1"; pIn.max = String(MAX_PRICE);
        pIn.placeholder = "Zeny";
        pIn.value = cfg.price ? String(cfg.price) : "";
        pIn.dataset.pqFocusKey = `vd-sp-${it.uid}`;
        pIn.addEventListener("input", () => {
          cfg.price = Math.max(0, Math.min(MAX_PRICE, Math.floor(Number(pIn.value) || 0)));
          renderShell({ preserveFocusKey: `vd-sp-${it.uid}` });
        });

        ctrl.append(qLbl, qIn, pLbl, pIn);
        for (const [lbl, add] of [["+1萬", 10000], ["+10萬", 100000], ["+100萬", 1000000]]) {
          const qb = document.createElement("button");
          qb.type = "button";
          qb.className = "pq-vd-pill";
          qb.textContent = lbl;
          qb.addEventListener("click", () => {
            cfg.price = Math.min(MAX_PRICE, (Number(cfg.price) || 0) + add);
            renderShell();
          });
          ctrl.append(qb);
        }
        const subTax = computeVendTax([{ qty: cfg.qty, price: cfg.price }]);
        if (subTax.total > 0) {
          const subSp = document.createElement("span");
          subSp.className = "pq-vd-dim";
          subSp.style.marginLeft = "auto";
          subSp.textContent = `實收 ${formatPriceByMode(subTax.received, state.priceMode)}${subTax.tax > 0 ? ` (稅 ${formatZenyShort(subTax.tax)})` : ""}`;
          ctrl.append(subSp);
        }
        row.append(ctrl);
      }
      return row;
    };

    if (!vendableItems.length) {
      scroll.innerHTML = '<div class="pq-vd-empty">手推車裡沒有可擺攤的商品（已上鎖或不可交易物品已自動排除）。</div>';
    } else if (state.sellGroupBySpec) {
      const groups = groupSellEntries(vendableItems);
      const frag = document.createDocumentFragment();
      for (const g of groups) {
        if (g.entries.length === 1) {
          frag.append(renderSingleSellRow(g.entries[0]));
          continue;
        }
        const sample = g.entries[0];
        const pickedInGrp = g.entries.filter((e) => Object.prototype.hasOwnProperty.call(state.sellPicked, e.item.uid));
        const selCnt = pickedInGrp.length;
        const otherCnt = pickedCount - selCnt;
        const maxCanSelect = Math.max(0, Math.min(g.entries.length, maxSlots - otherCnt));
        const defaultPrice = nativePrices[itemPriceSig(sample.item, state.catalogs)] || "";
        const mktKey = `${sample.item.itemId}:${sample.refine}:${sample.cardNames.length}`;
        const mkt = state.sellMarketCache[mktKey];
        const expanded = state.sellExpandedGroups.has(g.specKey);

        const row = document.createElement("div");
        row.className = `pq-vd-setup-row${selCnt > 0 ? " is-picked" : ""}`;
        row.dataset.pqItemId = String(g.itemId);
        row.dataset.pqItemName = sample.meta.name;
        row.dataset.pqItemWhere = "cart";
        if (sample.refine > 0) row.dataset.pqItemRefine = String(sample.refine);

        const top = document.createElement("div");
        top.className = "pq-vd-setup-top";

        const gCb = document.createElement("input");
        gCb.type = "checkbox";
        gCb.checked = selCnt > 0;
        gCb.indeterminate = selCnt > 0 && selCnt < maxCanSelect;
        gCb.disabled = selCnt === 0 && maxCanSelect === 0;
        gCb.addEventListener("change", () => {
          state.sellPicked = setSellGroupSelection(
            state.sellPicked,
            g.entries,
            selCnt > 0 ? 0 : maxCanSelect,
            maxSlots,
            defaultPrice,
          );
          renderShell();
        });

        const togBtn = document.createElement("button");
        togBtn.type = "button";
        togBtn.className = "pq-vd-group-toggle";
        togBtn.style.flex = "0 1 auto";
        togBtn.append(
          document.createTextNode(expanded ? "▾" : "▸"),
          makeItemIconEl(g.itemId),
          document.createTextNode(g.label),
        );
        togBtn.addEventListener("click", () => {
          if (expanded) state.sellExpandedGroups.delete(g.specKey);
          else state.sellExpandedGroups.add(g.specKey);
          renderShell();
        });

        const cntTag = document.createElement("span");
        cntTag.className = `pq-vd-tag${selCnt > 0 ? " is-ok" : ""}`;
        cntTag.textContent = selCnt > 0 ? `已選 ${selCnt} / ${g.entries.length} 件` : `共 ${g.entries.length} 件`;

        top.append(gCb, togBtn, cntTag);
        if (g.cardNames.length > 0) {
          const cTag = document.createElement("span");
          cTag.className = "pq-vd-tag is-card";
          cTag.textContent = g.cardNames.join("／");
          top.append(cTag);
        }

        const stepWrap = document.createElement("div");
        stepWrap.className = "pq-vd-card-tools";
        stepWrap.style.marginLeft = "auto";

        const bMinus = document.createElement("button");
        bMinus.type = "button"; bMinus.className = "pq-vd-pill"; bMinus.textContent = "−";
        bMinus.disabled = selCnt <= 0;
        bMinus.addEventListener("click", () => {
          state.sellPicked = setSellGroupSelection(state.sellPicked, g.entries, selCnt - 1, maxSlots, defaultPrice);
          renderShell();
        });

        const bPlus = document.createElement("button");
        bPlus.type = "button"; bPlus.className = "pq-vd-pill"; bPlus.textContent = "+";
        bPlus.disabled = selCnt >= maxCanSelect;
        bPlus.addEventListener("click", () => {
          state.sellPicked = setSellGroupSelection(state.sellPicked, g.entries, selCnt + 1, maxSlots, defaultPrice);
          renderShell();
        });

        const bFill = document.createElement("button");
        bFill.type = "button";
        bFill.className = `pq-vd-pill${selCnt === maxCanSelect && maxCanSelect > 0 ? " is-active" : ""}`;
        bFill.textContent = selCnt === maxCanSelect && maxCanSelect > 0 ? "全取消" : `選滿 (${maxCanSelect})`;
        bFill.disabled = maxCanSelect === 0 && selCnt === 0;
        bFill.addEventListener("click", () => {
          const nextCount = selCnt === maxCanSelect ? 0 : maxCanSelect;
          state.sellPicked = setSellGroupSelection(state.sellPicked, g.entries, nextCount, maxSlots, defaultPrice);
          renderShell();
        });

        const chkBtn = document.createElement("button");
        chkBtn.type = "button";
        chkBtn.className = "pq-vd-pill";
        chkBtn.disabled = Boolean(mkt?.loading);
        chkBtn.textContent = mkt?.loading ? "查價中…" : "查市價";
        chkBtn.addEventListener("click", () => void lookupItemMarketPrice(sample.item));

        stepWrap.append(bMinus, bPlus, bFill, chkBtn);
        top.append(stepWrap);
        row.append(top);

        if (mkt && !mkt.loading) {
          const hint = document.createElement("div");
          hint.className = "pq-vd-mkt-hint";
          if (mkt.stats) {
            hint.innerHTML = `<span>全服最低 <b style="color:var(--pq-vd-ok)">${mkt.stats.min.toLocaleString()} z</b></span>`
              + `<span>· 中位 ${mkt.stats.median.toLocaleString()} z（${mkt.stats.listingCount} 筆 / ${mkt.stats.totalQty.toLocaleString()} 件）</span>`;
            const applyGrpPrice = (val) => {
              const p = Math.max(1, Math.min(MAX_PRICE, Math.floor(val)));
              let next = state.sellPicked;
              if (selCnt === 0 && maxCanSelect > 0) {
                next = setSellGroupSelection(next, g.entries, maxCanSelect, maxSlots, p);
              }
              const uids = g.entries.map((e) => e.item.uid).filter((u) => Object.prototype.hasOwnProperty.call(next, u));
              state.sellPicked = applyBatchPriceToSellPicked(next, uids, p);
              renderShell();
            };
            const bEq = document.createElement("button");
            bEq.type = "button"; bEq.className = "pq-vd-pill"; bEq.textContent = "同低價";
            bEq.addEventListener("click", () => applyGrpPrice(mkt.stats.min));
            const bM1 = document.createElement("button");
            bM1.type = "button"; bM1.className = "pq-vd-pill is-ok"; bM1.textContent = "-1z";
            bM1.addEventListener("click", () => applyGrpPrice(mkt.stats.min - 1));
            const bM1p = document.createElement("button");
            bM1p.type = "button"; bM1p.className = "pq-vd-pill"; bM1p.textContent = "-1%";
            bM1p.addEventListener("click", () => applyGrpPrice(Math.floor(mkt.stats.min * 0.99)));
            hint.append(bEq, bM1, bM1p);
          } else {
            hint.textContent = mkt.error || "目前無同規格在售";
          }
          row.append(hint);
        }

        if (selCnt > 0) {
          const groupUids = pickedInGrp.map((e) => e.item.uid);
          const firstPrice = Number(state.sellPicked[groupUids[0]]?.price) || 0;
          const allSamePrice = groupUids.every((u) => (Number(state.sellPicked[u]?.price) || 0) === firstPrice);

          const ctrl = document.createElement("div");
          ctrl.className = "pq-vd-setup-controls";

          const cntLbl = document.createElement("span");
          cntLbl.textContent = "上架件數";
          const cntIn = document.createElement("input");
          cntIn.type = "number";
          cntIn.className = "pq-vd-in pq-vd-qty-in";
          cntIn.min = "0";
          cntIn.max = String(maxCanSelect);
          cntIn.value = String(selCnt);
          cntIn.dataset.pqFocusKey = `vd-gc-${g.specKey}`;
          cntIn.addEventListener("input", () => {
            const v = Math.max(0, Math.min(maxCanSelect, Math.floor(Number(cntIn.value) || 0)));
            state.sellPicked = setSellGroupSelection(state.sellPicked, g.entries, v, maxSlots, firstPrice || defaultPrice);
            renderShell({ preserveFocusKey: `vd-gc-${g.specKey}` });
          });

          const pLbl = document.createElement("span");
          pLbl.textContent = "每件單價";
          const pIn = document.createElement("input");
          pIn.type = "number";
          pIn.className = "pq-vd-in pq-vd-price-in";
          pIn.min = "1";
          pIn.max = String(MAX_PRICE);
          pIn.placeholder = allSamePrice ? "統一單價 Zeny" : "（各件不同價）";
          pIn.value = allSamePrice && firstPrice > 0 ? String(firstPrice) : "";
          pIn.dataset.pqFocusKey = `vd-gp-${g.specKey}`;
          pIn.addEventListener("input", () => {
            const p = Math.max(0, Math.min(MAX_PRICE, Math.floor(Number(pIn.value) || 0)));
            state.sellPicked = applyBatchPriceToSellPicked(state.sellPicked, groupUids, p);
            renderShell({ preserveFocusKey: `vd-gp-${g.specKey}` });
          });

          ctrl.append(cntLbl, cntIn, pLbl, pIn);
          for (const [lbl, add] of [["+1萬", 10000], ["+10萬", 100000], ["+100萬", 1000000]]) {
            const qb = document.createElement("button");
            qb.type = "button";
            qb.className = "pq-vd-pill";
            qb.textContent = lbl;
            qb.addEventListener("click", () => {
              const nextP = Math.min(MAX_PRICE, (allSamePrice ? firstPrice : 0) + add);
              state.sellPicked = applyBatchPriceToSellPicked(state.sellPicked, groupUids, nextP);
              renderShell();
            });
            ctrl.append(qb);
          }

          const grpLines = groupUids.map((u) => state.sellPicked[u]);
          const subTax = computeVendTax(grpLines);
          if (subTax.total > 0) {
            const subSp = document.createElement("span");
            subSp.className = "pq-vd-dim";
            subSp.style.marginLeft = "auto";
            subSp.textContent = `小計實收 ${formatPriceByMode(subTax.received, state.priceMode)}${subTax.tax > 0 ? ` (稅 ${formatZenyShort(subTax.tax)})` : ""}`;
            ctrl.append(subSp);
          }
          row.append(ctrl);
        }

        if (expanded) {
          const gb = document.createElement("div");
          gb.className = "pq-vd-group-body";
          for (const e of g.entries) gb.append(renderSingleSellRow(e));
          row.append(gb);
        }
        frag.append(row);
      }
      scroll.append(frag);
    } else {
      const frag = document.createDocumentFragment();
      for (const e of vendableItems) frag.append(renderSingleSellRow(e));
      scroll.append(frag);
    }
    listCard.append(scroll);

    // Slim bottom summary footer on narrow screens (wide screens have the right sidebar!)
    const narrowFt = document.createElement("div");
    narrowFt.className = "pq-vd-card-foot pq-vd-narrow-only";
    narrowFt.innerHTML = pickedCount > 0
      ? `<span class="pq-vd-dim">總值 <b>${formatPriceByMode(taxPreview.total, state.priceMode)}</b> · 稅 <b>${formatPriceByMode(taxPreview.tax, state.priceMode)}</b> · 實收 <b style="color:var(--pq-vd-ok)">${formatPriceByMode(taxPreview.received, state.priceMode)}</b></span>`
      : `<span class="pq-vd-dim">開攤消耗 SP 30，單價滿 100 萬扣 3% 稅。</span>`;
    listCard.append(narrowFt);

    // Right Sidebar Card (Wide >= 940px): Stall Settings + Settlement + Sales History
    const sideCard = document.createElement("div");
    sideCard.className = "pq-vd-card pq-vd-sell-side-card pq-vd-wide-only";
    const sideHd = document.createElement("div");
    sideHd.className = "pq-vd-card-head";
    sideHd.innerHTML = `<span class="pq-vd-card-title">攤位設定與開攤</span><span class="pq-vd-dim">${pickedCount} / ${maxSlots} 格</span>`;
    sideCard.append(sideHd);

    const sideBody = document.createElement("div");
    sideBody.className = "pq-vd-scroll pq-vd-sell-side-body";
    sideBody.append(buildSetupPanelContent(true));

    // Settlement summary inside sidebar
    const sumBox = document.createElement("div");
    sumBox.className = "pq-vd-side-summary";
    if (pickedCount > 0) {
      sumBox.innerHTML = `<div><span>上架總值</span><b>${formatPriceByMode(taxPreview.total, state.priceMode)}</b></div>`
        + `<div><span>預估交易稅</span><b>${formatPriceByMode(taxPreview.tax, state.priceMode)}</b></div>`
        + `<div><span>預計實收</span><b style="color:var(--pq-vd-ok)">${formatPriceByMode(taxPreview.received, state.priceMode)}</b></div>`;
    } else {
      sumBox.innerHTML = `<div class="pq-vd-dim">開攤消耗 SP 30，單價滿 100 萬扣 3% 稅，開攤後可離開掛機。</div>`;
    }
    sideBody.append(sumBox);

    const sideOpenBtn = document.createElement("button");
    sideOpenBtn.type = "button";
    sideOpenBtn.className = "pq-vd-btn is-ok";
    sideOpenBtn.style.width = "100%";
    sideOpenBtn.style.height = "30px";
    sideOpenBtn.disabled = state.busy || !state.sellTitle.trim() || !allValid || !isInTown(snap.mapId);
    sideOpenBtn.textContent = !isInTown(snap.mapId) ? "需在城鎮開攤" : `立即開攤（${pickedCount} 項）`;
    sideOpenBtn.addEventListener("click", () => void runVendOpen());
    sideBody.append(sideOpenBtn);

    if (sales.length > 0) {
      const sideSalesWrap = document.createElement("div");
      sideSalesWrap.className = "pq-vd-side-block";
      const sLbl = document.createElement("div");
      sLbl.className = "pq-vd-side-lbl";
      sLbl.textContent = `最近賣出（${sales.length} 筆 · 共 ${formatPriceByMode(totalSalesRecv, state.priceMode)}）`;
      sideSalesWrap.append(sLbl);
      const sList = document.createElement("div");
      sList.className = "pq-vd-log-list";
      for (const s of sales.slice(0, 15)) {
        const li = document.createElement("div");
        li.className = "pq-vd-log-row";
        const itTxt = (s.items || []).map((x) => `${getItemMeta(x.itemId, state.catalogs).name} ×${x.qty}`).join("、");
        li.textContent = `${formatLogTime(s.at)} ${s.buyer}：${itTxt}（+${formatPriceByMode(s.zeny || 0, state.priceMode)}）`;
        sList.append(li);
      }
      sideSalesWrap.append(sList);
      sideBody.append(sideSalesWrap);
    }

    sideCard.append(sideBody);
    workspace.append(listCard, sideCard);
    if (sales.length > 0) {
      const mobSales = buildSalesCard({ showBackBtn: true });
      mobSales.classList.add("pq-vd-narrow-sales-only");
      workspace.append(mobSales);
    }
    body.append(workspace);
  }

  function renderBuyingTab(body) {
    const snap = state.snapshot;
    if (!snap) {
      body.innerHTML = '<div class="pq-vd-card is-pad"><div class="pq-vd-empty">正在同步角色資料…</div></div>';
      return;
    }

    const curMapId = snap.mapId || "";
    const inTown = isInTown(curMapId);
    const viewBuyTown = getActiveBuyingTown();
    const viewingCurrentBuyTown = Boolean(curMapId && viewBuyTown === curMapId);

    // Top sub-tab switch: 逛收購商店 / 我的收購商店
    const topStrip = document.createElement("div");
    topStrip.className = "pq-vd-header";
    const subL = document.createElement("div");
    subL.className = "pq-vd-buying-tabs";
    const bBrowse = document.createElement("button");
    bBrowse.type = "button";
    bBrowse.className = `pq-vd-pill${state.buyingSub === "browse" ? " is-active" : ""}`;
    bBrowse.textContent = `逛收購商店／賣出（${viewingCurrentBuyTown ? "本城" : shortTownLabel(viewBuyTown)} ${state.buyingTownShops.length}）`;
    bBrowse.addEventListener("click", () => { state.buyingSub = "browse"; renderShell(); });

    const bMine = document.createElement("button");
    bMine.type = "button";
    bMine.className = `pq-vd-pill${state.buyingSub === "mine" ? " is-active" : ""}`;
    bMine.textContent = snap.buyStore ? "我的收購商店（收購中）" : "開設收購商店";
    bMine.addEventListener("click", () => { state.buyingSub = "mine"; renderShell(); });
    subL.append(bBrowse, bMine);

    const subR = document.createElement("div");
    subR.className = "pq-vd-card-tools";
    if (state.buyingSub === "browse") {
      const buyTownSel = makeTownPickerSelect(viewBuyTown, curMapId, (pickedId) => {
        state.buyingTownOverride = pickedId === curMapId ? "" : pickedId;
        state.savedBrowseTown = pickedId;
        writeLs(LS_BROWSE_TOWN, pickedId);
        state.buyingSearchResult = null;
        void fetchTownBuyingShops(true);
      });
      const incStLbl = document.createElement("label");
      incStLbl.className = "pq-vd-check-lbl";
      const incStCb = document.createElement("input");
      incStCb.type = "checkbox";
      incStCb.checked = state.buyingIncludeStorage;
      incStCb.disabled = state.buyingRunning;
      incStCb.addEventListener("change", () => {
        state.buyingIncludeStorage = incStCb.checked;
        writeLs(LS_BUYING_INC_STORAGE, state.buyingIncludeStorage ? "1" : "0");
        if (state.buyingIncludeStorage && !state.storage) void fetchStorage(true);
        else renderShell();
      });
      incStLbl.append(incStCb, document.createTextNode("含倉庫道具"));

      const refBtn = document.createElement("button");
      refBtn.type = "button";
      refBtn.className = "pq-vd-pill";
      refBtn.disabled = state.buyingTownLoading || state.buyingRunning;
      refBtn.textContent = state.buyingTownLoading ? "讀取中…" : "重新整理";
      refBtn.addEventListener("click", () => {
        void fetchTownBuyingShops(true);
        if (state.buyingIncludeStorage) void fetchStorage(true);
      });
      subR.append(buyTownSel, incStLbl);
      if (!viewingCurrentBuyTown) {
        const wInfo = computeTownWarpInfo(viewBuyTown, snap);
        const flyTownBtn = document.createElement("button");
        flyTownBtn.type = "button";
        flyTownBtn.className = "pq-vd-pill is-active";
        flyTownBtn.disabled = state.busy || state.buyingRunning || Boolean(wInfo.blocker);
        flyTownBtn.textContent = `飛往${shortTownLabel(viewBuyTown)}`;
        flyTownBtn.title = wInfo.blocker || `傳送至「${townLabel(viewBuyTown)}」（${wInfo.label}）`;
        flyTownBtn.addEventListener("click", () => void warpToTown(viewBuyTown, { confirm: true }));
        subR.append(flyTownBtn);
      }
      subR.append(refBtn);
    }
    topStrip.append(subL, subR);
    body.append(topStrip);

    if (state.buyingRunning && state.buyingProgressText) {
      const prog = document.createElement("div");
      prog.className = "pq-vd-status is-warn";
      prog.style.display = "flex";
      prog.style.alignItems = "center";
      prog.style.justifyContent = "space-between";
      prog.style.gap = "8px";
      const pTxt = document.createElement("span");
      pTxt.textContent = state.buyingProgressText;
      const stopBtn = document.createElement("button");
      stopBtn.type = "button";
      stopBtn.className = "pq-vd-pill is-danger";
      stopBtn.textContent = "停止";
      stopBtn.addEventListener("click", () => { state.buyingCancelled = true; });
      prog.append(pTxt, stopBtn);
      body.append(prog);
    }

    if (state.buyingSub === "mine") {
      renderMyBuyingStore(body, snap, inTown);
      return;
    }

    // Browse & Search Buying Stores
    const fCard = document.createElement("div");
    fCard.className = "pq-vd-filter-card";
    const fRow = document.createElement("div");
    fRow.className = "pq-vd-filter-row";

    const qIn = document.createElement("input");
    qIn.type = "search";
    qIn.className = "pq-vd-in";
    qIn.style.flex = "1 1 180px";
    qIn.placeholder = "搜尋全服收購商店道具名稱（留空顯示本城）…";
    qIn.value = state.buyingSearchQ;
    qIn.dataset.pqFocusKey = "vd-buy-sq";
    let bComposing = false;
    qIn.addEventListener("compositionstart", () => { bComposing = true; });
    qIn.addEventListener("compositionend", () => { bComposing = false; state.buyingSearchQ = qIn.value; });
    qIn.addEventListener("input", () => {
      state.buyingSearchQ = qIn.value;
    });
    qIn.addEventListener("keydown", (e) => {
      if (e.isComposing || bComposing || e.keyCode === 229) return;
      if (e.key === "Enter") { e.preventDefault(); void runBuyingSearch(); }
    });

    const kSel = document.createElement("select");
    kSel.className = "pq-vd-in pq-vd-sel";
    kSel.append(new Option("全部種類", ""));
    for (const k of BUYING_KINDS) kSel.append(new Option(k.name, k.id));
    kSel.value = state.buyingSearchKind;
    kSel.addEventListener("change", () => {
      state.buyingSearchKind = kSel.value;
      if (!kSel.value && !state.buyingSearchQ.trim()) {
        state.buyingSearchResult = null;
        renderShell();
      }
    });

    const sBtn = document.createElement("button");
    sBtn.type = "button";
    sBtn.className = "pq-vd-btn is-primary";
    sBtn.disabled = state.buyingSearchLoading;
    sBtn.textContent = state.buyingSearchLoading ? "搜尋中…" : "搜尋收購";
    sBtn.addEventListener("click", () => void runBuyingSearch());

    const activeShops = state.buyingSearchResult ? state.buyingSearchResult.shops : state.buyingTownShops;
    const activeStorage = state.buyingIncludeStorage ? state.storage : null;
    const kafraFeeHere = getKafraStorageFee(snap, activeStorage);
    const canUseStorageHere = state.buyingIncludeStorage && kafraFeeHere !== null && snap.activity !== "dead";
    const matchCount = listBuyingStoreMatches(snap, activeShops, activeStorage, { includeStorage: state.buyingIncludeStorage }).length;

    const matchBtn = document.createElement("button");
    matchBtn.type = "button";
    matchBtn.className = `pq-vd-chip${state.buyingOnlyMatch ? " is-active" : ""}`;
    matchBtn.textContent = state.buyingIncludeStorage
      ? `只看背包／倉庫可賣 (${matchCount})`
      : `只看身上有貨可賣 (${matchCount})`;
    matchBtn.addEventListener("click", () => {
      state.buyingOnlyMatch = !state.buyingOnlyMatch;
      renderShell();
    });

    fRow.append(qIn, kSel, sBtn, matchBtn);
    if (state.buyingSearchResult) {
      const clrBtn = document.createElement("button");
      clrBtn.type = "button";
      clrBtn.className = "pq-vd-pill";
      clrBtn.textContent = `回${viewingCurrentBuyTown ? "本城" : shortTownLabel(viewBuyTown)}列表`;
      clrBtn.addEventListener("click", () => {
        state.buyingSearchQ = "";
        state.buyingSearchKind = "";
        state.buyingSearchResult = null;
        renderShell();
      });
      fRow.append(clrBtn);
    }
    fCard.append(fRow);
    body.append(fCard);

    // Listings card
    const card = document.createElement("div");
    card.className = "pq-vd-card is-grow";
    const scroll = document.createElement("div");
    scroll.className = "pq-vd-scroll";

    const lines = [];
    for (const shop of activeShops) {
      const sameTown = shop.mapId === curMapId;
      const kafraAtShop = getKafraStorageFee(snap, activeStorage, shop.mapId);
      const canUseStorageAtShop = state.buyingIncludeStorage && kafraAtShop !== null && snap.activity !== "dead";
      for (const line of shop.items || []) {
        const stack = findSellableBagStack(snap, line.itemId);
        const bagQty = stack ? Number(stack.qty) || 0 : 0;
        const stStacks = state.buyingIncludeStorage ? findSellableStorageStacks(state.storage, line.itemId) : [];
        const storageQty = stStacks.reduce((s, it) => s + (Number(it.qty) || 0), 0);
        const maxSellBag = bagQty > 0 ? computeMaxSellToBuyingStore(bagQty, line, shop.limit) : 0;
        const maxSellTotal = computeMaxSellToBuyingStore(bagQty + (canUseStorageAtShop ? storageQty : 0), line, shop.limit);
        if (state.buyingOnlyMatch && maxSellTotal <= 0) continue;
        lines.push({ shop, line, bagQty, storageQty, maxSellBag, maxSellTotal, sameTown, canUseStorageAtShop });
      }
    }
    // Sort: matching sellable in current town first, then cross-town sellable, then highest buy price
    lines.sort((a, b) =>
      Number(b.maxSellTotal > 0 && b.sameTown) - Number(a.maxSellTotal > 0 && a.sameTown)
      || Number(b.maxSellTotal > 0) - Number(a.maxSellTotal > 0)
      || (b.line.price - a.line.price)
    );

    if (!lines.length) {
      scroll.innerHTML = `<div class="pq-vd-empty">${state.buyingOnlyMatch ? "目前收購商店中沒有你背包或倉庫剛好可賣出的道具。" : `「${townLabel(viewBuyTown)}」目前沒有符合條件的收購商店，可切換上方城鎮選單或搜尋全服。`}</div>`;
    } else {
      const buyingHeaders = [
        { label: "收購道具／店家", cls: "is-col-item" },
        { label: "收購單價", cls: "is-col-price" },
        { label: "還收／可賣", cls: "is-col-qty" },
        { label: "賣出", cls: "is-col-act" },
      ];
      appendListingTable(scroll, buyingHeaders, lines, (entry) => {
        const { shop, line, bagQty, storageQty, maxSellBag, maxSellTotal, sameTown, canUseStorageAtShop } = entry;
        const key = `${shop.ownerId}:${line.itemId}`;
        const cooling = Date.now() - (Number(shop.openedAt) || 0) < NEW_STALL_COOLDOWN_MS;
        const tr = document.createElement("tr");

        // Col 1: Item & shop info
        const tdItem = document.createElement("td");
        tdItem.className = "is-col-item";
        const top = document.createElement("div");
        top.className = "pq-vd-row-top";
        top.append(makeItemIconEl(line.itemId));
        const nm = document.createElement("span");
        nm.className = "pq-vd-item-name";
        nm.textContent = formatItemLabel(line, state.catalogs);
        nm.addEventListener("click", () => openDetailModal({ itemId: line.itemId, qty: line.qty }, { price: line.price }));
        top.append(nm);
        const sub = document.createElement("div");
        sub.className = "pq-vd-submeta";
        const tTag = document.createElement("span");
        tTag.className = `pq-vd-tag${sameTown ? " is-ok" : ""}`;
        tTag.textContent = sameTown ? "本城" : townLabel(shop.mapId);
        sub.append(tTag);
        if (cooling) {
          const cTag = document.createElement("span");
          cTag.className = "pq-vd-tag is-warn";
          cTag.textContent = "冷卻中";
          sub.append(cTag);
        }
        sub.append(document.createTextNode(`「${shop.title}」— ${shop.ownerName} · 預算剩 ${formatPriceByMode(shop.limit || 0, state.priceMode)}`));
        tdItem.append(top, sub);

        // Col 2: Price
        const tdPrice = document.createElement("td");
        tdPrice.className = "is-col-price";
        tdPrice.dataset.label = "單價";
        tdPrice.append(makePriceTextEl(line.price));

        // Col 3: Remaining & Stock
        const tdQty = document.createElement("td");
        tdQty.className = "is-col-qty";
        tdQty.dataset.label = "還收";
        const qtyMain = document.createElement("div");
        qtyMain.textContent = `還收 ${Number(line.qty).toLocaleString()}`;
        tdQty.append(qtyMain);
        if (bagQty > 0 || storageQty > 0) {
          const stockSub = document.createElement("div");
          stockSub.className = "pq-vd-qty-stock";
          const parts = [];
          if (bagQty > 0) parts.push(`包 ${bagQty.toLocaleString()}`);
          if (storageQty > 0) parts.push(`倉 ${storageQty.toLocaleString()}`);
          stockSub.textContent = parts.join(" · ");
          tdQty.append(stockSub);
        }

        // Col 4: Sell actions
        const tdAct = document.createElement("td");
        tdAct.className = "is-col-act";
        const actWrap = document.createElement("div");
        actWrap.className = "pq-vd-act-cell";

        if (maxSellTotal > 0) {
          const wInfo = sameTown ? { blocker: "", label: "" } : computeTownWarpInfo(shop.mapId, snap);
          const curQ = Math.max(1, Math.min(maxSellTotal, Math.floor(Number(state.buyingSellQty[key] ?? maxSellTotal) || 1)));
          const sellBtnText = (qVal) => {
            const usesSt = qVal > bagQty;
            if (sameTown) return usesSt ? "領倉並賣" : "賣出";
            return usesSt ? "飛去領倉賣" : "飛去賣出";
          };
          const qIn = document.createElement("input");
          qIn.type = "number";
          qIn.className = "pq-vd-in pq-vd-qty-in";
          qIn.min = "1"; qIn.max = String(maxSellTotal);
          qIn.value = String(curQ);
          qIn.disabled = state.busy || state.buyingRunning || cooling || Boolean(wInfo.blocker);

          const sellBtn = document.createElement("button");
          sellBtn.type = "button";
          sellBtn.className = `pq-vd-pill ${sameTown ? "is-ok" : "is-active"}`;
          sellBtn.disabled = state.busy || state.buyingRunning || cooling || Boolean(wInfo.blocker);
          sellBtn.textContent = sellBtnText(curQ);
          if (!sameTown) {
            sellBtn.title = wInfo.blocker || `先傳送至「${townLabel(shop.mapId)}」（${wInfo.label}）再自動賣出`;
          }

          qIn.addEventListener("input", () => {
            const v = Math.max(1, Math.min(maxSellTotal, Math.floor(Number(qIn.value) || 1)));
            state.buyingSellQty[key] = v;
            sellBtn.textContent = sellBtnText(v);
          });

          if (maxSellBag > 0 && maxSellTotal > maxSellBag) {
            const bagOnlyBtn = document.createElement("button");
            bagOnlyBtn.type = "button";
            bagOnlyBtn.className = "pq-vd-pill";
            bagOnlyBtn.disabled = state.busy || state.buyingRunning || cooling || Boolean(wInfo.blocker);
            bagOnlyBtn.textContent = `只賣包(${maxSellBag})`;
            bagOnlyBtn.addEventListener("click", () => {
              state.buyingSellQty[key] = maxSellBag;
              qIn.value = String(maxSellBag);
              sellBtn.textContent = sellBtnText(maxSellBag);
            });
            actWrap.append(bagOnlyBtn);
          }

          sellBtn.addEventListener("click", () => {
            const q = Math.max(1, Math.min(maxSellTotal, Math.floor(Number(state.buyingSellQty[key] ?? maxSellTotal) || 1)));
            void sellToBuyingStoreWithStorage(shop, line, q);
          });
          actWrap.append(qIn, sellBtn);
        } else {
          const tip = document.createElement("span");
          tip.className = "pq-vd-dim";
          tip.textContent = (bagQty + storageQty) > 0
            ? (storageQty > 0 && !canUseStorageAtShop ? `${shortTownLabel(shop.mapId)}無倉庫` : "預算不足")
            : "無可賣貨";
          actWrap.append(tip);
        }
        tdAct.append(actWrap);
        tr.append(tdItem, tdPrice, tdQty, tdAct);
        return tr;
      });
    }

    card.append(scroll);
    body.append(card);
  }

  function renderMyBuyingStore(body, snap, inTown) {
    const bs = snap.buyStore;
    if (bs) {
      const zeny = Number(snap.character?.zeny || 0);
      const avail = Math.max(0, Math.min(Number(bs.limit || 0), zeny));
      const card = document.createElement("div");
      card.className = "pq-vd-card is-grow";
      const hd = document.createElement("div");
      hd.className = "pq-vd-card-head";
      const hdTitle = document.createElement("span");
      hdTitle.className = "pq-vd-card-title";
      hdTitle.textContent = `收購中：「${bs.title || ""}」`;
      const clsBtn = document.createElement("button");
      clsBtn.type = "button";
      clsBtn.className = "pq-vd-btn is-danger";
      clsBtn.disabled = state.busy;
      clsBtn.textContent = "收店";
      clsBtn.addEventListener("click", () => void runBuyStoreClose());
      hd.append(hdTitle, clsBtn);
      card.append(hd);

      const bar = document.createElement("div");
      bar.className = "pq-vd-stats-bar";
      bar.innerHTML = `<span>可用預算 <b>${avail.toLocaleString()} z</b></span>`
        + `<span>已收購 <b>${Number(bs.boughtQty || 0).toLocaleString()}</b> 個</span>`
        + `<span>已付出 <b>${Number(bs.paidZeny || 0).toLocaleString()} z</b></span>`
        + `<span>地點 ${townLabel(bs.mapId)}</span>`;
      card.append(bar);

      const scroll = document.createElement("div");
      scroll.className = "pq-vd-scroll";
      for (const it of bs.items || []) {
        const row = document.createElement("div");
        row.className = "pq-vd-listing-row";
        const top = document.createElement("div");
        top.className = "pq-vd-row-top";
        top.append(makeItemIconEl(it.itemId));
        const nm = document.createElement("span");
        nm.className = "pq-vd-item-name";
        nm.textContent = formatItemLabel(it, state.catalogs);
        nm.addEventListener("click", () => openDetailModal({ itemId: it.itemId, qty: it.qty }, { price: it.price }));
        top.append(nm);
        const side = document.createElement("div");
        side.className = "pq-vd-listing-side";
        side.innerHTML = `<span class="pq-vd-price">${Number(it.price).toLocaleString()} z</span><span class="pq-vd-dim">還要收 ×${Number(it.qty).toLocaleString()}</span>`;
        row.append(top, side);
        scroll.append(row);
      }
      card.append(scroll);
      body.append(card);
    } else {
      const hasSkill = (snap.character?.skills?.ALL_BUYING_STORE || 0) >= 1;
      const blocker = !hasSkill
        ? "需要學會商人的「開設購買商店」技能。"
        : !snap.cart
          ? "需要先租用手推車；收購到的道具會放進手推車。"
          : snap.vend
            ? "擺攤中不能開收購商店，請先收攤。"
            : !inTown
              ? "只能在城鎮開收購商店。"
              : snap.activity !== "stopped"
                ? "掛機中不能開收購商店，請先停止掛機。"
                : (snap.engaged ? "交戰中不能開收購商店。" : "");

      const card = document.createElement("div");
      card.className = "pq-vd-card is-grow";
      const pickedCnt = Object.keys(state.buyingOpenPicked).length;
      const hd = document.createElement("div");
      hd.className = "pq-vd-card-head";
      hd.innerHTML = `<span class="pq-vd-card-title">開收購商店（已選 ${pickedCnt} / 上限 ${MAX_BUY_STORE_ITEMS} 種）</span>`;
      const saveTplBtn = document.createElement("button");
      saveTplBtn.type = "button";
      saveTplBtn.className = "pq-vd-pill";
      saveTplBtn.disabled = !pickedCnt;
      saveTplBtn.textContent = "存為收購範本";
      saveTplBtn.addEventListener("click", () => {
        const name = (state.buyingOpenTitle.trim() || `收購範本 ${state.buyingTemplates.length + 1}`).slice(0, 24);
        const items = Object.entries(state.buyingOpenPicked).map(([id, cfg]) => ({ itemId: Number(id), qty: cfg.qty, price: cfg.price }));
        state.buyingTemplates = [{ name, title: state.buyingOpenTitle.trim() || name, limit: state.buyingOpenLimit, items }, ...state.buyingTemplates.filter((t) => t.name !== name)].slice(0, 10);
        writeJsonLs(LS_BUY_TEMPLATES, state.buyingTemplates);
        setStatus(`已儲存收購範本「${name}」`, "ok", 2500);
      });
      hd.append(saveTplBtn);
      card.append(hd);

      const topBar = document.createElement("div");
      topBar.className = "pq-vd-filter-card";
      topBar.style.border = "0";
      topBar.style.borderBottom = "1px solid var(--pq-vd-border-soft)";
      topBar.style.borderRadius = "0";
      if (blocker) {
        const blk = document.createElement("div");
        blk.className = "pq-vd-danger-txt";
        blk.textContent = blocker;
        topBar.append(blk);
      }

      const r1 = document.createElement("div");
      r1.className = "pq-vd-filter-row";
      const tIn = document.createElement("input");
      tIn.type = "text"; tIn.className = "pq-vd-in"; tIn.style.flex = "1 1 160px";
      tIn.maxLength = 36; tIn.placeholder = "收購商店名稱（1–36 字）";
      tIn.value = state.buyingOpenTitle;
      tIn.dataset.pqFocusKey = "vd-bo-title";
      tIn.addEventListener("input", () => { state.buyingOpenTitle = tIn.value; renderShell({ preserveFocusKey: "vd-bo-title" }); });

      const limIn = document.createElement("input");
      limIn.type = "number"; limIn.className = "pq-vd-in pq-vd-price-in";
      limIn.placeholder = "預算上限 Zeny";
      limIn.value = state.buyingOpenLimit;
      limIn.dataset.pqFocusKey = "vd-bo-lim";
      limIn.addEventListener("input", () => { state.buyingOpenLimit = limIn.value; renderShell({ preserveFocusKey: "vd-bo-lim" }); });

      const totalNeed = Object.values(state.buyingOpenPicked).reduce((a, c) => a + (Number(c.qty) || 0) * (Number(c.price) || 0), 0);
      const fillNeedBtn = document.createElement("button");
      fillNeedBtn.type = "button"; fillNeedBtn.className = "pq-vd-pill";
      fillNeedBtn.textContent = "套用總額";
      fillNeedBtn.disabled = totalNeed <= 0;
      fillNeedBtn.addEventListener("click", () => {
        state.buyingOpenLimit = String(Math.min(Number(snap.character?.zeny || 0), totalNeed));
        renderShell();
      });

      const qIn = document.createElement("input");
      qIn.type = "search"; qIn.className = "pq-vd-in"; qIn.style.flex = "1 1 120px";
      qIn.placeholder = "篩選持有可收購道具…";
      qIn.value = state.buyingOpenQuery;
      qIn.dataset.pqFocusKey = "vd-bo-q";
      qIn.addEventListener("input", () => { state.buyingOpenQuery = qIn.value; renderShell({ preserveFocusKey: "vd-bo-q" }); });

      r1.append(tIn, limIn, fillNeedBtn, qIn);
      topBar.append(r1);

      if (state.buyingTemplates.length > 0) {
        const strip = document.createElement("div");
        strip.className = "pq-vd-chip-strip";
        const lbl = document.createElement("span"); lbl.className = "pq-vd-dim"; lbl.textContent = "收購範本：";
        strip.append(lbl);
        for (const tpl of state.buyingTemplates) {
          const b = document.createElement("button");
          b.type = "button"; b.className = "pq-vd-pill is-warn";
          b.textContent = `${tpl.name} (${tpl.items.length})`;
          b.title = "點一下套用範本；右鍵刪除";
          b.addEventListener("click", () => {
            if (tpl.title) state.buyingOpenTitle = tpl.title;
            if (tpl.limit) state.buyingOpenLimit = String(tpl.limit);
            const next = {};
            for (const ti of tpl.items.slice(0, MAX_BUY_STORE_ITEMS)) {
              next[ti.itemId] = { qty: ti.qty, price: ti.price };
            }
            state.buyingOpenPicked = next;
            setStatus(`已套用收購範本「${tpl.name}」`, "ok", 2500);
          });
          b.addEventListener("contextmenu", (ev) => {
            ev.preventDefault();
            state.buyingTemplates = state.buyingTemplates.filter((x) => x.name !== tpl.name);
            writeJsonLs(LS_BUY_TEMPLATES, state.buyingTemplates);
            renderShell();
          });
          strip.append(b);
        }
        topBar.append(strip);
      }
      card.append(topBar);

      const scroll = document.createElement("div");
      scroll.className = "pq-vd-scroll";
      const kw = state.buyingOpenQuery.trim().toLowerCase();
      const candidates = listOpenBuyingCandidates(snap, state.catalogs)
        .filter((c) => !kw || c.meta.name.toLowerCase().includes(kw) || String(c.itemId).includes(kw));

      if (!candidates.length) {
        scroll.innerHTML = '<div class="pq-vd-empty">背包與手推車中沒有可作為收購範本的道具（須至少持有 1 個樣本）。</div>';
      } else {
        const frag = document.createDocumentFragment();
        for (const c of candidates) {
          const cfg = state.buyingOpenPicked[c.itemId];
          const isPicked = Boolean(cfg);
          const row = document.createElement("div");
          row.className = `pq-vd-setup-row${isPicked ? " is-picked" : ""}`;
          const top = document.createElement("div");
          top.className = "pq-vd-setup-top";
          const cb = document.createElement("input");
          cb.type = "checkbox"; cb.checked = isPicked;
          cb.disabled = !isPicked && pickedCnt >= MAX_BUY_STORE_ITEMS;
          cb.addEventListener("change", () => {
            if (isPicked) delete state.buyingOpenPicked[c.itemId];
            else if (Object.keys(state.buyingOpenPicked).length < MAX_BUY_STORE_ITEMS) {
              state.buyingOpenPicked[c.itemId] = { qty: 100, price: "" };
            }
            renderShell();
          });
          const nm = document.createElement("span");
          nm.className = "pq-vd-item-name";
          nm.textContent = `${equipmentLabel(c.meta.name, c.meta)}（持有 ${c.held.toLocaleString()}）`;
          nm.addEventListener("click", () => openDetailModal({ itemId: c.itemId, qty: c.held }));
          top.append(cb, makeItemIconEl(c.itemId), nm);
          row.append(top);

          if (isPicked) {
            const ctrl = document.createElement("div");
            ctrl.className = "pq-vd-setup-controls";
            const qIn = document.createElement("input");
            qIn.type = "number"; qIn.className = "pq-vd-in pq-vd-qty-in";
            qIn.min = "1"; qIn.max = String(MAX_STACK); qIn.placeholder = "數量";
            qIn.value = cfg.qty ? String(cfg.qty) : "";
            qIn.dataset.pqFocusKey = `vd-bq-${c.itemId}`;
            qIn.addEventListener("input", () => {
              cfg.qty = Math.max(0, Math.min(MAX_STACK, Math.floor(Number(qIn.value) || 0)));
              renderShell({ preserveFocusKey: `vd-bq-${c.itemId}` });
            });
            const pIn = document.createElement("input");
            pIn.type = "number"; pIn.className = "pq-vd-in pq-vd-price-in";
            pIn.min = "1"; pIn.max = String(MAX_PRICE); pIn.placeholder = "單價 Zeny";
            pIn.value = cfg.price ? String(cfg.price) : "";
            pIn.dataset.pqFocusKey = `vd-bp-${c.itemId}`;
            pIn.addEventListener("input", () => {
              cfg.price = Math.max(0, Math.min(MAX_PRICE, Math.floor(Number(pIn.value) || 0)));
              renderShell({ preserveFocusKey: `vd-bp-${c.itemId}` });
            });
            ctrl.append(document.createTextNode("收購數"), qIn, document.createTextNode("單價"), pIn);
            row.append(ctrl);
          }
          frag.append(row);
        }
        scroll.append(frag);
      }
      card.append(scroll);

      const zeny = Number(snap.character?.zeny || 0);
      const limNum = Math.floor(Number(state.buyingOpenLimit) || 0);
      const valid = !blocker && state.buyingOpenTitle.trim() && pickedCnt > 0 && limNum >= 1 && limNum <= zeny
        && Object.values(state.buyingOpenPicked).every((c) => Number(c.qty) >= 1 && Number(c.price) >= 1);
      const ft = document.createElement("div");
      ft.className = "pq-vd-card-foot";
      const sum = document.createElement("span");
      sum.className = limNum > zeny ? "pq-vd-danger-txt" : "pq-vd-dim";
      sum.textContent = limNum > zeny
        ? `預算上限不能超過身上 Zeny（${zeny.toLocaleString()} z）`
        : (totalNeed > 0 ? `全部收滿需 ${totalNeed.toLocaleString()} Zeny（身上 ${zeny.toLocaleString()} z）` : "開店耗 SP 1，收到貨自動放進手推車。");
      const openBtn = document.createElement("button");
      openBtn.type = "button"; openBtn.className = "pq-vd-btn is-ok";
      openBtn.disabled = state.busy || !valid;
      openBtn.textContent = "開設收購商店";
      openBtn.addEventListener("click", () => void runBuyStoreOpen());
      ft.append(sum, openBtn);
      card.append(ft);
      body.append(card);
    }

    // Buying log
    const logs = Array.isArray(snap.buyStoreLog) ? snap.buyStoreLog : [];
    if (logs.length > 0) {
      const paidTotal = logs.reduce((a, x) => a + (Number(x.zeny) || 0), 0);
      const det = document.createElement("details");
      det.className = "pq-vd-util-strip";
      const sum = document.createElement("summary");
      sum.className = "pq-vd-util-title";
      sum.textContent = `收購紀錄（最近 ${logs.length} 筆，共付出 ${paidTotal.toLocaleString()} Zeny）`;
      det.append(sum);
      const ul = document.createElement("div");
      ul.className = "pq-vd-log-list";
      for (const l of logs) {
        const li = document.createElement("div");
        li.className = "pq-vd-log-row";
        const itTxt = (l.items || []).map((x) => `${getItemMeta(x.itemId, state.catalogs).name} ×${x.qty}`).join("、");
        li.textContent = `${formatLogTime(l.at)}  ${l.seller} 賣給你 ${itTxt}，付出 ${Number(l.zeny || 0).toLocaleString()} z`;
        ul.append(li);
      }
      det.append(ul);
      body.append(det);
    }
  }

  function renderDetailModal(shell) {
    if (!state.detailModal) return;
    const { item, price, vendorName, mapId } = state.detailModal;
    const meta = getItemMeta(item.itemId, state.catalogs);
    const cards = resolveCardNames(item, state.catalogs);

    const bd = document.createElement("div");
    bd.className = "pq-vd-modal-bd";
    bd.addEventListener("click", (e) => { if (e.target === bd) { state.detailModal = null; renderShell(); } });
    const dlg = document.createElement("div");
    dlg.className = "pq-vd-modal";

    const hd = document.createElement("div");
    hd.className = "pq-vd-modal-hd";
    const hdL = document.createElement("div");
    hdL.className = "pq-vd-row-top";
    hdL.append(makeItemIconEl(item.itemId));
    const tt = document.createElement("b");
    tt.textContent = formatItemLabel(item, state.catalogs);
    hdL.append(tt);
    const cls = document.createElement("button");
    cls.type = "button"; cls.className = "pq-vd-pill"; cls.textContent = "關閉 ✕";
    cls.addEventListener("click", () => { state.detailModal = null; renderShell(); });
    hd.append(hdL, cls);
    dlg.append(hd);

    if (!item.unidentified) {
      dlg.append(makeItemDetailArtEl(item.itemId, meta.category === "card"));
    }

    const specs = document.createElement("div");
    specs.className = "pq-vd-spec-grid";
    const addSpec = (k, v) => {
      const c = document.createElement("div"); c.className = "pq-vd-spec-cell";
      const sk = document.createElement("span"); sk.textContent = k;
      const sv = document.createElement("b"); sv.textContent = v;
      c.append(sk, sv);
      specs.append(c);
    };
    addSpec("編號", `#${item.itemId}`);
    addSpec("重量", String(meta.weight));
    if (price != null) addSpec("標價", `${Number(price).toLocaleString()} z`);
    if (vendorName) addSpec("攤主", vendorName);
    if (mapId) addSpec("地點", townLabel(mapId));
    if (meta.atk) addSpec("ATK", String(meta.atk));
    if (meta.def != null && meta.category === "equipment") addSpec("DEF", String(meta.def));
    if (meta.wLv > 0) addSpec("武器等級", `Lv.${meta.wLv}`);
    if (meta.category === "equipment") addSpec("插槽", meta.cardSlots == null ? "洞數未知" : `${meta.cardSlots} 洞`);
    dlg.append(specs);

    if (cards.length > 0) {
      const cBox = document.createElement("div");
      cBox.className = "pq-vd-desc-box";
      cBox.textContent = `已鑲嵌卡片：${cards.join("、")}`;
      dlg.append(cBox);
    }
    if (meta.desc) {
      const dBox = document.createElement("div");
      dBox.className = "pq-vd-desc-box";
      dBox.textContent = meta.desc;
      dlg.append(dBox);
    }

    const acts = document.createElement("div");
    acts.className = "pq-vd-modal-acts";
    if (!meta.name.startsWith("#")) {
      const qBtn = document.createElement("button");
      qBtn.type = "button"; qBtn.className = "pq-vd-btn is-primary";
      qBtn.textContent = "在全服攤位查價";
      qBtn.addEventListener("click", () => {
        state.detailModal = null;
        state.mode = "browse";
        state.searchParams = { ...state.searchParams, q: meta.name, kind: "", part: "", refine: 0 };
        void runVendingSearch(false);
      });
      acts.append(qBtn);
    }
    dlg.append(acts);
    bd.append(dlg);
    shell.append(bd);
  }

  function renderShell({ preserveFocusKey = null } = {}) {
    const shell = state.mountedShell;
    if (!shell || !shell.isConnected) return;

    let selStart = null;
    let selEnd = null;
    if (preserveFocusKey) {
      const active = document.activeElement;
      if (active?.dataset?.pqFocusKey === preserveFocusKey) {
        try { selStart = active.selectionStart; selEnd = active.selectionEnd; } catch {}
      }
    }

    // Preserve scroll positions of inner scroll containers
    const view = state.mode === "browse" ? "browse:" + state.browseSub : state.mode;
    const sameView = !state.useNativeView && shell.dataset.view === view;
    const folded = sameView && shell.classList.contains("is-browse-folded");
    shell.dataset.view = state.useNativeView ? "native" : view;
    const scrollPositions = sameView ? [...shell.querySelectorAll(".pq-vd-scroll")].map(el => el.scrollTop) : [];

    state.enhancing = true;
    try {
      shell.className = `pq-vd-shell${state.useNativeView ? " is-native-mode" : ""}`;
      shell.classList.toggle("is-browse-folded", folded);
      shell.replaceChildren();

      if (state.useNativeView) {
        const bar = document.createElement("div");
        bar.className = "pq-vd-restore-bar";
        bar.innerHTML = "<span>已切換回遊戲原版手推車與攤位介面</span>";
        const backBtn = document.createElement("button");
        backBtn.type = "button";
        backBtn.className = "pq-vd-btn is-primary";
        backBtn.textContent = "切回增強介面";
        backBtn.addEventListener("click", () => {
          state.useNativeView = false;
          syncNativeVisibility();
          renderShell();
        });
        bar.append(backBtn);
        shell.append(bar);
        return;
      }

      const snap = state.snapshot;
      const curMapId = snap?.mapId || "";
      const inTown = isInTown(curMapId);
      const buyMatches = snap
        ? listBuyingStoreMatches(snap, state.buyingTownShops, state.buyingIncludeStorage ? state.storage : null, { includeStorage: state.buyingIncludeStorage }).length
        : 0;

      // Top Unified Header
      const header = document.createElement("div");
      header.className = "pq-vd-header";

      const headL = document.createElement("div");
      headL.className = "pq-vd-head-l";
      const titleEl = document.createElement("span");
      titleEl.className = "pq-vd-title";
      titleEl.textContent = "手推車與攤位";
      const townPill = document.createElement("span");
      townPill.className = `pq-vd-town-pill${inTown ? "" : " is-warn"}`;
      townPill.textContent = townLabel(curMapId);
      headL.append(titleEl, townPill);

      const tabs = document.createElement("div");
      tabs.className = "pq-vd-mode-tabs";
      const tabDefs = [
        ["browse", "逛攤位／搜尋", null],
        ["cart", "手推車", snap?.cart ? `${snap.cart.items?.length || 0}/${snap.cart.maxSlots || 100}` : null],
        ["sell", "開攤與銷售", snap?.vend ? "營業中" : null],
        ["buying", "收購商店", snap?.buyStore ? "收購中" : (buyMatches > 0 ? `可賣 ${buyMatches}` : null)],
      ];
      for (const [id, lbl, badge] of tabDefs) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `pq-vd-mode-tab${state.mode === id ? " is-active" : ""}`;
        b.append(document.createTextNode(lbl));
        if (badge) {
          const bg = document.createElement("span");
          bg.className = `pq-vd-tab-badge${badge === "營業中" || badge === "收購中" ? " is-warn" : ""}`;
          bg.textContent = badge;
          b.append(bg);
        }
        b.addEventListener("click", () => {
          state.mode = id;
          if (id === "browse" && state.townStallsMapId !== getActiveBrowseTown()) void fetchTownStalls(true);
          if (id === "buying") {
            if (state.buyingTownMapId !== getActiveBuyingTown()) void fetchTownBuyingShops(true);
            if (state.buyingIncludeStorage && !state.storage) void fetchStorage(true);
          }
          renderShell();
        });
        tabs.append(b);
      }
      headL.append(tabs);

      const headR = document.createElement("div");
      headR.className = "pq-vd-head-r";
      if (snap?.character?.zeny != null) {
        const zEl = document.createElement("span");
        zEl.className = "pq-vd-zeny-pill";
        zEl.textContent = formatPriceByMode(snap.character.zeny, state.priceMode);
        zEl.title = `身上精準 Zeny：${Number(snap.character.zeny).toLocaleString()} z`;
        headR.append(zEl);
      }

      // Price format toggle: 數字 (1,500,000 z) | 文字 (150萬 z)
      const fmtWrap = document.createElement("span");
      fmtWrap.className = "pq-vd-fmt-toggle";
      fmtWrap.title = "切換金額顯示方式：精準數字或中文萬／億";
      for (const [mId, mLbl] of [["num", "數字"], ["zh", "文字"]]) {
        const fb = document.createElement("button");
        fb.type = "button";
        fb.className = `pq-vd-pill${state.priceMode === mId ? " is-active" : ""}`;
        fb.textContent = mLbl;
        fb.addEventListener("click", () => {
          state.priceMode = mId;
          writeLs(LS_PRICE_MODE, mId);
          renderShell();
        });
        fmtWrap.append(fb);
      }
      headR.append(fmtWrap);

      const refBtn = document.createElement("button");
      refBtn.type = "button";
      refBtn.className = "pq-vd-pill";
      refBtn.textContent = "重整";
      refBtn.addEventListener("click", () => {
        void fetchFreshSnapshot();
        if (state.mode === "browse") void fetchTownStalls(true);
        else if (state.mode === "buying") {
          void fetchTownBuyingShops(true);
          if (state.buyingIncludeStorage) void fetchStorage(true);
        }
      });

      const nativeBtn = document.createElement("button");
      nativeBtn.type = "button";
      nativeBtn.className = "pq-vd-pill";
      nativeBtn.textContent = "原版介面";
      nativeBtn.addEventListener("click", () => {
        state.useNativeView = true;
        syncNativeVisibility();
        renderShell();
      });
      headR.append(refBtn, nativeBtn);
      header.append(headL, headR);
      shell.append(header);

      if (state.statusText) {
        const stEl = document.createElement("div");
        stEl.className = `pq-vd-status is-${state.statusTone}`;
        stEl.textContent = state.statusText;
        shell.append(stEl);
      }

      const body = document.createElement("div");
      body.className = "pq-vd-body";
      if (state.mode === "browse") renderBrowseTab(body, scrollPositions[0]);
      else if (state.mode === "cart") renderCartTab(body);
      else if (state.mode === "sell") renderSellTab(body);
      else renderBuyingTab(body);
      shell.append(body);

      renderDetailModal(shell);
      syncShellMaxHeight(shell);

      // Restore scroll positions
      const newScrolls = [...shell.querySelectorAll(".pq-vd-scroll")];
      for (let i = 0; i < Math.min(scrollPositions.length, newScrolls.length); i += 1) {
        newScrolls[i].scrollTop = scrollPositions[i];
      }

      if (preserveFocusKey) {
        const el = shell.querySelector(`[data-pq-focus-key="${preserveFocusKey}"]`);
        if (el) {
          el.focus({ preventScroll: true });
          if (selStart != null && typeof el.setSelectionRange === "function") {
            try { el.setSelectionRange(selStart, selEnd ?? selStart); } catch {}
          }
        }
      }
    } finally {
      if (state.observer) state.observer.takeRecords();
      state.enhancing = false;
    }
  }

  // ── Mount & Sync ──────────────────────────────────────────────────────────
  function syncNativeVisibility() {
    const container = state.mountedContainer;
    const shell = state.mountedShell;
    if (!container) return;
    for (const child of container.children) {
      if (child === shell) continue;
      child.classList.toggle("pq-vd-native-hidden", !state.useNativeView);
    }
  }

  let heightResizeObserver = null;
  function mountIfPresentSync() {
    if (state.enhancing) return;
    const hit = findVendingPageRoot(document);
    if (hit?.container) {
      if (state.mountedContainer !== hit.container || !state.mountedShell?.isConnected) {
        state.enhancing = true;
        try {
          if (state.mountedShell?.isConnected) state.mountedShell.remove();
          const shell = document.createElement("div");
          shell.setAttribute("data-pq-vending-shell", "1");
          hit.container.prepend(shell);
          state.mountedContainer = hit.container;
          state.mountedShell = shell;
          state.mountedUiMode = hit.uiMode;
          state.mode = hit.initialTab || "browse";
          syncNativeVisibility();
          renderShell();
          if (heightResizeObserver) heightResizeObserver.disconnect();
          heightResizeObserver = new ResizeObserver(() => syncShellMaxHeight(state.mountedShell));
          heightResizeObserver.observe(hit.container);
        } finally {
          if (state.observer) state.observer.takeRecords();
          state.enhancing = false;
        }
        void ensureCatalogs();
        void loadLocalIconPack().then(() => hydratePendingIcons());
        void fetchGuard();
        void fetchFreshSnapshot().then(() => {
          if (state.mode === "browse") void fetchTownStalls(true);
          else if (state.mode === "buying") {
            void fetchTownBuyingShops(true);
            if (state.buyingIncludeStorage) void fetchStorage(true);
          }
        });
      } else {
        syncNativeVisibility();
      }
    } else if (state.mountedContainer && !state.mountedContainer.isConnected) {
      state.mountedContainer = null;
      state.mountedShell = null;
      heightResizeObserver?.disconnect();
    }
  }

  // Listen to SSE snapshots from logs-stream.js / userscript tap
  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || msg.source !== "ro-vault-log-stream") return;
    if (msg.type === "snapshot" && msg.snapshot && typeof msg.snapshot === "object") {
      const incomingId = msg.characterId ?? msg.snapshot.character?.id ?? null;
      const charChanged = state.charId && incomingId != null && String(state.charId) !== String(incomingId);
      const prevMap = state.snapshot?.mapId || "";
      if (incomingId != null) state.charId = String(incomingId);
      ingestHeldItems(msg, msg.snapshot);
      state.snapshot = msg.snapshot;
      if (charChanged) {
        state.cartPutPicked = {};
        state.cartTakePicked = {};
        state.sellPicked = {};
        state.buyingOpenPicked = {};
        state.sellMarketCache = {};
      }
      if (state.mountedShell?.isConnected) {
        if (prevMap !== (msg.snapshot.mapId || "") || charChanged) {
          if (state.mode === "browse") void fetchTownStalls(true);
          else if (state.mode === "buying") void fetchTownBuyingShops(true);
        }
        // Never rebuild DOM while user is typing in any input inside our shell (protects Chinese IME)
        const activeEl = document.activeElement;
        if (activeEl && state.mountedShell.contains(activeEl) && /^(INPUT|TEXTAREA|SELECT)$/i.test(activeEl.tagName)) {
          return;
        }
        renderShell();
      }
    }
  });

  window.addEventListener("resize", () => syncShellMaxHeight(state.mountedShell));
  window.addEventListener("pagehide", () => {
    for (const u of state.iconUrlCache.values()) { if (u) { try { URL.revokeObjectURL(u); } catch {} } }
    state.iconUrlCache.clear();
    for (const u of state.detailArtUrlCache.values()) { if (u) { try { URL.revokeObjectURL(u); } catch {} } }
    state.detailArtUrlCache.clear();
  });

  try {
    window.postMessage({ source: "ro-vault-ctx-req", type: "sync" }, window.location.origin);
  } catch {}

  if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.pq_cat_meta_v1) {
        state.catalogs = null;
        void ensureCatalogs();
      }
    });
  }

  state.observer = new MutationObserver((mutations) => {
    if (state.enhancing) return;
    let relevant = false;
    for (const m of mutations) {
      const t = m.target?.nodeType === 1 ? m.target : m.target?.parentElement;
      if (t?.closest?.("[data-pq-vending-shell]")) continue;
      relevant = true;
      break;
    }
    if (!relevant) return;
    mountIfPresentSync();
  });

  state.observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true,
  });

  void ensureCatalogs();
  void loadLocalIconPack().then(() => hydratePendingIcons());
  mountIfPresentSync();
})(typeof globalThis !== "undefined" ? globalThis : this);

    })(sandboxRoot, undefined, chromeShim);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootEnhancer, { once: true });
  } else {
    bootEnhancer();
  }
})();
