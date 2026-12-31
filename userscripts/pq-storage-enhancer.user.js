// ==UserScript==
// @name         PQ 卡普拉倉庫與好友寄送增強器
// @namespace    https://github.com/mark09012003/ro-idle-mvp-config-generator
// @version      1.44.84
// @description  全面重製 playpq.com 個人卡普拉倉庫與好友寄送介面：同名裝備分組折疊、強大搜尋／分類／篩選／排序、雙欄快捷存取與即時負重格數計算、自動縮減至可拿上限、安全倉庫賣出模式，並整合工具級一鍵收信進倉與跨背包＋倉庫自動分批寄信。
// @author       Mark Jheng
// @match        https://playpq.com/*
// @run-at       document-start
// @grant        none
// @noframes
// @downloadURL  https://raw.githubusercontent.com/mark09012003/ro-idle-mvp-config-generator/main/userscripts/pq-storage-enhancer.user.js
// @updateURL    https://raw.githubusercontent.com/mark09012003/ro-idle-mvp-config-generator/main/userscripts/pq-storage-enhancer.user.js
// ==/UserScript==

(function () {
  "use strict";

  if (window.__pqTmStorageEnhancerLoaded) return;
  window.__pqTmStorageEnhancerLoaded = true;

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
      style.textContent = "/* PQ小助手：卡普拉倉庫與好友寄送頁面強化樣式（貼近遊戲原生 XP / UI2 質感與色票，無視覺跳脫） */\n\n.pq-st-native-hidden {\n  display: none !important;\n}\n\nbody.pq-st-dragging,\nbody.pq-st-dragging * {\n  user-select: none !important;\n  -webkit-user-select: none !important;\n  cursor: ns-resize !important;\n}\n\n.pq-st-shell {\n  --pq-st-bg: var(--face, #ece9d8);\n  --pq-st-bg2: var(--face-2, #f5f3ea);\n  --pq-st-inset: var(--sunken-bg, rgba(128, 128, 128, 0.08));\n  --pq-st-border: var(--edge-mid, #aca899);\n  --pq-st-border-soft: rgba(128, 128, 128, 0.28);\n  --pq-st-text: var(--text, #1b1b1b);\n  --pq-st-dim: var(--text-dim, #575757);\n  --pq-st-accent: var(--accent, #2b5b9e);\n  --pq-st-accent-bg: color-mix(in srgb, var(--accent, #2b5b9e) 12%, transparent);\n  --pq-st-accent-bd: color-mix(in srgb, var(--accent, #2b5b9e) 48%, var(--edge-mid, #aca899));\n  --pq-st-tab-on: var(--tab-on, #d4d0c8);\n  --pq-st-ok: #1f6f43;\n  --pq-st-ok-bg: rgba(31, 111, 67, 0.1);\n  --pq-st-ok-bd: rgba(31, 111, 67, 0.42);\n  --pq-st-warn: #8a5300;\n  --pq-st-warn-bg: rgba(184, 134, 11, 0.12);\n  --pq-st-warn-bd: rgba(184, 134, 11, 0.45);\n  --pq-st-danger: var(--danger, #a61d1d);\n  --pq-st-danger-bg: rgba(185, 28, 28, 0.1);\n  --pq-st-danger-bd: rgba(185, 28, 28, 0.42);\n  --pq-st-card: #5b3b8c;\n  --pq-st-card-bg: rgba(91, 59, 140, 0.1);\n  --pq-st-card-bd: rgba(91, 59, 140, 0.36);\n  --pq-st-hover: color-mix(in srgb, var(--accent, #2b5b9e) 8%, var(--face-2, #f5f3ea));\n  --pq-st-picked: color-mix(in srgb, var(--accent, #2b5b9e) 16%, var(--face, #ece9d8));\n\n  width: 100%;\n  max-width: 100%;\n  min-width: 0;\n  display: flex;\n  flex-direction: column;\n  gap: 5px;\n  height: var(--pq-st-max-h, calc(100dvh - 88px));\n  max-height: var(--pq-st-max-h, calc(100dvh - 88px));\n  min-height: 320px;\n  overflow: hidden;\n  color: var(--pq-st-text);\n  font-size: 12px;\n  line-height: 1.38;\n}\n\n.pq-st-shell.is-mail-mode {\n  height: var(--pq-st-max-h, calc(100dvh - 88px));\n  max-height: var(--pq-st-max-h, calc(100dvh - 88px));\n  min-height: 360px;\n  overflow: hidden;\n}\n\n.pq-st-shell.is-native-mode {\n  height: auto;\n  max-height: none;\n  min-height: 0;\n  overflow: visible;\n}\n\n.pq-st-shell > .pq-st-header,\n.pq-st-shell > .pq-st-zeny-bar,\n.pq-st-shell > .pq-st-filter-card,\n.pq-st-shell > .pq-st-status,\n.pq-st-shell > .pq-st-mobile-switch,\n.pq-st-shell > .pq-st-util-strip,\n.pq-st-shell > .pq-st-restore-bar {\n  flex: 0 0 auto;\n}\n\nhtml.night .pq-st-shell {\n  --pq-st-bg: var(--face, #1e222b);\n  --pq-st-bg2: var(--face-2, #252a35);\n  --pq-st-inset: rgba(8, 11, 18, 0.42);\n  --pq-st-border: var(--edge-mid, #444d63);\n  --pq-st-border-soft: rgba(148, 163, 184, 0.2);\n  --pq-st-text: var(--text, #dde2ec);\n  --pq-st-dim: var(--text-dim, #98a0b3);\n  --pq-st-accent: var(--accent, #8ab4f8);\n  --pq-st-tab-on: var(--tab-on, #313847);\n  --pq-st-ok: #5ec28f;\n  --pq-st-ok-bg: rgba(94, 194, 143, 0.12);\n  --pq-st-ok-bd: rgba(94, 194, 143, 0.38);\n  --pq-st-warn: #e2b053;\n  --pq-st-warn-bg: rgba(226, 176, 83, 0.12);\n  --pq-st-warn-bd: rgba(226, 176, 83, 0.38);\n  --pq-st-danger: var(--danger, #e57373);\n  --pq-st-danger-bg: rgba(229, 115, 115, 0.13);\n  --pq-st-danger-bd: rgba(229, 115, 115, 0.42);\n  --pq-st-card: #c4a7f5;\n  --pq-st-card-bg: rgba(196, 167, 245, 0.12);\n  --pq-st-card-bd: rgba(196, 167, 245, 0.36);\n  --pq-st-hover: rgba(255, 255, 255, 0.05);\n  --pq-st-picked: rgba(138, 180, 248, 0.16);\n}\n\n.pq-st-shell,\n.pq-st-shell * {\n  box-sizing: border-box;\n}\n\n/* Header & Meters */\n.pq-st-header,\n.pq-st-restore-bar {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 5px 8px;\n  padding: 5px 8px;\n  border: 1px solid var(--pq-st-border);\n  border-radius: 3px;\n  background: var(--pq-st-bg);\n}\n\n.pq-st-head-l,\n.pq-st-head-r,\n.pq-st-meters {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 5px;\n}\n\n.pq-st-title {\n  font-size: 12.5px;\n  font-weight: 700;\n}\n\n.pq-st-pill-badge {\n  display: inline-flex;\n  align-items: center;\n  padding: 1px 6px;\n  height: 19px;\n  border-radius: 3px;\n  border: 1px solid var(--pq-st-border);\n  background: var(--pq-st-bg2);\n  color: var(--pq-st-dim);\n  font-size: 11px;\n  font-weight: 600;\n  font-variant-numeric: tabular-nums;\n  white-space: nowrap;\n}\n\n.pq-st-pill-badge.is-ok {\n  border-color: var(--pq-st-ok-bd);\n  background: var(--pq-st-ok-bg);\n  color: var(--pq-st-ok);\n}\n\n.pq-st-pill-badge.is-danger {\n  border-color: var(--pq-st-danger-bd);\n  background: var(--pq-st-danger-bg);\n  color: var(--pq-st-danger);\n}\n\n.pq-st-meter {\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n  min-width: 140px;\n}\n\n.pq-st-meter-lbl {\n  font-size: 10.5px;\n  color: var(--pq-st-dim);\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-st-bar {\n  width: 100%;\n  height: 5px;\n  border-radius: 2px;\n  background: var(--pq-st-inset);\n  border: 1px solid var(--pq-st-border);\n  overflow: hidden;\n}\n\n.pq-st-bar-fill {\n  height: 100%;\n  background: var(--pq-st-accent);\n  transition: width 120ms ease;\n}\n\n.pq-st-bar-fill.is-warn {\n  background: var(--pq-st-warn);\n}\n\n.pq-st-bar-fill.is-danger {\n  background: var(--pq-st-danger);\n}\n\n/* Mode Tabs (inline inside top header bar) */\n.pq-st-mode-tabs {\n  display: inline-flex;\n  gap: 3px;\n  flex-wrap: wrap;\n}\n\n.pq-st-mode-tab {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  height: 22px;\n  padding: 0 8px;\n  border-radius: 2px;\n  border: 1px solid var(--pq-st-border);\n  background: var(--pq-st-bg2);\n  color: var(--pq-st-text);\n  font-family: inherit;\n  font-size: 11.5px;\n  font-weight: 600;\n  cursor: pointer;\n}\n\n.pq-st-mode-tab:hover {\n  background: var(--pq-st-hover);\n}\n\n.pq-st-mode-tab.is-active {\n  background: var(--pq-st-tab-on);\n  border-color: var(--pq-st-accent-bd);\n  font-weight: 700;\n}\n\n.pq-st-tab-badge {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  min-width: 16px;\n  height: 16px;\n  padding: 0 4px;\n  border-radius: 2px;\n  background: var(--pq-st-danger);\n  color: #ffffff;\n  font-size: 10px;\n  font-weight: 700;\n}\n\n/* Status Banner */\n.pq-st-status {\n  padding: 4px 8px;\n  border-radius: 3px;\n  border: 1px solid var(--pq-st-border);\n  font-size: 11.5px;\n  font-weight: 600;\n}\n\n.pq-st-status.is-ok {\n  border-color: var(--pq-st-ok-bd);\n  background: var(--pq-st-ok-bg);\n  color: var(--pq-st-ok);\n}\n\n.pq-st-status.is-error {\n  border-color: var(--pq-st-danger-bd);\n  background: var(--pq-st-danger-bg);\n  color: var(--pq-st-danger);\n}\n\n/* Zeny Bar */\n.pq-st-zeny-bar {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 5px 8px;\n  padding: 5px 8px;\n  border: 1px solid var(--pq-st-border);\n  border-radius: 3px;\n  background: var(--pq-st-bg);\n}\n\n.pq-st-zeny-info {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 4px;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-st-zeny-lbl,\n.pq-st-zeny-sep {\n  color: var(--pq-st-dim);\n  font-size: 11.5px;\n}\n\n.pq-st-zeny-ctrls {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 4px;\n}\n\n.pq-st-zeny-in {\n  width: 116px;\n  font-variant-numeric: tabular-nums;\n}\n\n/* Inputs & Buttons (native flat game feel) */\n.pq-st-in {\n  height: 24px;\n  padding: 1px 6px;\n  border-radius: 2px;\n  border: 1px solid var(--pq-st-border);\n  background: var(--pq-st-bg2);\n  color: var(--pq-st-text);\n  font-family: inherit;\n  font-size: 11.5px;\n  min-width: 0;\n}\n\n.pq-st-in:focus {\n  outline: 1px solid var(--pq-st-accent);\n  outline-offset: -1px;\n}\n\n.pq-st-sel {\n  cursor: pointer;\n}\n\n.pq-st-btn {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 4px;\n  height: 24px;\n  padding: 0 9px;\n  border-radius: 3px;\n  border: 1px solid var(--pq-st-border);\n  background: var(--pq-st-bg2);\n  color: var(--pq-st-text);\n  font-family: inherit;\n  font-size: 11.5px;\n  font-weight: 600;\n  cursor: pointer;\n  white-space: nowrap;\n}\n\n.pq-st-btn:hover:not(:disabled) {\n  background: var(--pq-st-hover);\n  border-color: var(--pq-st-accent-bd);\n}\n\n.pq-st-btn.is-primary {\n  border-color: var(--pq-st-accent-bd);\n  background: var(--pq-st-accent-bg);\n  color: var(--pq-st-accent);\n  font-weight: 700;\n}\n\n.pq-st-btn.is-primary:hover:not(:disabled) {\n  background: color-mix(in srgb, var(--pq-st-accent) 22%, var(--pq-st-bg2));\n}\n\n.pq-st-btn.is-danger {\n  border-color: var(--pq-st-danger-bd);\n  background: var(--pq-st-danger-bg);\n  color: var(--pq-st-danger);\n  font-weight: 700;\n}\n\n.pq-st-btn.is-danger:hover:not(:disabled) {\n  background: color-mix(in srgb, var(--pq-st-danger) 20%, var(--pq-st-bg2));\n}\n\n.pq-st-btn.is-warn-on {\n  border-color: var(--pq-st-warn-bd);\n  background: var(--pq-st-warn-bg);\n  color: var(--pq-st-warn);\n}\n\n.pq-st-btn:disabled,\n.pq-st-btn.is-primary:disabled,\n.pq-st-btn.is-danger:disabled,\n.pq-st-mini-pill:disabled,\n.pq-st-quick-move:disabled {\n  border-color: var(--pq-st-border-soft);\n  background: transparent;\n  color: var(--pq-st-dim);\n  opacity: 0.55;\n  cursor: not-allowed;\n}\n\n.pq-st-mini-pill,\n.pq-st-chip {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  height: 21px;\n  padding: 0 6px;\n  border-radius: 2px;\n  border: 1px solid var(--pq-st-border);\n  background: var(--pq-st-bg2);\n  color: var(--pq-st-text);\n  font-family: inherit;\n  font-size: 11px;\n  font-weight: 500;\n  cursor: pointer;\n  white-space: nowrap;\n}\n\n.pq-st-mini-pill:hover:not(:disabled),\n.pq-st-chip:hover:not(:disabled) {\n  border-color: var(--pq-st-accent-bd);\n  background: var(--pq-st-hover);\n}\n\n.pq-st-mini-pill.is-active,\n.pq-st-chip.is-active {\n  border-color: var(--pq-st-accent-bd);\n  background: var(--pq-st-tab-on);\n  color: var(--pq-st-text);\n  font-weight: 700;\n}\n\n.pq-st-mini-pill.is-danger,\n.pq-st-mini-pill.is-danger-on {\n  border-color: var(--pq-st-danger-bd);\n  background: var(--pq-st-danger-bg);\n  color: var(--pq-st-danger);\n  font-weight: 700;\n}\n\n/* Filter Card */\n.pq-st-filter-card {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr);\n  gap: 5px;\n  min-width: 0;\n  max-width: 100%;\n  padding: 6px 8px;\n  border: 1px solid var(--pq-st-border);\n  border-radius: 3px;\n  background: var(--pq-st-bg);\n}\n\n.pq-st-filter-top {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 5px;\n  min-width: 0;\n  max-width: 100%;\n}\n\n.pq-st-search-group {\n  flex: 1 1 240px;\n  min-width: 180px;\n  display: flex;\n  align-items: center;\n  gap: 4px;\n}\n\n.pq-st-search-wrap {\n  position: relative;\n  flex: 1 1 auto;\n  min-width: 0;\n  display: flex;\n}\n\n.pq-st-search {\n  width: 100%;\n  padding-right: 22px;\n}\n\n.pq-st-search-clr {\n  position: absolute;\n  right: 3px;\n  top: 50%;\n  transform: translateY(-50%);\n  border: 0;\n  background: transparent;\n  color: var(--pq-st-dim);\n  cursor: pointer;\n  font-size: 11px;\n  padding: 2px 4px;\n}\n\n.pq-st-search-clr[hidden] {\n  display: none;\n}\n\n.pq-st-quick-filters,\n.pq-st-cats {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 3px;\n  min-width: 0;\n  max-width: 100%;\n}\n\n/* Dual Pane */\n.pq-st-mobile-switch {\n  display: none;\n  grid-template-columns: 1fr 1fr;\n  gap: 4px;\n}\n\n.pq-st-mob-btn {\n  padding: 4px 6px;\n  border-radius: 3px;\n  border: 1px solid var(--pq-st-border);\n  background: var(--pq-st-bg2);\n  color: var(--pq-st-text);\n  font-family: inherit;\n  font-size: 11.5px;\n  font-weight: 600;\n  cursor: pointer;\n}\n\n.pq-st-mob-btn.is-active {\n  border-color: var(--pq-st-accent-bd);\n  background: var(--pq-st-tab-on);\n  font-weight: 700;\n}\n\n.pq-st-dual {\n  flex: 1 1 0;\n  min-height: 140px;\n  display: grid;\n  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);\n  gap: 6px;\n  align-items: stretch;\n  overflow: hidden;\n}\n\n.pq-st-pane,\n.pq-st-mail-card {\n  display: flex;\n  flex-direction: column;\n  min-width: 0;\n  min-height: 0;\n  border: 1px solid var(--pq-st-border);\n  border-radius: 3px;\n  background: var(--pq-st-bg);\n  overflow: hidden;\n}\n\n.pq-st-pane {\n  height: 100%;\n  max-height: 100%;\n}\n\n.pq-st-pane-head,\n.pq-st-pane-foot,\n.pq-st-sell-banner {\n  flex: 0 0 auto;\n}\n\n.pq-st-pane.is-sell-mode {\n  border-color: var(--pq-st-danger-bd);\n}\n\n.pq-st-pane-head {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 4px 6px;\n  padding: 5px 8px;\n  border-bottom: 1px solid var(--pq-st-border);\n  background: var(--pq-st-bg2);\n}\n\n.pq-st-pane-title {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  min-width: 0;\n}\n\n.pq-st-count {\n  font-size: 11px;\n  color: var(--pq-st-dim);\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-st-pane-tools {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 3px;\n}\n\n.pq-st-sell-banner {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 4px 8px;\n  padding: 4px 8px;\n  background: var(--pq-st-danger-bg);\n  color: var(--pq-st-danger);\n  border-bottom: 1px solid var(--pq-st-danger-bd);\n  font-size: 11px;\n  font-weight: 600;\n}\n\n.pq-st-sell-hide-toggle {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  cursor: pointer;\n  white-space: nowrap;\n  color: var(--pq-st-text);\n  font-weight: 600;\n}\n\n.pq-st-sell-hide-toggle input {\n  margin: 0;\n}\n\n/* Item List (fills remaining pane height, scrolls internally so footers stay pinned!) */\n.pq-st-list {\n  flex: 1 1 0;\n  min-height: 0;\n  display: block;\n  padding: 4px;\n  overflow-y: auto;\n  background: var(--pq-st-inset);\n}\n\n.pq-st-list > * + * {\n  margin-top: 2px;\n}\n\n.pq-st-mail-picker-list {\n  flex: 1 1 0;\n  min-height: 90px;\n  margin: 0 8px;\n  border: 1px solid var(--pq-st-border);\n  border-radius: 2px;\n}\n\n.pq-st-empty {\n  padding: 18px 10px;\n  text-align: center;\n  color: var(--pq-st-dim);\n  font-size: 11.5px;\n}\n\n/* Group */\n.pq-st-group {\n  border: 1px solid var(--pq-st-border-soft);\n  border-radius: 2px;\n  background: var(--pq-st-bg);\n}\n\n.pq-st-group.is-pinned {\n  border-left: 2px solid var(--pq-st-warn);\n}\n\n.pq-st-group-head {\n  display: flex;\n  align-items: center;\n  gap: 5px;\n  padding: 3px 6px;\n  background: var(--pq-st-bg2);\n}\n\n.pq-st-group-toggle {\n  flex: 1 1 auto;\n  min-width: 0;\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 4px;\n  border: 0;\n  background: transparent;\n  color: var(--pq-st-text);\n  font-family: inherit;\n  font-size: 11.5px;\n  font-weight: 700;\n  text-align: left;\n  cursor: pointer;\n  padding: 1px 0;\n}\n\n.pq-st-chev {\n  color: var(--pq-st-dim);\n  width: 11px;\n  text-align: center;\n  flex-shrink: 0;\n}\n\n.pq-st-group-name {\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.pq-st-group-body {\n  display: block;\n  padding: 2px;\n  border-top: 1px solid var(--pq-st-border-soft);\n  background: var(--pq-st-inset);\n}\n\n.pq-st-group-body > * + * {\n  margin-top: 1px;\n}\n\n/* Item Row */\n.pq-st-row {\n  display: grid;\n  grid-template-columns: auto minmax(0, 1fr) auto;\n  align-items: center;\n  gap: 4px 6px;\n  padding: 3px 6px;\n  border-radius: 2px;\n  border: 1px solid transparent;\n  background: var(--pq-st-bg);\n}\n\n.pq-st-row:hover {\n  border-color: var(--pq-st-border-soft);\n  background: var(--pq-st-hover);\n}\n\n.pq-st-row.is-picked {\n  border-color: var(--pq-st-accent-bd);\n  background: var(--pq-st-picked);\n}\n\n.pq-st-row.is-pinned {\n  border-left: 2px solid var(--pq-st-warn);\n}\n\n.pq-st-row.is-muted {\n  opacity: 0.6;\n}\n\n.pq-st-cb {\n  margin: 0;\n  cursor: pointer;\n  flex-shrink: 0;\n}\n\n.pq-st-ico {\n  width: 18px;\n  height: 18px;\n  flex-shrink: 0;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n}\n\n.pq-st-ico img {\n  width: 18px;\n  height: 18px;\n  object-fit: contain;\n  image-rendering: pixelated;\n}\n\n.pq-st-ico.is-placeholder {\n  width: 6px;\n  height: 6px;\n  border-radius: 50%;\n  background: var(--pq-st-border);\n  opacity: 0.45;\n}\n\n.pq-st-row-main {\n  min-width: 0;\n  display: flex;\n  flex-direction: column;\n  gap: 1px;\n  cursor: pointer;\n}\n\n.pq-st-row-top {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 4px;\n  min-width: 0;\n}\n\n.pq-st-guard-name {\n  display: inline-grid;\n  grid-template-columns: 13px 14px minmax(0, 1fr);\n  min-width: 0;\n  align-items: start;\n}\n\n.pq-st-guard-name > span:nth-child(-n+2) {\n  color: #efbd50;\n  font-size: 11px;\n  text-align: center;\n}\n\n.pq-st-row-name {\n  font-weight: 500;\n  font-size: 11.5px;\n  min-width: 0;\n  word-break: break-word;\n}\n\n.pq-st-row-sub {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 4px;\n  font-size: 10.5px;\n}\n\n.pq-st-card-chip {\n  padding: 0 4px;\n  border-radius: 2px;\n  border: 1px solid var(--pq-st-card-bd);\n  background: var(--pq-st-card-bg);\n  color: var(--pq-st-card);\n  font-weight: 600;\n}\n\n.pq-st-sell-gain {\n  color: var(--pq-st-ok);\n  font-weight: 600;\n}\n\n.pq-st-sell-block {\n  color: var(--pq-st-danger);\n}\n\n.pq-st-tag {\n  display: inline-flex;\n  align-items: center;\n  height: 15px;\n  padding: 0 4px;\n  border-radius: 2px;\n  font-size: 10px;\n  font-weight: 600;\n  line-height: 1;\n  border: 1px solid var(--pq-st-border);\n  background: var(--pq-st-bg2);\n  color: var(--pq-st-dim);\n}\n\n.pq-st-tag.is-accent {\n  border-color: var(--pq-st-accent-bd);\n  background: var(--pq-st-accent-bg);\n  color: var(--pq-st-accent);\n}\n\n.pq-st-tag.is-ok {\n  border-color: var(--pq-st-ok-bd);\n  background: var(--pq-st-ok-bg);\n  color: var(--pq-st-ok);\n}\n\n.pq-st-tag.is-warn {\n  border-color: var(--pq-st-warn-bd);\n  background: var(--pq-st-warn-bg);\n  color: var(--pq-st-warn);\n}\n\n.pq-st-tag.is-danger {\n  border-color: var(--pq-st-danger-bd);\n  background: var(--pq-st-danger-bg);\n  color: var(--pq-st-danger);\n}\n\n.pq-st-tag.is-card {\n  border-color: var(--pq-st-card-bd);\n  background: var(--pq-st-card-bg);\n  color: var(--pq-st-card);\n}\n\n.pq-st-row-right {\n  display: flex;\n  align-items: center;\n  gap: 5px;\n  flex-shrink: 0;\n}\n\n.pq-st-qty-meta {\n  display: flex;\n  flex-direction: column;\n  align-items: flex-end;\n  line-height: 1.2;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-st-qty {\n  font-weight: 600;\n  font-size: 11.5px;\n  color: var(--pq-st-text);\n  white-space: nowrap;\n}\n\n.pq-st-inline-qty > .pq-st-qty-meta {\n  margin-right: 2px;\n  white-space: nowrap;\n}\n\n.pq-st-row[data-pq-sel-list=\"storage\"] .pq-st-quick-move {\n  min-width: 40px;\n}\n\n.pq-st-inline-qty > .pq-st-num-in {\n  box-sizing: border-box;\n  width: 48px;\n  appearance: textfield;\n}\n\n.pq-st-inline-qty > .pq-st-num-in::-webkit-inner-spin-button {\n  appearance: none;\n  margin: 0;\n}\n\n.pq-st-wt {\n  font-size: 10px;\n  color: var(--pq-st-dim);\n}\n\n.pq-st-row-acts {\n  display: flex;\n  align-items: center;\n  gap: 3px;\n}\n\n.pq-st-icon-btn {\n  width: 20px;\n  height: 20px;\n  padding: 0;\n  border-radius: 2px;\n  border: 1px solid var(--pq-st-border);\n  background: var(--pq-st-bg2);\n  color: var(--pq-st-dim);\n  font-size: 11px;\n  cursor: pointer;\n}\n\n.pq-st-icon-btn:hover:not(:disabled) {\n  border-color: var(--pq-st-accent-bd);\n  color: var(--pq-st-text);\n}\n\n.pq-st-icon-btn:disabled {\n  opacity: 0.4;\n  cursor: not-allowed;\n}\n\n.pq-st-pin-btn.is-pinned {\n  border-color: var(--pq-st-warn-bd);\n  background: var(--pq-st-warn-bg);\n  color: var(--pq-st-warn);\n  font-weight: 700;\n}\n\n.pq-st-quick-move,\n.pq-st-qty-all-btn {\n  height: 20px;\n  padding: 0 5px;\n  border-radius: 2px;\n  border: 1px solid var(--pq-st-border);\n  background: var(--pq-st-bg2);\n  color: var(--pq-st-text);\n  font-family: inherit;\n  font-size: 10.5px;\n  font-weight: 600;\n  cursor: pointer;\n  white-space: nowrap;\n}\n\n.pq-st-quick-move:hover:not(:disabled),\n.pq-st-qty-all-btn:hover:not(:disabled) {\n  border-color: var(--pq-st-accent-bd);\n  background: var(--pq-st-accent-bg);\n  color: var(--pq-st-accent);\n}\n\n.pq-st-qty-all-btn.is-active {\n  border-color: var(--pq-st-accent-bd);\n  background: var(--pq-st-tab-on);\n  color: var(--pq-st-text);\n}\n\n.pq-st-qty-all-btn:disabled {\n  opacity: 0.55;\n  cursor: not-allowed;\n}\n\n/* Inline Qty Input (same line on the right, zero row-height jump) */\n.pq-st-inline-qty {\n  display: inline-flex;\n  align-items: center;\n  gap: 3px;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-st-num-in {\n  width: 54px;\n  height: 20px;\n  padding: 0 4px;\n  border-radius: 2px;\n  border: 1px solid var(--pq-st-border);\n  background: var(--pq-st-bg2);\n  color: var(--pq-st-text);\n  font-family: inherit;\n  font-size: 11px;\n  text-align: right;\n  font-variant-numeric: tabular-nums;\n}\n\n/* Sticky Pane Footer */\n.pq-st-pane-foot {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 6px;\n  padding: 5px 8px;\n  border-top: 1px solid var(--pq-st-border);\n  background: var(--pq-st-bg2);\n}\n\n.pq-st-foot-meta {\n  font-size: 11px;\n  color: var(--pq-st-dim);\n  flex: 1 1 150px;\n}\n\n.pq-st-foot-meta.is-danger {\n  color: var(--pq-st-danger);\n  font-weight: 700;\n}\n\n.pq-st-foot-acts {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 4px;\n}\n\n/* Utility Strips (Ore / Buyback / Sent) */\n.pq-st-util-strip {\n  display: grid;\n  gap: 4px;\n  padding: 6px 8px;\n  border: 1px solid var(--pq-st-border);\n  border-radius: 3px;\n  background: var(--pq-st-bg);\n}\n\n.pq-st-util-title {\n  font-weight: 700;\n  font-size: 11.5px;\n  cursor: pointer;\n}\n\n.pq-st-ore-row {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: flex-start;\n  gap: 6px;\n  padding-top: 4px;\n  border-top: 1px dashed var(--pq-st-border-soft);\n  font-size: 11.5px;\n}\n\n.pq-st-ore-row > span:first-child {\n  margin-right: auto;\n}\n\n/* Mail Cards (fixed height: compact collapsible inbox + flex-filling batch sender!) */\n.pq-st-mail-card {\n  gap: 5px;\n  padding-bottom: 0;\n}\n\n.pq-st-mail-inbox-card {\n  flex: 0 0 auto;\n}\n\n.pq-st-mail-send-card {\n  flex: 1 1 0;\n  min-height: 180px;\n  overflow: hidden;\n}\n\n.pq-st-mail-send-card > .pq-st-pane-head,\n.pq-st-mail-send-card > .pq-st-mail-form,\n.pq-st-mail-send-card > .pq-st-recents,\n.pq-st-mail-send-card > .pq-st-mail-filter-box,\n.pq-st-mail-send-card > .pq-st-pane-foot {\n  flex: 0 0 auto;\n}\n\n.pq-st-inbox-tog {\n  border: 0;\n  background: transparent;\n  padding: 0;\n  color: var(--pq-st-text);\n  font-family: inherit;\n  font-size: 12px;\n  font-weight: 700;\n  cursor: pointer;\n}\n\n.pq-st-to-combo {\n  display: flex;\n  gap: 4px;\n  min-width: 0;\n}\n\n.pq-st-to-combo > input {\n  flex: 1 1 auto;\n}\n\n.pq-st-friend-sel {\n  flex: 0 0 auto;\n  max-width: 150px;\n}\n\n.pq-st-online-dot {\n  display: inline-block;\n  width: 6px;\n  height: 6px;\n  border-radius: 50%;\n  background: var(--pq-st-ok);\n  margin-right: 4px;\n  flex-shrink: 0;\n}\n\n.pq-st-check-inline {\n  display: inline-flex;\n  align-items: center;\n  gap: 5px;\n  padding: 0 8px 4px;\n  font-size: 11.5px;\n  cursor: pointer;\n}\n\n.pq-st-mail-list {\n  display: block;\n  max-height: 136px;\n  overflow-y: auto;\n  padding: 0 8px 6px;\n}\n\n.pq-st-mail-list > * + * {\n  margin-top: 4px;\n}\n\n.pq-st-shell.is-mail-mode > .pq-st-util-strip {\n  max-height: 115px;\n  overflow-y: auto;\n}\n\n.pq-st-mail-row {\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n  padding: 6px 8px;\n  border-radius: 2px;\n  border: 1px solid var(--pq-st-border-soft);\n  background: var(--pq-st-bg2);\n}\n\n.pq-st-mail-row-top {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 5px;\n}\n\n.pq-st-mail-meta {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 6px;\n}\n\n.pq-st-mail-note {\n  color: var(--pq-st-accent);\n  font-size: 11.5px;\n}\n\n.pq-st-mail-items {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 4px;\n}\n\n.pq-st-mail-chip {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  padding: 1px 5px;\n  border-radius: 2px;\n  border: 1px solid var(--pq-st-border-soft);\n  background: var(--pq-st-bg);\n  font-size: 11px;\n}\n\n.pq-st-partial-box {\n  display: grid;\n  gap: 4px;\n  padding-top: 5px;\n  border-top: 1px dashed var(--pq-st-border-soft);\n}\n\n.pq-st-partial-row {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  font-size: 11.5px;\n}\n\n.pq-st-partial-row > span:first-child {\n  flex: 1 1 auto;\n}\n\n.pq-st-mail-form {\n  display: grid;\n  grid-template-columns: repeat(2, minmax(0, 1fr));\n  gap: 6px;\n  padding: 0 8px;\n}\n\n.pq-st-field {\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n  font-size: 11px;\n  color: var(--pq-st-dim);\n}\n\n.pq-st-recents {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 4px;\n  min-width: 0;\n  max-width: 100%;\n  padding: 0 8px;\n}\n\n.pq-st-mail-filter-box {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr);\n  gap: 5px;\n  min-width: 0;\n  max-width: 100%;\n  padding: 0 8px;\n}\n\n.pq-st-mail-filters {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 4px;\n  min-width: 0;\n  max-width: 100%;\n}\n\n.pq-st-mail-cat-bar {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 4px 6px;\n  min-width: 0;\n  max-width: 100%;\n}\n\n/* Modals */\n.pq-st-modal-bd {\n  position: fixed;\n  inset: 0;\n  z-index: 99990;\n  background: rgba(0, 0, 0, 0.45);\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  padding: 12px;\n}\n\n.pq-st-modal {\n  width: min(420px, 100%);\n  max-height: 85vh;\n  overflow-y: auto;\n  display: grid;\n  gap: 7px;\n  padding: 8px 10px;\n  border-radius: 3px;\n  border: 1px solid var(--pq-st-border);\n  background: var(--pq-st-bg);\n  color: var(--pq-st-text);\n  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.28);\n}\n\n.pq-st-modal-hd {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  padding-bottom: 5px;\n  border-bottom: 1px solid var(--pq-st-border);\n}\n\n.pq-st-detail-art {\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  padding: 6px 8px;\n  border-radius: 3px;\n  border: 1px solid var(--pq-st-border-soft);\n  background: var(--pq-st-bg2);\n}\n\n.pq-st-detail-art[hidden] {\n  display: none !important;\n}\n\n.pq-st-detail-art img {\n  display: block;\n  max-height: 112px;\n  max-width: 100%;\n  width: auto;\n  height: auto;\n  object-fit: contain;\n}\n\n.pq-st-detail-art.is-card img {\n  max-height: 192px;\n  border-radius: 3px;\n}\n\n.pq-st-spec-grid {\n  display: grid;\n  grid-template-columns: repeat(2, minmax(0, 1fr));\n  gap: 4px;\n}\n\n.pq-st-spec-cell {\n  display: flex;\n  justify-content: space-between;\n  gap: 6px;\n  padding: 3px 6px;\n  border-radius: 2px;\n  background: var(--pq-st-bg2);\n  border: 1px solid var(--pq-st-border-soft);\n  font-size: 11px;\n}\n\n.pq-st-spec-cell span {\n  color: var(--pq-st-dim);\n  flex: 0 0 auto;\n}\n\n.pq-st-spec-cell.is-full {\n  grid-column: 1 / -1;\n  flex-direction: column;\n  gap: 2px;\n}\n\n.pq-st-spec-cell.is-full b {\n  word-break: break-word;\n  line-height: 1.42;\n  font-weight: 600;\n}\n\n.pq-st-desc-box {\n  padding: 5px 7px;\n  border-radius: 2px;\n  border: 1px solid var(--pq-st-border-soft);\n  background: var(--pq-st-inset);\n  font-size: 11.5px;\n  white-space: pre-line;\n  word-break: break-word;\n}\n\n.pq-st-guard-rules {\n  display: grid;\n  gap: 4px;\n}\n\n.pq-st-confirm-list {\n  display: block;\n  max-height: 240px;\n  overflow-y: auto;\n  padding: 4px;\n  border-radius: 2px;\n  background: var(--pq-st-inset);\n  border: 1px solid var(--pq-st-border-soft);\n}\n\n.pq-st-confirm-list > * + * {\n  margin-top: 2px;\n}\n\n.pq-st-confirm-row {\n  display: flex;\n  justify-content: space-between;\n  gap: 8px;\n  font-size: 11.5px;\n}\n\n.pq-st-pin-results {\n  max-height: 170px;\n}\n\n.pq-st-pin-row {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 6px;\n  padding: 3px 5px;\n  border-radius: 2px;\n  background: var(--pq-st-bg);\n  border: 1px solid var(--pq-st-border-soft);\n}\n\n.pq-st-pin-left {\n  display: flex;\n  align-items: center;\n  gap: 5px;\n  min-width: 0;\n  flex: 1 1 auto;\n}\n\n.pq-st-pin-name {\n  font-size: 11.5px;\n  font-weight: 600;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.pq-st-modal-acts {\n  display: flex;\n  flex-wrap: wrap;\n  justify-content: flex-end;\n  gap: 5px;\n  padding-top: 4px;\n}\n\n@media (max-width: 780px), (max-height: 620px) {\n  .pq-st-shell,\n  .pq-st-shell.is-mail-mode,\n  .pq-st-shell.is-compact-scroll {\n    height: auto;\n    max-height: none;\n    min-height: 0;\n    max-width: 100%;\n    overflow-x: clip;\n    overflow-y: visible;\n    gap: 4px;\n  }\n\n  .pq-st-header,\n  .pq-st-zeny-bar,\n  .pq-st-filter-card {\n    padding: 4px 6px;\n  }\n\n  .pq-st-dual,\n  .pq-st-pane,\n  .pq-st-mail-send-card {\n    flex: none;\n    height: auto;\n    max-height: none;\n    min-height: 0;\n    min-width: 0;\n    max-width: 100%;\n    overflow-x: clip;\n    overflow-y: visible;\n  }\n\n  .pq-st-list,\n  .pq-st-mail-picker-list {\n    flex: none;\n    min-height: 170px;\n    max-height: clamp(200px, 50dvh, 400px);\n    overflow-y: auto;\n    -webkit-overflow-scrolling: touch;\n  }\n\n  .pq-st-cats,\n  .pq-st-quick-filters,\n  .pq-st-recents {\n    flex: 1 1 100%;\n    width: 100%;\n    min-width: 0;\n    max-width: 100%;\n    flex-wrap: nowrap;\n    overflow-x: auto;\n    overscroll-behavior-x: contain;\n    -webkit-overflow-scrolling: touch;\n    padding-bottom: 2px;\n  }\n\n  .pq-st-cats > *,\n  .pq-st-quick-filters > *,\n  .pq-st-recents > * {\n    flex: 0 0 auto;\n  }\n\n  .pq-st-pane-foot {\n    position: sticky;\n    bottom: 0;\n    z-index: 6;\n  }\n\n  .pq-st-modal {\n    max-height: 92dvh;\n    padding: 7px 9px;\n  }\n}\n\n@media (max-width: 780px) {\n  .pq-st-mobile-switch {\n    display: grid;\n  }\n  .pq-st-dual {\n    grid-template-columns: minmax(0, 1fr);\n  }\n  .pq-st-dual.is-mob-bag .pq-st-pane.is-storage {\n    display: none;\n  }\n  .pq-st-dual.is-mob-storage .pq-st-pane.is-bag {\n    display: none;\n  }\n  .pq-st-mail-form {\n    grid-template-columns: minmax(0, 1fr);\n  }\n  .pq-st-search-group {\n    flex: 1 1 100%;\n    min-width: 0;\n    width: 100%;\n  }\n  .pq-st-search-wrap {\n    flex: 1 1 auto;\n    min-width: 0;\n  }\n  .pq-st-mail-filters > select,\n  .pq-st-filter-top > select {\n    flex: 1 1 calc(50% - 4px);\n    min-width: 0;\n    max-width: 100%;\n  }\n  .pq-st-to-combo {\n    flex-wrap: wrap;\n  }\n  .pq-st-friend-sel {\n    max-width: 100%;\n  }\n}\n\n@media (max-width: 380px) {\n  .pq-st-row:has(.pq-st-inline-qty) .pq-st-row-right {\n    grid-column: 2 / -1;\n    justify-content: flex-end;\n  }\n}";
      (document.head || document.documentElement).appendChild(style);
    }

    const IDB_CACHE_NAME = "pq-tm-storage-cache";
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

        const indexRes = await fetch(`/assets/${firstPass.indexFile}`, { cache: "default", credentials: "same-origin" });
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


      // [Module 2/2] storage-enhancer.js
// PQ小助手：個人卡普拉倉庫與好友寄送頁面全面重製（零閃爍、同名分組、快捷存取、即時負重計算、背包＋倉庫整合批次寄信與一鍵收信進倉）
// 支援經典版與新版（UI2）個人倉庫與信箱，保留一鍵切換原版介面。
(function (root) {
  "use strict";

  const MAX_INVENTORY_SLOTS = 100;
  const MAX_STACK = 30000;
  const MAX_BATCH_ITEMS = 100;
  const DEFAULT_MAX_MAIL_ITEMS = 5;
  const DEFAULT_AUTO_GUARD_RULES = new Set(["refined", "carded", "forged", "egg"]);
  const AUTO_GUARD_LABELS = {
    card: "卡片",
    refined: "精煉過",
    slotted: "有洞",
    carded: "已插卡",
    forged: "鍛造",
    egg: "寵物蛋",
  };
  const AUTO_GUARD_RULE_DESCRIPTIONS = [
    ["card", "卡片"],
    ["refined", "精煉過的裝備（+1 以上）"],
    ["slotted", "有洞的裝備"],
    ["carded", "插了卡的裝備"],
    ["forged", "鍛造的武器"],
    ["egg", "寵物蛋"],
  ];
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
  const ORE_RECIPES = [
    { toId: 984, oreId: 756, fallbackTo: "神之金屬", fallbackOre: "神之金屬原石" },
    { toId: 985, oreId: 757, fallbackTo: "鋁", fallbackOre: "鋁原石" },
  ];
  const FLY_WING_ID = 601;
  const BUTTERFLY_WING_ID = 602;
  const RETRYABLE_CODES = new Set([
    "REVISION_CONFLICT",
    "RATE_LIMITED",
    "CONFLICT",
    "LOCK_TIMEOUT",
    "TRY_AGAIN",
    "BUSY",
  ]);

  function toWeight10(weight) {
    return Math.round((Number(weight) || 0) * 10);
  }

  function formatWeight(weight10) {
    const val = (Number(weight10) || 0) / 10;
    return Number.isInteger(val) ? val.toLocaleString() : val.toLocaleString(undefined, { maximumFractionDigits: 1 });
  }

  function getSocketedCardIds(item) {
    if (!Array.isArray(item?.cards)) return [];
    return item.cards.map((c) => Number(c)).filter((id) => Number.isInteger(id) && id > 0);
  }

  const BUILTIN_CUSTOM_ITEMS = {
    900001: { name: "全服廣播", category: "consumable", noTrade: true, noSell: true },
    900002: { name: "廣播組合20個", category: "consumable", noTrade: true, noSell: true },
    900003: { name: "廣播組合50個", category: "consumable", noTrade: true, noSell: true },
    900004: { name: "廣播組合100個", category: "consumable", noTrade: true, noSell: true },
    900005: { name: "贊助幣", category: "etc", noTrade: true, noSell: true },
    900010: { name: "新髮型券", category: "etc", noTrade: false, noSell: true },
    900011: { name: "染髮券", category: "etc", noTrade: false, noSell: true },
    900012: { name: "名字顏色券", category: "etc", noTrade: false, noSell: true },
    900013: { name: "稱號「幸運星」", category: "etc", noTrade: false, noSell: true },
    900014: { name: "稱號「轉蛋達人」", category: "etc", noTrade: false, noSell: true },
    900015: { name: "稱號「斐揚貴族」", category: "etc", noTrade: false, noSell: true },
    900017: { name: "技能重置棒", category: "etc", noTrade: true, noSell: true },
    900018: { name: "更名券", category: "etc", noTrade: false, noSell: true },
    900020: { name: "名字顏色券（綁定）", category: "etc", noTrade: true, noSell: true },
    900021: { name: "稱號「幸運星」（綁定）", category: "etc", noTrade: true, noSell: true },
    900022: { name: "自訂稱號券", category: "etc", noTrade: false, noSell: true },
    900023: { name: "名字色塊券", category: "etc", noTrade: false, noSell: true },
    900024: { name: "自訂稱號券（綁定）", category: "etc", noTrade: true, noSell: true },
    900025: { name: "名字色塊券（綁定）", category: "etc", noTrade: true, noSell: true },
    900026: { name: "衣服染色券（綁定）", category: "etc", noTrade: true, noSell: true },
    900037: { name: "更名券（綁定）", category: "etc", noTrade: true, noSell: true },
    900040: { name: "同系轉職券", category: "etc", noTrade: true, noSell: true },
    900041: { name: "任意轉職券", category: "etc", noTrade: true, noSell: true },
    900042: { name: "新髮型券（綁定）", category: "etc", noTrade: true, noSell: true },
    900043: { name: "染髮券（綁定）", category: "etc", noTrade: true, noSell: true },
    900100: { name: "薑餅城太太的煎餅（綁定）", category: "consumable", noTrade: true, noSell: true, iconId: 12045 },
    900101: { name: "蝙蝠翅膀南瓜蒸（綁定）", category: "consumable", noTrade: true, noSell: true, iconId: 12060 },
    900102: { name: "烤煎包（綁定）", category: "consumable", noTrade: true, noSell: true, iconId: 12055 },
    900103: { name: "瑪絲黛拉酒（綁定）", category: "consumable", noTrade: true, noSell: true, iconId: 12050 },
    900104: { name: "綠色沙拉（綁定）", category: "consumable", noTrade: true, noSell: true, iconId: 12065 },
    900105: { name: "蠍子熱炒（綁定）", category: "consumable", noTrade: true, noSell: true, iconId: 12070 },
    900110: { name: "無限天地樹果實", category: "consumable", noTrade: true, noSell: true, iconId: 607 },
    900111: { name: "無限毒藥瓶", category: "consumable", noTrade: true, noSell: true, iconId: 678 },
  };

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

  const SLOT_LABELS = {
    weapon: "右手武器",
    shield: "左手盾牌",
    leftHand: "左手",
    headTop: "頭上",
    headMid: "頭中",
    headLow: "頭下",
    armor: "鎧甲",
    garment: "披肩",
    shoes: "鞋子",
    accessory1: "飾品 1",
    accessory2: "飾品 2",
    ammo: "箭矢",
  };

  const WEAPON_TYPE_LABELS = {
    fist: "空手",
    dagger: "短劍",
    "1hSword": "單手劍",
    "2hSword": "雙手劍",
    "1hSpear": "單手矛",
    "2hSpear": "雙手矛",
    "1hAxe": "單手斧",
    "2hAxe": "雙手斧",
    mace: "鈍器",
    "2hMace": "雙手鈍器",
    staff: "手杖",
    "2hStaff": "雙手杖",
    bow: "弓",
    knuckle: "拳套",
    instrument: "樂器",
    whip: "鞭子",
    book: "書",
    katar: "拳刃",
    revolver: "左輪手槍",
    rifle: "來福槍",
    shotgun: "霰彈槍",
    gatling: "格林機關槍",
    grenade: "榴彈發射器",
    huuma: "風魔飛鏢",
  };

  function resolveEquipReqMeta(idStr, category, held, catalogs) {
    const reqEntry = catalogs?.equipReq?.items?.[idStr];
    const hasEquipReq = Boolean(
      category === "equipment"
      && (Array.isArray(reqEntry) || held?.equipLevel != null || held?.jobs != null)
    );
    const equipLvRaw = held?.equipLevel != null
      ? Number(held.equipLevel)
      : (Array.isArray(reqEntry) ? Number(reqEntry[0]) : 0);
    const equipLv = Number.isFinite(equipLvRaw) && equipLvRaw > 0 ? equipLvRaw : 0;
    const reqWType = Array.isArray(reqEntry) && typeof reqEntry[2] === "string" ? reqEntry[2] : "";
    const jobLabels = catalogs?.jobLabels || {};

    let jobsLabel = "";
    if (held?.jobs === "all") {
      jobsLabel = "全職業";
    } else if (Array.isArray(held?.jobs)) {
      if (held.jobs.length === 0) {
        jobsLabel = "目前無可裝備職業";
      } else {
        const seen = new Set();
        const names = [];
        for (const j of held.jobs) {
          const label = String(jobLabels[j] || j);
          if (!seen.has(label)) { seen.add(label); names.push(label); }
        }
        jobsLabel = names.join("、");
      }
    } else if (Array.isArray(reqEntry)) {
      const jobIdx = Number(reqEntry[1]);
      if (jobIdx < 0) {
        jobsLabel = "全職業";
      } else {
        const jobList = catalogs?.equipReq?.jobSets?.[jobIdx];
        if (Array.isArray(jobList)) {
          if (jobList.length === 0) {
            jobsLabel = "目前無可裝備職業";
          } else {
            const seen = new Set();
            const names = [];
            for (const j of jobList) {
              const label = String(jobLabels[j] || j);
              if (!seen.has(label)) { seen.add(label); names.push(label); }
            }
            jobsLabel = names.join("、");
          }
        }
      }
    }

    return { hasEquipReq, equipLv, jobsLabel, reqWType };
  }

  function getItemMetaFromCatalog(itemId, catalogs) {
    const idNum = Number(itemId);
    const idStr = String(itemId);
    const dropEntry = catalogs?.dropCatalog?.items?.[idStr];
    const det = catalogs?.itemDetails?.[idStr] || null;
    const held = catalogs?.heldItemsById instanceof Map
      ? catalogs.heldItemsById.get(idNum) || null
      : (catalogs?.heldItemsById?.[idStr] || null);
    const builtin = BUILTIN_CUSTOM_ITEMS[idNum] || null;

    const mailName = catalogs?.mailItems?.names?.[idStr];
    const mailCat = catalogs?.mailItems?.categories?.[idStr];
    const weight = Number.isFinite(Number(catalogs?.marketWeights?.[idStr]))
      ? Number(catalogs.marketWeights[idStr])
      : (Array.isArray(dropEntry)
        ? Number(dropEntry[3]) || 0
        : (Number.isFinite(Number(held?.weight)) ? Number(held.weight) : 0));
    const name = String(
      mailName
      || (Array.isArray(dropEntry) ? dropEntry[0] : "")
      || held?.name
      || builtin?.name
      || `#${idStr}`
    );
    const category = String(
      mailCat
      || (Array.isArray(dropEntry) ? dropEntry[1] : "")
      || held?.category
      || builtin?.category
      || "etc"
    );
    const sell = Array.isArray(dropEntry)
      ? (Number(dropEntry[2]) || 0)
      : (Number.isFinite(Number(held?.sell)) ? Number(held.sell) : 0);
    const cardSlots = Number.isInteger(catalogs?.marketSlots?.[idStr])
      ? catalogs.marketSlots[idStr]
      : (Array.isArray(dropEntry)
        ? Number(dropEntry[4]) || 0
        : (Number.isInteger(held?.cardSlots) ? held.cardSlots : 0));
    const slots = Array.isArray(det?.slots)
      ? det.slots
      : (Array.isArray(held?.slots) ? held.slots.map(String) : []);
    const noSell = Boolean(det?.noSell ?? held?.noSell ?? builtin?.noSell);
    const noTrade = Boolean(det?.noTrade ?? held?.noTrade ?? builtin?.noTrade);
    const iconId = Number(held?.iconId ?? held?.orig ?? held?.of ?? builtin?.iconId ?? 0) || idNum;
    const { hasEquipReq, equipLv, jobsLabel, reqWType } = resolveEquipReqMeta(idStr, category, held, catalogs);
    return {
      id: idNum,
      iconId,
      name,
      category,
      sell,
      weight,
      cardSlots,
      slots,
      noSell,
      noTrade,
      desc: det?.desc || held?.desc || "",
      atk: det?.atk ?? held?.atk ?? null,
      def: det?.def ?? held?.def ?? null,
      wLv: det?.wLv ?? held?.weaponLevel ?? 0,
      wType: held?.weaponType || det?.wType || reqWType || "",
      ele: det?.ele || held?.element || "",
      slotType: det?.slotType || held?.slotType || "",
      buy: det?.buy ?? held?.buy ?? 0,
      refineable: Boolean(det?.refineable ?? held?.refineable),
      useLv: det?.useLv ?? held?.useLevel ?? 0,
      equipLv,
      hasEquipReq,
      jobsLabel,
    };
  }

  function classifyStorageCategory(meta) {
    if (!meta) return "etc";
    if (meta.category !== "equipment") {
      return ["consumable", "ammo", "card", "material", "etc"].includes(meta.category)
        ? meta.category
        : "etc";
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

  function isIndividuallyLockable(meta) {
    return meta?.category === "equipment" || meta?.category === "card";
  }

  function isStackableStorageItem(item, meta, nonStackableSet = null) {
    if (!item) return false;
    if (nonStackableSet && nonStackableSet.has(Number(item.itemId))) return false;
    if (meta?.category === "equipment") return false;
    if ((item.refine ?? 0) > 0 || getSocketedCardIds(item).length > 0 || item.forged || item.broken || item.unidentified || item.pet) {
      return false;
    }
    return true;
  }

  function formatStorageItemLabel(item, catalogs) {
    const meta = getItemMetaFromCatalog(item.itemId, catalogs);
    const refine = Number(item.refine) > 0 ? `+${item.refine} ` : "";
    const slotText = meta.category === "equipment" && meta.cardSlots > 0 ? ` [${meta.cardSlots}]` : "";
    const flags = [
      item.unidentified && "未鑑定",
      item.broken && "損壞",
    ].filter(Boolean);
    const suffix = flags.length ? `（${flags.join("、")}）` : "";
    return `${refine}${meta.name}${slotText}${suffix}`;
  }

  function resolveCardNames(item, catalogs) {
    const ids = getSocketedCardIds(item);
    if (!ids.length) return [];
    const counts = new Map();
    for (const id of ids) counts.set(id, (counts.get(id) || 0) + 1);
    const out = [];
    for (const [id, qty] of counts) {
      const m = getItemMetaFromCatalog(id, catalogs);
      out.push(qty > 1 ? `${m.name}×${qty}` : m.name);
    }
    return out;
  }

  function isAutoGuardRuleOn(guard, rule) {
    if (!guard || typeof guard !== "object") return DEFAULT_AUTO_GUARD_RULES.has(rule);
    if (Array.isArray(guard.off) && guard.off.includes(rule)) return false;
    if (Array.isArray(guard.on) && guard.on.includes(rule)) return true;
    return DEFAULT_AUTO_GUARD_RULES.has(rule);
  }

  function evaluateItemGuard(guard, item, meta) {
    const g = guard && typeof guard === "object" ? guard : {};
    if (item?.locked) return { kind: "locked", strong: true, label: "手動上鎖" };
    if (Array.isArray(g.lock) && g.lock.includes(Number(item?.itemId))) {
      return { kind: "idLock", strong: true, label: "手動上鎖" };
    }
    if (Array.isArray(g.fav) && g.fav.includes(Number(item?.itemId))) {
      return { kind: "fav", strong: false, label: "★ 收藏" };
    }
    const ruleOn = (r) => isAutoGuardRuleOn(g, r);
    let autoKind = null;
    if (meta?.category === "card") {
      if (ruleOn("card")) autoKind = "card";
    } else if (meta?.category === "equipment") {
      if (ruleOn("refined") && (Number(item?.refine) || 0) >= 1) autoKind = "refined";
      else if (ruleOn("carded") && getSocketedCardIds(item).length > 0) autoKind = "carded";
      else if (ruleOn("forged") && item?.forged) autoKind = "forged";
      else if (ruleOn("slotted") && (Number(meta?.cardSlots) || 0) > 0) autoKind = "slotted";
    } else if (ruleOn("egg") && (item?.pet || /寵物蛋|蛋$/.test(meta?.name || ""))) {
      autoKind = "egg";
    }
    if (autoKind) {
      return { kind: "auto", strong: false, label: `自動保護：${AUTO_GUARD_LABELS[autoKind] || autoKind}` };
    }
    if (Array.isArray(g.words) && meta?.name) {
      const hit = g.words.find((w) => w && meta.name.includes(w));
      if (hit) return { kind: "word", strong: false, label: `關鍵字「${hit}」` };
    }
    return null;
  }

  function collectSupplyItemIds(config) {
    const set = new Set();
    if (!config || typeof config !== "object") return set;
    for (const r of [...(config.townBuy || []), ...(config.restock || [])]) {
      if (r?.itemId != null) set.add(Number(r.itemId));
    }
    for (const id of (config.autoBuy?.potions || [])) {
      if (id != null) set.add(Number(id));
    }
    for (const r of (config.autoBuy?.gems || [])) {
      if (r?.itemId != null) set.add(Number(r.itemId));
    }
    if (config.autoBuy?.arrows?.enabled && config.autoBuy.arrows.itemId != null) {
      set.add(Number(config.autoBuy.arrows.itemId));
    }
    for (const id of (config.autoBuy?.quivers || [])) {
      if (id != null) set.add(Number(id));
    }
    if (config.autoBuy?.wings) {
      set.add(FLY_WING_ID);
      set.add(BUTTERFLY_WING_ID);
    }
    if (config.autoBuy?.glass) {
      set.add(611);
    }
    for (const slot of [config.hpPotion, config.spPotion, config.buffPotion]) {
      if (slot?.enabled && Array.isArray(slot.items)) {
        for (const id of slot.items) if (id != null) set.add(Number(id));
      }
    }
    for (const id of (config.cureItems || [])) {
      if (id != null) set.add(Number(id));
    }
    const esc = config.escape || {};
    const actions = [
      esc.lowHp?.action,
      esc.siege,
      esc.danger,
      esc.noTarget,
      esc.lowSp?.action,
      esc.bigHit?.action,
      esc.missStreak?.action,
      config.combat?.unavailable,
    ];
    if (actions.includes("fly") || actions.includes("teleport")) set.add(FLY_WING_ID);
    if (actions.includes("butterfly") || actions.includes("teleport")) set.add(BUTTERFLY_WING_ID);
    return set;
  }

  function computeOverchargeSellPrice(character, baseSell) {
    const sell = Math.max(0, Math.floor(Number(baseSell) || 0));
    if (sell <= 0) return 0;
    const ocLv = Math.max(0, Math.min(10, Math.floor(Number(character?.skills?.MC_OVERCHARGE) || 0)));
    if (ocLv <= 0) return sell;
    const pct = ocLv >= 10 ? 24 : 5 + ocLv * 2;
    return Math.floor((sell * (100 + pct)) / 100);
  }

  function evaluateStorageSellItem(character, guard, item, qty, meta) {
    if (!item || !meta) return { ok: false, error: "找不到物品資料" };
    if (meta.noSell) return { ok: false, error: `${meta.name} 不可販售` };
    if (!(meta.sell > 0)) return { ok: false, error: `${meta.name} 賣不到 Zeny` };
    if (item.locked) return { ok: false, error: `${meta.name} 已上鎖，不能販售` };
    if (item.bound) return { ok: false, error: `${meta.name}（綁定）不能賣給商店` };
    const hit = evaluateItemGuard(guard, item, meta);
    if (hit) return { ok: false, error: `${meta.name} 受保護（${hit.label}），不能賣`, guardHit: hit };
    const unitGain = computeOverchargeSellPrice(character, meta.sell);
    return { ok: true, unitGain, gain: unitGain * Math.max(1, Math.floor(Number(qty) || 1)) };
  }

  function stackKeyOf(item) {
    return `${item.itemId}:${item.locked ? 1 : 0}:${item.bound ? 1 : 0}:${item.expiresWallMs ?? 0}`;
  }

  function computeWithdrawFootprint(snapshot, storage, pickedMap, catalogs) {
    const inventory = Array.isArray(snapshot?.inventory) ? snapshot.inventory : [];
    const nonStackableSet = new Set(catalogs?.mailItems?.nonStackableIds || []);
    const curWeight10 = toWeight10(snapshot?.weight || 0);
    const maxWeight10 = toWeight10(snapshot?.derived?.weightMax || 0);
    const freeWeight10 = maxWeight10 > 0 ? Math.max(0, maxWeight10 - curWeight10) : Infinity;
    const freeSlots = Math.max(0, MAX_INVENTORY_SLOTS - inventory.length);

    const bagStacks = new Map();
    for (const inv of inventory) {
      const m = getItemMetaFromCatalog(inv.itemId, catalogs);
      if (!isStackableStorageItem(inv, m, nonStackableSet)) continue;
      const k = stackKeyOf(inv);
      bagStacks.set(k, (bagStacks.get(k) || 0) + (Number(inv.qty) || 0));
    }

    const storageBySid = new Map((storage?.items || []).map((it) => [Number(it.sid), it]));
    const openedStackKeys = new Set();
    let addWeight10 = 0;
    let needSlots = 0;
    let stackOverflow = false;
    let itemCount = 0;
    let totalQty = 0;

    for (const [sidStr, rawQty] of Object.entries(pickedMap || {})) {
      const sid = Number(sidStr);
      const qty = Math.floor(Number(rawQty) || 0);
      if (!(qty > 0)) continue;
      const it = storageBySid.get(sid);
      if (!it) continue;
      const m = getItemMetaFromCatalog(it.itemId, catalogs);
      const heldW = storage?.heldItems?.find((d) => Number(d?.id) === Number(it.itemId))?.weight;
      const unitW = Number.isFinite(Number(heldW)) ? Number(heldW) : m.weight;
      addWeight10 += toWeight10(unitW) * qty;
      itemCount += 1;
      totalQty += qty;

      if (!isStackableStorageItem(it, m, nonStackableSet)) {
        needSlots += 1;
      } else {
        const k = stackKeyOf(it);
        const existingQty = bagStacks.get(k) || 0;
        if (existingQty === 0 && !openedStackKeys.has(k)) {
          openedStackKeys.add(k);
          needSlots += 1;
        }
        if (existingQty + qty > MAX_STACK) stackOverflow = true;
        bagStacks.set(k, existingQty + qty);
      }
    }

    const overWeight10 = Number.isFinite(freeWeight10) ? Math.max(0, addWeight10 - freeWeight10) : 0;
    const shortSlots = Math.max(0, needSlots - freeSlots);
    return {
      itemCount,
      totalQty,
      addWeight10,
      freeWeight10,
      overWeight10,
      needSlots,
      freeSlots,
      shortSlots,
      stackOverflow,
      fits: overWeight10 === 0 && shortSlots === 0 && !stackOverflow,
    };
  }

  function trimWithdrawSelectionToFitWeight(snapshot, storage, pickedMap, catalogs) {
    const inventory = Array.isArray(snapshot?.inventory) ? snapshot.inventory : [];
    const nonStackableSet = new Set(catalogs?.mailItems?.nonStackableIds || []);
    const curWeight10 = toWeight10(snapshot?.weight || 0);
    const maxWeight10 = toWeight10(snapshot?.derived?.weightMax || 0);
    let remWeight10 = maxWeight10 > 0 ? Math.max(0, maxWeight10 - curWeight10) : Infinity;
    let remSlots = Math.max(0, MAX_INVENTORY_SLOTS - inventory.length);

    const bagStacks = new Map();
    for (const inv of inventory) {
      const m = getItemMetaFromCatalog(inv.itemId, catalogs);
      if (!isStackableStorageItem(inv, m, nonStackableSet)) continue;
      const k = stackKeyOf(inv);
      bagStacks.set(k, (bagStacks.get(k) || 0) + (Number(inv.qty) || 0));
    }

    const storageBySid = new Map((storage?.items || []).map((it) => [Number(it.sid), it]));
    const opened = new Set();
    const next = {};

    for (const [sidStr, rawQty] of Object.entries(pickedMap || {})) {
      const sid = Number(sidStr);
      const want = Math.floor(Number(rawQty) || 0);
      if (!(want > 0)) continue;
      const it = storageBySid.get(sid);
      if (!it) continue;
      const m = getItemMetaFromCatalog(it.itemId, catalogs);
      const heldW = storage?.heldItems?.find((d) => Number(d?.id) === Number(it.itemId))?.weight;
      const unitW10 = toWeight10(Number.isFinite(Number(heldW)) ? Number(heldW) : m.weight);
      const stackable = isStackableStorageItem(it, m, nonStackableSet);

      if (!stackable) {
        if (remSlots < 1 || unitW10 > remWeight10) continue;
        remSlots -= 1;
        remWeight10 -= unitW10;
        next[sid] = 1;
      } else {
        const k = stackKeyOf(it);
        const curQty = bagStacks.get(k) || 0;
        const needsSlot = curQty === 0 && !opened.has(k);
        if (needsSlot && remSlots < 1) continue;
        const stackRoom = Math.max(0, MAX_STACK - curQty);
        const weightRoom = unitW10 > 0 ? Math.floor(remWeight10 / unitW10) : want;
        const take = Math.min(want, it.qty, stackRoom, weightRoom);
        if (take < 1) continue;
        if (needsSlot) {
          remSlots -= 1;
          opened.add(k);
        }
        bagStacks.set(k, curQty + take);
        remWeight10 -= unitW10 * take;
        next[sid] = take;
      }
    }
    return next;
  }

  function pickEntriesUpToCarryLimit(snapshot, storage, entries, pickedMap, catalogs) {
    const inventory = Array.isArray(snapshot?.inventory) ? snapshot.inventory : [];
    const nonStackableSet = new Set(catalogs?.mailItems?.nonStackableIds || []);
    const curWeight10 = toWeight10(snapshot?.weight || 0);
    const maxWeight10 = toWeight10(snapshot?.derived?.weightMax || 0);
    let remWeight10 = maxWeight10 > 0 ? Math.max(0, maxWeight10 - curWeight10) : Infinity;
    let remSlots = Math.max(0, MAX_INVENTORY_SLOTS - inventory.length);

    const bagStacks = new Map();
    for (const inv of inventory) {
      const m = getItemMetaFromCatalog(inv.itemId, catalogs);
      if (!isStackableStorageItem(inv, m, nonStackableSet)) continue;
      const k = stackKeyOf(inv);
      bagStacks.set(k, (bagStacks.get(k) || 0) + (Number(inv.qty) || 0));
    }

    const storageBySid = new Map((storage?.items || []).map((it) => [Number(it.sid), it]));
    const opened = new Set();
    const next = {};
    let pickedCount = 0;

    const tryAdd = (sid, it, wantQty) => {
      if (!it || !(wantQty > 0) || pickedCount >= MAX_BATCH_ITEMS) return;
      if (Object.prototype.hasOwnProperty.call(next, sid)) return;
      const m = getItemMetaFromCatalog(it.itemId, catalogs);
      const heldW = storage?.heldItems?.find((d) => Number(d?.id) === Number(it.itemId))?.weight;
      const unitW10 = toWeight10(Number.isFinite(Number(heldW)) ? Number(heldW) : m.weight);
      const stackable = isStackableStorageItem(it, m, nonStackableSet);
      if (!stackable) {
        if (remSlots < 1 || unitW10 > remWeight10) return;
        remSlots -= 1;
        remWeight10 -= unitW10;
        next[sid] = 1;
        pickedCount += 1;
      } else {
        const k = stackKeyOf(it);
        const curQty = bagStacks.get(k) || 0;
        const needsSlot = curQty === 0 && !opened.has(k);
        if (needsSlot && remSlots < 1) return;
        const stackRoom = Math.max(0, MAX_STACK - curQty);
        const weightRoom = unitW10 > 0 ? Math.floor(remWeight10 / unitW10) : wantQty;
        const take = Math.min(wantQty, it.qty, stackRoom, weightRoom);
        if (take < 1) return;
        if (needsSlot) {
          remSlots -= 1;
          opened.add(k);
        }
        bagStacks.set(k, curQty + take);
        remWeight10 -= unitW10 * take;
        next[sid] = take;
        pickedCount += 1;
      }
    };

    // Preserve already-picked entries first (trimmed if needed), then fill in visible display order
    for (const [sidStr, rawQty] of Object.entries(pickedMap || {})) {
      const sid = Number(sidStr);
      tryAdd(sid, storageBySid.get(sid), Math.floor(Number(rawQty) || 0));
    }
    for (const e of (entries || [])) {
      if (!e?.item) continue;
      tryAdd(Number(e.key), e.item, e.item.qty);
    }
    return next;
  }

  function defaultPickQtyForStorage(where, sellMode, item) {
    if (where === "storage" && !sellMode) return 1;
    return Math.max(1, Math.floor(Number(item?.qty) || 1));
  }

  function normalizePinnedItemIds(raw) {
    const out = [];
    const seen = new Set();
    const list = raw instanceof Set ? [...raw] : (Array.isArray(raw) ? raw : []);
    for (const v of list) {
      const id = Math.floor(Number(v));
      if (!Number.isFinite(id) || id <= 0 || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
    return out;
  }

  function togglePinnedItemIds(pinnedIds, itemIds) {
    const cur = normalizePinnedItemIds(pinnedIds);
    const targets = normalizePinnedItemIds(Array.isArray(itemIds) ? itemIds : [itemIds]);
    if (!targets.length) return cur;
    const curSet = new Set(cur);
    const allPinned = targets.every((id) => curSet.has(id));
    if (allPinned) {
      const dropSet = new Set(targets);
      return cur.filter((id) => !dropSet.has(id));
    }
    const next = cur.slice();
    for (const id of targets) {
      if (!curSet.has(id)) {
        curSet.add(id);
        next.push(id);
      }
    }
    return next;
  }

  function movePinnedItemId(pinnedIds, itemId, delta) {
    const cur = normalizePinnedItemIds(pinnedIds);
    const id = Math.floor(Number(itemId));
    const idx = cur.indexOf(id);
    const step = Number(delta) < 0 ? -1 : 1;
    const targetIdx = idx + step;
    if (idx < 0 || targetIdx < 0 || targetIdx >= cur.length) return cur;
    const next = cur.slice();
    const tmp = next[idx];
    next[idx] = next[targetIdx];
    next[targetIdx] = tmp;
    return next;
  }

  function invertSelection(entries, pickedMap, {
    maxItems = MAX_BATCH_ITEMS,
    canPick = () => true,
    getDefaultQty = (e) => e.item.qty,
  } = {}) {
    const next = { ...(pickedMap || {}) };
    const toSelect = [];
    for (const e of (entries || [])) {
      if (!e || !canPick(e)) continue;
      const k = String(e.key);
      if (Object.prototype.hasOwnProperty.call(next, k)) {
        delete next[k];
      } else {
        toSelect.push(e);
      }
    }
    let count = Object.keys(next).length;
    for (const e of toSelect) {
      if (count >= maxItems) break;
      const q = Math.max(1, Math.min(e.item.qty, Math.floor(Number(getDefaultQty(e)) || 1)));
      next[e.key] = q;
      count += 1;
    }
    return next;
  }

  function pickRangeSelection(entries, pickedMap, anchorKey, targetKey, targetChecked, {
    maxItems = MAX_BATCH_ITEMS,
    canPick = () => true,
    getDefaultQty = (e) => e.item.qty,
  } = {}) {
    const list = entries || [];
    const idxA = list.findIndex((x) => String(x.key) === String(anchorKey));
    const idxB = list.findIndex((x) => String(x.key) === String(targetKey));
    if (idxA < 0 || idxB < 0) return false;
    const [lo, hi] = idxA < idxB ? [idxA, idxB] : [idxB, idxA];
    let changed = false;
    for (let i = lo; i <= hi; i += 1) {
      const target = list[i];
      if (!target || !canPick(target)) continue;
      const k = String(target.key);
      if (targetChecked) {
        if (!Object.prototype.hasOwnProperty.call(pickedMap, k)) {
          if (Object.keys(pickedMap).length >= maxItems) break;
          pickedMap[target.key] = Math.max(1, Math.min(target.item.qty, Math.floor(Number(getDefaultQty(target)) || 1)));
          changed = true;
        }
      } else if (Object.prototype.hasOwnProperty.call(pickedMap, k)) {
        delete pickedMap[target.key];
        changed = true;
      }
    }
    return changed;
  }

  function listPurifiableOres(storageItems, catalogs) {
    const unlockedCountById = new Map();
    for (const it of (storageItems || [])) {
      if (!it || it.locked) continue;
      const id = Number(it.itemId);
      unlockedCountById.set(id, (unlockedCountById.get(id) || 0) + (Number(it.qty) || 0));
    }
    const out = [];
    for (const r of ORE_RECIPES) {
      const oreQty = unlockedCountById.get(r.oreId) || 0;
      const maxMake = Math.floor(oreQty / 5);
      if (maxMake <= 0) continue;
      const oreMeta = getItemMetaFromCatalog(r.oreId, catalogs);
      const toMeta = getItemMetaFromCatalog(r.toId, catalogs);
      out.push({
        toId: r.toId,
        oreId: r.oreId,
        oreName: oreMeta.name !== `#${r.oreId}` ? oreMeta.name : r.fallbackOre,
        toName: toMeta.name !== `#${r.toId}` ? toMeta.name : r.fallbackTo,
        oreQty,
        maxMake,
      });
    }
    return out;
  }

  const DEFAULT_STORAGE_SORT = "id";

  function filterAndSortStorageItems(items, {
    keyField = "sid",
    category = "all",
    query = "",
    favOnly = false,
    pinnedOnly = false,
    lockFilter = "all", // "all" | "locked" | "unlocked"
    traitFilter = "all", // "all" | "carded" | "refined" | "sellable"
    sortBy = DEFAULT_STORAGE_SORT, // "name" | "qty" | "weight" | "refine" | "id"
    guard = null,
    character = null,
    catalogs = null,
    supplyIds = null,
    pinnedIds = null,
  } = {}) {
    const kw = String(query || "").trim().toLowerCase();
    const tokens = kw ? kw.split(/\s+/).filter(Boolean) : [];
    const pinOrderMap = new Map();
    for (const id of normalizePinnedItemIds(pinnedIds)) {
      pinOrderMap.set(id, pinOrderMap.size);
    }
    const enriched = [];

    for (const item of (items || [])) {
      if (!item || !(Number(item.qty) > 0)) continue;
      const meta = getItemMetaFromCatalog(item.itemId, catalogs);
      const cat = classifyStorageCategory(meta);
      if (category !== "all" && cat !== category) continue;

      const isFav = Boolean(Array.isArray(guard?.fav) && guard.fav.includes(Number(item.itemId)));
      if (favOnly && !isFav) continue;

      const pinOrder = pinOrderMap.has(Number(item.itemId)) ? pinOrderMap.get(Number(item.itemId)) : -1;
      const isPinned = pinOrder >= 0;
      if (pinnedOnly && !isPinned) continue;

      const guardHit = evaluateItemGuard(guard, item, meta);
      const isStrongLocked = Boolean(guardHit?.strong);
      if (lockFilter === "locked" && !isStrongLocked) continue;
      if (lockFilter === "unlocked" && isStrongLocked) continue;

      const cardNames = resolveCardNames(item, catalogs);
      const hasCards = cardNames.length > 0;
      const refine = Number(item.refine) || 0;
      if (traitFilter === "carded" && !hasCards) continue;
      if (traitFilter === "refined" && refine <= 0) continue;
      if (traitFilter === "sellable") {
        const sellCheck = evaluateStorageSellItem(character, guard, item, item.qty, meta);
        if (!sellCheck.ok) continue;
      }

      const label = formatStorageItemLabel(item, catalogs);
      if (tokens.length > 0) {
        const hay = [
          label,
          meta.name,
          String(item.itemId),
          ...cardNames,
          refine > 0 ? `+${refine}` : "",
          meta.cardSlots > 0 ? `[${meta.cardSlots}]` : "",
        ].join(" ").toLowerCase();
        if (!tokens.every((tk) => hay.includes(tk))) continue;
      }

      const totalWeight10 = toWeight10(meta.weight) * (Number(item.qty) || 1);
      enriched.push({
        key: Number(item[keyField]),
        item,
        meta,
        category: cat,
        label,
        cardNames,
        hasCards,
        refine,
        isFav,
        isPinned,
        pinOrder,
        guardHit,
        isStrongLocked,
        isSupply: Boolean(supplyIds && supplyIds.has(Number(item.itemId))),
        totalWeight10,
      });
    }

    enriched.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      if (a.isPinned && b.isPinned && a.pinOrder !== b.pinOrder) return a.pinOrder - b.pinOrder;
      if (sortBy === "qty") return (b.item.qty - a.item.qty) || a.meta.name.localeCompare(b.meta.name, "zh-Hant") || (a.key - b.key);
      if (sortBy === "weight") return (b.totalWeight10 - a.totalWeight10) || a.meta.name.localeCompare(b.meta.name, "zh-Hant") || (a.key - b.key);
      if (sortBy === "refine") return (b.refine - a.refine) || (Number(b.hasCards) - Number(a.hasCards)) || a.meta.name.localeCompare(b.meta.name, "zh-Hant") || (a.key - b.key);
      if (sortBy === "id") return (a.item.itemId - b.item.itemId) || (a.refine - b.refine) || (a.key - b.key);
      return a.meta.name.localeCompare(b.meta.name, "zh-Hant")
        || (a.item.itemId - b.item.itemId)
        || (Number(a.hasCards) - Number(b.hasCards))
        || (a.refine - b.refine)
        || (a.key - b.key);
    });
    return enriched;
  }

  function filterBagDepositAllEntries(entries) {
    return (entries || []).filter((e) => Boolean(e) && !e.isSupply && !e.isStrongLocked && !e.item?.locked);
  }

  function groupStorageEntries(entries) {
    const map = new Map();
    for (const entry of (entries || [])) {
      const groupKey = `${entry.meta.name.normalize("NFKC").toLowerCase()}::${entry.meta.category}`;
      let g = map.get(groupKey);
      if (!g) {
        g = {
          key: groupKey,
          name: entry.meta.name,
          itemId: entry.item.itemId,
          itemIds: [],
          entries: [],
          totalQty: 0,
          totalWeight10: 0,
          maxRefine: 0,
          anyCarded: false,
          anyLocked: false,
          anyFav: false,
          anyPinned: false,
          allPinned: true,
        };
        map.set(groupKey, g);
      }
      g.entries.push(entry);
      const eid = Number(entry.item.itemId);
      if (eid > 0 && !g.itemIds.includes(eid)) g.itemIds.push(eid);
      g.totalQty += Number(entry.item.qty) || 1;
      g.totalWeight10 += entry.totalWeight10;
      if (entry.refine > g.maxRefine) g.maxRefine = entry.refine;
      if (entry.hasCards) g.anyCarded = true;
      if (entry.isStrongLocked) g.anyLocked = true;
      if (entry.isFav) g.anyFav = true;
      if (entry.isPinned) g.anyPinned = true;
      else g.allPinned = false;
    }
    return [...map.values()];
  }

  // ── Mail Planning Pure Helpers (matching tools/mail.mjs logic) ──────────
  function nonStackableSignature(item) {
    return JSON.stringify([
      item.itemId,
      item.refine ?? 0,
      item.cards ?? [],
      Boolean(item.broken),
      Boolean(item.unidentified),
      item.forged ?? null,
      Boolean(item.locked),
      Boolean(item.bound),
      item.expiresWallMs ?? null,
      item.pet ?? null,
    ]);
  }

  function sameStackKind(a, b) {
    return !a?.locked === !b?.locked && !a?.bound === !b?.bound && (a?.expiresWallMs ?? 0) === (b?.expiresWallMs ?? 0);
  }

  function listMailableEntries(snapshot, storage, catalogs, { includeStorage = true } = {}) {
    const noTradeSet = new Set(catalogs?.mailItems?.noTradeIds || []);
    const wornUids = new Set(
      Object.values(snapshot?.equipment || {}).filter((uid) => uid != null).map(String)
    );
    const out = [];
    for (const item of (snapshot?.inventory || [])) {
      if (item?.uid == null || !(item.qty > 0)) continue;
      if (wornUids.has(String(item.uid)) || item.locked || item.bound || noTradeSet.has(Number(item.itemId))) continue;
      const meta = getItemMetaFromCatalog(item.itemId, catalogs);
      out.push({
        key: `bag:${item.uid}`,
        source: "bag",
        item,
        meta,
        category: meta.category || "etc",
        storageCategory: classifyStorageCategory(meta),
        totalWeight10: toWeight10(meta.weight) * (Number(item.qty) || 1),
        label: formatStorageItemLabel(item, catalogs),
        cardNames: resolveCardNames(item, catalogs),
        refine: Number(item.refine) || 0,
      });
    }
    if (includeStorage && storage?.items) {
      for (const item of storage.items) {
        if (item?.sid == null || !(item.qty > 0)) continue;
        if (item.locked || item.bound || noTradeSet.has(Number(item.itemId))) continue;
        const meta = getItemMetaFromCatalog(item.itemId, catalogs);
        out.push({
          key: `storage:${item.sid}`,
          source: "storage",
          item,
          meta,
          category: meta.category || "etc",
          storageCategory: classifyStorageCategory(meta),
          totalWeight10: toWeight10(meta.weight) * (Number(item.qty) || 1),
          label: formatStorageItemLabel(item, catalogs),
          cardNames: resolveCardNames(item, catalogs),
          refine: Number(item.refine) || 0,
        });
      }
    }
    return out;
  }

  function planNextStorageMailWave(snapshot, storage, remainingTasks, catalogs) {
    const tasks = (remainingTasks || []).filter((t) => t && Number.isInteger(t.sid) && t.qty > 0);
    if (!tasks.length) return { withdraw: [], remaining: [], usedWeight10: 0, blockedReason: null };

    const nonStackableSet = new Set(catalogs?.mailItems?.nonStackableIds || []);
    const weight = snapshot?.weight;
    const weightMax = snapshot?.derived?.weightMax;
    const hasWeight = Number.isFinite(weight) && Number.isFinite(weightMax) && weightMax > 0;
    const freshFreeWeight10 = hasWeight ? Math.max(0, toWeight10(weightMax) - toWeight10(weight)) : Infinity;
    let freeWeight10 = freshFreeWeight10;
    const inventory = Array.isArray(snapshot?.inventory) ? snapshot.inventory : [];
    let freeSlots = Math.max(0, MAX_INVENTORY_SLOTS - inventory.length);

    const initialBagStackQty = new Map();
    const hasBagSlot = new Set();
    for (const inv of inventory) {
      const m = getItemMetaFromCatalog(inv.itemId, catalogs);
      if (!isStackableStorageItem(inv, m, nonStackableSet)) continue;
      const k = stackKeyOf(inv);
      initialBagStackQty.set(k, (initialBagStackQty.get(k) || 0) + inv.qty);
      hasBagSlot.add(k);
    }
    const bagStackQty = new Map(initialBagStackQty);
    const openedSlots = new Set();
    const usedSids = new Set();
    const withdraw = [];
    const remaining = [];
    let firstBlocked = null;

    for (const task of tasks) {
      if (withdraw.length >= MAX_BATCH_ITEMS || usedSids.has(task.sid)) {
        remaining.push(task);
        continue;
      }
      const meta = getItemMetaFromCatalog(task.itemId, catalogs);
      const stackable = task.stackable ?? isStackableStorageItem(task.item, meta, nonStackableSet);
      const heldW = storage?.heldItems?.find((d) => Number(d?.id) === Number(task.itemId))?.weight;
      const unitW = Number.isFinite(Number(heldW)) ? Number(heldW) : meta.weight;
      const unitWeight10 = hasWeight ? toWeight10(unitW) : 0;

      if (!stackable) {
        if (freeSlots < 1) {
          if (!firstBlocked) firstBlocked = `背包已達 ${MAX_INVENTORY_SLOTS} 格上限，無法領出 ${meta.name}。`;
          remaining.push(task);
          continue;
        }
        if (unitWeight10 > freeWeight10) {
          if (!firstBlocked) firstBlocked = `剩餘負重 ${formatWeight(freeWeight10)} 不足以領出 ${meta.name}（重 ${unitW}）。`;
          remaining.push(task);
          continue;
        }
        freeSlots -= 1;
        freeWeight10 -= unitWeight10;
        usedSids.add(task.sid);
        withdraw.push({ sid: task.sid, qty: 1, item: task.item, stackable: false, unitWeight10 });
        continue;
      }

      const k = stackKeyOf(task.item || { itemId: task.itemId });
      const curStackQty = bagStackQty.get(k) || 0;
      const needsNewSlot = !hasBagSlot.has(k) && !openedSlots.has(k);
      if (needsNewSlot && freeSlots < 1) {
        if (!firstBlocked) firstBlocked = `背包已達 ${MAX_INVENTORY_SLOTS} 格上限，無法領出 ${meta.name}。`;
        remaining.push(task);
        continue;
      }
      const stackRoom = Math.max(0, MAX_STACK - curStackQty);
      if (stackRoom < 1) {
        if (!firstBlocked) firstBlocked = `背包中的 ${meta.name} 已達單格 ${MAX_STACK.toLocaleString()} 上限。`;
        remaining.push(task);
        continue;
      }
      const maxByWeight = unitWeight10 > 0 ? Math.floor(freeWeight10 / unitWeight10) : task.qty;
      const canTake = Math.min(task.qty, maxByWeight, stackRoom);
      if (canTake < 1) {
        if (!firstBlocked) firstBlocked = `剩餘負重 ${formatWeight(freeWeight10)} 不足以領出 1 個 ${meta.name}。`;
        remaining.push(task);
        continue;
      }
      const freshStackRoom = Math.max(0, MAX_STACK - (initialBagStackQty.get(k) || 0));
      const fitsFreshWhole = task.qty <= freshStackRoom && (unitWeight10 === 0 || task.qty * unitWeight10 <= freshFreeWeight10);
      if (canTake < task.qty && fitsFreshWhole && withdraw.length > 0) {
        remaining.push(task);
        continue;
      }
      if (needsNewSlot) {
        freeSlots -= 1;
        openedSlots.add(k);
      }
      bagStackQty.set(k, curStackQty + canTake);
      freeWeight10 -= unitWeight10 * canTake;
      usedSids.add(task.sid);
      withdraw.push({ sid: task.sid, qty: canTake, item: task.item, stackable: true, unitWeight10 });
      if (canTake < task.qty) remaining.push({ ...task, qty: task.qty - canTake });
    }

    return {
      withdraw,
      remaining,
      usedWeight10: hasWeight ? freshFreeWeight10 - freeWeight10 : 0,
      blockedReason: withdraw.length ? null : (firstBlocked || "目前負重或背包空間不足以領出倉庫物品。"),
    };
  }

  function matchWithdrawnForMail(beforeInventory, afterInventory, waveEntries) {
    const beforeByUid = new Map((beforeInventory || []).map((item) => [item.uid, item.qty ?? 0]));
    const deltaByUid = new Map();
    const afterByUid = new Map();
    for (const item of (afterInventory || [])) {
      afterByUid.set(item.uid, item);
      const prev = beforeByUid.get(item.uid) ?? 0;
      const delta = (item.qty ?? 0) - prev;
      if (delta > 0) deltaByUid.set(item.uid, delta);
    }
    const matched = [];
    for (const entry of (waveEntries || [])) {
      if (entry.stackable) {
        let pickedUid = null;
        for (const [uid, avail] of deltaByUid) {
          if (avail < entry.qty) continue;
          const cand = afterByUid.get(uid);
          if (cand && cand.itemId === entry.item.itemId && sameStackKind(cand, entry.item)) {
            pickedUid = uid;
            break;
          }
        }
        if (pickedUid == null) throw new Error(`無法確認剛領出的道具 #${entry.item.itemId} ×${entry.qty}，請檢查背包與倉庫。`);
        deltaByUid.set(pickedUid, deltaByUid.get(pickedUid) - entry.qty);
        matched.push({ uid: pickedUid, qty: entry.qty, item: afterByUid.get(pickedUid) });
      } else {
        const targetSig = nonStackableSignature(entry.item);
        let pickedUid = null;
        for (const [uid, avail] of deltaByUid) {
          if (avail < 1 || beforeByUid.has(uid)) continue;
          const cand = afterByUid.get(uid);
          if (cand && cand.qty === 1 && nonStackableSignature(cand) === targetSig) {
            pickedUid = uid;
            break;
          }
        }
        if (pickedUid == null) throw new Error(`無法確認剛領出的倉庫裝備（#${entry.item.itemId}），請檢查背包與倉庫。`);
        deltaByUid.set(pickedUid, 0);
        matched.push({ uid: pickedUid, qty: 1, item: afterByUid.get(pickedUid) });
      }
    }
    return matched;
  }

  function simulateFullMailPlan(snapshot, storage, selectedEntries, {
    recipient,
    note = "",
    mailFee,
    storageFee,
    maxItems = DEFAULT_MAX_MAIL_ITEMS,
    maxNote = 200,
    catalogs = null,
  } = {}) {
    const to = String(recipient || "").trim();
    if (!to) return { ok: false, error: "請輸入收件人角色名稱（須為互為好友且不同帳號）。" };
    if (to.length > 40) return { ok: false, error: "收件人角色名稱不可超過 40 字元。" };
    if (snapshot?.activity === "dead") return { ok: false, error: "角色目前處於死亡狀態，無法寄信。" };
    if (!Number.isFinite(storageFee)) return { ok: false, error: "目前城鎮沒有卡普拉倉庫服務，無法寄信。" };
    if (!Number.isFinite(mailFee) || mailFee < 0) return { ok: false, error: "尚未讀取郵資設定。" };

    const perMailCap = Number.isInteger(maxItems) && maxItems >= 1 ? maxItems : DEFAULT_MAX_MAIL_ITEMS;
    const nonStackableSet = new Set(catalogs?.mailItems?.nonStackableIds || []);
    const bagSelected = [];
    const storageTasks = [];

    for (const entry of (selectedEntries || [])) {
      if (!entry?.item) continue;
      const qty = Math.floor(Number(entry.qty ?? entry.item.qty) || 0);
      if (qty < 1 || qty > entry.item.qty) continue;
      if (entry.source === "storage") {
        if (!Number.isInteger(entry.item.sid)) continue;
        const m = getItemMetaFromCatalog(entry.item.itemId, catalogs);
        storageTasks.push({
          sid: entry.item.sid,
          itemId: entry.item.itemId,
          qty,
          item: entry.item,
          stackable: isStackableStorageItem(entry.item, m, nonStackableSet),
        });
      } else if (Number.isInteger(entry.item.uid)) {
        bagSelected.push({ uid: entry.item.uid, qty, item: entry.item });
      }
    }

    if (!bagSelected.length && !storageTasks.length) {
      return { ok: false, error: "請先勾選至少 1 項要寄出的物品。" };
    }

    const cleanNote = String(note || "").slice(0, maxNote);
    const bagBatches = [];
    for (let i = 0; i < bagSelected.length; i += perMailCap) {
      bagBatches.push(bagSelected.slice(i, i + perMailCap));
    }

    let simSnapshot = snapshot;
    if (bagSelected.length && storageTasks.length) {
      const deductByUid = new Map(bagSelected.map((e) => [e.uid, e.qty]));
      let freedW10 = 0;
      const nextInv = [];
      const hasWeight = Number.isFinite(snapshot?.weight) && Number.isFinite(snapshot?.derived?.weightMax);
      for (const inv of (snapshot?.inventory || [])) {
        const deduct = deductByUid.get(inv.uid) || 0;
        if (deduct > 0 && hasWeight) {
          const m = getItemMetaFromCatalog(inv.itemId, catalogs);
          freedW10 += toWeight10(m.weight) * deduct;
        }
        const left = inv.qty - deduct;
        if (left > 0) nextInv.push({ ...inv, qty: left });
      }
      simSnapshot = {
        ...snapshot,
        inventory: nextInv,
        ...(hasWeight ? { weight: Math.max(0, (toWeight10(snapshot.weight) - freedW10) / 10) } : {}),
      };
    }

    const storageWaves = [];
    let remaining = storageTasks;
    let storageMailCount = 0;
    let guardCount = 0;
    while (remaining.length) {
      if (++guardCount > 500) return { ok: false, error: "倉庫分批計算超過安全上限，請減少一次寄出的項目。" };
      const wave = planNextStorageMailWave(simSnapshot, storage, remaining, catalogs);
      if (!wave.withdraw.length) return { ok: false, error: wave.blockedReason || "目前負重或背包空間不足。" };
      const waveMailCount = Math.ceil(wave.withdraw.length / perMailCap);
      storageWaves.push({ withdraw: wave.withdraw, mailCount: waveMailCount, usedWeight10: wave.usedWeight10 });
      storageMailCount += waveMailCount;
      remaining = wave.remaining;
    }

    const feePerMail = mailFee + storageFee;
    const bagMailCount = bagBatches.length;
    const mailCount = bagMailCount + storageMailCount;
    const withdrawFeeTotal = storageWaves.length * storageFee;
    const mailFeeTotal = mailCount * feePerMail;
    const totalFee = withdrawFeeTotal + mailFeeTotal;
    const zeny = Number(snapshot?.character?.zeny ?? 0);
    const shortZeny = Math.max(0, totalFee - zeny);
    const totalQty = bagSelected.reduce((s, e) => s + e.qty, 0) + storageTasks.reduce((s, t) => s + t.qty, 0);

    return {
      ok: shortZeny === 0,
      error: shortZeny > 0
        ? `Zeny 不足，寄出 ${mailCount} 封信共需 ${totalFee.toLocaleString()} Zeny（缺 ${shortZeny.toLocaleString()} Zeny）。`
        : null,
      recipient: to,
      note: cleanNote,
      bagBatches,
      bagMailCount,
      storageWaves,
      storageWaveCount: storageWaves.length,
      storageMailCount,
      mailCount,
      bagItemCount: bagSelected.length,
      storageItemCount: storageTasks.length,
      itemCount: bagSelected.length + storageTasks.length,
      totalQty,
      mailFee,
      storageFee,
      feePerMail,
      withdrawFeeTotal,
      mailFeeTotal,
      totalFee,
    };
  }

  function listClaimableMails(mailMeta, { includeReturnable = false } = {}) {
    const inbox = (Array.isArray(mailMeta?.inbox) ? mailMeta.inbox : [])
      .filter((m) => m && m.id != null && Array.isArray(m.items) && m.items.length > 0)
      .map((m) => ({ ...m, kind: "inbox" }));
    const returnable = (Array.isArray(mailMeta?.sent) ? mailMeta.sent : [])
      .filter((m) => m && m.id != null && m.returnable === true && Array.isArray(m.items) && m.items.length > 0)
      .map((m) => ({ ...m, kind: "returned" }));
    const mails = includeReturnable ? [...inbox, ...returnable] : inbox;
    return { mails, inboxCount: inbox.length, returnableCount: returnable.length };
  }

  function findStoragePageRoot(doc) {
    if (!doc?.querySelector) return null;
    const searchInput = doc.querySelector('input[aria-label="搜尋背包與倉庫的物品"]');
    if (!searchInput) return null;
    const tablist = searchInput.closest('[role="tablist"]');
    const container = tablist?.parentElement || searchInput.parentElement?.parentElement;
    if (!container) return null;
    // Exclude Guild Storage if somehow matched
    const legends = [...container.querySelectorAll(":scope > fieldset > legend, :scope > div > fieldset > legend")];
    if (legends.some((l) => (l.textContent || "").includes("公會倉庫"))) return null;
    const hasInlineMail = [...container.children].some((ch) => {
      if (ch.hasAttribute?.("data-pq-storage-shell")) return false;
      const lg = ch.querySelector?.(":scope > legend");
      return Boolean(lg && (lg.textContent || "").includes("好友寄送"));
    });
    return { container, hasInlineMail };
  }

  function findStandaloneMailRoot(doc) {
    if (!doc?.querySelector) return null;
    const toInput = doc.querySelector('input[placeholder="角色名稱（互為好友）"]');
    if (!toInput) return null;
    if (toInput.closest('[data-pq-storage-root="1"]')) return null;
    const container = toInput.closest(".xp-group")?.parentElement
      || toInput.closest('[role="tabpanel"]')
      || toInput.parentElement?.parentElement?.parentElement;
    if (!container || container.hasAttribute?.("data-pq-storage-root")) return null;
    return { container };
  }

  const ITEM_ICON_PATH_RE = /^\/?client\/item\/(\d+)\.(png|webp|jpg|jpeg)$/i;
  const ITEM_DETAIL_ART_PATH_RE = /^\/?client\/(collection|card)\/(\d+)\.(png|webp|jpg|jpeg)$/i;

  function mimeFromImageExt(ext) {
    const e = String(ext || "").toLowerCase();
    if (e === "webp") return "image/webp";
    if (e === "jpg" || e === "jpeg") return "image/jpeg";
    return "image/png";
  }

  function toItemIconBlob(raw, mimeType = "image/png") {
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

  function collectItemIconEntriesFromPack({ baseRecord = null, watchEntries = [] } = {}) {
    const entries = new Map();

    if (baseRecord && baseRecord.enabled !== false) {
      const rawSource = baseRecord.files ?? baseRecord.data ?? null;
      const pairs = rawSource instanceof Map
        ? rawSource.entries()
        : (rawSource && typeof rawSource === "object" ? Object.entries(rawSource) : []);
      for (const [p, raw] of pairs) {
        if (typeof p !== "string") continue;
        const m = p.match(ITEM_ICON_PATH_RE);
        if (!m) continue;
        const id = Number(m[1]);
        if (!Number.isInteger(id) || id <= 0) continue;
        const mime = mimeFromImageExt(m[2]);
        entries.set(id, () => toItemIconBlob(raw, mime));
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
        const m = String(p || "").match(ITEM_ICON_PATH_RE);
        if (!m) continue;
        const id = Number(m[1]);
        if (!Number.isInteger(id) || id <= 0 || entries.has(id)) continue;
        if (!Array.isArray(range) || range.length < 2) continue;
        const start = Number(range[0]);
        const size = Number(range[1]);
        if (!Number.isFinite(start) || !Number.isFinite(size) || start < 0 || size <= 0) continue;
        const mime = mimeFromImageExt(m[2]);
        entries.set(id, () => archive.slice(start, start + size, mime));
      }
    }
    return entries;
  }

  function collectItemDetailArtEntriesFromPack({ baseRecord = null, watchEntries = [] } = {}) {
    const entries = new Map(); // "collection:<id>" | "card:<id>" -> () => Blob | null

    if (baseRecord && baseRecord.enabled !== false) {
      const rawSource = baseRecord.files ?? baseRecord.data ?? null;
      const pairs = rawSource instanceof Map
        ? rawSource.entries()
        : (rawSource && typeof rawSource === "object" ? Object.entries(rawSource) : []);
      for (const [p, raw] of pairs) {
        if (typeof p !== "string") continue;
        const m = p.match(ITEM_DETAIL_ART_PATH_RE);
        if (!m) continue;
        const kind = m[1].toLowerCase();
        const id = Number(m[2]);
        if (!Number.isInteger(id) || id <= 0) continue;
        const mime = mimeFromImageExt(m[3]);
        entries.set(`${kind}:${id}`, () => toItemIconBlob(raw, mime));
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
        const m = String(p || "").match(ITEM_DETAIL_ART_PATH_RE);
        if (!m) continue;
        const kind = m[1].toLowerCase();
        const id = Number(m[2]);
        const key = `${kind}:${id}`;
        if (!Number.isInteger(id) || id <= 0 || entries.has(key)) continue;
        if (!Array.isArray(range) || range.length < 2) continue;
        const start = Number(range[0]);
        const size = Number(range[1]);
        if (!Number.isFinite(start) || !Number.isFinite(size) || start < 0 || size <= 0) continue;
        const mime = mimeFromImageExt(m[3]);
        entries.set(key, () => archive.slice(start, start + size, mime));
      }
    }
    return entries;
  }

  const exported = {
    STORAGE_CATEGORIES,
    AUTO_GUARD_RULE_DESCRIPTIONS,
    ORE_RECIPES,
    BUILTIN_CUSTOM_ITEMS,
    toItemIconBlob,
    collectItemIconEntriesFromPack,
    collectItemDetailArtEntriesFromPack,
    mergeHeldItemsIntoMap,
    getItemMetaFromCatalog,
    classifyStorageCategory,
    isIndividuallyLockable,
    isStackableStorageItem,
    formatStorageItemLabel,
    resolveCardNames,
    isAutoGuardRuleOn,
    evaluateItemGuard,
    collectSupplyItemIds,
    computeOverchargeSellPrice,
    evaluateStorageSellItem,
    computeWithdrawFootprint,
    trimWithdrawSelectionToFitWeight,
    pickEntriesUpToCarryLimit,
    defaultPickQtyForStorage,
    normalizePinnedItemIds,
    togglePinnedItemIds,
    movePinnedItemId,
    invertSelection,
    pickRangeSelection,
    listPurifiableOres,
    filterAndSortStorageItems,
    filterBagDepositAllEntries,
    groupStorageEntries,
    listMailableEntries,
    planNextStorageMailWave,
    matchWithdrawnForMail,
    simulateFullMailPlan,
    listClaimableMails,
    findStoragePageRoot,
    findStandaloneMailRoot,
  };

  root.PQStorageEnhancer = exported;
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
  // Live Browser Runtime (Zero-FOUC Storage + Mail Page Enhancer)
  // =========================================================================
  const LS_GROUP_BY_NAME = "pq_st_group_name_v1";
  const LS_SORT_BY = "pq_st_sort_by_v1";
  const LS_PINNED_ITEMS = "pq_st_pinned_items_v1";
  const LS_RECENT_MAIL_TO = "pq_st_recent_mail_to_v1";
  const LS_MAIL_INCLUDE_STORAGE = "pq_st_mail_inc_st_v1";
  const LS_MAIL_NOTE = "pq_st_mail_note_v1";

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

  function initialStorageView() {
    return {
      mode: "storage", // "storage" | "mail"
      mobilePane: "storage", // "bag" | "storage" on narrow screens
      // Shared storage filters
      query: "",
      queryDraft: "",
      category: "all",
      favOnly: false,
      pinnedOnly: false,
      lockFilter: "all",
      traitFilter: "all",
      expandedGroups: new Set(),
      // Selections
      depPicked: {}, // uid -> qty
      wdPicked: {},  // sid -> qty
      depAnchor: null,
      wdAnchor: null,
      sellMode: false,
      sellHideUnsellable: true,
      zenyInput: "",
    };
  }

  function resetStorageView() {
    Object.assign(state, initialStorageView(), {
      detailModalItem: null, guardModalOpen: false, pinModalOpen: false,
      pinSearchDraft: "", pinSearchQuery: "", sellConfirmModal: null,
    });
  }

  const state = {
    charId: "",
    snapshot: null,
    storage: null,
    guard: {},
    mail: null,
    mailLoadedCharId: "",
    friends: [],
    friendsLoadedCharId: "",
    socialFetching: null,
    mailInboxOpen: true,
    heldItemsById: new Map(),
    catalogs: null,
    catalogPromise: null,
    storageFetching: null,
    mailFetching: null,
    guardFetching: null,
    watchManifest: {},
    iconPackPromise: null,
    iconPackMap: null,
    detailArtPackMap: null,
    iconPackKey: "",
    iconUrlCache: new Map(),
    detailArtUrlCache: new Map(),
    useNativeView: false,
    pinnedItemIds: normalizePinnedItemIds(readJsonLs(LS_PINNED_ITEMS, [])),
    groupByName: readLs(LS_GROUP_BY_NAME, "1") !== "0",
    sortBy: readLs(LS_SORT_BY, DEFAULT_STORAGE_SORT),
    ...initialStorageView(),
    // Mail state
    mailTo: (readJsonLs(LS_RECENT_MAIL_TO, [])[0] || ""),
    recentRecipients: readJsonLs(LS_RECENT_MAIL_TO, []),
    mailNote: readLs(LS_MAIL_NOTE, ""),
    mailIncludeStorage: readLs(LS_MAIL_INCLUDE_STORAGE, "1") !== "0",
    mailQuery: "",
    mailQueryDraft: "",
    mailSource: "all",
    mailCategory: "all",
    mailFavOnly: false,
    mailTraitFilter: "all", // "all" | "carded" | "refined"
    mailSortBy: "name", // "name" | "qty" | "weight" | "refine" | "id"
    mailPicked: {}, // "bag:uid" | "storage:sid" -> qty
    mailAnchor: null,
    mailGroupByName: readLs(LS_GROUP_BY_NAME, "1") !== "0",
    mailExpandedGroups: new Set(),
    mailClaimReturnable: false,
    mailPartialOpenId: null,
    mailPartialQty: {},
    mailRunning: false,
    mailCancelled: false,
    mailProgressText: "",
    // Modals / busy / toast
    busy: false,
    statusText: "",
    statusTone: "ok",
    statusTimer: 0,
    detailModalItem: null, // { where: "storage"|"bag", item }
    guardModalOpen: false,
    pinModalOpen: false,
    pinSearchDraft: "",
    pinSearchQuery: "",
    sellConfirmModal: null, // { lines, skipped, total, fee, onConfirm }
    // Mounted DOM refs
    mountedStorageContainer: null,
    mountedStorageShell: null,
    mountedMailContainer: null,
    mountedMailShell: null,
    enhancing: false,
    observer: null,
  };

  let pointerDownInShell = false;
  let pointerDownSafetyTimer = null;
  let pendingDeferredRender = false;
  let lastRenderedSnapSig = "";

  function storageSnapshotSig(snap) {
    if (!snap || typeof snap !== "object") return "";
    const inv = Array.isArray(snap.inventory)
      ? snap.inventory.map((i) => `${i.uid}:${i.itemId}:${i.qty}:${i.locked ? 1 : 0}:${i.refine || 0}`).join(",")
      : "";
    return `${snap.character?.id ?? ""}|${snap.mapId ?? ""}|${snap.activity ?? ""}|${snap.weight ?? ""}|${snap.derived?.weightMax ?? ""}|${snap.character?.zeny ?? ""}|${inv}`;
  }

  function isEditingInShell() {
    const active = document.activeElement;
    if (!active || !/^(INPUT|TEXTAREA|SELECT)$/i.test(active.tagName)) return false;
    if (active.type === "checkbox" || active.type === "radio") return false;
    return Boolean(
      (state.mountedStorageShell?.isConnected && state.mountedStorageShell.contains(active))
      || (state.mountedMailShell?.isConnected && state.mountedMailShell.contains(active))
    );
  }

  function scheduleDeferredRender() {
    if (pointerDownInShell) {
      pendingDeferredRender = true;
      return;
    }
    renderMountedShells();
  }

  document.addEventListener("pointerdown", (e) => {
    if (e.target?.closest?.("[data-pq-storage-shell]")) {
      pointerDownInShell = true;
      clearTimeout(pointerDownSafetyTimer);
      pointerDownSafetyTimer = window.setTimeout(() => {
        pointerDownInShell = false;
        if (pendingDeferredRender) {
          pendingDeferredRender = false;
          renderMountedShells();
        }
      }, 800);
    }
  }, true);

  function releasePointerGuard() {
    if (!pointerDownInShell) return;
    clearTimeout(pointerDownSafetyTimer);
    window.setTimeout(() => {
      pointerDownInShell = false;
      if (pendingDeferredRender && !state.busy) {
        pendingDeferredRender = false;
        renderMountedShells();
      }
    }, 0);
  }

  document.addEventListener("pointerup", releasePointerGuard, true);
  document.addEventListener("pointercancel", releasePointerGuard, true);

  function setStatus(text, tone = "ok", ttlMs = 4500) {
    state.statusText = text || "";
    state.statusTone = tone || "ok";
    clearTimeout(state.statusTimer);
    if (text && ttlMs > 0) {
      state.statusTimer = window.setTimeout(() => {
        state.statusText = "";
        // Remove toast in-place instead of rebuilding the whole DOM (never eats a click in progress!)
        for (const sh of [state.mountedStorageShell, state.mountedMailShell]) {
          if (sh?.isConnected) {
            for (const el of sh.querySelectorAll(".pq-st-status")) el.remove();
          }
        }
      }, ttlMs);
    }
    renderMountedShells();
  }

  function recordRecentRecipient(name) {
    const clean = String(name || "").trim();
    if (!clean) return;
    state.recentRecipients = [clean, ...state.recentRecipients.filter((n) => n !== clean)].slice(0, 8);
    writeJsonLs(LS_RECENT_MAIL_TO, state.recentRecipients);
  }

  function ingestHeldItems(...sources) {
    const changed = mergeHeldItemsIntoMap(state.heldItemsById, ...sources);
    if (!state.catalogs) state.catalogs = { heldItemsById: state.heldItemsById };
    else if (state.catalogs.heldItemsById !== state.heldItemsById) {
      state.catalogs.heldItemsById = state.heldItemsById;
    }
    return changed;
  }

  // ── Catalog & Resource Pack Icons ────────────────────────────────────────
  async function ensureCatalogs() {
    if (state.catalogs?.dropCatalog?.items) return state.catalogs;
    if (state.catalogPromise) return state.catalogPromise;
    state.catalogPromise = (async () => {
      try {
        const res = await chrome.runtime.sendMessage({
          type: "ro-vault:get-catalogs",
          keys: ["dropCatalog", "itemDetails", "mailItems", "marketSlots", "marketWeights", "marketTowns", "equipReq", "jobLabels"],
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
      renderMountedShells();
    });
    return state.catalogPromise;
  }

  function clearNegativeIconCache() {
    for (const [id, url] of state.iconUrlCache.entries()) {
      if (!url) state.iconUrlCache.delete(id);
    }
    for (const [k, url] of state.detailArtUrlCache.entries()) {
      if (!url) state.detailArtUrlCache.delete(k);
    }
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
        const icons = collectItemIconEntriesFromPack({ baseRecord, watchEntries });
        const detailArt = collectItemDetailArtEntriesFromPack({ baseRecord, watchEntries });
        return { icons, detailArt };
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
      if (typeof getter !== "function") {
        state.iconUrlCache.set(id, "");
        return "";
      }
      const blob = getter();
      if (!blob || !blob.size) {
        state.iconUrlCache.set(id, "");
        return "";
      }
      const url = URL.createObjectURL(blob);
      state.iconUrlCache.set(id, url);
      return url;
    }
    return undefined;
  }

  async function ensureItemIconUrl(itemId) {
    const id = Number(itemId);
    if (!id) return "";
    const syncHit = resolveItemIconUrl(id);
    if (syncHit !== undefined) return syncHit || "";
    const pack = await loadLocalIconPack();
    if (!pack?.icons?.size) return "";
    return resolveItemIconUrl(id) || "";
  }

  function resolveItemDetailArtUrl(itemId, isCard) {
    const id = Number(itemId);
    if (!id) return null;
    const primaryKey = `${isCard ? "card" : "collection"}:${id}`;
    if (state.detailArtUrlCache.has(primaryKey)) {
      return state.detailArtUrlCache.get(primaryKey);
    }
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
      // Graceful fallback to small icon if no collection/card artwork exists
      const small = resolveItemIconUrl(id) || "";
      state.detailArtUrlCache.set(primaryKey, small);
      return small;
    }
    return undefined;
  }

  async function ensureItemDetailArtUrl(itemId, isCard) {
    const id = Number(itemId);
    if (!id) return "";
    const syncHit = resolveItemDetailArtUrl(id, isCard);
    if (syncHit !== undefined) return syncHit || "";
    await loadLocalIconPack();
    if (!state.detailArtPackMap && !state.iconPackMap) return "";
    return resolveItemDetailArtUrl(id, isCard) || "";
  }

  function makeItemDetailArtEl(itemId, isCard) {
    const meta = getItemMetaFromCatalog(itemId, state.catalogs);
    const iconId = meta.iconId || Number(itemId);
    const wrap = document.createElement("div");
    wrap.className = `pq-st-detail-art${isCard ? " is-card" : ""}`;
    wrap.hidden = true;

    const mountImg = (url) => {
      if (!url) {
        wrap.hidden = true;
        wrap.replaceChildren();
        return;
      }
      const img = document.createElement("img");
      img.src = url;
      img.alt = "";
      img.decoding = "async";
      img.draggable = false;
      img.addEventListener("error", () => {
        wrap.hidden = true;
        wrap.replaceChildren();
      });
      wrap.replaceChildren(img);
      wrap.hidden = false;
    };

    const cached = resolveItemDetailArtUrl(iconId, isCard);
    if (cached) {
      mountImg(cached);
    } else if (cached === undefined) {
      void ensureItemDetailArtUrl(iconId, isCard).then((url) => {
        if (!wrap.isConnected) return;
        mountImg(url);
      });
    }
    return wrap;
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
        if (freshUrl && freshUrl !== url) {
          img.src = freshUrl;
        } else {
          wrap.classList.add("is-placeholder");
          wrap.replaceChildren();
        }
      });
    });
    return img;
  }

  function hydratePendingIcons() {
    const shells = [state.mountedStorageShell, state.mountedMailShell].filter((s) => s && s.isConnected);
    for (const shell of shells) {
      for (const wrap of shell.querySelectorAll(".pq-st-ico.is-placeholder[data-pq-ico-id]")) {
        const iconId = Number(wrap.dataset.pqIcoId);
        if (!iconId) continue;
        const url = resolveItemIconUrl(iconId);
        if (!url) continue;
        wrap.classList.remove("is-placeholder");
        delete wrap.dataset.pqIcoId;
        wrap.replaceChildren(createIconImg(wrap, iconId, url));
      }
    }
  }

  function makeGuardName(name, fav, locked, title) {
    const wrap = document.createElement("span");
    wrap.className = "pq-st-guard-name";
    for (const [on, icon, label] of [[fav, "★", "已收藏"], [locked, "🔒", title || "已上鎖"]]) {
      const slot = document.createElement("span");
      if (on) {
        slot.textContent = icon;
        slot.title = label;
        slot.setAttribute("role", "img");
        slot.setAttribute("aria-label", label);
      }
      wrap.append(slot);
    }
    wrap.append(name);
    return wrap;
  }

  function makeItemIconEl(itemId, _alt = "") {
    const meta = getItemMetaFromCatalog(itemId, state.catalogs);
    const iconId = meta.iconId || Number(itemId);
    const wrap = document.createElement("span");
    wrap.className = "pq-st-ico";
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

  // ── API Helpers ──────────────────────────────────────────────────────────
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
    return state.charId || "";
  }

  async function fetchFreshSnapshot(force = false) {
    if (!force && state.snapshot?.character && state.snapshot?.inventory) return state.snapshot;
    const cid = await resolveCharId();
    if (!cid) return state.snapshot;
    try {
      const res = await fetch(`/api/characters/${encodeURIComponent(cid)}?deferCatchup=1`, {
        credentials: "same-origin",
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) return state.snapshot;
      const data = await res.json().catch(() => ({}));
      const snap = data?.view?.snapshot || data?.snapshot || null;
      ingestHeldItems(data, data?.view, snap);
      if (snap && typeof snap === "object") {
        state.snapshot = snap;
        renderMountedShells();
      }
    } catch {}
    return state.snapshot;
  }

  async function fetchStorage(force = false) {
    if (!force && state.storage) return state.storage;
    if (state.storageFetching) return state.storageFetching;
    state.storageFetching = (async () => {
      try {
        const res = await fetch("/api/storage", { credentials: "same-origin", signal: AbortSignal.timeout(12000) });
        if (!res.ok) return state.storage;
        const data = await res.json().catch(() => ({}));
        ingestHeldItems(data, data?.storage);
        if (data?.storage && typeof data.storage === "object") {
          state.storage = data.storage;
          pruneStaleSelections();
          renderMountedShells();
        }
      } catch {}
      return state.storage;
    })().finally(() => {
      state.storageFetching = null;
    });
    return state.storageFetching;
  }

  // The context menu and storage share the extension's isolated world.
  root.pqStorageGuardUpdated = (guard) => {
    state.guard = guard;
    renderMountedShells();
  };

  async function fetchGuard(force = false) {
    if (!force && state.guard && Object.keys(state.guard).length > 0) return state.guard;
    if (state.guardFetching) return state.guardFetching;
    const previous = state.guard;
    state.guardFetching = (async () => {
      try {
        const res = await fetch("/api/account/item-guard", { credentials: "same-origin", signal: AbortSignal.timeout(8000) });
        if (!res.ok) return state.guard;
        const data = await res.json().catch(() => ({}));
        if (state.guard === previous && data?.guard && typeof data.guard === "object") {
          state.guard = data.guard;
          renderMountedShells();
        }
      } catch {}
      return state.guard;
    })().finally(() => {
      state.guardFetching = null;
    });
    return state.guardFetching;
  }

  async function postGuardUpdate(payload) {
    const res = await fetch("/api/account/item-guard", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json", "x-ro-client": "1" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });
    const text = await res.text();
    let data = {};
    try { data = text ? JSON.parse(text) : {}; } catch {}
    if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
    if (data?.guard && typeof data.guard === "object") {
      state.guard = data.guard;
    }
    renderMountedShells();
    return state.guard;
  }

  async function fetchMail(force = false) {
    const cid = await resolveCharId();
    if (!cid) return state.mail;
    if (!force && state.mail && state.mailLoadedCharId === cid) return state.mail;
    if (state.mailFetching) return state.mailFetching;
    state.mailFetching = (async () => {
      try {
        const res = await fetch(`/api/characters/${encodeURIComponent(cid)}/mail`, {
          credentials: "same-origin",
          signal: AbortSignal.timeout(12000),
        });
        if (!res.ok) return state.mail;
        const data = await res.json().catch(() => ({}));
        ingestHeldItems(data, data?.mail);
        if (data && typeof data === "object") {
          state.mail = data;
          state.mailLoadedCharId = cid;
          renderMountedShells();
        }
      } catch {}
      return state.mail;
    })().finally(() => {
      state.mailFetching = null;
    });
    return state.mailFetching;
  }

  async function sendCommand(command, { maxAttempts = 2 } = {}) {
    const cid = await resolveCharId();
    if (!cid) throw new Error("無法確認目前角色 ID");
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
        const view = body?.view && typeof body.view === "object" ? body.view : null;
        const snap = view?.snapshot || body?.snapshot || null;
        ingestHeldItems(body, view, snap, body?.storage, body?.mail);
        if (snap && typeof snap === "object") {
          state.snapshot = snap;
          try {
            window.postMessage({
              source: "ro-vault-cmd-view",
              characterId: cid,
              view: view?.snapshot ? view : { snapshot: snap },
            }, window.location.origin);
          } catch {}
        }
        if (body?.storage && typeof body.storage === "object") {
          state.storage = body.storage;
        }
        if (body?.mail && typeof body.mail === "object") {
          state.mail = body.mail;
          state.mailLoadedCharId = cid;
        }
        pruneStaleSelections();
        return body;
      }
      const code = body?.error?.code || `HTTP_${res.status}`;
      const message = body?.error?.message || `HTTP ${res.status}`;
      if (attempt + 1 < maxAttempts && (RETRYABLE_CODES.has(code) || [429, 502, 503, 504].includes(res.status))) {
        await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
        continue;
      }
      throw new Error(message);
    }
    throw new Error("伺服器忙碌，請稍後再試");
  }

  function pruneStaleSelections() {
    if (state.snapshot?.inventory) {
      const bagByUid = new Map(state.snapshot.inventory.map((i) => [Number(i.uid), i]));
      for (const uidStr of Object.keys(state.depPicked)) {
        const it = bagByUid.get(Number(uidStr));
        if (!it || !(it.qty > 0)) delete state.depPicked[uidStr];
        else if (state.depPicked[uidStr] > it.qty) state.depPicked[uidStr] = it.qty;
      }
    }
    if (state.storage?.items) {
      const stBySid = new Map(state.storage.items.map((i) => [Number(i.sid), i]));
      for (const sidStr of Object.keys(state.wdPicked)) {
        const it = stBySid.get(Number(sidStr));
        if (!it || !(it.qty > 0)) delete state.wdPicked[sidStr];
        else if (state.wdPicked[sidStr] > it.qty) state.wdPicked[sidStr] = it.qty;
      }
    }
    for (const k of Object.keys(state.mailPicked)) {
      const [src, rawId] = k.split(":");
      const id = Number(rawId);
      const list = src === "storage" ? (state.storage?.items || []) : (state.snapshot?.inventory || []);
      const hit = list.find((it) => Number(src === "storage" ? it.sid : it.uid) === id);
      if (!hit || !(hit.qty > 0)) delete state.mailPicked[k];
      else if (state.mailPicked[k] > hit.qty) state.mailPicked[k] = hit.qty;
    }
  }

  function getCurrentKafraFee() {
    const mapId = String(state.snapshot?.mapId || "");
    if (!mapId || !state.storage?.fees || typeof state.storage.fees !== "object") return null;
    const f = state.storage.fees[mapId];
    return Number.isFinite(Number(f)) ? Number(f) : null;
  }

  function canUseKafraNow() {
    return getCurrentKafraFee() !== null && state.snapshot?.activity !== "dead";
  }

  function getMapDisplayName(mapId) {
    return state.catalogs?.marketTowns?.[mapId] || mapId || "—";
  }

  function getKafraTownNames() {
    const fees = state.storage?.fees;
    if (!fees || typeof fees !== "object") return "普隆德拉";
    return Object.keys(fees).map((id) => getMapDisplayName(id)).join("、") || "普隆德拉";
  }

  async function fetchSocial(force = false) {
    const cid = await resolveCharId();
    if (!cid) return state.friends;
    if (!force && state.friendsLoadedCharId === cid) return state.friends;
    if (state.socialFetching) return state.socialFetching;
    state.socialFetching = (async () => {
      try {
        const res = await fetch(`/api/characters/${encodeURIComponent(cid)}/social`, {
          credentials: "same-origin",
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) return state.friends;
        const data = await res.json().catch(() => ({}));
        const raw = Array.isArray(data?.friends) ? data.friends : [];
        state.friends = raw
          .filter((f) => f && f.name)
          .map((f) => ({
            id: f.id,
            name: String(f.name).trim(),
            mutual: Boolean(f.mutual),
            online: Boolean(f.online),
          }))
          .sort((a, b) => (Number(b.mutual) - Number(a.mutual))
            || (Number(b.online) - Number(a.online))
            || a.name.localeCompare(b.name, "zh-Hant"));
        state.friendsLoadedCharId = cid;
        renderMountedShells();
      } catch {}
      return state.friends;
    })().finally(() => {
      state.socialFetching = null;
    });
    return state.socialFetching;
  }

  async function refreshAllData() {
    state.busy = true;
    renderMountedShells();
    try {
      await Promise.all([
        ensureCatalogs(),
        fetchFreshSnapshot(true),
        fetchStorage(true),
        fetchGuard(true),
        fetchMail(true),
        fetchSocial(true),
      ]);
      setStatus("已重新整理倉庫、背包與信箱資料", "ok", 2500);
    } catch (err) {
      setStatus(`整理失敗：${err?.message || String(err)}`, "error");
    } finally {
      state.busy = false;
      renderMountedShells();
    }
  }

  // ── Actions ──────────────────────────────────────────────────────────────
  async function runStorageTransfer(direction, customItems = null) {
    if (state.busy || !canUseKafraNow()) return;
    const items = customItems || (direction === "deposit"
      ? Object.entries(state.depPicked).map(([uid, qty]) => ({ uid: Number(uid), qty }))
      : Object.entries(state.wdPicked).map(([sid, qty]) => ({ sid: Number(sid), qty })));
    if (!items.length) return;
    if (items.length > MAX_BATCH_ITEMS) {
      setStatus(`單次最多操作 ${MAX_BATCH_ITEMS} 項，請分批進行`, "error");
      return;
    }

    state.busy = true;
    renderMountedShells();
    try {
      const cmd = direction === "deposit"
        ? { type: "storageDeposit", items }
        : { type: "storageWithdraw", items };
      const body = await sendCommand(cmd, { maxAttempts: 2 });
      if (!body?.storage) await fetchStorage(true);
      if (!customItems) {
        if (direction === "deposit") state.depPicked = {};
        else state.wdPicked = {};
      } else {
        for (const it of customItems) {
          if (direction === "deposit") delete state.depPicked[it.uid];
          else delete state.wdPicked[it.sid];
        }
      }
      const totalQty = items.reduce((s, x) => s + x.qty, 0);
      setStatus(
        direction === "deposit"
          ? `已存入 ${items.length} 項（共 ${totalQty.toLocaleString()} 個）`
          : `已取出 ${items.length} 項（共 ${totalQty.toLocaleString()} 個）`,
        "ok"
      );
    } catch (err) {
      setStatus(`${direction === "deposit" ? "存入" : "取出"}失敗：${err?.message || String(err)}`, "error");
    } finally {
      state.busy = false;
      renderMountedShells();
    }
  }

  async function runZenyTransfer(action) {
    if (state.busy || !canUseKafraNow()) return;
    const amount = Math.floor(Number(String(state.zenyInput || "").replace(/,/g, "")));
    if (!Number.isInteger(amount) || amount <= 0) {
      setStatus("請輸入大於 0 的 Zeny 金額", "error");
      return;
    }
    state.busy = true;
    renderMountedShells();
    try {
      const body = await sendCommand({ type: "storageZeny", action, amount }, { maxAttempts: 1 });
      if (!body?.storage) await fetchStorage(true);
      state.zenyInput = "";
      setStatus(`已${action === "deposit" ? "存入" : "取出"} ${amount.toLocaleString()} Zeny`, "ok");
    } catch (err) {
      setStatus(`Zeny ${action === "deposit" ? "存入" : "取出"}失敗：${err?.message || String(err)}`, "error");
    } finally {
      state.busy = false;
      renderMountedShells();
    }
  }

  async function runBulkLock(where, entries, locked) {
    if (state.busy || !entries.length) return;
    const individualIds = [];
    const typeIds = new Set();
    for (const e of entries) {
      if (isIndividuallyLockable(e.meta)) {
        if (Boolean(e.item.locked) !== locked) individualIds.push(e.key);
      } else {
        const curTypeLocked = Boolean(Array.isArray(state.guard?.lock) && state.guard.lock.includes(Number(e.item.itemId)));
        if (curTypeLocked !== locked) typeIds.add(Number(e.item.itemId));
      }
    }
    const total = individualIds.length + typeIds.size;
    if (total === 0) {
      setStatus(locked ? "目前顯示的道具都已經上鎖" : "目前顯示的道具都已解鎖", "ok", 2500);
      return;
    }
    const ok = window.confirm(
      locked
        ? `要把目前顯示的 ${total} 項道具全部上鎖嗎？\n（上鎖後不能賣店、丟棄、擺攤、交易、寄信或精煉）`
        : `要把目前顯示的 ${total} 項道具全部解鎖嗎？`
    );
    if (!ok) return;

    state.busy = true;
    renderMountedShells();
    try {
      for (let i = 0; i < individualIds.length; i += MAX_BATCH_ITEMS) {
        const slice = individualIds.slice(i, i + MAX_BATCH_ITEMS);
        const cmd = where === "bag"
          ? { type: "lockMany", uids: slice, locked }
          : { type: "lockMany", sids: slice, locked };
        const body = await sendCommand(cmd, { maxAttempts: 1 });
        if (where === "storage" && !body?.storage) await fetchStorage(true);
      }
      if (typeIds.size > 0) {
        await postGuardUpdate({ op: "lock", ids: [...typeIds], on: locked });
      }
      setStatus(`已${locked ? "上鎖" : "解鎖"} ${total} 項道具`, "ok");
    } catch (err) {
      setStatus(`批次${locked ? "上鎖" : "解鎖"}失敗：${err?.message || String(err)}`, "error");
    } finally {
      state.busy = false;
      renderMountedShells();
    }
  }

  async function runPurifyOre(toId, qty) {
    if (state.busy || !(qty > 0)) return;
    state.busy = true;
    renderMountedShells();
    try {
      const body = await sendCommand({ type: "purifyOre", itemId: toId, qty, where: "storage" }, { maxAttempts: 1 });
      if (!body?.storage) await fetchStorage(true);
      const m = getItemMetaFromCatalog(toId, state.catalogs);
      setStatus(`已在倉庫合成 ${m.name} ×${qty}`, "ok");
    } catch (err) {
      setStatus(`原石合成失敗：${err?.message || String(err)}`, "error");
    } finally {
      state.busy = false;
      renderMountedShells();
    }
  }

  async function runBuyback(id) {
    if (state.busy || !canUseKafraNow()) return;
    state.busy = true;
    renderMountedShells();
    try {
      const body = await sendCommand({ type: "storageSellUndo", id }, { maxAttempts: 1 });
      if (!body?.storage) await fetchStorage(true);
      setStatus("已買回倉庫", "ok");
    } catch (err) {
      setStatus(`買回失敗：${err?.message || String(err)}`, "error");
    } finally {
      state.busy = false;
      renderMountedShells();
    }
  }

  async function runClaimSingleMail(mailId, opts = {}) {
    if (state.busy || !canUseKafraNow()) return;
    state.busy = true;
    renderMountedShells();
    try {
      const cmd = {
        type: "mailClaim",
        id: mailId,
        ...(opts.toStorage ? { toStorage: true } : {}),
        ...(Array.isArray(opts.items) && opts.items.length ? { items: opts.items } : {}),
      };
      const body = await sendCommand(cmd, { maxAttempts: 2 });
      if (!body?.storage && opts.toStorage) await fetchStorage(true);
      if (!body?.mail) await fetchMail(true);
      state.mailPartialOpenId = null;
      setStatus(opts.toStorage ? "已領進倉庫" : "已領到背包", "ok");
    } catch (err) {
      setStatus(`領取失敗：${err?.message || String(err)}`, "error");
    } finally {
      state.busy = false;
      renderMountedShells();
    }
  }

  async function runReturnMail(mailId, fromName) {
    if (state.busy) return;
    if (!window.confirm(`確定要把這封信退回給「${fromName}」嗎？\n退回後對方可以立刻取回，你就不能再領了。`)) return;
    state.busy = true;
    renderMountedShells();
    try {
      const body = await sendCommand({ type: "mailReturn", id: mailId }, { maxAttempts: 1 });
      if (!body?.mail) await fetchMail(true);
      setStatus(`已退回給 ${fromName}`, "ok");
    } catch (err) {
      setStatus(`退回失敗：${err?.message || String(err)}`, "error");
    } finally {
      state.busy = false;
      renderMountedShells();
    }
  }

  async function runClaimAllToStorage() {
    if (state.busy || state.mailRunning || !canUseKafraNow()) return;
    const { mails } = listClaimableMails(state.mail, { includeReturnable: state.mailClaimReturnable });
    if (!mails.length) return;
    state.mailRunning = true;
    state.mailCancelled = false;
    let claimed = 0;
    try {
      for (let i = 0; i < mails.length; i += 1) {
        if (state.mailCancelled) break;
        state.mailProgressText = `收信中（${i + 1} / ${mails.length} 封）…`;
        renderMountedShells();
        await sendCommand({ type: "mailClaim", id: mails[i].id, toStorage: true }, { maxAttempts: 2 });
        claimed += 1;
        if (i < mails.length - 1 && !state.mailCancelled) {
          await new Promise((r) => setTimeout(r, 140));
        }
      }
      await Promise.all([fetchStorage(true), fetchMail(true)]);
      setStatus(
        state.mailCancelled
          ? `已停止收信（共收進倉庫 ${claimed} 封）`
          : `已全部收進倉庫（共 ${claimed} 封）`,
        "ok"
      );
    } catch (err) {
      await Promise.all([fetchStorage(true), fetchMail(true)]);
      setStatus(`收信中斷（已收 ${claimed} 封）：${err?.message || String(err)}`, "error");
    } finally {
      state.mailRunning = false;
      state.mailCancelled = false;
      state.mailProgressText = "";
      renderMountedShells();
    }
  }

  async function runBatchMailSend() {
    if (state.busy || state.mailRunning || !canUseKafraNow()) return;
    const mailable = listMailableEntries(state.snapshot, state.storage, state.catalogs, {
      includeStorage: state.mailIncludeStorage,
    });
    const byKey = new Map(mailable.map((e) => [e.key, e]));
    const selectedEntries = Object.entries(state.mailPicked)
      .map(([k, qty]) => {
        const e = byKey.get(k);
        return e && qty > 0 ? { ...e, qty: Math.min(qty, e.item.qty) } : null;
      })
      .filter(Boolean);

    const fee = getCurrentKafraFee();
    const plan = simulateFullMailPlan(state.snapshot, state.storage, selectedEntries, {
      recipient: state.mailTo,
      note: state.mailNote,
      mailFee: Number(state.mail?.fee ?? 0),
      storageFee: fee,
      maxItems: Number(state.mail?.maxItems ?? DEFAULT_MAX_MAIL_ITEMS),
      maxNote: Number(state.mail?.maxNote ?? 200),
      catalogs: state.catalogs,
    });
    if (!plan.ok) {
      setStatus(plan.error || "無法建立寄信計畫", "error");
      return;
    }

    const waveDesc = plan.storageWaveCount > 0 ? `（含倉庫自動分 ${plan.storageWaveCount} 波領出）` : "";
    const confirmMsg = `確定要寄給「${plan.recipient}」共 ${plan.itemCount} 項物品（分 ${plan.mailCount} 封信${waveDesc}）嗎？\n總費用：${plan.totalFee.toLocaleString()} Zeny\n寄出後無法主動收回，對方 ${state.mail?.ttlDays ?? 7} 天未領或退回才可取回。`;
    if (!window.confirm(confirmMsg)) return;

    recordRecentRecipient(plan.recipient);
    writeLs(LS_MAIL_NOTE, plan.note);

    state.mailRunning = true;
    state.mailCancelled = false;
    let sentMails = 0;
    const perMailCap = Number(state.mail?.maxItems ?? DEFAULT_MAX_MAIL_ITEMS);

    try {
      // 1. Send bag batches first (frees bag weight & slots for storage waves!)
      for (let i = 0; i < plan.bagBatches.length; i += 1) {
        if (state.mailCancelled) break;
        const batch = plan.bagBatches[i];
        state.mailProgressText = `寄送背包信件（${sentMails + 1} / ${plan.mailCount} 封）…`;
        renderMountedShells();
        await sendCommand({
          type: "mailSend",
          to: plan.recipient,
          note: plan.note,
          items: batch.map((b) => ({ uid: b.uid, qty: b.qty })),
        }, { maxAttempts: 1 });
        sentMails += 1;
        for (const b of batch) delete state.mailPicked[`bag:${b.uid}`];
        if (!state.mailCancelled) await new Promise((r) => setTimeout(r, 150));
      }

      // 2. Withdraw storage waves dynamically & send each wave's items
      let remainingStorage = selectedEntries
        .filter((e) => e.source === "storage")
        .map((e) => {
          const nonStackableSet = new Set(state.catalogs?.mailItems?.nonStackableIds || []);
          return {
            sid: e.item.sid,
            itemId: e.item.itemId,
            qty: e.qty,
            item: e.item,
            stackable: isStackableStorageItem(e.item, e.meta, nonStackableSet),
          };
        });

      let waveIdx = 0;
      while (remainingStorage.length > 0 && !state.mailCancelled) {
        waveIdx += 1;
        await Promise.all([fetchFreshSnapshot(true), fetchStorage(true)]);
        const wave = planNextStorageMailWave(state.snapshot, state.storage, remainingStorage, state.catalogs);
        if (!wave.withdraw.length) {
          throw new Error(wave.blockedReason || "剩餘負重不足以領出下一波倉庫物品");
        }
        state.mailProgressText = `倉庫領出第 ${waveIdx} 波（${wave.withdraw.length} 項）…`;
        renderMountedShells();
        const beforeInv = (state.snapshot?.inventory || []).map((x) => ({ ...x }));
        const wdBody = await sendCommand({
          type: "storageWithdraw",
          items: wave.withdraw.map((w) => ({ sid: w.sid, qty: w.qty })),
        }, { maxAttempts: 1 });
        if (!wdBody?.storage) await fetchStorage(true);
        const afterInv = state.snapshot?.inventory || [];
        const matched = matchWithdrawnForMail(beforeInv, afterInv, wave.withdraw);

        for (let i = 0; i < matched.length; i += perMailCap) {
          if (state.mailCancelled) break;
          const chunk = matched.slice(i, i + perMailCap);
          state.mailProgressText = `寄送倉庫物品（${sentMails + 1} / ${plan.mailCount} 封）…`;
          renderMountedShells();
          await sendCommand({
            type: "mailSend",
            to: plan.recipient,
            note: plan.note,
            items: chunk.map((c) => ({ uid: c.uid, qty: c.qty })),
          }, { maxAttempts: 1 });
          sentMails += 1;
          await new Promise((r) => setTimeout(r, 150));
        }

        for (const w of wave.withdraw) {
          const curLeft = (state.mailPicked[`storage:${w.sid}`] || 0) - w.qty;
          if (curLeft > 0) state.mailPicked[`storage:${w.sid}`] = curLeft;
          else delete state.mailPicked[`storage:${w.sid}`];
        }
        remainingStorage = wave.remaining;
      }

      await Promise.all([fetchFreshSnapshot(true), fetchStorage(true), fetchMail(true)]);
      setStatus(
        state.mailCancelled
          ? `已停止寄信（已寄出 ${sentMails} 封）`
          : `已寄出全部 ${sentMails} 封信給「${plan.recipient}」`,
        "ok",
        6000
      );
    } catch (err) {
      await Promise.all([fetchFreshSnapshot(true), fetchStorage(true), fetchMail(true)]);
      setStatus(`寄信中斷（已寄 ${sentMails} 封）：${err?.message || String(err)}`, "error", 8000);
    } finally {
      state.mailRunning = false;
      state.mailCancelled = false;
      state.mailProgressText = "";
      renderMountedShells();
    }
  }

  // ── Drag-Paint Multi-Select Engine (60fps in-place DOM highlight, zero jank) ──
  const dragRegistry = new Map(); // listKind -> { container, entries, pickedMap, maxItems, canPick, setAnchor }
  let dragSession = null;
  let suppressClickUntil = 0;

  function syncListDragVisuals(reg) {
    if (!reg?.container) return;
    for (const rowEl of reg.container.querySelectorAll("[data-pq-sel-key]")) {
      const k = rowEl.dataset.pqSelKey;
      const picked = Object.prototype.hasOwnProperty.call(reg.pickedMap, k);
      rowEl.classList.toggle("is-picked", picked);
      const cb = rowEl.querySelector(":scope > .pq-st-cb");
      if (cb) cb.checked = picked;
    }
  }

  function applyDragHoverRow(rowEl) {
    if (!dragSession || !rowEl) return;
    const listKind = rowEl.dataset.pqSelList;
    const key = rowEl.dataset.pqSelKey;
    if (!listKind || listKind !== dragSession.listKind || !key) return;
    if (rowEl.dataset.pqSelDisabled === "1") return;
    const reg = dragRegistry.get(listKind);
    if (!reg) return;

    if (key === dragSession.lastKey && dragSession.active) return;
    if (!dragSession.active) {
      if (key === dragSession.startKey) return;
      dragSession.active = true;
      document.body.classList.add("pq-st-dragging");
    }
    const changed = pickRangeSelection(
      reg.entries,
      reg.pickedMap,
      dragSession.lastKey,
      key,
      dragSession.targetChecked,
      { maxItems: reg.maxItems, canPick: reg.canPick, getDefaultQty: reg.getDefaultQty }
    );
    dragSession.lastKey = key;
    if (changed) {
      dragSession.changed = true;
      syncListDragVisuals(reg);
    }
  }

  document.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.pointerType === "touch" || state.busy || state.mailRunning) return;
    if (e.target?.closest?.("button, select, a, input:not(.pq-st-cb)")) return;
    const rowEl = e.target?.closest?.("[data-pq-sel-key]");
    if (!rowEl || rowEl.dataset.pqSelDisabled === "1") return;
    const listKind = rowEl.dataset.pqSelList;
    const key = rowEl.dataset.pqSelKey;
    const reg = dragRegistry.get(listKind);
    if (!reg) return;
    const isPicked = Object.prototype.hasOwnProperty.call(reg.pickedMap, key);
    dragSession = {
      listKind,
      startKey: key,
      lastKey: key,
      targetChecked: !isPicked,
      active: false,
      changed: false,
    };
  }, true);

  document.addEventListener("pointermove", (e) => {
    if (!dragSession) return;
    if ((e.buttons & 1) === 0) {
      // Mouse button released outside window
      const wasActive = dragSession.active;
      dragSession = null;
      document.body.classList.remove("pq-st-dragging");
      if (wasActive) renderMountedShells();
      return;
    }
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const rowEl = el?.closest?.("[data-pq-sel-key]");
    if (rowEl) applyDragHoverRow(rowEl);
  }, true);

  function finishDragSession() {
    if (!dragSession) return;
    const sess = dragSession;
    dragSession = null;
    document.body.classList.remove("pq-st-dragging");
    if (sess.active) {
      suppressClickUntil = Date.now() + 90;
      const reg = dragRegistry.get(sess.listKind);
      if (reg?.setAnchor) reg.setAnchor(sess.lastKey);
      renderMountedShells();
    }
  }

  document.addEventListener("pointerup", finishDragSession, true);
  document.addEventListener("pointercancel", finishDragSession, true);

  function savePinnedItemIds(nextIds) {
    state.pinnedItemIds = normalizePinnedItemIds(nextIds);
    writeJsonLs(LS_PINNED_ITEMS, state.pinnedItemIds);
  }

  function handleTogglePinnedItems(itemIds, displayName = "") {
    const targets = normalizePinnedItemIds(Array.isArray(itemIds) ? itemIds : [itemIds]);
    if (!targets.length) return;
    const prevSet = new Set(state.pinnedItemIds);
    const wasAllPinned = targets.every((id) => prevSet.has(id));
    savePinnedItemIds(togglePinnedItemIds(state.pinnedItemIds, targets));
    const label = displayName || getItemMetaFromCatalog(targets[0], state.catalogs).name;
    setStatus(wasAllPinned ? `已取消置頂「${label}」` : `已置頂「${label}」至倉庫最上方`, "ok", 2200);
    renderMountedShells();
  }

  // ── UI Builders ──────────────────────────────────────────────────────────
  function renderItemRow(entry, {
    where, // "bag" | "storage"
    pickedMap,
    entriesOrder,
    canAct,
    sellMode,
    inGroup = false,
  }) {
    const key = entry.key;
    let isPicked = Object.prototype.hasOwnProperty.call(pickedMap, key);
    const defaultPickQty = defaultPickQtyForStorage(where, sellMode, entry.item);
    const pickedQty = isPicked ? pickedMap[key] : defaultPickQty;
    const sellCheck = where === "storage" && sellMode
      ? evaluateStorageSellItem(state.snapshot?.character, state.guard, entry.item, pickedQty, entry.meta)
      : null;
    const sellBlocked = where === "storage" && sellMode && !sellCheck?.ok;
    const rowDisabled = !canAct || sellBlocked;

    const row = document.createElement("div");
    row.className = `pq-st-row${isPicked ? " is-picked" : ""}${where === "storage" && entry.isPinned ? " is-pinned" : ""}${inGroup ? " is-sub" : ""}${sellBlocked ? " is-muted" : ""}`;
    row.dataset.pqSelList = where;
    row.dataset.pqSelKey = String(key);
    row.dataset.pqItemId = String(entry.item.itemId);
    row.dataset.pqItemName = entry.meta.name;
    row.dataset.pqItemWhere = where;
    if (entry.refine > 0) row.dataset.pqItemRefine = String(entry.refine);
    if (rowDisabled) row.dataset.pqSelDisabled = "1";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.className = "pq-st-cb";
    cb.checked = isPicked;
    cb.disabled = rowDisabled || state.busy;
    const toggleThis = (shiftKey) => {
      if (Date.now() < suppressClickUntil) return;
      if (rowDisabled || state.busy) return;
      const anchor = where === "bag" ? state.depAnchor : state.wdAnchor;
      const canPickFn = (target) => {
        if (where === "storage" && sellMode) {
          return evaluateStorageSellItem(state.snapshot?.character, state.guard, target.item, target.item.qty, target.meta).ok;
        }
        return true;
      };
      const defaultQtyFn = (target) => defaultPickQtyForStorage(where, sellMode, target.item);
      if (shiftKey && anchor != null) {
        pickRangeSelection(entriesOrder, pickedMap, anchor, key, !isPicked, {
          maxItems: MAX_BATCH_ITEMS,
          canPick: canPickFn,
          getDefaultQty: defaultQtyFn,
        });
        if (where === "bag") state.depAnchor = key;
        else state.wdAnchor = key;
        renderMountedShells();
        return;
      }
      if (where === "bag") state.depAnchor = key;
      else state.wdAnchor = key;
      if (isPicked) {
        delete pickedMap[key];
      } else if (Object.keys(pickedMap).length < MAX_BATCH_ITEMS) {
        pickedMap[key] = defaultPickQty;
      } else {
        setStatus(`一次最多勾選 ${MAX_BATCH_ITEMS} 項`, "error", 2500);
      }
      renderMountedShells();
    };
    cb.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleThis(e.shiftKey);
    });

    const main = document.createElement("div");
    main.className = "pq-st-row-main";
    main.addEventListener("click", (e) => {
      if (e.target.closest("button, input")) return;
      toggleThis(e.shiftKey);
    });

    const topLine = document.createElement("div");
    topLine.className = "pq-st-row-top";
    topLine.append(makeItemIconEl(entry.item.itemId, entry.meta.name));

    const nameEl = document.createElement("span");
    nameEl.className = "pq-st-row-name";
    nameEl.textContent = entry.label;
    nameEl.title = `${entry.label} (#${entry.item.itemId})`;
    topLine.append(makeGuardName(nameEl, entry.isFav, entry.isStrongLocked, entry.guardHit?.label));

    if (!entry.isFav && entry.guardHit && !entry.isStrongLocked) {
      const b = document.createElement("span");
      b.className = "pq-st-tag is-soft";
      b.textContent = "護";
      b.title = entry.guardHit.label;
      topLine.append(b);
    }
    if (entry.item.bound) {
      const b = document.createElement("span");
      b.className = "pq-st-tag is-soft";
      b.textContent = "綁";
      b.title = "帳號綁定（不可交易／賣店）";
      topLine.append(b);
    }
    if (where === "bag" && entry.isSupply) {
      const b = document.createElement("span");
      b.className = "pq-st-tag is-accent";
      b.textContent = "補給";
      b.title = "掛機補給設定用到的道具（全選時會自動跳過）";
      topLine.append(b);
    }
    main.append(topLine);

    if (entry.hasCards || (where === "storage" && sellMode && sellCheck)) {
      const sub = document.createElement("div");
      sub.className = "pq-st-row-sub";
      if (entry.hasCards) {
        const cTag = document.createElement("span");
        cTag.className = "pq-st-card-chip";
        cTag.textContent = `插卡：${entry.cardNames.join("、")}`;
        sub.append(cTag);
      }
      if (where === "storage" && sellMode && sellCheck) {
        const sTag = document.createElement("span");
        sTag.className = sellCheck.ok ? "pq-st-sell-gain" : "pq-st-sell-block";
        sTag.textContent = sellCheck.ok ? `賣價 ${sellCheck.gain.toLocaleString()} z` : sellCheck.error;
        sub.append(sTag);
      }
      main.append(sub);
    }

    const right = document.createElement("div");
    right.className = "pq-st-row-right";

    const direct = where === "storage" && !sellMode;
    const qtyW = document.createElement("div");
    qtyW.className = "pq-st-qty-meta";
    const qEl = document.createElement("span");
    qEl.className = "pq-st-qty";
    qEl.textContent = `×${entry.item.qty.toLocaleString()}`;
    qtyW.append(qEl);
    if (direct || (isPicked && entry.item.qty > 1)) {
      const qWrap = document.createElement("div");
      qWrap.className = "pq-st-inline-qty";
      const inp = document.createElement("input");
      inp.type = "number";
      inp.className = "pq-st-num-in";
      inp.min = "1";
      inp.max = String(entry.item.qty);
      inp.value = direct && !isPicked ? "" : String(pickedQty);
      inp.disabled = rowDisabled || state.busy;
      if (direct) {
        inp.inputMode = "numeric";
        inp.placeholder = "數量";
        inp.addEventListener("focus", () => inp.select());
        inp.addEventListener("keydown", e => {
          if (e.key !== "Enter" || e.isComposing) return;
          e.preventDefault();
          const fields = [...row.closest(".pq-st-list")?.querySelectorAll(".pq-st-num-in:enabled") || []];
          const next = fields[fields.indexOf(inp) + 1];
          if (next) next.focus();
          else inp.blur();
        });
      }
      inp.setAttribute("aria-label", `${where === "bag" ? "存入" : (sellMode ? "賣出" : "取出")}數量（1～${entry.item.qty}）`);
      inp.title = `輸入數量（1～${entry.item.qty}）`;
      inp.addEventListener("pointerdown", (e) => e.stopPropagation());
      inp.addEventListener("click", (e) => e.stopPropagation());
      const updateQty = () => {
        if (state.busy || rowDisabled) return;
        const raw = Math.floor(Number(inp.value));
        const qty = Number.isFinite(raw) ? Math.min(entry.item.qty, Math.max(0, raw)) : 0;
        if (!direct) {
          if (qty) pickedMap[key] = qty;
          return;
        }
        if (qty && !isPicked && Object.keys(pickedMap).length >= MAX_BATCH_ITEMS) {
          inp.value = "";
          setStatus(`一次最多勾選 ${MAX_BATCH_ITEMS} 項`, "error", 2500);
          return;
        }
        if (qty) pickedMap[key] = qty;
        else delete pickedMap[key];
        inp.value = qty ? String(qty) : "";
        isPicked = qty > 0;
        cb.checked = isPicked;
        row.classList.toggle("is-picked", isPicked);
        allQtyBtn.classList.toggle("is-active", qty === entry.item.qty);
        const move = right.querySelector(".pq-st-quick-move");
        if (move) {
          move.textContent = qty ? "←取" : "←取1";
          move.title = "立即取出 " + (qty || 1) + " 個";
        }
        row.dispatchEvent(new CustomEvent("pq-withdraw-change", { bubbles: true }));
      };
      inp.addEventListener("input", updateQty);
      inp.addEventListener("change", () => {
        if (direct) return;
        const v = Math.max(1, Math.min(entry.item.qty, Math.floor(Number(inp.value) || 1)));
        pickedMap[key] = v;
        inp.value = String(v);
        scheduleDeferredRender();
      });
      const allQtyBtn = document.createElement("button");
      allQtyBtn.type = "button";
      allQtyBtn.className = `pq-st-qty-all-btn${isPicked && pickedQty === entry.item.qty ? " is-active" : ""}`;
      allQtyBtn.textContent = "全部";
      allQtyBtn.title = `設為全部數量（${entry.item.qty.toLocaleString()} 個）`;
      allQtyBtn.disabled = rowDisabled || state.busy;
      allQtyBtn.addEventListener("pointerdown", (e) => e.stopPropagation());
      allQtyBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (direct) {
          inp.value = String(entry.item.qty);
          updateQty();
          return;
        }
        pickedMap[key] = entry.item.qty;
        renderMountedShells();
      });
      qWrap.append(qtyW, inp, allQtyBtn);
      right.append(qWrap);
    } else {
      right.append(qtyW);
    }

    const quickActs = document.createElement("div");
    quickActs.className = "pq-st-row-acts";

    if (where === "storage") {
      const pinBtn = document.createElement("button");
      pinBtn.type = "button";
      pinBtn.className = `pq-st-icon-btn pq-st-pin-btn${entry.isPinned ? " is-pinned" : ""}`;
      pinBtn.textContent = "頂";
      pinBtn.title = entry.isPinned ? "已置頂（點擊取消置頂）" : "置頂此道具（固定排在倉庫最上方）";
      pinBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        handleTogglePinnedItems(entry.item.itemId, entry.meta.name);
      });
      quickActs.append(pinBtn);
    }

    const infoBtn = document.createElement("button");
    infoBtn.type = "button";
    infoBtn.className = "pq-st-icon-btn";
    infoBtn.textContent = "ⓘ";
    infoBtn.title = "查看物品詳情、上鎖、收藏或置頂";
    infoBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      state.detailModalItem = { where, item: entry.item };
      renderMountedShells();
    });
    quickActs.append(infoBtn);

    if (!sellMode) {
      if (where === "bag") {
        const moveBtn = document.createElement("button");
        moveBtn.type = "button";
        moveBtn.className = "pq-st-quick-move";
        moveBtn.disabled = !canAct || state.busy;
        moveBtn.textContent = "存→";
        moveBtn.title = isPicked
          ? `立即存入已選數量（${pickedQty.toLocaleString()} 個）`
          : `一鍵存入全部（${entry.item.qty.toLocaleString()} 個）`;
        moveBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const livePicked = Object.prototype.hasOwnProperty.call(pickedMap, key);
          const liveQty = livePicked ? Math.max(1, Math.min(entry.item.qty, Math.floor(Number(pickedMap[key]) || 1))) : entry.item.qty;
          void runStorageTransfer("deposit", [{ uid: entry.item.uid, qty: liveQty }]);
        });
        quickActs.append(moveBtn);
      } else {
        const moveBtn = document.createElement("button");
        moveBtn.type = "button";
        moveBtn.className = "pq-st-quick-move";
        moveBtn.disabled = !canAct || state.busy;
        moveBtn.textContent = !isPicked ? "←取1" : "←取";
        moveBtn.title = isPicked
          ? `立即取出已選數量（${pickedQty.toLocaleString()} 個）`
          : "一鍵取出 1 件";
        moveBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const livePicked = Object.prototype.hasOwnProperty.call(pickedMap, key);
          const qtyToTake = livePicked ? Math.max(1, Math.min(entry.item.qty, Math.floor(Number(pickedMap[key]) || 1))) : 1;
          void runStorageTransfer("withdraw", [{ sid: entry.item.sid, qty: qtyToTake }]);
        });
        quickActs.append(moveBtn);

      }
    }

    right.append(quickActs);
    row.append(cb, main, right);

    return row;
  }

  function renderPaneList(container, entries, { where, pickedMap, canAct, sellMode }) {
    dragRegistry.set(where, {
      container,
      entries,
      pickedMap,
      maxItems: MAX_BATCH_ITEMS,
      canPick: (target) => {
        if (!canAct) return false;
        if (where === "storage" && sellMode) {
          return evaluateStorageSellItem(state.snapshot?.character, state.guard, target.item, target.item.qty, target.meta).ok;
        }
        return true;
      },
      getDefaultQty: (target) => defaultPickQtyForStorage(where, sellMode, target.item),
      setAnchor: (k) => {
        const numK = Number(k);
        if (where === "bag") state.depAnchor = numK;
        else state.wdAnchor = numK;
      },
    });
    container.replaceChildren();
    if (!entries.length) {
      const emp = document.createElement("div");
      emp.className = "pq-st-empty";
      emp.textContent = state.query.trim()
        ? "找不到符合搜尋條件的物品。"
        : (where === "bag" ? "此分類背包沒有可存入的物品（穿戴中的裝備不會顯示）。" : "此分類倉庫沒有物品。");
      container.append(emp);
      return;
    }

    const frag = document.createDocumentFragment();
    if (!state.groupByName) {
      for (const e of entries) {
        frag.append(renderItemRow(e, { where, pickedMap, entriesOrder: entries, canAct, sellMode }));
      }
      container.append(frag);
      return;
    }

    const groups = groupStorageEntries(entries);
    for (const g of groups) {
      if (g.entries.length === 1) {
        frag.append(renderItemRow(g.entries[0], { where, pickedMap, entriesOrder: entries, canAct, sellMode }));
        continue;
      }
      const gId = `${where}:${g.key}`;
      const isOpen = state.expandedGroups.has(gId);
      const selectableEntries = where === "storage" && sellMode
        ? g.entries.filter((e) => evaluateStorageSellItem(state.snapshot?.character, state.guard, e.item, e.item.qty, e.meta).ok)
        : g.entries;
      const pickedCount = g.entries.filter((e) => Object.prototype.hasOwnProperty.call(pickedMap, e.key)).length;

      const wrap = document.createElement("div");
      wrap.className = `pq-st-group${isOpen ? " is-open" : ""}${where === "storage" && g.anyPinned ? " is-pinned" : ""}`;

      const head = document.createElement("div");
      head.className = "pq-st-group-head";
      const grpIds = [...new Set(g.entries.map((e) => Number(e.item.itemId)).filter((n) => n > 0))];
      if (grpIds.length === 1) head.dataset.pqItemId = String(grpIds[0]);
      head.dataset.pqItemName = g.name;
      head.dataset.pqItemWhere = where;

      const gCb = document.createElement("input");
      gCb.type = "checkbox";
      gCb.className = "pq-st-cb";
      gCb.checked = selectableEntries.length > 0 && pickedCount === selectableEntries.length;
      gCb.indeterminate = pickedCount > 0 && pickedCount < selectableEntries.length;
      gCb.disabled = !canAct || state.busy || selectableEntries.length === 0;
      gCb.addEventListener("click", (e) => {
        e.stopPropagation();
        const wantCheck = pickedCount < selectableEntries.length;
        for (const itemEntry of selectableEntries) {
          if (wantCheck) {
            if (Object.keys(pickedMap).length >= MAX_BATCH_ITEMS && !(itemEntry.key in pickedMap)) break;
            pickedMap[itemEntry.key] = defaultPickQtyForStorage(where, sellMode, itemEntry.item);
          } else {
            delete pickedMap[itemEntry.key];
          }
        }
        renderMountedShells();
      });

      const toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "pq-st-group-toggle";
      toggleBtn.addEventListener("click", () => {
        if (state.expandedGroups.has(gId)) state.expandedGroups.delete(gId);
        else state.expandedGroups.add(gId);
        renderMountedShells();
      });

      const chev = document.createElement("span");
      chev.className = "pq-st-chev";
      chev.textContent = isOpen ? "▾" : "▸";
      const nm = document.createElement("span");
      nm.className = "pq-st-group-name";
      nm.textContent = g.name;
      const cnt = document.createElement("span");
      cnt.className = "pq-st-tag is-accent";
      cnt.textContent = `${g.entries.length} 件`;
      toggleBtn.append(chev, makeItemIconEl(g.itemId, g.name), makeGuardName(nm, g.anyFav, g.anyLocked), cnt);

      if (g.maxRefine > 0) {
        const rb = document.createElement("span");
        rb.className = "pq-st-tag is-warn";
        rb.textContent = `最高 +${g.maxRefine}`;
        toggleBtn.append(rb);
      }
      if (g.anyCarded) {
        const cb2 = document.createElement("span");
        cb2.className = "pq-st-tag is-card";
        cb2.textContent = "含卡";
        toggleBtn.append(cb2);
      }
      if (pickedCount > 0) {
        const pb = document.createElement("span");
        pb.className = "pq-st-tag is-ok";
        pb.textContent = `已選 ${pickedCount}`;
        toggleBtn.append(pb);
      }

      head.append(gCb, toggleBtn);
      if (where === "storage") {
        const gPinBtn = document.createElement("button");
        gPinBtn.type = "button";
        gPinBtn.className = `pq-st-icon-btn pq-st-pin-btn${g.anyPinned ? " is-pinned" : ""}`;
        gPinBtn.textContent = "頂";
        gPinBtn.title = g.allPinned ? "已置頂整組（點擊取消置頂）" : "置頂此組道具（固定排在倉庫最上方）";
        gPinBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          handleTogglePinnedItems(g.itemIds.length ? g.itemIds : [g.itemId], g.name);
        });
        head.append(gPinBtn);
      }
      wrap.append(head);

      if (isOpen) {
        wrap.addEventListener("pq-withdraw-change", () => {
          const count = selectableEntries.filter(e => Object.hasOwn(pickedMap, e.key)).length;
          gCb.checked = count > 0 && count === selectableEntries.length;
          gCb.indeterminate = count > 0 && count < selectableEntries.length;
        });
        const body = document.createElement("div");
        body.className = "pq-st-group-body";
        for (const e of g.entries) {
          body.append(renderItemRow(e, { where, pickedMap, entriesOrder: entries, canAct, sellMode, inGroup: true }));
        }
        wrap.append(body);
      }
      frag.append(wrap);
    }
    container.append(frag);
  }

  function buildSearchBar({
    draftValue = "",
    activeQuery = "",
    placeholder = "",
    focusKey = "",
    onDraftChange,
    onCommit,
    onClear,
  }) {
    const group = document.createElement("div");
    group.className = "pq-st-search-group";

    const wrap = document.createElement("div");
    wrap.className = "pq-st-search-wrap";

    const inp = document.createElement("input");
    inp.type = "text";
    inp.enterKeyHint = "search";
    inp.autocomplete = "off";
    inp.spellcheck = false;
    inp.className = "pq-st-in pq-st-search";
    inp.placeholder = placeholder;
    inp.value = draftValue;
    if (focusKey) inp.dataset.pqFocusKey = focusKey;

    const clr = document.createElement("button");
    clr.type = "button";
    clr.className = "pq-st-search-clr";
    clr.textContent = "✕";
    clr.title = "清除搜尋";
    clr.hidden = !draftValue;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pq-st-btn is-primary";
    btn.textContent = "搜尋";

    let composing = false;
    const syncClearBtn = () => {
      clr.hidden = !inp.value;
    };

    inp.addEventListener("compositionstart", () => {
      composing = true;
    });
    inp.addEventListener("compositionend", () => {
      composing = false;
      onDraftChange?.(inp.value);
      syncClearBtn();
      if (inp.value === "" && activeQuery !== "") {
        onClear?.();
      }
    });
    inp.addEventListener("input", () => {
      onDraftChange?.(inp.value);
      syncClearBtn();
      if (!composing && inp.value === "" && activeQuery !== "") {
        onClear?.();
      }
    });
    inp.addEventListener("keydown", (e) => {
      if (e.isComposing || composing || e.keyCode === 229) return;
      if (e.key === "Enter") {
        e.preventDefault();
        onCommit?.(inp.value);
      } else if (e.key === "Escape" && (inp.value || activeQuery)) {
        e.preventDefault();
        onClear?.();
      }
    });
    clr.addEventListener("click", () => {
      onClear?.();
    });
    btn.addEventListener("click", () => {
      onCommit?.(inp.value);
    });

    wrap.append(inp, clr);
    group.append(wrap, btn);
    return group;
  }

  function renderStorageWorkspace(parent) {
    const snap = state.snapshot;
    const st = state.storage;
    const fee = getCurrentKafraFee();
    const canAct = canUseKafraNow();
    const supplyIds = collectSupplyItemIds(snap?.config);
    const wornUids = new Set(Object.values(snap?.equipment || {}).filter((u) => u != null).map(String));
    const bagRaw = (snap?.inventory || []).filter((it) => !wornUids.has(String(it.uid)));
    const stRaw = st?.items || [];

    const bagEntries = filterAndSortStorageItems(bagRaw, {
      keyField: "uid",
      category: state.category,
      query: state.query,
      favOnly: state.favOnly,
      lockFilter: state.lockFilter,
      traitFilter: state.traitFilter === "sellable" ? "all" : state.traitFilter,
      sortBy: state.sortBy,
      guard: state.guard,
      character: snap?.character,
      catalogs: state.catalogs,
      supplyIds,
    });
    const stEntriesAll = filterAndSortStorageItems(stRaw, {
      keyField: "sid",
      category: state.category,
      query: state.query,
      favOnly: state.favOnly,
      pinnedOnly: state.pinnedOnly,
      lockFilter: state.lockFilter,
      traitFilter: state.traitFilter,
      sortBy: state.sortBy,
      guard: state.guard,
      character: snap?.character,
      catalogs: state.catalogs,
      pinnedIds: state.pinnedItemIds,
    });
    let stEntries = stEntriesAll;
    let sellHiddenCount = 0;
    if (state.sellMode && state.sellHideUnsellable) {
      stEntries = stEntriesAll.filter((e) => evaluateStorageSellItem(snap?.character, state.guard, e.item, e.item.qty, e.meta).ok);
      sellHiddenCount = stEntriesAll.length - stEntries.length;
    }

    // 1. Compact Zeny Strip
    const zenyCard = document.createElement("div");
    zenyCard.className = "pq-st-zeny-bar";
    const zInfo = document.createElement("div");
    zInfo.className = "pq-st-zeny-info";
    const stZ = Number(st?.zeny ?? 0);
    const bgZ = Number(snap?.character?.zeny ?? 0);
    zInfo.innerHTML = `<span class="pq-st-zeny-lbl">倉庫 Zeny</span><b>${stZ.toLocaleString()}</b><span class="pq-st-zeny-sep">／</span><span class="pq-st-zeny-lbl">身上</span><b>${bgZ.toLocaleString()}</b>`;

    const zControls = document.createElement("div");
    zControls.className = "pq-st-zeny-ctrls";
    const zIn = document.createElement("input");
    zIn.type = "text";
    zIn.inputMode = "numeric";
    zIn.className = "pq-st-in pq-st-zeny-in";
    zIn.placeholder = "輸入 Zeny 金額";
    zIn.value = state.zenyInput;
    zIn.disabled = !canAct || state.busy;
    zIn.addEventListener("input", () => {
      state.zenyInput = zIn.value.replace(/[^\d,]/g, "");
    });

    const addZPreset = (label, valFn) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "pq-st-mini-pill";
      b.textContent = label;
      b.disabled = !canAct || state.busy;
      b.addEventListener("click", () => {
        const v = Math.max(0, Math.floor(valFn()));
        state.zenyInput = v > 0 ? String(v) : "";
        renderMountedShells();
      });
      zControls.append(b);
    };
    zControls.append(zIn);
    addZPreset("10萬", () => 100000);
    addZPreset("100萬", () => 1000000);
    addZPreset("身上全", () => Math.max(0, bgZ - (fee ?? 0)));
    addZPreset("倉庫全", () => stZ);

    const depZBtn = document.createElement("button");
    depZBtn.type = "button";
    depZBtn.className = "pq-st-btn is-primary";
    depZBtn.textContent = "存入 Zeny";
    depZBtn.disabled = !canAct || state.busy;
    depZBtn.addEventListener("click", () => void runZenyTransfer("deposit"));

    const wdZBtn = document.createElement("button");
    wdZBtn.type = "button";
    wdZBtn.className = "pq-st-btn";
    wdZBtn.textContent = "取出 Zeny";
    wdZBtn.disabled = !canAct || state.busy || stZ <= 0;
    wdZBtn.addEventListener("click", () => void runZenyTransfer("withdraw"));

    zControls.append(depZBtn, wdZBtn);
    zenyCard.append(zInfo, zControls);
    parent.append(zenyCard);

    // 2. Shared Search, Category, Filter & Sort Toolbar
    const filterBar = document.createElement("div");
    filterBar.className = "pq-st-filter-card";

    const fTop = document.createElement("div");
    fTop.className = "pq-st-filter-top";

    const searchBar = buildSearchBar({
      draftValue: state.queryDraft,
      activeQuery: state.query,
      placeholder: "搜尋道具名稱、ID、插卡名、+精煉、洞數（按 Enter 或點搜尋）…",
      focusKey: "storage-search",
      onDraftChange: (v) => { state.queryDraft = v; },
      onCommit: (v) => {
        state.queryDraft = v;
        state.query = String(v || "").trim();
        renderMountedShells({ preserveFocusKey: "storage-search" });
      },
      onClear: () => {
        state.queryDraft = "";
        state.query = "";
        renderMountedShells({ preserveFocusKey: "storage-search" });
      },
    });

    const sortSel = document.createElement("select");
    sortSel.className = "pq-st-in pq-st-sel";
    sortSel.setAttribute("aria-label", "排序方式");
    for (const [v, lbl] of [
      ["name", "排序：名稱"],
      ["qty", "排序：數量多→少"],
      ["weight", "排序：重量重→輕"],
      ["refine", "排序：精煉／插卡"],
      ["id", "排序：道具 ID"],
    ]) {
      const o = document.createElement("option");
      o.value = v;
      o.textContent = lbl;
      if (state.sortBy === v) o.selected = true;
      sortSel.append(o);
    }
    sortSel.addEventListener("change", () => {
      state.sortBy = sortSel.value;
      writeLs(LS_SORT_BY, state.sortBy);
      renderMountedShells();
    });

    const mkFilterChip = (label, active, onClick, title = "") => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `pq-st-chip${active ? " is-active" : ""}`;
      b.textContent = label;
      if (title) b.title = title;
      b.addEventListener("click", onClick);
      return b;
    };

    const quickFilters = document.createElement("div");
    quickFilters.className = "pq-st-quick-filters";
    quickFilters.append(
      mkFilterChip(
        state.pinnedItemIds.length > 0 ? `只看置頂 (${state.pinnedItemIds.length})` : "只看置頂",
        state.pinnedOnly,
        () => { state.pinnedOnly = !state.pinnedOnly; renderMountedShells(); },
        "只顯示已設定置頂的倉庫道具"
      ),
      mkFilterChip("★ 收藏", state.favOnly, () => { state.favOnly = !state.favOnly; renderMountedShells(); }),
      mkFilterChip(
        state.lockFilter === "locked" ? "只看已鎖" : state.lockFilter === "unlocked" ? "只看未鎖" : "鎖定：全部",
        state.lockFilter !== "all",
        () => {
          state.lockFilter = state.lockFilter === "all" ? "unlocked" : state.lockFilter === "unlocked" ? "locked" : "all";
          renderMountedShells();
        },
        "點擊循環切換：全部 → 只看未鎖 → 只看已鎖"
      ),
      mkFilterChip("已插卡", state.traitFilter === "carded", () => {
        state.traitFilter = state.traitFilter === "carded" ? "all" : "carded";
        renderMountedShells();
      }),
      mkFilterChip("已精煉", state.traitFilter === "refined", () => {
        state.traitFilter = state.traitFilter === "refined" ? "all" : "refined";
        renderMountedShells();
      }),
      mkFilterChip("同名分組", state.groupByName, () => {
        state.groupByName = !state.groupByName;
        writeLs(LS_GROUP_BY_NAME, state.groupByName ? "1" : "0");
        renderMountedShells();
      }, "把相同名稱的裝備或道具折疊成同一組（比照工具頁）")
    );

    fTop.append(searchBar, sortSel, quickFilters);

    const catRow = document.createElement("div");
    catRow.className = "pq-st-cats";
    for (const c of STORAGE_CATEGORIES) {
      catRow.append(mkFilterChip(c.label, state.category === c.id, () => {
        state.category = c.id;
        renderMountedShells();
      }));
    }

    filterBar.append(fTop, catRow);
    parent.append(filterBar);

    // Narrow-screen pane switcher
    const mobileSwitch = document.createElement("div");
    mobileSwitch.className = "pq-st-mobile-switch";
    const mkMobBtn = (id, label) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `pq-st-mob-btn${state.mobilePane === id ? " is-active" : ""}`;
      b.textContent = label;
      b.addEventListener("click", () => { state.mobilePane = id; renderMountedShells(); });
      return b;
    };
    mobileSwitch.append(
      mkMobBtn("bag", `背包 (${bagEntries.length})`),
      mkMobBtn("storage", `倉庫 (${stEntries.length})`)
    );
    parent.append(mobileSwitch);

    // 3. Dual-Pane Grid: Bag (Left) ⇄ Storage (Right)
    const dual = document.createElement("div");
    dual.className = `pq-st-dual is-mob-${state.mobilePane}`;

    // ── Left Pane: Bag ──
    const bagPane = document.createElement("section");
    bagPane.className = "pq-st-pane is-bag";
    const bagHead = document.createElement("div");
    bagHead.className = "pq-st-pane-head";
    const bagTitle = document.createElement("div");
    bagTitle.className = "pq-st-pane-title";
    bagTitle.innerHTML = `<b>背包</b><span class="pq-st-count">${bagEntries.length} 項${bagRaw.length !== bagEntries.length ? ` / 共 ${bagRaw.length}` : ""}</span>`;
    const bagTools = document.createElement("div");
    bagTools.className = "pq-st-pane-tools";

    const eligibleAllBag = filterBagDepositAllEntries(bagEntries);
    const pickAllBagBtn = document.createElement("button");
    pickAllBagBtn.type = "button";
    pickAllBagBtn.className = "pq-st-mini-pill";
    pickAllBagBtn.textContent = "全選";
    pickAllBagBtn.title = "勾選目前顯示的所有非鎖定且非已設定補給道具（自動跳過已上鎖與掛機補給，最多 100 項）";
    pickAllBagBtn.disabled = !canAct || state.busy || eligibleAllBag.length === 0;
    pickAllBagBtn.addEventListener("click", () => {
      for (const e of eligibleAllBag) {
        if (Object.keys(state.depPicked).length >= MAX_BATCH_ITEMS && !(e.key in state.depPicked)) break;
        state.depPicked[e.key] = e.item.qty;
      }
      renderMountedShells();
    });

    const invBagBtn = document.createElement("button");
    invBagBtn.type = "button";
    invBagBtn.className = "pq-st-mini-pill";
    invBagBtn.textContent = "反選";
    invBagBtn.title = "反轉目前顯示清單的勾選狀態（先勾想保留的再按反選超快！）";
    invBagBtn.disabled = !canAct || state.busy || bagEntries.length === 0;
    invBagBtn.addEventListener("click", () => {
      state.depPicked = invertSelection(bagEntries, state.depPicked, { maxItems: MAX_BATCH_ITEMS });
      renderMountedShells();
    });

    const clearBagBtn = document.createElement("button");
    clearBagBtn.type = "button";
    clearBagBtn.className = "pq-st-mini-pill";
    clearBagBtn.textContent = "取消";
    clearBagBtn.disabled = Object.keys(state.depPicked).length === 0 || state.busy;
    clearBagBtn.addEventListener("click", () => { state.depPicked = {}; renderMountedShells(); });

    const lockBagBtn = document.createElement("button");
    lockBagBtn.type = "button";
    lockBagBtn.className = "pq-st-mini-pill";
    lockBagBtn.textContent = "本頁全鎖";
    lockBagBtn.disabled = state.busy || bagEntries.length === 0;
    lockBagBtn.addEventListener("click", () => void runBulkLock("bag", bagEntries, true));

    bagTools.append(pickAllBagBtn, invBagBtn, clearBagBtn, lockBagBtn);
    bagHead.append(bagTitle, bagTools);

    const bagList = document.createElement("div");
    bagList.className = "pq-st-list";
    bagList.dataset.pqScrollKey = "bag-list";
    renderPaneList(bagList, bagEntries, { where: "bag", pickedMap: state.depPicked, canAct, sellMode: false });

    const depCount = Object.keys(state.depPicked).length;
    let depQtySum = 0;
    let depWeight10 = 0;
    const bagByUid = new Map(bagRaw.map((i) => [Number(i.uid), i]));
    for (const [uidStr, q] of Object.entries(state.depPicked)) {
      const it = bagByUid.get(Number(uidStr));
      if (!it) continue;
      depQtySum += q;
      depWeight10 += toWeight10(getItemMetaFromCatalog(it.itemId, state.catalogs).weight) * q;
    }

    const bagFoot = document.createElement("div");
    bagFoot.className = "pq-st-pane-foot";
    const bagSummary = document.createElement("div");
    bagSummary.className = "pq-st-foot-meta";
    bagSummary.textContent = depCount > 0
      ? `已選 ${depCount} 項（共 ${depQtySum.toLocaleString()} 個 · 減輕 ${formatWeight(depWeight10)} 負重）`
      : "可按住拖曳滑選、Shift 連選，或按右側「存→」單項一鍵存入";
    const depBtn = document.createElement("button");
    depBtn.type = "button";
    depBtn.className = "pq-st-btn is-primary pq-st-foot-btn";
    depBtn.disabled = !canAct || state.busy || depCount === 0 || depCount > MAX_BATCH_ITEMS;
    depBtn.textContent = depCount > 0
      ? `存入倉庫 ${depCount} 項${fee != null ? `（${fee} z）` : ""}`
      : "存入倉庫";
    depBtn.addEventListener("click", () => void runStorageTransfer("deposit"));
    bagFoot.append(bagSummary, depBtn);

    bagPane.append(bagHead, bagList, bagFoot);

    // ── Right Pane: Storage ──
    const stPane = document.createElement("section");
    stPane.className = `pq-st-pane is-storage${state.sellMode ? " is-sell-mode" : ""}`;
    const stHead = document.createElement("div");
    stHead.className = "pq-st-pane-head";
    const stTitle = document.createElement("div");
    stTitle.className = "pq-st-pane-title";
    const stCap = Number(st?.capacity ?? 600);
    stTitle.innerHTML = `<b>倉庫</b><span class="pq-st-count">${stEntries.length} 項（${stRaw.length}/${stCap} 格）</span>`;

    const stTools = document.createElement("div");
    stTools.className = "pq-st-pane-tools";

    if (!state.sellMode) {
      const pickAllStBtn = document.createElement("button");
      pickAllStBtn.type = "button";
      pickAllStBtn.className = "pq-st-mini-pill";
      pickAllStBtn.textContent = "全選";
      pickAllStBtn.disabled = !canAct || state.busy || stEntries.length === 0;
      pickAllStBtn.addEventListener("click", () => {
        for (const e of stEntries) {
          if (Object.keys(state.wdPicked).length >= MAX_BATCH_ITEMS && !(e.key in state.wdPicked)) break;
          state.wdPicked[e.key] = e.item.qty;
        }
        renderMountedShells();
      });

      const pickFitBtn = document.createElement("button");
      pickFitBtn.type = "button";
      pickFitBtn.className = "pq-st-mini-pill is-active";
      pickFitBtn.textContent = "選滿負重";
      pickFitBtn.title = "依目前顯示順序自動勾選到背包剩餘負重與空格上限為止";
      pickFitBtn.disabled = !canAct || state.busy || stEntries.length === 0;
      pickFitBtn.addEventListener("click", () => {
        state.wdPicked = pickEntriesUpToCarryLimit(snap, st, stEntries, state.wdPicked, state.catalogs);
        renderMountedShells();
      });

      stTools.append(pickAllStBtn, pickFitBtn);
    } else {
      const pickSellBtn = document.createElement("button");
      pickSellBtn.type = "button";
      pickSellBtn.className = "pq-st-mini-pill is-danger";
      pickSellBtn.textContent = "勾選可賣";
      pickSellBtn.disabled = !canAct || state.busy || stEntries.length === 0;
      pickSellBtn.addEventListener("click", () => {
        state.wdPicked = {};
        for (const e of stEntries) {
          if (Object.keys(state.wdPicked).length >= MAX_BATCH_ITEMS) break;
          const sc = evaluateStorageSellItem(snap?.character, state.guard, e.item, e.item.qty, e.meta);
          if (sc.ok) state.wdPicked[e.key] = e.item.qty;
        }
        renderMountedShells();
      });
      stTools.append(pickSellBtn);
    }

    const invStBtn = document.createElement("button");
    invStBtn.type = "button";
    invStBtn.className = "pq-st-mini-pill";
    invStBtn.textContent = "反選";
    invStBtn.title = "反轉目前顯示清單的勾選狀態";
    invStBtn.disabled = !canAct || state.busy || stEntries.length === 0;
    invStBtn.addEventListener("click", () => {
      state.wdPicked = invertSelection(stEntries, state.wdPicked, {
        maxItems: MAX_BATCH_ITEMS,
        canPick: (e) => !state.sellMode || evaluateStorageSellItem(snap?.character, state.guard, e.item, e.item.qty, e.meta).ok,
        getDefaultQty: (e) => defaultPickQtyForStorage("storage", state.sellMode, e.item),
      });
      renderMountedShells();
    });

    const clearStBtn = document.createElement("button");
    clearStBtn.type = "button";
    clearStBtn.className = "pq-st-mini-pill";
    clearStBtn.textContent = "取消";
    clearStBtn.disabled = Object.keys(state.wdPicked).length === 0 || state.busy;
    clearStBtn.addEventListener("click", () => { state.wdPicked = {}; renderMountedShells(); });

    const lockStBtn = document.createElement("button");
    lockStBtn.type = "button";
    lockStBtn.className = "pq-st-mini-pill";
    lockStBtn.textContent = "本頁全鎖";
    lockStBtn.disabled = state.busy || stEntries.length === 0;
    lockStBtn.addEventListener("click", () => void runBulkLock("storage", stEntries, true));

    const sellModeBtn = document.createElement("button");
    sellModeBtn.type = "button";
    sellModeBtn.className = `pq-st-mini-pill${state.sellMode ? " is-danger-on" : ""}`;
    sellModeBtn.textContent = state.sellMode ? "離開賣出" : "賣出模式";
    sellModeBtn.disabled = !canAct || state.busy;
    sellModeBtn.addEventListener("click", () => {
      state.sellMode = !state.sellMode;
      state.wdPicked = {};
      renderMountedShells();
    });

    stTools.append(invStBtn, clearStBtn, lockStBtn, sellModeBtn);
    stHead.append(stTitle, stTools);

    if (state.sellMode) {
      const banner = document.createElement("div");
      banner.className = "pq-st-sell-banner";
      const txt = document.createElement("span");
      txt.textContent = "賣出模式：直接賣給 NPC（含高價賣出、不看負重），自動略過上鎖與受保護物品。";
      const hideLbl = document.createElement("label");
      hideLbl.className = "pq-st-sell-hide-toggle";
      const hideCb = document.createElement("input");
      hideCb.type = "checkbox";
      hideCb.checked = state.sellHideUnsellable;
      hideCb.addEventListener("change", () => {
        state.sellHideUnsellable = hideCb.checked;
        renderMountedShells();
      });
      hideLbl.append(
        hideCb,
        document.createTextNode(
          sellHiddenCount > 0 ? `隱藏不可賣出（已藏 ${sellHiddenCount} 項）` : "隱藏不可賣出"
        )
      );
      banner.append(txt, hideLbl);
      stPane.append(stHead, banner);
    } else {
      stPane.append(stHead);
    }

    const stList = document.createElement("div");
    stList.className = "pq-st-list";
    stList.dataset.pqScrollKey = "storage-list";
    renderPaneList(stList, stEntries, { where: "storage", pickedMap: state.wdPicked, canAct, sellMode: state.sellMode });

    const stFoot = document.createElement("div");
    stFoot.className = "pq-st-pane-foot";

    if (!state.sellMode) {
      const refreshWithdraw = () => {
        const foot = computeWithdrawFootprint(snap, st, state.wdPicked, state.catalogs);
        const stSummary = document.createElement("div");
        stSummary.className = `pq-st-foot-meta${foot.itemCount > 0 && !foot.fits ? " is-danger" : ""}`;
        if (foot.itemCount > 0) {
          const parts = [
            `重量 ${formatWeight(foot.addWeight10)} / 剩 ${formatWeight(foot.freeWeight10)}`,
            `格數 ${foot.needSlots} / 空 ${foot.freeSlots}`,
          ];
          if (foot.overWeight10 > 0) parts.push(`超重 ${formatWeight(foot.overWeight10)}`);
          if (foot.shortSlots > 0) parts.push(`少 ${foot.shortSlots} 格`);
          if (foot.stackOverflow) parts.push("單格超過 30,000 上限");
          stSummary.textContent = parts.join(" · ");
        } else {
          stSummary.textContent = "輸入數量自動勾選，清空取消。「全部」填滿數量，「←取」立即領出單項。";
        }

        const footActs = document.createElement("div");
        footActs.className = "pq-st-foot-acts";
        if (foot.itemCount > 0 && !foot.fits) {
          const trimBtn = document.createElement("button");
          trimBtn.type = "button";
          trimBtn.className = "pq-st-btn";
          trimBtn.textContent = "縮至可拿上限";
          trimBtn.addEventListener("click", () => {
            state.wdPicked = trimWithdrawSelectionToFitWeight(snap, st, state.wdPicked, state.catalogs);
            renderMountedShells();
          });
          footActs.append(trimBtn);
        }

        const wdBtn = document.createElement("button");
        wdBtn.type = "button";
        wdBtn.dataset.pqWdBtn = "1";
        wdBtn.className = "pq-st-btn is-primary pq-st-foot-btn";
        wdBtn.disabled = !canAct || state.busy || foot.itemCount === 0 || foot.itemCount > MAX_BATCH_ITEMS || !foot.fits;
        wdBtn.textContent = foot.itemCount > 0
          ? `取出 ${foot.itemCount} 項${fee != null ? `（${fee} z）` : ""}`
          : "從倉庫取出";
        wdBtn.addEventListener("click", () => void runStorageTransfer("withdraw"));
        footActs.append(wdBtn);
        clearStBtn.disabled = !foot.itemCount || state.busy;
        stFoot.replaceChildren(stSummary, footActs);
      };
      stList.addEventListener("pq-withdraw-change", refreshWithdraw);
      refreshWithdraw();
    } else {
      const stBySid = new Map(stRaw.map((i) => [Number(i.sid), i]));
      const sellLines = [];
      let totalGain = 0;
      let firstErr = null;
      for (const [sidStr, q] of Object.entries(state.wdPicked)) {
        const it = stBySid.get(Number(sidStr));
        if (!it) continue;
        const m = getItemMetaFromCatalog(it.itemId, state.catalogs);
        const ev = evaluateStorageSellItem(snap?.character, state.guard, it, q, m);
        if (!ev.ok) { if (!firstErr) firstErr = ev.error; continue; }
        totalGain += ev.gain;
        sellLines.push({ sid: it.sid, name: formatStorageItemLabel(it, state.catalogs), qty: q, gain: ev.gain });
      }
      const stSummary = document.createElement("div");
      stSummary.className = `pq-st-foot-meta${firstErr ? " is-danger" : ""}`;
      stSummary.textContent = firstErr
        ? `無法賣出：${firstErr}`
        : sellLines.length > 0
          ? `預計賣得 ${totalGain.toLocaleString()} Zeny（扣倉庫費 ${fee ?? 0} z，淨得 ${Math.max(0, totalGain - (fee ?? 0)).toLocaleString()} z）`
          : "請勾選要直接從倉庫賣給 NPC 的物品，或按上方「勾選可賣」";

      const sellBtn = document.createElement("button");
      sellBtn.type = "button";
      sellBtn.className = "pq-st-btn is-danger pq-st-foot-btn";
      sellBtn.disabled = !canAct || state.busy || sellLines.length === 0 || Boolean(firstErr) || sellLines.length > MAX_BATCH_ITEMS;
      sellBtn.textContent = sellLines.length > 0
        ? `直接賣掉 ${sellLines.length} 項（+${totalGain.toLocaleString()} z）`
        : "直接賣掉";
      sellBtn.addEventListener("click", () => {
        state.sellConfirmModal = {
          lines: sellLines,
          total: totalGain,
          fee: fee ?? 0,
        };
        renderMountedShells();
      });
      stFoot.append(stSummary, sellBtn);
    }

    stPane.append(stList, stFoot);
    dual.append(bagPane, stPane);
    parent.append(dual);

    // 4. Optional Ore Purification Strip
    const ores = listPurifiableOres(stRaw, state.catalogs);
    if (ores.length > 0) {
      const oreCard = document.createElement("div");
      oreCard.className = "pq-st-util-strip";
      const hd = document.createElement("span");
      hd.className = "pq-st-util-title";
      hd.textContent = "原石合成（每 5 顆換 1 顆，免手續費）";
      oreCard.append(hd);
      for (const o of ores) {
        const row = document.createElement("div");
        row.className = "pq-st-ore-row";
        const infoSp = document.createElement("span");
        infoSp.append(document.createTextNode(`${o.oreName} ×${o.oreQty.toLocaleString()} → `));
        const toB = document.createElement("b");
        toB.textContent = o.toName;
        infoSp.append(toB, document.createTextNode(`（最多 ${o.maxMake} 顆）`));
        row.append(infoSp);
        const b1 = document.createElement("button");
        b1.type = "button";
        b1.className = "pq-st-mini-pill";
        b1.textContent = "合成 1 顆";
        b1.disabled = state.busy || snap?.activity === "dead";
        b1.addEventListener("click", () => void runPurifyOre(o.toId, 1));
        const bAll = document.createElement("button");
        bAll.type = "button";
        bAll.className = "pq-st-mini-pill is-active";
        bAll.textContent = `全部合成 (${o.maxMake})`;
        bAll.disabled = state.busy || snap?.activity === "dead";
        bAll.addEventListener("click", () => void runPurifyOre(o.toId, o.maxMake));
        row.append(b1, bAll);
        oreCard.append(row);
      }
      parent.append(oreCard);
    }

    // 5. Optional Recent SellBacks Strip
    const sellBacks = Array.isArray(st?.sellBacks) ? st.sellBacks : [];
    if (sellBacks.length > 0) {
      const sbDetails = document.createElement("details");
      sbDetails.className = "pq-st-util-strip";
      const sum = document.createElement("summary");
      sum.className = "pq-st-util-title";
      sum.textContent = `最近從倉庫賣出（可買回 ${sellBacks.length} 筆）`;
      sbDetails.append(sum);
      for (const sb of sellBacks) {
        const row = document.createElement("div");
        row.className = "pq-st-ore-row";
        const isSelf = String(sb.characterId) === String(state.charId);
        const itemSummary = (sb.items || []).slice(0, 4).map((x) => `${getItemMetaFromCatalog(x.itemId, state.catalogs).name}×${x.qty}`).join("、");
        const cost = Number(sb.total || 0) + (fee ?? 0);
        const info = document.createElement("span");
        info.textContent = `${itemSummary}${(sb.items || []).length > 4 ? "…" : ""} · 買回 ${cost.toLocaleString()} z${isSelf ? "" : `（需切換至 ${sb.characterName || "原角色"}）`}`;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pq-st-mini-pill";
        btn.textContent = "買回倉庫";
        btn.disabled = !canAct || state.busy || !isSelf || (snap?.character?.zeny ?? 0) < cost;
        btn.addEventListener("click", () => void runBuyback(sb.id));
        row.append(info, btn);
        sbDetails.append(row);
      }
      parent.append(sbDetails);
    }
  }

  function formatExpiry(ms) {
    if (!ms) return "";
    try {
      return new Date(ms).toLocaleString("zh-TW", { hour12: false, month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
    } catch { return ""; }
  }

  function renderMailWorkspace(parent) {
    const mail = state.mail;
    const fee = getCurrentKafraFee();
    const canAct = canUseKafraNow();

    // ── Card 1: Inbox + One-Click Claim All to Storage (collapsible to keep fixed height clean!) ──
    const inboxList = Array.isArray(mail?.inbox) ? mail.inbox : [];
    const inboxCard = document.createElement("section");
    inboxCard.className = "pq-st-mail-card pq-st-mail-inbox-card";

    const inboxHead = document.createElement("div");
    inboxHead.className = "pq-st-pane-head";
    const claimInfo = listClaimableMails(mail, { includeReturnable: state.mailClaimReturnable });
    const inboxTitle = document.createElement("div");
    inboxTitle.className = "pq-st-pane-title";

    const canCollapseInbox = inboxList.length > 0;
    const inboxExpanded = canCollapseInbox && state.mailInboxOpen;
    if (canCollapseInbox) {
      const togBtn = document.createElement("button");
      togBtn.type = "button";
      togBtn.className = "pq-st-inbox-tog";
      togBtn.textContent = `${inboxExpanded ? "▾" : "▸"} 收信箱`;
      togBtn.addEventListener("click", () => {
        state.mailInboxOpen = !state.mailInboxOpen;
        renderMountedShells();
      });
      inboxTitle.append(togBtn);
    } else {
      const b = document.createElement("b");
      b.textContent = "收信箱";
      inboxTitle.append(b);
    }
    const cntSp = document.createElement("span");
    cntSp.className = "pq-st-count";
    cntSp.textContent = mail
      ? (claimInfo.inboxCount > 0 ? `收到 ${claimInfo.inboxCount} 封（領進倉庫免負重、免倉庫費）` : "無待領信件")
      : "讀取中…";
    inboxTitle.append(cntSp);

    const inboxTools = document.createElement("div");
    inboxTools.className = "pq-st-pane-tools";
    const refMailBtn = document.createElement("button");
    refMailBtn.type = "button";
    refMailBtn.className = "pq-st-mini-pill";
    refMailBtn.textContent = "↻ 檢查新信";
    refMailBtn.disabled = state.busy || state.mailRunning;
    refMailBtn.addEventListener("click", () => void Promise.all([fetchMail(true), fetchSocial(true)]));

    const claimAllBtn = document.createElement("button");
    claimAllBtn.type = "button";
    claimAllBtn.className = "pq-st-btn is-primary";
    claimAllBtn.textContent = claimInfo.mails.length > 0
      ? `全部收進倉庫（${claimInfo.mails.length} 封）`
      : "全部收進倉庫";
    claimAllBtn.disabled = !canAct || state.busy || state.mailRunning || claimInfo.mails.length === 0;
    claimAllBtn.addEventListener("click", () => void runClaimAllToStorage());

    inboxTools.append(refMailBtn, claimAllBtn);
    if (state.mailRunning) {
      const stopBtn = document.createElement("button");
      stopBtn.type = "button";
      stopBtn.className = "pq-st-btn is-danger";
      stopBtn.textContent = "停止";
      stopBtn.addEventListener("click", () => { state.mailCancelled = true; });
      inboxTools.append(stopBtn);
    }
    inboxHead.append(inboxTitle, inboxTools);
    inboxCard.append(inboxHead);

    if (claimInfo.returnableCount > 0) {
      const retLbl = document.createElement("label");
      retLbl.className = "pq-st-check-inline";
      const retCb = document.createElement("input");
      retCb.type = "checkbox";
      retCb.checked = state.mailClaimReturnable;
      retCb.disabled = state.mailRunning;
      retCb.addEventListener("change", () => {
        state.mailClaimReturnable = retCb.checked;
        renderMountedShells();
      });
      retLbl.append(retCb, document.createTextNode(`同時取回已退回／過期的寄出信件（${claimInfo.returnableCount} 封）`));
      inboxCard.append(retLbl);
    }

    if (inboxExpanded) {
      const ul = document.createElement("div");
      ul.className = "pq-st-mail-list";
      for (const m of inboxList) {
        const row = document.createElement("div");
        row.className = "pq-st-mail-row";
        const top = document.createElement("div");
        top.className = "pq-st-mail-row-top";
        const left = document.createElement("div");
        left.className = "pq-st-mail-meta";
        const sender = document.createElement("b");
        sender.textContent = `來自 ${m.from || "好友"}`;
        left.append(sender);
        if (m.note) {
          const noteSp = document.createElement("span");
          noteSp.className = "pq-st-mail-note";
          noteSp.textContent = `「${m.note}」`;
          left.append(noteSp);
        }
        if (m.expiresMs) {
          const exp = document.createElement("span");
          exp.className = "pq-st-count";
          exp.textContent = `${formatExpiry(m.expiresMs)} 到期`;
          left.append(exp);
        }

        const acts = document.createElement("div");
        acts.className = "pq-st-pane-tools";
        const toStBtn = document.createElement("button");
        toStBtn.type = "button";
        toStBtn.className = "pq-st-mini-pill is-active";
        toStBtn.textContent = "領進倉庫";
        toStBtn.disabled = !canAct || state.busy || state.mailRunning;
        toStBtn.addEventListener("click", () => void runClaimSingleMail(m.id, { toStorage: true }));

        const toBagBtn = document.createElement("button");
        toBagBtn.type = "button";
        toBagBtn.className = "pq-st-mini-pill";
        toBagBtn.textContent = "領到背包";
        toBagBtn.disabled = !canAct || state.busy || state.mailRunning;
        toBagBtn.addEventListener("click", () => void runClaimSingleMail(m.id, { toStorage: false }));

        const partBtn = document.createElement("button");
        partBtn.type = "button";
        partBtn.className = "pq-st-mini-pill";
        partBtn.textContent = state.mailPartialOpenId === m.id ? "收起分批" : "分批領";
        partBtn.disabled = !canAct || state.busy || state.mailRunning;
        partBtn.addEventListener("click", () => {
          if (state.mailPartialOpenId === m.id) {
            state.mailPartialOpenId = null;
          } else {
            state.mailPartialOpenId = m.id;
            state.mailPartialQty = Object.fromEntries((m.items || []).map((x) => [x.sid, x.qty]));
          }
          renderMountedShells();
        });

        const retBtn = document.createElement("button");
        retBtn.type = "button";
        retBtn.className = "pq-st-mini-pill is-danger";
        retBtn.textContent = "退回";
        retBtn.disabled = state.busy || state.mailRunning;
        retBtn.addEventListener("click", () => void runReturnMail(m.id, m.from || "寄件人"));

        acts.append(toStBtn, toBagBtn, partBtn, retBtn);
        top.append(left, acts);
        row.append(top);

        const itemsWrap = document.createElement("div");
        itemsWrap.className = "pq-st-mail-items";
        for (const it of (m.items || [])) {
          const chip = document.createElement("span");
          chip.className = "pq-st-mail-chip";
          chip.append(makeItemIconEl(it.itemId, ""));
          const t = document.createElement("span");
          const cNames = resolveCardNames(it, state.catalogs);
          t.textContent = `${formatStorageItemLabel(it, state.catalogs)}${cNames.length ? `［${cNames.join("、")}］` : ""} ×${it.qty}`;
          chip.append(t);
          itemsWrap.append(chip);
        }
        row.append(itemsWrap);

        if (state.mailPartialOpenId === m.id) {
          const pBox = document.createElement("div");
          pBox.className = "pq-st-partial-box";
          for (const it of (m.items || [])) {
            const pRow = document.createElement("label");
            pRow.className = "pq-st-partial-row";
            const nm = document.createElement("span");
            nm.textContent = formatStorageItemLabel(it, state.catalogs);
            const qIn = document.createElement("input");
            qIn.type = "number";
            qIn.className = "pq-st-num-in";
            qIn.min = "0";
            qIn.max = String(it.qty);
            qIn.value = String(state.mailPartialQty[it.sid] ?? it.qty);
            qIn.addEventListener("input", () => {
              const raw = Math.floor(Number(qIn.value));
              if (Number.isFinite(raw) && raw >= 0) {
                state.mailPartialQty[it.sid] = Math.max(0, Math.min(it.qty, raw));
              }
            });
            qIn.addEventListener("change", () => {
              const v = Math.max(0, Math.min(it.qty, Math.floor(Number(qIn.value) || 0)));
              state.mailPartialQty[it.sid] = v;
              qIn.value = String(v);
              scheduleDeferredRender();
            });
            pRow.append(nm, qIn, document.createTextNode(`/ ${it.qty}`));
            pBox.append(pRow);
          }
          const pickedPart = (m.items || [])
            .map((it) => ({ sid: it.sid, qty: state.mailPartialQty[it.sid] ?? 0 }))
            .filter((x) => x.qty > 0);
          const pActs = document.createElement("div");
          pActs.className = "pq-st-pane-tools";
          const pb1 = document.createElement("button");
          pb1.type = "button";
          pb1.className = "pq-st-mini-pill is-active";
          pb1.textContent = "選的領進倉庫";
          pb1.disabled = !pickedPart.length || state.busy;
          pb1.addEventListener("click", () => void runClaimSingleMail(m.id, { items: pickedPart, toStorage: true }));
          const pb2 = document.createElement("button");
          pb2.type = "button";
          pb2.className = "pq-st-mini-pill";
          pb2.textContent = "選的領到背包";
          pb2.disabled = !pickedPart.length || state.busy;
          pb2.addEventListener("click", () => void runClaimSingleMail(m.id, { items: pickedPart, toStorage: false }));
          pActs.append(pb1, pb2);
          pBox.append(pActs);
          row.append(pBox);
        }

        ul.append(row);
      }
      inboxCard.append(ul);
    }
    parent.append(inboxCard);

    // ── Card 2: Tools-Grade Bag + Storage Batch Mail Sender ──
    const sendCard = document.createElement("section");
    sendCard.className = "pq-st-mail-card pq-st-mail-send-card";

    const sendHead = document.createElement("div");
    sendHead.className = "pq-st-pane-head";
    const sendTitle = document.createElement("div");
    sendTitle.className = "pq-st-pane-title";
    const maxPerMail = Number(mail?.maxItems ?? DEFAULT_MAX_MAIL_ITEMS);
    sendTitle.innerHTML = `<b>快速批次寄信（支援背包＋倉庫整合）</b><span class="pq-st-count">每封最多 ${maxPerMail} 項 · 自動依負重分批領出</span>`;
    const incStLbl = document.createElement("label");
    incStLbl.className = "pq-st-sell-hide-toggle";
    const incStCb = document.createElement("input");
    incStCb.type = "checkbox";
    incStCb.checked = state.mailIncludeStorage;
    incStCb.disabled = state.mailRunning;
    incStCb.addEventListener("change", () => {
      state.mailIncludeStorage = incStCb.checked;
      writeLs(LS_MAIL_INCLUDE_STORAGE, state.mailIncludeStorage ? "1" : "0");
      if (!state.mailIncludeStorage) {
        for (const k of Object.keys(state.mailPicked)) {
          if (k.startsWith("storage:")) delete state.mailPicked[k];
        }
        if (state.mailSource === "storage") state.mailSource = "all";
      }
      renderMountedShells();
    });
    incStLbl.append(incStCb, document.createTextNode("包含倉庫物品"));
    sendHead.append(sendTitle, incStLbl);
    sendCard.append(sendHead);

    const formGrid = document.createElement("div");
    formGrid.className = "pq-st-mail-form";

    const toField = document.createElement("div");
    toField.className = "pq-st-field";
    const toLbl = document.createElement("span");
    toLbl.textContent = "收件人（互為好友・不同帳號）";
    const toCombo = document.createElement("div");
    toCombo.className = "pq-st-to-combo";
    const toIn = document.createElement("input");
    toIn.type = "text";
    toIn.className = "pq-st-in";
    toIn.maxLength = 40;
    toIn.placeholder = "輸入或選擇好友角色名稱";
    toIn.value = state.mailTo;
    toIn.dataset.pqFocusKey = "mail-to";
    toIn.disabled = state.mailRunning;
    toIn.addEventListener("input", () => {
      state.mailTo = toIn.value;
      renderMountedShells({ preserveFocusKey: "mail-to" });
    });

    const mutualFriends = state.friends.filter((f) => f.mutual);
    const otherFriends = state.friends.filter((f) => !f.mutual);
    const friendSel = document.createElement("select");
    friendSel.className = "pq-st-in pq-st-sel pq-st-friend-sel";
    friendSel.setAttribute("aria-label", "從好友名單選擇收件人");
    friendSel.disabled = state.mailRunning;
    const defOpt = document.createElement("option");
    defOpt.value = "";
    defOpt.textContent = mutualFriends.length > 0
      ? `選好友 (${mutualFriends.length})`
      : (state.friendsLoadedCharId === state.charId ? "無互相好友" : "讀取好友…");
    friendSel.append(defOpt);
    if (mutualFriends.length > 0) {
      const grp = document.createElement("optgroup");
      grp.label = "互為好友（可寄信）";
      for (const f of mutualFriends) {
        const o = document.createElement("option");
        o.value = f.name;
        o.textContent = `${f.online ? "[在線] " : ""}${f.name}`;
        if (state.mailTo.trim() === f.name) o.selected = true;
        grp.append(o);
      }
      friendSel.append(grp);
    }
    if (otherFriends.length > 0) {
      const grp2 = document.createElement("optgroup");
      grp2.label = "單向好友（須互相加好友才可寄）";
      for (const f of otherFriends) {
        const o = document.createElement("option");
        o.value = f.name;
        o.textContent = f.name;
        grp2.append(o);
      }
      friendSel.append(grp2);
    }
    friendSel.addEventListener("change", () => {
      if (friendSel.value) {
        state.mailTo = friendSel.value;
        renderMountedShells();
      }
    });
    toCombo.append(toIn, friendSel);
    toField.append(toLbl, toCombo);

    const noteField = document.createElement("label");
    noteField.className = "pq-st-field";
    noteField.innerHTML = "<span>留言（選填）</span>";
    const noteIn = document.createElement("input");
    noteIn.type = "text";
    noteIn.className = "pq-st-in";
    noteIn.maxLength = Number(mail?.maxNote ?? 200);
    noteIn.placeholder = "可留空";
    noteIn.value = state.mailNote;
    noteIn.dataset.pqFocusKey = "mail-note";
    noteIn.disabled = state.mailRunning;
    noteIn.addEventListener("input", () => {
      state.mailNote = noteIn.value;
      writeLs(LS_MAIL_NOTE, state.mailNote);
    });
    noteField.append(noteIn);
    formGrid.append(toField, noteField);
    sendCard.append(formGrid);

    // Quick friend + recent recipient pills (1-click select!)
    const quickNames = [];
    const seenNames = new Set();
    for (const f of mutualFriends) {
      if (!seenNames.has(f.name)) {
        seenNames.add(f.name);
        quickNames.push({ name: f.name, online: f.online, kind: "friend" });
      }
    }
    for (const rName of state.recentRecipients) {
      if (!seenNames.has(rName)) {
        seenNames.add(rName);
        quickNames.push({ name: rName, online: false, kind: "recent" });
      }
    }
    if (quickNames.length > 0) {
      const recRow = document.createElement("div");
      recRow.className = "pq-st-recents";
      const recLbl = document.createElement("span");
      recLbl.className = "pq-st-count";
      recLbl.textContent = "快速選擇：";
      recRow.append(recLbl);
      for (const q of quickNames.slice(0, 12)) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `pq-st-mini-pill${state.mailTo.trim() === q.name ? " is-active" : ""}`;
        if (q.online) {
          const dot = document.createElement("span");
          dot.className = "pq-st-online-dot";
          b.append(dot);
        }
        b.append(document.createTextNode(q.name));
        b.title = q.kind === "friend" ? (q.online ? "互為好友（在線）" : "互為好友") : "最近寄過";
        b.disabled = state.mailRunning;
        b.addEventListener("click", () => {
          state.mailTo = q.name;
          renderMountedShells();
        });
        recRow.append(b);
      }
      sendCard.append(recRow);
    }

    // Mail item filters (full Storage-grade search, categories, quick filters & sort!)
    const allMailable = listMailableEntries(state.snapshot, state.storage, state.catalogs, {
      includeStorage: state.mailIncludeStorage,
    });
    const mKw = state.mailQuery.trim().toLowerCase();
    const mTokens = mKw ? mKw.split(/\s+/).filter(Boolean) : [];
    const favList = Array.isArray(state.guard?.fav) ? state.guard.fav : [];
    const filteredMail = allMailable.filter((e) => {
      if (state.mailSource !== "all" && e.source !== state.mailSource) return false;
      if (state.mailCategory !== "all" && e.storageCategory !== state.mailCategory) return false;
      if (state.mailFavOnly && !favList.includes(Number(e.item.itemId))) return false;
      if (state.mailTraitFilter === "carded" && e.cardNames.length === 0) return false;
      if (state.mailTraitFilter === "refined" && !(e.refine > 0)) return false;
      if (mTokens.length > 0) {
        const hay = [
          e.label,
          e.meta.name,
          String(e.item.itemId),
          ...e.cardNames,
          e.refine > 0 ? `+${e.refine}` : "",
          e.meta.cardSlots > 0 ? `[${e.meta.cardSlots}]` : "",
        ].join(" ").toLowerCase();
        if (!mTokens.every((tk) => hay.includes(tk))) return false;
      }
      return true;
    }).sort((a, b) => {
      if (state.mailSortBy === "qty") return (b.item.qty - a.item.qty) || a.meta.name.localeCompare(b.meta.name, "zh-Hant");
      if (state.mailSortBy === "weight") return (b.totalWeight10 - a.totalWeight10) || a.meta.name.localeCompare(b.meta.name, "zh-Hant");
      if (state.mailSortBy === "refine") return (b.refine - a.refine) || (b.cardNames.length - a.cardNames.length) || a.meta.name.localeCompare(b.meta.name, "zh-Hant");
      if (state.mailSortBy === "id") return (a.item.itemId - b.item.itemId) || (a.refine - b.refine);
      return a.meta.name.localeCompare(b.meta.name, "zh-Hant") || (a.refine - b.refine);
    });

    const mkMailChip = (label, active, onClick, title = "") => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `pq-st-chip${active ? " is-active" : ""}`;
      b.textContent = label;
      if (title) b.title = title;
      b.addEventListener("click", onClick);
      return b;
    };

    const mFilterWrap = document.createElement("div");
    mFilterWrap.className = "pq-st-mail-filter-box";

    const mFilterBar = document.createElement("div");
    mFilterBar.className = "pq-st-mail-filters";

    const mqBar = buildSearchBar({
      draftValue: state.mailQueryDraft,
      activeQuery: state.mailQuery,
      placeholder: "搜尋可寄道具名稱、ID、插卡名、+精煉、洞數（按 Enter 或點搜尋）…",
      focusKey: "mail-search",
      onDraftChange: (v) => { state.mailQueryDraft = v; },
      onCommit: (v) => {
        state.mailQueryDraft = v;
        state.mailQuery = String(v || "").trim();
        renderMountedShells({ preserveFocusKey: "mail-search" });
      },
      onClear: () => {
        state.mailQueryDraft = "";
        state.mailQuery = "";
        renderMountedShells({ preserveFocusKey: "mail-search" });
      },
    });

    const mSrcSel = document.createElement("select");
    mSrcSel.className = "pq-st-in pq-st-sel";
    mSrcSel.disabled = !state.mailIncludeStorage;
    for (const [v, l] of [["all", "全部來源"], ["bag", "背包"], ["storage", "倉庫"]]) {
      const o = document.createElement("option");
      o.value = v; o.textContent = l;
      if (state.mailSource === v) o.selected = true;
      mSrcSel.append(o);
    }
    mSrcSel.addEventListener("change", () => { state.mailSource = mSrcSel.value; renderMountedShells(); });

    const mSortSel = document.createElement("select");
    mSortSel.className = "pq-st-in pq-st-sel";
    mSortSel.setAttribute("aria-label", "寄信清單排序");
    for (const [v, l] of [
      ["name", "排序：名稱"],
      ["qty", "排序：數量多→少"],
      ["weight", "排序：重量重→輕"],
      ["refine", "排序：精煉／插卡"],
      ["id", "排序：道具 ID"],
    ]) {
      const o = document.createElement("option");
      o.value = v; o.textContent = l;
      if (state.mailSortBy === v) o.selected = true;
      mSortSel.append(o);
    }
    mSortSel.addEventListener("change", () => { state.mailSortBy = mSortSel.value; renderMountedShells(); });

    const mQuickChips = document.createElement("div");
    mQuickChips.className = "pq-st-quick-filters";
    mQuickChips.append(
      mkMailChip("★ 收藏", state.mailFavOnly, () => { state.mailFavOnly = !state.mailFavOnly; renderMountedShells(); }),
      mkMailChip("已插卡", state.mailTraitFilter === "carded", () => {
        state.mailTraitFilter = state.mailTraitFilter === "carded" ? "all" : "carded";
        renderMountedShells();
      }),
      mkMailChip("已精煉", state.mailTraitFilter === "refined", () => {
        state.mailTraitFilter = state.mailTraitFilter === "refined" ? "all" : "refined";
        renderMountedShells();
      }),
      mkMailChip("同名分組", state.mailGroupByName, () => {
        state.mailGroupByName = !state.mailGroupByName;
        renderMountedShells();
      }, "同名裝備／道具折疊成同組，勾一次選整組")
    );

    mFilterBar.append(mqBar, mSrcSel, mSortSel, mQuickChips);

    const mCatRow = document.createElement("div");
    mCatRow.className = "pq-st-mail-cat-bar";
    const mCats = document.createElement("div");
    mCats.className = "pq-st-cats";
    for (const c of STORAGE_CATEGORIES) {
      mCats.append(mkMailChip(c.label, state.mailCategory === c.id, () => {
        state.mailCategory = c.id;
        renderMountedShells();
      }));
    }

    const mSelTools = document.createElement("div");
    mSelTools.className = "pq-st-pane-tools";

    const mPickAllBtn = document.createElement("button");
    mPickAllBtn.type = "button";
    mPickAllBtn.className = "pq-st-mini-pill";
    mPickAllBtn.textContent = "全選篩選";
    mPickAllBtn.disabled = state.mailRunning || filteredMail.length === 0;
    mPickAllBtn.addEventListener("click", () => {
      for (const e of filteredMail) state.mailPicked[e.key] = e.item.qty;
      renderMountedShells();
    });

    const mAdd5Btn = document.createElement("button");
    mAdd5Btn.type = "button";
    mAdd5Btn.className = "pq-st-mini-pill";
    mAdd5Btn.textContent = `+${maxPerMail}項`;
    mAdd5Btn.title = `快速加選下 ${maxPerMail} 項未選物品（剛好 1 封信）`;
    mAdd5Btn.disabled = state.mailRunning || filteredMail.length === 0;
    mAdd5Btn.addEventListener("click", () => {
      let added = 0;
      for (const e of filteredMail) {
        if (added >= maxPerMail) break;
        if (!Object.prototype.hasOwnProperty.call(state.mailPicked, e.key)) {
          state.mailPicked[e.key] = e.item.qty;
          added += 1;
        }
      }
      renderMountedShells();
    });

    const mInvBtn = document.createElement("button");
    mInvBtn.type = "button";
    mInvBtn.className = "pq-st-mini-pill";
    mInvBtn.textContent = "反選";
    mInvBtn.title = "反轉目前篩選清單的勾選狀態";
    mInvBtn.disabled = state.mailRunning || filteredMail.length === 0;
    mInvBtn.addEventListener("click", () => {
      state.mailPicked = invertSelection(filteredMail, state.mailPicked, { maxItems: 500 });
      renderMountedShells();
    });

    const mClearBtn = document.createElement("button");
    mClearBtn.type = "button";
    mClearBtn.className = "pq-st-mini-pill";
    mClearBtn.textContent = "取消";
    mClearBtn.disabled = state.mailRunning || Object.keys(state.mailPicked).length === 0;
    mClearBtn.addEventListener("click", () => { state.mailPicked = {}; renderMountedShells(); });

    mSelTools.append(mPickAllBtn, mAdd5Btn, mInvBtn, mClearBtn);
    mCatRow.append(mCats, mSelTools);
    mFilterWrap.append(mFilterBar, mCatRow);
    sendCard.append(mFilterWrap);

    // Mail item list (supports drag-paint select, Shift range select, and same-name grouping!)
    const mListEl = document.createElement("div");
    mListEl.className = "pq-st-list pq-st-mail-picker-list";
    mListEl.dataset.pqScrollKey = "mail-picker-list";
    dragRegistry.set("mail", {
      container: mListEl,
      entries: filteredMail,
      pickedMap: state.mailPicked,
      maxItems: 500,
      canPick: () => !state.mailRunning,
      setAnchor: (k) => { state.mailAnchor = k; },
    });

    const renderMailEntryRow = (e, inGroup = false) => {
      const isPicked = Object.prototype.hasOwnProperty.call(state.mailPicked, e.key);
      const curQty = isPicked ? state.mailPicked[e.key] : e.item.qty;
      const row = document.createElement("div");
      row.className = `pq-st-row${isPicked ? " is-picked" : ""}${inGroup ? " is-sub" : ""}`;
      row.dataset.pqSelList = "mail";
      row.dataset.pqSelKey = String(e.key);
      row.dataset.pqItemId = String(e.item.itemId);
      row.dataset.pqItemName = e.meta.name;
      row.dataset.pqItemWhere = e.source || "bag";
      if (e.refine > 0) row.dataset.pqItemRefine = String(e.refine);

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.className = "pq-st-cb";
      cb.checked = isPicked;
      cb.disabled = state.mailRunning;
      const toggle = (shiftKey) => {
        if (Date.now() < suppressClickUntil || state.mailRunning) return;
        if (shiftKey && state.mailAnchor != null) {
          pickRangeSelection(filteredMail, state.mailPicked, state.mailAnchor, e.key, !isPicked, { maxItems: 500 });
          state.mailAnchor = e.key;
          renderMountedShells();
          return;
        }
        state.mailAnchor = e.key;
        if (isPicked) delete state.mailPicked[e.key];
        else state.mailPicked[e.key] = e.item.qty;
        renderMountedShells();
      };
      cb.addEventListener("click", (ev) => { ev.stopPropagation(); toggle(ev.shiftKey); });

      const main = document.createElement("div");
      main.className = "pq-st-row-main";
      main.addEventListener("click", (ev) => { if (!ev.target.closest("input, button")) toggle(ev.shiftKey); });
      const top = document.createElement("div");
      top.className = "pq-st-row-top";
      top.append(makeItemIconEl(e.item.itemId, e.meta.name));
      const srcBadge = document.createElement("span");
      srcBadge.className = `pq-st-tag ${e.source === "storage" ? "is-accent" : "is-ok"}`;
      srcBadge.textContent = e.source === "storage" ? "倉庫" : "背包";
      const nm = document.createElement("span");
      nm.className = "pq-st-row-name";
      nm.textContent = e.label;
      top.append(srcBadge, nm);
      main.append(top);
      if (e.cardNames.length > 0) {
        const sub = document.createElement("div");
        sub.className = "pq-st-row-sub";
        const ct = document.createElement("span");
        ct.className = "pq-st-card-chip";
        ct.textContent = `插卡：${e.cardNames.join("、")}`;
        sub.append(ct);
        main.append(sub);
      }

      const right = document.createElement("div");
      right.className = "pq-st-row-right";
      if (isPicked && e.item.qty > 1) {
        const qIn = document.createElement("input");
        qIn.type = "number";
        qIn.className = "pq-st-num-in";
        qIn.min = "1";
        qIn.max = String(e.item.qty);
        qIn.value = String(curQty);
        qIn.disabled = state.mailRunning;
        qIn.addEventListener("click", (ev) => ev.stopPropagation());
        qIn.addEventListener("input", () => {
          const raw = Math.floor(Number(qIn.value));
          if (Number.isFinite(raw) && raw >= 1) {
            state.mailPicked[e.key] = Math.max(1, Math.min(e.item.qty, raw));
          }
        });
        qIn.addEventListener("change", () => {
          const v = Math.max(1, Math.min(e.item.qty, Math.floor(Number(qIn.value) || 1)));
          state.mailPicked[e.key] = v;
          qIn.value = String(v);
          scheduleDeferredRender();
        });
        const slash = document.createElement("span");
        slash.className = "pq-st-wt";
        slash.textContent = `/ ${e.item.qty.toLocaleString()}`;
        right.append(qIn, slash);
      } else {
        const q = document.createElement("span");
        q.className = "pq-st-qty";
        q.textContent = `×${e.item.qty.toLocaleString()}`;
        right.append(q);
      }
      row.append(cb, main, right);
      return row;
    };

    if (filteredMail.length === 0) {
      const emp = document.createElement("div");
      emp.className = "pq-st-empty";
      emp.textContent = "沒有符合篩選的可寄物品（穿戴中、上鎖、綁定、不可交易物品已自動排除）。";
      mListEl.append(emp);
    } else if (!state.mailGroupByName) {
      const frag = document.createDocumentFragment();
      for (const e of filteredMail) frag.append(renderMailEntryRow(e));
      mListEl.append(frag);
    } else {
      const frag = document.createDocumentFragment();
      const groups = groupStorageEntries(filteredMail.map((e) => ({
        ...e,
        hasCards: e.cardNames.length > 0,
        isStrongLocked: false,
        isFav: false,
        totalWeight10: toWeight10(e.meta.weight) * e.item.qty,
      })));
      for (const g of groups) {
        if (g.entries.length === 1) {
          frag.append(renderMailEntryRow(g.entries[0]));
          continue;
        }
        const gId = `mail:${g.key}`;
        const isOpen = state.mailExpandedGroups.has(gId);
        const pickedCount = g.entries.filter((e) => Object.prototype.hasOwnProperty.call(state.mailPicked, e.key)).length;
        const wrap = document.createElement("div");
        wrap.className = `pq-st-group${isOpen ? " is-open" : ""}`;
        const head = document.createElement("div");
        head.className = "pq-st-group-head";
        const mGrpIds = [...new Set(g.entries.map((e) => Number(e.item.itemId)).filter((n) => n > 0))];
        if (mGrpIds.length === 1) head.dataset.pqItemId = String(mGrpIds[0]);
        head.dataset.pqItemName = g.baseName;
        head.dataset.pqItemWhere = "mail";

        const gCb = document.createElement("input");
        gCb.type = "checkbox";
        gCb.className = "pq-st-cb";
        gCb.checked = pickedCount === g.entries.length;
        gCb.indeterminate = pickedCount > 0 && pickedCount < g.entries.length;
        gCb.disabled = state.mailRunning;
        gCb.addEventListener("click", (ev) => {
          ev.stopPropagation();
          const wantCheck = pickedCount < g.entries.length;
          for (const it of g.entries) {
            if (wantCheck) state.mailPicked[it.key] = it.item.qty;
            else delete state.mailPicked[it.key];
          }
          renderMountedShells();
        });

        const tog = document.createElement("button");
        tog.type = "button";
        tog.className = "pq-st-group-toggle";
        tog.addEventListener("click", () => {
          if (state.mailExpandedGroups.has(gId)) state.mailExpandedGroups.delete(gId);
          else state.mailExpandedGroups.add(gId);
          renderMountedShells();
        });
        const chev = document.createElement("span");
        chev.className = "pq-st-chev";
        chev.textContent = isOpen ? "▾" : "▸";
        const nm = document.createElement("span");
        nm.className = "pq-st-group-name";
        nm.textContent = g.name;
        const cnt = document.createElement("span");
        cnt.className = "pq-st-tag is-accent";
        cnt.textContent = `${g.entries.length} 項`;
        tog.append(chev, makeItemIconEl(g.itemId, g.name), nm, cnt);
        if (pickedCount > 0) {
          const pb = document.createElement("span");
          pb.className = "pq-st-tag is-ok";
          pb.textContent = `已選 ${pickedCount}`;
          tog.append(pb);
        }
        head.append(gCb, tog);
        wrap.append(head);

        if (isOpen) {
          const body = document.createElement("div");
          body.className = "pq-st-group-body";
          for (const e of g.entries) body.append(renderMailEntryRow(e, true));
          wrap.append(body);
        }
        frag.append(wrap);
      }
      mListEl.append(frag);
    }
    sendCard.append(mListEl);

    // Live Mail Plan Summary + Send Button
    const byKey = new Map(allMailable.map((e) => [e.key, e]));
    const selectedEntries = Object.entries(state.mailPicked)
      .map(([k, qty]) => {
        const e = byKey.get(k);
        return e && qty > 0 ? { ...e, qty: Math.min(qty, e.item.qty) } : null;
      })
      .filter(Boolean);

    const plan = selectedEntries.length > 0
      ? simulateFullMailPlan(state.snapshot, state.storage, selectedEntries, {
        recipient: state.mailTo,
        note: state.mailNote,
        mailFee: Number(mail?.fee ?? 0),
        storageFee: fee,
        maxItems: maxPerMail,
        maxNote: Number(mail?.maxNote ?? 200),
        catalogs: state.catalogs,
      })
      : null;

    const sendFoot = document.createElement("div");
    sendFoot.className = "pq-st-pane-foot";
    const planText = document.createElement("div");
    planText.className = `pq-st-foot-meta${plan && !plan.ok ? " is-danger" : ""}`;
    if (state.mailProgressText) {
      planText.textContent = state.mailProgressText;
    } else if (!selectedEntries.length) {
      planText.textContent = "勾選要寄出的物品（可同時跨背包與倉庫勾選），系統會自動計算封數、分波與費用。";
    } else if (plan.ok) {
      const wTxt = plan.storageWaveCount > 0 ? ` · 倉庫分 ${plan.storageWaveCount} 波領出` : "";
      planText.textContent = `預計寄給「${plan.recipient}」${plan.itemCount} 項（共 ${plan.totalQty.toLocaleString()} 個）→ 分 ${plan.mailCount} 封信${wTxt} · 總費 ${plan.totalFee.toLocaleString()} Zeny`;
    } else {
      planText.textContent = plan.error || "請檢查收件人與負重條件";
    }

    const sendActs = document.createElement("div");
    sendActs.className = "pq-st-foot-acts";
    const sendBtn = document.createElement("button");
    sendBtn.type = "button";
    sendBtn.className = "pq-st-btn is-primary pq-st-foot-btn";
    sendBtn.disabled = !canAct || state.busy || state.mailRunning || !plan?.ok;
    sendBtn.textContent = plan?.ok
      ? `寄出 ${plan.mailCount} 封信（${plan.totalFee.toLocaleString()} z）`
      : "寄出已選物品";
    sendBtn.addEventListener("click", () => void runBatchMailSend());
    sendActs.append(sendBtn);

    if (state.mailRunning) {
      const stopBtn = document.createElement("button");
      stopBtn.type = "button";
      stopBtn.className = "pq-st-btn is-danger";
      stopBtn.textContent = "停止寄信";
      stopBtn.addEventListener("click", () => { state.mailCancelled = true; });
      sendActs.append(stopBtn);
    }

    sendFoot.append(planText, sendActs);
    sendCard.append(sendFoot);
    parent.append(sendCard);

    // ── Card 3: Sent Mails (Collapsible) ──
    const sentList = Array.isArray(mail?.sent) ? mail.sent : [];
    if (sentList.length > 0) {
      const det = document.createElement("details");
      det.className = "pq-st-util-strip";
      const sum = document.createElement("summary");
      sum.className = "pq-st-util-title";
      sum.textContent = `寄出還沒被領的（${sentList.length} 封${claimInfo.returnableCount ? ` · 可取回 ${claimInfo.returnableCount} 封` : ""}）`;
      det.append(sum);
      for (const s of sentList) {
        const row = document.createElement("div");
        row.className = "pq-st-ore-row";
        const itemsText = (s.items || []).map((x) => `${formatStorageItemLabel(x, state.catalogs)}×${x.qty}`).join("、");
        const span = document.createElement("span");
        span.textContent = `給 ${s.to}：${itemsText}（${s.returnable ? "已退回／過期，可取回" : `${formatExpiry(s.expiresMs)} 到期`}）`;
        row.append(span);
        if (s.returnable) {
          const b1 = document.createElement("button");
          b1.type = "button";
          b1.className = "pq-st-mini-pill is-active";
          b1.textContent = "取回到倉庫";
          b1.disabled = !canAct || state.busy || state.mailRunning;
          b1.addEventListener("click", () => void runClaimSingleMail(s.id, { toStorage: true }));
          const b2 = document.createElement("button");
          b2.type = "button";
          b2.className = "pq-st-mini-pill";
          b2.textContent = "取回到背包";
          b2.disabled = !canAct || state.busy || state.mailRunning;
          b2.addEventListener("click", () => void runClaimSingleMail(s.id, { toStorage: false }));
          row.append(b1, b2);
        }
        det.append(row);
      }
      parent.append(det);
    }
  }

  // ── Modals (Item Detail, Guard Settings, Sell Confirmation) ──────────────
  function renderModalsInto(shell) {
    // 1. Item Detail Modal
    if (state.detailModalItem) {
      const { where, item } = state.detailModalItem;
      const meta = getItemMetaFromCatalog(item.itemId, state.catalogs);
      const isFav = Boolean(Array.isArray(state.guard?.fav) && state.guard.fav.includes(Number(item.itemId)));
      const indivLockable = isIndividuallyLockable(meta);
      const isLocked = indivLockable
        ? Boolean(item.locked)
        : Boolean(Array.isArray(state.guard?.lock) && state.guard.lock.includes(Number(item.itemId)));
      const cardNames = resolveCardNames(item, state.catalogs);
      const ocSell = computeOverchargeSellPrice(state.snapshot?.character, meta.sell);

      const bd = document.createElement("div");
      bd.className = "pq-st-modal-bd";
      bd.addEventListener("click", (e) => { if (e.target === bd) { state.detailModalItem = null; renderMountedShells(); } });
      const dlg = document.createElement("div");
      dlg.className = "pq-st-modal";

      const hd = document.createElement("div");
      hd.className = "pq-st-modal-hd";
      const hdL = document.createElement("div");
      hdL.className = "pq-st-row-top";
      hdL.append(makeItemIconEl(item.itemId, meta.name));
      const tt = document.createElement("b");
      tt.textContent = `${formatStorageItemLabel(item, state.catalogs)} ×${item.qty}`;
      hdL.append(tt);
      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "pq-st-mini-pill";
      closeBtn.textContent = "關閉 ✕";
      closeBtn.addEventListener("click", () => { state.detailModalItem = null; renderMountedShells(); });
      hd.append(hdL, closeBtn);
      dlg.append(hd);

      if (!item.unidentified) {
        dlg.append(makeItemDetailArtEl(item.itemId, meta.category === "card"));
      }

      const specs = document.createElement("div");
      specs.className = "pq-st-spec-grid";
      const addSpec = (k, v, opts = null) => {
        const c = document.createElement("div");
        c.className = `pq-st-spec-cell${opts?.full ? " is-full" : ""}`;
        const sk = document.createElement("span");
        sk.textContent = k;
        const sv = document.createElement("b");
        sv.textContent = v;
        c.append(sk, sv);
        specs.append(c);
      };
      addSpec("編號", `#${item.itemId}`);
      addSpec("來源", where === "storage" ? "卡普拉倉庫" : "背包");
      addSpec("單個重量", `${meta.weight}`);
      addSpec("賣店價", meta.noSell ? "不可販售" : `${ocSell.toLocaleString()} z`);
      if (!item.unidentified) {
        if (meta.atk) addSpec("ATK", String(meta.atk));
        if (meta.def != null && meta.category === "equipment") addSpec("DEF", String(meta.def));
        if (meta.wType && WEAPON_TYPE_LABELS[meta.wType]) addSpec("武器類型", WEAPON_TYPE_LABELS[meta.wType]);
        if (meta.wLv > 0) addSpec("武器等級", `Lv.${meta.wLv}`);
        if (meta.cardSlots > 0) addSpec("插槽", `${meta.cardSlots} 洞`);
        if (meta.category === "equipment") {
          if (meta.equipLv > 0) addSpec("裝備等級", `Lv.${meta.equipLv} 以上`);
          else if (meta.hasEquipReq) addSpec("裝備等級", "無限制");
        } else if (meta.useLv > 0) {
          addSpec("需求等級", `Lv.${meta.useLv}`);
        }
        if (meta.slots.length) addSpec("部位", meta.slots.map((s) => SLOT_LABELS[s] || s).join("／"));
        if (meta.category === "equipment" && meta.jobsLabel) {
          addSpec("可裝備職業", meta.jobsLabel, { full: true });
        }
      }
      dlg.append(specs);

      if (cardNames.length > 0) {
        const cBox = document.createElement("div");
        cBox.className = "pq-st-desc-box";
        cBox.textContent = `已鑲嵌卡片：${cardNames.join("、")}`;
        dlg.append(cBox);
      }
      if (meta.desc) {
        const dBox = document.createElement("div");
        dBox.className = "pq-st-desc-box";
        dBox.textContent = meta.desc;
        dlg.append(dBox);
      }

      const acts = document.createElement("div");
      acts.className = "pq-st-modal-acts";
      const favBtn = document.createElement("button");
      favBtn.type = "button";
      favBtn.className = `pq-st-btn${isFav ? " is-warn-on" : ""}`;
      favBtn.textContent = isFav ? "★ 取消收藏" : "☆ 加入收藏";
      favBtn.disabled = state.busy;
      favBtn.addEventListener("click", async () => {
        state.busy = true; renderMountedShells();
        try {
          await postGuardUpdate({ op: "fav", ids: [Number(item.itemId)], on: !isFav });
          setStatus(isFav ? "已取消收藏" : "★ 已加入收藏", "ok", 2500);
        } catch (err) { setStatus(`操作失敗：${err?.message || String(err)}`, "error"); }
        finally { state.busy = false; renderMountedShells(); }
      });

      const lockBtn = document.createElement("button");
      lockBtn.type = "button";
      lockBtn.className = `pq-st-btn${isLocked ? " is-danger" : ""}`;
      lockBtn.textContent = indivLockable
        ? (isLocked ? "解鎖這一件" : "鎖住這一件")
        : (isLocked ? "解除此類上鎖" : "上鎖此類道具");
      lockBtn.disabled = state.busy;
      lockBtn.addEventListener("click", async () => {
        state.busy = true; renderMountedShells();
        try {
          if (indivLockable) {
            const cmd = where === "storage"
              ? { type: "lockMany", sids: [item.sid], locked: !isLocked }
              : { type: "lockMany", uids: [item.uid], locked: !isLocked };
            const body = await sendCommand(cmd, { maxAttempts: 1 });
            if (where === "storage" && !body?.storage) await fetchStorage(true);
            item.locked = !isLocked;
          } else {
            await postGuardUpdate({ op: "lock", ids: [Number(item.itemId)], on: !isLocked });
          }
          setStatus(isLocked ? "已解鎖" : "已上鎖", "ok", 2500);
        } catch (err) { setStatus(`操作失敗：${err?.message || String(err)}`, "error"); }
        finally { state.busy = false; renderMountedShells(); }
      });
      const isPinnedItem = state.pinnedItemIds.includes(Number(item.itemId));
      const pinModalBtn = document.createElement("button");
      pinModalBtn.type = "button";
      pinModalBtn.className = `pq-st-btn${isPinnedItem ? " is-warn-on" : ""}`;
      pinModalBtn.textContent = isPinnedItem ? "取消倉庫置頂" : "置頂至倉庫上方";
      pinModalBtn.addEventListener("click", () => {
        handleTogglePinnedItems(item.itemId, meta.name);
      });

      acts.append(pinModalBtn, favBtn, lockBtn);
      dlg.append(acts);
      bd.append(dlg);
      shell.append(bd);
    }

    // 1b. Storage Pinned Items Settings Modal
    if (state.pinModalOpen) {
      const bd = document.createElement("div");
      bd.className = "pq-st-modal-bd";
      bd.addEventListener("click", (e) => {
        if (e.target === bd) {
          state.pinModalOpen = false;
          renderMountedShells();
        }
      });
      const dlg = document.createElement("div");
      dlg.className = "pq-st-modal";

      const hd = document.createElement("div");
      hd.className = "pq-st-modal-hd";
      const hdTitle = document.createElement("b");
      hdTitle.textContent = `倉庫置頂道具設定（${state.pinnedItemIds.length} 項）`;
      const cls = document.createElement("button");
      cls.type = "button";
      cls.className = "pq-st-mini-pill";
      cls.textContent = "關閉 ✕";
      cls.addEventListener("click", () => {
        state.pinModalOpen = false;
        renderMountedShells();
      });
      hd.append(hdTitle, cls);
      dlg.append(hd);

      const hint = document.createElement("p");
      hint.className = "pq-st-foot-meta";
      hint.textContent = "已置頂的道具會固定排在倉庫最上方（依下列順序），即使領光後再存回也會自動置頂。也可在倉庫每列右側點「頂」快速切換。";
      dlg.append(hint);

      // Search & add any item to pinned list
      const pinSearchBar = buildSearchBar({
        draftValue: state.pinSearchDraft,
        activeQuery: state.pinSearchQuery,
        placeholder: "搜尋道具名稱或 ID 加入置頂（按 Enter 或點搜尋）…",
        focusKey: "pin-search",
        onDraftChange: (v) => { state.pinSearchDraft = v; },
        onCommit: (v) => {
          state.pinSearchDraft = v;
          state.pinSearchQuery = String(v || "").trim();
          renderMountedShells({ preserveFocusKey: "pin-search" });
        },
        onClear: () => {
          state.pinSearchDraft = "";
          state.pinSearchQuery = "";
          renderMountedShells({ preserveFocusKey: "pin-search" });
        },
      });
      dlg.append(pinSearchBar);

      const stQtyById = new Map();
      for (const it of (state.storage?.items || [])) {
        const id = Number(it?.itemId);
        if (id > 0) stQtyById.set(id, (stQtyById.get(id) || 0) + (Number(it.qty) || 0));
      }

      if (state.pinSearchQuery) {
        const kw = state.pinSearchQuery.toLowerCase();
        const tokens = kw.split(/\s+/).filter(Boolean);
        const candMap = new Map();
        const addCand = (id) => {
          const nid = Number(id);
          if (!Number.isInteger(nid) || nid <= 0 || candMap.has(nid)) return;
          const m = getItemMetaFromCatalog(nid, state.catalogs);
          const hay = `${m.name} ${nid}`.toLowerCase();
          if (tokens.every((tk) => hay.includes(tk))) {
            candMap.set(nid, { id: nid, meta: m, stQty: stQtyById.get(nid) || 0 });
          }
        };
        for (const it of (state.storage?.items || [])) addCand(it?.itemId);
        for (const it of (state.snapshot?.inventory || [])) addCand(it?.itemId);
        for (const id of Object.keys(state.catalogs?.dropCatalog?.items || {})) addCand(id);
        for (const id of Object.keys(state.catalogs?.mailItems?.names || {})) addCand(id);
        for (const id of Object.keys(BUILTIN_CUSTOM_ITEMS)) addCand(id);
        if (/^\d+$/.test(state.pinSearchQuery)) addCand(Number(state.pinSearchQuery));

        const matches = [...candMap.values()]
          .sort((a, b) => (Number(b.stQty > 0) - Number(a.stQty > 0))
            || a.meta.name.localeCompare(b.meta.name, "zh-Hant")
            || (a.id - b.id))
          .slice(0, 20);

        const resBox = document.createElement("div");
        resBox.className = "pq-st-confirm-list pq-st-pin-results";
        if (!matches.length) {
          const emp = document.createElement("div");
          emp.className = "pq-st-empty";
          emp.textContent = "找不到符合的道具，請嘗試輸入其他關鍵字或道具編號。";
          resBox.append(emp);
        } else {
          for (const c of matches) {
            const pinnedNow = state.pinnedItemIds.includes(c.id);
            const r = document.createElement("div");
            r.className = "pq-st-pin-row";
            const left = document.createElement("div");
            left.className = "pq-st-pin-left";
            left.append(makeItemIconEl(c.id, c.meta.name));
            const nm = document.createElement("span");
            nm.className = "pq-st-pin-name";
            nm.textContent = c.meta.name;
            const idSp = document.createElement("span");
            idSp.className = "pq-st-wt";
            idSp.textContent = `#${c.id}${c.stQty > 0 ? ` · 倉×${c.stQty.toLocaleString()}` : ""}`;
            left.append(nm, idSp);
            const tBtn = document.createElement("button");
            tBtn.type = "button";
            tBtn.className = `pq-st-mini-pill${pinnedNow ? " is-active" : ""}`;
            tBtn.textContent = pinnedNow ? "已置頂" : "加入置頂";
            tBtn.addEventListener("click", () => {
              handleTogglePinnedItems(c.id, c.meta.name);
            });
            r.append(left, tBtn);
            resBox.append(r);
          }
        }
        dlg.append(resBox);
      }

      const listBox = document.createElement("div");
      listBox.className = "pq-st-confirm-list";
      if (!state.pinnedItemIds.length) {
        const emp = document.createElement("div");
        emp.className = "pq-st-empty";
        emp.textContent = "尚未設定任何置頂道具。可在上方搜尋加入，或直接在倉庫列表點每列右側的「頂」按鈕。";
        listBox.append(emp);
      } else {
        state.pinnedItemIds.forEach((id, idx) => {
          const m = getItemMetaFromCatalog(id, state.catalogs);
          const stock = stQtyById.get(id) || 0;
          const r = document.createElement("div");
          r.className = "pq-st-pin-row";

          const left = document.createElement("div");
          left.className = "pq-st-pin-left";
          left.append(makeItemIconEl(id, m.name));
          const nm = document.createElement("span");
          nm.className = "pq-st-pin-name";
          nm.textContent = m.name;
          const metaSp = document.createElement("span");
          metaSp.className = "pq-st-wt";
          metaSp.textContent = stock > 0 ? `#${id} · 倉×${stock.toLocaleString()}` : `#${id} · 目前無庫存`;
          left.append(nm, metaSp);

          const ctrls = document.createElement("div");
          ctrls.className = "pq-st-row-acts";
          const upBtn = document.createElement("button");
          upBtn.type = "button";
          upBtn.className = "pq-st-icon-btn";
          upBtn.textContent = "↑";
          upBtn.title = "上移";
          upBtn.disabled = idx === 0;
          upBtn.addEventListener("click", () => {
            savePinnedItemIds(movePinnedItemId(state.pinnedItemIds, id, -1));
            renderMountedShells();
          });
          const dnBtn = document.createElement("button");
          dnBtn.type = "button";
          dnBtn.className = "pq-st-icon-btn";
          dnBtn.textContent = "↓";
          dnBtn.title = "下移";
          dnBtn.disabled = idx === state.pinnedItemIds.length - 1;
          dnBtn.addEventListener("click", () => {
            savePinnedItemIds(movePinnedItemId(state.pinnedItemIds, id, 1));
            renderMountedShells();
          });
          const rmBtn = document.createElement("button");
          rmBtn.type = "button";
          rmBtn.className = "pq-st-mini-pill";
          rmBtn.textContent = "移除";
          rmBtn.addEventListener("click", () => {
            savePinnedItemIds(togglePinnedItemIds(state.pinnedItemIds, id));
            renderMountedShells();
          });
          ctrls.append(upBtn, dnBtn, rmBtn);
          r.append(left, ctrls);
          listBox.append(r);
        });
      }
      dlg.append(listBox);

      const acts = document.createElement("div");
      acts.className = "pq-st-modal-acts";
      if (state.pinnedItemIds.length > 0) {
        const clearAllBtn = document.createElement("button");
        clearAllBtn.type = "button";
        clearAllBtn.className = "pq-st-btn is-danger";
        clearAllBtn.textContent = "全部清除";
        clearAllBtn.addEventListener("click", () => {
          savePinnedItemIds([]);
          state.pinnedOnly = false;
          setStatus("已清除所有倉庫置頂設定", "ok", 2200);
          renderMountedShells();
        });
        acts.append(clearAllBtn);
      }
      const doneBtn = document.createElement("button");
      doneBtn.type = "button";
      doneBtn.className = "pq-st-btn is-primary";
      doneBtn.textContent = "完成";
      doneBtn.addEventListener("click", () => {
        state.pinModalOpen = false;
        renderMountedShells();
      });
      acts.append(doneBtn);
      dlg.append(acts);
      bd.append(dlg);
      shell.append(bd);
    }

    // 2. Guard Settings Modal
    if (state.guardModalOpen) {
      const bd = document.createElement("div");
      bd.className = "pq-st-modal-bd";
      bd.addEventListener("click", (e) => { if (e.target === bd) { state.guardModalOpen = false; renderMountedShells(); } });
      const dlg = document.createElement("div");
      dlg.className = "pq-st-modal";
      const hd = document.createElement("div");
      hd.className = "pq-st-modal-hd";
      hd.innerHTML = "<b>帳號物品保護設定（背包與倉庫共用）</b>";
      const cls = document.createElement("button");
      cls.type = "button";
      cls.className = "pq-st-mini-pill";
      cls.textContent = "關閉 ✕";
      cls.addEventListener("click", () => { state.guardModalOpen = false; renderMountedShells(); });
      hd.append(cls);
      dlg.append(hd);

      const hint = document.createElement("p");
      hint.className = "pq-st-foot-meta";
      hint.textContent = "受保護的道具不能手動賣店或丟棄，倉庫「賣出模式」會自動略過它們。";
      dlg.append(hint);

      const rulesBox = document.createElement("div");
      rulesBox.className = "pq-st-guard-rules";
      for (const [ruleKey, ruleLabel] of AUTO_GUARD_RULE_DESCRIPTIONS) {
        const lbl = document.createElement("label");
        lbl.className = "pq-st-check-inline";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = isAutoGuardRuleOn(state.guard, ruleKey);
        cb.disabled = state.busy;
        cb.addEventListener("change", async () => {
          state.busy = true; renderMountedShells();
          try { await postGuardUpdate({ op: "rule", rule: ruleKey, on: cb.checked }); }
          catch (err) { setStatus(`儲存失敗：${err?.message || String(err)}`, "error"); }
          finally { state.busy = false; renderMountedShells(); }
        });
        lbl.append(cb, document.createTextNode(ruleLabel));
        rulesBox.append(lbl);
      }
      dlg.append(rulesBox);

      const kwRow = document.createElement("div");
      kwRow.className = "pq-st-field";
      kwRow.innerHTML = "<span>關鍵字保護（以頓號或空白分隔，最多 20 個）</span>";
      const kwIn = document.createElement("input");
      kwIn.type = "text";
      kwIn.className = "pq-st-in";
      kwIn.value = (state.guard?.words || []).join("、");
      kwIn.placeholder = "例如：王卡、波利、神之金屬";
      const kwSave = document.createElement("button");
      kwSave.type = "button";
      kwSave.className = "pq-st-btn is-primary";
      kwSave.textContent = "儲存關鍵字";
      kwSave.addEventListener("click", async () => {
        const words = [...new Set(kwIn.value.split(/[、,，\s]+/).map((s) => s.trim()).filter(Boolean))].slice(0, 20);
        state.busy = true; renderMountedShells();
        try {
          await postGuardUpdate({ op: "words", words });
          setStatus("已更新保護關鍵字", "ok", 2500);
        } catch (err) { setStatus(`儲存失敗：${err?.message || String(err)}`, "error"); }
        finally { state.busy = false; renderMountedShells(); }
      });
      kwRow.append(kwIn, kwSave);
      dlg.append(kwRow);
      bd.append(dlg);
      shell.append(bd);
    }

    // 3. Storage Sell Confirmation Modal
    if (state.sellConfirmModal) {
      const { lines, total, fee } = state.sellConfirmModal;
      const bd = document.createElement("div");
      bd.className = "pq-st-modal-bd";
      bd.addEventListener("click", (e) => { if (e.target === bd) { state.sellConfirmModal = null; renderMountedShells(); } });
      const dlg = document.createElement("div");
      dlg.className = "pq-st-modal";
      const hd = document.createElement("div");
      hd.className = "pq-st-modal-hd";
      hd.innerHTML = `<b>確認從倉庫直接賣掉（${lines.length} 項）</b>`;
      const cls = document.createElement("button");
      cls.type = "button";
      cls.className = "pq-st-mini-pill";
      cls.textContent = "取消";
      cls.addEventListener("click", () => { state.sellConfirmModal = null; renderMountedShells(); });
      hd.append(cls);
      dlg.append(hd);

      const ul = document.createElement("div");
      ul.className = "pq-st-confirm-list";
      for (const l of lines) {
        const r = document.createElement("div");
        r.className = "pq-st-confirm-row";
        const ln = document.createElement("span");
        ln.textContent = `${l.name} ×${l.qty.toLocaleString()}`;
        const lg = document.createElement("b");
        lg.textContent = `+${l.gain.toLocaleString()} z`;
        r.append(ln, lg);
        ul.append(r);
      }
      dlg.append(ul);

      const sum = document.createElement("div");
      sum.className = "pq-st-desc-box";
      sum.textContent = `合計賣得：${total.toLocaleString()} Zeny（倉庫費 ${fee} Zeny）。賣錯可在「最近賣出」原價整筆買回。`;
      dlg.append(sum);

      const acts = document.createElement("div");
      acts.className = "pq-st-modal-acts";
      const confirmBtn = document.createElement("button");
      confirmBtn.type = "button";
      confirmBtn.className = "pq-st-btn is-danger";
      confirmBtn.textContent = `確認賣掉（+${total.toLocaleString()} z）`;
      confirmBtn.disabled = state.busy;
      confirmBtn.addEventListener("click", async () => {
        state.sellConfirmModal = null;
        state.busy = true;
        renderMountedShells();
        try {
          const body = await sendCommand({
            type: "storageSell",
            items: lines.map((l) => ({ sid: l.sid, qty: l.qty })),
          }, { maxAttempts: 1 });
          if (!body?.storage) await fetchStorage(true);
          state.wdPicked = {};
          setStatus(`已從倉庫賣出 ${lines.length} 項（+${total.toLocaleString()} Zeny）`, "ok", 5000);
        } catch (err) {
          setStatus(`賣出失敗：${err?.message || String(err)}`, "error");
        } finally {
          state.busy = false;
          renderMountedShells();
        }
      });
      acts.append(confirmBtn);
      dlg.append(acts);
      bd.append(dlg);
      shell.append(bd);
    }
  }

  let shellResizeObserver = null;

  function findScrollContainer(el) {
    let cur = el?.parentElement || null;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const style = window.getComputedStyle(cur);
      const ov = style.overflowY;
      if ((ov === "auto" || ov === "scroll" || ov === "hidden") && cur.clientHeight >= 260) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return null;
  }

  function syncShellMaxHeight(shell) {
    if (!shell || !shell.isConnected) return;
    if (shell.classList.contains("is-native-mode")) {
      shell.classList.remove("is-compact-scroll");
      shell.style.removeProperty("--pq-st-max-h");
      return;
    }
    const isShortOrMobile = window.innerWidth <= 780 || window.innerHeight <= 620;
    shell.classList.toggle("is-compact-scroll", isShortOrMobile);
    if (isShortOrMobile) {
      shell.style.removeProperty("--pq-st-max-h");
      return;
    }
    const scrollParent = findScrollContainer(shell);
    let maxH;
    if (scrollParent && scrollParent.clientHeight >= 280) {
      const parentRect = scrollParent.getBoundingClientRect();
      const shellRect = shell.getBoundingClientRect();
      const topOffset = Math.max(0, Math.round(shellRect.top - parentRect.top));
      // Fit strictly inside the window body with small bottom padding so outer window never needs to scroll
      maxH = Math.max(320, Math.floor(scrollParent.clientHeight - topOffset - 10));
    } else {
      const rect = shell.getBoundingClientRect();
      const topOffset = Math.max(0, Math.min(260, Math.round(rect.top)));
      maxH = Math.max(400, Math.min(820, Math.floor(window.innerHeight - topOffset - 16)));
    }
    shell.style.setProperty("--pq-st-max-h", `${maxH}px`);

    if (typeof ResizeObserver === "function") {
      if (!shellResizeObserver) {
        shellResizeObserver = new ResizeObserver(() => {
          if (state.mountedStorageShell?.isConnected) syncShellMaxHeight(state.mountedStorageShell);
          if (state.mountedMailShell?.isConnected) syncShellMaxHeight(state.mountedMailShell);
        });
      }
      if (scrollParent && shell.__pqObservedParent !== scrollParent) {
        if (shell.__pqObservedParent) {
          try { shellResizeObserver.unobserve(shell.__pqObservedParent); } catch {}
        }
        shell.__pqObservedParent = scrollParent;
        try { shellResizeObserver.observe(scrollParent); } catch {}
      }
    }
  }

  window.addEventListener("resize", () => {
    if (state.mountedStorageShell?.isConnected) syncShellMaxHeight(state.mountedStorageShell);
    if (state.mountedMailShell?.isConnected) syncShellMaxHeight(state.mountedMailShell);
  });

  function renderStorageShell(shell, { hasInlineMail = true } = {}) {
    // Capture scroll & active input caret before re-render
    const scrollPositions = new Map();
    for (const el of shell.querySelectorAll("[data-pq-scroll-key]")) {
      scrollPositions.set(el.dataset.pqScrollKey, el.scrollTop);
    }

    shell.replaceChildren();
    shell.classList.toggle("is-native-mode", state.useNativeView);
    shell.classList.toggle("is-mail-mode", !state.useNativeView && state.mode === "mail");

    if (state.useNativeView) {
      const bar = document.createElement("div");
      bar.className = "pq-st-restore-bar";
      bar.innerHTML = "<span>目前已切換為遊戲原版倉庫介面</span>";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pq-st-btn is-primary";
      btn.textContent = "切回強化倉庫介面";
      btn.addEventListener("click", () => {
        resetStorageView();
        state.useNativeView = false;
        syncNativeVisibility();
        renderMountedShells();
      });
      bar.append(btn);
      shell.append(bar);
      syncShellMaxHeight(shell);
      return;
    }

    const snap = state.snapshot;
    const st = state.storage;
    const fee = getCurrentKafraFee();
    const dead = snap?.activity === "dead";
    const curW10 = toWeight10(snap?.weight || 0);
    const maxW10 = toWeight10(snap?.derived?.weightMax || 0);
    const wPct = maxW10 > 0 ? Math.min(100, Math.round((curW10 / maxW10) * 100)) : 0;
    const bagSlots = (snap?.inventory || []).length;
    const stSlots = (st?.items || []).length;
    const stCap = Number(st?.capacity ?? 600);
    const inboxCount = Array.isArray(state.mail?.inbox) ? state.mail.inbox.length : 0;

    // Top Header Bar (with inline mode tabs to maximize vertical list space!)
    const header = document.createElement("div");
    header.className = "pq-st-header";

    const headL = document.createElement("div");
    headL.className = "pq-st-head-l";
    const title = document.createElement("strong");
    title.className = "pq-st-title";
    title.textContent = "卡普拉倉庫";

    const tabs = document.createElement("div");
    tabs.className = "pq-st-mode-tabs";
    const mkTab = (id, label, badge = 0) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `pq-st-mode-tab${state.mode === id ? " is-active" : ""}`;
      b.textContent = label;
      if (badge > 0) {
        const sp = document.createElement("span");
        sp.className = "pq-st-tab-badge";
        sp.textContent = String(badge);
        b.append(sp);
      }
      b.addEventListener("click", () => {
        if (id === "storage" && state.mode !== id) resetStorageView();
        state.mode = id;
        if (id === "mail") {
          void fetchMail();
          void fetchSocial();
        }
        renderMountedShells();
      });
      return b;
    };
    tabs.append(
      mkTab("storage", "存取與管理"),
      mkTab("mail", hasInlineMail ? "好友寄送與收信" : "好友寄送", inboxCount)
    );

    const locPill = document.createElement("span");
    locPill.className = `pq-st-pill-badge${dead || fee === null ? " is-danger" : " is-ok"}`;
    locPill.textContent = dead
      ? "死亡狀態（僅查看）"
      : fee !== null
        ? `${getMapDisplayName(snap?.mapId)} · ${fee} z/次`
        : "非卡普拉城鎮（僅查看）";
    if (fee === null) locPill.title = `有卡普拉服務的城鎮：${getKafraTownNames()}`;
    headL.append(title, tabs, locPill);

    const meters = document.createElement("div");
    meters.className = "pq-st-meters";

    const wMeter = document.createElement("div");
    wMeter.className = "pq-st-meter";
    wMeter.innerHTML = `<span class="pq-st-meter-lbl">負重 ${formatWeight(curW10)} / ${formatWeight(maxW10)} (${wPct}%)</span><div class="pq-st-bar"><div class="pq-st-bar-fill${wPct >= 90 ? " is-danger" : wPct >= 50 ? " is-warn" : ""}" style="width:${wPct}%"></div></div>`;

    const sMeter = document.createElement("span");
    sMeter.className = "pq-st-pill-badge";
    sMeter.textContent = `背包 ${bagSlots}/${MAX_INVENTORY_SLOTS} · 倉庫 ${stSlots}/${stCap}`;
    meters.append(wMeter, sMeter);

    const headR = document.createElement("div");
    headR.className = "pq-st-head-r";

    const refBtn = document.createElement("button");
    refBtn.type = "button";
    refBtn.className = "pq-st-mini-pill";
    refBtn.textContent = state.busy ? "載入中…" : "↻ 重整";
    refBtn.disabled = state.busy || state.mailRunning;
    refBtn.addEventListener("click", () => void refreshAllData());

    const pinMgrBtn = document.createElement("button");
    pinMgrBtn.type = "button";
    pinMgrBtn.className = `pq-st-mini-pill${state.pinnedItemIds.length > 0 ? " is-active" : ""}`;
    pinMgrBtn.textContent = state.pinnedItemIds.length > 0 ? `置頂設定 (${state.pinnedItemIds.length})` : "置頂設定";
    pinMgrBtn.title = "設定、搜尋與排序要固定置頂在倉庫最上方的道具";
    pinMgrBtn.addEventListener("click", () => {
      state.pinModalOpen = true;
      renderMountedShells();
    });

    const guardBtn = document.createElement("button");
    guardBtn.type = "button";
    guardBtn.className = "pq-st-mini-pill";
    guardBtn.textContent = "保護設定";
    guardBtn.addEventListener("click", () => {
      state.guardModalOpen = true;
      void fetchGuard();
      renderMountedShells();
    });

    const nativeBtn = document.createElement("button");
    nativeBtn.type = "button";
    nativeBtn.className = "pq-st-mini-pill";
    nativeBtn.textContent = "原版介面";
    nativeBtn.title = "暫時切回遊戲原生倉庫頁面（例如開箱或貼到聊天）";
    nativeBtn.addEventListener("click", () => {
      state.useNativeView = true;
      syncNativeVisibility();
      renderMountedShells();
    });

    headR.append(refBtn, pinMgrBtn, guardBtn, nativeBtn);
    header.append(headL, meters, headR);
    shell.append(header);

    if (state.statusText) {
      const toast = document.createElement("div");
      toast.className = `pq-st-status is-${state.statusTone}`;
      toast.textContent = state.statusText;
      shell.append(toast);
    }

    if (state.mode === "mail") {
      renderMailWorkspace(shell);
    } else {
      renderStorageWorkspace(shell);
    }

    renderModalsInto(shell);
    syncShellMaxHeight(shell);

    // Restore list scroll positions
    for (const el of shell.querySelectorAll("[data-pq-scroll-key]")) {
      const prev = scrollPositions.get(el.dataset.pqScrollKey);
      if (prev != null) el.scrollTop = prev;
    }
  }

  function renderStandaloneMailShell(shell) {
    const scrollPositions = new Map();
    for (const el of shell.querySelectorAll("[data-pq-scroll-key]")) {
      scrollPositions.set(el.dataset.pqScrollKey, el.scrollTop);
    }
    shell.replaceChildren();
    shell.classList.toggle("is-native-mode", state.useNativeView);
    shell.classList.toggle("is-mail-mode", !state.useNativeView);
    if (state.useNativeView) {
      const bar = document.createElement("div");
      bar.className = "pq-st-restore-bar";
      bar.innerHTML = "<span>目前已切換為遊戲原版信箱介面</span>";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pq-st-btn is-primary";
      btn.textContent = "切回強化信箱介面";
      btn.addEventListener("click", () => {
        state.useNativeView = false;
        syncNativeVisibility();
        renderMountedShells();
      });
      bar.append(btn);
      shell.append(bar);
      syncShellMaxHeight(shell);
      return;
    }

    const head = document.createElement("div");
    head.className = "pq-st-header";
    const hL = document.createElement("div");
    hL.className = "pq-st-head-l";
    hL.innerHTML = '<strong class="pq-st-title">好友寄送與收信</strong>';
    const hR = document.createElement("div");
    hR.className = "pq-st-head-r";
    const refBtn = document.createElement("button");
    refBtn.type = "button";
    refBtn.className = "pq-st-mini-pill";
    refBtn.textContent = "↻ 重整";
    refBtn.addEventListener("click", () => void refreshAllData());
    const natBtn = document.createElement("button");
    natBtn.type = "button";
    natBtn.className = "pq-st-mini-pill";
    natBtn.textContent = "原版介面";
    natBtn.addEventListener("click", () => {
      state.useNativeView = true;
      syncNativeVisibility();
      renderMountedShells();
    });
    hR.append(refBtn, natBtn);
    head.append(hL, hR);
    shell.append(head);

    if (state.statusText) {
      const toast = document.createElement("div");
      toast.className = `pq-st-status is-${state.statusTone}`;
      toast.textContent = state.statusText;
      shell.append(toast);
    }
    renderMailWorkspace(shell);
    syncShellMaxHeight(shell);

    for (const el of shell.querySelectorAll("[data-pq-scroll-key]")) {
      const prev = scrollPositions.get(el.dataset.pqScrollKey);
      if (prev != null) el.scrollTop = prev;
    }
  }

  function syncNativeVisibility() {
    if (state.mountedStorageContainer?.isConnected) {
      for (const ch of state.mountedStorageContainer.children) {
        if (ch.hasAttribute?.("data-pq-storage-shell")) continue;
        ch.classList.toggle("pq-st-native-hidden", !state.useNativeView);
      }
    }
    if (state.mountedMailContainer?.isConnected) {
      for (const ch of state.mountedMailContainer.children) {
        if (ch.hasAttribute?.("data-pq-storage-shell")) continue;
        ch.classList.toggle("pq-st-native-hidden", !state.useNativeView);
      }
    }
  }

  function renderMountedShells({ preserveFocusKey = "" } = {}) {
    if (state.enhancing) return;
    const active = document.activeElement;
    const focusKey = preserveFocusKey || active?.dataset?.pqFocusKey || "";
    const selStart = active && typeof active.selectionStart === "number" ? active.selectionStart : null;
    const selEnd = active && typeof active.selectionEnd === "number" ? active.selectionEnd : null;

    state.enhancing = true;
    try {
      if (state.mountedStorageShell?.isConnected) {
        lastRenderedSnapSig = storageSnapshotSig(state.snapshot);
        renderStorageShell(state.mountedStorageShell, {
          hasInlineMail: state.mountedStorageShell.dataset.pqInlineMail === "1",
        });
      }
      if (state.mountedMailShell?.isConnected) {
        renderStandaloneMailShell(state.mountedMailShell);
      }
      if (focusKey) {
        const nextFocus = document.querySelector(`[data-pq-storage-shell] [data-pq-focus-key="${focusKey}"]`);
        if (nextFocus && typeof nextFocus.focus === "function") {
          nextFocus.focus({ preventScroll: true });
          if (selStart != null && typeof nextFocus.setSelectionRange === "function") {
            try { nextFocus.setSelectionRange(selStart, selEnd ?? selStart); } catch {}
          }
        }
      }
    } finally {
      if (state.observer) state.observer.takeRecords();
      state.enhancing = false;
    }
  }

  function mountIfPresentSync() {
    if (state.enhancing) return;
    const stFound = findStoragePageRoot(document);
    if (stFound) {
      const { container, hasInlineMail } = stFound;
      if (state.mountedStorageContainer !== container || !state.mountedStorageShell?.isConnected) {
        state.enhancing = true;
        try {
          resetStorageView();
          container.setAttribute("data-pq-storage-root", "1");
          const old = container.querySelector(":scope > [data-pq-storage-shell]");
          if (old) old.remove();
          const shell = document.createElement("div");
          shell.className = "pq-st-shell";
          shell.setAttribute("data-pq-storage-shell", "1");
          shell.dataset.pqInlineMail = hasInlineMail ? "1" : "0";
          container.prepend(shell);
          state.mountedStorageContainer = container;
          state.mountedStorageShell = shell;
          ingestHeldItems(state.snapshot, state.storage, state.mail);
          syncNativeVisibility();
          renderStorageShell(shell, { hasInlineMail });
        } finally {
          if (state.observer) state.observer.takeRecords();
          state.enhancing = false;
        }
        // Refresh fresh server state asynchronously right on entry
        void ensureCatalogs();
        void fetchFreshSnapshot();
        void fetchStorage(true);
        void fetchGuard();
        void fetchMail(true);
      } else {
        syncNativeVisibility();
      }
    } else if (state.mountedStorageContainer && !state.mountedStorageContainer.isConnected) {
      state.mountedStorageContainer = null;
      state.mountedStorageShell = null;
    }

    const mailFound = findStandaloneMailRoot(document);
    if (mailFound) {
      const { container } = mailFound;
      if (state.mountedMailContainer !== container || !state.mountedMailShell?.isConnected) {
        state.enhancing = true;
        try {
          const old = container.querySelector(":scope > [data-pq-storage-shell]");
          if (old) old.remove();
          const shell = document.createElement("div");
          shell.className = "pq-st-shell";
          shell.setAttribute("data-pq-storage-shell", "1");
          container.prepend(shell);
          state.mountedMailContainer = container;
          state.mountedMailShell = shell;
          syncNativeVisibility();
          renderStandaloneMailShell(shell);
        } finally {
          if (state.observer) state.observer.takeRecords();
          state.enhancing = false;
        }
        void ensureCatalogs();
        void fetchFreshSnapshot();
        void fetchStorage(true);
        void fetchMail(true);
        void fetchSocial(true);
      } else {
        syncNativeVisibility();
      }
    } else if (state.mountedMailContainer && !state.mountedMailContainer.isConnected) {
      state.mountedMailContainer = null;
      state.mountedMailShell = null;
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
      if (incomingId != null) state.charId = String(incomingId);
      ingestHeldItems(msg, msg.snapshot);
      if (charChanged || !state.snapshot) {
        state.snapshot = msg.snapshot;
      } else {
        const merged = { ...msg.snapshot };
        for (const k of [...(Array.isArray(msg.kept) ? msg.kept : []), "config", "profiles", "stats"]) {
          if (merged[k] === undefined && state.snapshot[k] !== undefined) merged[k] = state.snapshot[k];
        }
        state.snapshot = merged;
      }
      if (!state.snapshot?.config) void fetchFreshSnapshot(true);
      if (charChanged) {
        resetStorageView();
        state.mailPicked = {};
        state.mail = null;
        state.mailLoadedCharId = "";
        state.friends = [];
        state.friendsLoadedCharId = "";
        if (state.mountedStorageShell?.isConnected || state.mountedMailShell?.isConnected) {
          void fetchMail(true);
          if (state.mode === "mail" || state.mountedMailShell?.isConnected) void fetchSocial(true);
        }
      }
      pruneStaleSelections();
      if (state.mountedStorageShell?.isConnected || state.mountedMailShell?.isConnected) {
        const nextSig = storageSnapshotSig(state.snapshot);
        if (!charChanged && nextSig === lastRenderedSnapSig) return;
        if (pointerDownInShell || isEditingInShell()) {
          pendingDeferredRender = true;
          return;
        }
        renderMountedShells();
      }
    }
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
      if (t?.closest?.("[data-pq-storage-shell]")) continue;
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

  window.addEventListener("pagehide", () => {
    for (const u of state.iconUrlCache.values()) {
      if (u) { try { URL.revokeObjectURL(u); } catch {} }
    }
    state.iconUrlCache.clear();
    for (const u of state.detailArtUrlCache.values()) {
      if (u) { try { URL.revokeObjectURL(u); } catch {} }
    }
    state.detailArtUrlCache.clear();
  });

  // Eagerly preload catalogs and local icon pack at page load so opening Storage is instant & zero-flash.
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
