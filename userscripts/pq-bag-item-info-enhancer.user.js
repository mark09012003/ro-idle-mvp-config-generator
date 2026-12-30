// ==UserScript==
// @name         PQ 背包物品資訊與快速補給增強器
// @namespace    https://github.com/mark09012003/ro-idle-mvp-config-generator
// @version      1.44.67
// @description  重製 playpq.com 背包「物品資訊」面板（緊湊規格卡、自然比例物品圖、統一快捷動作列、淺色／夜間高對比），整合掛機用途・順位・補給快速設定，並支援點「進階設定」自動展開與聚焦道具規則。
// @author       Mark Jheng
// @match        https://playpq.com/*
// @run-at       document-start
// @grant        none
// @noframes
// @downloadURL  https://raw.githubusercontent.com/mark09012003/ro-idle-mvp-config-generator/main/userscripts/pq-bag-item-info-enhancer.user.js
// @updateURL    https://raw.githubusercontent.com/mark09012003/ro-idle-mvp-config-generator/main/userscripts/pq-bag-item-info-enhancer.user.js
// ==/UserScript==

(function () {
  "use strict";

  if (window.__pqTmBagItemInfoLoaded) return;
  window.__pqTmBagItemInfoLoaded = true;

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
      console.info("[PQ 背包物品資訊增強器] 偵測到 PQ小助手擴充功能已啟用，略過重複載入。");
      return;
    }

    if (!document.getElementById("pq-tm-bag-item-info-style")) {
      const style = document.createElement("style");
      style.id = "pq-tm-bag-item-info-style";
      style.textContent = "/* PQ小助手：背包「物品資訊」完整精簡重製（淺色／夜間雙主題高對比＋手機 RWD＋整合快速設定） */\n\n.pq-bi-panel,\n.pq-bag-cfg-box {\n  --pq-bi-surface: var(--face, #ffffff);\n  --pq-bi-surface-2: var(--face-2, #f4f6fb);\n  --pq-bi-inset: #eaEFF9;\n  --pq-bi-art-bg: #f8fafc;\n  --pq-bi-border: var(--edge-mid, #b4c0da);\n  --pq-bi-border-soft: rgba(127, 143, 181, 0.42);\n  --pq-bi-text: var(--text, #1b1b1b);\n  --pq-bi-dim: #4a5366;\n  --pq-bi-accent: #1d4ed8;\n  --pq-bi-accent-bg: #dbeafe;\n  --pq-bi-accent-border: #60a5fa;\n  --pq-bi-ok: #047857;\n  --pq-bi-ok-bg: #d1fae5;\n  --pq-bi-ok-border: #10b981;\n  --pq-bi-warn: #9a3412;\n  --pq-bi-warn-bg: #fef3c7;\n  --pq-bi-warn-border: #d97706;\n  --pq-bi-danger: #b91c1c;\n  --pq-bi-danger-bg: #fee2e2;\n  --pq-bi-danger-border: #ef4444;\n  --pq-bi-card: #6d28d9;\n  --pq-bi-card-bg: #ede9fe;\n  --pq-bi-card-border: #8b5cf6;\n  --pq-bi-star: #b45309;\n  --pq-bi-hover: #e0ebff;\n}\n\nhtml.night .pq-bi-panel,\nhtml.night .pq-bag-cfg-box {\n  --pq-bi-surface: var(--face, #1e222b);\n  --pq-bi-surface-2: var(--face-2, #252a35);\n  --pq-bi-inset: rgba(10, 14, 24, 0.52);\n  --pq-bi-art-bg: rgba(15, 23, 42, 0.72);\n  --pq-bi-border: var(--edge-mid, #444d63);\n  --pq-bi-border-soft: rgba(148, 163, 184, 0.24);\n  --pq-bi-text: var(--text, #dde2ec);\n  --pq-bi-dim: var(--text-dim, #98a0b3);\n  --pq-bi-accent: #93c5fd;\n  --pq-bi-accent-bg: rgba(59, 130, 246, 0.18);\n  --pq-bi-accent-border: rgba(96, 165, 250, 0.52);\n  --pq-bi-ok: #34d399;\n  --pq-bi-ok-bg: rgba(16, 185, 129, 0.16);\n  --pq-bi-ok-border: rgba(52, 211, 153, 0.48);\n  --pq-bi-warn: #fbbf24;\n  --pq-bi-warn-bg: rgba(245, 158, 11, 0.16);\n  --pq-bi-warn-border: rgba(251, 191, 36, 0.46);\n  --pq-bi-danger: #f87171;\n  --pq-bi-danger-bg: rgba(239, 68, 68, 0.18);\n  --pq-bi-danger-border: rgba(248, 113, 113, 0.54);\n  --pq-bi-card: #d8b4fe;\n  --pq-bi-card-bg: rgba(168, 85, 247, 0.18);\n  --pq-bi-card-border: rgba(192, 132, 252, 0.52);\n  --pq-bi-star: #fbbf24;\n  --pq-bi-hover: rgba(59, 130, 246, 0.15);\n}\n\n.pq-bi-native-hidden {\n  display: none !important;\n}\n\n.pq-bi-panel,\n.pq-bi-panel *,\n.pq-bag-cfg-box,\n.pq-bag-cfg-box * {\n  box-sizing: border-box;\n}\n\n/* 嚴格鎖定在經典版 md:w-72 (288px) 與 UI2 詳情欄寬度內，防止精煉框／長按鈕撐爆外框 */\n.pq-bi-panel {\n  min-width: 0;\n  max-width: 100%;\n  overflow-x: hidden;\n}\n\n.pq-bi-panel.grid,\n.pq-bi-panel .grid {\n  grid-template-columns: minmax(0, 1fr);\n  min-width: 0;\n  max-width: 100%;\n}\n\n.pq-bi-panel .grid > * {\n  min-width: 0;\n  max-width: 100%;\n}\n\n.pq-bi-panel .xp-sunken {\n  min-width: 0;\n  max-width: 100%;\n  overflow-wrap: anywhere;\n}\n\n.pq-bi-panel .xp-btn {\n  max-width: 100%;\n  white-space: normal;\n  height: auto;\n  line-height: 1.3;\n  text-align: center;\n}\n\n.pq-bi-panel p {\n  margin: 0;\n  max-width: 100%;\n  overflow-wrap: anywhere;\n  word-break: break-word;\n}\n\n/* =========================================================================\n * 1. 精簡物品資訊主卡（縮圖 + 名稱 + 標籤 + 說明 + 規格 + 統一快捷動作列）\n * ========================================================================= */\n.pq-bi-hero {\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n  padding: 5px 6px;\n  border-radius: 3px;\n  border: 1px solid var(--pq-bi-border);\n  background: var(--pq-bi-surface);\n  color: var(--pq-bi-text);\n  font-size: 11.5px;\n  line-height: 1.4;\n  min-width: 0;\n  max-width: 100%;\n}\n\n.pq-bi-top {\n  display: flex;\n  align-items: flex-start;\n  gap: 8px;\n  min-width: 0;\n}\n\n.pq-bi-art-btn {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  align-self: center;\n  width: fit-content;\n  max-width: 100%;\n  padding: 4px;\n  border-radius: 3px;\n  border: 1px solid var(--pq-bi-border);\n  background: var(--pq-bi-art-bg);\n  cursor: zoom-in;\n  overflow: hidden;\n}\n\n.pq-bi-art-btn.is-zoomed {\n  cursor: zoom-out;\n}\n\n.pq-bi-art-img {\n  display: block;\n  width: auto;\n  height: auto;\n  max-width: 100%;\n  max-height: 180px;\n  object-fit: contain;\n  border-radius: 3px;\n}\n\n.pq-bi-art-btn.is-zoomed .pq-bi-art-img {\n  max-height: 360px;\n}\n\n.pq-bi-head-info {\n  flex: 1 1 auto;\n  min-width: 0;\n  display: flex;\n  flex-direction: column;\n  gap: 3px;\n}\n\n.pq-bi-title-row {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 4px;\n  min-width: 0;\n}\n\n.pq-bi-ico-sm {\n  width: 18px;\n  height: 18px;\n  object-fit: contain;\n  image-rendering: pixelated;\n  flex-shrink: 0;\n}\n\n.pq-bi-name {\n  font-size: 12px;\n  font-weight: 700;\n  color: var(--pq-bi-text);\n  word-break: break-word;\n}\n\n.pq-bi-badge {\n  display: inline-flex;\n  align-items: center;\n  height: 16px;\n  padding: 0 5px;\n  border-radius: 999px;\n  border: 1px solid var(--pq-bi-border);\n  background: var(--pq-bi-surface-2);\n  color: var(--pq-bi-dim);\n  font-size: 10px;\n  font-weight: 600;\n  line-height: 1;\n  white-space: nowrap;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-bi-badge.is-accent {\n  border-color: var(--pq-bi-accent-border);\n  background: var(--pq-bi-accent-bg);\n  color: var(--pq-bi-accent);\n}\n\n.pq-bi-badge.is-ok {\n  border-color: var(--pq-bi-ok-border);\n  background: var(--pq-bi-ok-bg);\n  color: var(--pq-bi-ok);\n}\n\n.pq-bi-badge.is-warn {\n  border-color: var(--pq-bi-warn-border);\n  background: var(--pq-bi-warn-bg);\n  color: var(--pq-bi-warn);\n}\n\n.pq-bi-badge.is-danger {\n  border-color: var(--pq-bi-danger-border);\n  background: var(--pq-bi-danger-bg);\n  color: var(--pq-bi-danger);\n}\n\n.pq-bi-badge.is-card {\n  border-color: var(--pq-bi-card-border);\n  background: var(--pq-bi-card-bg);\n  color: var(--pq-bi-card);\n}\n\n.pq-bi-meta-row {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 4px 8px;\n  font-size: 10.5px;\n  color: var(--pq-bi-dim);\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-bi-desc {\n  padding: 5px 7px;\n  border-radius: 5px;\n  border: 1px solid var(--pq-bi-border-soft);\n  background: var(--pq-bi-inset);\n  color: var(--pq-bi-text);\n  font-size: 11px;\n  line-height: 1.45;\n  white-space: pre-line;\n  word-break: break-word;\n}\n\n.pq-bi-specs {\n  display: grid;\n  grid-template-columns: repeat(2, minmax(0, 1fr));\n  gap: 3px;\n}\n\n.pq-bi-spec-cell {\n  display: flex;\n  align-items: baseline;\n  justify-content: space-between;\n  gap: 5px;\n  padding: 2px 6px;\n  border-radius: 3px;\n  background: var(--pq-bi-surface-2);\n  border: 1px solid var(--pq-bi-border-soft);\n  font-size: 10.5px;\n  min-width: 0;\n}\n\n.pq-bi-spec-cell.is-wide {\n  grid-column: 1 / -1;\n}\n\n.pq-bi-spec-cell.is-wide.is-multi {\n  flex-direction: column;\n  align-items: flex-start;\n  gap: 2px;\n  padding: 4px 6px;\n}\n\n.pq-bi-spec-cell.is-wide.is-multi .pq-bi-spec-v {\n  text-align: left;\n  line-height: 1.4;\n}\n\n.pq-bi-spec-k {\n  color: var(--pq-bi-dim);\n  flex-shrink: 0;\n}\n\n.pq-bi-spec-v {\n  font-weight: 600;\n  color: var(--pq-bi-text);\n  text-align: right;\n  min-width: 0;\n  word-break: break-word;\n}\n\n.pq-bi-extra-box {\n  padding: 4px 7px;\n  border-radius: 3px;\n  border: 1px solid var(--pq-bi-border-soft);\n  background: var(--pq-bi-surface-2);\n  font-size: 10.5px;\n  line-height: 1.42;\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n}\n\n.pq-bi-extra-title {\n  font-weight: 700;\n  color: var(--pq-bi-dim);\n}\n\n.pq-bi-act-bar {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 4px;\n  padding-top: 5px;\n  border-top: 1px solid var(--pq-bi-border-soft);\n}\n\n.pq-bi-btn {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 3px;\n  padding: 3px 8px;\n  min-height: 24px;\n  border-radius: 3px;\n  border: 1px solid var(--pq-bi-border);\n  background: var(--pq-bi-surface-2);\n  color: var(--pq-bi-text);\n  font-family: inherit;\n  font-size: 11px;\n  font-weight: 600;\n  line-height: 1.2;\n  cursor: pointer;\n  white-space: nowrap;\n}\n\n@media (hover: hover) and (pointer: fine) and (min-width: 781px) {\n  .pq-bi-btn:hover:not(:disabled) {\n    border-color: var(--pq-bi-accent-border);\n    background: var(--pq-bi-hover);\n    color: var(--pq-bi-accent);\n  }\n}\n\n.pq-bi-btn:disabled {\n  opacity: 0.48;\n  cursor: not-allowed;\n}\n\n.pq-bi-btn.is-primary {\n  border-color: #1d4ed8;\n  background: var(--pq-bi-accent-bg);\n  color: var(--pq-bi-text);\n}\n\n@media (hover: hover) and (pointer: fine) and (min-width: 781px) {\n  .pq-bi-btn.is-primary:hover:not(:disabled) {\n    background: linear-gradient(180deg, #3b82f6, #2563eb);\n    color: #ffffff;\n  }\n}\n\n.pq-bi-btn.is-active {\n  border-color: var(--pq-bi-accent-border);\n  background: var(--pq-bi-accent-bg);\n  color: var(--pq-bi-accent);\n  font-weight: 700;\n}\n\n.pq-bi-btn.is-star-on {\n  border-color: var(--pq-bi-warn-border);\n  background: var(--pq-bi-warn-bg);\n  color: var(--pq-bi-star);\n  font-weight: 700;\n}\n\n.pq-bi-btn.is-danger-on {\n  border-color: var(--pq-bi-danger-border);\n  background: var(--pq-bi-danger-bg);\n  color: var(--pq-bi-danger);\n  font-weight: 700;\n}\n\n.pq-bi-guard-err {\n  font-size: 10.5px;\n  font-weight: 600;\n  color: var(--pq-bi-danger);\n}\n\n/* 原生保留的交易／丟棄列整理得更緊湊 */\n.pq-bi-trade-row {\n  padding: 5px 7px;\n  border-radius: 5px;\n  border: 1px solid var(--pq-bi-border-soft);\n  background: var(--pq-bi-surface-2);\n  flex-wrap: wrap;\n}\n\n/* =========================================================================\n * 2. 整合掛機與補給設定卡（回城處理 + 丟棄清單 + 用途・順位 + 補給）\n * ========================================================================= */\n.pq-bag-cfg-box {\n  margin-top: 6px;\n  padding: 5px 6px;\n  display: flex;\n  flex-direction: column;\n  gap: 6px;\n  font-size: 11px;\n  line-height: 1.4;\n  border-radius: 3px;\n  border: 1px solid var(--pq-bi-border);\n  background: var(--pq-bi-surface);\n  color: var(--pq-bi-text);\n  min-width: 0;\n}\n\n.pq-bag-head {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 6px;\n  font-size: 11.5px;\n  padding-bottom: 4px;\n  border-bottom: 1px solid var(--pq-bi-border-soft);\n}\n\n.pq-bag-head-r {\n  display: flex;\n  align-items: center;\n  gap: 5px;\n}\n\n.pq-bag-id {\n  font-size: 10px;\n  color: var(--pq-bi-dim);\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-bag-muted {\n  color: var(--pq-bi-dim);\n  font-size: 11px;\n}\n\n.pq-bag-sec {\n  display: flex;\n  flex-direction: column;\n  gap: 5px;\n  min-width: 0;\n}\n\n.pq-bag-sec + .pq-bag-sec {\n  padding-top: 6px;\n  border-top: 1px dashed var(--pq-bi-border-soft);\n}\n\n.pq-bag-lbl {\n  font-weight: 700;\n  white-space: nowrap;\n  color: var(--pq-bi-dim);\n}\n\n.pq-bag-town-row,\n.pq-bag-role-row,\n.pq-bag-prio-row,\n.pq-bag-sup-head,\n.pq-bag-qty-row,\n.pq-bag-opt-row,\n.pq-bag-actions {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 4px 5px;\n  min-width: 0;\n}\n\n.pq-bag-pills {\n  display: inline-flex;\n  flex-wrap: wrap;\n  gap: 4px;\n}\n\n.pq-bag-pill,\n.pq-bag-preset,\n.pq-bag-step-btn {\n  padding: 2px 7px !important;\n  min-height: 22px;\n  font-family: inherit;\n  font-size: 11.5px !important;\n  font-weight: 600;\n  line-height: 1.25 !important;\n  border-radius: 3px !important;\n  border: 1px solid var(--pq-bi-border) !important;\n  background: var(--pq-bi-surface-2) !important;\n  color: var(--pq-bi-text) !important;\n  cursor: pointer;\n}\n\n@media (hover: hover) and (pointer: fine) and (min-width: 781px) {\n  .pq-bag-pill:hover:not(:disabled),\n  .pq-bag-preset:hover:not(:disabled),\n  .pq-bag-step-btn:hover:not(:disabled) {\n    border-color: var(--pq-bi-accent-border) !important;\n    background: var(--pq-bi-hover) !important;\n    color: var(--pq-bi-accent) !important;\n  }\n}\n\n.pq-bag-pill.is-active,\n.pq-bag-preset.is-active {\n  background: var(--pq-bi-accent-bg) !important;\n  border-color: var(--pq-bi-accent-border) !important;\n  color: var(--pq-bi-accent) !important;\n  font-weight: 700;\n}\n\n.pq-bag-pill.is-danger-on {\n  background: var(--pq-bi-danger-bg) !important;\n  border-color: var(--pq-bi-danger-border) !important;\n  color: var(--pq-bi-danger) !important;\n  font-weight: 700;\n}\n\n.pq-bag-pill:disabled,\n.pq-bag-preset:disabled,\n.pq-bag-step-btn:disabled {\n  opacity: 0.45;\n  cursor: not-allowed;\n}\n\n.pq-bag-rank-sel {\n  font-size: 11px !important;\n  padding: 2px 5px !important;\n  min-width: 82px;\n}\n\n.pq-bag-queue {\n  font-size: 10.5px;\n  line-height: 1.45;\n  padding: 3px 6px;\n  border-radius: 3px;\n  background: var(--pq-bi-inset);\n  color: var(--pq-bi-dim);\n  word-break: break-word;\n}\n\n.pq-bag-q-item.is-self {\n  font-weight: 800;\n  color: var(--pq-bi-accent);\n}\n\n.pq-bag-checks {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 5px 10px;\n}\n\n.pq-bag-check {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  cursor: pointer;\n  user-select: none;\n  color: var(--pq-bi-text);\n}\n\n.pq-bag-check.is-disabled {\n  opacity: 0.55;\n  cursor: not-allowed;\n}\n\n.pq-bag-check input[type=\"checkbox\"] {\n  margin: 0;\n}\n\n.pq-bag-inline-num {\n  display: inline-flex;\n  align-items: center;\n  gap: 3px;\n}\n\n.pq-bag-num {\n  width: 60px !important;\n  padding: 2px 5px !important;\n  font-size: 11px !important;\n  text-align: right;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-bag-num-sm {\n  width: 46px !important;\n  padding: 2px 4px !important;\n  font-size: 11px !important;\n  text-align: right;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-bag-extras {\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n  padding-top: 2px;\n}\n\n.pq-bag-warn {\n  font-size: 10.5px;\n  font-weight: 600;\n  padding: 4px 6px;\n  border-radius: 3px;\n  background: var(--pq-bi-warn-bg);\n  border: 1px solid var(--pq-bi-warn-border);\n  color: var(--pq-bi-warn);\n}\n\n.pq-bag-save-btn {\n  padding: 3px 10px !important;\n  font-size: 11px !important;\n  font-weight: 700;\n  border-radius: 3px !important;\n}\n\n.pq-bag-save-btn.is-dirty {\n  background: linear-gradient(180deg, #2563eb, #1d4ed8) !important;\n  border-color: #1d4ed8 !important;\n  color: #ffffff !important;\n}\n\n.pq-bag-clear-btn {\n  opacity: 0.88;\n}\n\n.pq-bag-notice {\n  font-size: 10.5px;\n  font-weight: 600;\n  padding: 4px 6px;\n  border-radius: 3px;\n}\n\n.pq-bag-notice.is-ok {\n  background: var(--pq-bi-ok-bg);\n  border: 1px solid var(--pq-bi-ok-border);\n  color: var(--pq-bi-ok);\n}\n\n.pq-bag-notice.is-error {\n  background: var(--pq-bi-danger-bg);\n  border: 1px solid var(--pq-bi-danger-border);\n  color: var(--pq-bi-danger);\n}\n\n.pq-bag-notice.is-busy {\n  background: var(--pq-bi-accent-bg);\n  border: 1px solid var(--pq-bi-accent-border);\n  color: var(--pq-bi-accent);\n}\n\n@media (max-width: 260px) {\n  .pq-bi-specs {\n    grid-template-columns: minmax(0, 1fr);\n  }\n}\n\n/* 手機／短螢幕最佳化：縮小插圖與內距，讓操作按鈕與快速補給設定不必狂捲 */\n@media (max-height: 620px), (max-width: 680px) {\n  .pq-bi-hero,\n  .pq-bag-cfg-box {\n    padding: 5px 6px;\n    gap: 4px;\n  }\n  .pq-bi-art-img {\n    max-height: min(110px, 22dvh);\n  }\n  .pq-bi-art-btn.is-zoomed .pq-bi-art-img {\n    max-height: 46dvh;\n  }\n}\n\n/* 從背包「進階設定」跳轉至道具設定時的高亮動畫 */\n@keyframes pq-bag-focus-flash {\n  0% {\n    box-shadow: 0 0 0 2px #3b82f6, 0 0 14px rgba(59, 130, 246, 0.55);\n    background-color: rgba(59, 130, 246, 0.24);\n  }\n  70% {\n    box-shadow: 0 0 0 2px rgba(59, 130, 246, 0.7), 0 0 8px rgba(59, 130, 246, 0.25);\n    background-color: rgba(59, 130, 246, 0.14);\n  }\n  100% {\n    box-shadow: 0 0 0 0 transparent;\n  }\n}\n\n.pq-bag-focus-hit {\n  border-radius: 3px;\n  animation: pq-bag-focus-flash 2.5s ease-out;\n}\n\n/* Both inventory layouts have this search field directly in the toolbar. */\ndiv:has(> div > input[aria-label=\"搜尋物品\"]) {\n  --inv-bg: var(--face, #fff);\n  --inv-bar: var(--face-2, #f4f6fb);\n  --inv-line: var(--edge-mid, #b4c0da);\n  --inv-accent: var(--select, #397abb);\n  --inv-active: color-mix(in srgb, var(--inv-accent) 16%, var(--inv-bg));\n  min-width: 0;\n  gap: 3px;\n  font-size: 12px;\n\n  & > div > div:has(> [role=\"tablist\"]) {\n    background: transparent;\n    padding: 0;\n    border: 0;\n  }\n  & > div.px-2:empty { display: none; }\n  & > div.px-2 { padding-inline: 0; }\n  & > [aria-label=\"多選販售\"] {\n    margin: 0;\n    padding: 2px;\n    border-radius: 4px;\n    gap: 3px;\n  }\n  & > [role=\"tablist\"], & > div > div > [role=\"tablist\"] {\n    display: flex;\n    flex-wrap: nowrap;\n    overflow-x: auto;\n    scrollbar-width: thin;\n    gap: 3px;\n    padding: 2px;\n    background: var(--inv-bar);\n    border: 1px solid var(--inv-line);\n    border-radius: 5px;\n\n    & > button {\n      flex: 1 0 auto;\n      white-space: nowrap;\n      padding: 2px 6px;\n      border: 1px solid transparent;\n      border-radius: 3px;\n      background: transparent;\n      box-shadow: none;\n      color: var(--text);\n      font-size: 12px;\n    }\n    & > button:is([aria-selected=\"true\"],[aria-pressed=\"true\"]) {\n      background: var(--inv-active);\n      border-color: var(--inv-accent);\n      font-weight: 700;\n    }\n  }\n\n  & > div:has(> input[aria-label=\"搜尋物品\"]) {\n    display: flex;\n    flex-wrap: wrap;\n    align-items: center;\n    gap: 3px;\n    padding: 2px;\n    background: var(--inv-bar);\n    border: 1px solid var(--inv-line);\n    border-radius: 4px;\n    & > input { flex: 1 1 124px; min-width: 80px; }\n    & > label { margin-inline-end: auto; }\n    & :is(input.xp-input,select.xp-input,button.xp-btn) {\n      min-height: 24px;\n      padding: 2px 5px;\n      border-radius: 3px;\n      font-size: 12px;\n      box-shadow: none;\n    }\n    & button[aria-pressed=\"true\"] {\n      background: var(--inv-active);\n      border-color: var(--inv-accent);\n      color: var(--text);\n    }\n  }\n\n  & > .xp-sunken:has(> table.xp-table),\n  & :is([role=\"listbox\"],[role=\"group\"])[aria-label=\"道具\"],\n  & [role=\"region\"][aria-label=\"道具詳情\"] {\n    min-width: 0;\n    padding: 2px;\n    background: var(--inv-bar);\n    border: 1px solid var(--inv-line);\n    border-radius: 4px;\n    box-shadow: none;\n    scrollbar-width: thin;\n    scrollbar-gutter: stable;\n    overflow: auto;\n    font-variant-numeric: tabular-nums;\n  }\n\n  /* Classic inventory. Count backwards to accommodate the optional checkbox. */\n  & > .xp-sunken:has(> table.xp-table) { container-type: inline-size; }\n  & > .xp-sunken > table.xp-table {\n    display: block;\n    width: 100%;\n    font-size: 12px;\n    & thead, & tbody { display: grid; gap: 1px; }\n    & thead {\n      position: sticky;\n      top: -4px;\n      z-index: 1;\n      background: var(--inv-bar);\n      color: var(--text-dim);\n    }\n    & tr {\n      display: grid;\n      grid-template-columns: minmax(0,1fr) 44px 54px 54px 64px;\n      align-items: center;\n      padding: 1px 4px;\n      border: 1px solid transparent;\n    }\n    & tr:has(> :nth-child(7)) {\n      grid-template-columns: 22px minmax(0,1fr) 44px 54px 54px 64px;\n    }\n    & :is(td,th) {\n      width: auto;\n      min-width: 0;\n      padding: 0 2px;\n      background: transparent;\n      color: inherit;\n      border: 0;\n      box-shadow: none;\n      text-align: center;\n      line-height: 1.4;\n      font-size: 11px;\n      white-space: normal;\n      overflow-wrap: anywhere;\n    }\n    & :is(td,th):nth-last-child(6) { text-align: left; font-size: 12px; }\n    & td:nth-last-child(6) {\n      display: flex;\n      align-items: center;\n      gap: 3px;\n      & > :not(button) { flex: none; }\n      & > img { width: 22px; height: 22px; object-fit: contain; }\n      & > button { min-width: 0; text-align: left; white-space: normal; }\n    }\n    & :is(td,th):nth-last-child(3) { text-align: right; font-size: 12px; }\n    & td:nth-last-child(3)::before { content: \"×\"; }\n    & :is(td,th):nth-last-child(2) { display: none; }\n    & td:last-child { color: var(--text-dim); }\n    & td[colspan] { grid-column: 1/-1; padding: 18px; }\n    @container (max-width: 480px) {\n      & tr { grid-template-columns: minmax(0,1fr) 38px 44px 48px; padding-inline: 2px; }\n      & tr:has(> :nth-child(7)) { grid-template-columns: 20px minmax(0,1fr) 38px 44px 48px; }\n      & :is(tr[aria-selected] td,th):last-child { display: none; }\n    }\n  }\n\n  /* UI2 keeps the item pane and detail pane independently scrollable. */\n  & div.grid:has(> [aria-label=\"道具\"] + [aria-label=\"道具詳情\"]) {\n    align-items: start;\n    gap: 3px;\n    @container (min-width: 560px) {\n      grid-template-columns: minmax(0, 1.25fr) minmax(260px, 1fr);\n    }\n    @container (max-width: 559px) {\n      grid-template-columns: minmax(0, 1fr);\n    }\n  }\n  & [aria-label=\"道具\"]:is([role=\"listbox\"],[role=\"group\"]) {\n    max-height: 56dvh;\n    gap: 2px;\n    @container (max-width: 559px) { max-height: 43dvh; }\n  }\n  & [role=\"region\"][aria-label=\"道具詳情\"] {\n    background: var(--inv-bg);\n    padding: 5px;\n    @container (min-width: 560px) { max-height: 56dvh; }\n  }\n  & [role=\"listbox\"][aria-label=\"道具\"] {\n    & > [role=\"option\"] + [role=\"option\"] { margin-top: 1px; }\n    & .truncate { white-space: normal; overflow-wrap: anywhere; }\n    & .tabular-nums:last-child { display: none; }\n    & .tabular-nums:nth-last-child(2) { margin-left: auto; font-size: 12px; }\n  }\n  & [role=\"group\"][aria-label=\"道具\"] {\n    grid-template-columns: repeat(auto-fill,minmax(min(100%,86px),1fr)) !important;\n    & > [aria-hidden=\"true\"] { display: none; }\n    & > button {\n      padding: 2px;\n      & .ui2-cell-labeled {\n        display: flex;\n        width: 100%;\n        flex-direction: column;\n        align-items: center;\n        justify-content: center;\n        gap: 1px;\n        padding: 0;\n        & > img { max-width: 24px; max-height: 24px; }\n      }\n      &:has(.absolute.right-0.bottom-0, .ui2-cell-dot) .ui2-cell-labeled {\n        padding-bottom: 15px;\n      }\n      & .ui2-cell-label {\n        display: block;\n        font-size: 12px;\n        line-height: 1.35;\n        white-space: normal;\n        overflow-wrap: anywhere;\n        max-height: none;\n        color: var(--text);\n      }\n      & .absolute.right-0.bottom-0 {\n        background: transparent;\n        right: 4px;\n        bottom: 2px;\n        font-size: 11px;\n        &::before { content: \"×\"; }\n      }\n    }\n  }\n\n  & > .xp-sunken > table.xp-table tr[aria-selected],\n  & [aria-label=\"道具\"] > :is([role=\"option\"],button) {\n    min-height: 28px;\n    cursor: pointer;\n    background: var(--inv-bg);\n    color: var(--text);\n    border: 1px solid color-mix(in srgb, var(--inv-line) 65%, transparent);\n    border-radius: 4px;\n    &[aria-selected=\"true\"], &:has(input:checked, .ui2-row-check.on, .ui2-cell-check.on) {\n      background: var(--inv-active);\n      border-color: var(--inv-accent);\n      box-shadow: inset 3px 0 var(--inv-accent);\n    }\n    @media (hover:hover) and (pointer:fine) and (min-width:781px) {\n      &:hover { border-color: var(--inv-accent); }\n    }\n  }\n  & [role=\"listbox\"][aria-label=\"道具\"] > [role=\"option\"] { padding: 1px 5px; }\n}";
      (document.head || document.documentElement).appendChild(style);
    }

    const IDB_CACHE_NAME = "pq-tm-bag-item-cache";
    const IDB_CACHE_STORE = "kv";
    const IDB_CACHE_KEY = "catalogs_v12";
    const CATALOG_SCHEMA_VERSION = 12;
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
          memoryCache.catalogs?.itemSupplyMeta &&
          Object.keys(memoryCache.catalogs.itemSupplyMeta).length > 0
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
          itemSupplyMeta: built.itemSupplyMeta,
          itemLabels: built.itemLabels,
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
      // [Module 1/3] catalog-cache.js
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
    return { items, monsters, maps, jobs, skills, shops, homunculi, pets, produce, arrows, refine, refineServices };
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
    const indexMatch = typeof indexHtml === "string"
      ? indexHtml.match(/\/assets\/(index-[A-Za-z0-9_-]+\.js)/)
      : null;
    const indexFile = indexMatch ? indexMatch[1] : "";
    const packMatch = typeof indexSrc === "string"
      ? indexSrc.match(/pack-[A-Za-z0-9_-]+\.js/)
      : null;
    const petMatch = typeof indexSrc === "string"
      ? indexSrc.match(/pet-[A-Za-z0-9_-]+\.js/)
      : null;
    const gameplayMatch = typeof indexSrc === "string"
      ? indexSrc.match(/gameplay-[A-Za-z0-9_-]+\.js/)
      : null;
    return {
      indexFile,
      packFile: packMatch ? packMatch[0] : "",
      petFile: petMatch ? petMatch[0] : "",
      gameplayFile: gameplayMatch ? gameplayMatch[0] : "",
    };
  }

  /**
   * Mirrors playpq.com's exact resource-pack name unlocking logic.
   * When `unlockedPaths` has no matching asset, names resolve to `#XXXXXXX` hash codes.
   */
  function createNameResolver(pack, unlockedPaths) {
    const has = path => Boolean(unlockedPaths && typeof unlockedPaths.has === "function" && unlockedPaths.has(path));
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
    const hideStatuses = skillMask.size > 0;
    const hideJobs = !has("avatar/manifest.json");
    const hideHomuns = hideStatuses || monsterMask.size > 0;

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


      // [Module 2/3] quick-config-model.js
(function (root) {
  const NUMERIC_PROFILE_RE = /^(0[1-9]|10)$/;

  const SYNC_SECTIONS = [
    { id: "basic.combat", label: "攻擊方式／狂怒", keys: ["combat", "autoBerserk"] },
    { id: "basic.party", label: "組隊協助與輔助", keys: ["partyAssist", "partyAssistSkipEscape", "partyAssistNames", "partySupport"] },
    { id: "basic.stop", label: "復掛／停止條件", keys: ["autoResumeAfterDeath", "deathLimit", "stopOnOverweight", "stopOnNoIncome", "stopAtLv"] },
    { id: "map.lock", label: "固定掛機地圖", keys: ["lockMap"] },
    { id: "map.rotation", label: "地圖輪替", keys: ["mapRotation"] },
    { id: "map.monsters", label: "選怪／怪控／覆寫", keys: ["targets", "monsterRules", "lureCount", "mapOverrides"] },
    { id: "recovery.potions", label: "藥水與解異常", keys: ["hpPotion", "spPotion", "buffPotion", "cureItems"] },
    { id: "recovery.sit", label: "坐下與回復順序", keys: ["sit", "recovery"] },
    { id: "escape", label: "逃生與安全防護", keys: ["escape", "siegeThreshold", "autoReturnAfterWing"] },
    { id: "items.sell", label: "回城賣出清單", keys: ["autoSell"] },
    { id: "items.storage", label: "自動存倉與保留量", keys: ["autoStorage"] },
    { id: "items.supply", label: "補貨／即買／箭筒", keys: ["townBuy", "restock", "autoBuy"] },
    { id: "items.loot", label: "撿取／過濾／必撿", keys: ["autoLoot", "lootFilter", "lootRule", "lootPriority", "rarePickup"] },
    { id: "items.discard", label: "丟棄清單", keys: ["autoDiscard"] },
    { id: "items.misc", label: "負重／修裝／鑑定", keys: ["supplyWeightPercent", "autoRepair", "autoIdentify"] },
    { id: "skills", label: "掛機與切磋技能", keys: ["skills", "duel"] },
    { id: "equip", label: "依怪物換裝規則", keys: ["equipRules"] },
    { id: "homun_pet", label: "生命體與寵物", keys: ["homun", "pet"] },
    { id: "stats", label: "六圍自動配點", keys: ["statsAddAuto"] },
    { id: "macros", label: "巨集與自動切配置", keys: ["macros", "profileSwitch"] },
  ];

  const CLEAR_SECTIONS = [
    { id: "map.lock", tab: "map", label: "固定掛機地圖", keys: ["lockMap"] },
    { id: "map.rotation", tab: "map", label: "地圖輪替", keys: ["mapRotation"] },
    { id: "map.targets", tab: "map", label: "選怪／白黑名單", keys: ["targets", "lureCount"] },
    { id: "map.monsterRules", tab: "map", label: "全域怪物控制", keys: ["monsterRules"] },
    { id: "map.overrides", tab: "map", label: "單一地圖覆寫", keys: ["mapOverrides"] },
    { id: "recovery.potions", tab: "recovery", label: "藥水與解異常", keys: ["hpPotion", "spPotion", "buffPotion", "cureItems"] },
    { id: "recovery.sit", tab: "recovery", label: "坐下與回復順序", keys: ["sit", "recovery"] },
    { id: "escape", tab: "recovery", label: "逃生與安全防護", keys: ["escape", "siegeThreshold", "autoReturnAfterWing"] },
    { id: "basic.stop", tab: "recovery", label: "復掛／停止條件", keys: ["autoResumeAfterDeath", "deathLimit", "stopOnOverweight", "stopOnNoIncome", "stopAtLv"] },
    { id: "items.loot", tab: "items", label: "撿取／過濾／必撿", keys: ["autoLoot", "lootFilter", "lootRule", "lootPriority", "rarePickup"] },
    { id: "items.discard", tab: "items", label: "丟棄清單", keys: ["autoDiscard"] },
    { id: "items.sell", tab: "items", label: "回城賣出清單", keys: ["autoSell"] },
    { id: "items.storage", tab: "items", label: "自動存倉與保留", keys: ["autoStorage"] },
    { id: "items.supply", tab: "items", label: "補貨／即買／箭筒", keys: ["townBuy", "restock", "autoBuy"] },
    { id: "items.misc", tab: "items", label: "負重／修裝／鑑定", keys: ["supplyWeightPercent", "autoRepair", "autoIdentify"] },
    { id: "skills", tab: "skills", label: "掛機與切磋技能", keys: ["skills", "duel"] },
    { id: "equip", tab: "skills", label: "依怪物換裝規則", keys: ["equipRules"] },
    { id: "basic.combat", tab: "party", label: "攻擊方式／狂怒", keys: ["combat", "autoBerserk"] },
    { id: "basic.party", tab: "party", label: "組隊協助與輔助", keys: ["partyAssist", "partyAssistSkipEscape", "partyAssistNames", "partySupport"] },
    { id: "homun_pet", tab: "party", label: "生命體與寵物", keys: ["homun", "pet"] },
    { id: "stats", tab: "party", label: "六圍自動配點", keys: ["statsAddAuto"] },
    { id: "macros", tab: "macros", label: "巨集與自動切配置", keys: ["macros", "profileSwitch"] },
  ];

  const CLEAR_SECTION_ALIASES = {
    "map.monsters": ["map.targets", "map.monsterRules", "map.overrides"],
    monsters: ["map.targets", "map.monsterRules", "map.overrides"],
    basic: ["basic.combat", "basic.party", "basic.stop"],
    map: ["map.lock", "map.rotation"],
    recovery: ["recovery.potions", "recovery.sit"],
    items: ["items.sell", "items.storage", "items.supply", "items.loot", "items.discard", "items.misc"],
  };

  // Legacy coarse group aliases for backward compatibility
  const LEGACY_SECTION_ALIASES = {
    basic: ["basic.combat", "basic.party", "basic.stop"],
    map: ["map.lock", "map.rotation"],
    monsters: ["map.monsters"],
    recovery: ["recovery.potions", "recovery.sit"],
    items: ["items.sell", "items.storage", "items.supply", "items.loot", "items.discard", "items.misc"],
  };

  const TAB_SECTION_MAP = {
    map: { label: "地圖與怪控", sections: ["map.lock", "map.rotation", "map.monsters"] },
    recovery: { label: "喝水與逃生", sections: ["recovery.potions", "recovery.sit", "escape", "basic.stop"] },
    items: { label: "補給與撿取", sections: ["items.loot", "items.discard", "items.sell", "items.storage", "items.supply", "items.misc"] },
    skills: { label: "技能與換裝", sections: ["skills", "equip"] },
    party: { label: "組隊・寵・點", sections: ["basic.combat", "basic.party", "homun_pet", "stats"] },
    macros: { label: "巨集與配置", sections: ["macros"] },
  };

  const SHARED_EXCLUDE_SECTIONS = new Set(["skills", "equip", "stats", "homun_pet"]);

  const SYNC_PRESETS = [
    {
      id: "current_tab",
      label: "目前正在看的頁籤",
      desc: "直接同步你現在打開的這個分頁的全部設定",
      sections: null,
    },
    {
      id: "loot_cleanup",
      label: "掉落與清包",
      desc: "撿取／必撿、丟棄清單、回城賣出、自動存倉",
      sections: ["items.loot", "items.discard", "items.sell", "items.storage"],
    },
    {
      id: "route_monsters",
      label: "地圖路線與怪控",
      desc: "掛機地圖、地圖輪替、選怪、怪控與單圖覆寫",
      sections: ["map.lock", "map.rotation", "map.monsters"],
    },
    {
      id: "survival",
      label: "喝水與保命",
      desc: "HP/SP/輔助藥水、解異常、坐下、逃生與復掛停止",
      sections: ["recovery.potions", "recovery.sit", "escape", "basic.stop"],
    },
    {
      id: "shared_all",
      label: "全部共用設定",
      desc: "同步除技能、換裝、六圍配點、寵物生命體以外的所有設定",
      sections: SYNC_SECTIONS.map((s) => s.id).filter((id) => !SHARED_EXCLUDE_SECTIONS.has(id)),
    },
  ];

  function getSyncPresetSections(presetId, tabId = "map") {
    if (presetId === "current_tab") {
      return [...(TAB_SECTION_MAP[tabId]?.sections || TAB_SECTION_MAP.map.sections)];
    }
    const found = SYNC_PRESETS.find((p) => p.id === presetId);
    return found && Array.isArray(found.sections) ? [...found.sections] : [];
  }

  const KEY_TO_SECTION = Object.fromEntries(
    SYNC_SECTIONS.flatMap((sec) => sec.keys.map((k) => [k, sec.id]))
  );

  const DEEP_MERGE_OBJECTS = new Set([
    "hpPotion",
    "spPotion",
    "buffPotion",
    "sit",
    "recovery",
    "escape",
    "autoStorage",
    "autoBuy",
    "combat",
    "targets",
    "mapRotation",
    "stopAtLv",
    "lootFilter",
    "lootPriority",
    "homun",
    "pet",
    "statsAddAuto",
    "duel",
  ]);

  const QUIVER_ARROWS = [
    { id: 1750 },
    { id: 1770 },
    { id: 1753 },
    { id: 1765 },
    { id: 1752 },
    { id: 1751 },
    { id: 1755 },
    { id: 1756 },
    { id: 1754 },
    { id: 1767 },
    { id: 1757 },
    { id: 1762 },
    { id: 1772 },
  ];

  const QUIVER_TO_ARROW = {
    12004: 1750,
    12005: 1770,
    12006: 1753,
    12007: 1765,
    12008: 1752,
    12009: 1751,
    12010: 1755,
    12011: 1756,
    12012: 1754,
    12013: 1767,
    12014: 1757,
    12015: 1762,
    12183: 1772,
  };

  const ARROW_TO_QUIVER = Object.fromEntries(
    Object.entries(QUIVER_TO_ARROW).map(([q, a]) => [Number(a), Number(q)])
  );

  function hasArrowQuiver(itemId) {
    return Boolean(ARROW_TO_QUIVER[Number(itemId)]);
  }

  // Runtime-populated world stage & region definitions (parsed dynamically from playpq.com gameplay bundle)
  const DEFAULT_WORLD_STAGE = 8;

  function hashMaskRegion(rawName) {
    const str = `region/${String(rawName)}`;
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 16777619);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return "#" + ((h ^ (h >>> 16)) >>> 0).toString(36).toUpperCase().padStart(7, "0");
  }

  let runtimeWorldMeta = {
    stages: [],
    regionRules: [],
    defaultSwitches: null,
  };

  function compileWorldMeta(meta) {
    if (!meta || typeof meta !== "object") {
      return { stages: [], regionRules: [], defaultSwitches: null };
    }
    const stages = [];
    for (const s of (Array.isArray(meta.stages) ? meta.stages : [])) {
      if (!s || !Number.isInteger(Number(s.stage))) continue;
      let maps = s.maps instanceof RegExp ? s.maps : null;
      if (!maps && typeof s.mapsPattern === "string" && s.mapsPattern) {
        try { maps = new RegExp(s.mapsPattern, s.mapsFlags || ""); } catch {}
      }
      if (!maps) continue;
      stages.push({
        stage: Number(s.stage),
        ep: String(s.ep || ""),
        title: String(s.title || ""),
        maps,
      });
    }
    stages.sort((a, b) => a.stage - b.stage);
    const regionRules = [];
    for (const r of (Array.isArray(meta.regionRules) ? meta.regionRules : [])) {
      if (!Array.isArray(r) || r.length < 2) continue;
      let re = r[1] instanceof RegExp ? r[1] : null;
      if (!re && typeof r[1] === "string" && r[1]) {
        try { re = new RegExp(r[1]); } catch {}
      }
      if (!re) continue;
      const disp = String(r[0] || "");
      const hashed = typeof r[2] === "string" && r[2] ? r[2] : hashMaskRegion(disp);
      regionRules.push([disp, re, hashed]);
    }
    return {
      stages,
      regionRules,
      defaultSwitches: meta.defaultSwitches && typeof meta.defaultSwitches === "object"
        ? meta.defaultSwitches
        : null,
    };
  }

  function setWorldMeta(meta) {
    runtimeWorldMeta = compileWorldMeta(meta);
    return runtimeWorldMeta;
  }

  function getWorldMeta() {
    return runtimeWorldMeta;
  }

  function getMapStage(mapId, meta = null) {
    const src = meta ? compileWorldMeta(meta) : runtimeWorldMeta;
    if (!src.stages.length) return null;
    const id = String(mapId || "");
    const hit = src.stages.find((s) => s.maps.test(id));
    return hit ? hit.stage : src.stages[src.stages.length - 1].stage;
  }

  function getMapRegionEntry(mapId, meta = null) {
    const src = meta ? compileWorldMeta(meta) : runtimeWorldMeta;
    const id = String(mapId || "");
    return src.regionRules.find(([, re]) => re.test(id)) || null;
  }

  function getMapRegion(mapId, meta = null) {
    const hit = getMapRegionEntry(mapId, meta);
    return hit ? hit[0] : "其他";
  }

  function getStageLabel(stage, meta = null) {
    if (stage === null) return "全階段開放";
    const src = meta ? compileWorldMeta(meta) : runtimeWorldMeta;
    const def = src.stages.find((s) => s.stage === Number(stage));
    if (def?.title) return `階段 ${def.stage}（${def.title}）`;
    if (def?.ep) return `階段 ${def.stage}（${def.ep}）`;
    return `階段 ${stage}`;
  }

  function isMapOpenInWorld(mapId, worldSwitches = null, meta = null) {
    if (!mapId) return true;
    const src = meta ? compileWorldMeta(meta) : runtimeWorldMeta;
    const sw = worldSwitches && typeof worldSwitches === "object"
      ? worldSwitches
      : (src.defaultSwitches || { stage: DEFAULT_WORLD_STAGE, mapRegions: {} });
    const regEntry = getMapRegionEntry(mapId, meta);
    if (regEntry) {
      const [disp, , hashed] = regEntry;
      if (sw.mapRegionsHashed && typeof sw.mapRegionsHashed === "object") {
        if (sw.mapRegionsHashed[hashed] === false) return false;
      }
      if (sw.mapRegions && typeof sw.mapRegions === "object") {
        if (sw.mapRegions[disp] === false || sw.mapRegions[hashed] === false) return false;
        for (const [k, v] of Object.entries(sw.mapRegions)) {
          if (v === false && hashMaskRegion(k) === hashed) return false;
        }
      }
    }
    if (sw.stage !== null && sw.stage !== undefined) {
      const stageNum = Number(sw.stage);
      if (Number.isInteger(stageNum) && stageNum >= 1) {
        const mapStage = getMapStage(mapId, meta);
        if (mapStage !== null && mapStage > stageNum) return false;
      }
    }
    return true;
  }

  /**
   * Parses live playpq.com frontend gameplay bundle JS to automatically detect
   * current WORLD_STAGE and mapRegions switches with zero manual updates.
   */
  function parseWorldSwitchesFromBundle(jsText) {
    const src = String(jsText || "");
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
      stage: stage === undefined ? DEFAULT_WORLD_STAGE : stage,
      mapRegions: mapRegions || {},
    };
  }

  const OVERRIDE_PICK_MAX = 50;
  const OVERRIDE_LOOT_MAX = 200;
  const GLOBAL_PICK_MAX = 200;
  const GLOBAL_LOOT_MAX = 500;

  const ITEM_CAT_LABELS = {
    all: "全部分類",
    card: "卡片",
    equipment: "裝備",
    material: "材料",
    consumable: "消耗品",
    ammo: "箭矢",
    etc: "其他",
  };

  const GEMSTONE_ITEMS = [
    { id: 715 },
    { id: 716 },
    { id: 717 },
  ];

  const STAT_KEYS = [
    { id: "str", label: "STR" },
    { id: "agi", label: "AGI" },
    { id: "vit", label: "VIT" },
    { id: "int", label: "INT" },
    { id: "dex", label: "DEX" },
    { id: "luk", label: "LUK" },
  ];

  const ELEMENTS = [
    ["neutral", "無"], ["water", "水"], ["earth", "地"], ["fire", "火"], ["wind", "風"],
    ["poison", "毒"], ["holy", "聖"], ["shadow", "暗"], ["ghost", "念"], ["undead", "不死"],
  ];
  const RACES = [
    ["formless", "無形"], ["undead", "不死"], ["brute", "動物"], ["plant", "植物"], ["insect", "昆蟲"],
    ["fish", "魚貝"], ["demon", "惡魔"], ["demihuman", "人形"], ["angel", "天使"], ["dragon", "龍族"],
  ];
  const SIZES = [["small", "小型"], ["medium", "中型"], ["large", "大型"]];

  const MACRO_STEP_DEFS = [
    { do: "skill", label: "施放技能" },
    { do: "item", label: "使用道具" },
    { do: "equip", label: "換上裝備" },
    { do: "unequip", label: "卸下部位" },
    { do: "wait", label: "等待秒數" },
    { do: "fly", label: "隨機瞬移", itemId: 601 },
    { do: "butterfly", label: "返回城鎮", itemId: 602 },
    { do: "town", label: "回城補給" },
    { do: "map", label: "切換地圖" },
    { do: "profile", label: "切換配置檔" },
    { do: "macro", label: "接著執行巨集" },
    { do: "homunFeed", label: "餵食生命體" },
    { do: "log", label: "寫入紀錄文字" },
    { do: "stop", label: "停止掛機" },
  ];

  // Homunculus skill IDs paired with their species prefix (display names resolved from runtime catalog cache).
  const HOMUN_SKILLS = [
    ["HLIF_HEAL", "HLIF"],
    ["HLIF_AVOID", "HLIF"],
    ["HLIF_CHANGE", "HLIF"],
    ["HAMI_CASTLE", "HAMI"],
    ["HAMI_DEFENCE", "HAMI"],
    ["HAMI_BLOODLUST", "HAMI"],
    ["HFLI_MOON", "HFLI"],
    ["HFLI_FLEET", "HFLI"],
    ["HFLI_SPEED", "HFLI"],
    ["HFLI_SBR44", "HFLI"],
    ["HVAN_CAPRICE", "HVAN"],
    ["HVAN_CHAOTIC", "HVAN"],
    ["HVAN_EXPLOSION", "HVAN"],
  ];

  // Official SUPPORT_SCOPE matching ro-src/src/game/combat/skillEffects.ts
  const SUPPORT_SCOPE = {
    PF_SOULCHANGE: "others",
    SA_DISPELL: "others",
    AS_ENCHANTPOISON: "single",
    HP_ASSUMPTIO: "single",
    SN_WINDWALK: "party",
    AL_HEAL: "single",
    AM_POTIONPITCHER: "single",
    CR_SLIMPITCHER: "party",
    CR_FULLPROTECTION: "single",
    AM_CP_WEAPON: "single",
    AM_CP_SHIELD: "single",
    AM_CP_ARMOR: "single",
    AM_CP_HELM: "single",
    AL_BLESSING: "single",
    AL_INCAGI: "single",
    AL_ANGELUS: "party",
    AL_CURE: "single",
    TF_DETOXIFY: "single",
    PR_STRECOVERY: "others",
    PR_SLOWPOISON: "single",
    PR_IMPOSITIO: "single",
    PR_SUFFRAGIUM: "single",
    PR_ASPERSIO: "single",
    PR_BENEDICTIO: "party",
    SA_VOLCANO: "party",
    SA_DELUGE: "party",
    SA_VIOLENTGALE: "party",
    SA_LANDPROTECTOR: "party",
    SA_FLAMELAUNCHER: "single",
    SA_FROSTWEAPON: "single",
    SA_LIGHTNINGLOADER: "single",
    SA_SEISMICWEAPON: "single",
    PR_SANCTUARY: "party",
    PR_KYRIE: "single",
    MG_SAFETYWALL: "single",
    AL_PNEUMA: "single",
    PR_MAGNIFICAT: "party",
    PR_GLORIA: "party",
    ALL_RESURRECTION: "others",
    BS_ADRENALINE: "party",
    BS_WEAPONPERFECT: "party",
    BS_OVERTHRUST: "party",
    CR_PROVIDENCE: "others",
    CR_DEVOTION: "others",
    CG_MARIONETTE: "others",
    PF_FOGWALL: "party",
  };

  const HEAL_TOO = {
    AL_BLESSING: "解詛咒、石化",
    SA_DISPELL: "對隊友解異常（最後手段）",
    MO_ABSORBSPIRITS: "自己的氣彈換 SP",
  };

  const AILMENT_LABELS = {
    deadlyPoison: "致命毒", poison: "中毒", stun: "暈眩", sleep: "睡眠", silence: "沉默",
    blind: "黑暗", curse: "詛咒", stoneWait: "石化中", stone: "石化", freeze: "冰凍",
    provoke: "挑釁", spiderweb: "易燃之網", decagi: "緩速術", aeterna: "天使之怒",
    slowcast: "減緩詠唱", quagmire: "泥沼地", bleeding: "出血", criticalWound: "致命傷口",
    stop: "無法移動", confusion: "混亂", changeUndead: "不死屬性",
    stripWeapon: "武器被卸除", stripShield: "盾牌被卸除", stripArmor: "鎧甲被卸除",
    stripHelm: "頭盔被卸除", landProtector: "地元素領域", closeConfine: "緊閉牢籠",
  };

  const MOB_STATUS_LABELS = {
    tigerRoot: "伏虎束縛", jointBeat: "關節破壞", stun: "暈眩", freeze: "冰凍",
    stoneWait: "石化中", stone: "石化", deadlyPoison: "致命毒", poison: "中毒",
    blind: "黑暗", decagi: "緩速", provoke: "挑釁", crucis: "天使之光",
    agiup: "加速", autoguard: "自動防禦", endure: "霸體", adrenaline: "速度激發",
    incagi: "加速術", defender: "光之盾", hiding: "隱匿", cloaking: "偽裝",
    assumptio: "聖母之祈福", reflectShield: "反射盾", safetywall: "暗之障壁",
    pneuma: "光之障壁", quagmire: "泥沼地", sleep: "睡眠", silence: "沉默",
    aeterna: "天使之怒", curse: "詛咒", bleeding: "出血", mindBreaker: "精神撼動",
    spiderweb: "易燃之網", fogwall: "薄霧牆", blessing: "天使之賜福",
    criticalWound: "致命傷口", stripWeapon: "卸除武器", stripShield: "卸除盾牌",
    stripArmor: "卸除鎧甲", stripHelm: "卸除頭盔",
  };

  // Job family IDs paired with optional transcendent counterpart (labels resolved from runtime jobLabels).
  const JOB_FAMILY_DEFS = [
    ["swordman", null], ["knight", "lord_knight"], ["crusader", "paladin"],
    ["mage", null], ["wizard", "high_wizard"], ["sage", "professor"],
    ["archer", null], ["hunter", "sniper"], ["bard", "clown"], ["dancer", "gypsy"],
    ["acolyte", null], ["priest", "high_priest"], ["monk", "champion"],
    ["merchant", null], ["blacksmith", "whitesmith"], ["alchemist", "creator"],
    ["thief", null], ["assassin", "assassin_cross"], ["rogue", "stalker"],
  ];

  function formatJobFamilyLabel(jobId, jobLabels = null) {
    const id = String(jobId || "");
    const labels = jobLabels && typeof jobLabels === "object"
      ? jobLabels
      : (root.AccountVault?.getJobLabels?.() || {});
    const def = JOB_FAMILY_DEFS.find(([base]) => base === id);
    const baseName = labels[id] || "";
    if (!def) return baseName || id;
    const [, transId] = def;
    if (!transId) return baseName ? `${baseName}系` : id;
    const transName = labels[transId] || "";
    if (baseName && transName && baseName !== transName) return `${baseName}／${transName}`;
    return baseName || transName || id;
  }

  function getJobFamilyOptions(jobLabels = null) {
    return JOB_FAMILY_DEFS.map(([id]) => [id, formatJobFamilyLabel(id, jobLabels)]);
  }

  const JOB_FAMILY_OPTIONS = JOB_FAMILY_DEFS.map(([id]) => [id, id]);

  // Official add-on-demand condition blocks matching ConditionBlocks.tsx
  const COND_BLOCK_DEFS = [
    // 自己
    { key: "hpAbove", label: "自己 HP ≥ %", group: "自己", type: "num", min: 0, max: 100, defaultVal: 50, unit: "%" },
    { key: "hpBelow", label: "自己 HP < %", group: "自己", type: "num", min: 0, max: 100, defaultVal: 50, unit: "%" },
    { key: "spAbove", label: "自己 SP ≥ %", group: "自己", type: "num", min: 0, max: 100, defaultVal: 30, unit: "%" },
    { key: "spBelow", label: "自己 SP < %", group: "自己", type: "num", min: 0, max: 100, defaultVal: 50, unit: "%" },
    { key: "selfHas", label: "自己有這些狀態", group: "自己", type: "statusList", defaultVal: [] },
    { key: "selfLacks", label: "自己沒有這些狀態", group: "自己", type: "statusList", defaultVal: [] },
    { key: "spheresAtLeast", label: "氣彈 ≥ 顆", group: "自己", type: "num", min: 0, max: 5, defaultVal: 5, unit: "顆" },
    { key: "spheresBelow", label: "氣彈 < 顆", group: "自己", type: "num", min: 0, max: 5, defaultVal: 5, unit: "顆" },
    { key: "performingSec", label: "演奏已超過", group: "自己", type: "num", min: 1, max: 300, defaultVal: 25, unit: "秒" },
    { key: "afterSkill", label: "上一招是", group: "自己", type: "skillList", defaultVal: [] },
    { key: "engaged", label: "交戰狀態", group: "自己", type: "bool", trueLabel: "交戰中", falseLabel: "非交戰", defaultVal: true },
    { key: "minIntervalSec", label: "兩次至少間隔", group: "自己", type: "num", min: 1, max: 3600, defaultVal: 5, unit: "秒" },
    { key: "refreshBeforeSec", label: "Buff 提前刷新", group: "自己", type: "num", min: 0, max: 600, defaultVal: 10, unit: "秒" },
    { key: "weightAbove", label: "負重 ≥ %", group: "自己", type: "num", min: 0, max: 100, defaultVal: 50, unit: "%" },
    { key: "weightBelow", label: "負重 < %", group: "自己", type: "num", min: 0, max: 100, defaultVal: 50, unit: "%" },
    { key: "inTown", label: "城鎮狀態", group: "自己", type: "bool", trueLabel: "在城鎮", falseLabel: "不在城鎮", defaultVal: false },
    { key: "maps", label: "只在這些地圖", group: "自己", type: "mapList", defaultVal: [] },
    // 隊友
    { key: "allyHas", label: "隊友身上有狀態", group: "隊友", type: "statusList", defaultVal: [] },
    { key: "allyLacks", label: "隊友身上都沒有", group: "隊友", type: "statusList", defaultVal: [] },
    { key: "allyAnyLacks", label: "有隊友身上沒有", group: "隊友", type: "statusList", defaultVal: [] },
    { key: "allyHpBelow", label: "有隊友 HP < %", group: "隊友", type: "num", min: 1, max: 100, defaultVal: 50, unit: "%" },
    { key: "allyDead", label: "有同圖隊友死亡", group: "隊友", type: "bool", trueLabel: "成立", falseLabel: "不成立", defaultVal: true },
    { key: "allyTargetHpBelow", label: "目標隊友 HP < %", group: "隊友", type: "num", min: 1, max: 100, defaultVal: 60, unit: "%" },
    { key: "allyTargetSpBelow", label: "目標隊友 SP < %", group: "隊友", type: "num", min: 1, max: 100, defaultVal: 30, unit: "%" },
    { key: "allyTargetHas", label: "目標隊友有狀態", group: "隊友", type: "statusList", defaultVal: [] },
    { key: "allyTargetLacks", label: "目標隊友沒有狀態", group: "隊友", type: "statusList", defaultVal: [] },
    { key: "allyTargetJobs", label: "目標隊友是職業", group: "隊友", type: "jobList", defaultVal: [] },
    { key: "allyTargetNotJobs", label: "目標隊友不是職業", group: "隊友", type: "jobList", defaultVal: [] },
    { key: "inParty", label: "隊伍狀態", group: "隊友", type: "bool", trueLabel: "在隊伍中", falseLabel: "不在隊伍", defaultVal: false },
    { key: "partyAtLeast", label: "同圖隊友 ≥ 位", group: "隊友", type: "num", min: 0, max: 12, defaultVal: 1, unit: "位" },
    { key: "partyBelow", label: "同圖隊友 < 位", group: "隊友", type: "num", min: 1, max: 12, defaultVal: 1, unit: "位" },
    { key: "partyAttackersMin", label: "打隊伍的怪 ≥ 隻", group: "隊友", type: "num", min: 0, max: 30, defaultVal: 3, unit: "隻" },
    { key: "partyAttackersMax", label: "打隊伍的怪 ≤ 隻", group: "隊友", type: "num", min: 0, max: 30, defaultVal: 0, unit: "隻" },
    // 正在打的怪
    { key: "targetHpAbove", label: "目標 HP ≥ %", group: "正在打的怪", type: "num", min: 0, max: 100, defaultVal: 50, unit: "%" },
    { key: "targetHpBelow", label: "目標 HP < %", group: "正在打的怪", type: "num", min: 0, max: 100, defaultVal: 30, unit: "%" },
    { key: "targetHas", label: "目標有這些狀態", group: "正在打的怪", type: "mobStatusList", defaultVal: [] },
    { key: "targetLacks", label: "目標沒有這些狀態", group: "正在打的怪", type: "mobStatusList", defaultVal: [] },
    { key: "monsters", label: "指定目標怪物", group: "正在打的怪", type: "monsterList", defaultVal: [] },
    { key: "elements", label: "目標屬性", group: "正在打的怪", type: "enumList", options: ELEMENTS, defaultVal: [] },
    { key: "races", label: "目標種族", group: "正在打的怪", type: "enumList", options: RACES, defaultVal: [] },
    { key: "sizes", label: "目標體型", group: "正在打的怪", type: "enumList", options: SIZES, defaultVal: [] },
    { key: "boss", label: "目標 Boss", group: "正在打的怪", type: "bool", trueLabel: "僅 Boss", falseLabel: "僅非 Boss", defaultVal: false },
    { key: "targetAggro", label: "目標正在打我", group: "正在打的怪", type: "bool", trueLabel: "打我", falseLabel: "沒打我", defaultVal: true },
    { key: "targetOnAlly", label: "目標正在打隊友", group: "正在打的怪", type: "bool", trueLabel: "打隊友", falseLabel: "沒打隊友", defaultVal: true },
    { key: "targetMisses", label: "對目標打空 ≥ 次", group: "正在打的怪", type: "num", min: 1, max: 50, defaultVal: 3, unit: "次" },
    // 周圍
    { key: "minEnemies", label: "身邊打我怪 ≥ 隻", group: "周圍", type: "num", min: 0, max: 30, defaultVal: 2, unit: "隻" },
    { key: "maxEnemies", label: "身邊打我怪 ≤ 隻", group: "周圍", type: "num", min: 0, max: 30, defaultVal: 1, unit: "隻" },
    { key: "nearMonsters", label: "身邊有這些怪", group: "周圍", type: "monsterList", defaultVal: [] },
    { key: "notNearMonsters", label: "身邊沒有這些怪", group: "周圍", type: "monsterList", defaultVal: [] },
  ];

  function clone(value) {
    if (value === undefined) return undefined;
    return JSON.parse(JSON.stringify(value));
  }

  function isPlainObject(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
  }

  function deepEqual(a, b) {
    if (a === b) return true;
    if (a == null || b == null) return a === b;
    if (typeof a !== typeof b) return false;
    if (Array.isArray(a) || Array.isArray(b)) {
      if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
      for (let i = 0; i < a.length; i += 1) {
        if (!deepEqual(a[i], b[i])) return false;
      }
      return true;
    }
    if (typeof a === "object") {
      const ka = Object.keys(a).filter((k) => a[k] !== undefined);
      const kb = Object.keys(b).filter((k) => b[k] !== undefined);
      if (ka.length !== kb.length) return false;
      for (const k of ka) {
        if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
        if (!deepEqual(a[k], b[k])) return false;
      }
      return true;
    }
    return false;
  }

  function clampInt(val, min, max, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  }

  function uniqueIds(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const raw of list) {
      const id = Number(raw);
      if (Number.isInteger(id) && id > 0 && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
    return out;
  }

  function uniqueStrings(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const raw of list) {
      const s = String(raw || "").trim();
      if (s && !seen.has(s)) {
        seen.add(s);
        out.push(s);
      }
    }
    return out;
  }

  function moveItem(arr, fromIdx, toIdx) {
    const copy = Array.isArray(arr) ? arr.slice() : [];
    if (fromIdx < 0 || fromIdx >= copy.length || toIdx < 0 || toIdx >= copy.length || fromIdx === toIdx) return copy;
    const [item] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, item);
    return copy;
  }

  function ensureDraftShape(rawConfig) {
    const src = isPlainObject(rawConfig) ? clone(rawConfig) : {};
    const hp = isPlainObject(src.hpPotion) ? src.hpPotion : {};
    const sp = isPlainObject(src.spPotion) ? src.spPotion : {};
    const buff = isPlainObject(src.buffPotion) ? src.buffPotion : {};
    const sit = isPlainObject(src.sit) ? src.sit : {};
    const rec = isPlainObject(src.recovery) ? src.recovery : {};
    const esc = isPlainObject(src.escape) ? src.escape : {};
    const sto = isPlainObject(src.autoStorage) ? src.autoStorage : {};
    const buy = isPlainObject(src.autoBuy) ? src.autoBuy : {};
    const combat = isPlainObject(src.combat) ? src.combat : {};
    const targets = isPlainObject(src.targets) ? src.targets : {};
    const mapRot = isPlainObject(src.mapRotation) ? src.mapRotation : null;
    const homun = isPlainObject(src.homun) ? src.homun : {};
    const pet = isPlainObject(src.pet) ? src.pet : {};
    const statsAuto = isPlainObject(src.statsAddAuto) ? src.statsAddAuto : {};

    src.lockMap = typeof src.lockMap === "string" ? src.lockMap : "";
    src.autoLoot = src.autoLoot !== false;
    src.autoIdentify = Boolean(src.autoIdentify);
    src.autoResumeAfterDeath = src.autoResumeAfterDeath !== false;
    src.autoReturnAfterWing = src.autoReturnAfterWing !== false;
    src.stopOnOverweight = Boolean(src.stopOnOverweight);
    src.stopOnNoIncome = Boolean(src.stopOnNoIncome);
    src.partyAssist = src.partyAssist !== false;
    src.partySupport = src.partySupport !== false;
    src.autoBerserk = src.autoBerserk !== false;
    src.siegeThreshold = clampInt(src.siegeThreshold, 1, 20, 4);
    src.deathLimit = src.deathLimit === undefined ? 3 : clampInt(src.deathLimit, 0, 99, 3);
    src.supplyWeightPercent = src.supplyWeightPercent === undefined ? 50 : clampInt(src.supplyWeightPercent, 10, 89, 50);
    if (src.lureCount !== undefined) src.lureCount = clampInt(src.lureCount, 2, 20, 3);
    if (Array.isArray(src.partyAssistNames)) src.partyAssistNames = uniqueStrings(src.partyAssistNames);

    src.hpPotion = {
      ...hp,
      enabled: Boolean(hp.enabled),
      belowPercent: clampInt(hp.belowPercent, 1, 99, 50),
      items: uniqueIds(hp.items),
    };
    src.spPotion = {
      ...sp,
      enabled: Boolean(sp.enabled),
      belowPercent: clampInt(sp.belowPercent, 1, 99, 25),
      items: uniqueIds(sp.items),
    };
    src.buffPotion = {
      ...buff,
      enabled: Boolean(buff.enabled),
      belowPercent: clampInt(buff.belowPercent, 0, 99, 0),
      items: uniqueIds(buff.items),
    };
    src.sit = {
      ...sit,
      enabled: Boolean(sit.enabled),
      hpBelow: clampInt(sit.hpBelow, 0, 99, 40),
      hpUntil: clampInt(sit.hpUntil, 1, 100, 90),
      spBelow: clampInt(sit.spBelow, 0, 99, 0),
      spUntil: clampInt(sit.spUntil, 0, 100, 90),
    };
    src.recovery = {
      ...rec,
      order: rec.order === "skillFirst" ? "skillFirst" : "itemFirst",
      hysteresis: clampInt(rec.hysteresis, 0, 50, 5),
    };
    src.escape = {
      ...esc,
      lowHp: {
        action: esc.lowHp?.action || "none",
        belowPercent: clampInt(esc.lowHp?.belowPercent, 1, 99, 25),
      },
      siege: esc.siege || "none",
      danger: esc.danger || "none",
      noTarget: esc.noTarget || "none",
      searchTimeoutSec: clampInt(esc.searchTimeoutSec, 1, 300, 15),
      dangerMonsters: uniqueIds(esc.dangerMonsters),
      dangerLvGap: clampInt(esc.dangerLvGap, 0, 99, 0),
      avoidMvp: Boolean(esc.avoidMvp),
      lootFirstSec: clampInt(esc.lootFirstSec, 0, 60, 0),
    };
    src.autoStorage = {
      ...sto,
      enabled: Boolean(sto.enabled),
      abovePercent: clampInt(sto.abovePercent, 10, 89, 70),
      onReturn: Boolean(sto.onReturn),
      items: uniqueIds(sto.items),
      ...(isPlainObject(sto.keep) && Object.keys(sto.keep).length ? { keep: clone(sto.keep) } : {}),
    };
    src.autoBuy = {
      ...buy,
      potions: uniqueIds(buy.potions),
      arrows: isPlainObject(buy.arrows)
        ? { ...buy.arrows, enabled: Boolean(buy.arrows.enabled), qty: clampInt(buy.arrows.qty, 1, 30000, 500) }
        : { enabled: false, qty: 500 },
      quivers: uniqueIds(buy.quivers),
      quiverBelow: clampInt(buy.quiverBelow, 0, 30000, 0),
      gems: Array.isArray(buy.gems) ? buy.gems.map((g) => ({
        itemId: Number(g.itemId),
        below: clampInt(g.below, 1, 30000, 20),
        upTo: clampInt(g.upTo, 1, 30000, 100),
      })).filter((g) => [715, 716, 717].includes(g.itemId)) : [],
      reserveZeny: clampInt(buy.reserveZeny, 0, 2000000000, 0),
      budget: clampInt(buy.budget, 0, 2000000000, 0),
      stopOnShortage: Boolean(buy.stopOnShortage),
      wings: Boolean(buy.wings),
      glass: Boolean(buy.glass),
    };
    src.combat = {
      ...combat,
      skillOnly: Boolean(combat.skillOnly),
      unavailable: ["recover", "fly", "butterfly", "teleport"].includes(combat.unavailable) ? combat.unavailable : "recover",
    };
    src.targets = {
      ...targets,
      whitelist: uniqueIds(targets.whitelist),
      blacklist: uniqueIds(targets.blacklist),
      minLv: clampInt(targets.minLv, 0, 99, 0),
      maxLv: clampInt(targets.maxLv, 0, 99, 0),
      avoidAggressive: Boolean(targets.avoidAggressive),
      priority: ["arrival", "exp", "loot"].includes(targets.priority) ? targets.priority : "arrival",
    };
    if (mapRot) {
      src.mapRotation = {
        ...mapRot,
        enabled: Boolean(mapRot.enabled),
        maps: Array.isArray(mapRot.maps) ? mapRot.maps : [],
        bossWait: mapRot.bossWait !== false,
        bossWaitMin: clampInt(mapRot.bossWaitMin, 1, 60, 10),
        leaveAfterMvp: Boolean(mapRot.leaveAfterMvp),
        stayForMvp: Boolean(mapRot.stayForMvp),
        stayForMvpMin: clampInt(mapRot.stayForMvpMin, 1, 60, 10),
        skipMvpDown: Boolean(mapRot.skipMvpDown),
      };
    }
    src.homun = {
      ...homun,
      feedBelow: clampInt(homun.feedBelow, 1, 90, 25),
      restWhenStarving: homun.restWhenStarving !== false,
      fightAboveHp: clampInt(homun.fightAboveHp, 0, 99, 50),
      skills: Array.isArray(homun.skills) ? homun.skills : [],
    };
    src.pet = {
      ...pet,
      autoFeed: pet.autoFeed !== false,
      feedBelow: clampInt(pet.feedBelow, 1, 90, 75),
      capture: Array.isArray(pet.capture) ? pet.capture : [],
    };
    src.statsAddAuto = {
      enabled: Boolean(statsAuto.enabled),
      list: Array.isArray(statsAuto.list) ? statsAuto.list : [],
    };
    src.autoSell = uniqueIds(src.autoSell);
    src.rarePickup = uniqueIds(src.rarePickup);
    const cleanDiscard = uniqueIds(src.autoDiscard).slice(0, GLOBAL_LOOT_MAX);
    if (cleanDiscard.length) src.autoDiscard = cleanDiscard;
    else delete src.autoDiscard;
    src.townBuy = Array.isArray(src.townBuy) ? src.townBuy : [];
    src.restock = Array.isArray(src.restock) ? src.restock : [];
    src.skills = Array.isArray(src.skills) ? src.skills : [];
    src.equipRules = Array.isArray(src.equipRules) ? src.equipRules : [];
    src.monsterRules = Array.isArray(src.monsterRules) ? src.monsterRules : [];
    src.macros = Array.isArray(src.macros) ? src.macros : [];
    src.profileSwitch = Array.isArray(src.profileSwitch) ? src.profileSwitch : [];
    src.mapOverrides = Array.isArray(src.mapOverrides) ? src.mapOverrides : [];
    return src;
  }

  function diffObjectKeys(baseObj, editedObj, prefix = "") {
    const changes = [];
    const keys = new Set([
      ...Object.keys(isPlainObject(baseObj) ? baseObj : {}),
      ...Object.keys(isPlainObject(editedObj) ? editedObj : {}),
    ]);
    for (const k of keys) {
      const bv = baseObj ? baseObj[k] : undefined;
      const ev = editedObj ? editedObj[k] : undefined;
      if (deepEqual(bv, ev)) continue;
      const fullPath = prefix ? `${prefix}.${k}` : k;
      if (!prefix && DEEP_MERGE_OBJECTS.has(k) && isPlainObject(bv) && isPlainObject(ev)) {
        const sub = diffObjectKeys(bv, ev, fullPath);
        if (sub.length) changes.push(...sub);
      } else {
        changes.push(fullPath);
      }
    }
    return changes;
  }

  function diffConfigPaths(baseConfig, editedConfig) {
    const paths = diffObjectKeys(baseConfig || {}, editedConfig || {});
    const changedKeys = [...new Set(paths.map((p) => p.split(".")[0]))];
    const changedSections = [...new Set(changedKeys.map((k) => KEY_TO_SECTION[k]).filter(Boolean))];
    return { dirtyCount: paths.length, paths, changedKeys, changedSections };
  }

  function mergeDeepDiff(baseObj, editedObj, targetObj) {
    const next = isPlainObject(targetObj) ? clone(targetObj) : {};
    const keys = new Set([
      ...Object.keys(isPlainObject(baseObj) ? baseObj : {}),
      ...Object.keys(isPlainObject(editedObj) ? editedObj : {}),
    ]);
    for (const k of keys) {
      const bv = baseObj ? baseObj[k] : undefined;
      const ev = editedObj ? editedObj[k] : undefined;
      if (deepEqual(bv, ev)) continue;
      if (ev === undefined) {
        delete next[k];
      } else if (isPlainObject(bv) && isPlainObject(ev) && isPlainObject(next[k])) {
        next[k] = mergeDeepDiff(bv, ev, next[k]);
      } else {
        next[k] = clone(ev);
      }
    }
    return next;
  }

  function mergeConfigChanges(baseConfig, editedConfig, targetConfig) {
    const base = isPlainObject(baseConfig) ? baseConfig : {};
    const edited = isPlainObject(editedConfig) ? editedConfig : {};
    const next = isPlainObject(targetConfig) ? clone(targetConfig) : {};
    const keys = new Set([...Object.keys(base), ...Object.keys(edited)]);
    for (const k of keys) {
      const bv = base[k];
      const ev = edited[k];
      if (deepEqual(bv, ev)) continue;
      if (ev === undefined) {
        delete next[k];
      } else if (DEEP_MERGE_OBJECTS.has(k) && isPlainObject(bv) && isPlainObject(ev)) {
        next[k] = mergeDeepDiff(bv, ev, isPlainObject(next[k]) ? next[k] : {});
      } else {
        next[k] = clone(ev);
      }
    }
    return next;
  }

  function expandSectionIds(sectionIds) {
    const out = new Set();
    for (const id of (Array.isArray(sectionIds) ? sectionIds : [])) {
      if (LEGACY_SECTION_ALIASES[id]) {
        LEGACY_SECTION_ALIASES[id].forEach((sub) => out.add(sub));
      } else if (SYNC_SECTIONS.some((s) => s.id === id)) {
        out.add(id);
      }
    }
    return [...out];
  }

  function expandClearSectionIds(sectionIds) {
    const out = new Set();
    for (const id of (Array.isArray(sectionIds) ? sectionIds : [])) {
      if (CLEAR_SECTION_ALIASES[id]) {
        CLEAR_SECTION_ALIASES[id].forEach((sub) => out.add(sub));
      } else if (CLEAR_SECTIONS.some((s) => s.id === id)) {
        out.add(id);
      }
    }
    return [...out];
  }

  function clearConfigSections(rawConfig, sectionIds) {
    const next = isPlainObject(rawConfig) ? clone(rawConfig) : {};
    const expanded = expandClearSectionIds(sectionIds);
    if (!expanded.length) return next;
    const cleanDefaults = ensureDraftShape({});
    const keysToClear = new Set();
    for (const id of expanded) {
      const def = CLEAR_SECTIONS.find((s) => s.id === id);
      if (def) def.keys.forEach((k) => keysToClear.add(k));
    }
    for (const k of keysToClear) {
      if (Object.prototype.hasOwnProperty.call(cleanDefaults, k)) {
        next[k] = clone(cleanDefaults[k]);
      } else {
        delete next[k];
      }
    }
    return next;
  }

  function summarizeClearSections(rawConfig) {
    const cur = ensureDraftShape(rawConfig || {});
    const clean = ensureDraftShape({});
    const out = {};
    for (const sec of CLEAR_SECTIONS) {
      let changed = false;
      for (const k of sec.keys) {
        if (!deepEqual(cur[k], clean[k])) {
          changed = true;
          break;
        }
      }
      let badge = "";
      if (changed) {
        if (sec.id === "map.lock") badge = cur.lockMap || "已設";
        else if (sec.id === "map.rotation") badge = `${cur.mapRotation?.maps?.length || 0}站`;
        else if (sec.id === "map.monsterRules") badge = `${cur.monsterRules?.length || 0}隻`;
        else if (sec.id === "map.overrides") badge = `${cur.mapOverrides?.length || 0}張`;
        else if (sec.id === "map.targets") {
          const n = (cur.targets?.whitelist?.length || 0) + (cur.targets?.blacklist?.length || 0);
          badge = n ? `${n}隻` : "已設";
        } else if (sec.id === "items.discard") badge = `${cur.autoDiscard?.length || 0}項`;
        else if (sec.id === "items.sell") badge = `${cur.autoSell?.length || 0}項`;
        else if (sec.id === "items.storage") badge = cur.autoStorage?.items?.length ? `${cur.autoStorage.items.length}項` : "已設";
        else if (sec.id === "items.supply") {
          const n = (cur.townBuy?.length || 0) + (cur.restock?.length || 0) + (cur.autoBuy?.gems?.length || 0);
          badge = n ? `${n}項` : "已設";
        } else if (sec.id === "items.loot") {
          const n = (cur.rarePickup?.length || 0) + (cur.lootFilter?.items?.length || 0) + (cur.lootPriority?.items?.length || 0);
          badge = n ? `${n}項` : "已設";
        } else if (sec.id === "skills") badge = cur.skills?.length ? `${cur.skills.length}招` : "已設";
        else if (sec.id === "equip") badge = `${cur.equipRules?.length || 0}條`;
        else if (sec.id === "stats") badge = cur.statsAddAuto?.list?.length ? `${cur.statsAddAuto.list.length}條` : "已設";
        else if (sec.id === "macros") {
          const n = (cur.macros?.length || 0) + (cur.profileSwitch?.length || 0);
          badge = n ? `${n}條` : "已設";
        } else {
          badge = "已設";
        }
      }
      out[sec.id] = { hasContent: changed, badge };
    }
    return out;
  }

  function buildBatchClearPlan(targetEntries, sectionIds, syncMode = "active") {
    const expanded = expandClearSectionIds(sectionIds);
    const plans = [];
    for (const entry of (Array.isArray(targetEntries) ? targetEntries : [])) {
      const snap = entry?.snapshot;
      if (!snap || !snap.config) {
        plans.push({
          charId: entry?.charId,
          charName: entry?.charName || "",
          commands: [],
          skippedReason: "無法讀取設定",
        });
        continue;
      }
      if (!expanded.length) {
        plans.push({
          charId: entry.charId,
          charName: entry.charName || "",
          commands: [],
          skippedReason: "未選取區塊",
        });
        continue;
      }
      const commands = [];
      const liveCleared = clearConfigSections(snap.config, expanded);
      if (!deepEqual(ensureDraftShape(snap.config), ensureDraftShape(liveCleared))) {
        commands.push({ type: "updateConfig", config: liveCleared });
      }
      const profiles = resolveTargetProfiles(snap, syncMode);
      const syncedProfiles = [];
      for (const prof of profiles) {
        const profCleared = clearConfigSections(prof.config || {}, expanded);
        if (!deepEqual(ensureDraftShape(prof.config || {}), ensureDraftShape(profCleared))) {
          commands.push({ type: "profileSave", name: prof.name, config: profCleared });
          syncedProfiles.push(prof.name);
        }
      }
      plans.push({
        charId: entry.charId,
        charName: entry.charName || "",
        commands,
        syncedProfiles,
        clearedLiveConfig: liveCleared,
        skippedReason: commands.length ? "" : "原本已為空",
      });
    }
    return plans;
  }

  function mergeSectionKeys(targetConfig, sourceConfig, sectionIds) {
    const next = isPlainObject(targetConfig) ? clone(targetConfig) : {};
    const src = isPlainObject(sourceConfig) ? sourceConfig : {};
    const expanded = expandSectionIds(sectionIds);
    const allowed = new Set();
    for (const id of expanded) {
      const def = SYNC_SECTIONS.find((s) => s.id === id);
      if (def) def.keys.forEach((k) => allowed.add(k));
    }
    for (const k of allowed) {
      if (src[k] === undefined) {
        delete next[k];
      } else {
        next[k] = clone(src[k]);
      }
    }
    return next;
  }

  function listNumericProfiles(profiles) {
    return (Array.isArray(profiles) ? profiles : [])
      .filter((p) => p && typeof p.name === "string" && NUMERIC_PROFILE_RE.test(p.name))
      .sort((a, b) => Number(a.name) - Number(b.name));
  }

  function recommendSyncMode(snapshot) {
    const profiles = Array.isArray(snapshot?.profiles) ? snapshot.profiles : [];
    if (snapshot?.activeProfile && profiles.some((p) => p && p.name === snapshot.activeProfile)) {
      return "active";
    }
    return "live";
  }

  function resolveTargetProfiles(snapshot, syncMode, selectedNames) {
    const profiles = Array.isArray(snapshot?.profiles) ? snapshot.profiles : [];
    if (syncMode === "live") return [];
    if (syncMode === "active") {
      const p = profiles.find((x) => x && x.name === snapshot?.activeProfile);
      return p ? [p] : [];
    }
    if (syncMode === "numeric") return listNumericProfiles(profiles);
    if (syncMode === "all") return profiles.filter((p) => p && typeof p.name === "string");
    if (syncMode === "selected") {
      const set = new Set(Array.isArray(selectedNames) ? selectedNames : []);
      return profiles.filter((p) => p && set.has(p.name));
    }
    return [];
  }

  function profileDraftCommand(snapshot, name, base, draft) {
    const profile = snapshot?.profiles?.find(p => p.name === name);
    if (!isPlainObject(profile?.config)) throw new Error("找不到配置內容，請重新讀取");
    const config = mergeConfigChanges(base, draft, profile.config);
    // Automatic profile switching is shared by the character, outside individual profiles.
    delete config.profileSwitch;
    return { type: "profileSave", name, config };
  }

  function buildSaveCommands(snapshot, baseConfig, editedConfig, options = {}) {
    const diff = diffConfigPaths(baseConfig, editedConfig);
    if (diff.dirtyCount === 0) {
      return { commands: [], diff, syncedProfiles: [] };
    }
    const syncMode = options.syncMode || "live";
    const liveConfig = mergeConfigChanges(baseConfig, editedConfig, snapshot?.config || baseConfig);
    const commands = [{ type: "updateConfig", config: liveConfig }];
    const targets = resolveTargetProfiles(snapshot, syncMode, options.profileNames);
    const syncedProfiles = [];
    for (const prof of targets) {
      const mergedProfile = mergeConfigChanges(baseConfig, editedConfig, prof.config || {});
      commands.push({ type: "profileSave", name: prof.name, config: mergedProfile });
      syncedProfiles.push(prof.name);
    }
    return { commands, diff, syncedProfiles };
  }

  function applyIdArrayDelta(baseArr, editedArr, targetArr, maxLen = 0) {
    const baseIds = uniqueIds(baseArr);
    const editedIds = uniqueIds(editedArr);
    const baseSet = new Set(baseIds);
    const editedSet = new Set(editedIds);
    const added = editedIds.filter((id) => !baseSet.has(id));
    const removed = new Set(baseIds.filter((id) => !editedSet.has(id)));
    const kept = uniqueIds(targetArr).filter((id) => !removed.has(id));
    const merged = uniqueIds([...kept, ...added]);
    return maxLen > 0 ? merged.slice(0, maxLen) : merged;
  }

  function applyStringArrayDelta(baseArr, editedArr, targetArr) {
    const baseList = uniqueStrings(baseArr);
    const editedList = uniqueStrings(editedArr);
    const baseSet = new Set(baseList);
    const editedSet = new Set(editedList);
    const added = editedList.filter((s) => !baseSet.has(s));
    const removed = new Set(baseList.filter((s) => !editedSet.has(s)));
    return uniqueStrings([...uniqueStrings(targetArr).filter((s) => !removed.has(s)), ...added]);
  }

  function applyKeyedRuleDelta(baseArr, editedArr, targetArr, keyField) {
    const toMap = (arr) => {
      const m = new Map();
      for (const row of (Array.isArray(arr) ? arr : [])) {
        if (!row || row[keyField] == null) continue;
        m.set(Number(row[keyField]), row);
      }
      return m;
    };
    const baseMap = toMap(baseArr);
    const editedMap = toMap(editedArr);
    const removed = new Set();
    const upserted = new Map();
    for (const [k, bv] of baseMap.entries()) {
      if (!editedMap.has(k)) removed.add(k);
      else if (!deepEqual(bv, editedMap.get(k))) upserted.set(k, clone(editedMap.get(k)));
    }
    for (const [k, ev] of editedMap.entries()) {
      if (!baseMap.has(k)) upserted.set(k, clone(ev));
    }
    const out = [];
    const seen = new Set();
    for (const row of (Array.isArray(targetArr) ? targetArr : [])) {
      if (!row || row[keyField] == null) continue;
      const k = Number(row[keyField]);
      if (removed.has(k)) continue;
      seen.add(k);
      out.push(upserted.has(k) ? upserted.get(k) : clone(row));
    }
    for (const [k, row] of upserted.entries()) {
      if (!seen.has(k)) out.push(row);
    }
    return out;
  }

  function applyLootFilterDelta(baseFilter, editedFilter, targetFilter, maxLen) {
    if (editedFilter === undefined) {
      if (baseFilter && targetFilter && baseFilter.mode === targetFilter.mode) {
        const nextItems = applyIdArrayDelta(baseFilter.items, [], targetFilter.items, maxLen);
        const nextSkipRare = baseFilter.skipRare ? undefined : targetFilter.skipRare;
        if (!nextItems.length && !nextSkipRare) return undefined;
        return {
          mode: targetFilter.mode,
          items: nextItems,
          ...(nextSkipRare ? { skipRare: true } : {}),
        };
      }
      return undefined;
    }
    if (!isPlainObject(targetFilter) || (baseFilter && baseFilter.mode !== editedFilter.mode) || targetFilter.mode !== editedFilter.mode) {
      return clone(editedFilter);
    }
    const nextItems = applyIdArrayDelta(baseFilter?.items, editedFilter.items, targetFilter.items, maxLen);
    const nextSkipRare = baseFilter?.skipRare !== editedFilter.skipRare ? editedFilter.skipRare : targetFilter.skipRare;
    if (editedFilter.mode === "except" && !nextItems.length && !nextSkipRare) return undefined;
    return {
      mode: editedFilter.mode,
      items: nextItems,
      ...(nextSkipRare ? { skipRare: true } : {}),
    };
  }

  function applyLootPriorityDelta(basePrio, editedPrio, targetPrio, maxLen) {
    if (editedPrio === undefined) {
      if (basePrio && targetPrio) {
        const nextItems = applyIdArrayDelta(basePrio.items, [], targetPrio.items, maxLen);
        const nextRare = basePrio.rare ? undefined : targetPrio.rare;
        if (!nextItems.length && !nextRare) return undefined;
        return { ...(nextRare ? { rare: true } : {}), items: nextItems };
      }
      return undefined;
    }
    const baseItems = basePrio?.items || [];
    const targetItems = targetPrio?.items || [];
    const nextItems = applyIdArrayDelta(baseItems, editedPrio.items, targetItems, maxLen);
    const nextRare = Boolean(basePrio?.rare) !== Boolean(editedPrio.rare) ? Boolean(editedPrio.rare) : Boolean(targetPrio?.rare);
    if (!nextItems.length && !nextRare) return undefined;
    return { ...(nextRare ? { rare: true } : {}), items: nextItems };
  }

  function applyMapOverridesDelta(baseConfig, editedConfig, targetConfig) {
    const mapIds = new Set();
    for (const o of (Array.isArray(baseConfig?.mapOverrides) ? baseConfig.mapOverrides : [])) {
      (o?.maps || []).forEach((m) => mapIds.add(m));
    }
    for (const o of (Array.isArray(editedConfig?.mapOverrides) ? editedConfig.mapOverrides : [])) {
      (o?.maps || []).forEach((m) => mapIds.add(m));
    }
    for (const mid of mapIds) {
      const bEntry = getMapOverrideEntry(baseConfig, mid);
      const eEntry = getMapOverrideEntry(editedConfig, mid);
      const stripMaps = (e) => {
        if (!e) return null;
        const { maps: _m, ...rest } = e;
        return rest;
      };
      if (deepEqual(stripMaps(bEntry), stripMaps(eEntry))) continue;
      if (!eEntry) {
        removeMapOverrideForMap(targetConfig, mid);
        continue;
      }
      if (!deepEqual(bEntry?.monsterRules, eEntry?.monsterRules)) {
        const curTargetRules = getMapOverrideMonsterRules(targetConfig, mid);
        const nextRules = applyKeyedRuleDelta(bEntry?.monsterRules, eEntry?.monsterRules, curTargetRules, "monsterId");
        setMapOverrideMonsterRules(targetConfig, mid, nextRules);
      }
      const lootFieldsChanged = !deepEqual(bEntry?.rarePickup, eEntry?.rarePickup)
        || !deepEqual(bEntry?.lootPriority, eEntry?.lootPriority)
        || !deepEqual(bEntry?.lootFilter, eEntry?.lootFilter);
      if (lootFieldsChanged) {
        patchMapOverrideLoot(targetConfig, mid, (entry) => {
          if (!deepEqual(bEntry?.rarePickup, eEntry?.rarePickup)) {
            const nextRare = applyIdArrayDelta(bEntry?.rarePickup, eEntry?.rarePickup, entry.rarePickup, OVERRIDE_PICK_MAX);
            if (nextRare.length) entry.rarePickup = nextRare;
            else delete entry.rarePickup;
          }
          if (!deepEqual(bEntry?.lootPriority, eEntry?.lootPriority)) {
            const nextPrio = applyLootPriorityDelta(bEntry?.lootPriority, eEntry?.lootPriority, entry.lootPriority, OVERRIDE_PICK_MAX);
            if (nextPrio) entry.lootPriority = nextPrio;
            else delete entry.lootPriority;
          }
          if (!deepEqual(bEntry?.lootFilter, eEntry?.lootFilter)) {
            const nextFilter = applyLootFilterDelta(bEntry?.lootFilter, eEntry?.lootFilter, entry.lootFilter, OVERRIDE_LOOT_MAX);
            if (nextFilter) entry.lootFilter = nextFilter;
            else delete entry.lootFilter;
          }
        });
      }
    }
  }

  /**
   * Smart delta merge for multi-character sync:
   * Applies ONLY the exact changes (additions, removals, edited subfields) between
   * baseConfig and editedConfig onto targetConfig, preserving each character's own
   * untouched items, rules, and map overrides.
   */
  function mergeConfigDelta(baseConfig, editedConfig, targetConfig) {
    const base = isPlainObject(baseConfig) ? baseConfig : {};
    const edited = isPlainObject(editedConfig) ? editedConfig : {};
    const next = isPlainObject(targetConfig) ? clone(targetConfig) : {};
    const keys = new Set([...Object.keys(base), ...Object.keys(edited)]);
    for (const k of keys) {
      const bv = base[k];
      const ev = edited[k];
      if (deepEqual(bv, ev)) continue;
      if (k === "autoDiscard") {
        const merged = applyIdArrayDelta(bv, ev, next.autoDiscard, GLOBAL_LOOT_MAX);
        if (merged.length) next.autoDiscard = merged;
        else delete next.autoDiscard;
      } else if (k === "autoSell") {
        next.autoSell = applyIdArrayDelta(bv, ev, next.autoSell);
      } else if (k === "rarePickup") {
        next.rarePickup = applyIdArrayDelta(bv, ev, next.rarePickup, GLOBAL_PICK_MAX);
      } else if (k === "cureItems") {
        next.cureItems = applyIdArrayDelta(bv, ev, next.cureItems, 10);
      } else if (k === "partyAssistNames") {
        const merged = applyStringArrayDelta(bv, ev, next.partyAssistNames);
        if (merged.length) next.partyAssistNames = merged;
        else delete next.partyAssistNames;
      } else if (k === "lootFilter") {
        const nf = applyLootFilterDelta(bv, ev, next.lootFilter, GLOBAL_LOOT_MAX);
        if (nf) next.lootFilter = nf;
        else delete next.lootFilter;
      } else if (k === "lootPriority") {
        const np = applyLootPriorityDelta(bv, ev, next.lootPriority, GLOBAL_PICK_MAX);
        if (np) next.lootPriority = np;
        else delete next.lootPriority;
      } else if (k === "autoStorage" && isPlainObject(bv) && isPlainObject(ev)) {
        const nextSto = mergeDeepDiff(bv, ev, isPlainObject(next.autoStorage) ? next.autoStorage : {});
        if (!deepEqual(bv.items, ev.items)) {
          nextSto.items = applyIdArrayDelta(bv.items, ev.items, next.autoStorage?.items);
          if (isPlainObject(nextSto.keep)) {
            const itemSet = new Set(nextSto.items);
            const cleaned = Object.fromEntries(Object.entries(nextSto.keep).filter(([id]) => itemSet.has(Number(id))));
            if (Object.keys(cleaned).length) nextSto.keep = cleaned;
            else delete nextSto.keep;
          }
        }
        next.autoStorage = nextSto;
      } else if (k === "townBuy" || k === "restock") {
        next[k] = applyKeyedRuleDelta(bv, ev, next[k], "itemId");
      } else if (k === "monsterRules") {
        next.monsterRules = applyKeyedRuleDelta(bv, ev, next.monsterRules, "monsterId");
      } else if (k === "mapOverrides") {
        applyMapOverridesDelta(base, edited, next);
      } else if (ev === undefined) {
        delete next[k];
      } else if (DEEP_MERGE_OBJECTS.has(k) && isPlainObject(bv) && isPlainObject(ev)) {
        next[k] = mergeDeepDiff(bv, ev, isPlainObject(next[k]) ? next[k] : {});
      } else {
        next[k] = clone(ev);
      }
    }
    return next;
  }

  function namedProfilePlan(entry, merge) {
    const name = entry.profileName;
    const profile = entry.snapshot.profiles?.find(p => p?.name === name);
    const result = { charId: String(entry.charId ?? entry.id ?? ""), charName: entry.charName || entry.name || "",
      commands: [], syncedProfiles: [], skippedReason: "" };
    if (!name || !isPlainObject(profile?.config)) {
      result.skippedReason = name ? "找不到配置「" + name + "」" : "未選擇配置";
      return result;
    }
    const config = merge(profile.config);
    delete config.profileSwitch;
    const original = clone(profile.config);
    delete original.profileSwitch;
    if (deepEqual(config, original)) {
      result.skippedReason = "配置「" + name + "」無變更";
      return result;
    }
    result.commands.push({ type: "profileSave", name, config });
    result.syncedProfiles.push(name);
    return result;
  }

  function buildDeltaBatchSyncPlan(baseConfig, editedConfig, targetEntries, syncMode = "live") {
    const diff = diffConfigPaths(baseConfig, editedConfig);
    return (Array.isArray(targetEntries) ? targetEntries : []).map((entry) => {
      const charId = String(entry.charId ?? entry.id ?? "");
      const charName = String(entry.charName ?? entry.name ?? charId);
      const snap = entry.snapshot;
      if (!snap || !isPlainObject(snap.config)) {
        return { charId, charName, commands: [], syncedProfiles: [], skippedReason: "尚未讀取角色設定" };
      }
      if (diff.dirtyCount === 0) {
        return { charId, charName, commands: [], syncedProfiles: [], skippedReason: "目前沒有可同步的變更" };
      }
      if (syncMode === "named") return namedProfilePlan(entry, config => mergeConfigDelta(baseConfig, editedConfig, config));
      const nextLive = mergeConfigDelta(baseConfig, editedConfig, snap.config);
      const commands = [{ type: "updateConfig", config: nextLive }];
      const targets = resolveTargetProfiles(snap, syncMode);
      const syncedProfiles = [];
      for (const prof of targets) {
        const nextProf = mergeConfigDelta(baseConfig, editedConfig, prof.config || {});
        commands.push({ type: "profileSave", name: prof.name, config: nextProf });
        syncedProfiles.push(prof.name);
      }
      return { charId, charName, commands, syncedProfiles, skippedReason: "" };
    });
  }

  function buildSyncClipboardPayload(opts = {}) {
    const mode = opts.mode === "delta" ? "delta" : "sections";
    const meta = {
      version: 1,
      mode,
      savedAt: Number(opts.savedAt) || Date.now(),
      sourceAccountId: String(opts.sourceAccountId || ""),
      sourceAccountName: String(opts.sourceAccountName || ""),
      sourceCharName: String(opts.sourceCharName || ""),
      label: String(opts.label || ""),
    };
    if (mode === "delta") {
      const baseConfig = ensureDraftShape(opts.baseConfig || {});
      const editedConfig = ensureDraftShape(opts.editedConfig || {});
      const diff = diffConfigPaths(baseConfig, editedConfig);
      if (!diff.dirtyCount) return null;
      return {
        ...meta,
        changeBadges: Array.isArray(opts.changeBadges) && opts.changeBadges.length
          ? opts.changeBadges.map(String)
          : describeConfigDiff(baseConfig, editedConfig),
        baseConfig,
        editedConfig,
      };
    }
    const sectionIds = expandSectionIds(opts.sectionIds);
    if (!sectionIds.length) return null;
    const prunedSource = mergeSectionKeys({}, opts.sourceConfig || {}, sectionIds);
    const sectionLabels = sectionIds.map((id) => SYNC_SECTIONS.find((s) => s.id === id)?.label || id);
    return {
      ...meta,
      sectionIds,
      sectionLabels,
      sourceConfig: prunedSource,
    };
  }

  function followerMemory(snapshot, account, charId, charName) {
    const segments = [];
    if (!readChain(snapshot, segments)) return null;
    return validateSyncClipboard({
      mode: "follower", segments, savedAt: Date.now(),
      sourceAccountId: account?.id, sourceAccountName: account?.name,
      sourceCharId: charId, sourceCharName: charName,
    });
  }

  function followerPlan(clip, entry) {
    const { charId, charName, snapshot } = entry;
    const skip = skippedReason => ({ charId, charName, commands: [], skippedReason });
    if (String(charId) === clip.sourceCharId && (!entry.accountId || !clip.sourceAccountId ||
        String(entry.accountId) === clip.sourceAccountId)) return skip("略過來源隊長");
    if (!isPlainObject(snapshot?.config) || !Array.isArray(snapshot.profiles)) return skip("無法讀取角色配置");
    const profiles = snapshot.profiles;
    const names = clip.segments.map(s => s.name);
    if (new Set([...profiles.map(p => p.name), ...names]).size > 10) return skip("配置格位不足");
    const commands = [];
    const overwritten = [];
    for (const [i, { name, ids }] of clip.segments.entries()) {
      const existing = profiles.find(p => p.name === name);
      if (existing && !isPlainObject(existing.config)) return skip("無法讀取配置 " + name);
      if (existing) overwritten.push(name);
      const config = clone(existing ? existing.config : snapshot.config);
      const macros = (config.macros || []).filter(m => !isHandoff(m));
      if (macros.length >= 10) return skip(name + " 沒有交接巨集空位");
      const next = clip.segments[(i + 1) % names.length];
      const maps = next.ids.filter(id => !ids.includes(id));
      config.lockMap = ids[0];
      config.mapRotation = { enabled: false, maps: [] };
      config.macros = [{
        name: ("輪替交接_" + next.name + "_" + next.ids[0]).slice(0, 40),
        cooldownSec: 5, cond: { maps }, steps: [{ do: "profile", name: next.name }],
      }, ...macros];
      commands.push({ type: "profileSave", name, config });
    }
    commands.push({ type: "profileApply", name: names[0] });
    return { charId, charName, commands, overwritten };
  }

  function validateSyncClipboard(raw) {
    if (!isPlainObject(raw)) return null;
    if (raw.mode === "follower") {
      const parts = raw.segments;
      if (!raw.sourceCharId || !Array.isArray(parts) || parts.length < 2 || parts.length > 10) return null;
      if (!parts.every((s, i) => s?.name === String(i + 1).padStart(2, "0") &&
        Array.isArray(s.ids) && s.ids.length > 0 && s.ids.length <= 11 &&
        s.ids.every(id => typeof id === "string" && id.trim()) && new Set(s.ids).size === s.ids.length)) return null;
      if (parts.some((s, i) => s.ids.includes(parts[(i + 1) % parts.length].ids[0]))) return null;
      return {
        version: 1, mode: "follower", savedAt: Number(raw.savedAt) || 0,
        sourceAccountId: String(raw.sourceAccountId || ""), sourceAccountName: String(raw.sourceAccountName || ""),
        sourceCharId: String(raw.sourceCharId), sourceCharName: String(raw.sourceCharName || ""),
        label: "隊員巡迴（" + parts.reduce((n, s) => n + s.ids.length, 0) + " 站／" + parts.length + " 份）",
        segments: parts.map(s => ({ name: s.name, ids: [...s.ids] })),
      };
    }
    if (raw.mode === "delta") {
      if (!isPlainObject(raw.baseConfig) || !isPlainObject(raw.editedConfig)) return null;
      return {
        version: 1,
        mode: "delta",
        savedAt: Number(raw.savedAt) || 0,
        sourceAccountId: String(raw.sourceAccountId || ""),
        sourceAccountName: String(raw.sourceAccountName || ""),
        sourceCharName: String(raw.sourceCharName || ""),
        label: String(raw.label || "最近修改的差異"),
        changeBadges: Array.isArray(raw.changeBadges) ? raw.changeBadges.map(String) : [],
        baseConfig: clone(raw.baseConfig),
        editedConfig: clone(raw.editedConfig),
      };
    }
    if (raw.mode === "sections") {
      const sectionIds = expandSectionIds(raw.sectionIds);
      if (!sectionIds.length || !isPlainObject(raw.sourceConfig)) return null;
      return {
        version: 1,
        mode: "sections",
        savedAt: Number(raw.savedAt) || 0,
        sourceAccountId: String(raw.sourceAccountId || ""),
        sourceAccountName: String(raw.sourceAccountName || ""),
        sourceCharName: String(raw.sourceCharName || ""),
        label: String(raw.label || `已選 ${sectionIds.length} 個區塊`),
        sectionIds,
        sectionLabels: Array.isArray(raw.sectionLabels) && raw.sectionLabels.length
          ? raw.sectionLabels.map(String)
          : sectionIds.map((id) => SYNC_SECTIONS.find((s) => s.id === id)?.label || id),
        sourceConfig: clone(raw.sourceConfig),
      };
    }
    return null;
  }

  function buildClipboardApplyPlan(clipboard, targetEntries, syncMode = "active") {
    const clip = validateSyncClipboard(clipboard);
    if (!clip) {
      return (Array.isArray(targetEntries) ? targetEntries : []).map((entry) => ({
        charId: entry?.charId,
        charName: entry?.charName || "",
        commands: [],
        skippedReason: "記憶內容無效",
      }));
    }
    if (clip.mode === "follower") return targetEntries.map(entry => followerPlan(clip, entry));
    if (clip.mode === "delta") {
      return buildDeltaBatchSyncPlan(clip.baseConfig, clip.editedConfig, targetEntries, syncMode);
    }
    return buildBatchSyncPlan(clip.sourceConfig, targetEntries, clip.sectionIds, syncMode);
  }

  function formatIdDeltaBadge(baseArr, editedArr, unit = "項") {
    const bSet = new Set(uniqueIds(baseArr));
    const eSet = new Set(uniqueIds(editedArr));
    let added = 0;
    let removed = 0;
    for (const id of eSet) if (!bSet.has(id)) added += 1;
    for (const id of bSet) if (!eSet.has(id)) removed += 1;
    const parts = [];
    if (added) parts.push(`+${added}`);
    if (removed) parts.push(`-${removed}`);
    return parts.length ? `（${parts.join(" / ")} ${unit}）` : "";
  }

  const KEY_DISPLAY_LABELS = {
    lockMap: "掛機地圖",
    mapRotation: "地圖輪替",
    targets: "選怪條件",
    monsterRules: "怪物控制",
    lureCount: "引怪數量",
    mapOverrides: "單圖覆寫",
    hpPotion: "HP 藥水",
    spPotion: "SP 藥水",
    buffPotion: "輔助藥水",
    cureItems: "解異常道具",
    sit: "坐下回復",
    recovery: "回復順序",
    escape: "逃生設定",
    siegeThreshold: "圍攻隻數",
    autoReturnAfterWing: "蝴蝶回城重返",
    autoLoot: "自動撿取",
    lootFilter: "撿取過濾",
    lootRule: "按條件不撿",
    lootPriority: "優先撿取",
    rarePickup: "必撿進包",
    autoDiscard: "丟棄清單",
    autoSell: "回城賣出",
    autoStorage: "自動存倉",
    townBuy: "商店補貨",
    restock: "倉庫補給",
    autoBuy: "即買與箭筒",
    supplyWeightPercent: "回城負重門檻",
    autoRepair: "壞裝修理",
    autoIdentify: "自動鑑定",
    combat: "攻擊方式",
    autoBerserk: "狂怒狀態",
    partyAssist: "組隊協助",
    partyAssistNames: "協助對象",
    partyAssistSkipEscape: "協助不逃生",
    partySupport: "隊伍輔助",
    autoResumeAfterDeath: "死後自動復掛",
    deathLimit: "連續死亡停止",
    stopOnOverweight: "超重停止",
    stopOnNoIncome: "無收益停止",
    stopAtLv: "等級停止",
    skills: "掛機技能",
    duel: "切磋技能",
    equipRules: "換裝規則",
    homun: "人工生命體",
    pet: "寵物設定",
    statsAddAuto: "自動配點",
    macros: "事件巨集",
    profileSwitch: "自動切配置",
  };

  function describeConfigDiff(baseConfig, editedConfig, options = {}) {
    const base = isPlainObject(baseConfig) ? baseConfig : {};
    const edited = isPlainObject(editedConfig) ? editedConfig : {};
    const mapLabelFn = typeof options.mapLabel === "function" ? options.mapLabel : (id) => id;
    const diff = diffConfigPaths(base, edited);
    if (!diff.changedKeys.length) return [];
    const items = [];
    for (const k of diff.changedKeys) {
      const label = KEY_DISPLAY_LABELS[k] || k;
      if (k === "autoDiscard" || k === "autoSell" || k === "rarePickup" || k === "cureItems") {
        items.push(`${label}${formatIdDeltaBadge(base[k], edited[k], "項")}`);
      } else if (k === "autoStorage") {
        const idNote = formatIdDeltaBadge(base.autoStorage?.items, edited.autoStorage?.items, "項");
        items.push(`${label}${idNote}`);
      } else if (k === "lootFilter") {
        const idNote = formatIdDeltaBadge(base.lootFilter?.items, edited.lootFilter?.items, "項");
        items.push(`${label}${idNote}`);
      } else if (k === "lootPriority") {
        const idNote = formatIdDeltaBadge(base.lootPriority?.items, edited.lootPriority?.items, "項");
        items.push(`${label}${idNote}`);
      } else if (k === "townBuy" || k === "restock") {
        const bIds = (base[k] || []).map((r) => r?.itemId);
        const eIds = (edited[k] || []).map((r) => r?.itemId);
        const idNote = formatIdDeltaBadge(bIds, eIds, "項");
        items.push(`${label}${idNote}`);
      } else if (k === "monsterRules") {
        const bIds = (base.monsterRules || []).map((r) => r?.monsterId);
        const eIds = (edited.monsterRules || []).map((r) => r?.monsterId);
        const idNote = formatIdDeltaBadge(bIds, eIds, "隻");
        items.push(`${label}${idNote}`);
      } else if (k === "mapOverrides") {
        const changedMaps = [];
        const allMaps = new Set();
        for (const o of (base.mapOverrides || [])) (o?.maps || []).forEach((m) => allMaps.add(m));
        for (const o of (edited.mapOverrides || [])) (o?.maps || []).forEach((m) => allMaps.add(m));
        for (const mid of allMaps) {
          const bEntry = getMapOverrideEntry(base, mid);
          const eEntry = getMapOverrideEntry(edited, mid);
          const strip = (e) => { if (!e) return null; const { maps: _m, ...r } = e; return r; };
          if (!deepEqual(strip(bEntry), strip(eEntry))) changedMaps.push(mapLabelFn(mid));
        }
        items.push(changedMaps.length
          ? `${label}（${changedMaps.slice(0, 2).join("、")}${changedMaps.length > 2 ? ` 等 ${changedMaps.length} 張` : ""}）`
          : label);
      } else {
        items.push(label);
      }
    }
    return items;
  }

  function buildBatchSyncPlan(sourceConfig, targetEntries, sectionIds, syncMode = "live") {
    const cleanSections = expandSectionIds(sectionIds);
    return (Array.isArray(targetEntries) ? targetEntries : []).map((entry) => {
      const charId = String(entry.charId ?? entry.id ?? "");
      const charName = String(entry.charName ?? entry.name ?? charId);
      const snap = entry.snapshot;
      if (!snap || !isPlainObject(snap.config)) {
        return { charId, charName, commands: [], syncedProfiles: [], skippedReason: "尚未讀取角色設定" };
      }
      if (!cleanSections.length) {
        return { charId, charName, commands: [], syncedProfiles: [], skippedReason: "未勾選任何同步區塊" };
      }
      if (syncMode === "named") return namedProfilePlan(entry, config => mergeSectionKeys(config, sourceConfig, cleanSections));
      const nextLive = mergeSectionKeys(snap.config, sourceConfig, cleanSections);
      const commands = [{ type: "updateConfig", config: nextLive }];
      const targets = resolveTargetProfiles(snap, syncMode);
      const syncedProfiles = [];
      for (const prof of targets) {
        const nextProf = mergeSectionKeys(prof.config || {}, sourceConfig, cleanSections);
        commands.push({ type: "profileSave", name: prof.name, config: nextProf });
        syncedProfiles.push(prof.name);
      }
      return { charId, charName, commands, syncedProfiles, skippedReason: "" };
    });
  }

  // Mutation helpers
  function toggleIdInList(list, itemId) {
    const id = Number(itemId);
    if (!Number.isInteger(id) || id <= 0) return uniqueIds(list);
    const cur = uniqueIds(list);
    return cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
  }

  function upsertRestockRule(list, itemId, below, qty, extra = null) {
    const id = Number(itemId);
    if (!Number.isInteger(id) || id <= 0) return Array.isArray(list) ? clone(list) : [];
    const cleanBelow = clampInt(below, 1, 30000, 10);
    const cleanQty = clampInt(qty, cleanBelow, 30000, Math.max(cleanBelow, 100));
    const cur = Array.isArray(list) ? clone(list) : [];
    const idx = cur.findIndex((r) => r && Number(r.itemId) === id);
    const nextRow = idx >= 0
      ? { ...cur[idx], itemId: id, below: cleanBelow, qty: cleanQty }
      : { itemId: id, below: cleanBelow, qty: cleanQty };
    if (extra && Object.prototype.hasOwnProperty.call(extra, "pack")) {
      if (extra.pack === null || extra.pack === undefined) {
        delete nextRow.pack;
      } else if (hasArrowQuiver(id)) {
        nextRow.pack = clampInt(extra.pack, 0, 30000, 0);
      }
    }
    if (idx >= 0) cur[idx] = nextRow;
    else cur.push(nextRow);
    return cur;
  }

  function removeRestockRule(list, itemId) {
    const id = Number(itemId);
    return (Array.isArray(list) ? list : []).filter((r) => r && Number(r.itemId) !== id).map(clone);
  }

  function upsertGemRule(gems, itemId, below, upTo) {
    const id = Number(itemId);
    if (![715, 716, 717].includes(id)) return Array.isArray(gems) ? clone(gems) : [];
    const cleanBelow = clampInt(below, 1, 30000, 20);
    const cleanUpTo = clampInt(upTo, cleanBelow, 30000, Math.max(cleanBelow, 100));
    const cur = Array.isArray(gems) ? clone(gems) : [];
    const idx = cur.findIndex((g) => g && Number(g.itemId) === id);
    if (idx >= 0) cur[idx] = { itemId: id, below: cleanBelow, upTo: cleanUpTo };
    else cur.push({ itemId: id, below: cleanBelow, upTo: cleanUpTo });
    return cur;
  }

  function removeGemRule(gems, itemId) {
    const id = Number(itemId);
    return (Array.isArray(gems) ? gems : []).filter((g) => g && Number(g.itemId) !== id).map(clone);
  }

  function setStorageKeep(keepObj, itemId, qty) {
    const next = isPlainObject(keepObj) ? clone(keepObj) : {};
    const id = Number(itemId);
    const n = clampInt(qty, 0, 30000, 0);
    if (n > 0) next[id] = n;
    else delete next[id];
    return Object.keys(next).length ? next : undefined;
  }

  function upsertMonsterRule(list, rule) {
    const monsterId = Number(rule?.monsterId);
    if (!Number.isInteger(monsterId) || monsterId <= 0) return Array.isArray(list) ? clone(list) : [];
    const action = ["attack", "priority", "defend", "lure", "ignore"].includes(rule.action) ? rule.action : "attack";
    const escape = ["sight", "attacked", "afterTarget"].includes(rule.escape) ? rule.escape : undefined;
    const cur = Array.isArray(list) ? clone(list) : [];
    const idx = cur.findIndex((r) => r && Number(r.monsterId) === monsterId);
    const prev = idx >= 0 ? cur[idx] : {};
    const next = { ...prev, monsterId, action };
    if (escape) next.escape = escape; else delete next.escape;
    if (rule.weight !== undefined) {
      const w = Math.round(Number(rule.weight) * 10) / 10;
      if (Number.isFinite(w) && w !== 1 && w >= 0 && w <= 10) next.weight = w;
      else delete next.weight;
    }
    if (rule.minBaseLv !== undefined) {
      const lv = clampInt(rule.minBaseLv, 0, 99, 0);
      if (lv > 0) next.minBaseLv = lv; else delete next.minBaseLv;
    }
    if (rule.hpAbove !== undefined) {
      const hp = clampInt(rule.hpAbove, 0, 100, 0);
      if (hp > 0) next.hpAbove = hp; else delete next.hpAbove;
    }
    if (rule.spAbove !== undefined) {
      const sp = clampInt(rule.spAbove, 0, 100, 0);
      if (sp > 0) next.spAbove = sp; else delete next.spAbove;
    }
    if (idx >= 0) cur[idx] = next;
    else if (cur.length < 200) cur.push(next);
    return cur;
  }

  function removeMonsterRule(list, monsterId) {
    const id = Number(monsterId);
    return (Array.isArray(list) ? list : []).filter((r) => r && Number(r.monsterId) !== id).map(clone);
  }

  function applyMonsterControlPatch(list, monsterId, patch = {}) {
    const id = Number(monsterId);
    if (!Number.isInteger(id) || id <= 0) return Array.isArray(list) ? clone(list) : [];
    const cur = Array.isArray(list) ? clone(list) : [];
    const prev = cur.find((r) => r && Number(r.monsterId) === id);

    // Clicking "預設" (action === "") clears the rule if no escape/weight/advanced threshold remains
    const nextEscape = patch.escape !== undefined ? (patch.escape || undefined) : prev?.escape;
    const nextWeight = patch.weight !== undefined ? Number(patch.weight) : (prev?.weight ?? 1);
    const nextMinLv = patch.minBaseLv !== undefined ? clampInt(patch.minBaseLv, 0, 99, 0) : (prev?.minBaseLv || 0);
    const nextHpAbove = patch.hpAbove !== undefined ? clampInt(patch.hpAbove, 0, 100, 0) : (prev?.hpAbove || 0);
    const nextSpAbove = patch.spAbove !== undefined ? clampInt(patch.spAbove, 0, 100, 0) : (prev?.spAbove || 0);

    const hasNonDefaultMeta = Boolean(
      nextEscape
      || (Number.isFinite(nextWeight) && Math.round(nextWeight * 10) / 10 !== 1)
      || nextMinLv > 0
      || nextHpAbove > 0
      || nextSpAbove > 0
    );

    if (patch.action === "") {
      if (!hasNonDefaultMeta) return removeMonsterRule(cur, id);
      return upsertMonsterRule(cur, {
        monsterId: id,
        action: "attack",
        escape: nextEscape,
        weight: nextWeight,
        minBaseLv: nextMinLv,
        hpAbove: nextHpAbove,
        spAbove: nextSpAbove,
      });
    }

    const nextAction = patch.action !== undefined ? patch.action : (prev?.action || "attack");
    return upsertMonsterRule(cur, {
      monsterId: id,
      action: nextAction,
      escape: nextEscape,
      weight: nextWeight,
      minBaseLv: nextMinLv,
      hpAbove: nextHpAbove,
      spAbove: nextSpAbove,
    });
  }

  function applyBatchMonsterPreset(list, monsters, preset) {
    let next = Array.isArray(list) ? clone(list) : [];
    const items = Array.isArray(monsters) ? monsters : [];
    if (preset === "no_escape") {
      const ids = new Set(items.map(m => Number(m.id)));
      for (const rule of next) {
        if (ids.has(Number(rule.monsterId))) delete rule.escape;
      }
      return next;
    }
    if (preset === "clear") {
      const idSet = new Set(items.map((m) => Number(m.id)));
      return next.filter((r) => !idSet.has(Number(r.monsterId)));
    }
    for (const m of items) {
      const id = Number(m?.id);
      if (!id) continue;
      const isBoss = m.boss === "mvp" || m.boss === "boss" || m.kind === "mvp" || m.kind === "boss";
      if (preset === "all_sight") {
        next = applyMonsterControlPatch(next, id, { escape: "sight" });
      } else if (preset === "skip_all") {
        next = applyMonsterControlPatch(next, id, { action: "defend", escape: "" });
      } else if (preset === "normal_after_target") {
        if (!isBoss) next = applyMonsterControlPatch(next, id, { escape: "afterTarget" });
      } else if (preset === "mvp_escape") {
        if (isBoss) next = applyMonsterControlPatch(next, id, { action: "defend", escape: "sight" });
      } else if (preset === "mvp_skip") {
        if (isBoss) next = applyMonsterControlPatch(next, id, { action: "defend", escape: "" });
      } else if (preset === "all_priority") {
        next = applyMonsterControlPatch(next, id, { action: "priority" });
      } else if (preset === "all_defend" || preset === "assist_only") {
        next = applyMonsterControlPatch(next, id, { action: "defend" });
      } else if (preset === "lure_mode") {
        if (!isBoss) next = applyMonsterControlPatch(next, id, { action: "lure" });
      }
    }
    return next;
  }

  function getMapOverrideEntry(cfg, mapId) {
    const mid = String(mapId || "").trim();
    if (!mid || !Array.isArray(cfg?.mapOverrides)) return null;
    return cfg.mapOverrides.find((o) => Array.isArray(o?.maps) && o.maps.includes(mid)) || null;
  }

  function hasMapOverrideContent(entry) {
    if (!entry || typeof entry !== "object") return false;
    return Boolean(
      entry.lootFilter
      || entry.lootPriority
      || Array.isArray(entry.rarePickup)
      || (Array.isArray(entry.monsterRules) && entry.monsterRules.length)
    );
  }

  function patchMapOverrideLoot(cfg, mapId, mutator) {
    const mid = String(mapId || "").trim();
    if (!mid) return { ok: false, reason: "no_map" };
    if (!Array.isArray(cfg.mapOverrides)) cfg.mapOverrides = [];
    const idx = cfg.mapOverrides.findIndex((o) => Array.isArray(o?.maps) && o.maps.includes(mid));

    if (idx >= 0) {
      const entry = cfg.mapOverrides[idx];
      if (entry.maps.length > 1) {
        if (cfg.mapOverrides.length >= 12) {
          return { ok: false, reason: "limit_reached" };
        }
        // Check if mutation actually creates content before splitting
        const probe = clone(entry);
        probe.maps = [mid];
        mutator(probe);
        if (!hasMapOverrideContent(probe)) {
          entry.maps = entry.maps.filter((m) => m !== mid);
          return { ok: true };
        }
        entry.maps = entry.maps.filter((m) => m !== mid);
        cfg.mapOverrides.splice(idx + 1, 0, probe);
        return { ok: true };
      }
      mutator(entry);
      if (!hasMapOverrideContent(entry)) cfg.mapOverrides.splice(idx, 1);
      return { ok: true };
    }
    const fresh = { maps: [mid] };
    mutator(fresh);
    if (!hasMapOverrideContent(fresh)) return { ok: true };
    if (cfg.mapOverrides.length >= 12) {
      return { ok: false, reason: "limit_reached" };
    }
    cfg.mapOverrides.push(fresh);
    return { ok: true };
  }

  function getMapOverrideMonsterRules(cfg, mapId) {
    const mid = String(mapId || "").trim();
    if (!mid || !Array.isArray(cfg?.mapOverrides)) return [];
    const hit = cfg.mapOverrides.find((o) => Array.isArray(o?.maps) && o.maps.includes(mid));
    return Array.isArray(hit?.monsterRules) ? hit.monsterRules : [];
  }

  function setMapOverrideMonsterRules(cfg, mapId, nextRules) {
    const mid = String(mapId || "").trim();
    if (!mid) return { ok: false, reason: "no_map" };
    if (!Array.isArray(cfg.mapOverrides)) cfg.mapOverrides = [];
    const cleanRules = Array.isArray(nextRules) ? clone(nextRules).slice(0, 40) : [];
    const idx = cfg.mapOverrides.findIndex((o) => Array.isArray(o?.maps) && o.maps.includes(mid));

    if (idx >= 0) {
      const entry = cfg.mapOverrides[idx];
      if (entry.maps.length > 1) {
        if (cleanRules.length && cfg.mapOverrides.length >= 12) {
          return { ok: false, reason: "limit_reached" };
        }
        // Split this map out cleanly so edits don't accidentally alter sibling maps
        entry.maps = entry.maps.filter((m) => m !== mid);
        if (cleanRules.length) {
          const cloned = clone(entry);
          cloned.maps = [mid];
          cloned.monsterRules = cleanRules;
          cfg.mapOverrides.splice(idx + 1, 0, cloned);
        }
        return { ok: true };
      }
      if (cleanRules.length) {
        entry.monsterRules = cleanRules;
      } else {
        delete entry.monsterRules;
        if (!hasMapOverrideContent(entry)) cfg.mapOverrides.splice(idx, 1);
      }
      return { ok: true };
    }
    if (!cleanRules.length) return { ok: true };
    if (cfg.mapOverrides.length >= 12) {
      return { ok: false, reason: "limit_reached" };
    }
    cfg.mapOverrides.push({ maps: [mid], monsterRules: cleanRules });
    return { ok: true };
  }

  function removeMapOverrideForMap(cfg, mapId) {
    const mid = String(mapId || "").trim();
    if (!mid || !Array.isArray(cfg?.mapOverrides)) return false;
    const idx = cfg.mapOverrides.findIndex((o) => Array.isArray(o?.maps) && o.maps.includes(mid));
    if (idx < 0) return false;
    const entry = cfg.mapOverrides[idx];
    if (entry.maps.length > 1) {
      entry.maps = entry.maps.filter((m) => m !== mid);
    } else {
      cfg.mapOverrides.splice(idx, 1);
    }
    return true;
  }

  function listConfiguredMapOverrides(cfg) {
    const list = Array.isArray(cfg?.mapOverrides) ? cfg.mapOverrides : [];
    const seen = new Set();
    const out = [];
    for (const entry of list) {
      if (!entry || !Array.isArray(entry.maps)) continue;
      const monsterCount = Array.isArray(entry.monsterRules) ? entry.monsterRules.length : 0;
      const lootCount = (Array.isArray(entry.rarePickup) ? entry.rarePickup.length : 0)
        + (Array.isArray(entry.lootPriority?.items) ? entry.lootPriority.items.length : 0)
        + (Array.isArray(entry.lootFilter?.items) ? entry.lootFilter.items.length : 0)
        + (entry.lootPriority?.rare ? 1 : 0)
        + (entry.lootFilter?.skipRare ? 1 : 0);
      const hasLoot = Boolean(entry.lootFilter || entry.lootPriority || (Array.isArray(entry.rarePickup) && entry.rarePickup.length));
      const hasMonsters = monsterCount > 0;
      if (!hasMonsters && !hasLoot) continue;
      for (const mapId of entry.maps) {
        const mid = String(mapId || "").trim();
        if (!mid || seen.has(mid)) continue;
        seen.add(mid);
        out.push({ mapId: mid, monsterCount, lootCount, hasMonsters, hasLoot });
      }
    }
    return out;
  }

  function clearMapOverrideSection(cfg, mapId, section = "all") {
    const mid = String(mapId || "").trim();
    if (!mid || !Array.isArray(cfg?.mapOverrides)) return { ok: false, reason: "missing" };
    if (section === "all") {
      return { ok: removeMapOverrideForMap(cfg, mid) };
    }
    if (section === "loot") {
      return patchMapOverrideLoot(cfg, mid, (entry) => {
        delete entry.lootFilter;
        delete entry.lootPriority;
        delete entry.rarePickup;
      });
    }
    // section === "monsters"
    const idx = cfg.mapOverrides.findIndex((o) => Array.isArray(o?.maps) && o.maps.includes(mid));
    if (idx < 0) return { ok: true };
    const entry = cfg.mapOverrides[idx];
    if (entry.maps.length > 1) {
      const probe = clone(entry);
      probe.maps = [mid];
      delete probe.monsterRules;
      if (!hasMapOverrideContent(probe)) {
        entry.maps = entry.maps.filter((m) => m !== mid);
        return { ok: true };
      }
      if (cfg.mapOverrides.length >= 12) return { ok: false, reason: "limit_reached" };
      entry.maps = entry.maps.filter((m) => m !== mid);
      cfg.mapOverrides.splice(idx + 1, 0, probe);
      return { ok: true };
    }
    delete entry.monsterRules;
    if (!hasMapOverrideContent(entry)) cfg.mapOverrides.splice(idx, 1);
    return { ok: true };
  }

  function clearAllMapOverrideSections(cfg, section = "all") {
    if (!Array.isArray(cfg?.mapOverrides) || !cfg.mapOverrides.length) return 0;
    const before = listConfiguredMapOverrides(cfg);
    if (section === "all") {
      cfg.mapOverrides = [];
      return before.length;
    }
    let clearedMaps = 0;
    const next = [];
    for (const entry of cfg.mapOverrides) {
      if (!entry || !Array.isArray(entry.maps)) continue;
      const copy = clone(entry);
      if (section === "monsters") {
        if (Array.isArray(copy.monsterRules) && copy.monsterRules.length) {
          clearedMaps += copy.maps.length;
          delete copy.monsterRules;
        }
      } else if (section === "loot") {
        if (copy.lootFilter || copy.lootPriority || (Array.isArray(copy.rarePickup) && copy.rarePickup.length)) {
          clearedMaps += copy.maps.length;
          delete copy.lootFilter;
          delete copy.lootPriority;
          delete copy.rarePickup;
        }
      }
      if (hasMapOverrideContent(copy)) next.push(copy);
    }
    cfg.mapOverrides = next;
    return clearedMaps;
  }

  // ============================================================================
  // 15B. Local Extension Stash & Swap for Map Overrides (Bypass 12-slot cap)
  // ============================================================================
  const MAP_OVERRIDE_STASH_KEY = "pq_map_override_stash_v1";
  const MAP_OVERRIDE_STASH_MAX = 200;
  const MAP_OVERRIDES_MAX = 12;
  const VALID_MONSTER_ACTIONS = new Set(["attack", "priority", "defend", "lure"]);
  const VALID_MONSTER_ESCAPES = new Set(["sight", "attacked", "afterTarget"]);

  function sanitizeMapOverrideEntry(entry, { allowEmpty = false } = {}) {
    if (!entry || typeof entry !== "object") return null;
    const rawMaps = Array.isArray(entry.maps) ? entry.maps : [];
    const maps = [];
    const seenMaps = new Set();
    for (const m of rawMaps) {
      const mid = String(m || "").trim();
      if (!mid || !/^[a-z0-9_]{1,30}$/.test(mid) || seenMaps.has(mid)) continue;
      seenMaps.add(mid);
      maps.push(mid);
      if (maps.length >= MAP_OVERRIDES_MAX) break;
    }
    if (!maps.length) return null;

    const out = { maps };
    const f = entry.lootFilter;
    if (f && typeof f === "object" && (f.mode === "only" || f.mode === "except")) {
      out.lootFilter = {
        mode: f.mode,
        items: uniqueIds(f.items || []).slice(0, OVERRIDE_LOOT_MAX),
        ...(f.skipRare ? { skipRare: true } : {}),
      };
    }
    const p = entry.lootPriority;
    if (p && typeof p === "object") {
      out.lootPriority = {
        ...(p.rare ? { rare: true } : {}),
        items: uniqueIds(p.items || []).slice(0, OVERRIDE_PICK_MAX),
      };
    }
    if (Array.isArray(entry.rarePickup)) {
      out.rarePickup = uniqueIds(entry.rarePickup).slice(0, OVERRIDE_PICK_MAX);
    }
    if (Array.isArray(entry.monsterRules)) {
      const seenMon = new Set();
      const rules = [];
      for (const r of entry.monsterRules) {
        const monId = Number(r?.monsterId);
        if (!Number.isInteger(monId) || monId <= 0 || seenMon.has(monId)) continue;
        if (!VALID_MONSTER_ACTIONS.has(r?.action)) continue;
        seenMon.add(monId);
        const rule = { monsterId: monId, action: r.action };
        if (r.escape && VALID_MONSTER_ESCAPES.has(r.escape)) rule.escape = r.escape;
        if (r.weight !== undefined && r.weight !== 1 && Number.isFinite(Number(r.weight))) {
          rule.weight = Math.min(10, Math.max(0, Math.round(Number(r.weight) * 10) / 10));
        }
        if (r.minBaseLv) rule.minBaseLv = clampInt(r.minBaseLv, 1, 99, 1);
        if (r.hpAbove) rule.hpAbove = clampInt(r.hpAbove, 1, 100, 1);
        if (r.spAbove) rule.spAbove = clampInt(r.spAbove, 1, 100, 1);
        rules.push(rule);
        if (rules.length >= 40) break;
      }
      if (rules.length) out.monsterRules = rules;
    }
    if (!allowEmpty && !hasMapOverrideContent(out)) return null;
    return out;
  }

  function summarizeMapOverrideEntry(entry, mapNameFn = (id) => id) {
    const maps = Array.isArray(entry?.maps) ? entry.maps.filter(Boolean) : [];
    const mapNames = maps.map((m) => String(mapNameFn(m) || m));
    const monsterCount = Array.isArray(entry?.monsterRules) ? entry.monsterRules.length : 0;
    const rareCount = Array.isArray(entry?.rarePickup) ? entry.rarePickup.length : 0;
    const prioCount = Array.isArray(entry?.lootPriority?.items) ? entry.lootPriority.items.length : 0;
    const prioRare = Boolean(entry?.lootPriority?.rare);
    const filterCount = Array.isArray(entry?.lootFilter?.items) ? entry.lootFilter.items.length : 0;
    const filterMode = entry?.lootFilter?.mode || "";
    const lootCount = rareCount + prioCount + filterCount + (prioRare ? 1 : 0) + (entry?.lootFilter?.skipRare ? 1 : 0);
    const hasLoot = Boolean(entry?.lootFilter || entry?.lootPriority || rareCount > 0);
    const hasMonsters = monsterCount > 0;
    const tags = [];
    if (hasMonsters) tags.push(`怪${monsterCount}`);
    if (rareCount) tags.push(`必撿${rareCount}`);
    if (prioCount || prioRare) tags.push(`優先${prioCount}${prioRare ? "+稀" : ""}`);
    if (filterMode === "only") tags.push(`只撿${filterCount}`);
    else if (filterMode === "except") tags.push(filterCount ? `不撿${filterCount}` : "全撿");
    return { maps, mapNames, monsterCount, lootCount, hasMonsters, hasLoot, tags };
  }

  function extractMapOverrideForStash(cfg, mapId) {
    const mid = String(mapId || "").trim();
    if (!mid || !Array.isArray(cfg?.mapOverrides)) return null;
    const hit = cfg.mapOverrides.find((o) => Array.isArray(o?.maps) && o.maps.includes(mid));
    if (!hit) return null;
    return sanitizeMapOverrideEntry({ ...clone(hit), maps: [mid] });
  }

  function extractMapOverrideEntryAt(cfg, index) {
    if (!Array.isArray(cfg?.mapOverrides) || index < 0 || index >= cfg.mapOverrides.length) return null;
    return sanitizeMapOverrideEntry(clone(cfg.mapOverrides[index]));
  }

  function normalizeMapOverrideStash(raw) {
    if (!Array.isArray(raw)) return [];
    const seenIds = new Set();
    const out = [];
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const entry = sanitizeMapOverrideEntry(item.entry || item);
      if (!entry) continue;
      let id = String(item.id || "").trim();
      if (!id || seenIds.has(id)) {
        id = `ov_${Number(item.savedAt) || Date.now()}_${out.length}`;
      }
      seenIds.add(id);
      const customLabel = String(item.customLabel || "").trim().slice(0, 40);
      const label = String(item.label || "").trim().slice(0, 60);
      const charName = String(item.charName || "").trim().slice(0, 40);
      const savedAt = Number.isFinite(Number(item.savedAt)) ? Number(item.savedAt) : Date.now();
      out.push({
        id,
        label,
        customLabel,
        maps: entry.maps.slice(),
        entry,
        charName,
        savedAt,
      });
      if (out.length >= MAP_OVERRIDE_STASH_MAX) break;
    }
    out.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0));
    return out;
  }

  function mapsSignature(maps) {
    return (Array.isArray(maps) ? maps : []).map((m) => String(m || "").trim()).filter(Boolean).sort().join(",");
  }

  function upsertMapOverrideStash(stashList, entry, opts = {}) {
    const clean = sanitizeMapOverrideEntry(entry);
    const base = normalizeMapOverrideStash(stashList);
    if (!clean) return { ok: false, reason: "empty", list: base };
    const now = Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now();
    const customLabel = String(opts.customLabel || "").trim().slice(0, 40);
    const label = String(opts.label || "").trim().slice(0, 60);
    const charName = String(opts.charName || "").trim().slice(0, 40);
    const replaceSameMaps = opts.replaceSameMaps !== false;
    const sig = mapsSignature(clean.maps);

    let matchIdx = -1;
    if (opts.id) {
      matchIdx = base.findIndex((it) => it.id === opts.id);
    } else if (replaceSameMaps && !customLabel) {
      matchIdx = base.findIndex((it) => !it.customLabel && mapsSignature(it.maps) === sig);
    } else if (replaceSameMaps && customLabel) {
      matchIdx = base.findIndex((it) => it.customLabel === customLabel && mapsSignature(it.maps) === sig);
    }

    const next = base.slice();
    let updated = false;
    let savedItem;
    if (matchIdx >= 0) {
      const prev = next[matchIdx];
      savedItem = {
        ...prev,
        label: label || prev.label || "",
        customLabel: customLabel || prev.customLabel || "",
        maps: clean.maps.slice(),
        entry: clean,
        charName: charName || prev.charName || "",
        savedAt: now,
      };
      next.splice(matchIdx, 1);
      next.unshift(savedItem);
      updated = true;
    } else {
      const rand = Math.random().toString(36).slice(2, 7);
      savedItem = {
        id: `ov_${now}_${rand}`,
        label,
        customLabel,
        maps: clean.maps.slice(),
        entry: clean,
        charName,
        savedAt: now,
      };
      next.unshift(savedItem);
    }
    if (next.length > MAP_OVERRIDE_STASH_MAX) next.length = MAP_OVERRIDE_STASH_MAX;
    return { ok: true, item: savedItem, updated, list: next };
  }

  function renameMapOverrideStash(stashList, id, nextCustomLabel) {
    const base = normalizeMapOverrideStash(stashList);
    const idx = base.findIndex((it) => it.id === id);
    if (idx < 0) return { ok: false, list: base };
    const next = base.slice();
    next[idx] = {
      ...next[idx],
      customLabel: String(nextCustomLabel || "").trim().slice(0, 40),
    };
    return { ok: true, item: next[idx], list: next };
  }

  function removeFromMapOverrideStash(stashList, id) {
    const base = normalizeMapOverrideStash(stashList);
    const next = base.filter((it) => it.id !== id);
    return { ok: next.length !== base.length, list: next };
  }

  function applyStashedMapOverride(cfg, stashRecordOrEntry, opts = {}) {
    const incoming = sanitizeMapOverrideEntry(stashRecordOrEntry?.entry || stashRecordOrEntry);
    if (!incoming) return { ok: false, reason: "invalid" };
    const origList = Array.isArray(cfg?.mapOverrides) ? clone(cfg.mapOverrides) : [];
    const incomingSet = new Set(incoming.maps);
    let replacedSameMap = false;

    const working = [];
    for (const o of origList) {
      if (!o || !Array.isArray(o.maps)) continue;
      const overlap = o.maps.some((m) => incomingSet.has(m));
      if (overlap) {
        replacedSameMap = true;
        const remain = o.maps.filter((m) => !incomingSet.has(m));
        if (remain.length) working.push({ ...o, maps: remain });
      } else {
        working.push(o);
      }
    }

    let displacedEntry = null;
    if (working.length >= MAP_OVERRIDES_MAX) {
      const swapOutMapId = String(opts.swapOutMapId || "").trim();
      const swapOutIndex = Number.isInteger(opts.swapOutIndex) ? opts.swapOutIndex : -1;
      let targetIdx = -1;
      if (swapOutMapId) {
        targetIdx = working.findIndex((o) => Array.isArray(o.maps) && o.maps.includes(swapOutMapId));
      } else if (swapOutIndex >= 0 && swapOutIndex < working.length) {
        targetIdx = swapOutIndex;
      }
      if (targetIdx < 0) {
        return { ok: false, reason: "limit_reached", count: origList.length };
      }
      // Always remove the whole entry to guarantee a slot is freed, and return it so caller auto-stashes it
      displacedEntry = sanitizeMapOverrideEntry(working[targetIdx]);
      working.splice(targetIdx, 1);
    }

    if (working.length >= MAP_OVERRIDES_MAX) {
      return { ok: false, reason: "limit_reached", count: origList.length };
    }
    working.push(incoming);
    cfg.mapOverrides = working;
    return {
      ok: true,
      displacedEntry,
      replacedSameMap,
      entry: incoming,
      count: working.length,
    };
  }

  function stashAndReleaseMapOverride(cfg, mapId, stashList, opts = {}) {
    const mid = String(mapId || "").trim();
    const base = normalizeMapOverrideStash(stashList);
    if (!mid || !Array.isArray(cfg?.mapOverrides)) {
      return { ok: false, reason: "missing", list: base };
    }
    const idx = cfg.mapOverrides.findIndex((o) => Array.isArray(o?.maps) && o.maps.includes(mid));
    if (idx < 0) return { ok: false, reason: "missing", list: base };
    const existing = cfg.mapOverrides[idx];
    const releaseWhole = Boolean(opts.wholeGroup) || existing.maps.length <= 1;
    const toStash = releaseWhole
      ? sanitizeMapOverrideEntry(clone(existing))
      : sanitizeMapOverrideEntry({ ...clone(existing), maps: [mid] });
    if (!toStash) {
      removeMapOverrideForMap(cfg, mid);
      return { ok: false, reason: "empty", list: base };
    }
    const up = upsertMapOverrideStash(base, toStash, opts);
    if (!up.ok) return { ok: false, reason: up.reason, list: base };
    const releasedMaps = releaseWhole ? existing.maps.slice() : [mid];
    if (releaseWhole) {
      cfg.mapOverrides.splice(idx, 1);
    } else {
      removeMapOverrideForMap(cfg, mid);
    }
    return { ok: true, item: up.item, updated: up.updated, list: up.list, releasedMaps };
  }

  function stashAllMapOverrides(cfg, stashList, opts = {}) {
    let list = normalizeMapOverrideStash(stashList);
    const entries = Array.isArray(cfg?.mapOverrides) ? cfg.mapOverrides : [];
    let count = 0;
    const baseNow = Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now();
    entries.forEach((entry, i) => {
      const clean = sanitizeMapOverrideEntry(entry);
      if (!clean) return;
      const label = typeof opts.labelFor === "function" ? opts.labelFor(clean) : "";
      const res = upsertMapOverrideStash(list, clean, {
        charName: opts.charName || "",
        label,
        now: baseNow + i,
        replaceSameMaps: true,
      });
      if (res.ok) {
        list = res.list;
        count += 1;
      }
    });
    return { ok: count > 0, count, list };
  }

  function ensureMapRotation(cfg) {
    if (!isPlainObject(cfg.mapRotation)) {
      cfg.mapRotation = {
        enabled: false,
        maps: [],
        bossWait: true,
        bossWaitMin: 10,
        leaveAfterMvp: false,
        stayForMvp: false,
        stayForMvpMin: 10,
        skipMvpDown: false,
      };
    }
    if (!Array.isArray(cfg.mapRotation.maps)) cfg.mapRotation.maps = [];
    return cfg.mapRotation;
  }

  function needsChain(cfg) {
    const maps = cfg?.mapRotation?.maps || [];
    return maps.length > 12 || new Set(maps.map(s => s.mapId)).size < maps.length;
  }

  function appendMacroCopy(macros, source) {
    if (!Array.isArray(macros) || macros.length >= 10) throw new Error("已達 10 條巨集上限");
    if (!isPlainObject(source) || !Array.isArray(source.steps)) throw new Error("請先複製一條巨集");
    const copy = clone(source);
    const names = new Set(macros.map(m => m.name));
    const original = String(copy.name || "巨集").trim() || "巨集";
    copy.name = original.slice(0, 40);
    for (let n = 1; names.has(copy.name); n++) {
      const prefix = n === 1 ? "副本・" : "副本" + n + "・";
      copy.name = prefix + original.slice(0, 40 - prefix.length);
    }
    macros.push(copy);
    return copy;
  }

  function isHandoff(m) {
    return m?.name?.startsWith("輪替交接_") && m.steps?.[0]?.do === "profile";
  }

  function rotationPartySize(data, charId) {
    if (data?.party === null) return 1;
    const party = data?.party;
    if (!Array.isArray(party?.members) || !party.members.length || party.leaderId == null ||
        party.members.some(m => m?.id == null)) throw new Error(data?.error?.message || (typeof data?.error === "string" && data.error) || "無法確認隊伍名單");
    if (String(party.leaderId) !== String(charId)) throw new Error("目前角色不是隊長，請切換到隊長產生巡迴");
    const size = new Set([String(charId), ...party.members.map(m => String(m.id))]).size;
    if (size > 12) throw new Error("隊伍人數超過 12 人");
    return size;
  }

  function leaderHandoff(name, mapId, partySize) {
    return {
      name: ("輪替交接_" + name + "_" + mapId).slice(0, 40),
      cooldownSec: 5, cond: { maps: [mapId], ...(partySize > 1 ? { partyAtLeast: partySize - 1 } : {}) },
      steps: [{ do: "profile", name }],
    };
  }

  function rotationPlan(cfg, profiles = [], partySize = 1) {
    if (!Number.isInteger(partySize) || partySize < 1 || partySize > 12) throw new Error("隊伍人數須為 1～12 人");
    const stops = cfg.mapRotation.maps;
    const n = stops.length;
    if (!cfg.mapRotation.enabled) throw new Error("多配置巡迴請先啟用輪替。");
    if (n > 110) throw new Error("巡迴最多 110 站。");
    const macros = (cfg.macros || []).filter(m => !isHandoff(m));
    if (macros.length >= 10) throw new Error("請保留 1 格巨集用於輪替交接。");
    const groups = [];
    for (let start = 0; start < n;) {
      const seen = new Set();
      let end = start;
      // The next profile starts on the final (shared) map of this one.
      while (end < n && end - start < 11) {
        seen.add(stops[end].mapId);
        if (seen.has(stops[(end + 1) % n].mapId)) break;
        end++;
      }
      if (end === start) throw new Error("相鄰站點不可同圖（含末站回到首站）。");
      groups.push(stops.slice(start, end));
      start = end;
    }
    const names = groups.map((_, i) => String(i + 1).padStart(2, "0"));
    if (new Set([...profiles.map(p => p.name), ...names]).size > 10)
      throw new Error("巡迴需要 " + groups.length + " 份配置，超過 10 格上限，請縮短路線或騰出格位。");
    const commands = groups.map((group, i) => {
      const next = (i + 1) % groups.length;
      const hand = groups[next][0];
      const config = clone(cfg);
      // Each numbered profile owns its map rules, including an intentionally empty list.
      const saved = profiles.find(p => p.name === names[i])?.config;
      if (saved) {
        if (Array.isArray(saved.mapOverrides)) config.mapOverrides = clone(saved.mapOverrides);
        else delete config.mapOverrides;
      }
      config.lockMap = group[0].mapId;
      config.mapRotation.maps = clone([...group, { ...hand, minutes: Math.max(5, hand.minutes || 10) }]);
      config.macros = [leaderHandoff(names[next], hand.mapId, partySize), ...clone(macros)];
      return { type: "profileSave", name: names[i], config };
    });
    commands.push({ type: "profileApply", name: names[0] });
    return { commands, names, overwritten: names.filter(name => profiles.some(p => p.name === name)) };
  }

  function readChain(snapshot, segments = []) {
    const profiles = snapshot?.profiles || [];
    const stops = [];
    let name = "01";
    const visited = new Set();
    while (!visited.has(name)) {
      visited.add(name);
      const cfg = profiles.find(p => p.name === name)?.config;
      const maps = cfg?.mapRotation?.maps;
      const macro = cfg?.macros?.find(isHandoff);
      if (!macro || !maps || maps.length < 2 || !macro.cond?.maps?.includes(maps.at(-1).mapId)) return null;
      segments.push({ name, ids: maps.slice(0, -1).map(s => s.mapId) });
      stops.push(...maps.slice(0, -1));
      name = macro.steps[0].name;
      if (profiles.find(p => p.name === name)?.config?.mapRotation?.maps?.[0]?.mapId !== maps.at(-1).mapId) return null;
    }
    return name === "01" && visited.has(snapshot.activeProfile) && visited.size > 1 ? clone(stops) : null;
  }

  function copyLeaderRoute(snapshot, sourceName) {
    const segments = [];
    const full = readChain(snapshot, segments);
    const live = snapshot.config;
    if (!full && live?.macros?.some(isHandoff)) throw new Error("無法還原完整路線，請確認來源是隊長且各段配置完整。");
    const rotations = full ? segments.map((part, i) => {
      if (part.name !== String(i + 1).padStart(2, "0")) throw new Error("僅支援從 01 依序串接的巡迴。");
      return snapshot.profiles.find(p => p.name === part.name).config.mapRotation;
    }) : [live?.mapRotation];
    if (rotations.some(r => !r?.enabled || !r.maps?.length || r.maps.length > 12))
      throw new Error("來源沒有啟用中的地圖輪替。");
    return { sourceName, rotations: clone(rotations), count: full ? full.length : rotations[0].maps.length };
  }

  function leaderTransferPlan(memory, snapshot, partySize) {
    const rotations = memory.rotations;
    if (!Array.isArray(rotations) || rotations.length < 2 || rotations.length > 10 ||
        !Number.isInteger(partySize) || partySize < 1 || partySize > 12) throw new Error("輪替或隊伍資料不完整");
    const names = rotations.map((_, i) => String(i + 1).padStart(2, "0"));
    const profiles = snapshot.profiles;
    if (new Set([...profiles.map(p => p.name), ...names]).size > 10) throw new Error("新隊長配置格位不足，最多 10 份。");
    const commands = rotations.map((rotation, i) => {
      const next = (i + 1) % names.length;
      const maps = rotation.maps;
      const hand = maps?.at(-1)?.mapId;
      if (!rotation.enabled || !hand || maps.length < 2 || maps.length > 12 ||
          hand !== rotations[next].maps?.[0]?.mapId) throw new Error("配置 " + names[i] + " 交接地圖不完整");
      const existing = profiles.find(p => p.name === names[i]);
      const base = existing ? existing.config : snapshot.config;
      if (!isPlainObject(base)) throw new Error("無法讀取新隊長配置 " + names[i]);
      const config = clone(base);
      const macros = (config.macros || []).filter(m => !isHandoff(m));
      if (macros.length >= 10) throw new Error("配置 " + names[i] + " 沒有交接巨集空位");
      config.mapRotation = clone(rotation);
      config.lockMap = maps[0].mapId;
      config.macros = [leaderHandoff(names[next], hand, partySize), ...macros];
      return { type: "profileSave", name: names[i], config };
    });
    commands.push({ type: "profileApply", name: "01" });
    return { commands, names, overwritten: names.filter(name => profiles.some(p => p.name === name)) };
  }

  function addRotationStop(cfg, mapId, minutes = 10) {
    const rot = ensureMapRotation(cfg);
    if (rot.maps.length >= 12 || rot.maps.some(s => s.mapId === String(mapId).trim())) return rot;
    return addGeneratorStop(cfg, mapId, minutes);
  }

  function addGeneratorStop(cfg, mapId, minutes = 10) {
    const rot = ensureMapRotation(cfg);
    const id = String(mapId || "").trim();
    if (!id || rot.maps.length >= 110) return rot;
    rot.maps.push({ mapId: id, minutes: clampInt(minutes, 1, 1440, 10) });
    return rot;
  }

  function cleanCondObject(cond) {
    if (!isPlainObject(cond)) return undefined;
    const out = {};
    for (const [k, v] of Object.entries(cond)) {
      if (v === undefined || v === null || v === "") continue;
      if (Array.isArray(v) && !v.length) continue;
      out[k] = v;
    }
    return Object.keys(out).length ? out : undefined;
  }

  // ==========================================================================
  // Unified Loot Manager (v1.20.0, aligned with Tampermonkey batch-profile-sync)
  // ==========================================================================
  function isMapLootAction(action) {
    return action === "rarePickup" || action === "priority" || action === "skip";
  }

  function getLootFlags(cfg, scopeMapId = "") {
    const safeCfg = cfg && typeof cfg === "object" ? cfg : {};
    const entry = scopeMapId ? (getMapOverrideEntry(safeCfg, scopeMapId) || {}) : safeCfg;
    const rareSet = new Set(Array.isArray(entry.rarePickup) ? entry.rarePickup.map(Number) : []);
    const prioSet = new Set(Array.isArray(entry.lootPriority?.items) ? entry.lootPriority.items.map(Number) : []);
    const storageSet = new Set(Array.isArray(safeCfg.autoStorage?.items) ? safeCfg.autoStorage.items.map(Number) : []);
    const sellSet = new Set(Array.isArray(safeCfg.autoSell) ? safeCfg.autoSell.map(Number) : []);
    const discardSet = new Set(Array.isArray(safeCfg.autoDiscard) ? safeCfg.autoDiscard.map(Number) : []);
    const lf = entry.lootFilter && typeof entry.lootFilter === "object" ? entry.lootFilter : null;
    const filterItems = new Set(Array.isArray(lf?.items) ? lf.items.map(Number) : []);
    const isSkipped = (id) => {
      const nid = Number(id);
      if (!lf) return false;
      if (lf.mode === "only") return !filterItems.has(nid);
      return filterItems.has(nid);
    };
    return { rareSet, prioSet, storageSet, sellSet, discardSet, isSkipped, hasOverride: Boolean(scopeMapId && getMapOverrideEntry(safeCfg, scopeMapId)) };
  }

  function removeIdsFromDiscard(cfg, idSet) {
    if (!Array.isArray(cfg?.autoDiscard)) return;
    const next = cfg.autoDiscard.filter((id) => !idSet.has(Number(id)));
    if (next.length) cfg.autoDiscard = next;
    else delete cfg.autoDiscard;
  }

  function findDiscardWarnings(itemIds, dropCatalog = null) {
    const out = [];
    const seen = new Set();
    for (const raw of (Array.isArray(itemIds) ? itemIds : [])) {
      const id = Number(raw);
      if (!Number.isFinite(id) || id <= 0 || seen.has(id)) continue;
      seen.add(id);
      const info = dropCatalog?.items?.[String(id)];
      const cat = info ? String(info[1] || "") : "";
      const cardSlots = info ? Number(info[4]) || 0 : 0;
      const isCard = cat === "card" || (id >= 4001 && id <= 4600);
      const isSlottedEquip = cat === "equipment" && cardSlots > 0;
      if (isCard || isSlottedEquip) out.push(id);
    }
    return out;
  }

  function collectAllConfiguredLootIds(cfg) {
    const safeCfg = cfg && typeof cfg === "object" ? cfg : {};
    const ids = new Set();
    const addArr = (arr) => {
      if (!Array.isArray(arr)) return;
      for (const raw of arr) {
        const n = Number(raw);
        if (Number.isInteger(n) && n > 0) ids.add(n);
      }
    };
    addArr(safeCfg.rarePickup);
    addArr(safeCfg.lootPriority?.items);
    addArr(safeCfg.lootFilter?.items);
    addArr(safeCfg.autoDiscard);
    addArr(safeCfg.autoStorage?.items);
    addArr(safeCfg.autoSell);
    for (const entry of (Array.isArray(safeCfg.mapOverrides) ? safeCfg.mapOverrides : [])) {
      if (!entry || typeof entry !== "object") continue;
      addArr(entry.rarePickup);
      addArr(entry.lootPriority?.items);
      addArr(entry.lootFilter?.items);
    }
    return [...ids];
  }

  function mapDropsItem(dropCatalog, mapId, itemId) {
    if (!dropCatalog || !Array.isArray(dropCatalog.maps) || !dropCatalog.monsters) return false;
    const mapRow = dropCatalog.maps.find((m) => m && m[0] === mapId);
    if (!mapRow || !Array.isArray(mapRow[2])) return false;
    const nid = Number(itemId);
    for (const monId of mapRow[2]) {
      const mon = dropCatalog.monsters[String(monId)];
      if (!mon || !Array.isArray(mon[7])) continue;
      if (mon[7].some((d) => Number(d[0]) === nid)) return true;
    }
    return false;
  }

  /**
   * Summarizes ALL configured loot handling rules for a single item across
   * global settings (rarePickup, lootPriority, lootFilter, autoDiscard, autoStorage, autoSell)
   * AND every per-map override in mapOverrides.
   */
  function summarizeItemLootRules(cfg, itemId, options = {}) {
    const safeCfg = cfg && typeof cfg === "object" ? cfg : {};
    const id = Number(itemId);
    const mapLabelFn = typeof options.mapLabel === "function" ? options.mapLabel : (mid) => mid;
    const dropCatalog = options.dropCatalog || null;
    if (!Number.isInteger(id) || id <= 0) {
      return {
        itemId: id,
        global: { rarePickup: false, priority: false, skip: false, onlyPick: false, discard: false, storage: false, storageKeep: 0, sell: false, labels: [] },
        mapOverrides: [],
        hasAny: false,
      };
    }

    const hasId = (arr) => Array.isArray(arr) && arr.some((x) => Number(x) === id);
    const gRare = hasId(safeCfg.rarePickup);
    const gPrio = hasId(safeCfg.lootPriority?.items);
    const gLf = safeCfg.lootFilter && typeof safeCfg.lootFilter === "object" ? safeCfg.lootFilter : null;
    const gOnlyPick = Boolean(gLf && gLf.mode === "only" && hasId(gLf.items));
    const gSkip = Boolean(gLf && ((gLf.mode === "except" && hasId(gLf.items)) || (gLf.mode === "only" && !hasId(gLf.items))));
    const gDiscard = hasId(safeCfg.autoDiscard);
    const gStorage = hasId(safeCfg.autoStorage?.items);
    const gKeep = gStorage ? (Number(safeCfg.autoStorage?.keep?.[id] ?? safeCfg.autoStorage?.keep?.[String(id)]) || 0) : 0;
    const gSell = hasId(safeCfg.autoSell);

    const gLabels = [];
    if (gRare) gLabels.push("必撿");
    if (gPrio) gLabels.push("優先");
    if (gOnlyPick) gLabels.push("只撿");
    else if (gSkip) gLabels.push(gLf.mode === "only" ? "不撿(只撿模式)" : "不撿");
    if (gDiscard) gLabels.push("丟棄");
    if (gStorage) gLabels.push(gKeep > 0 ? `存倉(留${gKeep})` : "存倉");
    if (gSell) gLabels.push("賣出");

    const mapOverrides = [];
    for (const entry of (Array.isArray(safeCfg.mapOverrides) ? safeCfg.mapOverrides : [])) {
      if (!entry || !Array.isArray(entry.maps) || !entry.maps.length) continue;
      const mRare = hasId(entry.rarePickup);
      const mPrio = hasId(entry.lootPriority?.items);
      const mLf = entry.lootFilter && typeof entry.lootFilter === "object" ? entry.lootFilter : null;
      const mOnlyPick = Boolean(mLf && mLf.mode === "only" && hasId(mLf.items));
      const mExceptSkip = Boolean(mLf && mLf.mode === "except" && hasId(mLf.items));
      const mOnlyImplicitSkip = Boolean(mLf && mLf.mode === "only" && !hasId(mLf.items));

      for (const mid of entry.maps) {
        const labels = [];
        if (mRare) labels.push("必撿");
        if (mPrio) labels.push("優先");
        if (mOnlyPick) labels.push("只撿");
        else if (mExceptSkip) labels.push("不撿");
        else if (mOnlyImplicitSkip && (!dropCatalog || mapDropsItem(dropCatalog, mid, id))) {
          labels.push("不撿(只撿模式)");
        }
        if (!labels.length) continue;
        mapOverrides.push({
          mapId: mid,
          mapName: mapLabelFn(mid),
          rarePickup: mRare,
          priority: mPrio,
          onlyPick: mOnlyPick,
          skip: mExceptSkip || (mOnlyImplicitSkip && labels.includes("不撿(只撿模式)")),
          labels,
        });
      }
    }

    const hasAny = gLabels.length > 0 || mapOverrides.length > 0;
    return {
      itemId: id,
      global: {
        rarePickup: gRare,
        priority: gPrio,
        skip: gSkip,
        onlyPick: gOnlyPick,
        discard: gDiscard,
        storage: gStorage,
        storageKeep: gKeep,
        sell: gSell,
        labels: gLabels,
      },
      mapOverrides,
      hasAny,
    };
  }

  function applyBulkLootAction(cfg, itemIds, action, scopeMapId = "", dropIds = null) {
    const restrictToMap = Boolean(scopeMapId && isMapLootAction(action));
    const inScope = (id) => !restrictToMap || !dropIds || Boolean(dropIds.has(Number(id)));
    const ids = uniqueIds(restrictToMap && Array.isArray(itemIds) ? itemIds.filter(inScope) : itemIds);
    if (!ids.length) return { ok: true, changed: 0, note: "" };
    const idSet = new Set(ids);

    if (action === "storage") {
      if (!cfg.autoStorage || typeof cfg.autoStorage !== "object") {
        cfg.autoStorage = { enabled: true, abovePercent: 50, items: [] };
      }
      cfg.autoStorage.enabled = true;
      cfg.autoStorage.items = uniqueIds([...(cfg.autoStorage.items || []), ...ids]);
      cfg.autoSell = uniqueIds((cfg.autoSell || []).filter((id) => !idSet.has(id)));
      return { ok: true, changed: ids.length, note: `已設 ${ids.length} 項存倉（已自賣出移出）` };
    }

    if (action === "sell") {
      cfg.autoSell = uniqueIds([...(cfg.autoSell || []), ...ids]);
      if (cfg.autoStorage && Array.isArray(cfg.autoStorage.items)) {
        cfg.autoStorage.items = uniqueIds(cfg.autoStorage.items.filter((id) => !idSet.has(id)));
      }
      return { ok: true, changed: ids.length, note: `已設 ${ids.length} 項賣出（已自存倉移出）` };
    }

    if (action === "discard") {
      const merged = uniqueIds([...(cfg.autoDiscard || []), ...ids]).slice(0, GLOBAL_LOOT_MAX);
      if (merged.length) cfg.autoDiscard = merged;
      else delete cfg.autoDiscard;
      const mergedSet = new Set(merged);
      const appliedSet = new Set(ids.filter((id) => mergedSet.has(id)));
      const clearExemptions = (target, isOverride) => {
        if (Array.isArray(target.rarePickup)) {
          target.rarePickup = target.rarePickup.filter((id) => !appliedSet.has(Number(id)));
          if (!target.rarePickup.length && isOverride) delete target.rarePickup;
        }
        if (target.lootPriority && Array.isArray(target.lootPriority.items)) {
          target.lootPriority.items = target.lootPriority.items.filter((id) => !appliedSet.has(Number(id)));
          if (!target.lootPriority.items.length && !target.lootPriority.rare) delete target.lootPriority;
        }
      };
      if (scopeMapId && getMapOverrideEntry(cfg, scopeMapId)) {
        patchMapOverrideLoot(cfg, scopeMapId, (entry) => clearExemptions(entry, true));
      } else {
        clearExemptions(cfg, false);
      }
      const truncated = ids.some((id) => !mergedSet.has(id));
      return {
        ok: true,
        changed: appliedSet.size,
        note: truncated
          ? `已達丟棄清單上限 ${GLOBAL_LOOT_MAX} 項，保留前 ${GLOBAL_LOOT_MAX} 項`
          : `全圖共用；掛機中偷到／撿到直接丟掉`,
      };
    }

    const pickMax = scopeMapId ? OVERRIDE_PICK_MAX : GLOBAL_PICK_MAX;
    const lootMax = scopeMapId ? OVERRIDE_LOOT_MAX : GLOBAL_LOOT_MAX;

    if (action === "clear") {
      if (cfg.autoStorage && Array.isArray(cfg.autoStorage.items)) {
        cfg.autoStorage.items = cfg.autoStorage.items.filter((id) => !idSet.has(id));
      }
      if (Array.isArray(cfg.autoSell)) {
        cfg.autoSell = cfg.autoSell.filter((id) => !idSet.has(id));
      }
      removeIdsFromDiscard(cfg, idSet);
      const clearTarget = (target) => {
        if (Array.isArray(target.rarePickup)) target.rarePickup = target.rarePickup.filter((id) => !idSet.has(id));
        if (target.lootPriority && Array.isArray(target.lootPriority.items)) {
          target.lootPriority.items = target.lootPriority.items.filter((id) => !idSet.has(id));
          if (!target.lootPriority.items.length && !target.lootPriority.rare) delete target.lootPriority;
        }
        if (target.lootFilter && Array.isArray(target.lootFilter.items)) {
          if (target.lootFilter.mode === "only") {
            target.lootFilter.items = uniqueIds([...target.lootFilter.items, ...ids]);
          } else {
            target.lootFilter.items = target.lootFilter.items.filter((id) => !idSet.has(id));
            if (!target.lootFilter.items.length && !target.lootFilter.skipRare) delete target.lootFilter;
          }
        }
        if (Array.isArray(target.rarePickup) && !target.rarePickup.length && scopeMapId) delete target.rarePickup;
      };
      if (scopeMapId) {
        if (getMapOverrideEntry(cfg, scopeMapId)) {
          patchMapOverrideLoot(cfg, scopeMapId, clearTarget);
        }
      } else {
        clearTarget(cfg);
      }
      return { ok: true, changed: ids.length, note: `已清除 ${ids.length} 項設定` };
    }

    const mutatePickup = (target) => {
      if (action === "rarePickup") {
        const merged = uniqueIds([...(target.rarePickup || []).filter(inScope), ...ids]).slice(0, pickMax);
        target.rarePickup = merged;
        if (target.lootFilter?.mode === "except" && Array.isArray(target.lootFilter.items)) {
          target.lootFilter.items = uniqueIds(target.lootFilter.items.filter((id) => inScope(id) && !idSet.has(id))).slice(0, lootMax);
          if (!target.lootFilter.items.length && !target.lootFilter.skipRare) delete target.lootFilter;
        }
        if (!scopeMapId) removeIdsFromDiscard(cfg, new Set(merged));
        const truncated = ids.some((id) => !merged.includes(id));
        const hasGlobalDiscard = scopeMapId && Array.isArray(cfg.autoDiscard) && merged.some((id) => cfg.autoDiscard.includes(id));
        return {
          changed: merged.length,
          note: truncated
            ? `已達${scopeMapId ? "單圖" : "全域"}必撿上限 ${pickMax} 項，保留前 ${pickMax} 項`
            : (hasGlobalDiscard ? "本圖必撿會覆蓋全域丟棄清單" : ""),
        };
      }
      if (action === "priority") {
        const prev = target.lootPriority && typeof target.lootPriority === "object" ? target.lootPriority : { items: [] };
        const merged = uniqueIds([...(prev.items || []).filter(inScope), ...ids]).slice(0, pickMax);
        target.lootPriority = { ...(prev.rare ? { rare: true } : {}), items: merged };
        if (target.lootFilter?.mode === "except" && Array.isArray(target.lootFilter.items)) {
          target.lootFilter.items = uniqueIds(target.lootFilter.items.filter((id) => inScope(id) && !idSet.has(id))).slice(0, lootMax);
          if (!target.lootFilter.items.length && !target.lootFilter.skipRare) delete target.lootFilter;
        }
        if (!scopeMapId) removeIdsFromDiscard(cfg, new Set(merged));
        const truncated = ids.some((id) => !merged.includes(id));
        const hasGlobalDiscard = scopeMapId && Array.isArray(cfg.autoDiscard) && merged.some((id) => cfg.autoDiscard.includes(id));
        return {
          changed: merged.length,
          note: truncated
            ? `已達優先撿上限 ${pickMax} 項，保留前 ${pickMax} 項`
            : (hasGlobalDiscard ? "本圖優先撿會覆蓋全域丟棄清單" : ""),
        };
      }
      if (action === "skip") {
        const curFilter = target.lootFilter && typeof target.lootFilter === "object"
          ? clone(target.lootFilter)
          : { mode: "except", items: [] };
        if (curFilter.mode === "only") {
          curFilter.items = uniqueIds((curFilter.items || []).filter((id) => inScope(id) && !idSet.has(id))).slice(0, lootMax);
        } else {
          curFilter.mode = "except";
          curFilter.items = uniqueIds([...(curFilter.items || []).filter(inScope), ...ids]).slice(0, lootMax);
        }
        target.lootFilter = curFilter;
        if (Array.isArray(target.rarePickup)) {
          target.rarePickup = target.rarePickup.filter((id) => !idSet.has(id));
          if (!target.rarePickup.length && scopeMapId) delete target.rarePickup;
        }
        if (target.lootPriority && Array.isArray(target.lootPriority.items)) {
          target.lootPriority.items = target.lootPriority.items.filter((id) => !idSet.has(id));
          if (!target.lootPriority.items.length && !target.lootPriority.rare) delete target.lootPriority;
        }
        return { changed: ids.length, note: "" };
      }
      return { changed: 0, note: "" };
    };

    let outcome = { changed: 0, note: "" };
    if (scopeMapId) {
      const res = patchMapOverrideLoot(cfg, scopeMapId, (entry) => { outcome = mutatePickup(entry); });
      if (!res || !res.ok) return { ok: false, changed: 0, reason: res?.reason || "limit_reached", note: "" };
    } else {
      outcome = mutatePickup(cfg);
    }
    return { ok: true, ...outcome };
  }

  function toggleSingleLootAction(cfg, itemId, kind, scopeMapId = "", dropIds = null) {
    const id = Number(itemId);
    if (!Number.isFinite(id) || id <= 0) return { ok: false, changed: 0, note: "" };
    const flags = getLootFlags(cfg, scopeMapId);
    if (kind === "storage") {
      if (flags.storageSet.has(id)) {
        cfg.autoStorage.items = (cfg.autoStorage.items || []).filter((x) => Number(x) !== id);
        return { ok: true, changed: 1, active: false, note: "" };
      }
      return { ...applyBulkLootAction(cfg, [id], "storage", scopeMapId, dropIds), active: true };
    }
    if (kind === "sell") {
      if (flags.sellSet.has(id)) {
        cfg.autoSell = (cfg.autoSell || []).filter((x) => Number(x) !== id);
        return { ok: true, changed: 1, active: false, note: "" };
      }
      return { ...applyBulkLootAction(cfg, [id], "sell", scopeMapId, dropIds), active: true };
    }
    if (kind === "discard") {
      if (flags.discardSet.has(id)) {
        removeIdsFromDiscard(cfg, new Set([id]));
        return { ok: true, changed: 1, active: false, note: "" };
      }
      return { ...applyBulkLootAction(cfg, [id], "discard", scopeMapId, dropIds), active: true };
    }
    if (kind === "rarePickup") {
      if (flags.rareSet.has(id)) {
        const removeRare = (t) => {
          t.rarePickup = (t.rarePickup || []).filter((x) => Number(x) !== id);
          if (!t.rarePickup.length && scopeMapId) delete t.rarePickup;
        };
        if (scopeMapId) patchMapOverrideLoot(cfg, scopeMapId, removeRare);
        else removeRare(cfg);
        return { ok: true, changed: 1, active: false, note: "" };
      }
      return { ...applyBulkLootAction(cfg, [id], "rarePickup", scopeMapId, dropIds), active: true };
    }
    if (kind === "priority") {
      if (flags.prioSet.has(id)) {
        const removePrio = (t) => {
          if (!t.lootPriority) return;
          t.lootPriority.items = (t.lootPriority.items || []).filter((x) => Number(x) !== id);
          if (!t.lootPriority.items.length && !t.lootPriority.rare) delete t.lootPriority;
        };
        if (scopeMapId) patchMapOverrideLoot(cfg, scopeMapId, removePrio);
        else removePrio(cfg);
        return { ok: true, changed: 1, active: false, note: "" };
      }
      return { ...applyBulkLootAction(cfg, [id], "priority", scopeMapId, dropIds), active: true };
    }
    if (kind === "skip") {
      if (flags.isSkipped(id)) {
        const removeSkip = (t) => {
          if (!t.lootFilter) return;
          if (t.lootFilter.mode === "only") {
            t.lootFilter.items = uniqueIds([...(t.lootFilter.items || []), id]);
          } else {
            t.lootFilter.items = (t.lootFilter.items || []).filter((x) => Number(x) !== id);
            if (!t.lootFilter.items.length && !t.lootFilter.skipRare) delete t.lootFilter;
          }
        };
        if (scopeMapId) patchMapOverrideLoot(cfg, scopeMapId, removeSkip);
        else removeSkip(cfg);
        return { ok: true, changed: 1, active: false, note: "" };
      }
      return { ...applyBulkLootAction(cfg, [id], "skip", scopeMapId, dropIds), active: true };
    }
    return { ok: false, changed: 0, note: "" };
  }

  function buildDropItemsForMaps(dropCatalog, mapIds) {
    if (!dropCatalog || !Array.isArray(dropCatalog.maps) || !dropCatalog.monsters || !dropCatalog.items) return [];
    const mapById = new Map(dropCatalog.maps.map((m) => [m[0], m]));
    const agg = new Map();
    const seenMaps = new Set();
    for (const mid of (mapIds || [])) {
      if (!mid || seenMaps.has(mid)) continue;
      seenMaps.add(mid);
      const mapRow = mapById.get(mid);
      if (!mapRow || !Array.isArray(mapRow[2])) continue;
      for (const monId of mapRow[2]) {
        const mon = dropCatalog.monsters[String(monId)];
        if (!mon || !Array.isArray(mon[7])) continue;
        const monName = String(mon[0] || monId);
        for (const drop of mon[7]) {
          const itemId = Number(drop[0]);
          const rate = Number(drop[1]) || 0;
          const isCard = Boolean(drop[2] === 1 || (itemId >= 4001 && itemId <= 4600));
          const info = dropCatalog.items[String(itemId)];
          if (!info) continue;
          let rec = agg.get(itemId);
          if (!rec) {
            rec = {
              id: itemId,
              name: String(info[0] || itemId),
              cat: isCard ? "card" : String(info[1] || "etc"),
              sell: Number(info[2]) || 0,
              weight: Number(info[3]) || 0,
              cardSlots: Number(info[4]) || 0,
              isCard,
              maxRate: rate,
              sources: [monName],
            };
            agg.set(itemId, rec);
          } else {
            if (rate > rec.maxRate) rec.maxRate = rate;
            if (!rec.sources.includes(monName)) rec.sources.push(monName);
          }
        }
      }
    }
    return [...agg.values()];
  }

  function applyRotationRarePickupByMap(cfg, dropCatalog) {
    const rotMaps = uniqueStrings((cfg?.mapRotation?.maps || []).map((s) => (typeof s === "string" ? s : s?.mapId)));
    if (!cfg?.mapRotation?.enabled || !rotMaps.length) {
      return { ok: false, mapCount: 0, truncatedMaps: 0, reason: "no_rotation" };
    }
    let mapCount = 0;
    let truncatedMaps = 0;
    for (const mid of rotMaps) {
      const drops = buildDropItemsForMaps(dropCatalog, [mid])
        .sort((a, b) => (b.maxRate - a.maxRate) || (b.sell - a.sell) || (a.id - b.id));
      if (!drops.length) continue;
      if (drops.length > OVERRIDE_PICK_MAX) truncatedMaps += 1;
      const topIds = drops.slice(0, OVERRIDE_PICK_MAX).map((d) => d.id);
      const dropIds = new Set(drops.map((d) => d.id));
      const res = patchMapOverrideLoot(cfg, mid, (entry) => {
        entry.rarePickup = topIds;
        if (entry.lootFilter?.mode === "except" && Array.isArray(entry.lootFilter.items)) {
          entry.lootFilter.items = entry.lootFilter.items.filter((x) => !topIds.includes(Number(x)));
          if (!entry.lootFilter.items.length && !entry.lootFilter.skipRare) delete entry.lootFilter;
        }
      });
      if (!res || !res.ok) {
        return { ok: false, mapCount, truncatedMaps, reason: res?.reason || "limit_reached" };
      }
      if (dropIds.size) mapCount += 1;
    }
    return { ok: true, mapCount, truncatedMaps, reason: "" };
  }

  // ==========================================================================
  // Unified Supply Manager (v1.21.2: smart shop detection, quick-add & bug-free editing)
  // ==========================================================================
  // Official GENERAL_SHOP_ITEMS + common town arrow shops (src/game/data/shop.ts)
  const GENERAL_SHOP_IDS = new Set([
    501, 502, 503, 504, 645, 656, 657, 601, 602, 713, 715, 716, 717,
    1750, 1751, 1752, 1770,
  ]);

  const QUICK_SUPPLY_ITEMS = [
    { id: 601, source: "townBuy", below: 20, qty: 100 },
    { id: 602, source: "townBuy", below: 5, qty: 20 },
    { id: 504, source: "townBuy", below: 30, qty: 120 },
    { id: 547, source: "restock", below: 30, qty: 150 },
    { id: 505, source: "restock", below: 15, qty: 60 },
    { id: 656, source: "townBuy", below: 3, qty: 15 },
    { id: 657, source: "townBuy", below: 3, qty: 15 },
    { id: 717, source: "townBuy", below: 20, qty: 100 },
    { id: 506, source: "restock", below: 10, qty: 30 },
  ];

  const QUICK_ARROW_ITEMS = [
    { id: 1751, source: "townBuy", below: 200, qty: 1000 },
    { id: 1752, source: "townBuy", below: 200, qty: 1000 },
    { id: 1753, source: "restock", below: 200, qty: 1000 },
    { id: 12009, source: "restock", below: 2, qty: 10 },
    { id: 12008, source: "restock", below: 2, qty: 10 },
    { id: 12006, source: "restock", below: 2, qty: 10 },
  ];

  // Numeric pet monster ID -> food item ID mapping (display names resolved from runtime catalog cache).
  const PET_FOODS = {
    1002: 531, 1113: 508, 1031: 511, 1063: 534, 1049: 507, 1011: 537, 1042: 1002,
    1035: 716, 1167: 537, 1107: 537, 1052: 537, 1014: 537, 1077: 537, 1019: 537,
    1056: 537, 1057: 532, 1023: 537, 1026: 537, 1110: 537, 1170: 537, 1029: 537,
    1155: 537, 1109: 711, 1101: 518, 1188: 537, 1200: 929, 1275: 504, 1122: 7821,
    1123: 7821, 1125: 7821, 1385: 7822, 1382: 7823, 1208: 7824, 1040: 6111, 1143: 6098,
    1148: 6108, 1179: 6100, 1299: 6104, 1379: 6112, 1401: 6099, 1404: 6106, 1416: 6105,
    1495: 6109, 1504: 6107, 1505: 6097, 1513: 6095, 1586: 6096, 1837: 6114,
  };
  const TOWN_PET_FOODS = new Set([504, 537, 6095, 6096, 6097, 6098, 6099, 6100, 6104, 6105, 6106, 6107, 6108, 6109, 6111, 6112, 6114, 7821, 7822, 7823, 7824]);

  function petSupply(mob, catalogs = null) {
    const mobId = Number(mob);
    const id = PET_FOODS[mobId];
    if (!id) return null;
    const name = catalogs?.monsterById?.get?.(mobId) || `#${mobId}`;
    const label = catalogs?.itemById?.get?.(id)?.name || `#${id}`;
    return { name, id, label, source: isShopBuyableItem(id) ? "townBuy" : "restock", below: 5, qty: 30 };
  }

  function isShopBuyableItem(itemId) {
    return GENERAL_SHOP_IDS.has(Number(itemId)) || TOWN_PET_FOODS.has(Number(itemId));
  }

  function defaultSupplyQtyForItem(itemId, cat = "") {
    const id = Number(itemId);
    const preset = QUICK_SUPPLY_ITEMS.find((x) => x.id === id) || QUICK_ARROW_ITEMS.find((x) => x.id === id);
    if (preset) return { below: preset.below, qty: preset.qty, source: preset.source };
    if (QUIVER_TO_ARROW[id]) return { below: 2, qty: 10, source: "restock" };
    if (cat === "ammo" || (id >= 1750 && id <= 1772)) {
      return { below: 200, qty: 1000, source: isShopBuyableItem(id) ? "townBuy" : "restock" };
    }
    if (id === 601) return { below: 20, qty: 100, source: "townBuy" };
    if (id === 602) return { below: 5, qty: 20, source: "townBuy" };
    if (id === 715 || id === 716 || id === 717) return { below: 20, qty: 100, source: "townBuy" };
    if (cat === "sp" || id === 505) return { below: 15, qty: 60, source: "restock" };
    if (cat === "buff" || id === 645 || id === 656 || id === 657) {
      return { below: 3, qty: 15, source: isShopBuyableItem(id) ? "townBuy" : "restock" };
    }
    if (cat === "hp" || cat === "hpsp" || (id >= 501 && id <= 504) || id === 547) {
      return { below: 30, qty: 120, source: isShopBuyableItem(id) ? "townBuy" : "restock" };
    }
    return { below: 20, qty: 100, source: isShopBuyableItem(id) ? "townBuy" : "restock" };
  }

  function listMergedSupplyRules(cfg) {
    const map = new Map();
    for (const r of (cfg?.townBuy || [])) {
      const id = Number(r.itemId);
      if (!Number.isFinite(id) || id <= 0) continue;
      const pack = r.pack !== undefined && hasArrowQuiver(id) ? clampInt(r.pack, 0, 30000, 0) : undefined;
      map.set(id, { itemId: id, below: Number(r.below) || 1, qty: Number(r.qty) || 1, inShop: true, inStorage: false, pack });
    }
    for (const r of (cfg?.restock || [])) {
      const id = Number(r.itemId);
      if (!Number.isFinite(id) || id <= 0) continue;
      const cur = map.get(id);
      if (cur) {
        cur.inStorage = true;
      } else {
        map.set(id, { itemId: id, below: Number(r.below) || 1, qty: Number(r.qty) || 1, inShop: false, inStorage: true, pack: undefined });
      }
    }
    return [...map.values()].map((row) => ({
      itemId: row.itemId,
      below: row.below,
      qty: row.qty,
      source: row.inShop && row.inStorage ? "both" : row.inShop ? "townBuy" : "restock",
      ...(row.pack !== undefined ? { pack: row.pack } : {}),
    }));
  }

  function setSupplyRule(cfg, itemId, opts = {}) {
    const id = Number(itemId);
    if (!Number.isFinite(id) || id <= 0) return { autoLinkedArrow: null, below: 0, qty: 0, pack: undefined };
    const existing = listMergedSupplyRules(cfg).find((r) => r.itemId === id);
    const source = opts.source ?? existing?.source ?? defaultSupplyQtyForItem(id).source;
    if (source === "remove") {
      cfg.townBuy = removeRestockRule(cfg.townBuy, id);
      cfg.restock = removeRestockRule(cfg.restock, id);
      return { autoLinkedArrow: null, below: 0, qty: 0, pack: undefined };
    }
    const below = clampInt(opts.below ?? existing?.below ?? 20, 1, 30000, 20);
    const rawQty = clampInt(opts.qty ?? existing?.qty ?? Math.max(below, 100), 1, 30000, Math.max(below, 100));
    const qty = Math.max(below, rawQty);
    const hasPackOpt = Object.prototype.hasOwnProperty.call(opts, "pack");
    const nextPack = hasPackOpt
      ? (opts.pack === null || opts.pack === undefined ? null : clampInt(opts.pack, 0, 30000, 0))
      : undefined;
    const townBuyExtra = hasPackOpt ? { pack: nextPack } : null;

    if (source === "townBuy") {
      cfg.townBuy = upsertRestockRule(cfg.townBuy, id, below, qty, townBuyExtra);
      cfg.restock = removeRestockRule(cfg.restock, id);
    } else if (source === "restock") {
      cfg.restock = upsertRestockRule(cfg.restock, id, below, qty, { pack: null });
      cfg.townBuy = removeRestockRule(cfg.townBuy, id);
    } else if (source === "both") {
      cfg.townBuy = upsertRestockRule(cfg.townBuy, id, below, qty, townBuyExtra);
      cfg.restock = upsertRestockRule(cfg.restock, id, below, qty, { pack: null });
    }
    let autoLinkedArrow = null;
    const linkedArrowId = QUIVER_TO_ARROW[id] || (typeof nextPack === "number" && hasArrowQuiver(id) ? id : null);
    if (linkedArrowId) {
      if (!cfg.autoBuy || typeof cfg.autoBuy !== "object") cfg.autoBuy = {};
      const quivers = uniqueIds(cfg.autoBuy.quivers || []);
      if (!quivers.includes(linkedArrowId)) {
        cfg.autoBuy.quivers = [...quivers, linkedArrowId];
        autoLinkedArrow = linkedArrowId;
      }
      if (!cfg.autoBuy.quiverBelow) cfg.autoBuy.quiverBelow = 50;
    }
    const finalPack = (source === "townBuy" || source === "both") && hasArrowQuiver(id)
      ? (hasPackOpt ? (nextPack === null ? undefined : nextPack) : existing?.pack)
      : undefined;
    return { autoLinkedArrow, below, qty, pack: finalPack };
  }

  function importPotionsToSupply(cfg, itemCatMap = null) {
    const existing = new Set(listMergedSupplyRules(cfg).map((r) => r.itemId));
    const candidates = [
      ...(cfg?.hpPotion?.items || []).map((id) => [Number(id), "hp"]),
      ...(cfg?.spPotion?.items || []).map((id) => [Number(id), "sp"]),
      ...(cfg?.buffPotion?.items || []).map((id) => [Number(id), "buff"]),
    ];
    let added = 0;
    for (const [id, fallbackCat] of candidates) {
      if (!Number.isFinite(id) || id <= 0 || existing.has(id)) continue;
      const cat = (itemCatMap && itemCatMap.get(id)) || fallbackCat;
      const def = defaultSupplyQtyForItem(id, cat);
      setSupplyRule(cfg, id, { source: def.source, below: def.below, qty: def.qty });
      existing.add(id);
      added += 1;
    }
    return added;
  }

  function importInventorySupplies(cfg, inventory = [], itemCatMap = null) {
    const existing = new Set(listMergedSupplyRules(cfg).map((r) => r.itemId));
    const supplyCats = new Set(["hp", "sp", "hpsp", "buff", "ammo"]);
    const quickIds = new Set([...QUICK_SUPPLY_ITEMS.map((x) => x.id), ...QUICK_ARROW_ITEMS.map((x) => x.id), 715, 716, 717, 678, 525]);
    let added = 0;
    for (const it of (Array.isArray(inventory) ? inventory : [])) {
      const id = Number(it?.itemId ?? it?.id);
      if (!Number.isFinite(id) || id <= 0 || existing.has(id)) continue;
      const cat = (itemCatMap && itemCatMap.get(id)) || "";
      if (!quickIds.has(id) && !QUIVER_TO_ARROW[id] && !supplyCats.has(cat)) continue;
      const def = defaultSupplyQtyForItem(id, cat);
      setSupplyRule(cfg, id, { source: def.source, below: def.below, qty: def.qty });
      existing.add(id);
      added += 1;
    }
    return added;
  }

  const SONG_DANCE_SKILLS = new Set([
    "BA_WHISTLE", "BA_ASSASSINCROSS", "BA_POEMBRAGI", "BA_APPLEIDUN", "BA_DISSONANCE",
    "DC_HUMMING", "DC_DONTFORGETME", "DC_FORTUNEKISS", "DC_SERVICEFORYOU", "DC_UGLYDANCE",
    "BD_LULLABY", "BD_RICHMANKIM", "BD_ETERNALCHAOS", "BD_DRUMBATTLEFIELD",
    "BD_RINGNIBELUNGEN", "BD_ROKISWEIL", "BD_INTOABYSS", "BD_SIEGFRIED",
    "CG_MOONLIT", "CG_HERMODE",
  ]);

  function isSongOrDanceSkill(skillId) {
    return SONG_DANCE_SKILLS.has(String(skillId || ""));
  }

  function toggleSongAllyLackCond(skillRule, mode = "allyLacks") {
    if (!skillRule || !skillRule.skill) return skillRule;
    const key = mode === "allyAnyLacks" ? "allyAnyLacks" : "allyLacks";
    const otherKey = key === "allyLacks" ? "allyAnyLacks" : "allyLacks";
    const sid = String(skillRule.skill);
    const cur = isPlainObject(skillRule.cond) ? clone(skillRule.cond) : {};
    const list = Array.isArray(cur[key]) ? cur[key].map(String) : [];
    const hasIt = list.includes(sid);
    if (hasIt) {
      const nextList = list.filter((x) => x !== sid);
      if (nextList.length) cur[key] = nextList; else delete cur[key];
    } else {
      cur[key] = [...list, sid];
      if (Array.isArray(cur[otherKey])) {
        const nextOther = cur[otherKey].map(String).filter((x) => x !== sid);
        if (nextOther.length) cur[otherKey] = nextOther; else delete cur[otherKey];
      }
    }
    const cleaned = cleanCondObject(cur);
    if (cleaned) skillRule.cond = cleaned; else delete skillRule.cond;
    return skillRule;
  }

  function upsertSongInterruptRule(cfg, sec = 3) {
    if (!cfg || typeof cfg !== "object") return { index: -1, created: false };
    if (!Array.isArray(cfg.skills)) cfg.skills = [];
    const targetSec = clampInt(sec, 1, 300, 3);
    const existingIdx = cfg.skills.findIndex((s) => s && s.skill === "BD_ADAPTATION");
    if (existingIdx >= 0) {
      const cur = cfg.skills[existingIdx];
      cur.lv = 1;
      cur.use = "buff";
      cur.percent = 0;
      delete cur.enabled;
      cur.cond = { ...(isPlainObject(cur.cond) ? cur.cond : {}), performingSec: targetSec };
      return { index: existingIdx, created: false };
    }
    const rule = {
      skill: "BD_ADAPTATION",
      lv: 1,
      use: "buff",
      percent: 0,
      cond: { performingSec: targetSec },
    };
    cfg.skills.unshift(rule);
    return { index: 0, created: true };
  }

  function buildEquipRuleFromWorn(equipment, inventory) {
    const eq = isPlainObject(equipment) ? equipment : {};
    const invUids = new Set(
      (Array.isArray(inventory) ? inventory : [])
        .filter((it) => it && it.uid != null)
        .map((it) => Number(it.uid))
    );
    const hasUid = (u) => {
      const n = Number(u);
      return Number.isFinite(n) && n > 0 && invUids.has(n);
    };
    const rule = {};
    if (hasUid(eq.weapon)) rule.weapon = Number(eq.weapon);
    if (hasUid(eq.shield)) rule.shield = Number(eq.shield);
    if (hasUid(eq.ammo)) rule.ammo = Number(eq.ammo);
    const gearKeys = ["headTop", "headMid", "headLow", "armor", "garment", "shoes", "accessory1", "accessory2"];
    const gear = [];
    for (const k of gearKeys) {
      const u = Number(eq[k]);
      if (hasUid(u) && !gear.includes(u) && gear.length < 8) gear.push(u);
    }
    if (gear.length) rule.gear = gear;
    return rule;
  }

  // ==========================================================================
  // Quick Stat Allocation (/str 99 & 6-stat target planner, official p7.44+)
  // ==========================================================================
  const MAX_STAT_VALUE = 99;
  const ALLOCATE_BATCH_MAX = 300;
  const VALID_STAT_KEYS = STAT_KEYS.map((s) => s.id);

  function statRaiseCost(current) {
    const c = Math.max(1, Math.floor(Number(current) || 1));
    return Math.floor((c - 1) / 10) + 2;
  }

  /**
   * Parses stat command input such as "/str 99", "str 99", or "/str 99 /agi 80 dex 50".
   * Returns { ok, targets, error }.
   */
  function parseStatCommandText(input) {
    const raw = String(input || "").trim();
    if (!raw) return { ok: false, targets: {}, error: "請輸入指令，例如：/str 99" };
    const tokens = raw.split(/[\s,，;；]+/).filter(Boolean);
    const targets = {};
    let i = 0;
    while (i < tokens.length) {
      const key = tokens[i].replace(/^\//, "").toLowerCase();
      if (!VALID_STAT_KEYS.includes(key)) {
        return {
          ok: false,
          targets: {},
          error: `不認得的屬性「${tokens[i]}」；可用：str、agi、vit、int、dex、luk（例如 /str 99）`,
        };
      }
      const valStr = tokens[i + 1];
      if (valStr === undefined || !/^\d+$/.test(valStr)) {
        return {
          ok: false,
          targets: {},
          error: `用法：/${key} 數字（例如 /${key} 99，把 ${key.toUpperCase()} 點到指定數值，上限 ${MAX_STAT_VALUE}）`,
        };
      }
      const val = Number(valStr);
      if (val < 2) {
        return {
          ok: false,
          targets: {},
          error: `${key.toUpperCase()} 目標數值需為 2～${MAX_STAT_VALUE}（是點到這個數字，不是加這麼多）`,
        };
      }
      targets[key] = Math.min(val, MAX_STAT_VALUE);
      i += 2;
    }
    if (!Object.keys(targets).length) {
      return { ok: false, targets: {}, error: "請輸入指令，例如：/str 99" };
    }
    return { ok: true, targets, error: "" };
  }

  /**
   * Computes exact official allocateStats plan(s) for raising currentStats toward targets
   * within availablePoints. Automatically chunks commands if total added points > 300.
   */
  function planStatAllocation(currentStats, availablePoints, targets) {
    const curStats = isPlainObject(currentStats) ? currentStats : {};
    let left = Math.max(0, Math.floor(Number(availablePoints) || 0));
    const plan = {};
    const changes = [];
    let totalAdded = 0;
    let totalSpent = 0;
    let totalShortfall = 0;

    for (const key of VALID_STAT_KEYS) {
      if (!isPlainObject(targets) || targets[key] === undefined || targets[key] === null || targets[key] === "") continue;
      const cur = clampInt(curStats[key], 1, MAX_STAT_VALUE, 1);
      const goal = clampInt(targets[key], 1, MAX_STAT_VALUE, cur);
      if (goal <= cur) continue;

      let n = 0;
      let spent = 0;
      while (cur + n < goal && left >= statRaiseCost(cur + n)) {
        const cost = statRaiseCost(cur + n);
        left -= cost;
        spent += cost;
        n += 1;
      }
      let shortfall = 0;
      for (let v = cur + n; v < goal; v += 1) shortfall += statRaiseCost(v);

      if (n > 0) plan[key] = n;
      totalAdded += n;
      totalSpent += spent;
      totalShortfall += shortfall;
      changes.push({
        stat: key,
        label: key.toUpperCase(),
        from: cur,
        to: cur + n,
        target: goal,
        added: n,
        spent,
        shortfall,
      });
    }

    if (!changes.length) {
      return {
        ok: false,
        plan: {},
        commands: [],
        changes: [],
        totalAdded: 0,
        spent: 0,
        remaining: left,
        shortfall: 0,
        error: "指定屬性皆已達目標數值，無需分配。",
      };
    }
    if (totalAdded === 0) {
      const first = changes[0];
      const nextCost = statRaiseCost(first.from);
      return {
        ok: false,
        plan: {},
        commands: [],
        changes,
        totalAdded: 0,
        spent: 0,
        remaining: left,
        shortfall: totalShortfall,
        error: `屬性點不足：${first.label} ${first.from} → ${first.from + 1} 需要 ${nextCost} 點，目前剩 ${left} 點。`,
      };
    }

    // Chunk into official GROWTH_BATCH_MAX (300) commands
    const commands = [];
    let batch = {};
    let batchCount = 0;
    for (const key of VALID_STAT_KEYS) {
      let rem = plan[key] || 0;
      while (rem > 0) {
        const room = ALLOCATE_BATCH_MAX - batchCount;
        const take = Math.min(rem, room);
        batch[key] = (batch[key] || 0) + take;
        batchCount += take;
        rem -= take;
        if (batchCount >= ALLOCATE_BATCH_MAX) {
          commands.push({ type: "allocateStats", stats: batch });
          batch = {};
          batchCount = 0;
        }
      }
    }
    if (batchCount > 0) commands.push({ type: "allocateStats", stats: batch });

    const parts = changes
      .filter((c) => c.added > 0)
      .map((c) => `${c.label} ${c.from}→${c.to}${c.to < c.target ? `(目標${c.target}差${c.shortfall}點)` : ""}`);
    const summary = totalShortfall > 0
      ? `點數不夠全滿，將先點：${parts.join("、")}（花費 ${totalSpent} 點，剩 ${left} 點）`
      : `${parts.join("、")}（花費 ${totalSpent} 點，剩 ${left} 點）`;

    return {
      ok: true,
      plan,
      commands,
      changes,
      totalAdded,
      spent: totalSpent,
      remaining: left,
      shortfall: totalShortfall,
      summary,
      error: "",
    };
  }

  function exportAutoConfigJson(config, meta = {}) {
    return {
      format: "ro-idle-autoconfig",
      version: 1,
      name: String(meta.name || "帳號櫃匯出").slice(0, 40),
      job: String(meta.job || ""),
      exportedAt: Date.now(),
      config: clone(config || {}),
    };
  }

  function parseImportedAutoConfigJson(rawText) {
    const parsed = typeof rawText === "string" ? JSON.parse(rawText) : rawText;
    if (!isPlainObject(parsed)) throw new Error("JSON 格式不正確。");
    if (parsed.format === "ro-idle-autoconfig" && isPlainObject(parsed.config)) {
      return {
        name: String(parsed.name || "匯入設定").trim().slice(0, 40),
        sections: Array.isArray(parsed.sections) ? parsed.sections : null,
        config: clone(parsed.config),
      };
    }
    if (typeof parsed.lockMap === "string" || isPlainObject(parsed.hpPotion) || Array.isArray(parsed.skills)) {
      return { name: "匯入設定", sections: null, config: clone(parsed) };
    }
    throw new Error("這不是有效的掛機設定檔（ro-idle-autoconfig）。");
  }

  const exported = {
    NUMERIC_PROFILE_RE,
    SYNC_SECTIONS,
    CLEAR_SECTIONS,
    TAB_SECTION_MAP,
    SYNC_PRESETS,
    getSyncPresetSections,
    QUIVER_ARROWS,
    QUIVER_TO_ARROW,
    ARROW_TO_QUIVER,
    hasArrowQuiver,
    DEFAULT_WORLD_STAGE,
    setWorldMeta,
    getWorldMeta,
    hashMaskRegion,
    getMapStage,
    getMapRegion,
    getStageLabel,
    isMapOpenInWorld,
    parseWorldSwitchesFromBundle,
    JOB_FAMILY_DEFS,
    formatJobFamilyLabel,
    getJobFamilyOptions,
    OVERRIDE_PICK_MAX,
    OVERRIDE_LOOT_MAX,
    GLOBAL_LOOT_MAX,
    ITEM_CAT_LABELS,
    GEMSTONE_ITEMS,
    STAT_KEYS,
    ELEMENTS,
    RACES,
    SIZES,
    MACRO_STEP_DEFS,
    HOMUN_SKILLS,
    SUPPORT_SCOPE,
    HEAL_TOO,
    AILMENT_LABELS,
    MOB_STATUS_LABELS,
    JOB_FAMILY_OPTIONS,
    COND_BLOCK_DEFS,
    SONG_DANCE_SKILLS,
    isSongOrDanceSkill,
    toggleSongAllyLackCond,
    upsertSongInterruptRule,
    buildEquipRuleFromWorn,
    clone,
    deepEqual,
    clampInt,
    uniqueIds,
    uniqueStrings,
    moveItem,
    ensureDraftShape,
    diffConfigPaths,
    describeConfigDiff,
    mergeConfigChanges,
    mergeConfigDelta,
    expandSectionIds,
    expandClearSectionIds,
    clearConfigSections,
    summarizeClearSections,
    buildBatchClearPlan,
    mergeSectionKeys,
    listNumericProfiles,
    recommendSyncMode,
    resolveTargetProfiles,
    profileDraftCommand,
    buildSaveCommands,
    buildBatchSyncPlan,
    buildDeltaBatchSyncPlan,
    buildSyncClipboardPayload,
    validateSyncClipboard,
    buildClipboardApplyPlan,
    toggleIdInList,
    upsertRestockRule,
    removeRestockRule,
    upsertGemRule,
    removeGemRule,
    setStorageKeep,
    isMapLootAction,
    getLootFlags,
    collectAllConfiguredLootIds,
    summarizeItemLootRules,
    findDiscardWarnings,
    applyBulkLootAction,
    toggleSingleLootAction,
    buildDropItemsForMaps,
    applyRotationRarePickupByMap,
    QUICK_SUPPLY_ITEMS,
    QUICK_ARROW_ITEMS,
    petSupply,
    isShopBuyableItem,
    defaultSupplyQtyForItem,
    listMergedSupplyRules,
    setSupplyRule,
    importPotionsToSupply,
    importInventorySupplies,
    upsertMonsterRule,
    removeMonsterRule,
    applyMonsterControlPatch,
    applyBatchMonsterPreset,
    getMapOverrideMonsterRules,
    setMapOverrideMonsterRules,
    getMapOverrideEntry,
    patchMapOverrideLoot,
    removeMapOverrideForMap,
    listConfiguredMapOverrides,
    clearMapOverrideSection,
    clearAllMapOverrideSections,
    MAP_OVERRIDE_STASH_KEY,
    MAP_OVERRIDE_STASH_MAX,
    MAP_OVERRIDES_MAX,
    sanitizeMapOverrideEntry,
    summarizeMapOverrideEntry,
    extractMapOverrideForStash,
    extractMapOverrideEntryAt,
    normalizeMapOverrideStash,
    upsertMapOverrideStash,
    renameMapOverrideStash,
    removeFromMapOverrideStash,
    applyStashedMapOverride,
    stashAndReleaseMapOverride,
    stashAllMapOverrides,
    ensureMapRotation,
    addRotationStop,
    addGeneratorStop,
    needsChain,
    copyLeaderRoute,
    leaderTransferPlan,
    rotationPartySize,
    rotationPlan,
    readChain,
    followerMemory,
    appendMacroCopy,
    isHandoff,
    cleanCondObject,
    statRaiseCost,
    parseStatCommandText,
    planStatAllocation,
    exportAutoConfigJson,
    parseImportedAutoConfigJson,
  };

  root.QuickConfigModel = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);


      // [Module 3/3] bag-item-config-enhancer.js
