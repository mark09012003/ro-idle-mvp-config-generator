// ==UserScript==
// @name         PQ 地點與戰況增強器
// @namespace    https://github.com/mark09012003/ro-idle-mvp-config-generator
// @version      1.44.83
// @description  重製 playpq.com 主控台「地點與戰況／地點與目標」面板：零閃爍更新、傳送之陣一鍵前往、隊友輪替防擠壓、點擊目前地圖看詳情、彈出式選圖視窗（支援地圖／怪物／掉落物反查、小地圖預覽、怪物與道具詳情交叉跳轉）。
// @author       Mark Jheng
// @match        https://playpq.com/*
// @run-at       document-start
// @grant        none
// @noframes
// @downloadURL  https://raw.githubusercontent.com/mark09012003/ro-idle-mvp-config-generator/main/userscripts/pq-console-location-enhancer.user.js
// @updateURL    https://raw.githubusercontent.com/mark09012003/ro-idle-mvp-config-generator/main/userscripts/pq-console-location-enhancer.user.js
// ==/UserScript==

(function () {
  "use strict";

  if (window.__pqTmConsoleLocationLoaded) return;
  window.__pqTmConsoleLocationLoaded = true;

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
      console.info("[PQ 地點與戰況增強器] 偵測到 PQ小助手擴充功能已啟用，略過重複載入。");
      return;
    }

    if (!document.getElementById("pq-tm-console-location-style")) {
      const style = document.createElement("style");
      style.id = "pq-tm-console-location-style";
      style.textContent = "/* PQ小助手：主控台「地點與戰況 / 地點與目標」完整窄欄重製（淺色／夜間雙主題高對比＋手機 RWD＋零閃爍差分更新） */\n\n/* =========================================================================\n * 語意色票：預設為高對比淺色模式（配合 playpq.com 預設白底），html.night 切換深色模式\n * ========================================================================= */\n.pq-loc-shell,\n.pq-map-modal-backdrop {\n  --pq-surface: var(--face, #ffffff);\n  --pq-surface-2: var(--face-2, #f4f6fb);\n  --pq-surface-inset: #eaEFF9;\n  --pq-surface-media: #161d2b;\n  --pq-border: var(--edge-mid, #b4c0da);\n  --pq-border-soft: rgba(127, 143, 181, 0.42);\n  --pq-text: var(--text, #1b1b1b);\n  --pq-text-dim: #4a5366;\n  --pq-accent: #1d4ed8;\n  --pq-accent-bg: #dbeafe;\n  --pq-accent-border: #60a5fa;\n  --pq-ok: #047857;\n  --pq-ok-strong: #065f46;\n  --pq-ok-bg: #d1fae5;\n  --pq-ok-border: #10b981;\n  --pq-warn: #9a3412;\n  --pq-warn-bg: #fef3c7;\n  --pq-warn-border: #d97706;\n  --pq-danger: #b91c1c;\n  --pq-danger-bg: #fee2e2;\n  --pq-danger-border: #ef4444;\n  --pq-card: #6d28d9;\n  --pq-card-bg: #ede9fe;\n  --pq-card-border: #8b5cf6;\n  --pq-buff: #15803d;\n  --pq-star: #b45309;\n  --pq-bar-track: #d9e2f2;\n  --pq-hover-bg: #e0ebff;\n  --pq-selected-bg: #cfe0ff;\n  --pq-backdrop: rgba(15, 23, 42, 0.5);\n  --pq-shadow: 0 18px 46px rgba(15, 23, 42, 0.28);\n}\n\nhtml.night .pq-loc-shell,\nhtml.night .pq-map-modal-backdrop {\n  --pq-surface: var(--face, #1e222b);\n  --pq-surface-2: var(--face-2, #252a35);\n  --pq-surface-inset: rgba(10, 14, 24, 0.52);\n  --pq-surface-media: rgba(8, 12, 22, 0.72);\n  --pq-border: var(--edge-mid, #444d63);\n  --pq-border-soft: rgba(148, 163, 184, 0.24);\n  --pq-text: var(--text, #dde2ec);\n  --pq-text-dim: var(--text-dim, #98a0b3);\n  --pq-accent: #93c5fd;\n  --pq-accent-bg: rgba(59, 130, 246, 0.18);\n  --pq-accent-border: rgba(96, 165, 250, 0.52);\n  --pq-ok: #34d399;\n  --pq-ok-strong: #6ee7b7;\n  --pq-ok-bg: rgba(16, 185, 129, 0.16);\n  --pq-ok-border: rgba(52, 211, 153, 0.48);\n  --pq-warn: #fbbf24;\n  --pq-warn-bg: rgba(245, 158, 11, 0.16);\n  --pq-warn-border: rgba(251, 191, 36, 0.46);\n  --pq-danger: #f87171;\n  --pq-danger-bg: rgba(239, 68, 68, 0.18);\n  --pq-danger-border: rgba(248, 113, 113, 0.54);\n  --pq-card: #d8b4fe;\n  --pq-card-bg: rgba(168, 85, 247, 0.18);\n  --pq-card-border: rgba(192, 132, 252, 0.52);\n  --pq-buff: #86efac;\n  --pq-star: #fbbf24;\n  --pq-bar-track: rgba(15, 23, 42, 0.68);\n  --pq-hover-bg: rgba(59, 130, 246, 0.15);\n  --pq-selected-bg: rgba(59, 130, 246, 0.24);\n  --pq-backdrop: rgba(5, 10, 20, 0.7);\n  --pq-shadow: 0 22px 54px rgba(0, 0, 0, 0.58);\n}\n\n.pq-loc-native-hidden,\n.pq-loc-shell [hidden] {\n  display: none !important;\n}\n\n.pq-loc-shell,\n.pq-loc-shell * {\n  box-sizing: border-box;\n}\n\n.pq-loc-shell {\n  width: 100%;\n  max-width: 100%;\n  min-width: 0;\n  display: grid;\n  grid-template-columns: minmax(0, 1fr);\n  gap: 6px;\n  color: var(--pq-text);\n  font-size: 11px;\n  line-height: 1.35;\n}\n\n/* 通用卡片骨架 */\n.pq-loc-card {\n  width: 100%;\n  max-width: 100%;\n  min-width: 0;\n  display: grid;\n  grid-template-columns: minmax(0, 1fr);\n  gap: 5px;\n  padding: 6px 7px;\n  border: 1px solid var(--pq-border);\n  border-radius: 6px;\n  background: var(--pq-surface);\n}\n\n.pq-loc-head {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 3px 6px;\n  min-width: 0;\n}\n\n.pq-loc-head-left {\n  display: flex;\n  align-items: center;\n  gap: 4px;\n  min-width: 0;\n  flex: 0 1 auto;\n}\n\n.pq-loc-head-title {\n  font-weight: 700;\n  font-size: 11px;\n  white-space: nowrap;\n  color: var(--pq-text);\n}\n\n.pq-loc-head-right {\n  display: flex;\n  align-items: center;\n  gap: 3px;\n  flex-shrink: 0;\n}\n\n/* 徽章 */\n.pq-loc-badge {\n  display: inline-flex;\n  align-items: center;\n  gap: 2px;\n  max-width: 100%;\n  padding: 0 5px;\n  height: 16px;\n  border-radius: 999px;\n  border: 1px solid var(--pq-border);\n  background: var(--pq-surface-2);\n  color: var(--pq-text-dim);\n  font-size: 10px;\n  font-weight: 600;\n  line-height: 1;\n  white-space: nowrap;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  flex-shrink: 0;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-loc-badge.is-ok {\n  border-color: var(--pq-ok-border);\n  background: var(--pq-ok-bg);\n  color: var(--pq-ok);\n}\n\n.pq-loc-badge.is-warn {\n  border-color: var(--pq-warn-border);\n  background: var(--pq-warn-bg);\n  color: var(--pq-warn);\n}\n\n.pq-loc-badge.is-danger {\n  border-color: var(--pq-danger-border);\n  background: var(--pq-danger-bg);\n  color: var(--pq-danger);\n}\n\n.pq-loc-badge.is-accent {\n  border-color: var(--pq-accent-border);\n  background: var(--pq-accent-bg);\n  color: var(--pq-accent);\n}\n\n.pq-loc-info-ico {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  width: 15px;\n  height: 15px;\n  border-radius: 50%;\n  border: 1px solid var(--pq-border);\n  color: var(--pq-text-dim);\n  font-size: 10px;\n  cursor: help;\n  flex-shrink: 0;\n}\n\n/* 1. 地點總覽與快捷列 */\n.pq-loc-hero-top {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 6px;\n  min-width: 0;\n}\n\n.pq-loc-cur-map {\n  appearance: none;\n  border: 0;\n  border-bottom: 1px dotted var(--pq-accent-border);\n  background: transparent;\n  padding: 0 0 1px;\n  text-align: left;\n  font-family: inherit;\n  font-size: 13px;\n  font-weight: 700;\n  color: var(--pq-text);\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  cursor: pointer;\n}\n\n.pq-loc-cur-map:hover {\n  color: var(--pq-accent);\n  border-bottom-color: var(--pq-accent);\n  border-bottom-style: solid;\n}\n\n.pq-loc-save-row {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 6px;\n  min-width: 0;\n  font-size: 10.5px;\n  color: var(--pq-text-dim);\n}\n\n.pq-loc-save-name {\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.pq-loc-quick-acts {\n  display: grid;\n  grid-template-columns: repeat(auto-fit, minmax(64px, 1fr));\n  gap: 4px;\n  padding-top: 2px;\n}\n\n.pq-loc-act-btn {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 3px;\n  min-width: 0;\n  padding: 3px 6px;\n  border-radius: 4px;\n  border: 1px solid var(--pq-border);\n  background: var(--pq-surface-2);\n  color: var(--pq-text);\n  font-family: inherit;\n  font-size: 10.5px;\n  font-weight: 600;\n  cursor: pointer;\n  white-space: nowrap;\n  overflow: hidden;\n  text-overflow: ellipsis;\n}\n\n.pq-loc-act-btn:hover:not(:disabled) {\n  border-color: var(--pq-accent-border);\n  background: var(--pq-hover-bg);\n  color: var(--pq-accent);\n}\n\n.pq-loc-act-btn.is-active {\n  border-color: var(--pq-accent-border);\n  background: var(--pq-accent-bg);\n  color: var(--pq-accent);\n}\n\n.pq-loc-act-btn:disabled {\n  opacity: 0.45;\n  cursor: not-allowed;\n}\n\n/* 2. 傳送之陣記錄格 */\n.pq-loc-memo-list {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr);\n  gap: 3px;\n}\n\n.pq-loc-memo-row {\n  display: grid;\n  grid-template-columns: 16px minmax(0, 1fr) auto;\n  align-items: center;\n  gap: 4px;\n  padding: 2px 4px;\n  border-radius: 4px;\n  background: var(--pq-surface-2);\n  border: 1px solid transparent;\n  min-width: 0;\n}\n\n.pq-loc-memo-row.is-here {\n  border-color: var(--pq-accent-border);\n  background: var(--pq-accent-bg);\n}\n\n.pq-loc-slot-num {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  width: 16px;\n  height: 16px;\n  border-radius: 4px;\n  background: var(--pq-surface);\n  border: 1px solid var(--pq-border);\n  color: var(--pq-text-dim);\n  font-size: 10px;\n  font-weight: 700;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-loc-memo-row.is-here .pq-loc-slot-num {\n  border-color: var(--pq-accent-border);\n  color: var(--pq-accent);\n}\n\n.pq-loc-memo-go {\n  display: flex;\n  align-items: center;\n  gap: 4px;\n  min-width: 0;\n  width: 100%;\n  padding: 1px 4px;\n  border: 1px solid transparent;\n  border-radius: 4px;\n  background: transparent;\n  color: var(--pq-text);\n  font-family: inherit;\n  font-size: 11px;\n  font-weight: 600;\n  text-align: left;\n  cursor: pointer;\n}\n\n.pq-loc-memo-go:hover:not(:disabled) {\n  border-color: var(--pq-accent-border);\n  background: var(--pq-hover-bg);\n  color: var(--pq-accent);\n}\n\n.pq-loc-memo-go:disabled {\n  cursor: default;\n  opacity: 0.92;\n}\n\n.pq-loc-memo-go-icon {\n  font-size: 9px;\n  color: var(--pq-accent);\n  flex-shrink: 0;\n}\n\n.pq-loc-memo-name {\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.pq-loc-memo-empty {\n  color: var(--pq-text-dim);\n  font-size: 10.5px;\n  padding: 0 3px;\n  opacity: 0.8;\n}\n\n.pq-loc-memo-acts {\n  display: flex;\n  align-items: center;\n  gap: 2px;\n  flex-shrink: 0;\n}\n\n.pq-loc-mini-btn {\n  padding: 2px 6px;\n  min-height: 20px;\n  line-height: 1.2;\n  font-family: inherit;\n  font-size: 10.5px;\n  font-weight: 600;\n  border-radius: 4px;\n  border: 1px solid var(--pq-border);\n  background: var(--pq-surface-2);\n  color: var(--pq-text);\n  cursor: pointer;\n  white-space: nowrap;\n}\n\n.pq-loc-mini-btn:hover:not(:disabled) {\n  border-color: var(--pq-accent-border);\n  background: var(--pq-hover-bg);\n  color: var(--pq-accent);\n}\n\n.pq-loc-mini-btn:disabled {\n  opacity: 0.45;\n  cursor: not-allowed;\n}\n\n.pq-loc-mini-btn.is-danger:hover:not(:disabled) {\n  border-color: var(--pq-danger-border);\n  background: var(--pq-danger-bg);\n  color: var(--pq-danger);\n}\n\n.pq-loc-mini-btn.is-active {\n  border-color: var(--pq-accent-border);\n  background: var(--pq-accent-bg);\n  color: var(--pq-accent);\n  font-weight: 700;\n}\n\n/* 3. 地圖輪替 + MVP 狀態 */\n.pq-loc-rot-banner {\n  padding: 3px 7px;\n  border-radius: 4px;\n  border: 1px solid var(--pq-accent-border);\n  background: var(--pq-accent-bg);\n  color: var(--pq-accent);\n  font-size: 10.5px;\n  font-weight: 600;\n  line-height: 1.35;\n  white-space: normal;\n  word-break: break-word;\n}\n\n.pq-loc-rot-banner.is-warn {\n  border-color: var(--pq-warn-border);\n  background: var(--pq-warn-bg);\n  color: var(--pq-warn);\n}\n\n.pq-loc-rot-status {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 6px;\n  min-width: 0;\n  font-size: 10.5px;\n  color: var(--pq-text-dim);\n}\n\n.pq-loc-rot-next {\n  flex-shrink: 0;\n  max-width: 72%;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  padding: 1px 5px;\n  border: 1px solid transparent;\n  border-radius: 3px;\n  background: transparent;\n  color: var(--pq-accent);\n  font-family: inherit;\n  font-size: 10.5px;\n  font-weight: 600;\n  cursor: pointer;\n}\n\n.pq-loc-rot-next:hover:not(:disabled) {\n  border-color: var(--pq-accent-border);\n  background: var(--pq-hover-bg);\n}\n\n.pq-loc-rot-next:disabled {\n  cursor: default;\n  opacity: 0.7;\n}\n\n.pq-loc-mvp-bar {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 4px;\n  padding-top: 4px;\n  border-top: 1px solid var(--pq-border-soft);\n}\n\n.pq-loc-mvp-toggle {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  padding: 0;\n  border: 0;\n  background: transparent;\n  color: var(--pq-text);\n  font-family: inherit;\n  font-size: 10.5px;\n  font-weight: 700;\n  cursor: pointer;\n}\n\n.pq-loc-mvp-summary {\n  display: flex;\n  align-items: center;\n  gap: 3px;\n  flex-wrap: wrap;\n}\n\n.pq-loc-mvp-list {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr);\n  gap: 2px;\n  max-height: 210px;\n  overflow-y: auto;\n  padding-right: 1px;\n}\n\n.pq-loc-mvp-row {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr) auto;\n  align-items: center;\n  gap: 4px;\n  padding: 2px 5px;\n  border-radius: 4px;\n  border-left: 2px solid transparent;\n  background: var(--pq-surface-2);\n  min-width: 0;\n}\n\n.pq-loc-mvp-row.is-current {\n  border-left-color: var(--pq-accent);\n  background: var(--pq-accent-bg);\n}\n\n.pq-loc-mvp-row.is-alive:not(.is-current) {\n  border-left-color: var(--pq-ok-border);\n}\n\n.pq-loc-mvp-map-btn {\n  display: flex;\n  align-items: center;\n  gap: 4px;\n  min-width: 0;\n  padding: 0;\n  border: 0;\n  background: transparent;\n  color: var(--pq-text);\n  font-family: inherit;\n  font-size: 10.5px;\n  text-align: left;\n  cursor: pointer;\n}\n\n.pq-loc-mvp-map-btn:hover:not(:disabled) {\n  color: var(--pq-accent);\n  text-decoration: underline;\n}\n\n.pq-loc-mvp-map-btn:disabled {\n  cursor: default;\n}\n\n.pq-loc-mvp-map-name {\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.pq-loc-mvp-cur-dot {\n  width: 5px;\n  height: 5px;\n  border-radius: 50%;\n  background: var(--pq-accent);\n  flex-shrink: 0;\n}\n\n.pq-loc-mvp-pill {\n  display: inline-flex;\n  align-items: center;\n  gap: 2px;\n  max-width: 118px;\n  padding: 0 5px;\n  height: 16px;\n  border-radius: 999px;\n  font-size: 10px;\n  font-weight: 600;\n  line-height: 1;\n  white-space: nowrap;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  flex-shrink: 0;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-loc-mvp-pill.is-alive {\n  background: var(--pq-ok-bg);\n  border: 1px solid var(--pq-ok-border);\n  color: var(--pq-ok);\n}\n\n.pq-loc-mvp-pill.is-respawn {\n  background: var(--pq-warn-bg);\n  border: 1px solid var(--pq-warn-border);\n  color: var(--pq-warn);\n}\n\n.pq-loc-mvp-pill.is-unknown {\n  background: var(--pq-surface);\n  border: 1px solid var(--pq-border);\n  color: var(--pq-text-dim);\n}\n\n.pq-loc-mvp-pill.is-none {\n  color: var(--pq-text-dim);\n  opacity: 0.7;\n  padding: 0 3px;\n}\n\n/* 4. 戰況與目標卡 */\n.pq-loc-target-block {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr);\n  gap: 3px;\n}\n\n.pq-loc-target-top {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 6px;\n  min-width: 0;\n}\n\n.pq-loc-target-name {\n  font-weight: 600;\n  font-size: 11px;\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  color: var(--pq-text);\n}\n\n.pq-loc-target-hp-text {\n  font-size: 10px;\n  color: var(--pq-text-dim);\n  white-space: nowrap;\n  font-variant-numeric: tabular-nums;\n  flex-shrink: 0;\n}\n\n.pq-loc-bar-track {\n  position: relative;\n  width: 100%;\n  height: 7px;\n  border-radius: 999px;\n  overflow: hidden;\n  background: var(--pq-bar-track);\n  border: 1px solid var(--pq-border);\n}\n\n.pq-loc-bar-fill {\n  height: 100%;\n  width: 0%;\n  background: linear-gradient(90deg, #d97706, #ea580c);\n  transition: width 160ms linear;\n}\n\n.pq-loc-bar-fill.is-mvp {\n  background: linear-gradient(90deg, #dc2626, #ef4444);\n}\n\n.pq-loc-boss-list {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr);\n  gap: 4px;\n}\n\n.pq-loc-alert {\n  padding: 3px 6px;\n  border-radius: 4px;\n  border: 1px solid var(--pq-danger-border);\n  background: var(--pq-danger-bg);\n  color: var(--pq-danger);\n  font-size: 10.5px;\n  font-weight: 600;\n}\n\n.pq-loc-notice {\n  font-size: 10.5px;\n  color: var(--pq-text-dim);\n  padding: 2px 5px;\n  border-radius: 4px;\n  background: var(--pq-surface-2);\n}\n\n.pq-loc-notice.is-event {\n  color: var(--pq-warn);\n  background: var(--pq-warn-bg);\n  border: 1px solid var(--pq-warn-border);\n}\n\n/* 5. 目前增益卡 */\n.pq-loc-buff-list {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr);\n  gap: 2px;\n  max-height: 150px;\n  overflow-y: auto;\n}\n\n.pq-loc-buff-row {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr) auto;\n  align-items: center;\n  gap: 6px;\n  padding: 2px 5px;\n  border-radius: 4px;\n  background: var(--pq-surface-2);\n  min-width: 0;\n}\n\n.pq-loc-buff-name {\n  font-size: 10.5px;\n  font-weight: 600;\n  color: var(--pq-buff);\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.pq-loc-buff-time {\n  font-size: 10px;\n  color: var(--pq-text-dim);\n  white-space: nowrap;\n  font-variant-numeric: tabular-nums;\n  flex-shrink: 0;\n}\n\n.pq-loc-feedback {\n  font-size: 10.5px;\n  font-weight: 600;\n  padding: 3px 6px;\n  border-radius: 4px;\n  border: 1px solid var(--pq-border);\n  background: var(--pq-surface-2);\n  color: var(--pq-text);\n}\n\n.pq-loc-feedback[data-tone=\"ok\"] {\n  border-color: var(--pq-ok-border);\n  background: var(--pq-ok-bg);\n  color: var(--pq-ok);\n}\n\n.pq-loc-feedback[data-tone=\"error\"] {\n  border-color: var(--pq-danger-border);\n  background: var(--pq-danger-bg);\n  color: var(--pq-danger);\n}\n\n/* =========================================================================\n * 彈出式地圖選擇視窗（選擇前往地圖 / 地圖資訊）\n * ========================================================================= */\n.pq-map-modal-backdrop,\n.pq-map-modal-backdrop * {\n  box-sizing: border-box;\n}\n\n.pq-map-modal-backdrop {\n  position: fixed;\n  inset: 0;\n  width: 100%;\n  max-width: 100vw;\n  z-index: 2147483000;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  overflow: hidden;\n  padding: max(12px, env(safe-area-inset-top, 0px)) max(12px, env(safe-area-inset-right, 0px)) max(12px, env(safe-area-inset-bottom, 0px)) max(12px, env(safe-area-inset-left, 0px));\n  background: var(--pq-backdrop);\n  backdrop-filter: blur(2px);\n}\n\n.pq-map-modal {\n  width: min(820px, 100%);\n  max-width: 100%;\n  min-width: 0;\n  max-height: min(640px, 90vh);\n  max-height: min(640px, 90dvh);\n  display: flex;\n  flex-direction: column;\n  overflow: hidden;\n  border-radius: 8px;\n  border: 1px solid var(--pq-border);\n  background: var(--pq-surface-2);\n  color: var(--pq-text);\n  box-shadow: var(--pq-shadow);\n  font-size: 12px;\n  line-height: 1.4;\n}\n\n.pq-map-modal.is-info-mode {\n  width: min(500px, 100%);\n}\n\n.pq-map-detail-pane.is-full {\n  flex: 1 1 auto;\n}\n\n.pq-map-modal-head {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  min-width: 0;\n  padding: 9px 12px;\n  border-bottom: 1px solid var(--pq-border);\n  background: var(--pq-surface);\n}\n\n.pq-map-modal-head-l {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  min-width: 0;\n  flex: 1 1 auto;\n  overflow: hidden;\n}\n\n.pq-map-modal-title {\n  font-size: 13.5px;\n  font-weight: 700;\n  white-space: nowrap;\n  flex-shrink: 0;\n  color: var(--pq-text);\n}\n\n.pq-map-modal-close {\n  flex-shrink: 0;\n  padding: 3px 8px;\n  border-radius: 4px;\n  border: 1px solid var(--pq-border);\n  background: var(--pq-surface-2);\n  color: var(--pq-text);\n  font-family: inherit;\n  font-size: 12px;\n  font-weight: 600;\n  cursor: pointer;\n}\n\n.pq-map-modal-close:hover {\n  border-color: var(--pq-danger-border);\n  background: var(--pq-danger-bg);\n  color: var(--pq-danger);\n}\n\n.pq-map-modal-controls {\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n  min-width: 0;\n  padding: 8px 12px;\n  border-bottom: 1px solid var(--pq-border);\n  background: var(--pq-surface-2);\n}\n\n.pq-map-search-row {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  min-width: 0;\n}\n\n.pq-map-search-in {\n  flex: 1 1 auto;\n  min-width: 0;\n  width: 100%;\n  padding: 6px 10px;\n  border-radius: 5px;\n  border: 1px solid var(--pq-border);\n  background: var(--pq-surface);\n  color: var(--pq-text);\n  font-family: inherit;\n  font-size: 12.5px;\n  outline: none;\n}\n\n.pq-map-search-in::placeholder {\n  color: var(--pq-text-dim);\n}\n\n.pq-map-search-in:focus {\n  border-color: var(--pq-accent-border);\n  box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.22);\n}\n\n.pq-map-tabs {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 4px;\n  min-width: 0;\n}\n\n.pq-map-tab {\n  padding: 3px 9px;\n  border-radius: 999px;\n  border: 1px solid var(--pq-border);\n  background: var(--pq-surface);\n  color: var(--pq-text-dim);\n  font-family: inherit;\n  font-size: 11px;\n  font-weight: 600;\n  cursor: pointer;\n}\n\n.pq-map-tab:hover {\n  border-color: var(--pq-accent-border);\n  color: var(--pq-text);\n}\n\n.pq-map-tab.is-active {\n  border-color: var(--pq-accent-border);\n  background: var(--pq-accent-bg);\n  color: var(--pq-accent);\n  font-weight: 700;\n}\n\n.pq-map-region-select {\n  margin-left: auto;\n  max-width: 170px;\n  min-width: 0;\n  padding: 3px 6px;\n  border-radius: 4px;\n  border: 1px solid var(--pq-border);\n  background: var(--pq-surface);\n  color: var(--pq-text);\n  font-family: inherit;\n  font-size: 11px;\n}\n\n/* 手機窄版切換列（桌機隱藏，<= 680px 顯示） */\n.pq-map-mobile-bar {\n  display: none;\n  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);\n  gap: 6px;\n  padding: 6px 10px;\n  border-bottom: 1px solid var(--pq-border);\n  background: var(--pq-surface);\n}\n\n.pq-map-mobile-btn {\n  min-width: 0;\n  padding: 5px 8px;\n  border-radius: 5px;\n  border: 1px solid var(--pq-border);\n  background: var(--pq-surface-2);\n  color: var(--pq-text-dim);\n  font-family: inherit;\n  font-size: 11.5px;\n  font-weight: 600;\n  white-space: nowrap;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  cursor: pointer;\n}\n\n.pq-map-mobile-btn.is-active {\n  border-color: var(--pq-accent-border);\n  background: var(--pq-accent-bg);\n  color: var(--pq-accent);\n  font-weight: 700;\n}\n\n.pq-map-modal-body {\n  flex: 1 1 auto;\n  min-height: 0;\n  min-width: 0;\n  display: grid;\n  grid-template-columns: minmax(0, 1.35fr) minmax(240px, 1fr);\n  overflow: hidden;\n}\n\n.pq-map-list-pane {\n  min-height: 0;\n  min-width: 0;\n  overflow-y: auto;\n  padding: 6px 8px;\n  border-right: 1px solid var(--pq-border);\n  display: flex;\n  flex-direction: column;\n  gap: 3px;\n}\n\n.pq-map-region-hd {\n  position: sticky;\n  top: -6px;\n  z-index: 1;\n  padding: 3px 6px;\n  margin-top: 4px;\n  border-radius: 4px;\n  background: var(--pq-surface-inset);\n  color: var(--pq-text-dim);\n  font-size: 10.5px;\n  font-weight: 700;\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n}\n\n.pq-map-region-hd:first-child {\n  margin-top: 0;\n}\n\n.pq-map-row {\n  display: grid;\n  grid-template-columns: 20px minmax(0, 1fr) auto;\n  align-items: center;\n  gap: 6px;\n  padding: 5px 7px;\n  border-radius: 5px;\n  border: 1px solid var(--pq-border-soft);\n  background: var(--pq-surface);\n  color: var(--pq-text);\n  cursor: pointer;\n  min-width: 0;\n}\n\n.pq-map-row:hover {\n  border-color: var(--pq-accent-border);\n  background: var(--pq-hover-bg);\n}\n\n.pq-map-row.is-selected {\n  border-color: var(--pq-accent-border);\n  background: var(--pq-selected-bg);\n}\n\n.pq-map-row.is-here {\n  border-left: 3px solid var(--pq-accent);\n}\n\n.pq-map-star {\n  width: 20px;\n  height: 20px;\n  padding: 0;\n  border: 0;\n  border-radius: 4px;\n  background: transparent;\n  color: var(--pq-text-dim);\n  font-size: 13px;\n  line-height: 1;\n  cursor: pointer;\n}\n\n.pq-map-star:hover,\n.pq-map-star.is-fav {\n  color: var(--pq-star);\n}\n\n.pq-map-row-main {\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n  min-width: 0;\n}\n\n.pq-map-row-title {\n  display: flex;\n  align-items: center;\n  gap: 4px;\n  min-width: 0;\n  font-weight: 600;\n  font-size: 12px;\n  color: var(--pq-text);\n}\n\n.pq-map-row-name {\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.pq-map-row-sub {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 5px;\n  font-size: 10.5px;\n  color: var(--pq-text-dim);\n}\n\n.pq-map-row-drop-hit {\n  font-size: 10.5px;\n  font-weight: 600;\n  color: var(--pq-ok);\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.pq-map-row-right {\n  display: flex;\n  flex-direction: column;\n  align-items: flex-end;\n  gap: 2px;\n  flex-shrink: 0;\n}\n\n.pq-map-fee {\n  font-size: 10.5px;\n  font-weight: 700;\n  font-variant-numeric: tabular-nums;\n  white-space: nowrap;\n  color: var(--pq-text-dim);\n}\n\n.pq-map-fee.is-free {\n  color: var(--pq-ok);\n}\n\n.pq-map-fee.is-portal {\n  color: var(--pq-accent);\n}\n\n.pq-map-fee.is-short {\n  color: var(--pq-danger);\n}\n\n.pq-map-pop {\n  font-size: 10px;\n  color: var(--pq-text-dim);\n  white-space: nowrap;\n}\n\n.pq-map-pop-on {\n  color: var(--pq-ok);\n  font-weight: 600;\n}\n\n.pq-map-detail-pane {\n  min-height: 0;\n  min-width: 0;\n  overflow-y: auto;\n  padding: 10px 12px;\n  display: flex;\n  flex-direction: column;\n  gap: 8px;\n  background: var(--pq-surface);\n}\n\n.pq-map-detail-head {\n  display: flex;\n  flex-direction: column;\n  gap: 3px;\n  padding-bottom: 6px;\n  border-bottom: 1px solid var(--pq-border-soft);\n}\n\n.pq-map-detail-name {\n  font-size: 14px;\n  font-weight: 700;\n  color: var(--pq-text);\n  word-break: break-word;\n}\n\n.pq-map-detail-meta {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 5px;\n  font-size: 11px;\n  color: var(--pq-text-dim);\n}\n\n.pq-map-thumb-box {\n  margin: 0;\n  padding: 6px;\n  border-radius: 6px;\n  border: 1px solid var(--pq-border);\n  background: var(--pq-surface-media);\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  gap: 4px;\n}\n\n.pq-map-thumb-box[hidden] {\n  display: none !important;\n}\n\n.pq-map-thumb-img {\n  display: block;\n  max-width: 100%;\n  max-height: 152px;\n  width: auto;\n  height: auto;\n  object-fit: contain;\n  border-radius: 4px;\n  cursor: zoom-in;\n  image-rendering: auto;\n}\n\n.pq-map-thumb-box.is-scene .pq-map-thumb-img {\n  width: 100%;\n  max-height: 146px;\n  object-fit: cover;\n}\n\n.pq-map-thumb-box.is-zoomed .pq-map-thumb-img {\n  max-height: 280px;\n  object-fit: contain;\n  cursor: zoom-out;\n}\n\n.pq-map-thumb-cap {\n  font-size: 10px;\n  color: #cbd5e1;\n  line-height: 1.2;\n}\n\n.pq-map-thumb-cap[hidden] {\n  display: none !important;\n}\n\n.pq-map-detail-sec {\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n  min-width: 0;\n}\n\n.pq-map-detail-sec-title {\n  font-size: 11px;\n  font-weight: 700;\n  color: var(--pq-text-dim);\n}\n\n.pq-map-chip-wrap {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 4px;\n}\n\n.pq-map-chip {\n  padding: 2px 7px;\n  border-radius: 4px;\n  border: 1px solid var(--pq-border);\n  background: var(--pq-surface-2);\n  color: var(--pq-text);\n  font-family: inherit;\n  font-size: 10.5px;\n  font-weight: 600;\n  line-height: 1.35;\n}\n\n.pq-map-chip.is-clickable {\n  cursor: pointer;\n  transition: border-color 120ms ease, background-color 120ms ease;\n}\n\n.pq-map-chip.is-clickable:hover {\n  border-color: var(--pq-accent-border);\n  background: var(--pq-hover-bg);\n}\n\n.pq-map-chip.is-more {\n  color: var(--pq-accent);\n  border-style: dashed;\n}\n\n.pq-map-chip.is-hit {\n  border-color: var(--pq-ok-border);\n  background: var(--pq-ok-bg);\n  color: var(--pq-ok-strong);\n  font-weight: 700;\n}\n\n.pq-map-chip.is-mvp {\n  border-color: var(--pq-danger-border);\n  background: var(--pq-danger-bg);\n  color: var(--pq-danger);\n  font-weight: 700;\n}\n\n.pq-map-chip.is-boss {\n  border-color: var(--pq-warn-border);\n  background: var(--pq-warn-bg);\n  color: var(--pq-warn);\n  font-weight: 600;\n}\n\n.pq-map-chip.is-card {\n  border-color: var(--pq-card-border);\n  background: var(--pq-card-bg);\n  color: var(--pq-card);\n  font-weight: 600;\n}\n\n/* 怪物 / 道具詳情下鑽頁 */\n.pq-detail-nav {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 5px;\n  padding-bottom: 4px;\n  border-bottom: 1px solid var(--pq-border-soft);\n}\n\n.pq-entity-head {\n  display: flex;\n  align-items: center;\n  gap: 10px;\n  padding-bottom: 6px;\n  border-bottom: 1px solid var(--pq-border-soft);\n}\n\n.pq-entity-art {\n  width: 64px;\n  height: 64px;\n  flex-shrink: 0;\n  border-radius: 6px;\n  border: 1px solid var(--pq-border);\n  background: var(--pq-surface-media);\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  padding: 4px;\n}\n\n.pq-entity-art.is-item {\n  width: 48px;\n  height: 48px;\n}\n\n.pq-entity-art[hidden] {\n  display: none !important;\n}\n\n.pq-entity-sprite {\n  max-width: 100%;\n  max-height: 100%;\n  object-fit: contain;\n}\n\n.pq-entity-item-ico {\n  width: 32px;\n  height: 32px;\n  object-fit: contain;\n  image-rendering: pixelated;\n}\n\n.pq-entity-head-info {\n  min-width: 0;\n  display: flex;\n  flex-direction: column;\n  gap: 3px;\n}\n\n.pq-entity-title-row {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 5px;\n}\n\n.pq-stat-grid {\n  display: grid;\n  grid-template-columns: repeat(2, minmax(0, 1fr));\n  gap: 4px;\n}\n\n.pq-stat-cell {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 6px;\n  padding: 3px 6px;\n  border-radius: 4px;\n  background: var(--pq-surface-2);\n  border: 1px solid var(--pq-border-soft);\n  font-size: 10.5px;\n}\n\n.pq-stat-k {\n  color: var(--pq-text-dim);\n}\n\n.pq-stat-v {\n  font-weight: 700;\n  color: var(--pq-text);\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-entity-subline {\n  font-size: 10.5px;\n  color: var(--pq-text-dim);\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-elem-grid {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 3px;\n}\n\n.pq-elem-pill {\n  padding: 1px 5px;\n  border-radius: 3px;\n  border: 1px solid var(--pq-border-soft);\n  background: var(--pq-surface-2);\n  color: var(--pq-text-dim);\n  font-size: 10px;\n  font-weight: 600;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-elem-pill.is-weak {\n  border-color: var(--pq-ok-border);\n  background: var(--pq-ok-bg);\n  color: var(--pq-ok);\n  font-weight: 600;\n}\n\n.pq-elem-pill.is-weak-hi {\n  border-color: var(--pq-ok-border);\n  background: var(--pq-ok-bg);\n  color: var(--pq-ok-strong);\n  font-weight: 700;\n}\n\n.pq-elem-pill.is-resist {\n  border-color: var(--pq-danger-border);\n  background: var(--pq-danger-bg);\n  color: var(--pq-danger);\n}\n\n.pq-item-desc {\n  padding: 6px 8px;\n  border-radius: 5px;\n  border: 1px solid var(--pq-border);\n  background: var(--pq-surface-inset);\n  color: var(--pq-text);\n  white-space: pre-line;\n  font-size: 11px;\n  line-height: 1.48;\n}\n\n.pq-spec-list {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr);\n  gap: 3px;\n}\n\n.pq-spec-row {\n  display: grid;\n  grid-template-columns: 74px minmax(0, 1fr);\n  gap: 6px;\n  padding: 2px 6px;\n  border-radius: 4px;\n  background: var(--pq-surface-2);\n  font-size: 10.5px;\n}\n\n.pq-spec-k {\n  color: var(--pq-text-dim);\n}\n\n.pq-spec-v {\n  min-width: 0;\n  color: var(--pq-text);\n  word-break: break-word;\n}\n\n.pq-entity-list {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr);\n  gap: 3px;\n}\n\n.pq-entity-row {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  width: 100%;\n  min-width: 0;\n  padding: 4px 7px;\n  border-radius: 4px;\n  border: 1px solid var(--pq-border-soft);\n  background: var(--pq-surface-2);\n  color: var(--pq-text);\n  font-family: inherit;\n  font-size: 11px;\n  text-align: left;\n  cursor: pointer;\n}\n\n.pq-entity-row:hover {\n  border-color: var(--pq-accent-border);\n  background: var(--pq-hover-bg);\n}\n\n.pq-entity-row.is-card {\n  border-color: var(--pq-card-border);\n  background: var(--pq-card-bg);\n  color: var(--pq-card);\n}\n\n.pq-entity-row-l {\n  display: flex;\n  align-items: center;\n  gap: 5px;\n  min-width: 0;\n}\n\n.pq-entity-row-col {\n  display: flex;\n  flex-direction: column;\n  gap: 1px;\n  min-width: 0;\n}\n\n.pq-entity-row-name {\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  font-weight: 600;\n}\n\n.pq-entity-row-sub {\n  font-size: 10px;\n  color: var(--pq-text-dim);\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.pq-entity-row-r {\n  flex-shrink: 0;\n  font-size: 10.5px;\n  font-weight: 600;\n  color: var(--pq-text-dim);\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-mini-ico {\n  width: 18px;\n  height: 18px;\n  flex-shrink: 0;\n  object-fit: contain;\n  image-rendering: pixelated;\n}\n\n.pq-mini-ico[hidden] {\n  display: none !important;\n}\n\n.pq-map-modal-foot {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  justify-content: space-between;\n  gap: 8px;\n  min-width: 0;\n  padding: 8px 12px;\n  border-top: 1px solid var(--pq-border);\n  background: var(--pq-surface);\n}\n\n.pq-map-foot-info {\n  font-size: 11px;\n  color: var(--pq-text-dim);\n  min-width: 0;\n  flex: 1 1 160px;\n}\n\n.pq-map-foot-acts {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n  min-width: 0;\n  max-width: 100%;\n  flex-shrink: 0;\n}\n\n.pq-map-go-btn {\n  max-width: 100%;\n  min-width: 0;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  padding: 6px 14px;\n  border-radius: 5px;\n  border: 1px solid #1d4ed8;\n  background: linear-gradient(180deg, #2563eb, #1d4ed8);\n  color: #ffffff;\n  font-family: inherit;\n  font-size: 12px;\n  font-weight: 700;\n  cursor: pointer;\n}\n\n.pq-map-go-btn:hover:not(:disabled) {\n  background: linear-gradient(180deg, #3b82f6, #2563eb);\n}\n\n.pq-map-go-btn:disabled {\n  opacity: 0.48;\n  cursor: not-allowed;\n}\n\n.pq-map-empty {\n  padding: 18px 8px;\n  text-align: center;\n  color: var(--pq-text-dim);\n  font-size: 11.5px;\n}\n\n/* =========================================================================\n * 手機／窄螢幕 RWD（<= 680px）：單欄清單／詳情切換，絕不裁切左側或超出螢幕寬度\n * ========================================================================= */\n@media (max-width: 680px) {\n  .pq-map-modal-backdrop {\n    padding: max(6px, env(safe-area-inset-top, 0px)) max(6px, env(safe-area-inset-right, 0px)) max(6px, env(safe-area-inset-bottom, 0px)) max(6px, env(safe-area-inset-left, 0px));\n    align-items: stretch;\n  }\n\n  .pq-map-modal {\n    width: 100%;\n    max-width: 100%;\n    height: 100%;\n    max-height: 100%;\n    border-radius: 8px;\n  }\n\n  .pq-map-modal-head {\n    padding: 8px 10px;\n  }\n\n  .pq-map-modal-controls {\n    padding: 7px 10px;\n  }\n\n  .pq-map-search-in {\n    font-size: 13px;\n  }\n\n  .pq-map-region-select {\n    margin-left: 0;\n    flex: 1 1 100%;\n    max-width: none;\n  }\n\n  .pq-map-mobile-bar {\n    display: grid;\n  }\n\n  .pq-map-modal-body {\n    grid-template-columns: minmax(0, 1fr);\n    grid-template-rows: minmax(0, 1fr);\n  }\n\n  .pq-map-list-pane {\n    border-right: 0;\n  }\n\n  .pq-map-modal[data-mobile-view=\"list\"] .pq-map-detail-pane {\n    display: none;\n  }\n\n  .pq-map-modal[data-mobile-view=\"detail\"] .pq-map-list-pane {\n    display: none;\n  }\n\n  .pq-map-modal-foot {\n    padding: 7px 10px;\n    flex-direction: column;\n    align-items: stretch;\n    gap: 5px;\n  }\n\n  .pq-map-foot-info {\n    flex: none;\n    font-size: 10.5px;\n  }\n\n  .pq-map-foot-acts {\n    width: 100%;\n    display: flex;\n    gap: 6px;\n  }\n\n  .pq-map-foot-acts .pq-map-go-btn {\n    flex: 1 1 auto;\n  }\n}\n\n@media (max-width: 400px) {\n  .pq-stat-grid {\n    grid-template-columns: minmax(0, 1fr);\n  }\n}\n\n/* 短螢幕／手機橫向或鍵盤彈出（Y 軸空間有限）最佳化 */\n@media (max-height: 600px), (max-width: 680px) {\n  .pq-loc-mvp-list {\n    max-height: min(190px, 34dvh);\n  }\n\n  .pq-loc-buff-list {\n    max-height: min(130px, 24dvh);\n  }\n\n  .pq-map-tabs {\n    flex-wrap: nowrap;\n    overflow-x: auto;\n    -webkit-overflow-scrolling: touch;\n    padding-bottom: 2px;\n  }\n\n  .pq-map-hero {\n    max-height: min(115px, 24dvh);\n  }\n}\n\n@media (max-height: 540px) {\n  .pq-map-modal-backdrop {\n    padding: 4px;\n    align-items: stretch;\n  }\n\n  .pq-map-modal {\n    max-height: calc(100dvh - 8px);\n    height: calc(100dvh - 8px);\n  }\n\n  .pq-map-modal-head,\n  .pq-map-modal-controls,\n  .pq-map-modal-foot {\n    padding: 5px 8px;\n    gap: 4px;\n  }\n\n  .pq-map-foot-info {\n    display: none;\n  }\n\n  .pq-map-hero {\n    max-height: 88px;\n  }\n}";
      (document.head || document.documentElement).appendChild(style);
    }

    const IDB_CACHE_NAME = "pq-tm-loc-cache";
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
          Array.isArray(memoryCache.catalogs?.roCatalog) &&
          memoryCache.catalogs.roCatalog.length > 0 &&
          memoryCache.catalogs?.monsterDetails &&
          memoryCache.catalogs?.itemDetails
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
          Array.isArray(memoryCache.catalogs?.roCatalog) &&
          memoryCache.catalogs.roCatalog.length > 0
        ) {
          memoryCache = { ...memoryCache, checkedAt: Date.now(), watchManifest };
          void idbWrite(IDB_CACHE_KEY, memoryCache);
          return memoryCache;
        }

        const [packText, gameplayText] = await Promise.all([
          fetch(`/assets/${assets.packFile}`, { cache: "default", credentials: "same-origin" }).then((r) => {
            if (!r.ok) throw new Error("無法讀取遊戲資料包");
            return r.text();
          }),
          assets.gameplayFile
            ? fetch(`/assets/${assets.gameplayFile}`, { cache: "default", credentials: "same-origin" }).then((r) => (r.ok ? r.text() : "")).catch(() => "")
            : Promise.resolve(""),
        ]);

        const parsedPack = CC.parsePackAsset(packText);
        const regionRules = CC.parseRegionRulesFromGameplay(gameplayText);
        const unlockedPaths = new Set(packState.paths || []);
        const built = CC.buildAllCatalogs(
          parsedPack,
          { statuses: {}, buffs: {} },
          unlockedPaths,
          regionRules,
          [],
          null,
          []
        );

        const subset = {
          roCatalog: built.roCatalog,
          marketTowns: built.marketTowns,
          monsterMeta: built.monsterMeta,
          monsterDetails: built.monsterDetails,
          mapDrops: built.mapDrops,
          itemLabels: built.itemLabels,
          itemDetails: built.itemDetails,
          dropCatalog: built.dropCatalog,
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


      // [Module 2/2] console-location-enhancer.js
(function (root) {
  const BLUE_GEMSTONE_ID = 717;
  const BLUE_GEMSTONE_PRICE = 600;
  const WARP_FEE_TOWN = 1000;
  const WARP_FEE_FREE_MAX_LV = 50;
  const WARP_FEE_FREE_MAP_LV = 30;
  const WARP_PORTAL_SKILL = "AL_WARP";
  const RETRYABLE_CODES = new Set(["BUSY_CATCHING_UP", "SERVER_BUSY", "RATE_LIMITED", "REVISION_CONFLICT"]);
  const MAP_THUMB_PATH_RE = /^client\/(?:map\/[^/]+\.png|backdrop\/map\/[^/]+\.jpg|monster\/\d+\.png|item\/\d+\.png)$/;

  const ELEMENTS_ORDER = ["neutral", "water", "earth", "fire", "wind", "poison", "holy", "dark", "ghost", "undead"];
  const ELEMENT_NAMES = {
    neutral: "無", water: "水", earth: "地", fire: "火", wind: "風",
    poison: "毒", holy: "聖", dark: "暗", ghost: "念", undead: "不死",
  };
  const RACE_NAMES = {
    formless: "無形", undead: "不死", brute: "動物", plant: "植物", insect: "昆蟲",
    fish: "魚貝", demon: "惡魔", demihuman: "人形", angel: "天使", dragon: "龍族",
  };
  const SIZE_NAMES = { small: "小型", medium: "中型", large: "大型" };
  const CATEGORY_NAMES = {
    consumable: "消耗品", equipment: "裝備", ammo: "箭矢與彈藥", card: "卡片", material: "材料", etc: "其他",
  };
  const EQUIP_SLOT_NAMES = {
    weapon: "武器", shield: "盾牌", armor: "鎧甲", garment: "披肩", shoes: "鞋子",
    headTop: "頭上", headMid: "頭中", headLow: "頭下", accessory1: "飾品", accessory2: "飾品",
  };
  const CARD_SLOT_NAMES = {
    weapon: "武器", armor: "鎧甲", shield: "盾牌", garment: "披肩", shoes: "鞋子",
    headgear: "頭飾", accessory: "飾品", any: "任意裝備",
  };
  const WEAPON_NAMES = {
    fist: "空手", dagger: "短劍", "1hSword": "單手劍", "2hSword": "雙手劍",
    "1hSpear": "單手矛", "2hSpear": "雙手矛", "1hAxe": "單手斧", "2hAxe": "雙手斧",
    mace: "鈍器", "2hMace": "雙手鈍器", staff: "手杖", "2hStaff": "雙手杖",
    bow: "弓", knuckle: "拳套", instrument: "樂器", whip: "鞭子", book: "書", katar: "拳刃",
    revolver: "左輪手槍", rifle: "來福槍", shotgun: "霰彈槍",
    gatling: "格林機關槍", grenade: "榴彈發射器", huuma: "風魔飛鏢",
  };
  // Pre-Renewal attribute table: [defLv - 1][atkIdx][defIdx]
  const ATTRIBUTE_TABLE = [
    [
      [100, 100, 100, 100, 100, 100, 100, 100, 25, 100],
      [100, 25, 100, 150, 50, 100, 75, 100, 100, 100],
      [100, 100, 100, 50, 150, 100, 75, 100, 100, 100],
      [100, 50, 150, 25, 100, 100, 75, 100, 100, 125],
      [100, 175, 50, 100, 25, 100, 75, 100, 100, 100],
      [100, 100, 125, 125, 125, 0, 75, 50, 100, -25],
      [100, 100, 100, 100, 100, 100, 0, 125, 100, 150],
      [100, 100, 100, 100, 100, 50, 125, 0, 100, -25],
      [25, 100, 100, 100, 100, 100, 75, 75, 125, 100],
      [100, 100, 100, 100, 100, 50, 100, 0, 100, 0],
    ],
    [
      [100, 100, 100, 100, 100, 100, 100, 100, 25, 100],
      [100, 0, 100, 175, 25, 100, 50, 75, 100, 100],
      [100, 100, 50, 25, 175, 100, 50, 75, 100, 100],
      [100, 25, 175, 0, 100, 100, 50, 75, 100, 150],
      [100, 175, 25, 100, 0, 100, 50, 75, 100, 100],
      [100, 75, 125, 125, 125, 0, 50, 25, 75, -50],
      [100, 100, 100, 100, 100, 100, -25, 150, 100, 175],
      [100, 100, 100, 100, 100, 25, 150, -25, 100, -50],
      [0, 75, 75, 75, 75, 75, 50, 50, 150, 125],
      [100, 75, 75, 75, 75, 25, 125, 0, 100, 0],
    ],
    [
      [100, 100, 100, 100, 100, 100, 100, 100, 0, 100],
      [100, -25, 100, 200, 0, 100, 25, 50, 100, 125],
      [100, 100, 0, 0, 200, 100, 25, 50, 100, 75],
      [100, 0, 200, -25, 100, 100, 25, 50, 100, 175],
      [100, 200, 0, 100, -25, 100, 25, 50, 100, 100],
      [100, 50, 100, 100, 100, 0, 25, 0, 50, -75],
      [100, 100, 100, 100, 100, 125, -50, 175, 100, 200],
      [100, 100, 100, 100, 100, 0, 175, -50, 100, -75],
      [0, 50, 50, 50, 50, 50, 25, 25, 175, 150],
      [100, 50, 50, 50, 50, 0, 150, 0, 100, 0],
    ],
    [
      [100, 100, 100, 100, 100, 100, 100, 100, 0, 100],
      [100, -50, 100, 200, 0, 75, 0, 25, 100, 150],
      [100, 100, -25, 0, 200, 75, 0, 25, 100, 50],
      [100, 0, 200, -50, 100, 75, 0, 25, 100, 200],
      [100, 200, 0, 100, -50, 75, 0, 25, 100, 100],
      [100, 25, 75, 75, 75, 0, 0, -25, 25, -100],
      [100, 75, 75, 75, 75, 125, -100, 200, 100, 200],
      [100, 75, 75, 75, 75, -25, 200, -100, 100, -100],
      [0, 25, 25, 25, 25, 25, 0, 0, 200, 175],
      [100, 25, 25, 25, 25, -25, 175, 0, 100, 0],
    ],
  ];

  function shouldShowAliveFilterButton({ mvpOpen = false, mvpAliveOnly = false, aliveTotal = 0, total = 0 } = {}) {
    if (!mvpOpen || total <= 0) return false;
    if (mvpAliveOnly) return true;
    return aliveTotal > 0 && aliveTotal < total;
  }

  function classifyRotationStatus(rawStatus) {
    const raw = String(rawStatus || "").trim();
    if (!raw) return { pillText: "", bannerText: "", isWarn: false };
    const lead = raw.split("，下一張")[0].trim();
    const shortLead = lead.replace(/^這張還剩\s*/, "剩 ").trim();
    if (!shortLead) return { pillText: "", bannerText: "", isWarn: false };
    const isWarn = shortLead.includes("暫停");
    if (shortLead.length > 9 || /隊長|跟隨|輪替/.test(shortLead)) {
      return { pillText: "", bannerText: shortLead, isWarn };
    }
    return { pillText: shortLead, bannerText: "", isWarn };
  }

  function formatDropRate(rate) {
    const pct = (Number(rate) || 0) / 100;
    if (pct <= 0) return "0%";
    return `${+pct.toFixed(2)}%`;
  }

  function formatRespawnDuration(sec, varSec = 0) {
    const fmt = (s) => {
      if (s >= 3600) return `${+(s / 3600).toFixed(2)} 小時`;
      if (s >= 60) return `${+(s / 60).toFixed(1)} 分`;
      return `${s} 秒`;
    };
    const base = Math.max(0, Number(sec) || 0);
    const v = Math.max(0, Number(varSec) || 0);
    if (!base) return "";
    return v > 0 ? `${fmt(base)}～${fmt(base + v)}` : fmt(base);
  }

  function getElementModifiers(defElement, defLv = 1) {
    const defIdx = ELEMENTS_ORDER.indexOf(String(defElement || "neutral"));
    if (defIdx < 0) return [];
    const lv = Math.min(4, Math.max(1, Number(defLv) || 1));
    const table = ATTRIBUTE_TABLE[lv - 1];
    return ELEMENTS_ORDER.map((atk, i) => ({
      element: atk,
      label: ELEMENT_NAMES[atk] || atk,
      pct: table[i][defIdx],
    }));
  }

  function buildMonsterDetailModel(monId, catalogs = {}) {
    const id = Number(monId);
    if (!Number.isFinite(id) || id <= 0) return null;
    const idStr = String(id);
    const dropMob = catalogs.dropCatalog?.monsters?.[idStr] || null;
    const meta = catalogs.monsterMeta?.[idStr] || null;
    const det = catalogs.monsterDetails?.[idStr] || null;
    if (!dropMob && !meta && !det) return null;

    const itemById = new Map();
    if (catalogs.dropCatalog?.items) {
      for (const [iid, row] of Object.entries(catalogs.dropCatalog.items)) {
        if (Array.isArray(row)) itemById.set(Number(iid), String(row[0] || `#${iid}`));
      }
    }
    if (Array.isArray(catalogs.itemLabels)) {
      for (const row of catalogs.itemLabels) {
        if (Array.isArray(row) && row.length >= 2 && !itemById.has(Number(row[0]))) {
          itemById.set(Number(row[0]), String(row[1] || `#${row[0]}`));
        }
      }
    }

    const name = String(dropMob?.[0] || meta?.[0] || `#${id}`);
    const lv = Number(dropMob?.[1] ?? meta?.[1] ?? 1);
    const bossCode = dropMob ? Number(dropMob[2] || 0) : (meta?.[3] === "mvp" ? 2 : meta?.[3] === "boss" ? 1 : 0);
    const kind = bossCode === 2 ? "mvp" : bossCode === 1 ? "boss" : "normal";
    const aggro = Boolean(dropMob ? dropMob[3] : meta?.[2]);
    const element = String(dropMob?.[4] || "neutral");
    const race = String(dropMob?.[5] || "formless");
    const size = String(dropMob?.[6] || "medium");
    const elementLv = Number(det?.[5] || 1);

    const rawDrops = Array.isArray(dropMob?.[7]) ? dropMob[7] : [];
    const drops = [];
    const mvpDrops = [];
    for (const d of rawDrops) {
      if (!Array.isArray(d) || !d[0]) continue;
      const itemId = Number(d[0]);
      const rate = Number(d[1] || 0);
      const dKind = Number(d[2] || 0); // 0=normal, 1=card, 2=mvp
      const entry = {
        id: itemId,
        name: itemById.get(itemId) || `#${itemId}`,
        rate,
        rateText: formatDropRate(rate),
        isCard: dKind === 1,
        isMvpDrop: dKind === 2,
      };
      if (dKind === 2) mvpDrops.push(entry);
      else drops.push(entry);
    }
    drops.sort((a, b) => (b.isCard ? 1 : 0) - (a.isCard ? 1 : 0) || b.rate - a.rate || a.id - b.id);

    const maps = [];
    const rawMaps = Array.isArray(catalogs.roCatalog) ? catalogs.roCatalog : (Array.isArray(catalogs.roCatalog?.maps) ? catalogs.roCatalog.maps : []);
    for (const m of rawMaps) {
      const hit = (Array.isArray(m?.monsters) ? m.monsters : []).find((x) => Number(x?.id) === id);
      if (!hit) continue;
      const respawnText = Array.isArray(hit.respawn) ? formatRespawnDuration(hit.respawn[0], hit.respawn[1]) : "";
      maps.push({
        id: String(m.id || ""),
        name: String(m.name || m.id || ""),
        region: String(m.region || ""),
        respawnText,
      });
    }

    return {
      id,
      name,
      lv,
      kind,
      aggro,
      stationary: Boolean(det?.[14]),
      element,
      elementLabel: ELEMENT_NAMES[element] || element,
      elementLv,
      race,
      raceLabel: RACE_NAMES[race] || race,
      size,
      sizeLabel: SIZE_NAMES[size] || size,
      hp: det ? Number(det[0] || 0) : null,
      atkMin: det ? Number(det[1] || 0) : null,
      atkMax: det ? Number(det[2] || 0) : null,
      def: det ? Number(det[3] || 0) : null,
      mdef: det ? Number(det[4] || 0) : null,
      baseExp: det ? Number(det[6] || 0) : null,
      jobExp: det ? Number(det[7] || 0) : null,
      mvpExp: det ? Number(det[8] || 0) : 0,
      hit: det ? Number(det[9] || 0) : null,
      flee: det ? Number(det[10] || 0) : null,
      range: det ? Number(det[11] || 1) : null,
      attackDelay: det ? Number(det[12] || 0) : null,
      walkSpeed: det ? Number(det[13] || 0) : null,
      stats: Array.isArray(det?.[15]) ? det[15] : null,
      elementMods: getElementModifiers(element, elementLv),
      drops,
      mvpDrops,
      maps,
    };
  }

  function buildItemDetailModel(itemId, catalogs = {}) {
    const id = Number(itemId);
    if (!Number.isFinite(id) || id <= 0) return null;
    const idStr = String(id);
    const dropItem = catalogs.dropCatalog?.items?.[idStr] || null;
    const det = catalogs.itemDetails?.[idStr] || null;
    let labelRow = null;
    if (Array.isArray(catalogs.itemLabels)) {
      labelRow = catalogs.itemLabels.find((r) => Array.isArray(r) && Number(r[0]) === id) || null;
    }
    if (!dropItem && !det && !labelRow) return null;

    const name = String(dropItem?.[0] || labelRow?.[1] || `#${id}`);
    const category = String(dropItem?.[1] || (labelRow?.[2] === "card" ? "card" : "etc"));
    const sell = Number(dropItem?.[2] || 0);
    const weight = Number(dropItem?.[3] || 0);
    const cardSlots = Number(dropItem?.[4] || 0);

    const eqRow = catalogs.equipReq?.items?.[idStr] || null;
    const equipLv = eqRow ? Number(eqRow[0] || 0) : 0;
    const jobIdx = eqRow ? Number(eqRow[1]) : -1;
    const weaponType = eqRow?.[2] ? String(eqRow[2]) : "";
    const jobLabels = catalogs.jobLabels && typeof catalogs.jobLabels === "object" ? catalogs.jobLabels : {};
    let jobsLabel = "";
    if (category === "equipment") {
      if (jobIdx < 0) jobsLabel = "全職業";
      else {
        const list = catalogs.equipReq?.jobSets?.[jobIdx];
        jobsLabel = Array.isArray(list) && list.length
          ? list.map((j) => jobLabels[j] || j).join("、")
          : "無可用職業";
      }
    }

    const slots = Array.isArray(det?.slots) ? det.slots : [];
    const slotLabels = [...new Set(slots.map((s) => EQUIP_SLOT_NAMES[s] || s))];
    const slotType = det?.slotType ? String(det.slotType) : "";
    const ele = det?.ele ? String(det.ele) : "";

    // Build reverse drop sources (which monsters drop this item + their spawn maps)
    const mapsByMobId = new Map();
    const rawMaps = Array.isArray(catalogs.roCatalog) ? catalogs.roCatalog : (Array.isArray(catalogs.roCatalog?.maps) ? catalogs.roCatalog.maps : []);
    for (const m of rawMaps) {
      for (const mon of (Array.isArray(m?.monsters) ? m.monsters : [])) {
        const mid = Number(mon?.id || 0);
        if (!mid) continue;
        if (!mapsByMobId.has(mid)) mapsByMobId.set(mid, []);
        mapsByMobId.get(mid).push({ id: String(m.id || ""), name: String(m.name || m.id || "") });
      }
    }

    const sources = [];
    if (catalogs.dropCatalog?.monsters) {
      for (const [midStr, mRow] of Object.entries(catalogs.dropCatalog.monsters)) {
        if (!Array.isArray(mRow) || !Array.isArray(mRow[7])) continue;
        const mId = Number(midStr);
        for (const d of mRow[7]) {
          if (!Array.isArray(d) || Number(d[0]) !== id) continue;
          const rate = Number(d[1] || 0);
          const dKind = Number(d[2] || 0);
          const bossCode = Number(mRow[2] || 0);
          sources.push({
            monsterId: mId,
            monsterName: String(mRow[0] || `#${mId}`),
            monsterLv: Number(mRow[1] || 1),
            monsterKind: bossCode === 2 ? "mvp" : bossCode === 1 ? "boss" : "normal",
            rate,
            rateText: formatDropRate(rate),
            isCard: dKind === 1,
            isMvpDrop: dKind === 2,
            maps: mapsByMobId.get(mId) || [],
          });
        }
      }
    }
    sources.sort((a, b) => b.rate - a.rate || a.monsterLv - b.monsterLv || a.monsterId - b.monsterId);

    return {
      id,
      name,
      category,
      categoryLabel: CATEGORY_NAMES[category] || category,
      desc: det?.desc ? String(det.desc) : "",
      sell,
      buy: det?.buy ? Number(det.buy) : 0,
      weight,
      cardSlots,
      noSell: Boolean(det?.noSell),
      noTrade: Boolean(det?.noTrade),
      refineable: Boolean(det?.refineable),
      atk: det?.atk != null ? Number(det.atk) : null,
      def: det?.def != null ? Number(det.def) : null,
      wLv: det?.wLv ? Number(det.wLv) : 0,
      equipLv,
      useLv: det?.useLv ? Number(det.useLv) : 0,
      slots,
      slotLabels,
      slotType,
      slotTypeLabel: slotType ? (CARD_SLOT_NAMES[slotType] || slotType) : "",
      ele,
      eleLabel: ele ? (ELEMENT_NAMES[ele] || ele) : "",
      weaponType,
      weaponTypeLabel: weaponType ? (WEAPON_NAMES[weaponType] || weaponType) : "",
      jobsLabel,
      sources,
    };
  }

  function toAssetBlob(raw, mimeType = "image/png") {
    if (!raw) return null;
    if (typeof Blob !== "undefined" && raw instanceof Blob) {
      return raw.type ? raw : raw.slice(0, raw.size, mimeType);
    }
    if (raw instanceof Uint8Array || raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) {
      return typeof Blob !== "undefined" ? new Blob([raw], { type: mimeType }) : null;
    }
    if (typeof raw === "object") {
      if (typeof Blob !== "undefined" && raw.blob instanceof Blob) {
        return raw.blob.type ? raw.blob : raw.blob.slice(0, raw.blob.size, mimeType);
      }
      if (raw.bytes) {
        return typeof Blob !== "undefined" ? new Blob([raw.bytes], { type: raw.type || mimeType }) : null;
      }
    }
    return null;
  }

  function collectMapThumbEntriesFromPack({ baseRecord = null, watchEntries = [] } = {}) {
    const entries = new Map();
    if (baseRecord && baseRecord.enabled !== false) {
      const fileMap = baseRecord.files instanceof Map
        ? baseRecord.files
        : (baseRecord.data instanceof Map ? baseRecord.data : null);
      if (fileMap) {
        for (const [p, raw] of fileMap.entries()) {
          if (typeof p !== "string" || !MAP_THUMB_PATH_RE.test(p)) continue;
          const mime = p.endsWith(".jpg") ? "image/jpeg" : "image/png";
          entries.set(p, () => toAssetBlob(raw, mime));
        }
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
        if (entries.has(p) || !MAP_THUMB_PATH_RE.test(p)) continue;
        if (!Array.isArray(range) || range.length < 2) continue;
        const start = Number(range[0]);
        const size = Number(range[1]);
        if (!Number.isFinite(start) || !Number.isFinite(size) || start < 0 || size <= 0) continue;
        const mime = p.endsWith(".jpg") ? "image/jpeg" : "image/png";
        entries.set(p, () => archive.slice(start, start + size, mime));
      }
    }
    return entries;
  }

  function resolveMapThumbCandidate(mapId, lookupFn) {
    const id = String(mapId || "").trim();
    if (!id || typeof lookupFn !== "function") return null;
    const miniPath = `client/map/${id}.png`;
    const miniBlob = lookupFn(miniPath);
    if (miniBlob) return { path: miniPath, isScene: false, blob: miniBlob };
    const scenePath = `client/backdrop/map/${id}.jpg`;
    const sceneBlob = lookupFn(scenePath);
    if (sceneBlob) return { path: scenePath, isScene: true, blob: sceneBlob };
    return null;
  }

  function formatCompactMinutes(totalMins) {
    const m = Math.max(1, Math.round(Number(totalMins) || 0));
    if (m < 60) return `${m}分`;
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r > 0 ? `${h}h${r}m` : `${h}h`;
  }

  function parseMvpStatusLine(line) {
    const text = String(line || "").trim();
    if (!text) return null;
    if (text === "這張圖沒有 MVP") {
      return { state: "none", names: [], mins: null, raw: text };
    }
    const aliveMatch = text.match(/^MVP\s*活著[（(](.+)[）)]$/);
    if (aliveMatch) {
      const inner = aliveMatch[1].trim();
      const firstPart = inner.split(/[；;]/)[0].replace(/^\d+\s*隻輪流出現[:：]\s*/, "").trim();
      const names = firstPart.split(/[、,，]/).map((s) => s.trim()).filter(Boolean);
      return { state: "alive", names, mins: 0, raw: text };
    }
    const respawnMatch = text.match(/^MVP\s*重生中.*?約\s*(\d+)\s*分鐘[（(](.+)[）)]$/);
    if (respawnMatch) {
      const mins = Number(respawnMatch[1]);
      const inner = respawnMatch[2].trim().replace(/^\d+\s*隻輪流出現[:：]\s*/, "");
      const names = inner.split(/[、,，]/).map((s) => s.trim()).filter(Boolean);
      return { state: "respawn", names, mins: Number.isFinite(mins) ? mins : null, raw: text };
    }
    const unknownMatch = text.match(/^MVP\s*還沒開始計時.*[（(](.+)[）)]$/);
    if (unknownMatch) {
      const inner = unknownMatch[1].trim().replace(/^\d+\s*隻輪流出現[:：]\s*/, "");
      const names = inner.split(/[、,，]/).map((s) => s.trim()).filter(Boolean);
      return { state: "unknown", names, mins: null, raw: text };
    }
    return { state: "unknown", names: [], mins: null, raw: text };
  }

  function summarizeMapMvpEntries(lines) {
    const parsed = (Array.isArray(lines) ? lines : [])
      .map(parseMvpStatusLine)
      .filter(Boolean);
    if (!parsed.length) {
      return { state: "none", pillText: "—", tooltip: "", aliveCount: 0, respawnCount: 0 };
    }
    const alive = parsed.filter((p) => p.state === "alive");
    const respawning = parsed.filter((p) => p.state === "respawn");
    const unknown = parsed.filter((p) => p.state === "unknown");
    const tooltip = parsed.map((p) => p.raw).join("\n");

    if (alive.length > 0) {
      const firstName = alive[0].names[0] || "MVP";
      const pillText = alive.length > 1
        ? `● ${firstName} +${alive.length - 1}`
        : `● ${firstName}`;
      return { state: "alive", pillText, tooltip, aliveCount: alive.length, respawnCount: respawning.length };
    }
    if (respawning.length > 0) {
      const soonest = respawning.slice().sort((a, b) => (a.mins ?? 99999) - (b.mins ?? 99999))[0];
      const timeStr = soonest.mins !== null ? formatCompactMinutes(soonest.mins) : "重生中";
      const bossName = soonest.names[0] || "";
      const pillText = bossName ? `${timeStr} · ${bossName}` : timeStr;
      return { state: "respawn", pillText, tooltip, aliveCount: 0, respawnCount: respawning.length };
    }
    if (unknown.length > 0) {
      return { state: "unknown", pillText: "未計時", tooltip, aliveCount: 0, respawnCount: 0 };
    }
    return { state: "none", pillText: "—", tooltip: "這張圖沒有 MVP", aliveCount: 0, respawnCount: 0 };
  }

  function parseBuffLine(line) {
    const raw = String(line || "").trim();
    if (!raw || raw === "（沒有）") return null;
    const body = raw.replace(/^▲\s*/, "");
    // Match trailing "（..., 剩 X）"
    const m = body.match(/^(.*?)[（(]([^）()]+?)[，,]\s*剩\s*([^）()]+?)[）)]$/);
    if (m) {
      const name = m[1].replace(/[（(]效果給同圖的隊友[^）)]*[）)]/g, "").trim();
      const kind = m[2].trim();
      const remain = m[3].replace(/\s*的掛機時間$/, "").replace(/\s+/g, "").trim();
      return { name: name || body, kind, remain, raw };
    }
    return { name: body, kind: "", remain: "", raw };
  }

  function buildWarpMemoViewModel(snapshot, mapNameFn = (id) => id) {
    if (!snapshot || typeof snapshot !== "object") return null;
    const rawLv = Number(snapshot.character?.skills?.[WARP_PORTAL_SKILL] ?? 0);
    const lv = Math.max(0, Math.min(4, Math.floor(rawLv)));
    if (lv < 1) return null;
    const slotCount = Math.max(0, Math.min(3, lv - 1));
    const curMapId = String(snapshot.mapId || "");
    const dead = snapshot.activity === "dead";
    const memoArr = Array.isArray(snapshot.warpMemo) ? snapshot.warpMemo : [];
    const gems = (Array.isArray(snapshot.inventory) ? snapshot.inventory : [])
      .filter((st) => Number(st?.itemId) === BLUE_GEMSTONE_ID)
      .reduce((acc, st) => acc + (Number(st?.qty) || 0), 0);
    const slots = [];
    for (let i = 0; i < slotCount; i += 1) {
      const mid = memoArr[i] ? String(memoArr[i]) : null;
      slots.push({
        index: i,
        mapId: mid,
        mapName: mid ? String(mapNameFn(mid) || mid) : "",
        isHere: Boolean(mid && mid === curMapId),
        canWarp: Boolean(mid && mid !== curMapId && !dead),
      });
    }
    return { lv, slotCount, curMapId, dead, gems, slots };
  }

  function findLocationPanel(doc = typeof document !== "undefined" ? document : null) {
    if (!doc) return null;
    const legends = doc.querySelectorAll(".xp-group > .legend");
    for (const leg of legends) {
      if ((leg.textContent || "").trim() === "地點與戰況") {
        const grp = leg.parentElement;
        const inner = grp?.querySelector(":scope > .grid.gap-1") || grp;
        if (inner) return { kind: "classic", panel: grp, body: inner };
      }
    }
    const captions = doc.querySelectorAll(".xp-title .caption, .xp-title");
    for (const cap of captions) {
      if ((cap.textContent || "").trim() === "地點與目標") {
        const win = cap.closest(".xp-window") || cap.parentElement?.parentElement;
        const body = win?.querySelector(".grid.gap-1") || null;
        if (win && body) return { kind: "ui2", panel: win, body };
      }
    }
    return null;
  }

  function isNativeMapPickerDrawer(el) {
    if (!el || !el.classList?.contains("xp-sunken")) return false;
    const btns = [...(el.querySelectorAll?.("button") || [])];
    return btns.some((b) => (b.textContent || "").trim() === "前往");
  }

  // Outward geographic order starting from Prontera (for towns & region tie-breaking)
  const TOWN_OUTWARD_ORDER = [
    "prontera",
    "izlude",
    "payon",
    "pay_arche",
    "geffen",
    "morocc",
    "moc_ruins",
    "alberta",
    "aldebaran",
    "xmas",
    "comodo",
    "umbala",
    "niflheim",
    "ayothaya",
    "gonryun",
    "amatsu",
    "louyang",
    "moscovia",
    "yuno",
    "einbroch",
    "einbech",
    "hugel",
    "lighthalzen",
    "rachel",
    "veins",
    "manuk",
  ];
  const TOWN_OUTWARD_RANK = new Map(TOWN_OUTWARD_ORDER.map((id, idx) => [id, idx]));

  // Canonical outward ring order from Prontera (matched by unmasked map ID so it works even with masked packs)
  const REGION_OUTWARD_RULES = [
    /^(prontera|prt_)/,
    /^(izlude|iz_)/,
    /^(payon|pay_(?!fild04$))/,
    /^(geffen|gef_|orcsdun)/,
    /^(morocc|moc_|in_sphinx|anthell|pay_fild04$)/,
    /^(mjolnir_|mjo_dun)/,
    /^(alberta|treasure|tur_dun)/,
    /^(aldebaran|alde_|c_tower)/,
    /^xmas/,
    /^(comodo|cmd_|beach_dun)/,
    /^(umbala|um_|yggdrasil)/,
    /^(glast_|gl_)/,
    /^(niflheim|nif_)/,
    /^(ayothaya|ayo_)/,
    /^(gonryun|gon_)/,
    /^(amatsu|ama_)/,
    /^(louyang|lou_)/,
    /^(moscovia|mosk_)/,
    /^(yuno|mag_dun|kh_dun)/,
    /^(einbroch|einbech|ein_)/,
    /^(hugel|hu_|abyss_|odin_)/,
    /^(lighthalzen|lhz_)/,
    /^(juperos|jupe_)/,
    /^(rachel|ra_|ice_dun)/,
    /^(veins|ve_|thor_)/,
    /^(nameless|abbey)/,
    /^(manuk|man_)/,
  ];

  function getMapOutwardRank(mapId) {
    const id = String(mapId || "");
    for (let i = 0; i < REGION_OUTWARD_RULES.length; i += 1) {
      if (REGION_OUTWARD_RULES[i].test(id)) return i;
    }
    return REGION_OUTWARD_RULES.length;
  }

  function isFieldMapId(mapId) {
    const id = String(mapId || "");
    return /_fild\d*$/i.test(id)
      || /^mjolnir_\d+$/i.test(id)
      || id === "glast_01"
      || id === "nameless_n"
      || id === "yggdrasil01";
  }

  function compareMapIdNumeric(aId, bId) {
    const aParts = String(aId || "").toLowerCase().split(/(\d+)/);
    const bParts = String(bId || "").toLowerCase().split(/(\d+)/);
    const len = Math.max(aParts.length, bParts.length);
    for (let i = 0; i < len; i += 1) {
      const ap = aParts[i];
      const bp = bParts[i];
      if (ap === bp) continue;
      if (ap === undefined) return -1;
      if (bp === undefined) return 1;
      const aNum = /^\d+$/.test(ap);
      const bNum = /^\d+$/.test(bp);
      if (aNum && bNum) {
        const diff = Number(ap) - Number(bp);
        if (diff !== 0) return diff;
        if (ap.length !== bp.length) return ap.length - bp.length;
      } else {
        const cmp = ap.localeCompare(bp, "en");
        if (cmp !== 0) return cmp;
      }
    }
    return 0;
  }

  function buildMapPickerCatalog({ roCatalog, marketTowns, monsterMeta, mapDrops, itemLabels } = {}) {
    const monMeta = monsterMeta && typeof monsterMeta === "object" ? monsterMeta : {};
    const dropsByMap = mapDrops && typeof mapDrops === "object" ? mapDrops : {};
    const itemNameById = new Map();
    if (Array.isArray(itemLabels)) {
      for (const row of itemLabels) {
        if (Array.isArray(row) && row.length >= 2) {
          itemNameById.set(Number(row[0]), String(row[1] || ""));
        }
      }
    }

    const entries = [];
    const seen = new Set();

    // 1. Towns from marketTowns
    if (marketTowns && typeof marketTowns === "object") {
      for (const [id, name] of Object.entries(marketTowns)) {
        const mid = String(id || "").trim();
        const nm = String(name || mid).trim();
        if (!mid || seen.has(mid)) continue;
        seen.add(mid);
        entries.push({
          id: mid,
          name: nm,
          region: "城鎮",
          isTown: true,
          monsters: [],
          minLv: 0,
          maxLv: 0,
          feeLv: 0,
          hasMvp: false,
          mvpNames: [],
          drops: [],
          searchHay: `${nm} ${mid} 城鎮`.toLowerCase(),
        });
      }
    }

    // 2. Hunting / Dungeon maps from roCatalog (array or { maps: [] })
    const rawMaps = Array.isArray(roCatalog) ? roCatalog : (Array.isArray(roCatalog?.maps) ? roCatalog.maps : []);
    for (const m of rawMaps) {
      const mid = String(m?.id || "").trim();
      if (!mid || seen.has(mid)) continue;
      seen.add(mid);
      const nm = String(m.name || mid).trim();
      const region = String(m.region || "其他").trim() || "其他";
      const rawMons = Array.isArray(m.monsters) ? m.monsters : [];
      let minLv = Infinity;
      let maxLv = 0;
      let normalMaxLv = 0;
      let allMaxLv = 0;
      const mvpNames = [];
      const monsters = [];

      for (const mon of rawMons) {
        const monId = Number(mon?.id || 0);
        const meta = monMeta[String(monId)];
        const lv = Array.isArray(meta) ? Number(meta[1] || 0) : Number(mon?.lv || 0);
        const bossMeta = Array.isArray(meta) ? String(meta[3] || "") : "";
        const kind = mon?.kind || (bossMeta === "mvp" ? "mvp" : bossMeta === "boss" ? "boss" : "normal");
        const mName = String(mon?.name || (Array.isArray(meta) ? meta[0] : "") || `#${monId}`);
        if (lv > 0) {
          if (lv < minLv) minLv = lv;
          if (lv > maxLv) maxLv = lv;
          allMaxLv = Math.max(allMaxLv, lv);
          if (kind === "normal") normalMaxLv = Math.max(normalMaxLv, lv);
        }
        if (kind === "mvp") mvpNames.push(mName);
        monsters.push({ id: monId, name: mName, lv, kind });
      }
      monsters.sort((a, b) => {
        const rank = (k) => (k === "mvp" ? 0 : k === "boss" ? 1 : 2);
        return rank(a.kind) - rank(b.kind) || b.lv - a.lv;
      });

      const rawDrops = Array.isArray(dropsByMap[mid]) ? dropsByMap[mid] : [];
      const drops = rawDrops.map((d) => {
        const itemId = Number(Array.isArray(d) ? d[0] : 0);
        const isCard = Boolean(Array.isArray(d) ? d[2] : false);
        const rate = Number(Array.isArray(d) ? d[1] : 0);
        return {
          id: itemId,
          name: itemNameById.get(itemId) || `#${itemId}`,
          isCard,
          rate,
        };
      });

      const isTown = monsters.length === 0 && region === "城鎮";
      const feeLv = isTown ? 0 : (normalMaxLv || allMaxLv);
      entries.push({
        id: mid,
        name: nm,
        region,
        isTown,
        monsters,
        minLv: Number.isFinite(minLv) ? minLv : 0,
        maxLv,
        feeLv,
        hasMvp: mvpNames.length > 0,
        mvpNames,
        drops,
        searchHay: [nm, mid, region, ...monsters.map((x) => x.name), ...drops.map((d) => d.name)].join(" ").toLowerCase(),
      });
    }

    // Compute region-level progression stats (Prontera first -> outward low-to-high level -> intra-region numeric ID)
    const regionStats = new Map();
    for (const e of entries) {
      if (e.isTown) continue;
      let st = regionStats.get(e.region);
      if (!st) {
        st = { isProntera: false, outwardRank: Infinity, lvs: [], minLv: Infinity, maxLv: 0 };
        regionStats.set(e.region, st);
      }
      const rank = getMapOutwardRank(e.id);
      if (rank === 0) st.isProntera = true;
      if (rank < st.outwardRank) st.outwardRank = rank;
      const repLv = e.feeLv > 0 ? e.feeLv : (e.maxLv > 0 ? e.maxLv : e.minLv);
      if (repLv > 0) st.lvs.push(repLv);
      if (e.minLv > 0 && e.minLv < st.minLv) st.minLv = e.minLv;
      if (e.maxLv > st.maxLv) st.maxLv = e.maxLv;
    }
    for (const st of regionStats.values()) {
      const sortedLvs = st.lvs.slice().sort((x, y) => x - y);
      st.medLv = sortedLvs.length ? sortedLvs[Math.floor(sortedLvs.length / 2)] : 9999;
      st.avgLv = sortedLvs.length ? sortedLvs.reduce((acc, v) => acc + v, 0) / sortedLvs.length : 9999;
      st.minLv = Number.isFinite(st.minLv) ? st.minLv : 0;
    }

    entries.sort((a, b) => {
      if (a.isTown !== b.isTown) return a.isTown ? -1 : 1;
      if (a.isTown && b.isTown) {
        const ra = TOWN_OUTWARD_RANK.has(a.id) ? TOWN_OUTWARD_RANK.get(a.id) : 999;
        const rb = TOWN_OUTWARD_RANK.has(b.id) ? TOWN_OUTWARD_RANK.get(b.id) : 999;
        return ra - rb || compareMapIdNumeric(a.id, b.id);
      }
      if (a.region !== b.region) {
        const sa = regionStats.get(a.region);
        const sb = regionStats.get(b.region);
        if (sa.isProntera !== sb.isProntera) return sa.isProntera ? -1 : 1;
        if (sa.medLv !== sb.medLv) return sa.medLv - sb.medLv;
        if (Math.abs(sa.avgLv - sb.avgLv) > 1e-6) return sa.avgLv - sb.avgLv;
        if (sa.outwardRank !== sb.outwardRank) return sa.outwardRank - sb.outwardRank;
        return a.region.localeCompare(b.region, "zh-Hant");
      }
      const fa = isFieldMapId(a.id) ? 0 : 1;
      const fb = isFieldMapId(b.id) ? 0 : 1;
      if (fa !== fb) return fa - fb;
      return compareMapIdNumeric(a.id, b.id);
    });
    return entries;
  }

  function computeMapWarpFee(mapEntry, snapshot) {
    const mapId = String(mapEntry?.id || "");
    const baseLv = Number(snapshot?.character?.baseLv || 0);
    const saveMap = String(snapshot?.saveMap || "");
    const zeny = Number(snapshot?.character?.zeny ?? Infinity);
    const dead = snapshot?.activity === "dead";

    let rawFee = 0;
    if (mapEntry?.isTown || !(mapEntry?.feeLv > 0)) {
      rawFee = WARP_FEE_TOWN;
    } else if (mapEntry.feeLv <= WARP_FEE_FREE_MAP_LV) {
      rawFee = 0;
    } else {
      rawFee = Math.floor(mapEntry.feeLv * mapEntry.feeLv * 1.5) + mapEntry.feeLv * 10;
    }

    const isSave = Boolean(saveMap && saveMap === mapId);
    const fee = (baseLv > 0 && baseLv <= WARP_FEE_FREE_MAX_LV) || isSave ? 0 : rawFee;

    const lv = Math.min(4, Math.floor(Number(snapshot?.character?.skills?.[WARP_PORTAL_SKILL] ?? 0)));
    const slotCount = Math.max(0, Math.min(3, lv - 1));
    const usableMemo = (Array.isArray(snapshot?.warpMemo) ? snapshot.warpMemo : []).slice(0, slotCount).filter(Boolean);
    const gems = (Array.isArray(snapshot?.inventory) ? snapshot.inventory : [])
      .filter((st) => Number(st?.itemId) === BLUE_GEMSTONE_ID)
      .reduce((acc, st) => acc + (Number(st?.qty) || 0), 0);
    const portalReady = fee > BLUE_GEMSTONE_PRICE
      && snapshot?.config?.autoWarpPortal !== false
      && !dead
      && lv >= 2
      && usableMemo.includes(mapId)
      && gems > 0;

    const shortZeny = !portalReady && Number.isFinite(zeny) && fee > zeny ? fee - zeny : 0;
    const label = portalReady
      ? "傳送之陣"
      : fee <= 0
        ? (isSave ? "免費（儲存點）" : "免費")
        : `${fee.toLocaleString()} z`;

    return { fee, portalReady, shortZeny, label, isMemo: usableMemo.includes(mapId) };
  }

  function findMatchedDrops(entry, query) {
    const kw = String(query || "").trim().toLowerCase();
    if (!kw || !Array.isArray(entry?.drops) || entry.drops.length === 0) return [];
    const tokens = kw.split(/\s+/).filter(Boolean);
    if (!tokens.length) return [];
    const allMatch = entry.drops.filter((d) => {
      const nm = String(d?.name || "").toLowerCase();
      return tokens.every((tk) => nm.includes(tk));
    });
    const hits = allMatch.length
      ? allMatch
      : entry.drops.filter((d) => {
        const nm = String(d?.name || "").toLowerCase();
        return tokens.some((tk) => nm.includes(tk));
      });
    return hits.slice().sort((a, b) => {
      const aExact = String(a.name || "").toLowerCase() === kw ? 1 : 0;
      const bExact = String(b.name || "").toLowerCase() === kw ? 1 : 0;
      return bExact - aExact || (b.rate || 0) - (a.rate || 0) || (b.isCard ? 1 : 0) - (a.isCard ? 1 : 0);
    });
  }

  function filterMapPickerEntries(entries, {
    tab = "all",
    region = "",
    query = "",
    favSet = new Set(),
    quickSet = new Set(),
  } = {}) {
    const kw = String(query || "").trim().toLowerCase();
    const tokens = kw ? kw.split(/\s+/).filter(Boolean) : [];
    const matched = (Array.isArray(entries) ? entries : []).filter((m) => {
      if (tab === "quick" && !favSet.has(m.id) && !quickSet.has(m.id)) return false;
      if (tab === "town" && !m.isTown) return false;
      if (tab === "hunt" && m.isTown) return false;
      if (tab === "mvp" && !m.hasMvp) return false;
      if (region && m.region !== region) return false;
      if (tokens.length && !tokens.every((tk) => m.searchHay.includes(tk))) return false;
      return true;
    });
    if (!tokens.length) return matched;
    // Rank search hits: direct map/id match -> monster match -> drop match sorted by highest drop rate!
    return matched.slice().sort((a, b) => {
      const scoreOf = (m) => {
        const nameId = `${m.name} ${m.id}`.toLowerCase();
        if (tokens.every((tk) => nameId.includes(tk))) return [0, 0];
        const monHay = m.monsters.map((x) => x.name).join(" ").toLowerCase();
        if (tokens.every((tk) => monHay.includes(tk))) return [1, 0];
        const dropHits = findMatchedDrops(m, kw);
        const topRate = dropHits.length ? (dropHits[0].rate || 0) : 0;
        return [2, -topRate];
      };
      const [ra, pa] = scoreOf(a);
      const [rb, pb] = scoreOf(b);
      return ra - rb || pa - pb || a.minLv - b.minLv || a.name.localeCompare(b.name, "zh-Hant");
    });
  }

  const exported = {
    formatCompactMinutes,
    parseMvpStatusLine,
    summarizeMapMvpEntries,
    parseBuffLine,
    buildWarpMemoViewModel,
    buildMapPickerCatalog,
    computeMapWarpFee,
    findMatchedDrops,
    filterMapPickerEntries,
    findLocationPanel,
    isNativeMapPickerDrawer,
    toAssetBlob,
    collectMapThumbEntriesFromPack,
    resolveMapThumbCandidate,
    classifyRotationStatus,
    shouldShowAliveFilterButton,
    formatDropRate,
    getElementModifiers,
    buildMonsterDetailModel,
    buildItemDetailModel,
  };

  root.PQConsoleLocationEnhancer = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }

  if (typeof document === "undefined" || typeof window === "undefined" || !root.chrome?.runtime?.getURL) {
    return;
  }
  if (!/^https:\/\/playpq\.com$/i.test(window.location.origin)) {
    return;
  }

  const LS_MVP_OPEN_KEY = "pq_loc_mvp_open_v1";
  const LS_MVP_ALIVE_ONLY_KEY = "pq_loc_mvp_alive_only_v1";
  const LS_BUFF_OPEN_KEY = "pq_loc_buff_open_v1";
  const LS_MAP_FAVS_KEY = "pq_loc_map_favs_v1";
  const LS_MAP_RECENT_KEY = "pq_loc_map_recent_v1";

  function readBoolPref(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      if (v === "1") return true;
      if (v === "0") return false;
    } catch {}
    return fallback;
  }

  function readStrListPref(key) {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || "[]");
      if (Array.isArray(parsed)) return parsed.map((x) => String(x || "").trim()).filter(Boolean);
    } catch {}
    return [];
  }

  function writeStrListPref(key, list) {
    try {
      localStorage.setItem(key, JSON.stringify(list));
    } catch {}
  }

  const state = {
    charId: "",
    snapshot: null,
    mapNameById: new Map(),
    mapIdByName: new Map(),
    mapEntries: [],
    mapEntryById: new Map(),
    population: {},
    popFetchedAt: 0,
    favMaps: new Set(readStrListPref(LS_MAP_FAVS_KEY)),
    recentMaps: readStrListPref(LS_MAP_RECENT_KEY).slice(0, 8),
    watchManifest: {},
    thumbPackPromise: null,
    thumbPackManifestKey: "",
    thumbUrlCache: new Map(),
    assetUrlCache: new Map(),
    rawCatalogs: {},
    detailCatalogsLoaded: false,
    detailCatalogsPromise: null,
    modal: {
      open: false,
      mode: "picker", // "picker" | "info"
      mobileView: "list", // "list" | "detail" (used at <= 680px)
      tab: "all",
      region: "",
      query: "",
      selectedId: "",
      detailStack: [],
      showAllDrops: false,
      detailRenderSeq: 0,
      backdropEl: null,
      dialogEl: null,
      mobileListBtnEl: null,
      mobileDetailBtnEl: null,
      listEl: null,
      detailEl: null,
      footInfoEl: null,
      goBtnEl: null,
      regionSelEl: null,
      tabBtns: new Map(),
      searchEl: null,
    },
    catalogLoaded: false,
    bootFetched: false,
    busy: false,
    feedback: "",
    feedbackTone: "",
    feedbackTimer: 0,
    mvpOpen: readBoolPref(LS_MVP_OPEN_KEY, true),
    mvpAliveOnly: readBoolPref(LS_MVP_ALIVE_ONLY_KEY, false),
    buffOpen: readBoolPref(LS_BUFF_OPEN_KEY, true),
    mountedBody: null,
    panelObserver: null,
    shell: null,
    sigs: {},
  };

  const mapNameOf = (mid) => state.mapNameById.get(mid) || mid;

  function detectCurrentCharName() {
    const classicName = [...document.querySelectorAll(".xp-title .caption")]
      .map((c) => {
        const t = (c.textContent || "").trim();
        return t.match(/^.+? - \[([^\]]+)\]\s+.+?\s+Lv\.\d+\s*\/\s*Job\s+\d+$/)?.[1]
          || t.match(/^P文字冒險Q - \[([^\]]+)\]/)?.[1];
      })
      .find(Boolean);
    if (classicName) return classicName;
    const ui2Name = document.querySelector(
      '.ui2-avatar + div > b:first-child, .ui2-mstatus button[aria-label="打開完整狀態"] > b:first-child, b[class*="text-[var(--ink-name"]'
    );
    return (ui2Name?.textContent || "").replace(/^[★☆✦✧✪✫✬✭✮✯]\s*/, "").trim();
  }

  function setFeedback(text, tone = "ok") {
    state.feedback = text || "";
    state.feedbackTone = tone || "";
    clearTimeout(state.feedbackTimer);
    if (state.feedback) {
      state.feedbackTimer = setTimeout(() => {
        state.feedback = "";
        state.feedbackTone = "";
        scheduleSync();
      }, 3600);
    }
    scheduleSync();
  }

  async function loadMapCatalog({ force = false } = {}) {
    if (state.catalogLoaded && !force && state.mapEntries.length > 0) return;
    state.catalogLoaded = true;
    try {
      const res = await chrome.runtime.sendMessage({
        type: "ro-vault:get-catalogs",
        keys: ["roCatalog", "marketTowns", "monsterMeta", "mapDrops", "itemLabels"],
      });
      const cats = res?.ok && res.catalogs ? res.catalogs : {};
      state.rawCatalogs = { ...state.rawCatalogs, ...cats };
      const nextWatchManifest = res?.meta?.watchManifest && typeof res.meta.watchManifest === "object"
        ? res.meta.watchManifest
        : null;
      if (nextWatchManifest) {
        const nextKey = Object.keys(nextWatchManifest).sort().join(",");
        if (nextKey !== state.thumbPackManifestKey) {
          state.watchManifest = nextWatchManifest;
          state.thumbPackPromise = null;
          clearThumbUrlCache();
        }
      }
      const entries = buildMapPickerCatalog(cats);
      state.mapEntries = entries;
      state.mapEntryById.clear();
      for (const e of entries) {
        state.mapEntryById.set(e.id, e);
        state.mapNameById.set(e.id, e.name);
        if (!state.mapIdByName.has(e.name)) state.mapIdByName.set(e.name, e.id);
      }
      scheduleSync();
      if (state.modal.open) {
        if (state.modal.mode === "picker") renderMapModalBody();
        else renderMapInfoBody();
      }
    } catch {}
  }

  async function ensureDetailCatalogs() {
    if (state.detailCatalogsLoaded) return state.rawCatalogs;
    if (state.detailCatalogsPromise) return state.detailCatalogsPromise;
    state.detailCatalogsPromise = (async () => {
      try {
        const res = await chrome.runtime.sendMessage({
          type: "ro-vault:get-catalogs",
          keys: ["dropCatalog", "monsterDetails", "itemDetails", "equipReq", "jobLabels"],
        });
        if (res?.ok && res.catalogs) {
          state.rawCatalogs = { ...state.rawCatalogs, ...res.catalogs };
          state.detailCatalogsLoaded = true;
        }
      } catch {}
      return state.rawCatalogs;
    })().finally(() => {
      state.detailCatalogsPromise = null;
    });
    return state.detailCatalogsPromise;
  }

  async function refreshMapPopulation() {
    if (Date.now() - state.popFetchedAt < 30000) return;
    state.popFetchedAt = Date.now();
    try {
      const res = await fetch("/api/maps/population", { credentials: "same-origin", signal: AbortSignal.timeout(8000) });
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      if (data?.maps && typeof data.maps === "object") {
        state.population = data.maps;
        if (state.modal.open) {
          if (state.modal.mode === "picker") renderMapModalBody();
          else renderMapInfoBody();
        }
      }
    } catch {}
  }

  function recordRecentMap(mapId) {
    const mid = String(mapId || "").trim();
    if (!mid) return;
    state.recentMaps = [mid, ...state.recentMaps.filter((x) => x !== mid)].slice(0, 8);
    writeStrListPref(LS_MAP_RECENT_KEY, state.recentMaps);
  }

  function toggleFavMap(mapId) {
    const mid = String(mapId || "").trim();
    if (!mid) return;
    if (state.favMaps.has(mid)) state.favMaps.delete(mid);
    else state.favMaps.add(mid);
    writeStrListPref(LS_MAP_FAVS_KEY, [...state.favMaps]);
    if (state.modal.open) renderMapModalBody();
  }

  async function resolveCharId() {
    if (state.charId) return state.charId;
    try {
      const res = await fetch("/api/characters", { credentials: "same-origin", signal: AbortSignal.timeout(8000) });
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data?.characters) ? data.characters : [];
        const curName = detectCurrentCharName();
        const hit = (curName ? list.find((c) => String(c?.name || "").trim() === curName) : null)
          || (list.length === 1 ? list[0] : null);
        if (hit?.id != null) {
          state.charId = String(hit.id);
          return state.charId;
        }
      }
    } catch {}
    return state.charId || "";
  }

  async function ensureInitialSnapshot() {
    if (state.snapshot || state.bootFetched) return;
    state.bootFetched = true;
    try {
      const cid = await resolveCharId();
      if (!cid || state.snapshot) return;
      const res = await fetch(`/api/characters/${encodeURIComponent(cid)}?deferCatchup=1`, {
        credentials: "same-origin",
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      const snap = data?.view?.snapshot || data?.snapshot;
      if (snap && typeof snap === "object" && !state.snapshot) {
        state.snapshot = snap;
        scheduleSync();
      }
    } catch {}
  }

  async function sendCommand(command) {
    if (state.busy) return false;
    state.busy = true;
    scheduleSync();
    try {
      const cid = await resolveCharId();
      if (!cid) throw new Error("無法確認目前角色 ID");
      for (let attempt = 0; attempt < 3; attempt += 1) {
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
          signal: AbortSignal.timeout(15000),
        });
        const text = await res.text();
        let body = {};
        try { body = text ? JSON.parse(text) : {}; } catch {}
        if (res.ok) {
          const view = body?.view && typeof body.view === "object" ? body.view : null;
          const snap = view?.snapshot || body?.snapshot || null;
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
          return true;
        }
        const code = body?.error?.code || `HTTP_${res.status}`;
        const message = body?.error?.message || `HTTP ${res.status}`;
        if (attempt < 2 && (RETRYABLE_CODES.has(code) || [429, 502, 503, 504].includes(res.status))) {
          await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
          continue;
        }
        throw new Error(message);
      }
      throw new Error("伺服器忙碌，請稍後再試");
    } catch (err) {
      setFeedback(`操作失敗：${err?.message || String(err)}`, "error");
      return false;
    } finally {
      state.busy = false;
      scheduleSync();
    }
  }

  async function warpToMap(mapId, label, { confirm = false } = {}) {
    if (!mapId || state.busy) return;
    if (state.snapshot?.activity === "dead") {
      setFeedback("死亡狀態無法傳送", "error");
      return;
    }
    if (state.snapshot?.mapId === mapId) return;
    const targetName = label || mapNameOf(mapId);
    if (confirm && !window.confirm(`確定要立即前往「${targetName}」嗎？\n（會中斷目前戰鬥並可能支付傳送費）`)) {
      return;
    }
    const ok = await sendCommand({ type: "selectMap", mapId });
    if (ok) {
      recordRecentMap(mapId);
      setFeedback(`✓ 已前往 ${targetName}`, "ok");
    }
    return ok;
  }

  // =========================================================================
  // Modal Map Picker (🗺 選擇前往地圖)
  // =========================================================================
  function closeMapModal() {
    state.modal.open = false;
    state.modal.detailStack = [];
    state.modal.showAllDrops = false;
    state.modal.mobileView = "list";
    if (state.modal.backdropEl) {
      state.modal.backdropEl.remove();
      state.modal.backdropEl = null;
    }
    state.modal.dialogEl = null;
    state.modal.mobileListBtnEl = null;
    state.modal.mobileDetailBtnEl = null;
    document.removeEventListener("keydown", onModalKeyDown, true);
    scheduleSync();
  }

  function isNarrowViewport() {
    return typeof window !== "undefined" && Boolean(window.matchMedia?.("(max-width: 680px)")?.matches);
  }

  function setModalMobileView(view) {
    state.modal.mobileView = view === "detail" ? "detail" : "list";
    if (state.modal.dialogEl) {
      state.modal.dialogEl.dataset.mobileView = state.modal.mobileView;
    }
    if (state.modal.mobileListBtnEl) {
      state.modal.mobileListBtnEl.classList.toggle("is-active", state.modal.mobileView === "list");
    }
    if (state.modal.mobileDetailBtnEl) {
      state.modal.mobileDetailBtnEl.classList.toggle("is-active", state.modal.mobileView === "detail");
    }
  }

  function updateMobileSwitcherLabels(filteredCount) {
    if (state.modal.mobileListBtnEl && Number.isFinite(filteredCount)) {
      state.modal.mobileListBtnEl.textContent = `地圖清單 (${filteredCount})`;
    }
    if (state.modal.mobileDetailBtnEl) {
      const sel = state.mapEntryById.get(state.modal.selectedId);
      state.modal.mobileDetailBtnEl.textContent = sel ? `詳情：${sel.name}` : "地圖詳情";
    }
  }

  function onModalKeyDown(e) {
    if (!state.modal.open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (state.modal.detailStack.length > 0) {
        state.modal.detailStack.pop();
        renderActiveDetail();
      } else {
        closeMapModal();
      }
    }
  }

  async function executeModalWarp(entry) {
    if (!entry || state.busy) return;
    if (entry.id === state.snapshot?.mapId) return;
    const ok = await warpToMap(entry.id, entry.name);
    if (ok) closeMapModal();
    else if (state.modal.open) {
      if (state.modal.mode === "picker") renderMapModalBody();
      else renderMapInfoBody();
    }
  }

  function getQuickMapSet() {
    const s = state.snapshot;
    const set = new Set(state.recentMaps);
    if (s?.saveMap) set.add(String(s.saveMap));
    for (const m of (Array.isArray(s?.warpMemo) ? s.warpMemo : [])) {
      if (m) set.add(String(m));
    }
    for (const m of (Array.isArray(s?.mapRotation?.maps) ? s.mapRotation.maps : [])) {
      if (m) set.add(String(m));
    }
    return set;
  }

  function clearThumbUrlCache() {
    for (const item of state.thumbUrlCache.values()) {
      if (item?.url) {
        try { URL.revokeObjectURL(item.url); } catch {}
      }
    }
    state.thumbUrlCache.clear();
    for (const url of state.assetUrlCache.values()) {
      if (url) {
        try { URL.revokeObjectURL(url); } catch {}
      }
    }
    state.assetUrlCache.clear();
  }

  async function loadLocalMapThumbPack() {
    const manifestKey = Object.keys(state.watchManifest || {}).sort().join(",");
    if (state.thumbPackPromise && state.thumbPackManifestKey === manifestKey) {
      return state.thumbPackPromise;
    }
    state.thumbPackManifestKey = manifestKey;
    const promise = (async () => {
      if (typeof indexedDB === "undefined") return new Map();
      try {
        if (typeof indexedDB.databases === "function") {
          const dbs = await indexedDB.databases().catch(() => null);
          if (Array.isArray(dbs) && !dbs.some((d) => d && d.name === "norn-resource-pack")) {
            return new Map();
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
        if (!records || records.size === 0) return new Map();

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
        return collectMapThumbEntriesFromPack({ baseRecord, watchEntries });
      } catch {
        return new Map();
      }
    })();

    state.thumbPackPromise = promise;
    const result = await promise;
    if (result.size === 0 && state.thumbPackPromise === promise) {
      // Allow retrying on next modal open if user installs a resource pack later
      state.thumbPackPromise = null;
    }
    return result;
  }

  async function resolveMapThumbUrl(mapId) {
    const id = String(mapId || "").trim();
    if (!id) return null;
    if (state.thumbUrlCache.has(id)) return state.thumbUrlCache.get(id);
    const packEntries = await loadLocalMapThumbPack();
    if (!packEntries || packEntries.size === 0) return null;
    const hit = resolveMapThumbCandidate(id, (p) => {
      const getter = packEntries.get(p);
      return typeof getter === "function" ? getter() : null;
    });
    if (!hit || !hit.blob) {
      state.thumbUrlCache.set(id, null);
      return null;
    }
    if (state.thumbUrlCache.size >= 100) clearThumbUrlCache();
    const url = URL.createObjectURL(hit.blob);
    const val = { url, isScene: hit.isScene };
    state.thumbUrlCache.set(id, val);
    return val;
  }

  async function resolveLocalPackAssetUrl(relPath) {
    const p = String(relPath || "").trim();
    if (!p) return "";
    if (state.assetUrlCache.has(p)) return state.assetUrlCache.get(p) || "";
    const packEntries = await loadLocalMapThumbPack();
    if (!packEntries || packEntries.size === 0) return "";
    const getter = packEntries.get(p);
    const blob = typeof getter === "function" ? getter() : null;
    if (!blob) {
      state.assetUrlCache.set(p, "");
      return "";
    }
    if (state.assetUrlCache.size >= 240) {
      for (const u of state.assetUrlCache.values()) {
        if (u) { try { URL.revokeObjectURL(u); } catch {} }
      }
      state.assetUrlCache.clear();
    }
    const url = URL.createObjectURL(blob);
    state.assetUrlCache.set(p, url);
    return url;
  }

  function pushDetailView(view) {
    if (!state.modal.open) return;
    const top = state.modal.detailStack[state.modal.detailStack.length - 1];
    if (top && top.type === view.type && top.id === view.id) return;
    state.modal.detailStack.push(view);
    renderActiveDetail();
  }

  function selectMapInActiveModal(mapId) {
    const entry = state.mapEntryById.get(String(mapId || ""));
    if (!entry) return;
    state.modal.selectedId = entry.id;
    state.modal.detailStack = [];
    state.modal.showAllDrops = false;
    if (state.modal.mode === "picker") renderMapModalBody();
    else renderMapInfoBody();
  }

  function buildDetailBackBar(mapEntry) {
    const bar = document.createElement("div");
    bar.className = "pq-detail-nav";
    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "pq-loc-mini-btn";
    backBtn.textContent = state.modal.detailStack.length > 1 ? "← 返回上一層" : `← 返回${mapEntry ? `「${mapEntry.name}」` : "地圖"}`;
    backBtn.addEventListener("click", () => {
      state.modal.detailStack.pop();
      renderActiveDetail();
    });
    bar.append(backBtn);
    if (state.modal.detailStack.length > 1) {
      const rootBtn = document.createElement("button");
      rootBtn.type = "button";
      rootBtn.className = "pq-loc-mini-btn";
      rootBtn.textContent = "回到地圖";
      rootBtn.addEventListener("click", () => {
        state.modal.detailStack = [];
        renderActiveDetail();
      });
      bar.append(rootBtn);
    }
    return bar;
  }

  function renderMonsterDetailInto(detail, monId, mapEntry, renderSeq) {
    detail.replaceChildren();
    detail.append(buildDetailBackBar(mapEntry));

    if (!state.detailCatalogsLoaded) {
      const loading = document.createElement("div");
      loading.className = "pq-map-empty";
      loading.textContent = "正在載入怪物詳細資料…";
      detail.append(loading);
      void ensureDetailCatalogs().then(() => {
        if (!state.modal.open || state.modal.detailRenderSeq !== renderSeq) return;
        renderActiveDetail();
      });
      return;
    }

    const model = buildMonsterDetailModel(monId, state.rawCatalogs);
    if (!model) {
      const emp = document.createElement("div");
      emp.className = "pq-map-empty";
      emp.textContent = `找不到怪物 #${monId} 的詳細資料。`;
      detail.append(emp);
      return;
    }

    const head = document.createElement("div");
    head.className = "pq-entity-head";
    const spriteWrap = document.createElement("div");
    spriteWrap.className = "pq-entity-art";
    spriteWrap.hidden = true;
    const spriteImg = document.createElement("img");
    spriteImg.className = "pq-entity-sprite";
    spriteImg.alt = model.name;
    spriteImg.addEventListener("error", () => { spriteWrap.hidden = true; });
    spriteWrap.append(spriteImg);

    const spritePath = `client/monster/${model.id}.png`;
    if (state.assetUrlCache.has(spritePath)) {
      const u = state.assetUrlCache.get(spritePath);
      if (u) { spriteImg.src = u; spriteWrap.hidden = false; }
    } else {
      void resolveLocalPackAssetUrl(spritePath).then((u) => {
        if (!u || !state.modal.open || state.modal.detailRenderSeq !== renderSeq || !spriteWrap.isConnected) return;
        spriteImg.src = u;
        spriteWrap.hidden = false;
      });
    }

    const info = document.createElement("div");
    info.className = "pq-entity-head-info";
    const titleRow = document.createElement("div");
    titleRow.className = "pq-entity-title-row";
    const nm = document.createElement("span");
    nm.className = "pq-map-detail-name";
    nm.textContent = model.name;
    titleRow.append(nm);
    if (model.kind === "mvp") {
      const b = document.createElement("span");
      b.className = "pq-loc-badge is-danger";
      b.textContent = "MVP";
      titleRow.append(b);
    } else if (model.kind === "boss") {
      const b = document.createElement("span");
      b.className = "pq-loc-badge is-warn";
      b.textContent = "Boss";
      titleRow.append(b);
    }
    const beh = document.createElement("span");
    beh.className = `pq-loc-badge${model.aggro ? " is-danger" : ""}`;
    beh.textContent = model.stationary ? "定點" : model.aggro ? "主動" : "被動";
    titleRow.append(beh);

    const sub = document.createElement("div");
    sub.className = "pq-map-detail-meta";
    sub.textContent = `#${model.id} · Lv.${model.lv} · ${model.raceLabel} · ${model.sizeLabel} · ${model.elementLabel}${model.elementLv}`;
    info.append(titleRow, sub);
    head.append(spriteWrap, info);
    detail.append(head);

    // Core stats grid
    if (model.hp != null) {
      const sec = document.createElement("div");
      sec.className = "pq-map-detail-sec";
      const st = document.createElement("div");
      st.className = "pq-map-detail-sec-title";
      st.textContent = "基本數值";
      const grid = document.createElement("div");
      grid.className = "pq-stat-grid";
      const rows = [
        ["HP", model.hp.toLocaleString()],
        ["ATK", model.atkMin === model.atkMax ? model.atkMin.toLocaleString() : `${model.atkMin.toLocaleString()}–${model.atkMax.toLocaleString()}`],
        ["DEF / MDEF", `${model.def} / ${model.mdef}`],
        ["命中 / 迴避", `${model.hit} / ${model.flee}`],
        ["Base EXP", model.baseExp.toLocaleString()],
        ["Job EXP", model.jobExp.toLocaleString()],
      ];
      if (model.mvpExp > 0) rows.push(["MVP EXP", model.mvpExp.toLocaleString()]);
      if (model.range) rows.push(["攻距 / 攻速", `${model.range} 格 · ${(model.attackDelay / 1000).toFixed(2)}s`]);
      for (const [k, v] of rows) {
        const cell = document.createElement("div");
        cell.className = "pq-stat-cell";
        const ck = document.createElement("span");
        ck.className = "pq-stat-k";
        ck.textContent = k;
        const cv = document.createElement("span");
        cv.className = "pq-stat-v";
        cv.textContent = v;
        cell.append(ck, cv);
        grid.append(cell);
      }
      sec.append(st, grid);
      if (model.stats) {
        const statLine = document.createElement("div");
        statLine.className = "pq-entity-subline";
        const keys = ["STR", "AGI", "VIT", "INT", "DEX", "LUK"];
        statLine.textContent = keys.map((k, i) => `${k} ${model.stats[i] ?? 0}`).join(" · ");
        sec.append(statLine);
      }
      detail.append(sec);
    }

    // Elemental weakness / resistance
    if (model.elementMods.length) {
      const sec = document.createElement("div");
      sec.className = "pq-map-detail-sec";
      const st = document.createElement("div");
      st.className = "pq-map-detail-sec-title";
      st.textContent = "受到各屬性攻擊倍率";
      const wrap = document.createElement("div");
      wrap.className = "pq-elem-grid";
      for (const em of model.elementMods) {
        const pill = document.createElement("span");
        pill.className = `pq-elem-pill${em.pct >= 150 ? " is-weak-hi" : em.pct > 100 ? " is-weak" : em.pct <= 25 ? " is-resist" : ""}`;
        pill.textContent = `${em.label} ${em.pct}%`;
        wrap.append(pill);
      }
      sec.append(st, wrap);
      detail.append(sec);
    }

    // Drops (clickable -> opens Item Detail!)
    const renderDropList = (titleText, list) => {
      if (!list.length) return;
      const sec = document.createElement("div");
      sec.className = "pq-map-detail-sec";
      const st = document.createElement("div");
      st.className = "pq-map-detail-sec-title";
      st.textContent = titleText;
      const ul = document.createElement("div");
      ul.className = "pq-entity-list";
      for (const d of list) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `pq-entity-row${d.isCard ? " is-card" : ""}`;
        btn.title = "點擊查看道具詳細資訊";
        const left = document.createElement("span");
        left.className = "pq-entity-row-l";
        const ico = document.createElement("img");
        ico.className = "pq-mini-ico";
        ico.alt = "";
        ico.hidden = true;
        const itemPath = `client/item/${d.id}.png`;
        if (state.assetUrlCache.has(itemPath)) {
          const u = state.assetUrlCache.get(itemPath);
          if (u) { ico.src = u; ico.hidden = false; }
        } else {
          void resolveLocalPackAssetUrl(itemPath).then((u) => {
            if (!u || !state.modal.open || state.modal.detailRenderSeq !== renderSeq || !ico.isConnected) return;
            ico.src = u;
            ico.hidden = false;
          });
        }
        const label = document.createElement("span");
        label.className = "pq-entity-row-name";
        label.textContent = d.name;
        left.append(ico, label);
        const rate = document.createElement("span");
        rate.className = "pq-entity-row-r";
        rate.textContent = d.rateText;
        btn.append(left, rate);
        btn.addEventListener("click", () => pushDetailView({ type: "item", id: d.id }));
        ul.append(btn);
      }
      sec.append(st, ul);
      detail.append(sec);
    };

    renderDropList(`掉落與卡片（${model.drops.length} 項，點選看詳情）`, model.drops);
    renderDropList(`MVP 獎勵（${model.mvpDrops.length} 項）`, model.mvpDrops);

    // Spawn maps
    if (model.maps.length) {
      const sec = document.createElement("div");
      sec.className = "pq-map-detail-sec";
      const st = document.createElement("div");
      st.className = "pq-map-detail-sec-title";
      st.textContent = `出沒地圖（${model.maps.length} 張）`;
      const ul = document.createElement("div");
      ul.className = "pq-entity-list";
      for (const mp of model.maps) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pq-entity-row";
        btn.title = "點擊查看這張地圖資訊";
        const l = document.createElement("span");
        l.className = "pq-entity-row-name";
        l.textContent = mp.name;
        const r = document.createElement("span");
        r.className = "pq-entity-row-r";
        r.textContent = mp.respawnText ? `重生 ${mp.respawnText}` : (mp.region || mp.id);
        btn.append(l, r);
        btn.addEventListener("click", () => selectMapInActiveModal(mp.id));
        ul.append(btn);
      }
      sec.append(st, ul);
      detail.append(sec);
    }
  }

  function renderItemDetailInto(detail, itemId, mapEntry, renderSeq) {
    detail.replaceChildren();
    detail.append(buildDetailBackBar(mapEntry));

    if (!state.detailCatalogsLoaded) {
      const loading = document.createElement("div");
      loading.className = "pq-map-empty";
      loading.textContent = "正在載入道具詳細資料…";
      detail.append(loading);
      void ensureDetailCatalogs().then(() => {
        if (!state.modal.open || state.modal.detailRenderSeq !== renderSeq) return;
        renderActiveDetail();
      });
      return;
    }

    const model = buildItemDetailModel(itemId, state.rawCatalogs);
    if (!model) {
      const emp = document.createElement("div");
      emp.className = "pq-map-empty";
      emp.textContent = `找不到道具 #${itemId} 的詳細資料。`;
      detail.append(emp);
      return;
    }

    const head = document.createElement("div");
    head.className = "pq-entity-head";
    const icoWrap = document.createElement("div");
    icoWrap.className = "pq-entity-art is-item";
    icoWrap.hidden = true;
    const icoImg = document.createElement("img");
    icoImg.className = "pq-entity-item-ico";
    icoImg.alt = model.name;
    icoImg.addEventListener("error", () => { icoWrap.hidden = true; });
    icoWrap.append(icoImg);

    const itemPath = `client/item/${model.id}.png`;
    if (state.assetUrlCache.has(itemPath)) {
      const u = state.assetUrlCache.get(itemPath);
      if (u) { icoImg.src = u; icoWrap.hidden = false; }
    } else {
      void resolveLocalPackAssetUrl(itemPath).then((u) => {
        if (!u || !state.modal.open || state.modal.detailRenderSeq !== renderSeq || !icoWrap.isConnected) return;
        icoImg.src = u;
        icoWrap.hidden = false;
      });
    }

    const info = document.createElement("div");
    info.className = "pq-entity-head-info";
    const titleRow = document.createElement("div");
    titleRow.className = "pq-entity-title-row";
    const nm = document.createElement("span");
    nm.className = "pq-map-detail-name";
    nm.textContent = `${model.name}${model.cardSlots > 0 ? ` [${model.cardSlots}]` : ""}`;
    titleRow.append(nm);
    const catBadge = document.createElement("span");
    catBadge.className = `pq-loc-badge${model.category === "card" ? " is-accent" : ""}`;
    catBadge.textContent = model.categoryLabel;
    titleRow.append(catBadge);

    const sub = document.createElement("div");
    sub.className = "pq-map-detail-meta";
    const subParts = [`#${model.id}`, `重量 ${model.weight}`];
    if (model.noSell) subParts.push("不可販售");
    else subParts.push(`賣店 ${model.sell.toLocaleString()} z`);
    if (model.noTrade) subParts.push("不可交易");
    sub.textContent = subParts.join(" · ");
    info.append(titleRow, sub);
    head.append(icoWrap, info);
    detail.append(head);

    if (model.desc) {
      const descBox = document.createElement("div");
      descBox.className = "pq-item-desc";
      descBox.textContent = model.desc;
      detail.append(descBox);
    }

    // Structured specs
    const specs = [];
    if (model.slotLabels.length) specs.push(["裝備位置", model.slotLabels.join(" / ")]);
    if (model.weaponTypeLabel) specs.push(["武器類型", model.weaponTypeLabel]);
    if (model.slotTypeLabel) specs.push(["鑲嵌位置", model.slotTypeLabel]);
    if (model.atk != null && model.atk > 0) specs.push(["攻擊力", String(model.atk)]);
    if (model.def != null && model.category === "equipment") specs.push(["防禦力", String(model.def)]);
    if (model.wLv > 0) specs.push(["武器等級", `Lv.${model.wLv}`]);
    if (model.eleLabel) specs.push(["屬性", model.eleLabel]);
    if (model.equipLv > 0) specs.push(["裝備等級", `Lv.${model.equipLv} 以上`]);
    if (model.useLv > 0) specs.push(["使用等級", `Lv.${model.useLv} 以上`]);
    if (model.category === "equipment") specs.push(["插槽 / 精煉", `${model.cardSlots} 洞 · ${model.refineable ? "可精煉" : "不可精煉"}`]);
    if (model.jobsLabel) specs.push(["可裝備職業", model.jobsLabel]);
    if (model.buy > 0) specs.push(["商店買價", `${model.buy.toLocaleString()} Zeny`]);

    if (specs.length) {
      const sec = document.createElement("div");
      sec.className = "pq-map-detail-sec";
      const st = document.createElement("div");
      st.className = "pq-map-detail-sec-title";
      st.textContent = "道具規格";
      const tbl = document.createElement("div");
      tbl.className = "pq-spec-list";
      for (const [k, v] of specs) {
        const row = document.createElement("div");
        row.className = "pq-spec-row";
        const rk = document.createElement("span");
        rk.className = "pq-spec-k";
        rk.textContent = k;
        const rv = document.createElement("span");
        rv.className = "pq-spec-v";
        rv.textContent = v;
        row.append(rk, rv);
        tbl.append(row);
      }
      sec.append(st, tbl);
      detail.append(sec);
    }

    // Drop sources (clickable -> opens Monster Detail!)
    if (model.sources.length) {
      const sec = document.createElement("div");
      sec.className = "pq-map-detail-sec";
      const st = document.createElement("div");
      st.className = "pq-map-detail-sec-title";
      st.textContent = `掉落來源（${model.sources.length} 隻怪物，點選看怪物）`;
      const ul = document.createElement("div");
      ul.className = "pq-entity-list";
      for (const src of model.sources.slice(0, 30)) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "pq-entity-row";
        btn.title = "點擊查看怪物詳細資訊";
        const l = document.createElement("div");
        l.className = "pq-entity-row-col";
        const nmLine = document.createElement("span");
        nmLine.className = "pq-entity-row-name";
        nmLine.textContent = `${src.monsterKind === "mvp" ? "[MVP] " : src.monsterKind === "boss" ? "[Boss] " : ""}${src.monsterName} Lv.${src.monsterLv}`;
        l.append(nmLine);
        if (src.maps.length) {
          const mapLine = document.createElement("span");
          mapLine.className = "pq-entity-row-sub";
          mapLine.textContent = src.maps.slice(0, 2).map((m) => m.name).join("、") + (src.maps.length > 2 ? ` 等 ${src.maps.length} 張` : "");
          l.append(mapLine);
        }
        const r = document.createElement("span");
        r.className = "pq-entity-row-r";
        r.textContent = `${src.isMvpDrop ? "MVP " : ""}${src.rateText}`;
        btn.append(l, r);
        btn.addEventListener("click", () => pushDetailView({ type: "monster", id: src.monsterId }));
        ul.append(btn);
      }
      sec.append(st, ul);
      detail.append(sec);
    }
  }

  function renderActiveDetail() {
    const entry = state.mapEntryById.get(state.modal.selectedId) || null;
    renderMapModalDetail(entry);
  }

  function renderMapModalDetail(entry) {
    const detail = state.modal.detailEl;
    if (!detail) return;
    const renderSeq = ++state.modal.detailRenderSeq;
    const topView = state.modal.detailStack[state.modal.detailStack.length - 1] || null;
    if (topView?.type === "monster") {
      renderMonsterDetailInto(detail, topView.id, entry, renderSeq);
      return;
    }
    if (topView?.type === "item") {
      renderItemDetailInto(detail, topView.id, entry, renderSeq);
      return;
    }

    detail.replaceChildren();
    const curMapId = String(state.snapshot?.mapId || "");
    const dead = state.snapshot?.activity === "dead";

    if (!entry) {
      const emp = document.createElement("div");
      emp.className = "pq-map-empty";
      emp.textContent = state.mapEntries.length === 0
        ? "正在載入地圖目錄…"
        : "請從左側選擇一張地圖查看怪物、掉落與傳送費。";
      detail.append(emp);
      if (state.modal.footInfoEl) state.modal.footInfoEl.textContent = "雙擊地圖或點擊「立即前往」即可傳送";
      if (state.modal.goBtnEl) {
        state.modal.goBtnEl.disabled = true;
        state.modal.goBtnEl.textContent = "立即前往";
      }
      return;
    }

    const feeInfo = computeMapWarpFee(entry, state.snapshot);
    const pop = state.population[entry.id];
    const isHere = entry.id === curMapId;

    const head = document.createElement("div");
    head.className = "pq-map-detail-head";
    const nm = document.createElement("div");
    nm.className = "pq-map-detail-name";
    nm.textContent = entry.name;
    const meta = document.createElement("div");
    meta.className = "pq-map-detail-meta";
    const metaParts = [
      entry.region,
      entry.id,
      entry.isTown ? "城鎮" : (entry.maxLv ? `Lv.${entry.minLv === entry.maxLv ? entry.maxLv : `${entry.minLv}~${entry.maxLv}`}` : "安全區"),
    ];
    if (pop && pop[0] > 0) metaParts.push(`${pop[0]}人${pop[1] > 0 ? `（${pop[1]}在線）` : ""}`);
    meta.textContent = metaParts.join(" · ");
    head.append(nm, meta);
    detail.append(head);

    // Map preview image (directly above 傳送費用)
    const thumbBox = document.createElement("figure");
    thumbBox.className = "pq-map-thumb-box";
    thumbBox.setAttribute("data-pq-map-thumb", "1");
    thumbBox.hidden = true;
    const thumbImg = document.createElement("img");
    thumbImg.className = "pq-map-thumb-img";
    thumbImg.alt = entry.name;
    thumbImg.decoding = "async";
    thumbImg.title = "點擊放大／還原地圖預覽";
    thumbImg.addEventListener("click", () => {
      thumbBox.classList.toggle("is-zoomed");
    });
    thumbImg.addEventListener("error", () => {
      thumbBox.hidden = true;
    });
    const thumbCap = document.createElement("figcaption");
    thumbCap.className = "pq-map-thumb-cap";
    thumbCap.hidden = true;
    thumbBox.append(thumbImg, thumbCap);
    detail.append(thumbBox);

    const applyThumb = (thumb) => {
      if (!thumb || !thumb.url) {
        thumbBox.hidden = true;
        return;
      }
      thumbBox.classList.toggle("is-scene", Boolean(thumb.isScene));
      thumbImg.src = thumb.url;
      if (thumb.isScene) {
        thumbCap.textContent = "場景預覽（無小地圖）";
        thumbCap.hidden = false;
      } else {
        thumbCap.textContent = "";
        thumbCap.hidden = true;
      }
      thumbBox.hidden = false;
    };

    if (state.thumbUrlCache.has(entry.id)) {
      applyThumb(state.thumbUrlCache.get(entry.id));
    } else {
      void resolveMapThumbUrl(entry.id).then((thumb) => {
        if (!state.modal.open || state.modal.detailRenderSeq !== renderSeq || !thumbBox.isConnected) return;
        applyThumb(thumb);
      });
    }

    // Cost block
    const costSec = document.createElement("div");
    costSec.className = "pq-map-detail-sec";
    const costTitle = document.createElement("div");
    costTitle.className = "pq-map-detail-sec-title";
    costTitle.textContent = "傳送費用";
    const costVal = document.createElement("div");
    costVal.className = `pq-map-fee${feeInfo.portalReady ? " is-portal" : feeInfo.fee <= 0 ? " is-free" : feeInfo.shortZeny > 0 ? " is-short" : ""}`;
    costVal.textContent = isHere
      ? "目前已在此地圖"
      : feeInfo.portalReady
        ? "使用傳送之陣（消耗藍色魔力礦石 ×1，免 Zeny）"
        : feeInfo.fee <= 0
          ? feeInfo.label
          : feeInfo.shortZeny > 0
            ? `${feeInfo.fee.toLocaleString()} Zeny（身上不足，還差 ${feeInfo.shortZeny.toLocaleString()} z）`
            : `${feeInfo.fee.toLocaleString()} Zeny`;
    costSec.append(costTitle, costVal);
    detail.append(costSec);

    // Monsters (clickable chips -> Monster Detail!)
    if (entry.monsters.length > 0) {
      const monSec = document.createElement("div");
      monSec.className = "pq-map-detail-sec";
      const monTitle = document.createElement("div");
      monTitle.className = "pq-map-detail-sec-title";
      monTitle.textContent = `出沒怪物（${entry.monsters.length} 種，點選看詳情）`;
      const wrap = document.createElement("div");
      wrap.className = "pq-map-chip-wrap";
      for (const m of entry.monsters.slice(0, 30)) {
        const ch = document.createElement("button");
        ch.type = "button";
        ch.className = `pq-map-chip is-clickable${m.kind === "mvp" ? " is-mvp" : m.kind === "boss" ? " is-boss" : ""}`;
        ch.dataset.monsterId = String(m.id);
        ch.title = "點擊查看怪物詳細資訊與掉落";
        ch.textContent = `${m.kind === "mvp" ? "MVP " : m.kind === "boss" ? "Boss " : ""}${m.name}${m.lv ? ` Lv.${m.lv}` : ""}`;
        ch.addEventListener("click", () => pushDetailView({ type: "monster", id: m.id }));
        wrap.append(ch);
      }
      monSec.append(monTitle, wrap);
      detail.append(monSec);
    }

    // Notable drops (clickable chips -> Item Detail!)
    if (entry.drops.length > 0) {
      const dropSec = document.createElement("div");
      dropSec.className = "pq-map-detail-sec";
      const dropTitle = document.createElement("div");
      dropTitle.className = "pq-map-detail-sec-title";
      dropTitle.textContent = `主要掉落 / 卡片（${entry.drops.length} 項，點選看詳情）`;
      const wrap = document.createElement("div");
      wrap.className = "pq-map-chip-wrap";
      const matchedDropIds = new Set(
        state.modal.mode === "picker" && state.modal.query.trim()
          ? findMatchedDrops(entry, state.modal.query).map((d) => d.id)
          : []
      );
      const orderedDrops = matchedDropIds.size
        ? [
          ...entry.drops.filter((d) => matchedDropIds.has(d.id)),
          ...entry.drops.filter((d) => !matchedDropIds.has(d.id)),
        ]
        : entry.drops;
      const limit = (state.modal.mode === "info" || state.modal.showAllDrops)
        ? orderedDrops.length
        : Math.max(18, matchedDropIds.size);
      for (const d of orderedDrops.slice(0, limit)) {
        const ch = document.createElement("button");
        ch.type = "button";
        const isHit = matchedDropIds.has(d.id);
        ch.className = `pq-map-chip is-clickable${d.isCard ? " is-card" : ""}${isHit ? " is-hit" : ""}`;
        ch.dataset.itemId = String(d.id);
        const rateTxt = d.rate ? formatDropRate(d.rate) : "";
        ch.title = `點擊查看道具詳細資訊${rateTxt ? `（最高基準掉率 ${rateTxt}）` : ""}`;
        ch.textContent = `${d.name}${rateTxt ? ` ${rateTxt}` : ""}`;
        ch.addEventListener("click", () => pushDetailView({ type: "item", id: d.id }));
        wrap.append(ch);
      }
      if (orderedDrops.length > limit) {
        const moreBtn = document.createElement("button");
        moreBtn.type = "button";
        moreBtn.className = "pq-map-chip is-clickable is-more";
        moreBtn.textContent = `+ 展開其餘 ${orderedDrops.length - limit} 項`;
        moreBtn.addEventListener("click", () => {
          state.modal.showAllDrops = true;
          renderActiveDetail();
        });
        wrap.append(moreBtn);
      }
      dropSec.append(dropTitle, wrap);
      detail.append(dropSec);
    }

    if (state.modal.footInfoEl) {
      state.modal.footInfoEl.textContent = isHere
        ? "目前已經在這張地圖"
        : dead
          ? "死亡狀態無法傳送"
          : "立即到達、不回復 HP/SP；戰鬥中選圖會中斷目前戰鬥";
    }
    if (state.modal.goBtnEl) {
      state.modal.goBtnEl.disabled = Boolean(isHere || dead || state.busy || feeInfo.shortZeny > 0);
      state.modal.goBtnEl.textContent = isHere ? "已在此地圖" : `立即前往「${entry.name}」`;
    }
  }

  function renderMapModalBody() {
    if (!state.modal.open || !state.modal.listEl) return;
    const curMapId = String(state.snapshot?.mapId || "");
    const quickSet = getQuickMapSet();

    for (const [k, btn] of state.modal.tabBtns.entries()) {
      btn.classList.toggle("is-active", state.modal.tab === k);
    }

    // Populate region selector once entries arrive
    if (state.modal.regionSelEl) {
      const regions = [...new Set(state.mapEntries.map((e) => e.region))];
      const curOpts = state.modal.regionSelEl.options.length;
      if (curOpts !== regions.length + 1) {
        state.modal.regionSelEl.replaceChildren();
        const allOpt = document.createElement("option");
        allOpt.value = "";
        allOpt.textContent = `全部區域 (${state.mapEntries.length})`;
        state.modal.regionSelEl.append(allOpt);
        for (const r of regions) {
          const opt = document.createElement("option");
          opt.value = r;
          opt.textContent = r;
          state.modal.regionSelEl.append(opt);
        }
      }
      state.modal.regionSelEl.value = state.modal.region;
    }

    const filtered = filterMapPickerEntries(state.mapEntries, {
      tab: state.modal.tab,
      region: state.modal.region,
      query: state.modal.query,
      favSet: state.favMaps,
      quickSet,
    });

    if (!filtered.some((e) => e.id === state.modal.selectedId)) {
      const firstOther = filtered.find((e) => e.id !== curMapId) || filtered[0] || null;
      state.modal.selectedId = firstOther ? firstOther.id : "";
    }
    updateMobileSwitcherLabels(filtered.length);

    const listEl = state.modal.listEl;
    const prevScroll = listEl.scrollTop;
    listEl.replaceChildren();

    if (!filtered.length) {
      const emp = document.createElement("div");
      emp.className = "pq-map-empty";
      emp.textContent = state.mapEntries.length === 0
        ? "正在載入地圖目錄…"
        : state.modal.tab === "quick"
          ? "尚無常用／收藏地圖，可點地圖左側的 ☆ 加入收藏。"
          : "找不到符合條件的地圖。";
      listEl.append(emp);
      renderMapModalDetail(null);
      return;
    }

    const grouped = new Map();
    const useFlat = Boolean(state.modal.query.trim() || state.modal.tab === "quick" || state.modal.tab === "mvp");
    if (useFlat) {
      const sorted = state.modal.tab === "quick"
        ? filtered.slice().sort((a, b) => {
          const score = (m) => (state.favMaps.has(m.id) ? 0 : m.id === state.snapshot?.saveMap ? 1 : 2);
          return score(a) - score(b) || a.name.localeCompare(b.name, "zh-Hant");
        })
        : filtered;
      grouped.set("", sorted);
    } else {
      for (const m of filtered) {
        if (!grouped.has(m.region)) grouped.set(m.region, []);
        grouped.get(m.region).push(m);
      }
    }

    const frag = document.createDocumentFragment();
    for (const [regionName, rows] of grouped.entries()) {
      if (regionName) {
        const hd = document.createElement("div");
        hd.className = "pq-map-region-hd";
        const sp1 = document.createElement("span");
        sp1.textContent = regionName;
        const sp2 = document.createElement("span");
        const rMin = rows.reduce((acc, r) => (r.minLv > 0 ? Math.min(acc, r.minLv) : acc), Infinity);
        const rMax = rows.reduce((acc, r) => Math.max(acc, r.maxLv || 0), 0);
        sp2.textContent = (rMax > 0 && Number.isFinite(rMin))
          ? `Lv.${rMin === rMax ? rMax : `${rMin}~${rMax}`} · ${rows.length} 張`
          : `${rows.length} 張`;
        hd.append(sp1, sp2);
        frag.append(hd);
      }

      for (const m of rows) {
        const feeInfo = computeMapWarpFee(m, state.snapshot);
        const pop = state.population[m.id];
        const isHere = m.id === curMapId;
        const isSelected = m.id === state.modal.selectedId;
        const isFav = state.favMaps.has(m.id);

        const row = document.createElement("div");
        row.className = `pq-map-row${isSelected ? " is-selected" : ""}${isHere ? " is-here" : ""}`;
        row.dataset.mapId = m.id;

        const star = document.createElement("button");
        star.type = "button";
        star.className = `pq-map-star${isFav ? " is-fav" : ""}`;
        star.textContent = isFav ? "★" : "☆";
        star.title = isFav ? "取消常用收藏" : "加入常用收藏";
        star.addEventListener("click", (e) => {
          e.stopPropagation();
          toggleFavMap(m.id);
        });

        const main = document.createElement("div");
        main.className = "pq-map-row-main";
        const titleRow = document.createElement("div");
        titleRow.className = "pq-map-row-title";
        const nameEl = document.createElement("span");
        nameEl.className = "pq-map-row-name";
        nameEl.textContent = m.name;
        titleRow.append(nameEl);
        if (isHere) {
          const b = document.createElement("span");
          b.className = "pq-loc-badge is-accent";
          b.textContent = "在此";
          titleRow.append(b);
        }
        if (m.hasMvp) {
          const b = document.createElement("span");
          b.className = "pq-loc-badge is-danger";
          b.textContent = "MVP";
          b.title = m.mvpNames.join("、");
          titleRow.append(b);
        }
        if (feeInfo.isMemo) {
          const b = document.createElement("span");
          b.className = "pq-loc-badge is-accent";
          b.textContent = "陣";
          b.title = "已記錄在傳送之陣";
          titleRow.append(b);
        }

        const sub = document.createElement("div");
        sub.className = "pq-map-row-sub";
        const subParts = [];
        if (useFlat && m.region) subParts.push(m.region);
        if (m.isTown) subParts.push("城鎮");
        else if (m.maxLv) subParts.push(`Lv.${m.minLv === m.maxLv ? m.maxLv : `${m.minLv}~${m.maxLv}`}`);
        if (m.mvpNames.length) subParts.push(m.mvpNames.slice(0, 2).join("、"));
        sub.textContent = subParts.join(" · ");
        main.append(titleRow, sub);
        if (state.modal.query.trim()) {
          const dropHits = findMatchedDrops(m, state.modal.query);
          if (dropHits.length > 0) {
            const dh = document.createElement("div");
            dh.className = "pq-map-row-drop-hit";
            dh.textContent = `掉落：${dropHits.slice(0, 2).map((d) => `${d.name}${d.rate ? ` ${formatDropRate(d.rate)}` : ""}`).join("、")}${dropHits.length > 2 ? ` 等 ${dropHits.length} 項` : ""}`;
            main.append(dh);
          }
        }

        const right = document.createElement("div");
        right.className = "pq-map-row-right";
        const feeEl = document.createElement("span");
        feeEl.className = `pq-map-fee${feeInfo.portalReady ? " is-portal" : feeInfo.fee <= 0 ? " is-free" : feeInfo.shortZeny > 0 ? " is-short" : ""}`;
        feeEl.textContent = isHere ? "—" : feeInfo.label;
        right.append(feeEl);
        if (pop && pop[0] > 0) {
          const popEl = document.createElement("span");
          popEl.className = "pq-map-pop";
          popEl.textContent = `${pop[0]}人`;
          if (pop[1] > 0) {
            const onSp = document.createElement("span");
            onSp.className = "pq-map-pop-on";
            onSp.textContent = `(${pop[1]})`;
            popEl.append(onSp);
          }
          right.append(popEl);
        }

        row.append(star, main, right);
        row.addEventListener("click", () => {
          state.modal.selectedId = m.id;
          state.modal.detailStack = [];
          state.modal.showAllDrops = false;
          for (const el of listEl.querySelectorAll(".pq-map-row.is-selected")) el.classList.remove("is-selected");
          row.classList.add("is-selected");
          updateMobileSwitcherLabels();
          renderMapModalDetail(m);
          if (isNarrowViewport()) setModalMobileView("detail");
        });
        row.addEventListener("dblclick", () => void executeModalWarp(m));
        frag.append(row);
      }
    }

    listEl.append(frag);
    listEl.scrollTop = prevScroll;
    renderMapModalDetail(state.mapEntryById.get(state.modal.selectedId) || null);
  }

  function renderMapInfoBody() {
    if (!state.modal.open || state.modal.mode !== "info") return;
    renderActiveDetail();
  }

  function openMapInfoModal(mapId) {
    const targetId = String(mapId || state.snapshot?.mapId || "").trim();
    if (state.modal.open) closeMapModal();
    state.modal.open = true;
    state.modal.mode = "info";
    state.modal.selectedId = targetId;
    state.modal.detailStack = [];
    state.modal.showAllDrops = true;

    const backdrop = document.createElement("div");
    backdrop.className = "pq-map-modal-backdrop";
    backdrop.setAttribute("data-pq-map-modal", "1");
    backdrop.setAttribute("data-pq-map-info-modal", "1");
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeMapModal();
    });

    const dialog = document.createElement("div");
    dialog.className = "pq-map-modal is-info-mode";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", "地圖資訊");

    const head = document.createElement("div");
    head.className = "pq-map-modal-head";
    const headL = document.createElement("div");
    headL.className = "pq-map-modal-head-l";
    const title = document.createElement("span");
    title.className = "pq-map-modal-title";
    title.textContent = "地圖資訊";
    headL.append(title);
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "pq-map-modal-close";
    closeBtn.textContent = "關閉 ✕";
    closeBtn.addEventListener("click", closeMapModal);
    head.append(headL, closeBtn);

    const detailPane = document.createElement("div");
    detailPane.className = "pq-map-detail-pane is-full";

    const foot = document.createElement("div");
    foot.className = "pq-map-modal-foot";
    const footInfo = document.createElement("span");
    footInfo.className = "pq-map-foot-info";
    const footActs = document.createElement("div");
    footActs.className = "pq-map-foot-acts";

    const switchBtn = document.createElement("button");
    switchBtn.type = "button";
    switchBtn.className = "pq-loc-mini-btn";
    switchBtn.textContent = "切換其他地圖";
    switchBtn.addEventListener("click", () => {
      closeMapModal();
      openMapModal();
    });

    const goBtn = document.createElement("button");
    goBtn.type = "button";
    goBtn.className = "pq-map-go-btn";
    goBtn.textContent = "已在此地圖";
    goBtn.disabled = true;
    goBtn.addEventListener("click", () => {
      const sel = state.mapEntryById.get(state.modal.selectedId);
      if (sel) void executeModalWarp(sel);
    });

    footActs.append(switchBtn, goBtn);
    foot.append(footInfo, footActs);
    dialog.append(head, detailPane, foot);
    backdrop.append(dialog);
    document.body.append(backdrop);

    state.modal.backdropEl = backdrop;
    state.modal.listEl = null;
    state.modal.detailEl = detailPane;
    state.modal.footInfoEl = footInfo;
    state.modal.goBtnEl = goBtn;
    state.modal.regionSelEl = null;
    state.modal.searchEl = null;

    document.addEventListener("keydown", onModalKeyDown, true);
    void loadMapCatalog({ force: state.mapEntries.length === 0 });
    void ensureDetailCatalogs();
    void refreshMapPopulation();
    renderMapInfoBody();
  }

  function openMapModal() {
    if (state.modal.open && state.modal.mode === "picker") {
      closeMapModal();
      return;
    }
    if (state.modal.open) closeMapModal();
    state.modal.open = true;
    state.modal.mode = "picker";
    state.modal.mobileView = "list";
    state.modal.query = "";
    state.modal.selectedId = "";
    state.modal.detailStack = [];
    state.modal.showAllDrops = false;

    const backdrop = document.createElement("div");
    backdrop.className = "pq-map-modal-backdrop";
    backdrop.setAttribute("data-pq-map-modal", "1");
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeMapModal();
    });

    const dialog = document.createElement("div");
    dialog.className = "pq-map-modal";
    dialog.dataset.mobileView = "list";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", "選擇前往地圖");

    const head = document.createElement("div");
    head.className = "pq-map-modal-head";
    const headL = document.createElement("div");
    headL.className = "pq-map-modal-head-l";
    const title = document.createElement("span");
    title.className = "pq-map-modal-title";
    title.textContent = "選擇前往地圖";
    const curBadge = document.createElement("span");
    curBadge.className = "pq-loc-badge is-accent";
    const curMapId = String(state.snapshot?.mapId || "");
    curBadge.textContent = curMapId ? `目前：${mapNameOf(curMapId)}` : "快速選圖";
    headL.append(title, curBadge);
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "pq-map-modal-close";
    closeBtn.textContent = "關閉 ✕";
    closeBtn.addEventListener("click", closeMapModal);
    head.append(headL, closeBtn);

    const controls = document.createElement("div");
    controls.className = "pq-map-modal-controls";
    const searchRow = document.createElement("div");
    searchRow.className = "pq-map-search-row";
    const searchIn = document.createElement("input");
    searchIn.type = "search";
    searchIn.className = "pq-map-search-in";
    searchIn.placeholder = "搜尋地圖、區域、怪物或掉落物（例如：巴風特、深淵騎士卡片、神之金屬）…";
    searchIn.addEventListener("input", () => {
      state.modal.query = searchIn.value;
      if (isNarrowViewport()) setModalMobileView("list");
      renderMapModalBody();
    });
    searchRow.append(searchIn);

    const tabsRow = document.createElement("div");
    tabsRow.className = "pq-map-tabs";
    state.modal.tabBtns.clear();
    const TAB_DEFS = [
      ["all", "全部"],
      ["quick", "★ 常用"],
      ["town", "城鎮"],
      ["hunt", "練功／地城"],
      ["mvp", "有 MVP"],
    ];
    for (const [id, lbl] of TAB_DEFS) {
      const tb = document.createElement("button");
      tb.type = "button";
      tb.className = `pq-map-tab${state.modal.tab === id ? " is-active" : ""}`;
      tb.textContent = lbl;
      tb.addEventListener("click", () => {
        state.modal.tab = id;
        if (isNarrowViewport()) setModalMobileView("list");
        renderMapModalBody();
      });
      state.modal.tabBtns.set(id, tb);
      tabsRow.append(tb);
    }

    const regionSel = document.createElement("select");
    regionSel.className = "pq-map-region-select";
    regionSel.setAttribute("aria-label", "篩選區域");
    regionSel.addEventListener("change", () => {
      state.modal.region = regionSel.value;
      if (isNarrowViewport()) setModalMobileView("list");
      renderMapModalBody();
    });
    tabsRow.append(regionSel);
    controls.append(searchRow, tabsRow);

    const mobileBar = document.createElement("div");
    mobileBar.className = "pq-map-mobile-bar";
    const mobileListBtn = document.createElement("button");
    mobileListBtn.type = "button";
    mobileListBtn.className = "pq-map-mobile-btn is-active";
    mobileListBtn.textContent = "地圖清單";
    mobileListBtn.addEventListener("click", () => setModalMobileView("list"));
    const mobileDetailBtn = document.createElement("button");
    mobileDetailBtn.type = "button";
    mobileDetailBtn.className = "pq-map-mobile-btn";
    mobileDetailBtn.textContent = "地圖詳情";
    mobileDetailBtn.addEventListener("click", () => setModalMobileView("detail"));
    mobileBar.append(mobileListBtn, mobileDetailBtn);

    const body = document.createElement("div");
    body.className = "pq-map-modal-body";
    const listPane = document.createElement("div");
    listPane.className = "pq-map-list-pane";
    const detailPane = document.createElement("div");
    detailPane.className = "pq-map-detail-pane";
    body.append(listPane, detailPane);

    const foot = document.createElement("div");
    foot.className = "pq-map-modal-foot";
    const footInfo = document.createElement("span");
    footInfo.className = "pq-map-foot-info";
    const footActs = document.createElement("div");
    footActs.className = "pq-map-foot-acts";

    const nativeFallbackBtn = document.createElement("button");
    nativeFallbackBtn.type = "button";
    nativeFallbackBtn.className = "pq-loc-mini-btn";
    nativeFallbackBtn.textContent = "原版選圖";
    nativeFallbackBtn.title = "改用遊戲原生側欄選圖器";
    nativeFallbackBtn.addEventListener("click", () => {
      closeMapModal();
      const liveBtn = state.shell?.latestActions?.picker;
      if (liveBtn?.isConnected && !liveBtn.disabled) liveBtn.click();
    });

    const goBtn = document.createElement("button");
    goBtn.type = "button";
    goBtn.className = "pq-map-go-btn";
    goBtn.textContent = "立即前往";
    goBtn.disabled = true;
    goBtn.addEventListener("click", () => {
      const sel = state.mapEntryById.get(state.modal.selectedId);
      if (sel) void executeModalWarp(sel);
    });
    footActs.append(nativeFallbackBtn, goBtn);
    foot.append(footInfo, footActs);

    dialog.append(head, controls, mobileBar, body, foot);
    backdrop.append(dialog);
    document.body.append(backdrop);

    state.modal.backdropEl = backdrop;
    state.modal.dialogEl = dialog;
    state.modal.mobileListBtnEl = mobileListBtn;
    state.modal.mobileDetailBtnEl = mobileDetailBtn;
    state.modal.listEl = listPane;
    state.modal.detailEl = detailPane;
    state.modal.footInfoEl = footInfo;
    state.modal.goBtnEl = goBtn;
    state.modal.regionSelEl = regionSel;
    state.modal.searchEl = searchIn;

    document.addEventListener("keydown", onModalKeyDown, true);
    void loadMapCatalog({ force: state.mapEntries.length === 0 });
    void ensureDetailCatalogs();
    void refreshMapPopulation();
    renderMapModalBody();
    requestAnimationFrame(() => searchIn.focus());
  }

  // Extract structured data from hidden native React children (never mutates React nodes!)
  function readNativeBodyData(bodyEl) {
    const out = {
      mapName: "",
      saveName: "",
      nativeMemoEl: null,
      memoHeader: "",
      memoHint: "",
      memoSlots: [],
      actionButtons: { setSave: null, goSave: null, drops: null, picker: null },
      pickerOpen: false,
      pickerDrawerEl: null,
      nativeRotEl: null,
      rotStatus: "",
      rotItems: [],
      mvpLastKill: [],
      bossRows: [],
      eventLines: [],
      ratesText: "",
      activityText: "",
      targetText: "",
      targetBarText: "",
      alerts: [],
      ailments: [],
      buffLines: [],
    };

    for (const child of bodyEl.children) {
      if (child.hasAttribute?.("data-pq-loc-shell")) continue;

      if (isNativeMapPickerDrawer(child)) {
        out.pickerDrawerEl = child;
        continue;
      }

      const aria = child.getAttribute?.("aria-label") || "";
      if (aria === "地圖輪替") {
        out.nativeRotEl = child;
        const spans = child.querySelectorAll(":scope > div > span");
        out.rotStatus = (spans?.[1]?.textContent || "").trim();
        const liEls = [...child.querySelectorAll("details ul > li")];
        out.rotItems = liEls.map((li, idx) => {
          const rawName = (li.querySelector(":scope > span")?.textContent || "").trim();
          const isCurrent = rawName.endsWith("（目前）");
          const label = rawName.replace(/（目前）$/, "").trim();
          const mvpLines = [...li.querySelectorAll("div > div")].map((d) => (d.textContent || "").trim()).filter(Boolean);
          return { index: idx, label, isCurrent, mvpLines };
        });
        continue;
      }
      if (aria === "MVP 最後一次擊殺") {
        out.mvpLastKill = [...child.querySelectorAll("li")].map((li) => (li.textContent || "").trim()).filter(Boolean);
        continue;
      }
      if (aria === "眼前的 Boss 血量") {
        out.bossRows = [...child.querySelectorAll("li")].map((li) => {
          const spans = li.querySelectorAll(":scope > div:first-child > span");
          const bar = li.querySelector('[role="progressbar"]');
          const now = Number(bar?.getAttribute("aria-valuenow") || 0);
          const max = Number(bar?.getAttribute("aria-valuemax") || 1);
          const left = (spans[0]?.textContent || "").trim();
          return {
            isMvp: left.startsWith("MVP"),
            label: left,
            hpText: (spans[1]?.textContent || "").trim(),
            pct: max > 0 ? Math.max(0, Math.min(100, (now / max) * 100)) : 0,
          };
        });
        continue;
      }

      const txt = (child.textContent || "").trim();
      if (!txt) continue;

      // WarpMemoRow
      const firstChildText = (child.querySelector?.(":scope > div")?.textContent || txt).trim();
      if (firstChildText.startsWith("傳送之陣：") || firstChildText.startsWith("傳送之陣:")) {
        out.nativeMemoEl = child;
        out.memoHeader = firstChildText;
        out.memoHint = (child.querySelector(":scope > p")?.textContent || "").trim();
        const rows = [...child.querySelectorAll(":scope > div.flex")];
        out.memoSlots = rows.map((rowEl, idx) => {
          const raw = (rowEl.querySelector("span")?.textContent || "").trim();
          const lbl = raw.replace(/^第\s*\d+\s*格[:：]\s*/, "").trim();
          const btns = [...rowEl.querySelectorAll("button")];
          return {
            index: idx,
            label: lbl === "（空）" ? "" : lbl,
            recordBtn: btns.find((b) => (b.textContent || "").trim() === "記錄這裡") || null,
            clearBtn: btns.find((b) => (b.textContent || "").trim() === "清掉") || null,
          };
        });
        continue;
      }

      // Action button bar
      const btns = [...(child.querySelectorAll?.("button") || [])];
      if (btns.some((b) => /^(?:前往其他地圖|收起)$/.test((b.textContent || "").trim()))) {
        for (const b of btns) {
          const bt = (b.textContent || "").trim();
          if (bt === "設為儲存點") out.actionButtons.setSave = b;
          else if (bt === "回儲存點") out.actionButtons.goSave = b;
          else if (bt === "這張地圖會掉什麼") out.actionButtons.drops = b;
          else if (bt === "前往其他地圖" || bt === "收起") {
            out.actionButtons.picker = b;
            out.pickerOpen = bt === "收起" || b.getAttribute("aria-expanded") === "true";
          }
        }
        continue;
      }

      // BuffList
      if (txt.startsWith("目前增益")) {
        const divs = [...child.querySelectorAll(":scope > div")].slice(1);
        out.buffLines = divs.map((d) => (d.textContent || "").trim()).filter((t) => t && t !== "（沒有）");
        continue;
      }

      // Key-value rows (地圖 / 儲存點 / 活動倍率 / 行動 / 目標)
      const directChildren = [...child.children];
      if (directChildren.length === 2) {
        const k = (directChildren[0].textContent || "").trim();
        const v = (directChildren[1].textContent || "").trim();
        if (k === "地圖") { out.mapName = v; continue; }
        if (k === "儲存點") { out.saveName = v; continue; }
        if (k === "活動倍率") { out.ratesText = v; continue; }
        if (k === "行動") { out.activityText = v; continue; }
        if (k === "目標") { out.targetText = v; continue; }
      }

      // Target HP Bar
      if (child.getAttribute?.("role") === "meter" || child.classList?.contains("bar")) {
        out.targetBarText = txt;
        continue;
      }

      // Danger alerts & ailments
      if (txt.startsWith("⚠")) {
        if (txt.includes("被圍攻") || txt.includes("隻怪物正在攻擊")) {
          out.alerts.push(txt);
        } else {
          const lines = [...child.querySelectorAll(":scope > div")].map((d) => (d.textContent || "").trim()).filter(Boolean);
          out.ailments.push(...(lines.length ? lines : [txt]));
        }
        continue;
      }

      // Any other event line (KillEventLine / SockEventLine)
      if (txt.length <= 140) {
        out.eventLines.push(txt);
      }
    }

    return out;
  }

  function createShell() {
    const rootEl = document.createElement("div");
    rootEl.className = "pq-loc-shell";
    rootEl.setAttribute("data-pq-loc-shell", "1");

    // Section 1: Location Hero Card
    const heroCard = document.createElement("div");
    heroCard.className = "pq-loc-card";
    const heroTop = document.createElement("div");
    heroTop.className = "pq-loc-hero-top";
    const curMapEl = document.createElement("button");
    curMapEl.type = "button";
    curMapEl.className = "pq-loc-cur-map";
    curMapEl.addEventListener("click", () => {
      const mid = String(state.snapshot?.mapId || state.mapIdByName.get((curMapEl.textContent || "").trim()) || "");
      if (mid) openMapInfoModal(mid);
    });
    const activityPillEl = document.createElement("span");
    activityPillEl.className = "pq-loc-badge is-accent";
    heroTop.append(curMapEl, activityPillEl);

    const saveRow = document.createElement("div");
    saveRow.className = "pq-loc-save-row";
    const saveNameEl = document.createElement("span");
    saveNameEl.className = "pq-loc-save-name";
    saveRow.append(saveNameEl);

    const actsBar = document.createElement("div");
    actsBar.className = "pq-loc-quick-acts";

    const feedbackEl = document.createElement("div");
    feedbackEl.className = "pq-loc-feedback";
    feedbackEl.hidden = true;

    heroCard.append(heroTop, saveRow, actsBar, feedbackEl);

    // Section 2: Warp Portal Card
    const memoCard = document.createElement("div");
    memoCard.className = "pq-loc-card";
    memoCard.hidden = true;

    // Section 3: Map Rotation + MVP List Card (persistent header + scrollable list)
    const rotCard = document.createElement("div");
    rotCard.className = "pq-loc-card";
    rotCard.hidden = true;

    const rotHead = document.createElement("div");
    rotHead.className = "pq-loc-head";
    const rotHeadL = document.createElement("div");
    rotHeadL.className = "pq-loc-head-left";
    const rotTitle = document.createElement("span");
    rotTitle.className = "pq-loc-head-title";
    rotTitle.textContent = "地圖輪替";
    const rotStopsPill = document.createElement("span");
    rotStopsPill.className = "pq-loc-badge";
    rotHeadL.append(rotTitle, rotStopsPill);
    const rotStatusPill = document.createElement("span");
    rotStatusPill.className = "pq-loc-badge is-accent";
    rotHead.append(rotHeadL, rotStatusPill);

    const rotBannerEl = document.createElement("div");
    rotBannerEl.className = "pq-loc-rot-banner";
    rotBannerEl.hidden = true;

    const rotNextRow = document.createElement("div");
    rotNextRow.className = "pq-loc-rot-status";
    const rotNextLbl = document.createElement("span");
    rotNextLbl.textContent = "下一張";
    const rotNextBtn = document.createElement("button");
    rotNextBtn.type = "button";
    rotNextBtn.className = "pq-loc-rot-next";
    rotNextRow.append(rotNextLbl, rotNextBtn);

    const mvpBar = document.createElement("div");
    mvpBar.className = "pq-loc-mvp-bar";
    const mvpToggleBtn = document.createElement("button");
    mvpToggleBtn.type = "button";
    mvpToggleBtn.className = "pq-loc-mvp-toggle";
    mvpToggleBtn.addEventListener("click", () => {
      state.mvpOpen = !state.mvpOpen;
      try { localStorage.setItem(LS_MVP_OPEN_KEY, state.mvpOpen ? "1" : "0"); } catch {}
      scheduleSync();
    });
    const mvpSummary = document.createElement("div");
    mvpSummary.className = "pq-loc-mvp-summary";
    const aliveBadge = document.createElement("span");
    aliveBadge.className = "pq-loc-badge is-ok";
    const respawnBadge = document.createElement("span");
    respawnBadge.className = "pq-loc-badge is-warn";
    const aliveFilterBtn = document.createElement("button");
    aliveFilterBtn.type = "button";
    aliveFilterBtn.className = "pq-loc-mini-btn";
    aliveFilterBtn.textContent = "只看活著";
    aliveFilterBtn.addEventListener("click", () => {
      state.mvpAliveOnly = !state.mvpAliveOnly;
      try { localStorage.setItem(LS_MVP_ALIVE_ONLY_KEY, state.mvpAliveOnly ? "1" : "0"); } catch {}
      scheduleSync();
    });
    mvpSummary.append(aliveBadge, respawnBadge, aliveFilterBtn);
    mvpBar.append(mvpToggleBtn, mvpSummary);

    const mvpListEl = document.createElement("div");
    mvpListEl.className = "pq-loc-mvp-list";

    rotCard.append(rotHead, rotBannerEl, rotNextRow, mvpBar, mvpListEl);

    // Section 4: Combat & Target Card (in-place HP bar updates -> zero flicker!)
    const combatCard = document.createElement("div");
    combatCard.className = "pq-loc-card";
    const combatHead = document.createElement("div");
    combatHead.className = "pq-loc-head";
    const combatTitle = document.createElement("span");
    combatTitle.className = "pq-loc-head-title";
    combatTitle.textContent = "戰況與目標";
    const ratesBadge = document.createElement("span");
    ratesBadge.className = "pq-loc-badge is-warn";
    ratesBadge.hidden = true;
    combatHead.append(combatTitle, ratesBadge);

    const alertsHost = document.createElement("div");
    alertsHost.style.display = "grid";
    alertsHost.style.gap = "3px";
    alertsHost.hidden = true;

    const bossHost = document.createElement("div");
    bossHost.className = "pq-loc-boss-list";
    bossHost.hidden = true;

    const targetBlock = document.createElement("div");
    targetBlock.className = "pq-loc-target-block";
    const targetTop = document.createElement("div");
    targetTop.className = "pq-loc-target-top";
    const targetNameEl = document.createElement("span");
    targetNameEl.className = "pq-loc-target-name";
    const targetHpTextEl = document.createElement("span");
    targetHpTextEl.className = "pq-loc-target-hp-text";
    targetTop.append(targetNameEl, targetHpTextEl);
    const targetTrack = document.createElement("div");
    targetTrack.className = "pq-loc-bar-track";
    const targetFill = document.createElement("div");
    targetFill.className = "pq-loc-bar-fill";
    targetTrack.append(targetFill);
    targetBlock.append(targetTop, targetTrack);

    const noticesHost = document.createElement("div");
    noticesHost.style.display = "grid";
    noticesHost.style.gap = "3px";
    noticesHost.hidden = true;

    combatCard.append(combatHead, alertsHost, bossHost, targetBlock, noticesHost);

    // Section 5: Buffs Card (collapsible, signature-diffed)
    const buffCard = document.createElement("div");
    buffCard.className = "pq-loc-card";
    const buffHead = document.createElement("div");
    buffHead.className = "pq-loc-head";
    const buffToggleBtn = document.createElement("button");
    buffToggleBtn.type = "button";
    buffToggleBtn.className = "pq-loc-mvp-toggle";
    buffToggleBtn.addEventListener("click", () => {
      state.buffOpen = !state.buffOpen;
      try { localStorage.setItem(LS_BUFF_OPEN_KEY, state.buffOpen ? "1" : "0"); } catch {}
      scheduleSync();
    });
    const buffCountPill = document.createElement("span");
    buffCountPill.className = "pq-loc-badge";
    buffHead.append(buffToggleBtn, buffCountPill);
    const buffListEl = document.createElement("div");
    buffListEl.className = "pq-loc-buff-list";
    buffCard.append(buffHead, buffListEl);

    rootEl.append(combatCard, heroCard, memoCard, rotCard, buffCard);

    return {
      rootEl,
      curMapEl,
      activityPillEl,
      saveNameEl,
      actsBar,
      feedbackEl,
      memoCard,
      rotCard,
      rotStopsPill,
      rotStatusPill,
      rotBannerEl,
      rotNextRow,
      rotNextBtn,
      mvpBar,
      mvpToggleBtn,
      aliveBadge,
      respawnBadge,
      aliveFilterBtn,
      mvpListEl,
      combatCard,
      ratesBadge,
      alertsHost,
      bossHost,
      targetNameEl,
      targetHpTextEl,
      targetTrack,
      targetFill,
      noticesHost,
      buffCard,
      buffToggleBtn,
      buffCountPill,
      buffListEl,
      nextMapTarget: { id: "", label: "" },
      latestActions: {},
      latestMemoSlots: [],
    };
  }

  function updateShell(shell, data) {
    shell.latestActions = data.actionButtons;
    shell.latestMemoSlots = data.memoSlots;
    const snap = state.snapshot;
    const curMapId = String(snap?.mapId || "");
    const dead = snap?.activity === "dead";

    // --- 1. Hero Header (in-place text updates, buttons rebuilt ONLY if availability changes) ---
    const curMapName = data.mapName || (curMapId ? mapNameOf(curMapId) : "—");
    if (shell.curMapEl.textContent !== curMapName) {
      shell.curMapEl.textContent = curMapName;
      shell.curMapEl.title = curMapName && curMapName !== "—"
        ? `${curMapName}（點擊查看地圖資訊、怪物與掉落）`
        : "";
    }
    const actText = data.activityText || (dead ? "死亡" : "—");
    if (shell.activityPillEl.textContent !== actText) {
      shell.activityPillEl.textContent = actText;
      shell.activityPillEl.className = `pq-loc-badge${dead ? " is-danger" : actText.includes("停止") ? "" : " is-accent"}`;
    }
    const saveText = `儲存點：${data.saveName || "—"}`;
    if (shell.saveNameEl.textContent !== saveText) {
      shell.saveNameEl.textContent = saveText;
      shell.saveNameEl.title = data.saveName || "";
    }

    const actsSig = [
      Boolean(data.actionButtons.setSave),
      Boolean(data.actionButtons.goSave),
      Boolean(data.actionButtons.goSave?.disabled),
      Boolean(data.actionButtons.drops),
      Boolean(data.actionButtons.picker),
      data.pickerOpen,
      state.modal.open,
    ].join("|");
    if (state.sigs.acts !== actsSig) {
      state.sigs.acts = actsSig;
      const frag = document.createDocumentFragment();
      const addAct = (key, label, nativeBtn, { active = false, title = "" } = {}) => {
        if (!nativeBtn) return;
        const b = document.createElement("button");
        b.type = "button";
        b.className = `pq-loc-act-btn${active ? " is-active" : ""}`;
        b.textContent = label;
        b.disabled = Boolean(nativeBtn.disabled);
        b.title = title || nativeBtn.title || label;
        b.addEventListener("click", () => {
          const liveBtn = shell.latestActions?.[key];
          if (liveBtn?.isConnected && !liveBtn.disabled) liveBtn.click();
        });
        frag.append(b);
      };
      addAct("setSave", "設儲存點", data.actionButtons.setSave);
      addAct("goSave", "回儲存點", data.actionButtons.goSave);
      addAct("drops", "本圖掉落", data.actionButtons.drops, { title: "查看這張地圖會掉什麼" });
      if (data.actionButtons.picker) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `pq-loc-act-btn${(data.pickerOpen || state.modal.open) ? " is-active" : ""}`;
        b.textContent = data.pickerOpen ? "▴ 收起原版" : "前往他圖";
        b.disabled = Boolean(data.actionButtons.picker.disabled);
        b.title = data.pickerOpen ? "收起原生選圖面板" : "開啟彈出式地圖選擇視窗（可搜尋地圖／怪物／查看傳送費與掉落）";
        b.addEventListener("click", () => {
          if (data.pickerOpen) {
            const liveBtn = shell.latestActions?.picker;
            if (liveBtn?.isConnected && !liveBtn.disabled) liveBtn.click();
          } else {
            openMapModal();
          }
        });
        frag.append(b);
      }
      shell.actsBar.replaceChildren(frag);
    }

    shell.feedbackEl.hidden = !state.feedback;
    if (state.feedback) {
      shell.feedbackEl.textContent = state.feedback;
      shell.feedbackEl.dataset.tone = state.feedbackTone || "ok";
    }

    // --- 2. Warp Portal Card (ONLY rebuilds when memo/gems/canRecord/busy changes!) ---
    if (!data.nativeMemoEl) {
      shell.memoCard.hidden = true;
      state.sigs.memo = "";
    } else {
      shell.memoCard.hidden = false;
      const vm = buildWarpMemoViewModel(snap, mapNameOf);
      const canRecord = data.memoHeader.includes("這裡可以記錄");
      const lv1Only = data.memoHeader.includes("Lv1");
      const statusText = data.memoHeader.replace(/^傳送之陣[:：]\s*/, "");
      const slotCount = vm ? vm.slotCount : data.memoSlots.length;
      const slotStates = [];
      for (let i = 0; i < slotCount; i += 1) {
        const vmSlot = vm?.slots?.[i] || null;
        const domSlot = data.memoSlots[i] || null;
        const displayLabel = domSlot?.label || vmSlot?.mapName || "";
        const mapId = vmSlot?.mapId || (displayLabel ? state.mapIdByName.get(displayLabel) || null : null);
        const isHere = Boolean(vmSlot?.isHere || (domSlot?.recordBtn?.disabled && displayLabel));
        slotStates.push({ i, displayLabel, mapId, isHere, domSlot });
      }
      const memoSig = JSON.stringify([
        canRecord, lv1Only, vm?.gems ?? -1, dead, state.busy,
        slotStates.map((s) => [s.i, s.displayLabel, s.mapId, s.isHere, Boolean(s.domSlot?.recordBtn?.disabled)]),
      ]);
      if (state.sigs.memo !== memoSig) {
        state.sigs.memo = memoSig;
        const frag = document.createDocumentFragment();
        const head = document.createElement("div");
        head.className = "pq-loc-head";
        const headL = document.createElement("div");
        headL.className = "pq-loc-head-left";
        const t = document.createElement("span");
        t.className = "pq-loc-head-title";
        t.textContent = "傳送之陣";
        const sb = document.createElement("span");
        sb.className = `pq-loc-badge${canRecord ? " is-ok" : ""}`;
        sb.textContent = lv1Only ? "Lv1 僅儲存點" : canRecord ? "可記錄" : "不可記";
        sb.title = statusText;
        headL.append(t, sb);

        const headR = document.createElement("div");
        headR.className = "pq-loc-head-right";
        if (vm && slotCount > 0) {
          const gem = document.createElement("span");
          gem.className = `pq-loc-badge${vm.gems > 0 ? " is-accent" : " is-danger"}`;
          gem.textContent = `藍礦 ${vm.gems}`;
          gem.title = `身上藍色魔力礦石：${vm.gems} 顆`;
          headR.append(gem);
        }
        if (data.memoHint || statusText) {
          const ico = document.createElement("span");
          ico.className = "pq-loc-info-ico";
          ico.textContent = "i";
          ico.title = [statusText, data.memoHint].filter(Boolean).join("\n");
          headR.append(ico);
        }
        head.append(headL, headR);
        frag.append(head);

        if (slotCount > 0) {
          const list = document.createElement("div");
          list.className = "pq-loc-memo-list";
          for (const s of slotStates) {
            const row = document.createElement("div");
            row.className = `pq-loc-memo-row${s.isHere ? " is-here" : ""}`;
            row.dataset.slot = String(s.i);

            const num = document.createElement("span");
            num.className = "pq-loc-slot-num";
            num.textContent = String(s.i + 1);
            row.append(num);

            if (s.displayLabel || s.mapId) {
              const goBtn = document.createElement("button");
              goBtn.type = "button";
              goBtn.className = "pq-loc-memo-go";
              const canGo = Boolean(s.mapId && !s.isHere && !dead && !state.busy);
              goBtn.disabled = !canGo;
              goBtn.title = s.isHere
                ? `目前已位於「${s.displayLabel}」`
                : dead ? "死亡狀態無法傳送" : s.mapId ? `點擊立即前往「${s.displayLabel}」` : s.displayLabel;
              if (!s.isHere && s.mapId) {
                const ico = document.createElement("span");
                ico.className = "pq-loc-memo-go-icon";
                ico.textContent = "▶";
                goBtn.append(ico);
              }
              const nm = document.createElement("span");
              nm.className = "pq-loc-memo-name";
              nm.textContent = s.displayLabel || mapNameOf(s.mapId);
              goBtn.append(nm);
              if (s.isHere) {
                const hereTag = document.createElement("span");
                hereTag.className = "pq-loc-badge is-accent";
                hereTag.textContent = "在此";
                goBtn.append(hereTag);
              }
              if (canGo) goBtn.addEventListener("click", () => void warpToMap(s.mapId, s.displayLabel));
              row.append(goBtn);
            } else {
              const emp = document.createElement("span");
              emp.className = "pq-loc-memo-empty";
              emp.textContent = "（空）";
              row.append(emp);
            }

            const acts = document.createElement("div");
            acts.className = "pq-loc-memo-acts";
            if (canRecord && !s.isHere) {
              const recBtn = document.createElement("button");
              recBtn.type = "button";
              recBtn.className = "pq-loc-mini-btn";
              recBtn.disabled = Boolean(state.busy || s.domSlot?.recordBtn?.disabled);
              recBtn.textContent = s.displayLabel ? "覆寫" : "記此圖";
              recBtn.title = `將目前所在地圖記錄到第 ${s.i + 1} 格`;
              recBtn.addEventListener("click", () => {
                const liveBtn = shell.latestMemoSlots?.[s.i]?.recordBtn;
                if (liveBtn?.isConnected && !liveBtn.disabled) liveBtn.click();
                else void sendCommand({ type: "warpMemo", slot: s.i });
              });
              acts.append(recBtn);
            }
            if (s.displayLabel || s.mapId) {
              const clrBtn = document.createElement("button");
              clrBtn.type = "button";
              clrBtn.className = "pq-loc-mini-btn is-danger";
              clrBtn.disabled = Boolean(state.busy);
              clrBtn.textContent = "✕";
              clrBtn.title = `清除第 ${s.i + 1} 格記錄`;
              clrBtn.addEventListener("click", () => {
                const liveBtn = shell.latestMemoSlots?.[s.i]?.clearBtn;
                if (liveBtn?.isConnected) liveBtn.click();
                else void sendCommand({ type: "warpMemo", slot: s.i, clear: true });
              });
              acts.append(clrBtn);
            }
            row.append(acts);
            list.append(row);
          }
          frag.append(list);
        }
        shell.memoCard.replaceChildren(frag);
      }
    }

    // --- 3. Map Rotation + MVP List (In-place header updates + signature-diffed list with preserved scrollTop!) ---
    if (!data.nativeRotEl) {
      shell.rotCard.hidden = true;
      state.sigs.rotList = "";
    } else {
      shell.rotCard.hidden = false;
      const rotSnap = snap?.mapRotation || null;
      const snapMaps = Array.isArray(rotSnap?.maps) ? rotSnap.maps : [];
      const nextMapId = rotSnap?.next ? String(rotSnap.next) : "";

      const items = data.rotItems.map((it) => {
        const mapId = snapMaps[it.index] ? String(snapMaps[it.index]) : (state.mapIdByName.get(it.label) || "");
        const mvp = summarizeMapMvpEntries(it.mvpLines);
        return {
          ...it,
          mapId,
          isCurrent: it.isCurrent || Boolean(mapId && mapId === curMapId),
          mvp,
        };
      });

      shell.rotStopsPill.hidden = items.length === 0;
      if (items.length) shell.rotStopsPill.textContent = `${items.length} 站`;

      const rotStatusInfo = classifyRotationStatus(data.rotStatus);
      shell.rotStatusPill.hidden = !rotStatusInfo.pillText;
      if (rotStatusInfo.pillText) {
        shell.rotStatusPill.textContent = rotStatusInfo.pillText;
        shell.rotStatusPill.title = data.rotStatus;
        shell.rotStatusPill.className = `pq-loc-badge${rotStatusInfo.isWarn ? " is-warn" : " is-accent"}`;
      }
      shell.rotBannerEl.hidden = !rotStatusInfo.bannerText;
      if (rotStatusInfo.bannerText) {
        shell.rotBannerEl.textContent = rotStatusInfo.bannerText;
        shell.rotBannerEl.title = data.rotStatus;
        shell.rotBannerEl.className = `pq-loc-rot-banner${rotStatusInfo.isWarn ? " is-warn" : ""}`;
      }

      const nextMatch = data.rotStatus.match(/下一張\s+(.+)$/);
      const nextLabel = nextMatch ? nextMatch[1].trim() : (nextMapId ? mapNameOf(nextMapId) : "");
      shell.rotNextRow.hidden = !nextLabel;
      if (nextLabel) {
        shell.rotNextBtn.textContent = `→ ${nextLabel}`;
        const nextId = nextMapId || state.mapIdByName.get(nextLabel) || "";
        shell.nextMapTarget.id = nextId;
        shell.nextMapTarget.label = nextLabel;
        shell.rotNextBtn.disabled = !nextId;
        shell.rotNextBtn.title = nextId
          ? (nextId === curMapId
            ? `點擊查看下一張「${nextLabel}」（目前所在）地圖資訊`
            : `點擊查看下一張「${nextLabel}」地圖資訊與前往`)
          : nextLabel;
      }

      const aliveTotal = items.filter((it) => it.mvp.state === "alive").length;
      const respawnTotal = items.filter((it) => it.mvp.state === "respawn").length;

      shell.mvpBar.hidden = items.length === 0;
      shell.mvpToggleBtn.textContent = `${state.mvpOpen ? "▾" : "▸"} 清單 MVP`;
      shell.aliveBadge.hidden = aliveTotal === 0;
      shell.aliveBadge.textContent = `活 ${aliveTotal}`;
      shell.respawnBadge.hidden = respawnTotal === 0;
      shell.respawnBadge.textContent = `重生 ${respawnTotal}`;
      shell.aliveFilterBtn.hidden = !shouldShowAliveFilterButton({
        mvpOpen: state.mvpOpen,
        mvpAliveOnly: state.mvpAliveOnly,
        aliveTotal,
        total: items.length,
      });
      shell.aliveFilterBtn.classList.toggle("is-active", state.mvpAliveOnly);
      shell.aliveFilterBtn.textContent = state.mvpAliveOnly ? "✓ 只看活著" : "只看活著";
      shell.aliveFilterBtn.title = state.mvpAliveOnly
        ? "目前只顯示活著的 MVP 與目前地圖（點擊取消篩選、顯示全部）"
        : "只顯示目前活著的 MVP 地圖";
      shell.mvpListEl.hidden = !state.mvpOpen || items.length === 0;

      if (state.mvpOpen && items.length > 0) {
        const shown = state.mvpAliveOnly ? items.filter((it) => it.mvp.state === "alive" || it.isCurrent) : items;
        const hiddenByFilter = items.length - shown.length;
        const listSig = JSON.stringify([
          state.mvpAliveOnly, hiddenByFilter, aliveTotal,
          shown.map((it) => [it.mapId, it.label, it.isCurrent, it.mvp.state, it.mvp.pillText]),
        ]);
        if (state.sigs.rotList !== listSig) {
          state.sigs.rotList = listSig;
          const prevScrollTop = shell.mvpListEl.scrollTop;
          const frag = document.createDocumentFragment();
          for (const it of shown) {
            const row = document.createElement("div");
            row.className = `pq-loc-mvp-row${it.isCurrent ? " is-current" : ""}${it.mvp.state === "alive" ? " is-alive" : ""}`;

            const mapBtn = document.createElement("button");
            mapBtn.type = "button";
            mapBtn.className = "pq-loc-mvp-map-btn";
            const canInspect = Boolean(it.mapId);
            mapBtn.disabled = !canInspect;
            mapBtn.title = [
              it.isCurrent
                ? `${it.label}（目前所在，點擊查看地圖資訊）`
                : (it.mapId ? `點擊查看「${it.label}」地圖資訊與前往` : it.label),
              it.mvp.tooltip,
            ].filter(Boolean).join("\n");
            if (it.isCurrent) {
              const dot = document.createElement("span");
              dot.className = "pq-loc-mvp-cur-dot";
              mapBtn.append(dot);
            }
            const nm = document.createElement("span");
            nm.className = "pq-loc-mvp-map-name";
            nm.textContent = it.label;
            mapBtn.append(nm);
            if (canInspect) mapBtn.addEventListener("click", () => openMapInfoModal(it.mapId));

            const pill = document.createElement("span");
            pill.className = `pq-loc-mvp-pill is-${it.mvp.state}`;
            pill.textContent = it.mvp.pillText;
            pill.title = it.mvp.tooltip || it.mvp.pillText;

            row.append(mapBtn, pill);
            frag.append(row);
          }
          if (state.mvpAliveOnly && hiddenByFilter > 0) {
            const resetBtn = document.createElement("button");
            resetBtn.type = "button";
            resetBtn.className = "pq-loc-mini-btn";
            resetBtn.style.width = "100%";
            resetBtn.style.marginTop = "2px";
            resetBtn.textContent = aliveTotal === 0
              ? `目前沒有活著的 MVP，點此顯示全部 ${items.length} 站`
              : `已隱藏其餘 ${hiddenByFilter} 站（點此顯示全部）`;
            resetBtn.addEventListener("click", () => {
              state.mvpAliveOnly = false;
              try { localStorage.setItem(LS_MVP_ALIVE_ONLY_KEY, "0"); } catch {}
              scheduleSync();
            });
            frag.append(resetBtn);
          }
          shell.mvpListEl.replaceChildren(frag);
          shell.mvpListEl.scrollTop = prevScrollTop;
        }
      }
    }

    // --- 4. Combat & Target Card (smooth in-place updates!) ---
    shell.ratesBadge.hidden = !data.ratesText;
    if (data.ratesText) shell.ratesBadge.textContent = data.ratesText;

    const allAlerts = [...data.alerts, ...data.ailments];
    const alertsSig = allAlerts.join("\n");
    if (state.sigs.alerts !== alertsSig) {
      state.sigs.alerts = alertsSig;
      shell.alertsHost.hidden = allAlerts.length === 0;
      const frag = document.createDocumentFragment();
      for (const a of allAlerts) {
        const d = document.createElement("div");
        d.className = "pq-loc-alert";
        d.textContent = a;
        frag.append(d);
      }
      shell.alertsHost.replaceChildren(frag);
    }

    const bossesSig = JSON.stringify(data.bossRows);
    if (state.sigs.bosses !== bossesSig) {
      state.sigs.bosses = bossesSig;
      shell.bossHost.hidden = data.bossRows.length === 0;
      const frag = document.createDocumentFragment();
      for (const b of data.bossRows) {
        const wrap = document.createElement("div");
        wrap.className = "pq-loc-target-block";
        const top = document.createElement("div");
        top.className = "pq-loc-target-top";
        const nm = document.createElement("span");
        nm.className = "pq-loc-target-name";
        nm.textContent = b.label;
        nm.title = b.label;
        const hp = document.createElement("span");
        hp.className = "pq-loc-target-hp-text";
        hp.textContent = b.hpText;
        top.append(nm, hp);
        const trk = document.createElement("div");
        trk.className = "pq-loc-bar-track";
        const fill = document.createElement("div");
        fill.className = `pq-loc-bar-fill${b.isMvp ? " is-mvp" : ""}`;
        fill.style.width = `${b.pct}%`;
        trk.append(fill);
        wrap.append(top, trk);
        frag.append(wrap);
      }
      shell.bossHost.replaceChildren(frag);
    }

    const target = snap?.target || null;
    const barMatch = data.targetBarText ? data.targetBarText.match(/([\d,]+)\s*\/\s*([\d,]+)/) : null;
    if (data.targetText && data.targetText !== "無" && barMatch) {
      const cur = Number(barMatch[1].replace(/,/g, ""));
      const max = Number(barMatch[2].replace(/,/g, ""));
      const pct = max > 0 ? Math.max(0, Math.min(100, (cur / max) * 100)) : 0;
      const hpStr = `${cur.toLocaleString()} / ${max.toLocaleString()}`;
      if (shell.targetNameEl.textContent !== data.targetText) shell.targetNameEl.textContent = data.targetText;
      if (shell.targetHpTextEl.textContent !== hpStr) shell.targetHpTextEl.textContent = hpStr;
      shell.targetTrack.hidden = false;
      shell.targetFill.style.width = `${pct}%`;
    } else if (target) {
      const pct = target.maxHp > 0 ? Math.max(0, Math.min(100, (target.hp / target.maxHp) * 100)) : 0;
      const tName = data.targetText && data.targetText !== "無" ? data.targetText : `${target.name} Lv.${target.lv}`;
      const hpStr = `${Number(target.hp).toLocaleString()} / ${Number(target.maxHp).toLocaleString()}`;
      if (shell.targetNameEl.textContent !== tName) shell.targetNameEl.textContent = tName;
      if (shell.targetHpTextEl.textContent !== hpStr) shell.targetHpTextEl.textContent = hpStr;
      shell.targetTrack.hidden = false;
      shell.targetFill.style.width = `${pct}%`;
    } else if (data.targetText && data.targetText !== "無") {
      if (shell.targetNameEl.textContent !== data.targetText) shell.targetNameEl.textContent = data.targetText;
      if (shell.targetHpTextEl.textContent !== data.targetBarText) shell.targetHpTextEl.textContent = data.targetBarText;
      shell.targetTrack.hidden = !data.targetBarText;
    } else {
      if (shell.targetNameEl.textContent !== "目標：無") shell.targetNameEl.textContent = "目標：無";
      if (shell.targetHpTextEl.textContent !== "") shell.targetHpTextEl.textContent = "";
      shell.targetTrack.hidden = true;
    }

    const notices = [...data.mvpLastKill, ...data.eventLines];
    const noticesSig = notices.join("\n");
    if (state.sigs.notices !== noticesSig) {
      state.sigs.notices = noticesSig;
      shell.noticesHost.hidden = notices.length === 0;
      const frag = document.createDocumentFragment();
      for (const n of notices) {
        const d = document.createElement("div");
        d.className = `pq-loc-notice${n.includes("活動") || n.includes("打倒") ? " is-event" : ""}`;
        d.textContent = n;
        frag.append(d);
      }
      shell.noticesHost.replaceChildren(frag);
    }

    // --- 5. Buffs Card (signature-diffed, collapsible) ---
    const parsedBuffs = data.buffLines.map(parseBuffLine).filter(Boolean);
    shell.buffToggleBtn.textContent = `${state.buffOpen ? "▾" : "▸"} 目前增益`;
    shell.buffCountPill.textContent = parsedBuffs.length ? `${parsedBuffs.length} 個` : "無";
    shell.buffCountPill.className = `pq-loc-badge${parsedBuffs.length ? " is-ok" : ""}`;
    shell.buffListEl.hidden = !state.buffOpen || parsedBuffs.length === 0;

    if (state.buffOpen && parsedBuffs.length > 0) {
      const buffSig = parsedBuffs.map((b) => `${b.name}|${b.remain}`).join("\n");
      if (state.sigs.buffs !== buffSig) {
        state.sigs.buffs = buffSig;
        const prevScroll = shell.buffListEl.scrollTop;
        const frag = document.createDocumentFragment();
        for (const b of parsedBuffs) {
          const row = document.createElement("div");
          row.className = "pq-loc-buff-row";
          row.title = b.raw;
          const nm = document.createElement("span");
          nm.className = "pq-loc-buff-name";
          nm.textContent = b.name;
          const tm = document.createElement("span");
          tm.className = "pq-loc-buff-time";
          tm.textContent = b.remain;
          row.append(nm, tm);
          frag.append(row);
        }
        shell.buffListEl.replaceChildren(frag);
        shell.buffListEl.scrollTop = prevScroll;
      }
    }
  }

  function bindNextBtnOnce(shell) {
    shell.rotNextBtn.addEventListener("click", () => {
      if (shell.nextMapTarget.id) {
        openMapInfoModal(shell.nextMapTarget.id);
      }
    });
  }

  function syncPanel() {
    const found = findLocationPanel(document);
    if (!found) {
      if (state.panelObserver) {
        state.panelObserver.disconnect();
        state.panelObserver = null;
      }
      state.mountedBody = null;
      return;
    }

    const bodyEl = found.body;
    if (!state.snapshot) void ensureInitialSnapshot();

    if (state.mountedBody !== bodyEl || !state.shell?.rootEl?.isConnected) {
      if (state.panelObserver) {
        state.panelObserver.disconnect();
        state.panelObserver = null;
      }
      const existing = bodyEl.querySelector(":scope > [data-pq-loc-shell]");
      if (existing) existing.remove();

      const shell = createShell();
      bindNextBtnOnce(shell);
      bodyEl.prepend(shell.rootEl);

      state.mountedBody = bodyEl;
      state.shell = shell;
      state.sigs = {};

      // Observe ONLY the location panel itself (NOT document.documentElement!)
      const po = new MutationObserver((records) => {
        const external = records.some((r) => {
          const el = r.target?.nodeType === 1 ? r.target : r.target?.parentElement;
          return !el?.closest?.("[data-pq-loc-shell]");
        });
        if (external) scheduleSync();
      });
      po.observe(bodyEl, { childList: true, subtree: true, characterData: true });
      state.panelObserver = po;
    }

    // Hide all native React children except our shell & open MapPicker drawer (never mutating React nodes!)
    for (const child of bodyEl.children) {
      if (child === state.shell.rootEl) continue;
      if (isNativeMapPickerDrawer(child)) {
        child.classList.remove("pq-loc-native-hidden");
      } else {
        child.classList.add("pq-loc-native-hidden");
      }
    }

    const data = readNativeBodyData(bodyEl);
    updateShell(state.shell, data);
  }

  let rafPending = false;
  function scheduleSync() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      syncPanel();
    });
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const msg = event.data;
    if (!msg || msg.source !== "ro-vault-log-stream") return;
    if (msg.type === "snapshot" && msg.snapshot) {
      if (msg.characterId) state.charId = String(msg.characterId);
      state.snapshot = msg.snapshot;
      scheduleSync();
    }
  });

  // Lightweight mount watcher (only triggers when panel isn't mounted yet, never on combat log ticks!)
  let mountTimer = 0;
  const rootWatcher = new MutationObserver(() => {
    if (state.mountedBody?.isConnected && state.shell?.rootEl?.isConnected) return;
    if (mountTimer) return;
    mountTimer = setTimeout(() => {
      mountTimer = 0;
      syncPanel();
    }, 120);
  });

  if (document.documentElement) {
    rootWatcher.observe(document.documentElement, { childList: true, subtree: true });
    void loadMapCatalog();
    scheduleSync();
  }
  try {
    window.postMessage({ source: "ro-vault-ctx-req", type: "sync" }, window.location.origin);
  } catch {}
})(typeof globalThis !== "undefined" ? globalThis : this);

    })(sandboxRoot, undefined, chromeShim);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootEnhancer, { once: true });
  } else {
    bootEnhancer();
  }
})();