(function (root) {
  const M = root.QuickConfigModel;
  const RETRYABLE_CODES = new Set(["BUSY_CATCHING_UP", "SERVER_BUSY", "RATE_LIMITED", "REVISION_CONFLICT"]);
  const IMG_ID_RE = /\/(?:item|card|collection)\/(\d+)\.(?:png|webp|jpg|gif)(?:[?#]|$)/i;
  const MAX_POTION_LIST = 20;

  const RULE_OF = {
    hp: "hpPotion",
    sp: "spPotion",
    buff: "buffPotion",
  };

  const USE_META = {
    none: { label: "不自動用", short: "不用" },
    hp: { label: "HP 藥水", short: "HP藥水" },
    sp: { label: "SP 藥水", short: "SP藥水" },
    buff: { label: "增益藥水", short: "增益藥水" },
  };

  const PRESETS_BY_KIND = {
    buff: [
      { label: "1→3", below: 1, qty: 3 },
      { label: "2→5", below: 2, qty: 5 },
      { label: "5→10", below: 5, qty: 10 },
    ],
    potion: [
      { label: "20→100", below: 20, qty: 100 },
      { label: "50→200", below: 50, qty: 200 },
      { label: "100→300", below: 100, qty: 300 },
    ],
    ammo: [
      { label: "200→1000", below: 200, qty: 1000 },
      { label: "500→2000", below: 500, qty: 2000 },
      { label: "1000→3000", below: 1000, qty: 3000 },
    ],
    consumable: [
      { label: "5→30", below: 5, qty: 30 },
      { label: "10→60", below: 10, qty: 60 },
      { label: "20→100", below: 20, qty: 100 },
    ],
  };

  function getSupplyPresets(meta) {
    if (!meta) return PRESETS_BY_KIND.consumable;
    if (meta.c === "ammo") return PRESETS_BY_KIND.ammo;
    const uses = Array.isArray(meta.u) ? meta.u : [];
    if (uses.includes("hp") || uses.includes("sp")) return PRESETS_BY_KIND.potion;
    if (uses.includes("buff")) return PRESETS_BY_KIND.buff;
    return PRESETS_BY_KIND.consumable;
  }

  function resolveBagItemId({ itemName, imgSrc, snapshot, itemSupplyMeta, itemLabels } = {}) {
    if (typeof imgSrc === "string" && imgSrc) {
      const m = imgSrc.match(IMG_ID_RE);
      if (m) {
        const id = Number(m[1]);
        if (Number.isInteger(id) && id > 0) return id;
      }
    }
    const cleanName = String(itemName || "").trim();
    if (!cleanName) return null;

    const meta = itemSupplyMeta && typeof itemSupplyMeta === "object" ? itemSupplyMeta : {};
    const labelById = new Map();
    const idsByName = new Map();
    if (Array.isArray(itemLabels)) {
      for (const row of itemLabels) {
        if (!Array.isArray(row) || row.length < 2) continue;
        const id = Number(row[0]);
        const name = String(row[1] || "").trim();
        if (!Number.isInteger(id) || id <= 0 || !name) continue;
        labelById.set(id, name);
        let arr = idsByName.get(name);
        if (!arr) {
          arr = [];
          idsByName.set(name, arr);
        }
        arr.push(id);
      }
    }
    for (const [idStr, info] of Object.entries(meta)) {
      const id = Number(idStr);
      const name = String(info?.n || "").trim();
      if (!Number.isInteger(id) || id <= 0 || !name) continue;
      if (!labelById.has(id)) labelById.set(id, name);
      let arr = idsByName.get(name);
      if (!arr) {
        arr = [];
        idsByName.set(name, arr);
      }
      if (!arr.includes(id)) arr.push(id);
    }

    // 1. Prefer items currently in character's backpack (unambiguous for bag panel)
    const inv = Array.isArray(snapshot?.inventory) ? snapshot.inventory : [];
    const bagMatches = [];
    for (const st of inv) {
      if (!st || !st.itemId || !(Number(st.qty) > 0)) continue;
      const id = Number(st.itemId);
      const n = meta[String(id)]?.n || labelById.get(id) || "";
      if (n === cleanName && !bagMatches.includes(id)) bagMatches.push(id);
    }
    if (bagMatches.length === 1) return bagMatches[0];
    if (bagMatches.length > 1) {
      // Prefer non-equipment item if name collision ever occurs
      const nonEquip = bagMatches.find((id) => Boolean(meta[String(id)]));
      return nonEquip ?? bagMatches[0];
    }

    // 2. Fallback to catalog name map
    const candidates = idsByName.get(cleanName) || [];
    if (candidates.length === 1) return candidates[0];
    if (candidates.length > 1) {
      const nonEquip = candidates.find((id) => Boolean(meta[String(id)]));
      return nonEquip ?? candidates[0];
    }
    return null;
  }

  function readItemBagConfigState(snapshot, itemId, itemMeta) {
    const id = Number(itemId);
    const cfg = snapshot?.config && typeof snapshot.config === "object" ? snapshot.config : {};
    const meta = itemMeta && typeof itemMeta === "object" ? itemMeta : null;
    const allowedUses = Array.isArray(meta?.u) ? meta.u.filter((u) => u === "hp" || u === "sp" || u === "buff") : [];

    const hpItems = Array.isArray(cfg.hpPotion?.items) ? cfg.hpPotion.items.map(Number) : [];
    const spItems = Array.isArray(cfg.spPotion?.items) ? cfg.spPotion.items.map(Number) : [];
    const buffItems = Array.isArray(cfg.buffPotion?.items) ? cfg.buffPotion.items.map(Number) : [];

    let use = "none";
    if (hpItems.includes(id)) use = "hp";
    else if (spItems.includes(id)) use = "sp";
    else if (buffItems.includes(id)) use = "buff";

    const listsByUse = {
      hp: { items: hpItems, enabled: Boolean(cfg.hpPotion?.enabled), belowPercent: Number(cfg.hpPotion?.belowPercent) || 50 },
      sp: { items: spItems, enabled: Boolean(cfg.spPotion?.enabled), belowPercent: Number(cfg.spPotion?.belowPercent) || 25 },
      buff: { items: buffItems, enabled: Boolean(cfg.buffPotion?.enabled), belowPercent: 0 },
    };

    const activeListInfo = use !== "none" ? listsByUse[use] : null;
    const priorityIndex = activeListInfo ? activeListInfo.items.indexOf(id) : -1;
    const priorityRank = priorityIndex >= 0 ? priorityIndex + 1 : 0;

    const restockRule = (Array.isArray(cfg.restock) ? cfg.restock : []).find((r) => r && Number(r.itemId) === id) || null;
    const townBuyRule = (Array.isArray(cfg.townBuy) ? cfg.townBuy : []).find((r) => r && Number(r.itemId) === id) || null;
    const activeRule = townBuyRule || restockRule;
    const presets = getSupplyPresets(meta);
    const defPreset = presets[0] || { below: 5, qty: 30 };

    const inv = Array.isArray(snapshot?.inventory) ? snapshot.inventory : [];
    const bagQty = inv
      .filter((st) => st && Number(st.itemId) === id && !st.locked && Number(st.qty) > 0)
      .reduce((sum, st) => sum + Math.floor(Number(st.qty) || 0), 0);

    const hasQuiver = Boolean(M?.hasArrowQuiver?.(id));
    const autoBuy = cfg.autoBuy && typeof cfg.autoBuy === "object" ? cfg.autoBuy : {};
    const isAmmo = meta?.c === "ammo";
    const isGem = [715, 716, 717].includes(id);
    const isWing = id === 601 || id === 602;
    const isGlass = id === 611;
    const shopBuyable = Boolean(meta?.s);
    const canInstantPotion = (allowedUses.includes("hp") || allowedUses.includes("sp")) && shopBuyable;
    const gemRule = isGem
      ? (Array.isArray(autoBuy.gems) ? autoBuy.gems : []).find((g) => g && Number(g.itemId) === id) || null
      : null;

    const conflicts = [];
    if (Array.isArray(cfg.autoSell) && cfg.autoSell.some((v) => Number(v) === id)) conflicts.push("回城賣出");
    if (Array.isArray(cfg.autoDiscard) && cfg.autoDiscard.some((v) => Number(v) === id)) conflicts.push("丟棄清單");
    if (Array.isArray(cfg.autoStorage?.items) && cfg.autoStorage.items.some((v) => Number(v) === id)) conflicts.push("自動存倉");

    return {
      itemId: id,
      name: meta?.n || `#${id}`,
      category: meta?.c || "etc",
      canSupply: meta?.c !== "equipment",
      shopBuyable,
      shopPrice: meta?.p != null ? Number(meta.p) : null,
      bagQty,
      allowedUses,
      use,
      priorityIndex,
      priorityRank,
      listsByUse,
      useRestock: Boolean(restockRule),
      useTownBuy: Boolean(townBuyRule),
      below: Number.isFinite(Number(activeRule?.below)) && Number(activeRule?.below) > 0
        ? Math.floor(Number(activeRule.below))
        : defPreset.below,
      qty: Number.isFinite(Number(activeRule?.qty)) && Number(activeRule?.qty) > 0
        ? Math.floor(Number(activeRule.qty))
        : defPreset.qty,
      isAmmo,
      hasQuiver,
      packQuiver: Boolean(hasQuiver && townBuyRule && townBuyRule.pack !== undefined),
      packKeep: townBuyRule && Number.isFinite(Number(townBuyRule.pack))
        ? Math.max(0, Math.floor(Number(townBuyRule.pack)))
        : 0,
      autoOpenQuiver: Boolean(hasQuiver && Array.isArray(autoBuy.quivers) && autoBuy.quivers.some((v) => Number(v) === id)),
      quiverBelow: Number.isFinite(Number(autoBuy.quiverBelow)) && Number(autoBuy.quiverBelow) >= 0
        ? Math.floor(Number(autoBuy.quiverBelow))
        : 0,
      autoBuyArrow: Boolean(isAmmo && autoBuy.arrows?.enabled && Number(autoBuy.arrows?.itemId) === id),
      autoBuyArrowQty: Number.isFinite(Number(autoBuy.arrows?.qty)) && Number(autoBuy.arrows?.qty) > 0
        ? Math.floor(Number(autoBuy.arrows.qty))
        : 500,
      canInstantPotion,
      instantPotion: Boolean(Array.isArray(autoBuy.potions) && autoBuy.potions.some((v) => Number(v) === id)),
      isGem,
      instantGem: Boolean(gemRule),
      gemBelow: Number.isFinite(Number(gemRule?.below)) && Number(gemRule?.below) > 0 ? Math.floor(Number(gemRule.below)) : 20,
      gemUpTo: Number.isFinite(Number(gemRule?.upTo)) && Number(gemRule?.upTo) > 0 ? Math.floor(Number(gemRule.upTo)) : 100,
      isWing,
      instantWing: Boolean(isWing && autoBuy.wings),
      isGlass,
      instantGlass: Boolean(isGlass && autoBuy.glass),
      conflicts,
    };
  }

  function buildBagItemConfigPlan(model, snapshot, itemId, itemMeta, input = {}) {
    const id = Number(itemId);
    if (!model || !snapshot || typeof snapshot !== "object" || !snapshot.config || !Number.isInteger(id) || id <= 0) {
      return { ok: false, changed: false, commands: [], syncedProfiles: [], cleanedConflicts: [], note: "缺少角色設定或無效道具 ID" };
    }
    const meta = itemMeta && typeof itemMeta === "object" ? itemMeta : { c: "etc", u: [], s: 0 };
    if (meta.c === "equipment") {
      return { ok: false, changed: false, commands: [], syncedProfiles: [], cleanedConflicts: [], note: "裝備不支援藥水／補給設定" };
    }

    const allowedUses = Array.isArray(meta.u) ? meta.u.filter((u) => u === "hp" || u === "sp" || u === "buff") : [];
    const wantUse = input.use === "hp" || input.use === "sp" || input.use === "buff" ? input.use : "none";
    if (wantUse !== "none" && !allowedUses.includes(wantUse)) {
      return { ok: false, changed: false, commands: [], syncedProfiles: [], cleanedConflicts: [], note: `此道具無法設為${USE_META[wantUse]?.label || wantUse}` };
    }

    const shopBuyable = Boolean(meta.s);
    const wantRestock = Boolean(input.useRestock);
    const wantTownBuy = Boolean(input.useTownBuy) && shopBuyable;
    const cleanBelow = Math.max(1, Math.min(30000, Math.floor(Number(input.below) || 0)));
    const cleanQty = Math.max(1, Math.min(30000, Math.floor(Number(input.qty) || 0)));

    if ((wantRestock || wantTownBuy) && cleanQty < cleanBelow) {
      return { ok: false, changed: false, commands: [], syncedProfiles: [], cleanedConflicts: [], note: "補貨目標數量不可小於觸發門檻" };
    }

    const baseConfig = model.ensureDraftShape(snapshot.config);
    const draft = model.clone(baseConfig);

    // 1. Update potion role + exact priority rank (1-based)
    for (const [u, key] of Object.entries(RULE_OF)) {
      const rule = draft[key];
      const others = (Array.isArray(rule.items) ? rule.items : []).map(Number).filter((x) => x > 0 && x !== id);
      if (u === wantUse) {
        if (others.length >= MAX_POTION_LIST) {
          return { ok: false, changed: false, commands: [], syncedProfiles: [], cleanedConflicts: [], note: `${USE_META[u].label}清單已達上限（${MAX_POTION_LIST} 種）` };
        }
        const rawRank = Number(input.priorityRank);
        const targetIdx = Number.isFinite(rawRank) && rawRank >= 1
          ? Math.max(0, Math.min(others.length, Math.floor(rawRank) - 1))
          : others.length;
        const nextItems = others.slice();
        nextItems.splice(targetIdx, 0, id);
        rule.items = nextItems;
        if (input.listEnabled !== undefined) {
          rule.enabled = Boolean(input.listEnabled);
        }
        if ((u === "hp" || u === "sp") && input.belowPercent !== undefined) {
          const pct = Math.floor(Number(input.belowPercent));
          if (Number.isFinite(pct) && pct >= 1 && pct <= 99) {
            rule.belowPercent = pct;
          }
        }
      } else {
        rule.items = others;
      }
    }

    // Remove from autoBuy.potions if no longer an HP/SP potion (official invariant)
    if (wantUse !== "hp" && wantUse !== "sp") {
      draft.autoBuy.potions = (draft.autoBuy.potions || []).filter((x) => Number(x) !== id);
    } else if (shopBuyable && input.instantPotion !== undefined) {
      const cur = (draft.autoBuy.potions || []).map(Number).filter((x) => x > 0 && x !== id);
      draft.autoBuy.potions = input.instantPotion ? [...cur, id] : cur;
    }

    // 2. Update restock & townBuy (synchronized below / qty, preserving existing cond)
    const prevRestock = (draft.restock || []).find((r) => r && Number(r.itemId) === id);
    const prevTownBuy = (draft.townBuy || []).find((r) => r && Number(r.itemId) === id);
    const existingCond = prevTownBuy?.cond || prevRestock?.cond || null;
    const baseExtra = existingCond ? { cond: existingCond } : null;

    if (wantRestock) {
      draft.restock = model.upsertRestockRule(draft.restock, id, cleanBelow, cleanQty, baseExtra);
    } else {
      draft.restock = model.removeRestockRule(draft.restock, id);
    }

    const hasQuiver = Boolean(model.hasArrowQuiver?.(id));
    if (wantTownBuy) {
      const tbExtra = { ...(baseExtra || {}) };
      if (hasQuiver) {
        if (input.packQuiver) {
          tbExtra.pack = Math.max(0, Math.min(30000, Math.floor(Number(input.packKeep) || 0)));
        } else {
          tbExtra.pack = null;
        }
      }
      draft.townBuy = model.upsertRestockRule(draft.townBuy, id, cleanBelow, cleanQty, tbExtra);
    } else {
      draft.townBuy = model.removeRestockRule(draft.townBuy, id);
    }

    // 3. Arrow quiver auto-open & instant arrow auto-buy
    if (hasQuiver && input.autoOpenQuiver !== undefined) {
      const curQ = (draft.autoBuy.quivers || []).map(Number).filter((x) => x > 0 && x !== id);
      draft.autoBuy.quivers = input.autoOpenQuiver ? [...curQ, id] : curQ;
      if (input.autoOpenQuiver && input.quiverBelow !== undefined) {
        draft.autoBuy.quiverBelow = Math.max(0, Math.min(30000, Math.floor(Number(input.quiverBelow) || 0)));
      }
    }
    if (meta.c === "ammo" && input.autoBuyArrow !== undefined) {
      const curArrowId = Number(draft.autoBuy.arrows?.itemId || 0);
      if (input.autoBuyArrow) {
        const aQty = Math.max(1, Math.min(30000, Math.floor(Number(input.autoBuyArrowQty) || 500)));
        draft.autoBuy.arrows = { ...draft.autoBuy.arrows, enabled: true, itemId: id, qty: aQty };
      } else if (curArrowId === id) {
        draft.autoBuy.arrows = { ...draft.autoBuy.arrows, enabled: false };
      }
    }

    // 4. Special consumable instant auto-buy (gems / wings / magnifier)
    if ([715, 716, 717].includes(id) && input.instantGem !== undefined) {
      if (input.instantGem) {
        const gBelow = Math.max(1, Math.min(30000, Math.floor(Number(input.gemBelow) || 20)));
        const gUpTo = Math.max(1, Math.min(30000, Math.floor(Number(input.gemUpTo) || 100)));
        if (gUpTo < gBelow) {
          return { ok: false, changed: false, commands: [], syncedProfiles: [], cleanedConflicts: [], note: "魔力礦石補至數量不可小於觸發門檻" };
        }
        draft.autoBuy.gems = model.upsertGemRule(draft.autoBuy.gems, id, gBelow, gUpTo);
      } else {
        draft.autoBuy.gems = (draft.autoBuy.gems || []).filter((g) => g && Number(g.itemId) !== id);
      }
    }
    if ((id === 601 || id === 602) && input.instantWing !== undefined) {
      draft.autoBuy.wings = Boolean(input.instantWing);
    }
    if (id === 611 && input.instantGlass !== undefined) {
      draft.autoBuy.glass = Boolean(input.instantGlass);
    }

    // 5. Auto-clean conflicting autoSell / autoDiscard / autoStorage rules
    const cleanedConflicts = [];
    const hasActiveUseOrSupply = wantUse !== "none"
      || wantRestock
      || wantTownBuy
      || Boolean(input.instantPotion && (wantUse === "hp" || wantUse === "sp"))
      || Boolean(input.autoBuyArrow && meta.c === "ammo")
      || Boolean(input.instantGem && [715, 716, 717].includes(id));

    if (hasActiveUseOrSupply) {
      if (Array.isArray(draft.autoSell) && draft.autoSell.some((v) => Number(v) === id)) {
        draft.autoSell = draft.autoSell.filter((v) => Number(v) !== id);
        cleanedConflicts.push("回城賣出");
      }
      if (Array.isArray(draft.autoDiscard) && draft.autoDiscard.some((v) => Number(v) === id)) {
        draft.autoDiscard = draft.autoDiscard.filter((v) => Number(v) !== id);
        cleanedConflicts.push("丟棄清單");
      }
    }
    if (wantRestock && Array.isArray(draft.autoStorage?.items) && draft.autoStorage.items.some((v) => Number(v) === id)) {
      draft.autoStorage.items = draft.autoStorage.items.filter((v) => Number(v) !== id);
      if (draft.autoStorage.keep && Object.prototype.hasOwnProperty.call(draft.autoStorage.keep, id)) {
        delete draft.autoStorage.keep[id];
      }
      if (draft.autoStorage.items.length === 0) {
        draft.autoStorage.enabled = false;
      }
      cleanedConflicts.push("自動存倉");
    }

    const syncMode = model.recommendSyncMode(snapshot);
    const savePlan = model.buildSaveCommands(snapshot, baseConfig, draft, { syncMode });
    return {
      ok: true,
      changed: savePlan.commands.length > 0,
      commands: savePlan.commands,
      syncedProfiles: savePlan.syncedProfiles || [],
      cleanedConflicts,
      note: "",
    };
  }

  function extractCommandView(body) {
    const view = body?.view && typeof body.view === "object" ? body.view : null;
    const snapshot = (view?.snapshot && typeof view.snapshot === "object")
      ? view.snapshot
      : (body?.snapshot && typeof body.snapshot === "object" ? body.snapshot : null);
    return { view, snapshot };
  }

  function classifyItemInfoButton(text) {
    const t = String(text || "").trim();
    if (!t) return "other";
    if (t === "使用") return "use";
    if (t === "裝備" || t === "裝進箭矢欄") return "equip";
    if (t === "裝備到左手") return "equipLeft";
    if (t === "卸下" || t === "卸下箭矢") return "unequip";
    if (/^修理/.test(t)) return "repair";
    if (/^[★☆]\s*(?:收藏|取消收藏)$/.test(t)) return "fav";
    if (/^(?:🔒|🔓)?\s*(?:上鎖|解鎖)$/u.test(t)) return "lock";
    if (/^(?:🔒|🔓)?\s*(?:上鎖這種道具|解除上鎖)$/u.test(t)) return "typeLock";
    if (t === "貼到聊天") return "paste";
    if (t === "丟棄") return "discard";
    if (/^賣給商店/.test(t)) return "sell";
    return "other";
  }

  function isBoilerplateHintText(text) {
    const t = String(text || "").trim();
    if (!t) return false;
    return /^(?:手動賣出只能在城鎮|通用商店在任何地點都能使用|保護中[（(]|上鎖後不會被賣掉|已上鎖：不能賣給商店)/.test(t);
  }

  const CATEGORY_LABEL_OF = {
    consumable: "消耗品",
    equipment: "裝備",
    ammo: "箭矢",
    card: "卡片",
    material: "材料",
    etc: "其他",
  };

  function findConfigFocusTargets(doc, { itemId = 0, itemName = "" } = {}) {
    if (!doc) return { tabBtn: null, expandBtn: null, listEl: null, bagViewRadio: null, searchInput: null, targetRow: null };
    const idStr = itemId ? String(itemId) : "";
    const cleanName = String(itemName || "").trim();

    // 1. UI2 SectionNav ("設定分類") or Classic OpenKore tablist ("OpenKore 設定檔")
    let tabBtn = null;
    const ui2NavBtns = [...doc.querySelectorAll('nav[aria-label="設定分類"] button')];
    for (const b of ui2NavBtns) {
      const t = (b.textContent || "").trim();
      if (/^(?:道具與補給|道具控制|道具設定)/.test(t)) {
        if (b.getAttribute("aria-current") !== "page") tabBtn = b;
        break;
      }
    }
    if (!tabBtn) {
      const koTabs = [...doc.querySelectorAll('[role="tablist"][aria-label="OpenKore 設定檔"] [role="tab"]')];
      for (const b of koTabs) {
        const t = (b.textContent || "").trim();
        if (/^(?:道具與補給|道具控制|道具設定)/.test(t)) {
          if (b.getAttribute("aria-selected") !== "true") tabBtn = b;
          break;
        }
      }
    }

    // 2. Collapsible Group legend toggle for 道具設定 / 道具控制
    let expandBtn = null;
    for (const b of doc.querySelectorAll('fieldset.xp-group > legend button[aria-expanded]')) {
      const t = (b.textContent || "").trim();
      if (/道具設定|道具控制/.test(t)) {
        if (b.getAttribute("aria-expanded") === "false") expandBtn = b;
        break;
      }
    }

    // 3. ItemSettingsTable list, view radio ("加上背包與本圖掉落"), search input, and target row
    const listEl = doc.querySelector('ul[aria-label="道具設定清單"]');
    let bagViewRadio = null;
    const rg = doc.querySelector('[role="radiogroup"][aria-label="道具設定顯示範圍"]');
    if (rg) {
      for (const lbl of rg.querySelectorAll("label")) {
        if ((lbl.textContent || "").includes("加上背包與本圖掉落")) {
          const r = lbl.querySelector('input[type="radio"]');
          if (r && !r.checked) bagViewRadio = r;
          break;
        }
      }
    }
    const searchInput = doc.querySelector('input[aria-label="搜尋道具設定"]');

    let targetRow = null;
    if (listEl) {
      if (idStr) {
        targetRow = listEl.querySelector(`[data-item="${idStr}"]`);
      }
      if (!targetRow && cleanName) {
        for (const li of listEl.querySelectorAll(":scope > li")) {
          const firstBold = li.querySelector("b, strong, button, span");
          const txt = (firstBold?.textContent || li.textContent || "").trim();
          if (txt === cleanName || txt.startsWith(`${cleanName} `) || txt.startsWith(`${cleanName}（`) || txt.startsWith(`${cleanName}(`)) {
            targetRow = li;
            break;
          }
        }
      }
    }

    return { tabBtn, expandBtn, listEl, bagViewRadio, searchInput, targetRow };
  }

  const exported = {
    USE_META,
    getSupplyPresets,
    resolveBagItemId,
    readItemBagConfigState,
    buildBagItemConfigPlan,
    extractCommandView,
    classifyItemInfoButton,
    isBoilerplateHintText,
    findConfigFocusTargets,
  };

  root.PQBagItemConfigEnhancer = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }

  if (typeof document === "undefined" || typeof window === "undefined" || !root.chrome?.runtime?.getURL) {
    return;
  }
  if (!/^https:\/\/playpq\.com$/i.test(window.location.origin)) {
    return;
  }

  let itemSupplyMetaCache = null;
  let itemLabelsCache = null;
  let itemNameById = new Map();
  let catalogLoading = null;
  let catalogForceTried = false;
  let liveSnapshot = null;
  let liveCharId = null;
  const charIdByName = new Map();
  let snapshotFetchInflight = null;
  let enhancing = false;
  let saving = false;
  let scheduleTimer = 0;
  let formDraft = null;
  let statusNotice = null;
  let pendingConfigFocus = null;
  let focusRetryTimer = 0;

  function setNativeInputValue(input, value) {
    try {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
      if (setter) setter.call(input, value);
      else input.value = value;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    } catch {}
  }

  function startPendingConfigFocus(itemId, itemName) {
    pendingConfigFocus = {
      itemId: Number(itemId) || 0,
      itemName: String(itemName || "").trim(),
      startedAt: Date.now(),
      switchedToBagView: false,
      clearedSearch: false,
    };
    clearTimeout(focusRetryTimer);
    focusRetryTimer = window.setTimeout(() => drivePendingConfigFocus(), 40);
  }

  function drivePendingConfigFocus() {
    if (!pendingConfigFocus) return;
    if (Date.now() - pendingConfigFocus.startedAt > 6500) {
      pendingConfigFocus = null;
      return;
    }
    const t = findConfigFocusTargets(document, pendingConfigFocus);

    // 1. Switch to 道具與補給 tab (UI2 SectionNav or Classic OpenKore)
    if (t.tabBtn) {
      t.tabBtn.click();
      clearTimeout(focusRetryTimer);
      focusRetryTimer = window.setTimeout(() => drivePendingConfigFocus(), 60);
      return;
    }

    // 2. Auto-expand collapsed 道具設定 / 道具控制 section
    if (t.expandBtn) {
      t.expandBtn.click();
      clearTimeout(focusRetryTimer);
      focusRetryTimer = window.setTimeout(() => drivePendingConfigFocus(), 60);
      return;
    }

    // 3. Once list is mounted, ensure item is visible (clear search / switch to 加上背包與本圖掉落 if needed)
    if (t.listEl && !t.targetRow) {
      if (t.searchInput && t.searchInput.value && !pendingConfigFocus.clearedSearch) {
        pendingConfigFocus.clearedSearch = true;
        setNativeInputValue(t.searchInput, "");
        clearTimeout(focusRetryTimer);
        focusRetryTimer = window.setTimeout(() => drivePendingConfigFocus(), 60);
        return;
      }
      if (t.bagViewRadio && !pendingConfigFocus.switchedToBagView) {
        pendingConfigFocus.switchedToBagView = true;
        t.bagViewRadio.click();
        clearTimeout(focusRetryTimer);
        focusRetryTimer = window.setTimeout(() => drivePendingConfigFocus(), 80);
        return;
      }
    }

    // 4. Target item row found -> scroll into view, focus, and highlight!
    if (t.targetRow) {
      const row = t.targetRow;
      pendingConfigFocus = null;
      clearTimeout(focusRetryTimer);
      try {
        row.scrollIntoView({ behavior: "smooth", block: "center" });
      } catch {
        try { row.scrollIntoView(); } catch {}
      }
      try {
        const focusable = row.querySelector('select:not(:disabled), input:not(:disabled), button:not(:disabled)');
        if (focusable && typeof focusable.focus === "function") {
          focusable.focus({ preventScroll: true });
        } else {
          if (!row.hasAttribute("tabindex")) row.setAttribute("tabindex", "-1");
          row.focus({ preventScroll: true });
        }
      } catch {}
      row.classList.remove("pq-bag-focus-hit");
      void row.offsetWidth;
      row.classList.add("pq-bag-focus-hit");
      window.setTimeout(() => row.classList.remove("pq-bag-focus-hit"), 2600);
      return;
    }

    // Still transitioning from Inventory tab to AutoConfig tab -> keep retrying briefly
    clearTimeout(focusRetryTimer);
    focusRetryTimer = window.setTimeout(() => drivePendingConfigFocus(), 80);
  }

  function rebuildItemNameMap() {
    itemNameById = new Map();
    if (Array.isArray(itemLabelsCache)) {
      for (const row of itemLabelsCache) {
        if (Array.isArray(row) && row.length >= 2) itemNameById.set(Number(row[0]), String(row[1]));
      }
    }
    if (itemSupplyMetaCache && typeof itemSupplyMetaCache === "object") {
      for (const [idStr, info] of Object.entries(itemSupplyMetaCache)) {
        if (info?.n) itemNameById.set(Number(idStr), String(info.n));
      }
    }
  }

  async function ensureCatalog() {
    if (itemSupplyMetaCache && Object.keys(itemSupplyMetaCache).length > 0) return true;
    if (catalogLoading) return catalogLoading;
    catalogLoading = (async () => {
      try {
        let res = await chrome.runtime.sendMessage({
          type: "ro-vault:get-catalogs",
          keys: ["itemSupplyMeta", "itemLabels"],
        });
        let meta = res?.ok && res.catalogs?.itemSupplyMeta && typeof res.catalogs.itemSupplyMeta === "object"
          ? res.catalogs.itemSupplyMeta
          : null;
        let labels = res?.ok && Array.isArray(res.catalogs?.itemLabels) ? res.catalogs.itemLabels : null;
        if ((!meta || Object.keys(meta).length === 0) && !catalogForceTried) {
          catalogForceTried = true;
          res = await chrome.runtime.sendMessage({
            type: "ro-vault:get-catalogs",
            keys: ["itemSupplyMeta", "itemLabels"],
            forceRefresh: true,
          });
          meta = res?.ok && res.catalogs?.itemSupplyMeta && typeof res.catalogs.itemSupplyMeta === "object"
            ? res.catalogs.itemSupplyMeta
            : meta;
          labels = res?.ok && Array.isArray(res.catalogs?.itemLabels) ? res.catalogs.itemLabels : labels;
        }
        if (meta && Object.keys(meta).length > 0) itemSupplyMetaCache = meta;
        if (labels) itemLabelsCache = labels;
        rebuildItemNameMap();
      } catch {}
      return Boolean(itemSupplyMetaCache && Object.keys(itemSupplyMetaCache).length > 0);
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
    if (!res.ok) throw new Error(`無法讀取角色設定（HTTP ${res.status}）`);
    const data = await res.json();
    const { snapshot } = extractCommandView(data);
    if (!snapshot?.config) throw new Error("伺服器未回傳完整角色設定");
    liveSnapshot = snapshot;
    liveCharId = String(charId);
    return snapshot;
  }

  async function ensureFallbackSnapshot() {
    if ((liveSnapshot?.config && liveCharId) || snapshotFetchInflight) return;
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
          const { view, snapshot } = extractCommandView(body);
          if (snapshot?.config) {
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

  if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.pq_cat_meta_v1) {
        itemSupplyMetaCache = null;
        itemLabelsCache = null;
        scheduleEnhance();
      }
    });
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
      if (msg.snapshot.config && typeof msg.snapshot.config === "object") {
        liveSnapshot = msg.snapshot;
      } else if (liveSnapshot) {
        liveSnapshot = { ...liveSnapshot, ...msg.snapshot };
      } else {
        liveSnapshot = msg.snapshot;
      }
      if (nextId) liveCharId = nextId;
      if (charChanged) {
        formDraft = null;
        statusNotice = null;
      }
      if (findBagItemInfoPanel()) scheduleEnhance();
    }
  });

  try {
    window.postMessage({ source: "ro-vault-ctx-req", type: "sync" }, window.location.origin);
  } catch {}

  function findBagItemInfoPanel() {
    const closeBtn = document.querySelector('button[aria-label="關閉物品資訊"]');
    if (!closeBtn) return null;
    const panelCard = closeBtn.closest(".xp-group") || closeBtn.parentElement?.parentElement;
    if (!panelCard) return null;
    const contentGrid = panelCard.querySelector(":scope > .grid.gap-2") || panelCard.querySelector(":scope > .grid");
    const cfgSummary = panelCard.querySelector('div[aria-label$="的掛機設定"]');
    const itemName = cfgSummary
      ? String(cfgSummary.getAttribute("aria-label") || "").replace(/的掛機設定$/, "").trim()
      : "";
    const firstNativeTitle = contentGrid
      ? [...contentGrid.children].find((el) => !el.hasAttribute("data-pq-bag-cfg"))
      : null;
    const fallbackName = (firstNativeTitle?.textContent || "").trim();
    const resolvedName = itemName || fallbackName;
    if (!resolvedName) return null;
    const nativeImgs = [...panelCard.querySelectorAll("img[src]")].filter((img) => !img.closest("[data-pq-bag-cfg]"));
    const imgSrc = nativeImgs[0] ? String(nativeImgs[0].getAttribute("src") || "") : "";
    return { panelCard, contentGrid, cfgSummary, itemName: resolvedName, imgSrc };
  }

  function scanNativeItemInfoDom(panelCard, contentGrid, cfgSummary) {
    const res = {
      titleText: "",
      iconSrc: "",
      artSrc: "",
      descText: "",
      unidentified: false,
      specs: [],
      extraBlocks: [],
      primaryBtns: [],
      favBtn: null,
      favOn: false,
      lockBtn: null,
      lockOn: false,
      typeLockBtn: null,
      typeLockOn: false,
      protectLabel: "",
      guardErr: "",
      pasteBtn: null,
      town: null,
    };
    if (!panelCard) return res;
    panelCard.classList.add("pq-bi-panel");
    if (!contentGrid) return res;

    const nativeChildren = [...contentGrid.children].filter((el) => !el.hasAttribute("data-pq-bag-cfg"));
    const hideSet = new Set();
    const tradeSet = new Set();

    const PRIMARY_KINDS = new Set(["use", "equip", "equipLeft", "unequip", "repair"]);

    for (let idx = 0; idx < nativeChildren.length; idx += 1) {
      const el = nativeChildren[idx];
      const tag = el.tagName;
      const txt = (el.textContent || "").trim();

      // 1. Title row (first child with icon + item stack label)
      if (idx === 0 && tag === "DIV" && !el.querySelector("button, input, select, table")) {
        res.titleText = txt;
        const ico = el.querySelector("img[src]");
        if (ico) res.iconSrc = String(ico.getAttribute("src") || "");
        hideSet.add(el);
        continue;
      }

      // 2. ItemDetail block (contains table + desc + optional art/cards/combos)
      if (tag === "DIV" && el.querySelector("table") && !el.querySelector("input, select")) {
        const artImg = el.querySelector("img[src]");
        if (artImg) res.artSrc = String(artImg.getAttribute("src") || "");
        const descP = el.querySelector("p.xp-sunken");
        if (descP) res.descText = (descP.textContent || "").trim();
        for (const tr of el.querySelectorAll("table tbody tr")) {
          const tds = tr.querySelectorAll("td");
          if (tds.length >= 2) {
            const k = (tds[0].textContent || "").trim();
            const v = (tds[1].textContent || "").trim();
            if (k && v) res.specs.push([k, v]);
          }
        }
        for (const sub of el.children) {
          if (sub.tagName !== "DIV") continue;
          const st = (sub.textContent || "").trim();
          if (st.startsWith("已鑲嵌") || st.startsWith("所屬套裝")) {
            const headLine = (sub.firstElementChild?.textContent || "").trim();
            const lines = [...sub.children].slice(1).map((c) => (c.textContent || "").trim()).filter(Boolean);
            if (lines.length) res.extraBlocks.push({ title: headLine, lines });
          }
        }
        hideSet.add(el);
        continue;
      }

      // 2b. Unidentified item notice
      if (tag === "P" && txt.startsWith("未鑑定的裝備")) {
        res.unidentified = true;
        res.descText = txt;
        hideSet.add(el);
        continue;
      }

      // 3. ItemConfigSummary (回城處理 + 到掛機設定修改 + 丟棄清單)
      if (el === cfgSummary || (el.getAttribute("aria-label") || "").endsWith("的掛機設定")) {
        const rg = el.querySelector('[role="radiogroup"]');
        const radios = {};
        if (rg) {
          for (const inp of rg.querySelectorAll('input[type="radio"]')) {
            const aria = String(inp.getAttribute("aria-label") || "");
            const lblEl = inp.closest("label");
            const lblText = (lblEl?.textContent || "").trim();
            const key = aria.endsWith("不處理") ? "none" : aria.endsWith("回城賣") ? "sell" : aria.endsWith("存倉") ? "store" : "";
            if (!key) continue;
            radios[key] = {
              el: inp,
              checked: Boolean(inp.checked),
              disabled: Boolean(inp.disabled),
              label: lblText,
              title: String(lblEl?.getAttribute("title") || ""),
            };
          }
        }
        const keepMatch = (rg?.textContent || "").match(/身上留\s*(\d+)\s*個/);
        const storeKeepText = keepMatch ? `留 ${keepMatch[1]} 個` : "";
        const btns = [...el.querySelectorAll("button")];
        const goConfigBtn = btns.find((b) => (b.textContent || "").trim() === "到掛機設定修改") || null;
        const discardListBtn = btns.find((b) => /^(?:加入|移出)丟棄清單$/.test((b.textContent || "").trim())) || null;
        const inDiscardList = Boolean(discardListBtn && (discardListBtn.textContent || "").trim() === "移出丟棄清單");
        res.town = {
          radios,
          storeKeepText,
          goConfigBtn,
          discardListBtn,
          inDiscardList,
          discardDisabled: Boolean(discardListBtn?.disabled),
        };
        hideSet.add(el);
        continue;
      }

      // 4. Static boilerplate paragraphs (keep actual warnings/errors visible!)
      if (tag === "P" && isBoilerplateHintText(txt)) {
        hideSet.add(el);
        continue;
      }

      // Keep regions (販售確認), select widgets (插卡), or interactive input bars (精煉/開箱/做箭筒/廣播/賣/丟棄)
      if (el.getAttribute("role") === "region") continue;
      if (el.querySelector("select")) continue;

      const btns = [...el.querySelectorAll("button")];
      const hasInput = Boolean(el.querySelector("input"));

      // Trade rows (discard / sell) stay native so React NumberInput & dynamic Zeny total work natively!
      if (btns.some((b) => {
        const k = classifyItemInfoButton(b.textContent);
        return k === "sell" || k === "discard";
      })) {
        tradeSet.add(el);
        continue;
      }

      if (hasInput || btns.length === 0) continue;

      const kinds = btns.map((b) => classifyItemInfoButton(b.textContent));

      // 5. Primary action bar (使用 / 裝備 / 卸下 / 裝備到左手 / 裝進箭矢欄 / 修理)
      if (kinds.every((k) => PRIMARY_KINDS.has(k))) {
        for (let i = 0; i < btns.length; i += 1) {
          res.primaryBtns.push({
            kind: kinds[i],
            label: (btns[i].textContent || "").trim(),
            disabled: Boolean(btns[i].disabled),
            title: String(btns[i].getAttribute("title") || ""),
            el: btns[i],
          });
        }
        hideSet.add(el);
        continue;
      }

      // 6. Individual lock row (🔒 上鎖 / 🔓 解鎖)
      if (kinds.length === 1 && kinds[0] === "lock") {
        const b = btns[0];
        res.lockBtn = b;
        res.lockOn = b.getAttribute("aria-pressed") === "true" || /解鎖/.test(b.textContent || "");
        hideSet.add(el);
        continue;
      }

      // 7. GuardItemActions (☆ 收藏 / ★ 取消收藏 + 🔒 上鎖這種道具)
      if (kinds.includes("fav")) {
        for (let i = 0; i < btns.length; i += 1) {
          const b = btns[i];
          if (kinds[i] === "fav") {
            res.favBtn = b;
            res.favOn = b.getAttribute("aria-pressed") === "true" || /取消收藏/.test(b.textContent || "");
          } else if (kinds[i] === "typeLock") {
            res.typeLockBtn = b;
            res.typeLockOn = b.getAttribute("aria-pressed") === "true" || /解除上鎖/.test(b.textContent || "");
          }
        }
        for (const p of el.querySelectorAll("p")) {
          const pt = (p.textContent || "").trim();
          const pm = pt.match(/^保護中[（(]([^）)]+)[）)]/);
          if (pm) res.protectLabel = pm[1].trim();
          else if (pt) res.guardErr = pt;
        }
        hideSet.add(el);
        continue;
      }

      // 8. Paste to chat row
      if (kinds.length === 1 && kinds[0] === "paste") {
        res.pasteBtn = btns[0];
        hideSet.add(el);
        continue;
      }
    }

    for (const el of nativeChildren) {
      const shouldHide = hideSet.has(el);
      if (el.classList.contains("pq-bi-native-hidden") !== shouldHide) {
        el.classList.toggle("pq-bi-native-hidden", shouldHide);
      }
      const shouldTrade = !shouldHide && tradeSet.has(el);
      if (el.classList.contains("pq-bi-trade-row") !== shouldTrade) {
        el.classList.toggle("pq-bi-trade-row", shouldTrade);
      }
    }

    return res;
  }

  let zoomedArtKey = "";

  function renderHeroCard(contentGrid, scanned, itemId, itemMeta) {
    if (!contentGrid) return;
    let hero = contentGrid.querySelector(':scope > .pq-bi-hero[data-pq-bag-cfg="hero"]');
    if (!hero) {
      hero = document.createElement("div");
      hero.className = "pq-bi-hero";
      hero.dataset.pqBagCfg = "hero";
      contentGrid.prepend(hero);
    }

    hero.__pqLive = {
      primaryBtns: scanned.primaryBtns,
      favBtn: scanned.favBtn,
      lockBtn: scanned.lockBtn,
      typeLockBtn: scanned.typeLockBtn,
      pasteBtn: scanned.pasteBtn,
    };

    const bagQty = (liveSnapshot?.inventory && itemId)
      ? liveSnapshot.inventory
        .filter((st) => st && Number(st.itemId) === Number(itemId) && Number(st.qty) > 0)
        .reduce((sum, st) => sum + Math.floor(Number(st.qty) || 0), 0)
      : 0;

    const artKey = `${itemId || scanned.titleText}:${scanned.artSrc}`;
    const isZoomed = Boolean(scanned.artSrc && zoomedArtKey === artKey);

    const heroSig = JSON.stringify([
      itemId || 0,
      itemMeta?.c || "",
      bagQty,
      isZoomed,
      scanned.titleText,
      scanned.iconSrc,
      scanned.artSrc,
      scanned.descText,
      scanned.unidentified,
      scanned.specs,
      scanned.extraBlocks,
      scanned.primaryBtns.map((b) => [b.kind, b.label, b.disabled, b.title]),
      Boolean(scanned.favBtn), scanned.favOn,
      Boolean(scanned.lockBtn), scanned.lockOn,
      Boolean(scanned.typeLockBtn), scanned.typeLockOn,
      scanned.protectLabel,
      scanned.guardErr,
      Boolean(scanned.pasteBtn),
    ]);

    if (hero.dataset.pqHeroSig === heroSig && hero.firstElementChild) return;
    hero.dataset.pqHeroSig = heroSig;
    hero.replaceChildren();

    // 1. Top header: title + badges + quick meta; full-width artwork directly below when available
    const top = document.createElement("div");
    top.className = "pq-bi-top";

    const hasArt = Boolean(scanned.artSrc);
    const headInfo = document.createElement("div");
    headInfo.className = "pq-bi-head-info";
    const titleRow = document.createElement("div");
    titleRow.className = "pq-bi-title-row";
    if (scanned.iconSrc && scanned.iconSrc !== scanned.artSrc) {
      const sm = document.createElement("img");
      sm.className = "pq-bi-ico-sm";
      sm.src = scanned.iconSrc;
      sm.alt = "";
      titleRow.append(sm);
    }
    const nm = document.createElement("span");
    nm.className = "pq-bi-name";
    nm.textContent = scanned.titleText || itemMeta?.n || (itemId ? `#${itemId}` : "物品資訊");
    titleRow.append(nm);

    const addBadge = (text, tone = "", title = "") => {
      const b = document.createElement("span");
      b.className = `pq-bi-badge${tone ? ` is-${tone}` : ""}`;
      b.textContent = text;
      if (title) b.title = title;
      titleRow.append(b);
    };

    if (itemId) addBadge(`#${itemId}`);
    const cat = itemMeta?.c || (scanned.specs.some(([k]) => k === "鑲嵌位置") ? "card" : scanned.specs.some(([k]) => k === "位置") ? "equipment" : "");
    if (cat && CATEGORY_LABEL_OF[cat]) addBadge(CATEGORY_LABEL_OF[cat], cat === "card" ? "card" : "");
    if (scanned.unidentified) addBadge("未鑑定", "warn");
    if (scanned.primaryBtns.some((b) => b.kind === "unequip")) addBadge("已裝備", "ok");
    if (scanned.favOn) addBadge("★ 收藏", "warn", "收藏保護中：不能手動賣給商店或丟棄");
    if (scanned.lockOn) addBadge("已上鎖", "danger", "已上鎖：不能賣出、丟棄、交易、擺攤、寄送或精煉");
    if (scanned.typeLockOn) addBadge("鎖定此類", "danger", "同種道具全部保護中");
    if (scanned.protectLabel && !scanned.favOn && !scanned.lockOn && !scanned.typeLockOn) {
      addBadge(`保護：${scanned.protectLabel}`, "warn");
    }

    headInfo.append(titleRow);

    // Inline key meta (extract 重量 & 商店收購價 from table specs so simple items don't need a bulky table!)
    const metaParts = [];
    const detailSpecs = [];
    for (const [k, v] of scanned.specs) {
      if (k === "重量") metaParts.push(`重 ${v}`);
      else if (k === "商店收購價") {
        const cleanSell = v.replace(/\s*Zeny/, " z").replace(/（賣出不獲得金錢）/, "（0 元）");
        metaParts.push(`賣 ${cleanSell}`);
      } else {
        detailSpecs.push([k, v]);
      }
    }
    if (bagQty > 0) metaParts.push(`身上 ×${bagQty.toLocaleString()}`);
    if (metaParts.length) {
      const metaRow = document.createElement("div");
      metaRow.className = "pq-bi-meta-row";
      metaRow.textContent = metaParts.join(" · ");
      headInfo.append(metaRow);
    }

    top.append(headInfo);
    hero.append(top);

    if (hasArt) {
      const artBtn = document.createElement("button");
      artBtn.type = "button";
      artBtn.className = `pq-bi-art-btn${isZoomed ? " is-zoomed" : ""}`;
      artBtn.title = isZoomed ? "點擊縮小物品圖片" : "點擊放大物品圖片";
      const img = document.createElement("img");
      img.className = "pq-bi-art-img";
      img.src = scanned.artSrc;
      img.alt = scanned.titleText || "";
      artBtn.append(img);
      artBtn.addEventListener("click", () => {
        zoomedArtKey = zoomedArtKey === artKey ? "" : artKey;
        renderHeroCard(contentGrid, scanned, itemId, itemMeta);
      });
      hero.append(artBtn);
    }

    // 2. Description
    if (scanned.descText) {
      const desc = document.createElement("div");
      desc.className = "pq-bi-desc";
      desc.textContent = scanned.descText;
      hero.append(desc);
    }

    // 3. Compact 2-column specs (equipment / card / ammo / bound / expiry)
    if (detailSpecs.length) {
      const grid = document.createElement("div");
      grid.className = "pq-bi-specs";
      const compactSpecs = [];
      const wideSpecs = [];
      for (const [k, v] of detailSpecs) {
        const isWide = v.length > 14 || k === "可裝備職業" || k === "帳號綁定" || k === "到期";
        if (isWide) wideSpecs.push([k, v, true]);
        else compactSpecs.push([k, v, false]);
      }
      if (compactSpecs.length % 2 === 1) {
        compactSpecs[compactSpecs.length - 1][2] = true;
      }
      for (const [k, v, isWide] of [...compactSpecs, ...wideSpecs]) {
        const isMulti = isWide && (v.length > 14 || k === "可裝備職業");
        const cell = document.createElement("div");
        cell.className = `pq-bi-spec-cell${isWide ? " is-wide" : ""}${isMulti ? " is-multi" : ""}`;
        const ck = document.createElement("span");
        ck.className = "pq-bi-spec-k";
        ck.textContent = k;
        const cv = document.createElement("span");
        cv.className = "pq-bi-spec-v";
        cv.textContent = v;
        cell.append(ck, cv);
        grid.append(cell);
      }
      hero.append(grid);
    }

    // 4. Socketed cards / Set combos
    for (const blk of scanned.extraBlocks) {
      const box = document.createElement("div");
      box.className = "pq-bi-extra-box";
      if (blk.title) {
        const t = document.createElement("div");
        t.className = "pq-bi-extra-title";
        t.textContent = blk.title;
        box.append(t);
      }
      for (const ln of blk.lines) {
        const d = document.createElement("div");
        d.textContent = ln;
        box.append(d);
      }
      hero.append(box);
    }

    // 5. Unified Quick Action Bar
    const actBar = document.createElement("div");
    actBar.className = "pq-bi-act-bar";
    scanned.primaryBtns.forEach((pb, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `pq-bi-btn${i === 0 ? " is-primary" : ""}`;
      b.disabled = pb.disabled;
      b.textContent = pb.label;
      if (pb.title) b.title = pb.title;
      b.addEventListener("click", () => {
        const live = hero.__pqLive?.primaryBtns?.[i]?.el;
        if (live?.isConnected && !live.disabled) live.click();
      });
      actBar.append(b);
    });

    if (scanned.favBtn) {
      const fb = document.createElement("button");
      fb.type = "button";
      fb.className = `pq-bi-btn${scanned.favOn ? " is-star-on" : ""}`;
      fb.textContent = scanned.favOn ? "★ 已收藏" : "☆ 收藏";
      fb.title = scanned.favOn
        ? "保護中（★ 收藏）：不能手動賣給商店或丟棄；擺攤、交易、寄出照常（點擊取消收藏）"
        : "加入 ★ 收藏：可篩選且避免誤賣／誤丟";
      fb.addEventListener("click", () => {
        const live = hero.__pqLive?.favBtn;
        if (live?.isConnected && !live.disabled) live.click();
      });
      actBar.append(fb);
    }

    if (scanned.lockBtn) {
      const lb = document.createElement("button");
      lb.type = "button";
      lb.className = `pq-bi-btn${scanned.lockOn ? " is-danger-on" : ""}`;
      lb.textContent = scanned.lockOn ? "已上鎖" : "上鎖";
      lb.title = scanned.lockOn
        ? "已上鎖：不能賣出、丟棄、交易、擺攤、寄出、精煉或插卡（點擊解鎖）"
        : "上鎖這一件裝備／卡片，防止誤賣、丟棄、交易或精煉";
      lb.addEventListener("click", () => {
        const live = hero.__pqLive?.lockBtn;
        if (live?.isConnected && !live.disabled) live.click();
      });
      actBar.append(lb);
    }

    if (scanned.typeLockBtn) {
      const tb = document.createElement("button");
      tb.type = "button";
      tb.className = `pq-bi-btn${scanned.typeLockOn ? " is-danger-on" : ""}`;
      tb.textContent = scanned.typeLockOn ? "已鎖此類" : "上鎖此類";
      tb.title = scanned.typeLockOn
        ? "已依道具種類上鎖：同種道具不可賣出、丟棄、交易、擺攤或寄出（點擊解除）"
        : "依道具種類上鎖：同種道具不可賣出、丟棄、交易、擺攤或寄出";
      tb.addEventListener("click", () => {
        const live = hero.__pqLive?.typeLockBtn;
        if (live?.isConnected && !live.disabled) live.click();
      });
      actBar.append(tb);
    }

    if (scanned.pasteBtn) {
      const pb = document.createElement("button");
      pb.type = "button";
      pb.className = "pq-bi-btn";
      pb.textContent = "貼到聊天";
      pb.addEventListener("click", () => {
        const live = hero.__pqLive?.pasteBtn;
        if (live?.isConnected && !live.disabled) live.click();
      });
      actBar.append(pb);
    }

    if (actBar.childNodes.length) hero.append(actBar);

    if (scanned.guardErr) {
      const errEl = document.createElement("div");
      errEl.className = "pq-bi-guard-err";
      errEl.textContent = scanned.guardErr;
      hero.append(errEl);
    }
  }

  function makeDraftFromState(draftKey, state) {
    const activeUse = state.use;
    const activeList = activeUse !== "none" ? state.listsByUse[activeUse] : null;
    return {
      key: draftKey,
      use: activeUse,
      priorityRank: state.priorityRank > 0 ? state.priorityRank : 1,
      listEnabled: activeList ? activeList.enabled : true,
      belowPercent: activeList ? activeList.belowPercent : (activeUse === "sp" ? 25 : 50),
      useRestock: state.useRestock,
      useTownBuy: state.useTownBuy,
      below: state.below,
      qty: state.qty,
      packQuiver: state.packQuiver,
      packKeep: state.packKeep,
      autoOpenQuiver: state.autoOpenQuiver,
      quiverBelow: state.quiverBelow,
      autoBuyArrow: state.autoBuyArrow,
      autoBuyArrowQty: state.autoBuyArrowQty,
      instantPotion: state.instantPotion,
      instantGem: state.instantGem,
      gemBelow: state.gemBelow,
      gemUpTo: state.gemUpTo,
      instantWing: state.instantWing,
      instantGlass: state.instantGlass,
      dirty: false,
    };
  }

  function getPreviewListForDraft(state, draft, itemId) {
    if (draft.use === "none") return [];
    const listInfo = state.listsByUse[draft.use];
    const others = (listInfo?.items || []).filter((x) => Number(x) !== Number(itemId));
    const idx = Math.max(0, Math.min(others.length, Math.floor(Number(draft.priorityRank) || 1) - 1));
    const next = others.slice();
    next.splice(idx, 0, Number(itemId));
    return next;
  }

  async function runSaveBagItemConfig(itemId, itemMeta, override = null) {
    if (saving || !M || !itemId) return;
    saving = true;
    statusNotice = { tone: "busy", itemId, text: "儲存掛機設定中…" };
    await enhanceBagPanel(true);

    try {
      const charId = await resolveActiveCharId();
      if (!charId) throw new Error("無法確認目前角色 ID，請稍後再試");
      const freshSnap = await fetchFreshSnapshot(charId);

      const payload = override || {
        use: formDraft?.use ?? "none",
        priorityRank: formDraft?.priorityRank ?? 1,
        listEnabled: formDraft?.listEnabled,
        belowPercent: formDraft?.belowPercent,
        useRestock: Boolean(formDraft?.useRestock),
        useTownBuy: Boolean(formDraft?.useTownBuy),
        below: formDraft?.below,
        qty: formDraft?.qty,
        packQuiver: Boolean(formDraft?.packQuiver),
        packKeep: formDraft?.packKeep,
        autoOpenQuiver: Boolean(formDraft?.autoOpenQuiver),
        quiverBelow: formDraft?.quiverBelow,
        autoBuyArrow: Boolean(formDraft?.autoBuyArrow),
        autoBuyArrowQty: formDraft?.autoBuyArrowQty,
        instantPotion: Boolean(formDraft?.instantPotion),
        instantGem: Boolean(formDraft?.instantGem),
        gemBelow: formDraft?.gemBelow,
        gemUpTo: formDraft?.gemUpTo,
        instantWing: Boolean(formDraft?.instantWing),
        instantGlass: Boolean(formDraft?.instantGlass),
      };

      const plan = buildBagItemConfigPlan(M, freshSnap, itemId, itemMeta, payload);
      if (!plan.ok) throw new Error(plan.note || "設定無效");

      if (!plan.changed) {
        formDraft = null;
        statusNotice = { tone: "ok", itemId, text: "設定未變更（已是最新狀態）" };
        return;
      }

      let lastSnap = null;
      for (let i = 0; i < plan.commands.length; i += 1) {
        const r = await sendCharacterCommand(charId, plan.commands[i]);
        if (!r.ok) throw new Error(r.error || "儲存失敗");
        if (r.snapshot?.config) lastSnap = r.snapshot;
        if (i < plan.commands.length - 1) await new Promise((res) => setTimeout(res, 70));
      }
      if (!lastSnap?.config) {
        try { await fetchFreshSnapshot(charId); } catch {}
      }

      formDraft = null;
      const syncNote = plan.syncedProfiles.length ? `（已同步 ${plan.syncedProfiles.join("、")}）` : "";
      const cleanNote = plan.cleanedConflicts.length ? `；已移出「${plan.cleanedConflicts.join("、")}」` : "";
      const cleared = payload.use === "none"
        && !payload.useRestock
        && !payload.useTownBuy
        && !payload.autoOpenQuiver
        && !payload.autoBuyArrow
        && !payload.instantPotion
        && !payload.instantGem
        && !payload.instantWing
        && !payload.instantGlass;
      statusNotice = {
        tone: "ok",
        itemId,
        text: cleared
          ? `✓ 已清除「${itemMeta.n || `#${itemId}`}」用途與補給${syncNote}`
          : `✓ 已儲存「${itemMeta.n || `#${itemId}`}」設定${syncNote}${cleanNote}`,
      };
    } catch (err) {
      statusNotice = { tone: "error", itemId, text: `儲存失敗：${err?.message || String(err)}` };
    } finally {
      saving = false;
      await enhanceBagPanel(true);
    }
  }

  function renderBagConfigBox(panelInfo, itemId, itemMeta, scanned) {
    const { panelCard } = panelInfo;
    const hasSupplyCfg = Boolean(itemId && itemMeta && itemMeta.c !== "equipment");
    const hasTownCfg = Boolean(scanned?.town);
    let box = panelCard.querySelector(':scope > .pq-bag-cfg-box[data-pq-bag-cfg="panel"]');
    if (!hasSupplyCfg && !hasTownCfg) {
      if (box) box.remove();
      return;
    }
    if (!box) {
      box = document.createElement("div");
      box.className = "pq-bag-cfg-box";
      box.dataset.pqBagCfg = "panel";
      panelCard.append(box);
    }

    box.__pqTownLive = scanned?.town || null;

    const townSig = scanned?.town
      ? [
        ["none", "sell", "store"].map((k) => {
          const r = scanned.town.radios[k];
          return r ? [r.checked, r.disabled, r.label] : null;
        }),
        scanned.town.storeKeepText,
        Boolean(scanned.town.goConfigBtn),
        Boolean(scanned.town.discardListBtn),
        scanned.town.inDiscardList,
        scanned.town.discardDisabled,
      ]
      : null;

    const state = (hasSupplyCfg && liveSnapshot?.config)
      ? readItemBagConfigState(liveSnapshot, itemId, itemMeta)
      : null;
    const draftKey = `${liveCharId || ""}:${itemId || ""}`;
    if (state && (!formDraft || formDraft.key !== draftKey)) {
      formDraft = makeDraftFromState(draftKey, state);
      statusNotice = statusNotice && statusNotice.itemId === itemId ? statusNotice : null;
    }

    const sig = JSON.stringify([
      draftKey,
      hasSupplyCfg,
      Boolean(liveSnapshot?.config),
      townSig,
      state,
      hasSupplyCfg ? formDraft : null,
      saving,
      statusNotice,
    ]);
    if (box.dataset.pqBagSig === sig && box.firstElementChild) return;
    box.dataset.pqBagSig = sig;
    box.replaceChildren();

    const titleRow = document.createElement("div");
    titleRow.className = "pq-bag-head";
    const title = document.createElement("strong");
    title.textContent = hasSupplyCfg ? "掛機與補給設定" : "掛機與回城設定";
    const headR = document.createElement("div");
    headR.className = "pq-bag-head-r";
    if (itemId) {
      const idTag = document.createElement("span");
      idTag.className = "pq-bag-id";
      idTag.textContent = `#${itemId}`;
      headR.append(idTag);
    }
    if (scanned?.town?.goConfigBtn) {
      const advBtn = document.createElement("button");
      advBtn.type = "button";
      advBtn.className = "pq-bag-pill";
      advBtn.textContent = "進階設定";
      advBtn.title = "前往掛機設定檢視與修改此道具完整規則";
      advBtn.addEventListener("click", () => {
        const live = box.__pqTownLive?.goConfigBtn;
        startPendingConfigFocus(itemId, panelInfo.itemName || itemMeta?.n || "");
        if (live?.isConnected && !live.disabled) live.click();
      });
      headR.append(advBtn);
    }
    titleRow.append(title, headR);
    box.append(titleRow);

    // ── Section 0: 回城處理 + 丟棄清單（整合原生 ItemConfigSummary） ─────────
    if (scanned?.town) {
      const tSec = document.createElement("div");
      tSec.className = "pq-bag-sec";
      const tRow = document.createElement("div");
      tRow.className = "pq-bag-town-row";
      const tLbl = document.createElement("span");
      tLbl.className = "pq-bag-lbl";
      tLbl.textContent = "回城：";
      tRow.append(tLbl);

      const tPills = document.createElement("div");
      tPills.className = "pq-bag-pills";
      const TOWN_OPTS = [
        ["none", "不處理"],
        ["sell", "賣"],
        ["store", "存倉"],
      ];
      for (const [k, fallbackLbl] of TOWN_OPTS) {
        const info = scanned.town.radios[k];
        if (!info) continue;
        const b = document.createElement("button");
        b.type = "button";
        b.className = `pq-bag-pill${info.checked ? " is-active" : ""}`;
        b.disabled = info.disabled;
        b.textContent = k === "sell" && info.label.includes("不可販售")
          ? "賣（不可售）"
          : k === "sell" && info.label.includes("有設補給")
            ? "賣（有補給）"
            : fallbackLbl;
        if (info.title) b.title = info.title;
        b.addEventListener("click", () => {
          const liveRadio = box.__pqTownLive?.radios?.[k]?.el;
          if (liveRadio?.isConnected && !liveRadio.disabled && !liveRadio.checked) liveRadio.click();
        });
        tPills.append(b);
      }
      tRow.append(tPills);

      if (scanned.town.storeKeepText) {
        const kp = document.createElement("span");
        kp.className = "pq-bi-badge";
        kp.textContent = scanned.town.storeKeepText;
        kp.title = "回城存倉時身上保留數量（可點右上角「進階設定」調整）";
        tRow.append(kp);
      }

      if (scanned.town.discardListBtn) {
        const db = document.createElement("button");
        db.type = "button";
        db.className = `pq-bag-pill${scanned.town.inDiscardList ? " is-danger-on" : ""}`;
        db.disabled = scanned.town.discardDisabled;
        db.textContent = scanned.town.inDiscardList ? "移出丟棄清單" : "加入丟棄清單";
        db.title = scanned.town.inDiscardList
          ? "目前在丟棄清單中：掛機撿到會直接丟掉（點擊移出）"
          : "掛機中偷到、撿到這個道具時直接丟掉，不進背包";
        db.addEventListener("click", () => {
          const live = box.__pqTownLive?.discardListBtn;
          if (live?.isConnected && !live.disabled) live.click();
        });
        tRow.append(db);
      }

      tSec.append(tRow);
      box.append(tSec);
    }

    if (!hasSupplyCfg) return;

    if (!state) {
      const p = document.createElement("div");
      p.className = "pq-bag-muted";
      p.textContent = "讀取角色掛機設定中…";
      box.append(p);
      return;
    }

    // ── Section 1: Potion Role & Priority (HP / SP / Buff) ─────────────────
    if (state.allowedUses.length > 0) {
      const sec = document.createElement("div");
      sec.className = "pq-bag-sec";

      const roleRow = document.createElement("div");
      roleRow.className = "pq-bag-role-row";
      const roleLbl = document.createElement("span");
      roleLbl.className = "pq-bag-lbl";
      roleLbl.textContent = "用途：";
      roleRow.append(roleLbl);

      const roleChoices = ["none", ...state.allowedUses];
      const pillGroup = document.createElement("div");
      pillGroup.className = "pq-bag-pills";
      for (const u of roleChoices) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `xp-btn small pq-bag-pill${formDraft.use === u ? " is-active" : ""}`;
        btn.disabled = saving;
        btn.textContent = USE_META[u].short;
        btn.addEventListener("click", () => {
          if (formDraft.use === u) return;
          const nextList = u !== "none" ? state.listsByUse[u] : null;
          const existingIdx = nextList ? nextList.items.indexOf(itemId) : -1;
          const nextRank = existingIdx >= 0 ? existingIdx + 1 : ((nextList?.items.length || 0) + 1);
          formDraft = {
            ...formDraft,
            use: u,
            priorityRank: nextRank,
            listEnabled: nextList ? (nextList.enabled || true) : formDraft.listEnabled,
            belowPercent: nextList && (u === "hp" || u === "sp") ? nextList.belowPercent : formDraft.belowPercent,
            instantPotion: (u === "hp" || u === "sp") ? formDraft.instantPotion : false,
            dirty: true,
          };
          statusNotice = null;
          void enhanceBagPanel(true);
        });
        pillGroup.append(btn);
      }
      roleRow.append(pillGroup);
      sec.append(roleRow);

      if (formDraft.use !== "none") {
        const previewList = getPreviewListForDraft(state, formDraft, itemId);
        const total = previewList.length;
        const curRank = Math.max(1, Math.min(total, previewList.indexOf(itemId) + 1));

        // Priority rank controls: 置頂 / ▲ / ▼ / 第 N 位 select
        const prioRow = document.createElement("div");
        prioRow.className = "pq-bag-prio-row";
        const prioLbl = document.createElement("span");
        prioLbl.className = "pq-bag-lbl";
        prioLbl.textContent = "順位：";

        const rankSel = document.createElement("select");
        rankSel.className = "xp-input pq-bag-rank-sel";
        rankSel.disabled = saving || total <= 1;
        rankSel.setAttribute("aria-label", "設定藥水使用順位");
        for (let r = 1; r <= total; r += 1) {
          const opt = document.createElement("option");
          opt.value = String(r);
          opt.textContent = `第 ${r} / ${total} 位`;
          if (r === curRank) opt.selected = true;
          rankSel.append(opt);
        }
        rankSel.addEventListener("change", () => {
          formDraft = { ...formDraft, priorityRank: Number(rankSel.value) || 1, dirty: true };
          statusNotice = null;
          void enhanceBagPanel(true);
        });

        const setRank = (nextR) => {
          const clamped = Math.max(1, Math.min(total, nextR));
          if (clamped === curRank) return;
          formDraft = { ...formDraft, priorityRank: clamped, dirty: true };
          statusNotice = null;
          void enhanceBagPanel(true);
        };

        const topBtn = document.createElement("button");
        topBtn.type = "button";
        topBtn.className = "xp-btn small pq-bag-step-btn";
        topBtn.textContent = "置頂";
        topBtn.disabled = saving || curRank <= 1;
        topBtn.addEventListener("click", () => setRank(1));

        const upBtn = document.createElement("button");
        upBtn.type = "button";
        upBtn.className = "xp-btn small pq-bag-step-btn";
        upBtn.textContent = "▲";
        upBtn.title = "順位往前";
        upBtn.disabled = saving || curRank <= 1;
        upBtn.addEventListener("click", () => setRank(curRank - 1));

        const downBtn = document.createElement("button");
        downBtn.type = "button";
        downBtn.className = "xp-btn small pq-bag-step-btn";
        downBtn.textContent = "▼";
        downBtn.title = "順位往後";
        downBtn.disabled = saving || curRank >= total;
        downBtn.addEventListener("click", () => setRank(curRank + 1));

        prioRow.append(prioLbl, rankSel, topBtn, upBtn, downBtn);
        sec.append(prioRow);

        // Compact queue preview showing neighbors
        const queuePreview = document.createElement("div");
        queuePreview.className = "pq-bag-queue";
        previewList.forEach((pid, idx) => {
          if (idx > 0) queuePreview.append(document.createTextNode(" → "));
          const tag = document.createElement("span");
          tag.className = `pq-bag-q-item${pid === itemId ? " is-self" : ""}`;
          tag.textContent = `${idx + 1}.${itemNameById.get(pid) || `#${pid}`}`;
          queuePreview.append(tag);
        });
        sec.append(queuePreview);

        // Enable toggle + HP/SP threshold %
        const optRow = document.createElement("div");
        optRow.className = "pq-bag-opt-row";
        const enLbl = document.createElement("label");
        enLbl.className = "pq-bag-check";
        const enCb = document.createElement("input");
        enCb.type = "checkbox";
        enCb.checked = Boolean(formDraft.listEnabled);
        enCb.disabled = saving;
        enCb.addEventListener("change", () => {
          formDraft = { ...formDraft, listEnabled: enCb.checked, dirty: true };
          void enhanceBagPanel(true);
        });
        enLbl.append(enCb, document.createTextNode(`啟用自動喝${USE_META[formDraft.use].short}`));
        optRow.append(enLbl);

        if (formDraft.use === "hp" || formDraft.use === "sp") {
          const pctWrap = document.createElement("span");
          pctWrap.className = "pq-bag-inline-num";
          const pctInput = document.createElement("input");
          pctInput.type = "number";
          pctInput.min = "1";
          pctInput.max = "99";
          pctInput.className = "xp-input pq-bag-num-sm";
          pctInput.value = String(formDraft.belowPercent);
          pctInput.disabled = saving;
          pctInput.setAttribute("aria-label", `${USE_META[formDraft.use].label}觸發百分比`);
          pctInput.addEventListener("input", () => {
            formDraft = { ...formDraft, belowPercent: Number(pctInput.value) || 0, dirty: true };
          });
          pctWrap.append(document.createTextNode("低於 "), pctInput, document.createTextNode("%"));
          optRow.append(pctWrap);
        }
        sec.append(optRow);
      }

      box.append(sec);
    }

    // ── Section 2: Supply (Potions / Arrows / Consumables) ─────────────────
    const supSec = document.createElement("div");
    supSec.className = "pq-bag-sec";

    const supHead = document.createElement("div");
    supHead.className = "pq-bag-sup-head";
    const supLbl = document.createElement("span");
    supLbl.className = "pq-bag-lbl";
    supLbl.textContent = state.isAmmo ? "箭矢補給：" : (state.allowedUses.length ? "藥水補給：" : "道具補給：");
    supHead.append(supLbl);

    const presets = getSupplyPresets(itemMeta);
    for (const p of presets) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `xp-btn small pq-bag-preset${(formDraft.useRestock || formDraft.useTownBuy) && formDraft.below === p.below && formDraft.qty === p.qty ? " is-active" : ""}`;
      btn.disabled = saving;
      btn.textContent = p.label;
      btn.addEventListener("click", () => {
        const autoSrc = !formDraft.useRestock && !formDraft.useTownBuy;
        formDraft = {
          ...formDraft,
          useRestock: autoSrc ? !state.shopBuyable : formDraft.useRestock,
          useTownBuy: autoSrc ? state.shopBuyable : formDraft.useTownBuy,
          below: p.below,
          qty: p.qty,
          dirty: true,
        };
        statusNotice = null;
        void enhanceBagPanel(true);
      });
      supHead.append(btn);
    }
    supSec.append(supHead);

    const srcRow = document.createElement("div");
    srcRow.className = "pq-bag-checks";
    const mkCheck = (checked, disabled, text, onChange) => {
      const lbl = document.createElement("label");
      lbl.className = `pq-bag-check${disabled ? " is-disabled" : ""}`;
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = checked;
      cb.disabled = disabled || saving;
      cb.addEventListener("change", () => onChange(cb.checked));
      lbl.append(cb, document.createTextNode(text));
      return lbl;
    };

    srcRow.append(
      mkCheck(formDraft.useRestock, false, "倉庫補給", (v) => {
        formDraft = { ...formDraft, useRestock: v, dirty: true };
        statusNotice = null;
        void enhanceBagPanel(true);
      }),
      mkCheck(
        state.shopBuyable ? formDraft.useTownBuy : false,
        !state.shopBuyable,
        state.shopBuyable
          ? `回城購買${state.shopPrice != null ? `（${state.shopPrice.toLocaleString()} Z）` : ""}`
          : "回城購買（商店無售）",
        (v) => {
          formDraft = { ...formDraft, useTownBuy: v, dirty: true };
          statusNotice = null;
          void enhanceBagPanel(true);
        }
      )
    );
    supSec.append(srcRow);

    if (formDraft.useRestock || formDraft.useTownBuy) {
      const qtyRow = document.createElement("div");
      qtyRow.className = "pq-bag-qty-row";
      const belowIn = document.createElement("input");
      belowIn.type = "number";
      belowIn.min = "1";
      belowIn.max = "30000";
      belowIn.className = "xp-input pq-bag-num";
      belowIn.value = String(formDraft.below);
      belowIn.disabled = saving;
      belowIn.setAttribute("aria-label", "補給觸發下限");
      belowIn.addEventListener("input", () => {
        formDraft = { ...formDraft, below: Number(belowIn.value) || 0, dirty: true };
      });

      const qtyIn = document.createElement("input");
      qtyIn.type = "number";
      qtyIn.min = "1";
      qtyIn.max = "30000";
      qtyIn.className = "xp-input pq-bag-num";
      qtyIn.value = String(formDraft.qty);
      qtyIn.disabled = saving;
      qtyIn.setAttribute("aria-label", "補給目標數量");
      qtyIn.addEventListener("input", () => {
        formDraft = { ...formDraft, qty: Number(qtyIn.value) || 0, dirty: true };
      });

      qtyRow.append(
        document.createTextNode("少於 "),
        belowIn,
        document.createTextNode(" 補到 "),
        qtyIn,
        document.createTextNode(state.isAmmo ? " 支" : " 個")
      );
      supSec.append(qtyRow);
    }

    // Arrow extras: quiver packing + auto-open quiver + instant auto-buy arrow
    if (state.isAmmo) {
      const arrowExtras = document.createElement("div");
      arrowExtras.className = "pq-bag-extras";

      if (state.hasQuiver && formDraft.useTownBuy) {
        const packRow = document.createElement("div");
        packRow.className = "pq-bag-opt-row";
        packRow.append(mkCheck(formDraft.packQuiver, false, "買完打包箭筒", (v) => {
          formDraft = { ...formDraft, packQuiver: v, autoOpenQuiver: v ? true : formDraft.autoOpenQuiver, dirty: true };
          void enhanceBagPanel(true);
        }));
        if (formDraft.packQuiver) {
          const keepIn = document.createElement("input");
          keepIn.type = "number";
          keepIn.min = "0";
          keepIn.max = "30000";
          keepIn.className = "xp-input pq-bag-num-sm";
          keepIn.value = String(formDraft.packKeep);
          keepIn.disabled = saving;
          keepIn.setAttribute("aria-label", "打包箭筒散裝保留支數");
          keepIn.addEventListener("input", () => {
            formDraft = { ...formDraft, packKeep: Number(keepIn.value) || 0, dirty: true };
          });
          packRow.append(document.createTextNode("散裝留 "), keepIn);
        }
        arrowExtras.append(packRow);
      }

      if (state.hasQuiver) {
        const openRow = document.createElement("div");
        openRow.className = "pq-bag-opt-row";
        openRow.append(mkCheck(formDraft.autoOpenQuiver, false, "用完自動開箭筒", (v) => {
          formDraft = { ...formDraft, autoOpenQuiver: v, dirty: true };
          void enhanceBagPanel(true);
        }));
        if (formDraft.autoOpenQuiver) {
          const qbIn = document.createElement("input");
          qbIn.type = "number";
          qbIn.min = "0";
          qbIn.max = "30000";
          qbIn.className = "xp-input pq-bag-num-sm";
          qbIn.value = String(formDraft.quiverBelow);
          qbIn.disabled = saving;
          qbIn.setAttribute("aria-label", "開箭筒觸發門檻");
          qbIn.addEventListener("input", () => {
            formDraft = { ...formDraft, quiverBelow: Number(qbIn.value) || 0, dirty: true };
          });
          openRow.append(document.createTextNode("< "), qbIn, document.createTextNode(" 開"));
        }
        arrowExtras.append(openRow);
      }

      if (state.shopBuyable) {
        const abRow = document.createElement("div");
        abRow.className = "pq-bag-opt-row";
        abRow.append(mkCheck(formDraft.autoBuyArrow, false, "原地自動買箭", (v) => {
          formDraft = { ...formDraft, autoBuyArrow: v, dirty: true };
          void enhanceBagPanel(true);
        }));
        if (formDraft.autoBuyArrow) {
          const aqIn = document.createElement("input");
          aqIn.type = "number";
          aqIn.min = "1";
          aqIn.max = "30000";
          aqIn.className = "xp-input pq-bag-num-sm";
          aqIn.value = String(formDraft.autoBuyArrowQty);
          aqIn.disabled = saving;
          aqIn.setAttribute("aria-label", "原地自動買箭每次支數");
          aqIn.addEventListener("input", () => {
            formDraft = { ...formDraft, autoBuyArrowQty: Number(aqIn.value) || 500, dirty: true };
          });
          abRow.append(document.createTextNode("每次 "), aqIn, document.createTextNode(" 支"));
        }
        arrowExtras.append(abRow);
      }

      if (arrowExtras.childNodes.length) supSec.append(arrowExtras);
    }

    // Special instant-buy toggles for potions / gems / wings / magnifier
    if (state.canInstantPotion && (formDraft.use === "hp" || formDraft.use === "sp")) {
      const pRow = document.createElement("div");
      pRow.className = "pq-bag-opt-row";
      pRow.append(mkCheck(formDraft.instantPotion, false, "原地不夠即買即喝", (v) => {
        formDraft = { ...formDraft, instantPotion: v, dirty: true };
        void enhanceBagPanel(true);
      }));
      supSec.append(pRow);
    }
    if (state.isGem) {
      const gRow = document.createElement("div");
      gRow.className = "pq-bag-opt-row";
      gRow.append(mkCheck(formDraft.instantGem, false, "原地自動買礦石", (v) => {
        formDraft = { ...formDraft, instantGem: v, dirty: true };
        void enhanceBagPanel(true);
      }));
      if (formDraft.instantGem) {
        const gbIn = document.createElement("input");
        gbIn.type = "number";
        gbIn.min = "1";
        gbIn.max = "30000";
        gbIn.className = "xp-input pq-bag-num-sm";
        gbIn.value = String(formDraft.gemBelow);
        gbIn.disabled = saving;
        gbIn.addEventListener("input", () => { formDraft = { ...formDraft, gemBelow: Number(gbIn.value) || 0, dirty: true }; });
        const guIn = document.createElement("input");
        guIn.type = "number";
        guIn.min = "1";
        guIn.max = "30000";
        guIn.className = "xp-input pq-bag-num-sm";
        guIn.value = String(formDraft.gemUpTo);
        guIn.disabled = saving;
        guIn.addEventListener("input", () => { formDraft = { ...formDraft, gemUpTo: Number(guIn.value) || 0, dirty: true }; });
        gRow.append(document.createTextNode("< "), gbIn, document.createTextNode("→"), guIn);
      }
      supSec.append(gRow);
    }
    if (state.isWing) {
      const wRow = document.createElement("div");
      wRow.className = "pq-bag-opt-row";
      wRow.append(mkCheck(formDraft.instantWing, false, "原地自動買翅膀（蒼蠅／蝴蝶）", (v) => {
        formDraft = { ...formDraft, instantWing: v, dirty: true };
        void enhanceBagPanel(true);
      }));
      supSec.append(wRow);
    }
    if (state.isGlass) {
      const glRow = document.createElement("div");
      glRow.className = "pq-bag-opt-row";
      glRow.append(mkCheck(formDraft.instantGlass, false, "原地自動買放大鏡", (v) => {
        formDraft = { ...formDraft, instantGlass: v, dirty: true };
        void enhanceBagPanel(true);
      }));
      supSec.append(glRow);
    }

    box.append(supSec);

    // Conflict notice
    const willActivate = formDraft.use !== "none" || formDraft.useRestock || formDraft.useTownBuy;
    const relevantConflicts = state.conflicts.filter((c) => c !== "自動存倉" || formDraft.useRestock);
    if (willActivate && relevantConflicts.length > 0) {
      const warn = document.createElement("div");
      warn.className = "pq-bag-warn";
      warn.textContent = `目前在「${relevantConflicts.join("、")}」清單，儲存時將自動移出以免衝突。`;
      box.append(warn);
    }

    // Actions row
    const actions = document.createElement("div");
    actions.className = "pq-bag-actions";

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = `xp-btn small pq-bag-save-btn${formDraft.dirty ? " is-dirty" : ""}`;
    saveBtn.disabled = saving;
    saveBtn.textContent = saving ? "儲存中…" : "儲存設定";
    saveBtn.addEventListener("click", () => {
      void runSaveBagItemConfig(itemId, itemMeta);
    });
    actions.append(saveBtn);

    const hasAnyConfigured = state.use !== "none"
      || state.useRestock
      || state.useTownBuy
      || state.autoOpenQuiver
      || state.autoBuyArrow
      || state.instantPotion
      || state.instantGem;
    if (hasAnyConfigured) {
      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "xp-btn small pq-bag-clear-btn";
      clearBtn.disabled = saving;
      clearBtn.textContent = "清除用途與補給";
      clearBtn.addEventListener("click", () => {
        void runSaveBagItemConfig(itemId, itemMeta, {
          use: "none",
          useRestock: false,
          useTownBuy: false,
          packQuiver: false,
          autoOpenQuiver: false,
          autoBuyArrow: false,
          instantPotion: false,
          instantGem: false,
          instantWing: false,
          instantGlass: false,
        });
      });
      actions.append(clearBtn);
    }
    box.append(actions);

    if (statusNotice?.text) {
      const note = document.createElement("div");
      note.className = `pq-bag-notice is-${statusNotice.tone || "ok"}`;
      note.textContent = statusNotice.text;
      box.append(note);
    }
  }

  let observer = null;

  function applyBagEnhanceSync(freshPanel, force = false) {
    if (!freshPanel) return;
    enhancing = true;
    try {
      const scanned = scanNativeItemInfoDom(freshPanel.panelCard, freshPanel.contentGrid, freshPanel.cfgSummary);
      const itemId = resolveBagItemId({
        itemName: freshPanel.itemName,
        imgSrc: scanned.artSrc || scanned.iconSrc || freshPanel.imgSrc,
        snapshot: liveSnapshot,
        itemSupplyMeta: itemSupplyMetaCache,
        itemLabels: itemLabelsCache,
      });
      const itemMeta = (itemId && itemSupplyMetaCache) ? itemSupplyMetaCache[String(itemId)] || null : null;
      renderHeroCard(freshPanel.contentGrid, scanned, itemId, itemMeta);
      const draftKey = `${liveCharId || ""}:${itemId || ""}`;
      if (!force && formDraft?.dirty && formDraft.key === draftKey) {
        const existing = freshPanel.panelCard.querySelector(':scope > .pq-bag-cfg-box[data-pq-bag-cfg="panel"]');
        if (existing) {
          existing.__pqTownLive = scanned.town || null;
          return;
        }
      }
      renderBagConfigBox(freshPanel, itemId, itemMeta, scanned);
    } finally {
      if (observer) observer.takeRecords();
      enhancing = false;
    }
  }

  function enhanceBagPanel(force = false, initialPanel = null) {
    if (enhancing) return;
    const panelInfo = initialPanel || findBagItemInfoPanel();
    if (!panelInfo) return;

    if (!liveSnapshot?.config || !liveCharId) void ensureFallbackSnapshot();

    // Render synchronously before paint so native item-info DOM never flashes!
    applyBagEnhanceSync(panelInfo, force);

    // If item catalog wasn't loaded yet on first visit, refresh seamlessly once ready.
    if (!itemSupplyMetaCache || Object.keys(itemSupplyMetaCache).length === 0) {
      void ensureCatalog().then((ok) => {
        if (!ok || enhancing || saving) return;
        const freshPanel = findBagItemInfoPanel();
        if (freshPanel) applyBagEnhanceSync(freshPanel, force);
      });
    }
  }

  function scheduleEnhance(immediate = false) {
    if (enhancing || saving) return;
    if (immediate) {
      if (scheduleTimer) {
        window.clearTimeout(scheduleTimer);
        scheduleTimer = 0;
      }
      enhanceBagPanel(false);
      return;
    }
    if (scheduleTimer) return;
    scheduleTimer = window.setTimeout(() => {
      scheduleTimer = 0;
      enhanceBagPanel(false);
    }, 16);
  }

  // MutationObserver runs in the microtask queue right after React commits DOM mutations
  // and BEFORE browser paint — applying synchronously prevents native panel flicker!
  observer = new MutationObserver((mutations) => {
    if (pendingConfigFocus) drivePendingConfigFocus();
    if (enhancing || saving) return;
    const panelInfo = findBagItemInfoPanel();
    if (!panelInfo) return;
    const existing = panelInfo.panelCard.querySelector(':scope > .pq-bag-cfg-box[data-pq-bag-cfg="panel"]');
    const hero = panelInfo.contentGrid?.querySelector(':scope > .pq-bi-hero[data-pq-bag-cfg="hero"]');
    if (!existing || !hero) {
      enhanceBagPanel(false, panelInfo);
      return;
    }
    for (const m of mutations) {
      const t = m.target?.nodeType === 1 ? m.target : m.target?.parentElement;
      if (!t) continue;
      if (t.closest?.('[data-pq-bag-cfg], [data-pq-pet], [data-pq-sk], #pq-ctx-menu, #pq-ctx-toast')) continue;
      if (m.type === "childList") {
        const nodes = [...m.addedNodes, ...m.removedNodes];
        if (nodes.length > 0 && nodes.every((n) => n.nodeType === 1 && n.hasAttribute?.("data-pq-bag-cfg"))) continue;
      }
      if (panelInfo.panelCard.contains(t)) {
        enhanceBagPanel(false, panelInfo);
        return;
      }
    }
  });

  observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["aria-pressed", "disabled", "checked", "aria-label"],
  });

  // Preload item catalogs eagerly at page startup so clicking any bag item is 100% synchronous & zero-flash.
  void ensureCatalog();
  if (findBagItemInfoPanel()) {
    enhanceBagPanel(false);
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
