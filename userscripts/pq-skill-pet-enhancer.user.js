// ==UserScript==
// @name         PQ 技能加點與寵物補給增強器
// @namespace    https://github.com/mark09012003/ro-idle-mvp-config-generator
// @version      1.44.86
// @description  為 playpq.com 加入三欄式技能樹加點（一鍵點滿、前置／後續標記、先排二轉＋一轉點數提醒、固定四格按鈕）與寵物頁面快速飼料補給設定。
// @author       Mark Jheng
// @match        https://playpq.com/*
// @run-at       document-start
// @grant        none
// @noframes
// @downloadURL  https://raw.githubusercontent.com/mark09012003/ro-idle-mvp-config-generator/main/userscripts/pq-skill-pet-enhancer.user.js
// @updateURL    https://raw.githubusercontent.com/mark09012003/ro-idle-mvp-config-generator/main/userscripts/pq-skill-pet-enhancer.user.js
// ==/UserScript==

(function () {
  "use strict";

  if (window.__pqTmSkillPetLoaded) return;
  window.__pqTmSkillPetLoaded = true;

  if (!/^https:\/\/playpq\.com$/i.test(window.location.origin)) return;

  // ── 1. Passive SSE snapshot tap (document-start, zero interference) ────────
  let latestSnapshotMsg = null;
  let lastSseSnapAt = 0;
  const SSE_SNAP_THROTTLE_MS = 1200;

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

  // ── 2. Boot UI enhancers once DOM is ready ─────────────────────────────────
  function bootEnhancers() {
    let forceRun = false;
    try {
      forceRun = window.localStorage?.getItem("pq_tm_force") === "1";
    } catch {}
    if (window.__roVaultLogStreamActive && !forceRun) {
      console.info("[PQ 技能＆寵物增強] 偵測到 PQ小助手擴充功能已啟用，略過重複載入。");
      return;
    }

    // Inject combined styles
    if (!document.getElementById("pq-tm-skill-pet-style")) {
      const style = document.createElement("style");
      style.id = "pq-tm-skill-pet-style";
      style.textContent = "/* === skill-tree-enhancer.css === */\n.pq-sk-panel {\n  clear: both;\n  display: flex;\n  flex-direction: column;\n  width: 100%;\n  min-width: 0;\n  box-sizing: border-box;\n}\n\n.pq-sk-panel > h4 {\n  order: 1;\n}\n\n.pq-sk-toolbar {\n  order: 0;\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 8px;\n  margin: 2px 0 6px;\n  padding: 4px 8px;\n  border: 1px solid var(--edge-mid, var(--border, rgba(148, 163, 184, 0.35)));\n  border-radius: 5px;\n  background: var(--face-2, var(--face, rgba(148, 163, 184, 0.08)));\n  font-size: 11.5px;\n}\n\n.pq-sk-panel > ul {\n  order: 2;\n}\n\n.pq-sk-panel.pq-sk-hide-native > h4,\n.pq-sk-panel.pq-sk-hide-native > ul,\n.pq-sk-hidden-tablist {\n  display: none !important;\n}\n\n.pq-sk-mode-btn[aria-pressed=\"true\"] {\n  background: var(--tab-on, rgba(59, 130, 246, 0.18));\n  font-weight: 700;\n}\n\n.pq-sk-novice-toggle {\n  display: inline-flex;\n  align-items: center;\n  gap: 4px;\n  font-size: 11.5px;\n  color: var(--text-dim, #64748b);\n  cursor: pointer;\n  user-select: none;\n  white-space: nowrap;\n}\n\n.pq-sk-novice-toggle[hidden] {\n  display: none !important;\n}\n\n.pq-sk-novice-cb {\n  margin: 0;\n  cursor: pointer;\n}\n\n.pq-sk-preview-group {\n  display: inline-flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 4px;\n}\n\n.pq-sk-preview-group[hidden] {\n  display: none !important;\n}\n\n.pq-sk-preview-btn {\n  font-weight: 700;\n  color: #6d28d9;\n  border-color: rgba(139, 92, 246, 0.45) !important;\n  background: rgba(139, 92, 246, 0.12) !important;\n}\n\n.pq-sk-branch-btn[aria-pressed=\"true\"] {\n  background: rgba(139, 92, 246, 0.22) !important;\n  border-color: rgba(139, 92, 246, 0.65) !important;\n  color: #6d28d9;\n  font-weight: 700;\n}\n\n.pq-sk-preview-exit-btn {\n  color: var(--text-dim, #64748b);\n}\n\n.pq-sk-pts-pill {\n  padding: 1px 8px;\n  border-radius: 999px;\n  background: rgba(59, 130, 246, 0.14);\n  border: 1px solid rgba(59, 130, 246, 0.35);\n  color: var(--select, #2563eb);\n  font-weight: 700;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-sk-pts-pill.is-sim {\n  background: rgba(139, 92, 246, 0.16);\n  border-color: rgba(139, 92, 246, 0.45);\n  color: #6d28d9;\n}\n\n.pq-sk-hint {\n  margin-left: auto;\n  color: var(--text-dim, #64748b);\n  font-size: 11px;\n}\n\n/* ── Clean 3-Column Board (ro.ntome.com style: 初學 | 一轉 | 二轉) ─────────── */\n.pq-sk-board-wrap {\n  order: 1;\n  width: 100%;\n  min-width: 0;\n  overflow-x: auto;\n  container-type: inline-size;\n  padding-bottom: 2px;\n}\n\n.pq-sk-board {\n  display: grid;\n  gap: 8px;\n  align-items: start;\n  width: 100%;\n  min-width: 0;\n}\n\n.pq-sk-board.pq-sk-cols-1 {\n  grid-template-columns: minmax(0, 1fr);\n}\n\n.pq-sk-board.pq-sk-cols-2 {\n  grid-template-columns: repeat(2, minmax(272px, 1fr));\n}\n\n.pq-sk-board.pq-sk-cols-3 {\n  grid-template-columns: minmax(268px, 0.96fr) minmax(276px, 1.02fr) minmax(276px, 1.02fr);\n}\n\n.pq-sk-board.pq-sk-cols-4 {\n  grid-template-columns: minmax(258px, 0.92fr) repeat(3, minmax(266px, 1.02fr));\n}\n\n@container (max-width: 640px) {\n  .pq-sk-board.pq-sk-cols-2,\n  .pq-sk-board.pq-sk-cols-3,\n  .pq-sk-board.pq-sk-cols-4 {\n    grid-template-columns: none;\n    grid-auto-flow: column;\n    grid-auto-columns: minmax(268px, 88cqw);\n  }\n}\n\n.pq-sk-col {\n  display: flex;\n  flex-direction: column;\n  min-width: 0;\n  border: 1px solid var(--edge-mid, var(--border, rgba(148, 163, 184, 0.35)));\n  border-radius: 6px;\n  background: var(--face-2, var(--face, rgba(148, 163, 184, 0.04)));\n  overflow: hidden;\n}\n\n.pq-sk-col-head {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 6px;\n  padding: 5px 8px;\n  border-bottom: 1px solid var(--edge-mid, var(--border, rgba(148, 163, 184, 0.3)));\n  background: var(--tab-on, rgba(148, 163, 184, 0.14));\n  font-size: 12px;\n  font-weight: 700;\n}\n\n.pq-sk-col-title {\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.pq-sk-col-spent {\n  flex-shrink: 0;\n  font-size: 11px;\n  font-weight: 600;\n  color: var(--text-dim, #64748b);\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-sk-col-spent.is-quota-short {\n  color: #d97706;\n  font-weight: 700;\n}\n\n.pq-sk-col-spent.is-quota-met {\n  color: var(--ok, #16a34a);\n  font-weight: 700;\n}\n\n.pq-sk-col-spent.is-sim-badge {\n  color: #6d28d9;\n  font-weight: 700;\n}\n\n.pq-sk-quota-note {\n  padding: 4px 8px;\n  font-size: 11px;\n  font-weight: 600;\n  line-height: 1.35;\n  color: #b45309;\n  background: rgba(245, 158, 11, 0.14);\n  border-bottom: 1px solid rgba(245, 158, 11, 0.35);\n}\n\n.pq-sk-sim-note {\n  padding: 4px 8px;\n  font-size: 11px;\n  font-weight: 600;\n  line-height: 1.35;\n  color: #6d28d9;\n  background: rgba(139, 92, 246, 0.12);\n  border-bottom: 1px solid rgba(139, 92, 246, 0.32);\n}\n\n.pq-sk-sim-note.is-ready {\n  color: var(--ok, #16a34a);\n  background: rgba(34, 197, 94, 0.12);\n  border-bottom-color: rgba(34, 197, 94, 0.32);\n}\n\n.pq-sk-sim-note.is-warn {\n  color: #b45309;\n  background: rgba(245, 158, 11, 0.14);\n  border-bottom-color: rgba(245, 158, 11, 0.35);\n}\n\n.pq-sk-draft-bar.is-sim {\n  border-color: rgba(139, 92, 246, 0.55);\n}\n\n.pq-sk-draft-bar.is-sim .pq-sk-draft-msg:not(.is-error) {\n  color: #6d28d9;\n}\n\n.pq-sk-draft-bar {\n  position: sticky;\n  bottom: 8px;\n  z-index: 20;\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 8px;\n  margin-top: 8px;\n  padding: 6px 10px;\n  border-radius: 5px;\n  border: 1px solid var(--edge-mid, rgba(148, 163, 184, 0.45));\n  background: var(--face-2, #1e293b);\n  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.28);\n  font-size: 12px;\n}\n\n.pq-sk-draft-msg {\n  flex: 1;\n  min-width: 180px;\n  color: var(--select, #2563eb);\n  font-weight: 600;\n}\n\n.pq-sk-draft-msg.is-warn {\n  color: #d97706;\n}\n\n.pq-sk-draft-msg.is-error {\n  color: var(--danger, #ef4444);\n}\n\n.pq-sk-confirm-btn {\n  font-weight: 700;\n  color: var(--select, #2563eb);\n}\n\n.pq-sk-col-body {\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n  padding: 6px 5px;\n}\n\n/* Clean flat single-row skill block */\n.pq-sk-card {\n  position: relative;\n  display: flex;\n  flex-direction: column;\n  padding: 4px 6px;\n  border-radius: 4px;\n  border: 1.5px solid transparent;\n  background: var(--face, rgba(148, 163, 184, 0.07));\n  cursor: pointer;\n  transition: background-color 0.12s ease, border-color 0.12s ease;\n}\n\n.pq-sk-card.is-learned {\n  background: rgba(59, 130, 246, 0.11);\n}\n\n.pq-sk-card.is-maxed {\n  background: rgba(34, 197, 94, 0.11);\n}\n\n.pq-sk-card.is-muted {\n  opacity: 0.5;\n}\n\n.pq-sk-card:hover {\n  border-color: rgba(148, 163, 184, 0.6);\n}\n\n.pq-sk-card.is-pinned {\n  border-color: var(--select, #3b82f6);\n}\n\n.pq-sk-card-top {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 4px;\n  min-width: 0;\n  min-height: 24px;\n}\n\n.pq-sk-card-name {\n  display: flex;\n  align-items: center;\n  gap: 4px;\n  min-width: 0;\n  flex: 1;\n}\n\n.pq-sk-icon {\n  width: 24px;\n  height: 24px;\n  flex-shrink: 0;\n  image-rendering: pixelated;\n  border-radius: 3px;\n  object-fit: contain;\n}\n\n.pq-sk-tooltip-title-wrap {\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n  min-width: 0;\n}\n\n.pq-sk-tooltip-title-wrap .pq-sk-icon {\n  width: 22px;\n  height: 22px;\n}\n\n.pq-sk-name-txt {\n  font-size: 12.5px;\n  font-weight: 500;\n  line-height: 1.3;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n}\n\n.pq-sk-card.is-learned .pq-sk-name-txt {\n  font-weight: 600;\n}\n\n.pq-sk-tag {\n  flex-shrink: 0;\n  padding: 0 3px;\n  border-radius: 3px;\n  background: rgba(148, 163, 184, 0.22);\n  color: var(--text-dim, #64748b);\n  font-size: 9.5px;\n  font-weight: 700;\n  line-height: 1.4;\n}\n\n.pq-sk-tag.is-weapon,\n.pq-sk-desc-tag.is-weapon {\n  background: rgba(217, 119, 6, 0.16);\n  color: #b45309;\n  border: 1px solid rgba(217, 119, 6, 0.34);\n}\n\nhtml.night .pq-sk-tag.is-weapon,\nhtml.night .pq-sk-desc-tag.is-weapon {\n  background: rgba(245, 158, 11, 0.22);\n  color: #fcd34d;\n  border-color: rgba(251, 191, 36, 0.42);\n}\n\n.pq-sk-card-ctrl {\n  display: flex;\n  align-items: center;\n  gap: 2px;\n  flex-shrink: 0;\n}\n\n.pq-sk-lv {\n  font-size: 11.5px;\n  font-weight: 600;\n  color: var(--text-dim, #94a3b8);\n  font-variant-numeric: tabular-nums;\n  white-space: nowrap;\n  width: 30px;\n  text-align: right;\n  padding-right: 2px;\n}\n\n.pq-sk-lv.is-has {\n  color: inherit;\n}\n\n.pq-sk-lv.is-preview {\n  color: var(--select, #2563eb);\n  font-weight: 700;\n}\n\n.pq-sk-lv.is-max {\n  color: var(--ok, #16a34a);\n  font-weight: 700;\n}\n\n.pq-sk-mini-btn {\n  width: 22px !important;\n  min-width: 22px !important;\n  height: 22px !important;\n  padding: 0 !important;\n  font-size: 11px !important;\n  line-height: 20px !important;\n  font-weight: 700;\n  text-align: center;\n  box-sizing: border-box;\n}\n\n.pq-sk-mini-btn:disabled {\n  opacity: 0.24 !important;\n  cursor: default;\n}\n\n.pq-sk-clear-btn:not(:disabled) {\n  color: #dc2626;\n}\n\n.pq-sk-action-btn {\n  padding: 0 7px !important;\n  font-size: 11px !important;\n  font-weight: 700;\n  white-space: nowrap;\n}\n\n.pq-sk-max-btn:not(:disabled) {\n  color: var(--select, #2563eb);\n}\n\n/* Hover prerequisite / downstream badges without recoloring skill rows */\n.pq-sk-card.pq-sk-hl-self {\n  border-color: var(--select, #3b82f6);\n  transition: none;\n}\n\n.pq-sk-card[data-pq-req-badge] .pq-sk-card-name::after {\n  content: attr(data-pq-req-badge);\n  flex-shrink: 0;\n  padding: 0 5px;\n  border-radius: 3px;\n  background: #d97706;\n  color: #fff;\n  font-size: 10px;\n  font-weight: 700;\n  line-height: 1.45;\n}\n\n.pq-sk-card[data-pq-unlock-badge] .pq-sk-card-name::after {\n  content: attr(data-pq-unlock-badge);\n  flex-shrink: 0;\n  padding: 0 5px;\n  border-radius: 3px;\n  background: #0284c7;\n  color: #fff;\n  font-size: 10px;\n  font-weight: 700;\n  line-height: 1.45;\n}\n\n/* Pinned inline description (only visible when user clicks card) */\n.pq-sk-card-desc {\n  margin-top: 4px;\n  padding-top: 5px;\n  border-top: 1px dashed var(--edge-mid, rgba(148, 163, 184, 0.35));\n  display: flex;\n  flex-direction: column;\n  gap: 3px;\n  font-size: 11px;\n  line-height: 1.4;\n}\n\n/* Floating Hover Tooltip */\n.pq-sk-tooltip {\n  position: fixed;\n  z-index: 2147483635;\n  max-width: min(310px, calc(100vw - 16px));\n  max-height: calc(100dvh - 16px);\n  overflow-y: auto;\n  min-width: 210px;\n  padding: 8px 10px;\n  border-radius: 7px;\n  border: 1px solid rgba(148, 163, 184, 0.5);\n  background: rgba(15, 23, 42, 0.96);\n  color: #f1f5f9;\n  box-shadow: 0 10px 26px rgba(0, 0, 0, 0.42);\n  font-size: 11.5px;\n  line-height: 1.42;\n  pointer-events: none;\n  backdrop-filter: blur(6px);\n}\n\n.pq-sk-tooltip-head {\n  display: flex;\n  align-items: baseline;\n  justify-content: space-between;\n  gap: 8px;\n  margin-bottom: 5px;\n  padding-bottom: 4px;\n  border-bottom: 1px solid rgba(148, 163, 184, 0.25);\n  font-size: 12.5px;\n}\n\n.pq-sk-tooltip-lv {\n  font-size: 11px;\n  color: #93c5fd;\n  font-variant-numeric: tabular-nums;\n  white-space: nowrap;\n}\n\n.pq-sk-tooltip-body {\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n}\n\n.pq-sk-desc-row {\n  word-break: break-word;\n}\n\n.pq-sk-desc-tag {\n  display: inline-block;\n  margin-right: 5px;\n  padding: 0 4px;\n  border-radius: 3px;\n  background: rgba(59, 130, 246, 0.22);\n  color: var(--select, #2563eb);\n  font-size: 10px;\n  font-weight: 700;\n}\n\n.pq-sk-tooltip .pq-sk-desc-tag {\n  color: #93c5fd;\n}\n\n.pq-sk-desc-tag.is-next {\n  background: rgba(34, 197, 94, 0.2);\n  color: var(--ok, #16a34a);\n}\n\n.pq-sk-tooltip .pq-sk-desc-tag.is-next {\n  color: #86efac;\n}\n\n.pq-sk-desc-empty {\n  color: var(--text-dim, #94a3b8);\n}\n\n.pq-sk-desc-warn {\n  color: var(--danger, #ef4444);\n  font-weight: 600;\n}\n\n.pq-sk-tooltip .pq-sk-desc-warn {\n  color: #fca5a5;\n}\n\n.pq-sk-desc-rel {\n  font-size: 10.5px;\n  color: #b45309;\n}\n\n.pq-sk-desc-rel.is-unlock {\n  color: #0369a1;\n}\n\n.pq-sk-tooltip .pq-sk-desc-rel {\n  color: #fcd34d;\n}\n\n.pq-sk-tooltip .pq-sk-desc-rel.is-unlock {\n  color: #7dd3fc;\n}\n\n.pq-sk-tooltip-foot {\n  margin-top: 2px;\n  padding-top: 4px;\n  border-top: 1px solid rgba(148, 163, 184, 0.2);\n  font-size: 10px;\n  color: #94a3b8;\n  text-align: right;\n}\n\ndiv[role=\"region\"][aria-label=\"技能點預覽\"] {\n  position: sticky;\n  bottom: 8px;\n  z-index: 20;\n  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.24);\n}\n\n/* 手機／短螢幕最佳化：解除過多 sticky 區塊佔用高度 */\n@media (max-height: 580px), (max-width: 680px) {\n  .pq-sk-col-head {\n    position: static;\n  }\n  div[role=\"region\"][aria-label=\"技能點預覽\"] {\n    bottom: 2px;\n  }\n}\n\n@media (prefers-color-scheme: dark) {\n  .pq-sk-desc-rel,\n  .pq-sk-col-spent.is-quota-short,\n  .pq-sk-quota-note,\n  .pq-sk-sim-note.is-warn,\n  .pq-sk-draft-msg.is-warn { color: #fbbf24; }\n  .pq-sk-desc-rel.is-unlock { color: #38bdf8; }\n  .pq-sk-clear-btn:not(:disabled) { color: #f87171; }\n  .pq-sk-preview-btn,\n  .pq-sk-branch-btn[aria-pressed=\"true\"],\n  .pq-sk-pts-pill.is-sim,\n  .pq-sk-col-spent.is-sim-badge,\n  .pq-sk-sim-note:not(.is-ready):not(.is-warn),\n  .pq-sk-draft-bar.is-sim .pq-sk-draft-msg:not(.is-error) { color: #c4b5fd; }\n}\n\nhtml.night .pq-sk-preview-btn,\nhtml.night .pq-sk-branch-btn[aria-pressed=\"true\"],\nhtml.night .pq-sk-pts-pill.is-sim,\nhtml.night .pq-sk-col-spent.is-sim-badge,\nhtml.night .pq-sk-sim-note:not(.is-ready):not(.is-warn),\nhtml.night .pq-sk-draft-bar.is-sim .pq-sk-draft-msg:not(.is-error),\nhtml[data-theme=\"dark\"] .pq-sk-preview-btn,\nhtml[data-theme=\"dark\"] .pq-sk-branch-btn[aria-pressed=\"true\"],\nhtml[data-theme=\"dark\"] .pq-sk-pts-pill.is-sim,\nhtml[data-theme=\"dark\"] .pq-sk-col-spent.is-sim-badge,\nhtml[data-theme=\"dark\"] .pq-sk-sim-note:not(.is-ready):not(.is-warn),\nhtml[data-theme=\"dark\"] .pq-sk-draft-bar.is-sim .pq-sk-draft-msg:not(.is-error),\nbody.dark .pq-sk-preview-btn,\nbody.dark .pq-sk-branch-btn[aria-pressed=\"true\"],\nbody.dark .pq-sk-pts-pill.is-sim,\nbody.dark .pq-sk-col-spent.is-sim-badge,\nbody.dark .pq-sk-sim-note:not(.is-ready):not(.is-warn),\nbody.dark .pq-sk-draft-bar.is-sim .pq-sk-draft-msg:not(.is-error) {\n  color: #c4b5fd;\n}\n\nhtml.night .pq-sk-clear-btn:not(:disabled),\nhtml[data-theme=\"dark\"] .pq-sk-clear-btn:not(:disabled),\nbody.dark .pq-sk-clear-btn:not(:disabled) {\n  color: #f87171;\n}\n\nhtml.night .pq-sk-desc-rel,\nhtml.night .pq-sk-col-spent.is-quota-short,\nhtml.night .pq-sk-quota-note,\nhtml.night .pq-sk-sim-note.is-warn,\nhtml.night .pq-sk-draft-msg.is-warn,\nhtml[data-theme=\"dark\"] .pq-sk-desc-rel,\nhtml[data-theme=\"dark\"] .pq-sk-col-spent.is-quota-short,\nhtml[data-theme=\"dark\"] .pq-sk-quota-note,\nhtml[data-theme=\"dark\"] .pq-sk-sim-note.is-warn,\nhtml[data-theme=\"dark\"] .pq-sk-draft-msg.is-warn,\nbody.dark .pq-sk-desc-rel,\nbody.dark .pq-sk-col-spent.is-quota-short,\nbody.dark .pq-sk-quota-note,\nbody.dark .pq-sk-sim-note.is-warn,\nbody.dark .pq-sk-draft-msg.is-warn {\n  color: #fbbf24;\n}\n\nhtml.night .pq-sk-desc-rel.is-unlock,\nhtml[data-theme=\"dark\"] .pq-sk-desc-rel.is-unlock,\nbody.dark .pq-sk-desc-rel.is-unlock {\n  color: #38bdf8;\n}\n\n/* === pet-supply-enhancer.css === */\n/* Place the quick supply card in the empty top-right slot of playpq's Pet grid (MC) without mutating React order */\n.pq-pet-grid > .xp-group:not([data-pq-pet]):first-child {\n  order: 1;\n}\n\n.pq-pet-grid > .pq-pet-supply-card {\n  order: 2;\n}\n\n.pq-pet-grid > .xp-group:not([data-pq-pet]):not(:first-child) {\n  order: 3;\n}\n\n.pq-pet-body {\n  clear: both;\n  display: flex;\n  flex-direction: column;\n  gap: 7px;\n  font-size: 12px;\n}\n\n.pq-pet-muted {\n  margin: 0;\n  color: var(--text-dim, #64748b);\n  font-size: 11.5px;\n}\n\n.pq-pet-row {\n  display: flex;\n  align-items: center;\n  gap: 6px;\n}\n\n.pq-pet-lbl {\n  font-size: 11px;\n  color: var(--text-dim, #64748b);\n  white-space: nowrap;\n}\n\n.pq-pet-select {\n  flex: 1;\n  min-width: 0;\n  font-size: 12px;\n}\n\n.pq-pet-food-head {\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  padding: 6px 8px;\n  border-radius: 4px;\n  border: 1px solid var(--edge-mid, rgba(148, 163, 184, 0.35));\n  background: var(--face-2, rgba(148, 163, 184, 0.08));\n}\n\n.pq-pet-food-icon {\n  width: 24px;\n  height: 24px;\n  flex-shrink: 0;\n  image-rendering: pixelated;\n  object-fit: contain;\n}\n\n.pq-pet-food-info {\n  min-width: 0;\n  flex: 1;\n  display: flex;\n  flex-direction: column;\n  gap: 2px;\n}\n\n.pq-pet-food-name {\n  font-size: 12.5px;\n  font-weight: 700;\n}\n\n.pq-pet-id {\n  font-size: 10.5px;\n  font-weight: 500;\n  color: var(--text-dim, #64748b);\n}\n\n.pq-pet-food-meta {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 6px;\n  font-size: 11px;\n  color: var(--text-dim, #64748b);\n}\n\n.pq-pet-bag {\n  font-weight: 600;\n  color: inherit;\n}\n\n.pq-pet-bag.is-empty {\n  color: var(--danger, #dc2626);\n  font-weight: 700;\n}\n\n.pq-pet-status-pill {\n  padding: 0 6px;\n  border-radius: 999px;\n  font-size: 10.5px;\n  font-weight: 700;\n}\n\n.pq-pet-status-pill.is-on {\n  background: rgba(34, 197, 94, 0.16);\n  color: var(--ok, #16a34a);\n}\n\n.pq-pet-status-pill.is-off {\n  background: rgba(245, 158, 11, 0.16);\n  color: #b45309;\n}\n\n.pq-pet-presets {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 4px;\n}\n\n.pq-pet-preset-btn.is-active {\n  background: var(--tab-on, rgba(59, 130, 246, 0.2));\n  border-color: var(--select, #3b82f6);\n  font-weight: 700;\n}\n\n.pq-pet-checks {\n  display: flex;\n  flex-direction: column;\n  gap: 4px;\n}\n\n.pq-pet-check {\n  display: flex;\n  align-items: center;\n  gap: 5px;\n  font-size: 12px;\n  cursor: pointer;\n}\n\n.pq-pet-check.is-disabled {\n  opacity: 0.55;\n  cursor: not-allowed;\n}\n\n.pq-pet-nums {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 5px;\n  font-size: 12px;\n}\n\n.pq-pet-num-input {\n  width: 64px;\n  text-align: center;\n  font-variant-numeric: tabular-nums;\n}\n\n.pq-pet-warn {\n  padding: 5px 7px;\n  border-radius: 4px;\n  border: 1px solid rgba(245, 158, 11, 0.45);\n  background: rgba(245, 158, 11, 0.12);\n  color: #b45309;\n  font-size: 11px;\n  font-weight: 600;\n}\n\n.pq-pet-actions {\n  display: flex;\n  flex-wrap: wrap;\n  align-items: center;\n  gap: 6px;\n}\n\n.pq-pet-save-btn {\n  font-weight: 700;\n  color: var(--select, #2563eb);\n}\n\n.pq-pet-remove-btn {\n  color: var(--danger, #dc2626);\n}\n\n.pq-pet-notice {\n  font-size: 11.5px;\n  font-weight: 600;\n  line-height: 1.35;\n}\n\n.pq-pet-notice.is-ok {\n  color: var(--ok, #16a34a);\n}\n\n.pq-pet-notice.is-error {\n  color: var(--danger, #dc2626);\n}\n\n.pq-pet-notice.is-busy {\n  color: var(--select, #2563eb);\n}\n\n@media (prefers-color-scheme: dark) {\n  .pq-pet-status-pill.is-off,\n  .pq-pet-warn {\n    color: #fbbf24;\n  }\n}\n\nhtml.night .pq-pet-status-pill.is-off,\nhtml.night .pq-pet-warn,\nhtml[data-theme=\"dark\"] .pq-pet-status-pill.is-off,\nhtml[data-theme=\"dark\"] .pq-pet-warn,\nbody.dark .pq-pet-status-pill.is-off,\nbody.dark .pq-pet-warn {\n  color: #fbbf24;\n}";
      (document.head || document.documentElement).appendChild(style);
    }

    // Isolated sandbox scope so we never clobber window.chrome or page globals
    const CATALOG_CACHE_KEY = "pq_tm_catalog_cache_v1";
    const CATALOG_SCHEMA_VERSION = 16;
    const CATALOG_CHECK_TTL_MS = 10 * 60 * 1000;
    const TRACKED_PATH_RE = /^(?:client\/(?:item|monster|skill|map)\/|client\/backdrop\/map\/|avatar\/manifest\.json)/;

    let memoryCatalogs = null;
    let catalogSyncInFlight = null;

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

    function readSavedCache() {
      if (memoryCatalogs) return memoryCatalogs;
      try {
        const raw = window.localStorage?.getItem(CATALOG_CACHE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (parsed && parsed.schemaVersion === CATALOG_SCHEMA_VERSION && parsed.catalogs) {
          memoryCatalogs = parsed;
          return parsed;
        }
      } catch {}
      return null;
    }

    function writeSavedCache(payload) {
      memoryCatalogs = payload;
      try {
        window.localStorage?.setItem(CATALOG_CACHE_KEY, JSON.stringify(payload));
      } catch {}
    }

    async function loadRuntimeCatalogs(forceRefresh = false) {
      if (catalogSyncInFlight) return catalogSyncInFlight;
      catalogSyncInFlight = (async () => {
        const CC = sandboxRoot.CatalogCache;
        const saved = readSavedCache();
        const quickPackState = await readLocalResourcePackIndex(saved?.watchManifest || {});

        if (
          !forceRefresh &&
          saved &&
          saved.schemaVersion === CATALOG_SCHEMA_VERSION &&
          saved.builtAt &&
          Date.now() - (saved.checkedAt || 0) < CATALOG_CHECK_TTL_MS &&
          saved.packSig === quickPackState.packSig &&
          saved.catalogs?.petCatalog &&
          Object.keys(saved.catalogs.petCatalog).length > 0 &&
          saved.catalogs?.skillTrees &&
          Object.keys(saved.catalogs.skillTrees).length > 0
        ) {
          return saved.catalogs;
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
          saved &&
          saved.schemaVersion === CATALOG_SCHEMA_VERSION &&
          saved.assetKey === assetKey &&
          saved.catalogs?.petCatalog &&
          Object.keys(saved.catalogs.petCatalog).length > 0
        ) {
          writeSavedCache({ ...saved, checkedAt: Date.now(), watchManifest });
          return saved.catalogs;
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
          skillTrees: built.skillTrees,
          skillLabels: built.skillLabels,
          skillDetails: built.skillDetails,
          petCatalog: built.petCatalog,
        };
        writeSavedCache({
          schemaVersion: CATALOG_SCHEMA_VERSION,
          assetKey,
          packSig: packState.packSig,
          watchManifest,
          checkedAt: Date.now(),
          builtAt: Date.now(),
          catalogs: subset,
        });
        return subset;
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
              const all = await loadRuntimeCatalogs(message.forceRefresh === true);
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
      // [Module 1/4] catalog-cache.js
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


      // [Module 2/4] quick-config-model.js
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
    ["supernovice", null],
    ["taekwon", null], ["star_gladiator", null], ["soul_linker", null],
    ["gunslinger", null], ["ninja", null],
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


      // [Module 3/4] skill-tree-enhancer.js
(function (root) {
  const TIER_PREFIXES = ["初學", "一轉", "二轉", "三轉"];
  const VIEW_MODE_STORAGE_KEY = "pq_sk_view_mode_v2";
  const SHOW_NOVICE_STORAGE_KEY = "pq_sk_show_novice_v1";

  function isNoviceJobId(jobId) {
    return jobId === "novice" || jobId === "novice_high";
  }

  function hasCollapsibleNoviceTier(graph) {
    return Boolean(graph && Array.isArray(graph.tiers) && graph.tiers.length >= 3 && isNoviceJobId(graph.tiers[0]?.jobId));
  }

  function getVisibleTiers(graph, showNovice = false) {
    if (!graph || !Array.isArray(graph.tiers)) return [];
    if (!showNovice && hasCollapsibleNoviceTier(graph)) {
      return graph.tiers.filter((t) => !isNoviceJobId(t.jobId));
    }
    return graph.tiers;
  }

  function parseSkillLevelText(text) {
    const m = String(text || "").match(/Lv\s*(\d+)\s*\/\s*(\d+)/i);
    if (!m) return null;
    return { current: Number(m[1]), max: Number(m[2]) };
  }

  function formatTierLabel(jobObj, tierIdx) {
    if (!jobObj) return "";
    const name = String(jobObj.name || jobObj.id || "");
    if (jobObj.id === "novice" || jobObj.id === "novice_high") {
      return `初學・${name}`;
    }
    const prefix = TIER_PREFIXES[tierIdx] || "";
    return prefix ? `${prefix}・${name}` : name;
  }

  function buildJobSkillGraph(skillTrees, skillLabels, jobId) {
    if (!skillTrees || typeof skillTrees !== "object" || !jobId || !skillTrees[jobId]) {
      return null;
    }
    const labels = skillLabels && typeof skillLabels === "object" ? skillLabels : {};
    const job = skillTrees[jobId];
    const chain = [];
    const seenJobIds = new Set();
    for (let cur = job; cur && !seenJobIds.has(cur.id); cur = cur.from ? skillTrees[cur.from] : null) {
      seenJobIds.add(cur.id);
      chain.unshift(cur);
    }

    const jobEntries = Array.isArray(job.entries) ? job.entries : [];
    const seenSkills = new Set();
    const tiers = [];
    for (let ti = 0; ti < chain.length; ti += 1) {
      const tierJob = chain[ti];
      const tierSkillIds = new Set((tierJob.entries || []).map((e) => e.id));
      const entries = jobEntries.filter((e) => (
        !seenSkills.has(e.id) && (tierJob.id === job.id || tierSkillIds.has(e.id))
      ));
      for (const e of entries) seenSkills.add(e.id);
      if (entries.length) {
        const tierIndex = tiers.length;
        tiers.push({
          tierIndex,
          jobId: tierJob.id,
          jobName: tierJob.name || tierJob.id,
          shortLabel: formatTierLabel(tierJob, tierIndex),
          entries,
        });
      }
    }

    const nodes = new Map();
    const orderIndex = new Map();
    let seq = 0;
    for (const tier of tiers) {
      for (const entry of tier.entries) {
        const id = String(entry.id);
        orderIndex.set(id, seq++);
        nodes.set(id, {
          id,
          name: String(labels[id] || id),
          maxLv: Number(entry.maxLv) || 1,
          questJobLv: entry.questJobLv != null ? Number(entry.questJobLv) : null,
          minJobLv: entry.minJobLv != null ? Number(entry.minJobLv) : null,
          questOneOf: Array.isArray(entry.questOneOf) ? entry.questOneOf.map(String) : null,
          tierIndex: tier.tierIndex,
          tierJobId: tier.jobId,
          tierJobName: tier.jobName,
          tierShortLabel: tier.shortLabel,
          requires: entry.requires && typeof entry.requires === "object" ? { ...entry.requires } : {},
          prereqs: [],
          unlocks: [],
          ancestors: new Set(),
          descendants: new Set(),
        });
      }
    }

    for (const node of nodes.values()) {
      for (const [reqId, rawLv] of Object.entries(node.requires)) {
        const needLv = Math.max(1, Math.floor(Number(rawLv) || 0));
        const reqNode = nodes.get(reqId);
        if (!reqNode) continue;
        node.prereqs.push({
          id: reqNode.id,
          name: reqNode.name,
          needLv,
          tierIndex: reqNode.tierIndex,
          tierJobName: reqNode.tierJobName,
          tierShortLabel: reqNode.tierShortLabel,
        });
        reqNode.unlocks.push({
          id: node.id,
          name: node.name,
          needLv,
          maxLv: node.maxLv,
          tierIndex: node.tierIndex,
          tierJobName: node.tierJobName,
          tierShortLabel: node.tierShortLabel,
        });
      }
    }

    for (const node of nodes.values()) {
      node.prereqs.sort((a, b) => a.tierIndex - b.tierIndex || (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0));
      node.unlocks.sort((a, b) => a.tierIndex - b.tierIndex || (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0));
    }

    const collectAncestors = (id, acc = new Set()) => {
      const node = nodes.get(id);
      if (!node) return acc;
      for (const p of node.prereqs) {
        if (!acc.has(p.id)) {
          acc.add(p.id);
          collectAncestors(p.id, acc);
        }
      }
      return acc;
    };
    const collectDescendants = (id, acc = new Set()) => {
      const node = nodes.get(id);
      if (!node) return acc;
      for (const u of node.unlocks) {
        if (!acc.has(u.id)) {
          acc.add(u.id);
          collectDescendants(u.id, acc);
        }
      }
      return acc;
    };
    for (const node of nodes.values()) {
      node.ancestors = collectAncestors(node.id);
      node.descendants = collectDescendants(node.id);
    }

    return { jobId: job.id, jobName: job.name || job.id, tiers, nodes };
  }

  function cleanHeadingJobName(headingText) {
    return String(headingText || "").trim().replace(/技能$/, "").trim();
  }

  function cleanTabJobName(tabText) {
    return String(tabText || "")
      .replace(/（可學\s*\d+\s*）/g, "")
      .replace(/^(?:初學|一轉|二轉|三轉)・/, "")
      .trim();
  }

  function resolveJobIdFromDom(skillTrees, skillLabels, {
    snapshotJobId = "",
    headingText = "",
    tabTexts = [],
    rowSkillNames = [],
  } = {}) {
    if (!skillTrees || typeof skillTrees !== "object") return null;
    const targetHeading = cleanHeadingJobName(headingText);
    const cleanedTabs = (Array.isArray(tabTexts) ? tabTexts : []).map(cleanTabJobName).filter(Boolean);
    const rowSet = new Set((Array.isArray(rowSkillNames) ? rowSkillNames : []).map((s) => String(s || "").trim()).filter(Boolean));

    if (snapshotJobId && skillTrees[snapshotJobId]) {
      const g = buildJobSkillGraph(skillTrees, skillLabels, snapshotJobId);
      if (g) {
        const headingOk = !targetHeading || g.tiers.some((t) => t.jobName === targetHeading);
        const tabsOk = !cleanedTabs.length || cleanedTabs.length === g.tiers.length;
        if (headingOk && tabsOk) return snapshotJobId;
      }
    }

    let bestId = null;
    let bestScore = -1;
    for (const jid of Object.keys(skillTrees)) {
      const g = buildJobSkillGraph(skillTrees, skillLabels, jid);
      if (!g) continue;
      let score = 0;
      if (cleanedTabs.length) {
        if (g.tiers.length !== cleanedTabs.length) continue;
        let tabsMatch = true;
        for (let i = 0; i < cleanedTabs.length; i += 1) {
          if (g.tiers[i].jobName !== cleanedTabs[i]) {
            tabsMatch = false;
            break;
          }
        }
        if (!tabsMatch) continue;
        score += 100;
      } else if (targetHeading) {
        if (g.tiers.length === 1 && g.tiers[0].jobName === targetHeading) score += 80;
        else if (g.tiers.some((t) => t.jobName === targetHeading)) score += 30;
        else continue;
      }

      const matchingTier = g.tiers.find((t) => t.jobName === targetHeading) || g.tiers[g.tiers.length - 1];
      if (matchingTier && rowSet.size) {
        let hits = 0;
        for (const e of matchingTier.entries) {
          const nm = g.nodes.get(e.id)?.name;
          if (nm && rowSet.has(nm)) hits += 1;
        }
        score += hits * 10 - Math.abs(matchingTier.entries.length - rowSet.size);
      }
      if (snapshotJobId && jid === snapshotJobId) score += 50;
      if (score > bestScore) {
        bestScore = score;
        bestId = jid;
      }
    }
    return bestId;
  }

  function computeTierTreeLayout(tierEntries, graph) {
    const entries = Array.isArray(tierEntries) ? tierEntries : [];
    const inTabIds = new Set(entries.map((e) => e.id));
    const entryIndex = new Map(entries.map((e, idx) => [e.id, idx]));

    const memoDepth = new Map();
    const getDepth = (id, visiting = new Set()) => {
      if (memoDepth.has(id)) return memoDepth.get(id);
      if (visiting.has(id)) return 0;
      visiting.add(id);
      const node = graph?.nodes?.get(id);
      let maxParentDepth = -1;
      for (const p of node?.prereqs || []) {
        if (!inTabIds.has(p.id)) continue;
        const d = getDepth(p.id, visiting);
        if (d > maxParentDepth) maxParentDepth = d;
      }
      visiting.delete(id);
      const depth = maxParentDepth + 1;
      memoDepth.set(id, depth);
      return depth;
    };
    for (const e of entries) getDepth(e.id);

    const childrenByParent = new Map();
    const primaryParent = new Map();
    const roots = [];

    for (const e of entries) {
      const node = graph?.nodes?.get(e.id);
      const inTabPrereqs = (node?.prereqs || []).filter((p) => inTabIds.has(p.id));
      if (!inTabPrereqs.length) {
        roots.push(e.id);
      } else {
        inTabPrereqs.sort((a, b) => (
          (getDepth(b.id) - getDepth(a.id))
          || ((entryIndex.get(a.id) ?? 0) - (entryIndex.get(b.id) ?? 0))
        ));
        const chosen = inTabPrereqs[0];
        primaryParent.set(e.id, chosen);
        if (!childrenByParent.has(chosen.id)) childrenByParent.set(chosen.id, []);
        childrenByParent.get(chosen.id).push(e.id);
      }
    }

    const layout = new Map();
    let order = 0;
    const visited = new Set();

    const visit = (id, depth) => {
      if (visited.has(id)) return;
      visited.add(id);
      const parent = primaryParent.get(id) || null;
      const kids = childrenByParent.get(id) || [];
      layout.set(id, {
        id,
        order: order++,
        depth,
        parentId: parent ? parent.id : null,
        parentNeedLv: parent ? parent.needLv : 0,
        hasInTabChildren: kids.length > 0,
      });
      for (const kidId of kids) {
        visit(kidId, depth + 1);
      }
    };

    for (const rootId of roots) visit(rootId, 0);
    for (const e of entries) {
      if (!visited.has(e.id)) visit(e.id, 0);
    }

    return layout;
  }

  function evaluateSkillState(node, levels, remainingPoints, {
    skillDetails = null,
    jobLv = null,
    totalTiers = 1,
  } = {}) {
    if (!node) return { kind: "locked", reason: "", quest: false };
    const detail = skillDetails?.[node.id] || null;
    if (detail?.status === "disabled") {
      return { kind: "disabled", reason: detail.reason || "此技能已停用", quest: false };
    }
    if (detail?.status === "pending") {
      return { kind: "pending", reason: detail.reason || "此技能尚未開放", quest: false };
    }
    const curLv = Math.max(0, Math.floor(Number(levels?.[node.id]) || 0));
    if (curLv >= node.maxLv) {
      return { kind: "maxed", reason: "已達最高等級", quest: node.questJobLv != null };
    }
    const missing = (node.prereqs || []).filter((p) => (Number(levels?.[p.id]) || 0) < p.needLv);
    if (missing.length > 0) {
      return {
        kind: "locked",
        lockedBy: "prereq",
        missing,
        reason: `要先學 ${missing.map((p) => `${p.name} Lv ${p.needLv}`).join("、")}`,
        quest: node.questJobLv != null,
      };
    }
    if (node.minJobLv != null && typeof jobLv === "number" && Number.isFinite(jobLv) && jobLv < node.minJobLv) {
      return {
        kind: "locked",
        lockedBy: "min_job_lv",
        reason: `需要 Job Lv ${node.minJobLv}（目前 ${jobLv}）`,
        quest: node.questJobLv != null,
      };
    }
    if (Array.isArray(node.questOneOf) && node.questOneOf.length) {
      const taken = node.questOneOf.find((oid) => (Number(levels?.[oid]) || 0) > 0);
      if (taken) {
        return {
          kind: "locked",
          lockedBy: "quest_one_of",
          reason: "任務技能只能學其中一種",
          quest: true,
        };
      }
    }
    if (node.questJobLv != null) {
      const isCurrentTopTier = node.tierIndex >= totalTiers - 1;
      if (isCurrentTopTier && typeof jobLv === "number" && Number.isFinite(jobLv) && jobLv < node.questJobLv) {
        return {
          kind: "locked",
          lockedBy: "quest_lv",
          reason: `任務技能：需 Job Lv ${node.questJobLv}（目前 ${jobLv}）`,
          quest: true,
        };
      }
      return { kind: "learnable", reason: "", quest: true };
    }
    if (typeof remainingPoints === "number" && Number.isFinite(remainingPoints) && remainingPoints <= 0) {
      return { kind: "locked", lockedBy: "points", reason: "剩餘技能點不足", quest: false };
    }
    return { kind: "learnable", reason: "", quest: false };
  }

  function simulateSkillPreview(graph, baseSkills, baseSkillPoints, previewList, opts = {}) {
    const levels = {};
    for (const [k, v] of Object.entries(baseSkills || {})) {
      levels[k] = Math.max(0, Math.floor(Number(v) || 0));
    }
    let remainingPoints = typeof baseSkillPoints === "number" && Number.isFinite(baseSkillPoints)
      ? Math.max(0, Math.floor(baseSkillPoints))
      : null;
    const validPreview = [];
    const addedBySkill = {};
    let spentPoints = 0;

    if (!graph) {
      return { levels, remainingPoints, validPreview, addedBySkill, spentPoints };
    }
    const totalTiers = graph.tiers.length;
    for (const sid of Array.isArray(previewList) ? previewList : []) {
      const node = graph.nodes.get(sid);
      if (!node) continue;
      const st = evaluateSkillState(node, levels, remainingPoints, { ...opts, totalTiers });
      if (st.kind !== "learnable") continue;
      levels[sid] = (levels[sid] || 0) + 1;
      addedBySkill[sid] = (addedBySkill[sid] || 0) + 1;
      validPreview.push(sid);
      if (!st.quest) {
        spentPoints += 1;
        if (remainingPoints != null) remainingPoints = Math.max(0, remainingPoints - 1);
      }
    }
    return { levels, remainingPoints, validPreview, addedBySkill, spentPoints };
  }

  function computeRequiredLevelsForTarget(graph, targetSkillId) {
    const needed = new Map();
    const target = graph?.nodes?.get(targetSkillId);
    if (!target) return needed;
    const visitReq = (skillId, minLv, stack = new Set()) => {
      if (stack.has(skillId)) return;
      const node = graph.nodes.get(skillId);
      if (!node) return;
      const prev = needed.get(skillId) || 0;
      const clamped = Math.min(node.maxLv, Math.max(prev, minLv));
      if (clamped <= prev && prev > 0) return;
      needed.set(skillId, clamped);
      stack.add(skillId);
      for (const p of node.prereqs) {
        visitReq(p.id, p.needLv, stack);
      }
      stack.delete(skillId);
    };
    for (const p of target.prereqs) {
      visitReq(p.id, p.needLv);
    }
    return needed;
  }

  function planPrereqSteps(graph, currentLevels, targetSkillId) {
    const target = graph?.nodes?.get(targetSkillId);
    if (!target) {
      return { ok: false, steps: [], totalCost: 0, blockedReason: "unknown_skill" };
    }
    const baseLevels = currentLevels && typeof currentLevels === "object" ? currentLevels : {};
    const needed = computeRequiredLevelsForTarget(graph, targetSkillId);

    const orderedIds = [];
    const visited = new Set();
    const topo = (id, stack = new Set()) => {
      if (visited.has(id) || stack.has(id)) return;
      stack.add(id);
      const node = graph.nodes.get(id);
      for (const p of node?.prereqs || []) {
        if (needed.has(p.id)) topo(p.id, stack);
      }
      stack.delete(id);
      visited.add(id);
      orderedIds.push(id);
    };
    const sortedNeededIds = [...needed.keys()].sort((a, b) => {
      const na = graph.nodes.get(a);
      const nb = graph.nodes.get(b);
      return (na?.tierIndex ?? 0) - (nb?.tierIndex ?? 0);
    });
    for (const id of sortedNeededIds) topo(id);

    const steps = [];
    let totalCost = 0;
    for (const id of orderedIds) {
      const node = graph.nodes.get(id);
      const reqLv = needed.get(id) || 0;
      const curLv = Math.max(0, Math.floor(Number(baseLevels[id]) || 0));
      if (curLv >= reqLv) continue;
      if (node.minJobLv != null && typeof jobLv === "number" && Number.isFinite(jobLv) && jobLv < node.minJobLv) {
      return {
        kind: "locked",
        lockedBy: "min_job_lv",
        reason: `需要 Job Lv ${node.minJobLv}（目前 ${jobLv}）`,
        quest: node.questJobLv != null,
      };
    }
    if (Array.isArray(node.questOneOf) && node.questOneOf.length) {
      const taken = node.questOneOf.find((oid) => (Number(levels?.[oid]) || 0) > 0);
      if (taken) {
        return {
          kind: "locked",
          lockedBy: "quest_one_of",
          reason: "任務技能只能學其中一種",
          quest: true,
        };
      }
    }
    if (node.questJobLv != null) {
        return {
          ok: false,
          steps: [],
          totalCost: 0,
          blockedReason: `前置「${node.name}」為任務技能（需 Job Lv ${node.questJobLv}）`,
        };
      }
      const addLv = reqLv - curLv;
      totalCost += addLv;
      steps.push({
        id,
        name: node.name,
        fromLv: curLv,
        toLv: reqLv,
        addLv,
        tierIndex: node.tierIndex,
        tierJobName: node.tierJobName,
        tierShortLabel: node.tierShortLabel,
      });
    }

    return { ok: true, steps, totalCost, blockedReason: "" };
  }

  // Exact mirror of playpq.com sm(character): 1st-job points required before 2nd-job skills can be committed
  function computeFirstJobQuota(skillTrees, graph, levels, remainingPoints, jobLv) {
    if (!skillTrees || !graph || !graph.jobId) return null;
    const job = skillTrees[graph.jobId];
    const fromId = job?.from;
    if (!fromId || fromId === "novice" || fromId === "novice_high") return null;
    const fromJob = skillTrees[fromId];
    if (!fromJob || !Array.isArray(fromJob.entries)) return null;
    if (typeof remainingPoints !== "number" || !Number.isFinite(remainingPoints)) return null;
    if (typeof jobLv !== "number" || !Number.isFinite(jobLv) || jobLv < 1) return null;

    const lvMap = levels && typeof levels === "object" ? levels : {};
    const firstEntries = fromJob.entries.filter((e) => e.id !== "NV_BASIC" && e.questJobLv == null);
    const allEntries = (job.entries || []).filter((e) => e.id !== "NV_BASIC" && e.questJobLv == null);
    const totalPool = allEntries.reduce((sum, e) => sum + Math.max(0, Math.floor(Number(lvMap[e.id]) || 0)), remainingPoints);
    const required = Math.min(49, Math.max(0, totalPool - (jobLv - 1)));
    const spent = firstEntries.reduce((sum, e) => sum + Math.max(0, Math.floor(Number(lvMap[e.id]) || 0)), 0);
    const remaining = Math.max(0, required - spent);
    const firstTierIndex = graph.tiers.find((t) => t.jobId === fromId)?.tierIndex ?? 1;
    return { required, spent, remaining, met: spent >= required, firstTierIndex, firstJobId: fromId };
  }

  // Build server-valid learnSkills array: tier 0 -> tier 1 (all 1st-job pts first!) -> tier 2+ in topological order
  function buildCommitSkillList(graph, baseSkills, targetLevels) {
    if (!graph) return [];
    const base = baseSkills && typeof baseSkills === "object" ? baseSkills : {};
    const target = targetLevels && typeof targetLevels === "object" ? targetLevels : {};
    const cur = {};
    for (const [id, lv] of Object.entries(base)) cur[id] = Math.max(0, Math.floor(Number(lv) || 0));

    const out = [];
    for (const tier of graph.tiers) {
      const pending = new Set();
      for (const e of tier.entries) {
        const want = Math.max(0, Math.floor(Number(target[e.id]) || 0));
        const have = cur[e.id] || 0;
        if (want > have) pending.add(e.id);
      }
      let guard = 0;
      while (pending.size > 0 && guard < 100) {
        guard += 1;
        let progressed = false;
        for (const sid of [...pending]) {
          const node = graph.nodes.get(sid);
          if (!node) { pending.delete(sid); continue; }
          const want = Math.max(0, Math.floor(Number(target[sid]) || 0));
          const reqMet = node.prereqs.every((p) => (cur[p.id] || 0) >= p.needLv);
          if (!reqMet) continue;
          const have = cur[sid] || 0;
          for (let lv = have; lv < want; lv += 1) {
            out.push(sid);
            cur[sid] = lv + 1;
          }
          pending.delete(sid);
          progressed = true;
        }
        if (!progressed) break;
      }
    }
    return out;
  }

  function computeSkillMinTarget(graph, baseSkills, levels, skillId) {
    const baseLv = Math.max(0, Math.floor(Number(baseSkills?.[skillId]) || 0));
    const curLv = Math.max(0, Math.floor(Number(levels?.[skillId]) || 0));
    const node = graph?.nodes?.get(skillId);
    let downstreamReq = 0;
    if (node) {
      for (const u of node.unlocks) {
        if ((Number(levels?.[u.id]) || 0) > 0 && u.needLv > downstreamReq) {
          downstreamReq = u.needLv;
        }
      }
    }
    const floor = Math.max(baseLv, downstreamReq);
    // If currently above downstream floor, drop to floor first (preserving downstream skills);
    // otherwise drop all the way to committed baseLv.
    const nextLv = curLv > floor ? floor : baseLv;
    return { baseLv, downstreamReq, floor, nextLv };
  }

  function listNextJobBranches(skillTrees, jobId) {
    if (!skillTrees || typeof skillTrees !== "object" || !jobId) return [];
    const cur = skillTrees[jobId];
    if (!cur) return [];
    // Only offer 2nd-job preview for 1st-job characters (novice always changes at Job 10)
    if (jobId === "novice" || jobId === "novice_high") return [];
    const out = [];
    for (const j of Object.values(skillTrees)) {
      if (!j || j.from !== jobId) continue;
      const minChange = j.minChangeJobLv != null ? Number(j.minChangeJobLv) : 40;
      if (minChange < 40) continue;
      out.push({
        id: String(j.id),
        name: String(j.name || j.id),
        maxJobLv: Number(j.maxJobLv) || 50,
        minChangeJobLv: minChange,
      });
    }
    return out;
  }

  function computeJobChangeAdvice(skillTrees, previewGraph, levels, currentJobLv) {
    if (!skillTrees || !previewGraph || !previewGraph.jobId) return null;
    const secondJob = skillTrees[previewGraph.jobId];
    if (!secondJob || !secondJob.from) return null;
    const firstJob = skillTrees[secondJob.from];
    if (!firstJob) return null;

    const firstTier = previewGraph.tiers.find((t) => t.jobId === firstJob.id);
    const secondTier = previewGraph.tiers.find((t) => t.jobId === secondJob.id);
    if (!firstTier || !secondTier) return null;

    const firstMaxJobLv = Number(firstJob.maxJobLv) || 50;
    const firstMaxPts = Math.max(1, firstMaxJobLv - 1);
    const secondMaxJobLv = Number(secondJob.maxJobLv) || 50;
    const secondMaxPts = Math.max(1, secondMaxJobLv - 1);
    const minChangeJobLv = Number(secondJob.minChangeJobLv) || 40;
    const minChangePts = Math.max(0, minChangeJobLv - 1);

    const lvMap = levels && typeof levels === "object" ? levels : {};
    let firstSpent = 0;
    for (const e of firstTier.entries) {
      if (e.id === "NV_BASIC" || e.questJobLv != null) continue;
      firstSpent += Math.max(0, Math.floor(Number(lvMap[e.id]) || 0));
    }
    let secondSpent = 0;
    for (const e of secondTier.entries) {
      if (e.questJobLv != null) continue;
      secondSpent += Math.max(0, Math.floor(Number(lvMap[e.id]) || 0));
    }

    const totalSpent = firstSpent + secondSpent;
    const totalMaxPts = firstMaxPts + secondMaxPts;
    const recommendedJobLv = Math.max(minChangeJobLv, Math.min(firstMaxJobLv, firstSpent + 1));
    const earlyLossAt40 = Math.max(0, Math.min(firstSpent, firstMaxPts) - minChangePts);
    const borrowFromSecond = Math.max(0, firstSpent - firstMaxPts);
    const secondPoolCap = Math.max(0, secondMaxPts - borrowFromSecond);
    const overflow = Math.max(0, totalSpent - totalMaxPts);
    const spareAtRecommended = Math.max(0, (recommendedJobLv - 1) - firstSpent);
    const minBuildJobLv = Math.max(minChangeJobLv, Math.min(firstMaxJobLv, (totalSpent - secondMaxPts) + 1));

    const hasCurJobLv = typeof currentJobLv === "number" && Number.isFinite(currentJobLv) && currentJobLv >= 1;
    const levelsToGo = hasCurJobLv ? Math.max(0, recommendedJobLv - currentJobLv) : null;
    const alreadyReached = hasCurJobLv ? currentJobLv >= recommendedJobLv : false;

    return {
      firstJobId: firstJob.id,
      firstJobName: firstJob.name || firstJob.id,
      firstTierIndex: firstTier.tierIndex,
      secondJobId: secondJob.id,
      secondJobName: secondJob.name || secondJob.id,
      secondTierIndex: secondTier.tierIndex,
      firstMaxJobLv,
      firstMaxPts,
      secondMaxJobLv,
      secondMaxPts,
      minChangeJobLv,
      minChangePts,
      firstSpent,
      secondSpent,
      totalSpent,
      totalMaxPts,
      recommendedJobLv,
      minBuildJobLv,
      earlyLossAt40,
      borrowFromSecond,
      secondPoolCap,
      overflow,
      spareAtRecommended,
      currentJobLv: hasCurJobLv ? currentJobLv : null,
      levelsToGo,
      alreadyReached,
    };
  }

  const exported = {
    parseSkillLevelText,
    formatTierLabel,
    buildJobSkillGraph,
    resolveJobIdFromDom,
    computeTierTreeLayout,
    evaluateSkillState,
    simulateSkillPreview,
    planPrereqSteps,
    computeFirstJobQuota,
    buildCommitSkillList,
    computeSkillMinTarget,
    listNextJobBranches,
    computeJobChangeAdvice,
    hasCollapsibleNoviceTier,
    getVisibleTiers,
  };

  root.PQSkillTreeEnhancer = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }

  if (typeof document === "undefined" || typeof window === "undefined" || !root.chrome?.runtime?.getURL) {
    return;
  }
  if (!/^https:\/\/playpq\.com$/i.test(window.location.origin)) {
    return;
  }

  let skillTreesCache = null;
  let skillLabelsCache = null;
  let skillDetailsCache = null;
  let catalogLoading = null;
  let liveSnapshot = null;
  let liveCharId = null;
  const charIdByName = new Map();
  let lastSnapSig = "";
  let snapshotFetchInflight = null;
  let currentGraph = null;
  let currentRealJobId = null;
  let localPreviewList = [];
  let previewTargetJobId = null;
  let simPreviewList = [];
  let observedLevelsByChar = new Map();
  let pinnedSkillIds = new Set();
  let viewMode = "columns"; // "columns" (clean multi-col like ro.ntome.com) | "native"
  let showNoviceCol = false; // Default hidden once 2nd job (3+ tiers); user can toggle via checkbox
  let enhancing = false;
  let allocating = false;
  let committing = false;
  let commitError = "";
  let scheduleTimer = 0;
  let tooltipEl = null;
  let hoveredSkillId = null;
  const skillIconUrls = new Map();
  const skillIconChecked = new Set();
  let skillIconLoading = false;
  let skillIconEpoch = 0;

  try {
    const savedMode = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
    if (savedMode === "native") viewMode = "native";
    const savedNovice = window.localStorage.getItem(SHOW_NOVICE_STORAGE_KEY);
    if (savedNovice === "1") showNoviceCol = true;
  } catch {}

  function setShowNoviceCol(next) {
    showNoviceCol = Boolean(next);
    try {
      window.localStorage.setItem(SHOW_NOVICE_STORAGE_KEY, showNoviceCol ? "1" : "0");
    } catch {}
    hideTooltip();
  }

  function setViewMode(next) {
    viewMode = next === "native" ? "native" : "columns";
    if (viewMode === "native") {
      localPreviewList = [];
      previewTargetJobId = null;
      simPreviewList = [];
      commitError = "";
    }
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, viewMode);
    } catch {}
    hideTooltip();
  }

  function isPreviewSimActive() {
    return viewMode === "columns" && Boolean(previewTargetJobId);
  }

  async function ensureCatalogs() {
    if (skillTreesCache && skillLabelsCache && skillDetailsCache) return true;
    if (catalogLoading) return catalogLoading;
    catalogLoading = (async () => {
      try {
        const res = await chrome.runtime.sendMessage({
          type: "ro-vault:get-catalogs",
          keys: ["skillTrees", "skillLabels", "skillDetails"],
        });
        if (res?.ok && res.catalogs) {
          if (res.catalogs.skillTrees && typeof res.catalogs.skillTrees === "object") {
            skillTreesCache = res.catalogs.skillTrees;
          }
          if (res.catalogs.skillLabels && typeof res.catalogs.skillLabels === "object") {
            skillLabelsCache = res.catalogs.skillLabels;
          }
          skillDetailsCache = res.catalogs.skillDetails && typeof res.catalogs.skillDetails === "object"
            ? res.catalogs.skillDetails
            : {};
        }
      } catch {}
      return Boolean(skillTreesCache);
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

  async function ensureFallbackSnapshot() {
    if ((liveSnapshot?.character?.skills && liveCharId) || snapshotFetchInflight) return;
    snapshotFetchInflight = (async () => {
      try {
        const cid = await resolveActiveCharId();
        if (!cid || liveSnapshot?.character?.skills) return;
        const sRes = await fetch(`/api/characters/${encodeURIComponent(cid)}?deferCatchup=1`, {
          credentials: "same-origin",
          signal: AbortSignal.timeout(10000),
        });
        if (!sRes.ok) return;
        const sData = await sRes.json();
        if (sData?.snapshot?.character && !liveSnapshot) {
          liveSnapshot = sData.snapshot;
          liveCharId = String(cid);
          scheduleEnhance();
        }
      } catch {}
    })().finally(() => {
      snapshotFetchInflight = null;
    });
  }

  async function loadSkillIconsForGraph(graph) {
    if (!graph || skillIconLoading || typeof indexedDB === "undefined") return;
    const missingIds = [...graph.nodes.keys()].filter((id) => !skillIconChecked.has(id));
    if (!missingIds.length) return;
    skillIconLoading = true;
    try {
      if (typeof indexedDB.databases === "function") {
        const dbs = await indexedDB.databases().catch(() => null);
        if (Array.isArray(dbs) && !dbs.some((d) => d && d.name === "norn-resource-pack")) {
          for (const id of missingIds) skillIconChecked.add(id);
          return;
        }
      }
      const cur = await new Promise((resolve) => {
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
            const getReq = tx.objectStore("packs").get("current");
            tx.oncomplete = () => { db.close(); resolve(getReq.result || null); };
            tx.onerror = () => { db.close(); resolve(null); };
            tx.onabort = () => { db.close(); resolve(null); };
          } catch {
            db.close();
            resolve(null);
          }
        };
      });
      for (const id of missingIds) skillIconChecked.add(id);
      if (!cur || cur.enabled === false) return;
      const fileMap = cur.files instanceof Map ? cur.files : (cur.data instanceof Map ? cur.data : null);
      if (!fileMap) return;
      let loadedAny = false;
      for (const id of missingIds) {
        const raw = fileMap.get(`client/skill/${id}.png`)
          || fileMap.get(`client/skill/${id.toLowerCase()}.png`);
        if (!raw) continue;
        let blob = null;
        if (raw instanceof Blob) {
          blob = raw;
        } else if (raw instanceof Uint8Array || raw instanceof ArrayBuffer || ArrayBuffer.isView(raw)) {
          blob = new Blob([raw], { type: "image/png" });
        }
        if (!blob || !blob.size) continue;
        const url = URL.createObjectURL(blob);
        skillIconUrls.set(id, url);
        loadedAny = true;
      }
      if (loadedAny) {
        skillIconEpoch += 1;
        scheduleEnhance();
      }
    } catch {
      for (const id of missingIds) skillIconChecked.add(id);
    } finally {
      skillIconLoading = false;
    }
  }

  function harvestIconsFromNativeRows(rowInfos) {
    let added = false;
    for (const info of rowInfos) {
      if (!info.skillId || skillIconUrls.has(info.skillId)) continue;
      const img = info.headerRow?.querySelector("img[src]");
      const src = img?.getAttribute("src") || img?.src || "";
      if (src) {
        skillIconUrls.set(info.skillId, src);
        added = true;
      }
    }
    if (added) skillIconEpoch += 1;
  }

  if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.pq_cat_meta_v1) {
        skillTreesCache = null;
        skillLabelsCache = null;
        skillDetailsCache = null;
        skillIconChecked.clear();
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
    if (msg.type === "snapshot" && msg.snapshot && msg.snapshot.character) {
      const ch = msg.snapshot.character;
      const incomingId = msg.characterId ?? ch.id ?? null;
      const nextId = incomingId != null ? String(incomingId) : liveCharId;
      if (nextId && ch.name) charIdByName.set(String(ch.name), nextId);
      const nextSig = JSON.stringify([nextId, ch.job, ch.jobLv, ch.skillPoints, ch.skills || {}]);
      if (nextSig === lastSnapSig) return;
      const prevId = liveCharId;
      const prevSkillsJson = liveSnapshot ? JSON.stringify(liveSnapshot.character.skills || {}) : "";
      const nextSkillsJson = JSON.stringify(ch.skills || {});
      liveSnapshot = msg.snapshot;
      if (nextId) liveCharId = nextId;
      lastSnapSig = nextSig;
      if (prevId != null && nextId != null && String(prevId) !== String(nextId)) {
        observedLevelsByChar.clear();
        localPreviewList = [];
        previewTargetJobId = null;
        simPreviewList = [];
        pinnedSkillIds.clear();
        commitError = "";
      } else if (prevSkillsJson && prevSkillsJson !== nextSkillsJson) {
        localPreviewList = [];
        simPreviewList = [];
        commitError = "";
      }
      if (findSkillPanel()) scheduleEnhance();
    }
  });

  try {
    window.postMessage({ source: "ro-vault-ctx-req", type: "sync" }, window.location.origin);
  } catch {}

  function getCharKey() {
    return String(liveCharId || liveSnapshot?.character?.id || "dom");
  }

  function getObservedLevelsMap() {
    const key = getCharKey();
    if (!observedLevelsByChar.has(key)) observedLevelsByChar.set(key, {});
    return observedLevelsByChar.get(key);
  }

  function findSkillPanel() {
    const sections = document.querySelectorAll('section[role="tabpanel"]');
    for (const sec of sections) {
      const h4 = sec.querySelector(":scope > h4");
      const ul = sec.querySelector(":scope > ul");
      if (!h4 || !ul) continue;
      if (!/技能$/.test((h4.textContent || "").trim())) continue;
      if (ul.querySelector('button[aria-label$=" +1"]')) {
        const container = sec.parentElement;
        const tablist = container?.querySelector(':scope > div[role="tablist"][aria-label="技能分頁"]') || null;
        return { section: sec, heading: h4, list: ul, tablist, container };
      }
    }
    return null;
  }

  function extractRowInfo(li) {
    const plusBtn = li.querySelector('button[aria-label$=" +1"]');
    if (!plusBtn) return null;
    const rawAria = plusBtn.getAttribute("aria-label") || "";
    const skillName = rawAria.replace(/\s*\+1$/, "").trim();
    const headerRow = plusBtn.parentElement;
    const lvSpan = [...(headerRow?.children || [])].find((el) => /Lv\s*\d+\s*\/\s*\d+/i.test(el.textContent || ""));
    const lv = parseSkillLevelText(lvSpan?.textContent || "");
    const minusBtn = headerRow?.querySelector('button[aria-label$=" −1"]') || null;
    const previewBold = lvSpan?.querySelector("b[title]");
    const previewMatch = previewBold?.getAttribute("title")?.match(/\+(\d+)/);
    const previewAdded = previewMatch ? Number(previewMatch[1]) : 0;
    const nameText = (headerRow?.firstElementChild?.textContent || "").trim();
    const isSpecialTag = /\[(停用|尚未開放|任務)\]/.test(nameText);
    return {
      li,
      headerRow,
      plusBtn,
      minusBtn,
      skillName,
      currentLv: lv ? lv.current : 0,
      maxLv: lv ? lv.max : 1,
      previewAdded,
      isSpecialTag,
    };
  }

  function detectRemainingPointsFromDom() {
    const ps = document.querySelectorAll("p");
    for (const p of ps) {
      const txt = p.textContent || "";
      if (txt.includes("技能點：") && txt.includes("Job Lv")) {
        const b = p.querySelector("b");
        if (b && /^\d+$/.test(b.textContent.trim())) {
          return Number(b.textContent.trim());
        }
      }
    }
    return null;
  }

  function detectJobLvFromDom() {
    const ps = document.querySelectorAll("p");
    for (const p of ps) {
      const txt = p.textContent || "";
      if (txt.includes("技能點：") && txt.includes("Job Lv")) {
        const m = txt.match(/Job\s*Lv\s*(\d+)/i);
        if (m) return Number(m[1]);
      }
    }
    return null;
  }

  function collectMappedRows(panel, graph) {
    const headingName = cleanHeadingJobName(panel.heading.textContent);
    const tabButtons = panel.tablist ? [...panel.tablist.querySelectorAll('button[role="tab"]')] : [];
    const activeTabIdx = tabButtons.findIndex((b) => b.getAttribute("aria-selected") === "true");
    let tier = (activeTabIdx >= 0 && graph.tiers[activeTabIdx]) || null;
    if (!tier || (headingName && tier.jobName !== headingName)) {
      tier = graph.tiers.find((t) => t.jobName === headingName) || graph.tiers[graph.tiers.length - 1];
    }

    const tierEntries = tier ? tier.entries : [];
    const byName = new Map();
    for (const e of tierEntries) {
      const node = graph.nodes.get(e.id);
      if (node && !byName.has(node.name)) byName.set(node.name, e.id);
    }

    const lis = [...panel.list.querySelectorAll(":scope > li")];
    const rowInfos = [];
    for (let i = 0; i < lis.length; i += 1) {
      const info = extractRowInfo(lis[i]);
      if (!info) continue;
      let skillId = byName.get(info.skillName) || null;
      if (!skillId && tierEntries[i] && tierEntries.length === lis.length) {
        skillId = tierEntries[i].id;
      }
      info.skillId = skillId;
      info.tier = tier;
      rowInfos.push(info);
    }
    return rowInfos;
  }

  function computeEffectiveState(graph, rowInfos, { isPreviewSim = false } = {}) {
    const hasNativePreviewBar = Boolean(document.querySelector('[role="region"][aria-label="技能點預覽"]'));
    if (viewMode === "native" && !hasNativePreviewBar) {
      localPreviewList = [];
      const obs = getObservedLevelsMap();
      for (const k of Object.keys(obs)) delete obs[k];
    }

    const baseSkills = {};
    if (liveSnapshot?.character?.skills) {
      for (const [sid, lv] of Object.entries(liveSnapshot.character.skills)) {
        baseSkills[sid] = Math.max(0, Math.floor(Number(lv) || 0));
      }
    }
    for (const info of rowInfos) {
      if (!info.skillId) continue;
      const committed = Math.max(0, info.currentLv - info.previewAdded);
      if (!(info.skillId in baseSkills)) baseSkills[info.skillId] = committed;
    }

    const realJobLv = typeof liveSnapshot?.character?.jobLv === "number"
      ? liveSnapshot.character.jobLv
      : detectJobLvFromDom();

    if (isPreviewSim) {
      const secondJob = skillTreesCache?.[graph.jobId];
      const firstJob = secondJob?.from ? skillTreesCache?.[secondJob.from] : null;
      const firstMaxPts = Math.max(1, (Number(firstJob?.maxJobLv) || 50) - 1);
      const secondMaxJobLv = Number(secondJob?.maxJobLv) || 50;
      const secondMaxPts = Math.max(1, secondMaxJobLv - 1);
      let baseNonNoviceSpent = 0;
      for (const node of graph.nodes.values()) {
        if (node.id === "NV_BASIC" || node.questJobLv != null) continue;
        baseNonNoviceSpent += Math.max(0, Math.floor(Number(baseSkills[node.id]) || 0));
      }
      const nvBasicMissing = Math.max(0, 9 - Math.max(0, Math.floor(Number(baseSkills.NV_BASIC) || 0)));
      const simBasePoints = Math.max(0, (firstMaxPts + secondMaxPts) - baseNonNoviceSpent + nvBasicMissing);
      const sim = simulateSkillPreview(graph, baseSkills, simBasePoints, simPreviewList, {
        skillDetails: skillDetailsCache,
        jobLv: secondMaxJobLv,
      });
      simPreviewList = sim.validPreview;
      const jobChangeAdvice = computeJobChangeAdvice(skillTreesCache, graph, sim.levels, realJobLv);
      return {
        isPreviewSim: true,
        baseSkills,
        levels: sim.levels,
        addedBySkill: sim.addedBySkill,
        spentPoints: sim.spentPoints,
        remainingPoints: sim.remainingPoints,
        jobLv: realJobLv,
        evalJobLv: secondMaxJobLv,
        hasPreviewBar: true,
        firstJobQuota: null,
        draftHasSecondJob: false,
        jobChangeAdvice,
      };
    }

    const basePoints = typeof liveSnapshot?.character?.skillPoints === "number"
      ? liveSnapshot.character.skillPoints
      : detectRemainingPointsFromDom();
    const jobLv = realJobLv;

    if (viewMode === "native" && hasNativePreviewBar) {
      for (const info of rowInfos) {
        if (!info.skillId) continue;
        const curCount = localPreviewList.filter((id) => id === info.skillId).length;
        if (info.previewAdded > curCount) {
          for (let k = curCount; k < info.previewAdded; k += 1) localPreviewList.push(info.skillId);
        } else if (info.previewAdded < curCount) {
          let diff = curCount - info.previewAdded;
          while (diff > 0) {
            const idx = localPreviewList.lastIndexOf(info.skillId);
            if (idx < 0) break;
            localPreviewList.splice(idx, 1);
            diff -= 1;
          }
        }
      }
    }

    const sim = simulateSkillPreview(graph, baseSkills, basePoints, localPreviewList, {
      skillDetails: skillDetailsCache,
      jobLv,
    });
    localPreviewList = sim.validPreview;

    if (viewMode === "native") {
      const observed = getObservedLevelsMap();
      for (const info of rowInfos) {
        if (!info.skillId) continue;
        sim.levels[info.skillId] = info.currentLv;
        sim.addedBySkill[info.skillId] = info.previewAdded;
        if (hasNativePreviewBar) observed[info.skillId] = info.currentLv;
      }
    }

    const remainingPoints = viewMode === "native"
      ? (detectRemainingPointsFromDom() ?? sim.remainingPoints)
      : sim.remainingPoints;
    const firstJobQuota = computeFirstJobQuota(skillTreesCache, graph, sim.levels, remainingPoints, jobLv);

    let draftHasSecondJob = false;
    if (firstJobQuota) {
      for (const [sid, add] of Object.entries(sim.addedBySkill)) {
        if (!(add > 0)) continue;
        const n = graph.nodes.get(sid);
        if (n && n.tierIndex > firstJobQuota.firstTierIndex && n.questJobLv == null) {
          draftHasSecondJob = true;
          break;
        }
      }
    }

    return {
      isPreviewSim: false,
      baseSkills,
      levels: sim.levels,
      addedBySkill: sim.addedBySkill,
      spentPoints: sim.spentPoints,
      remainingPoints,
      jobLv,
      evalJobLv: jobLv,
      hasPreviewBar: localPreviewList.length > 0 || hasNativePreviewBar,
      firstJobQuota,
      draftHasSecondJob,
      jobChangeAdvice: null,
    };
  }

  function waitForRowUpdate(li, prevLv, timeoutMs = 120) {
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        obs.disconnect();
        clearTimeout(timer);
        resolve();
      };
      const check = () => {
        if (!li.isConnected) return done();
        const info = extractRowInfo(li);
        if (!info || info.currentLv !== prevLv || info.plusBtn.disabled) done();
      };
      const obs = new MutationObserver(check);
      obs.observe(li, { childList: true, subtree: true, characterData: true, attributes: true });
      const timer = setTimeout(done, timeoutMs);
    });
  }

  function waitForTabContent(section, prevHeading, timeoutMs = 300) {
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        obs.disconnect();
        clearTimeout(timer);
        requestAnimationFrame(() => resolve());
      };
      const check = () => {
        const h4 = section.querySelector(":scope > h4");
        if (h4 && (h4.textContent || "").trim() !== prevHeading) done();
      };
      const obs = new MutationObserver(check);
      obs.observe(section, { childList: true, subtree: true, characterData: true });
      const timer = setTimeout(done, timeoutMs);
    });
  }

  async function switchNativeTab(panel, tierIndex) {
    if (!panel?.tablist || tierIndex == null || tierIndex < 0) return true;
    const tabs = [...panel.tablist.querySelectorAll('button[role="tab"]')];
    const targetTab = tabs[tierIndex];
    if (!targetTab) return false;
    if (targetTab.getAttribute("aria-selected") === "true") return true;
    const prevHeading = (panel.section.querySelector(":scope > h4")?.textContent || "").trim();
    const waitP = waitForTabContent(panel.section, prevHeading);
    targetTab.click();
    await waitP;
    return true;
  }

  function findNativeRowBySkill(panel, graph, skillId) {
    const rows = collectMappedRows(panel, graph);
    return rows.find((r) => r.skillId === skillId) || null;
  }

  async function clickNativePlusUntil(panel, graph, skillId, targetLv) {
    let added = 0;
    const maxLoops = 20;
    while (added < maxLoops) {
      const fresh = findSkillPanel();
      if (!fresh) break;
      const row = findNativeRowBySkill(fresh, graph, skillId);
      if (!row || row.currentLv >= targetLv || row.plusBtn.disabled) break;
      const prevLv = row.currentLv;
      const waitP = waitForRowUpdate(row.li, prevLv);
      row.plusBtn.click();
      await waitP;
      const after = extractRowInfo(row.li);
      if (!after || after.currentLv <= prevLv) break;
      localPreviewList.push(skillId);
      added += 1;
    }
    return added;
  }

  // Instant draft allocation in 3-column mode (allows drafting 2nd-job skills before 1st-job quota is filled!)
  async function runSmartAllocate(skillId, mode) {
    if (allocating || committing || !currentGraph) return;
    const node = currentGraph.nodes.get(skillId);
    if (!node) return;
    const panel = findSkillPanel();
    if (!panel) return;
    commitError = "";

    const simActive = isPreviewSimActive();
    const rowInfos = collectMappedRows(panel, currentGraph);
    const eff = computeEffectiveState(currentGraph, rowInfos, { isPreviewSim: simActive });
    const curLv = eff.levels[skillId] || 0;
    if (curLv >= node.maxLv) return;

    const targetLv = mode === "max" ? node.maxLv : Math.min(node.maxLv, curLv + 1);
    const prereqPlan = planPrereqSteps(currentGraph, eff.levels, skillId);
    if (!prereqPlan.ok) return;

    if (viewMode === "columns") {
      const targetList = simActive ? simPreviewList : localPreviewList;
      const nextPreview = [...targetList];
      for (const step of prereqPlan.steps) {
        for (let k = 0; k < step.addLv; k += 1) nextPreview.push(step.id);
      }
      for (let lv = curLv; lv < targetLv; lv += 1) nextPreview.push(skillId);
      if (simActive) simPreviewList = nextPreview;
      else localPreviewList = nextPreview;
      await enhanceVisiblePanel();
      return;
    }

    allocating = true;
    try {
      for (const step of prereqPlan.steps) {
        const curPanel = findSkillPanel();
        if (!curPanel) break;
        await switchNativeTab(curPanel, step.tierIndex);
        const activePanel = findSkillPanel();
        if (!activePanel) break;
        await clickNativePlusUntil(activePanel, currentGraph, step.id, step.toLv);
        const afterRow = findNativeRowBySkill(activePanel, currentGraph, step.id);
        if (!afterRow || afterRow.currentLv < step.toLv) return;
      }
      const curPanel = findSkillPanel();
      if (!curPanel) return;
      await switchNativeTab(curPanel, node.tierIndex);
      const activePanel = findSkillPanel();
      if (!activePanel) return;
      await clickNativePlusUntil(activePanel, currentGraph, skillId, targetLv);
    } finally {
      allocating = false;
      await enhanceVisiblePanel();
    }
  }

  async function runRemoveOne(skillId) {
    if (allocating || committing || !currentGraph) return;
    const node = currentGraph.nodes.get(skillId);
    if (!node) return;
    commitError = "";

    if (viewMode === "columns") {
      const targetList = isPreviewSimActive() ? simPreviewList : localPreviewList;
      const idx = targetList.lastIndexOf(skillId);
      if (idx >= 0) {
        targetList.splice(idx, 1);
        await enhanceVisiblePanel();
      }
      return;
    }

    allocating = true;
    try {
      const panel = findSkillPanel();
      if (!panel) return;
      await switchNativeTab(panel, node.tierIndex);
      const fresh = findSkillPanel();
      if (!fresh) return;
      const row = findNativeRowBySkill(fresh, currentGraph, skillId);
      if (!row || !row.minusBtn || row.minusBtn.disabled) return;
      const prevLv = row.currentLv;
      const waitP = waitForRowUpdate(row.li, prevLv);
      row.minusBtn.click();
      await waitP;
      const idx = localPreviewList.lastIndexOf(skillId);
      if (idx >= 0) localPreviewList.splice(idx, 1);
    } finally {
      allocating = false;
      await enhanceVisiblePanel();
    }
  }

  async function runClearSkillPreview(skillId) {
    if (allocating || committing || !currentGraph) return;
    const panel = findSkillPanel();
    if (!panel) return;
    commitError = "";
    if (viewMode === "columns") {
      const simActive = isPreviewSimActive();
      const rowInfos = collectMappedRows(panel, currentGraph);
      const eff = computeEffectiveState(currentGraph, rowInfos, { isPreviewSim: simActive });
      const { baseLv, nextLv } = computeSkillMinTarget(currentGraph, eff.baseSkills, eff.levels, skillId);
      const keepAdded = Math.max(0, nextLv - baseLv);
      const sourceList = simActive ? simPreviewList : localPreviewList;
      let seen = 0;
      const next = [];
      for (const id of sourceList) {
        if (id !== skillId) {
          next.push(id);
        } else if (seen < keepAdded) {
          next.push(id);
          seen += 1;
        }
      }
      if (next.length !== sourceList.length) {
        if (simActive) simPreviewList = next;
        else localPreviewList = next;
        await enhanceVisiblePanel();
      }
      return;
    }
  }

  async function runResetDraft() {
    if (committing) return;
    if (isPreviewSimActive()) {
      simPreviewList = [];
    } else {
      localPreviewList = [];
    }
    commitError = "";
    await enhanceVisiblePanel();
  }

  async function runCommitDraft() {
    if (committing || isPreviewSimActive() || !currentGraph || !localPreviewList.length) return;
    const panel = findSkillPanel();
    if (!panel) return;
    const rowInfos = collectMappedRows(panel, currentGraph);
    const eff = computeEffectiveState(currentGraph, rowInfos);
    if (eff.draftHasSecondJob && eff.firstJobQuota && !eff.firstJobQuota.met) {
      commitError = `一轉還差 ${eff.firstJobQuota.remaining} 點（已點 ${eff.firstJobQuota.spent} / 需 ${eff.firstJobQuota.required}）`;
      await enhanceVisiblePanel();
      return;
    }

    const orderedSkills = buildCommitSkillList(currentGraph, eff.baseSkills, eff.levels);
    if (!orderedSkills.length) {
      localPreviewList = [];
      await enhanceVisiblePanel();
      return;
    }

    committing = true;
    commitError = "";
    await enhanceVisiblePanel();
    try {
      const charId = await resolveActiveCharId();
      if (!charId) throw new Error("無法確認目前角色 ID，請稍後再試");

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
        body: JSON.stringify({ commandId, command: { type: "learnSkills", skills: orderedSkills } }),
        signal: AbortSignal.timeout(20000),
      });
      const text = await res.text();
      let body = {};
      try { body = text ? JSON.parse(text) : {}; } catch {}
      if (!res.ok) {
        throw new Error(body?.error?.message || `套用技能失敗（HTTP ${res.status}）`);
      }
      const view = body?.view && typeof body.view === "object" ? body.view : null;
      const snap = (view?.snapshot && typeof view.snapshot === "object")
        ? view.snapshot
        : (body?.snapshot && typeof body.snapshot === "object" ? body.snapshot : null);
      if (snap?.character) {
        liveSnapshot = snap;
        liveCharId = String(charId);
        const ch = snap.character;
        lastSnapSig = JSON.stringify([liveCharId, ch.job, ch.jobLv, ch.skillPoints, ch.skills || {}]);
      }
      if (view?.snapshot || snap) {
        try {
          window.postMessage({
            source: "ro-vault-cmd-view",
            characterId: String(charId),
            view: view?.snapshot ? view : { snapshot: snap },
          }, window.location.origin);
        } catch {}
      }
      localPreviewList = [];
      commitError = "";
    } catch (err) {
      commitError = err?.message || String(err);
    } finally {
      committing = false;
      await enhanceVisiblePanel();
    }
  }

  function clearChainHighlights(rootEl) {
    if (!rootEl) return;
    for (const el of rootEl.querySelectorAll(".pq-sk-hl-self, .pq-sk-hl-prereq, .pq-sk-hl-unlock")) {
      el.classList.remove("pq-sk-hl-self", "pq-sk-hl-prereq", "pq-sk-hl-unlock");
      delete el.dataset.pqReqBadge;
      delete el.dataset.pqUnlockBadge;
      const nameBox = el.querySelector(".pq-sk-card-name");
      if (nameBox) {
        delete nameBox.dataset.pqReqBadge;
        delete nameBox.dataset.pqUnlockBadge;
      }
    }
  }

  function applyChainHighlights(rootEl, graph, skillId) {
    clearChainHighlights(rootEl);
    if (!rootEl || !graph || !skillId) return;
    const node = graph.nodes.get(skillId);
    if (!node) return;
    const neededMap = computeRequiredLevelsForTarget(graph, skillId);
    const directUnlockLv = new Map(node.unlocks.map((u) => [u.id, u.needLv]));
    const items = rootEl.querySelectorAll("[data-pq-sk-id]");
    for (const el of items) {
      const sid = el.dataset.pqSkId;
      const nameBox = el.querySelector(".pq-sk-card-name");
      if (sid === skillId) {
        el.classList.add("pq-sk-hl-self");
      } else if (node.ancestors.has(sid)) {
        el.classList.add("pq-sk-hl-prereq");
        const reqLv = neededMap.get(sid);
        if (reqLv) {
          el.dataset.pqReqBadge = `需 ${reqLv}`;
          if (nameBox) nameBox.dataset.pqReqBadge = `需 ${reqLv}`;
        }
      } else if (node.descendants.has(sid)) {
        el.classList.add("pq-sk-hl-unlock");
        const unlockNeed = directUnlockLv.get(sid);
        const txt = unlockNeed ? `後續(需${unlockNeed})` : "後續";
        el.dataset.pqUnlockBadge = txt;
        if (nameBox) nameBox.dataset.pqUnlockBadge = txt;
      }
    }
  }

  function ensureTooltipEl() {
    if (tooltipEl && tooltipEl.isConnected) return tooltipEl;
    tooltipEl = document.createElement("div");
    tooltipEl.id = "pq-sk-tooltip";
    tooltipEl.className = "pq-sk-tooltip";
    tooltipEl.hidden = true;
    document.body.append(tooltipEl);
    return tooltipEl;
  }

  function hideTooltip() {
    hoveredSkillId = null;
    if (tooltipEl) tooltipEl.hidden = true;
  }

  const SKILL_WEAPON_LABELS = Object.freeze({
    AC_DOUBLE: "弓",
    AC_SHOWER: "弓",
    AC_CHARGEARROW: "弓",
    HT_PHANTASMIC: "弓",
    SN_SHARPSHOOTING: "弓",
    AS_SONICBLOW: "拳刃",
    AS_GRIMTOOTH: "拳刃",
    BA_MUSICALSTRIKE: "樂器",
    BA_DISSONANCE: "樂器",
    BA_WHISTLE: "樂器／鞭子",
    BA_ASSASSINCROSS: "樂器／鞭子",
    BA_POEMBRAGI: "樂器／鞭子",
    BA_APPLEIDUN: "樂器／鞭子",
    BD_ENCORE: "樂器／鞭子",
    BD_LULLABY: "樂器／鞭子",
    BD_RICHMANKIM: "樂器／鞭子",
    BD_ETERNALCHAOS: "樂器／鞭子",
    BD_DRUMBATTLEFIELD: "樂器／鞭子",
    BD_RINGNIBELUNGEN: "樂器／鞭子",
    BD_ROKISWEIL: "樂器／鞭子",
    BD_INTOABYSS: "樂器／鞭子",
    BD_SIEGFRIED: "樂器／鞭子",
    CG_ARROWVULCAN: "樂器／鞭子",
    CG_MOONLIT: "樂器／鞭子",
    CG_HERMODE: "樂器／鞭子",
    DC_THROWARROW: "鞭子",
    DC_UGLYDANCE: "鞭子",
    DC_HUMMING: "樂器／鞭子",
    DC_DONTFORGETME: "樂器／鞭子",
    DC_FORTUNEKISS: "樂器／鞭子",
    DC_SERVICEFORYOU: "樂器／鞭子",
    BS_HAMMERFALL: "短劍／單手劍／斧／鈍器",
    BS_ADRENALINE: "斧／鈍器",
    CR_SPEARQUICKEN: "雙手矛",
    KN_PIERCE: "長矛",
    KN_BRANDISHSPEAR: "長矛",
    KN_SPEARSTAB: "長矛",
    KN_SPEARBOOMERANG: "長矛",
    KN_TWOHANDQUICKEN: "雙手劍",
    LK_PARRYING: "雙手劍",
    LK_SPIRALPIERCE: "長矛",
    LK_JOINTBEAT: "長矛",
    NJ_HUUMA: "風魔飛鏢",
    GS_FLING: "槍械",
    GS_TRIPLEACTION: "子彈槍械",
    GS_BULLSEYE: "子彈槍械",
    GS_MADNESSCANCEL: "槍械",
    GS_ADJUSTMENT: "槍械",
    GS_MAGICALBULLET: "槍械",
    GS_CRACKER: "槍械",
    GS_SINGLEACTION: "槍械",
    GS_SNAKEEYE: "槍械",
    GS_CHAINACTION: "左輪",
    GS_TRACKING: "左輪／來福",
    GS_DISARM: "左輪／來福",
    GS_PIERCINGSHOT: "左輪／來福",
    GS_RAPIDSHOWER: "左輪",
    GS_DESPERADO: "左輪",
    GS_GATLINGFEVER: "格林",
    GS_DUST: "霰彈",
    GS_FULLBUSTER: "霰彈",
    GS_SPREADATTACK: "霰彈",
    GS_GROUNDDRIFT: "榴彈槍",
  });

  function renderDetailBody(container, node, curLv, state, levels, { compactHint = false } = {}) {
    container.replaceChildren();
    const weaponLabel = SKILL_WEAPON_LABELS[node.id] || "";
    if (weaponLabel) {
      const pw = document.createElement("div");
      pw.className = "pq-sk-desc-row";
      const tw = document.createElement("span");
      tw.className = "pq-sk-desc-tag is-weapon";
      tw.textContent = "限定武器";
      pw.append(tw, document.createTextNode(weaponLabel));
      container.append(pw);
    }
    const detail = skillDetailsCache?.[node.id] || null;
    const descs = Array.isArray(detail?.descs) ? detail.descs : [];
    const curDesc = curLv > 0 && descs[curLv - 1] ? descs[curLv - 1] : "";
    const nextDesc = curLv < node.maxLv && descs[curLv] ? descs[curLv] : "";

    if (curDesc) {
      const p = document.createElement("div");
      p.className = "pq-sk-desc-row";
      const tag = document.createElement("span");
      tag.className = "pq-sk-desc-tag";
      tag.textContent = `目前 Lv${curLv}`;
      p.append(tag, document.createTextNode(curDesc));
      container.append(p);
    }
    if (nextDesc) {
      const p = document.createElement("div");
      p.className = "pq-sk-desc-row";
      const tag = document.createElement("span");
      tag.className = "pq-sk-desc-tag is-next";
      tag.textContent = `下一級 Lv${curLv + 1}`;
      p.append(tag, document.createTextNode(nextDesc));
      container.append(p);
    }
    if (!curDesc && !nextDesc) {
      const p = document.createElement("div");
      p.className = "pq-sk-desc-empty";
      p.textContent = "（無詳細技能說明）";
      container.append(p);
    }
    if (state?.reason && (state.kind === "locked" || state.kind === "disabled" || state.kind === "pending")) {
      const warn = document.createElement("div");
      warn.className = "pq-sk-desc-warn";
      warn.textContent = state.reason;
      container.append(warn);
    }
    if (node.prereqs.length > 0) {
      const line = document.createElement("div");
      line.className = "pq-sk-desc-rel";
      line.textContent = "前置：" + node.prereqs.map((p) => {
        const lv = levels[p.id] || 0;
        return `${p.name} Lv${lv}/${p.needLv}`;
      }).join("、");
      container.append(line);
    }
    if (node.unlocks.length > 0) {
      const line = document.createElement("div");
      line.className = "pq-sk-desc-rel is-unlock";
      line.textContent = "後續：" + node.unlocks.map((u) => {
        const tag = u.tierIndex !== node.tierIndex ? `[${u.tierJobName}]` : "";
        return `${tag}${u.name}(需Lv${u.needLv})`;
      }).join("、");
      container.append(line);
    }
    if (compactHint) {
      const foot = document.createElement("div");
      foot.className = "pq-sk-tooltip-foot";
      foot.textContent = "點擊卡片固定說明 · 點 ＋／滿 會自動補前置";
      container.append(foot);
    }
  }

  function showTooltipForCard(cardEl, node, curLv, state, levels) {
    if (!cardEl || !node || pinnedSkillIds.has(node.id)) {
      hideTooltip();
      return;
    }
    hoveredSkillId = node.id;
    const tip = ensureTooltipEl();
    tip.replaceChildren();

    const head = document.createElement("div");
    head.className = "pq-sk-tooltip-head";
    const headLeft = document.createElement("span");
    headLeft.className = "pq-sk-tooltip-title-wrap";
    const iconSrc = skillIconUrls.get(node.id);
    if (iconSrc) {
      const img = document.createElement("img");
      img.className = "pq-sk-icon";
      img.src = iconSrc;
      img.alt = "";
      img.width = 22;
      img.height = 22;
      headLeft.append(img);
    }
    const title = document.createElement("strong");
    title.textContent = node.name;
    headLeft.append(title);
    const lvTag = document.createElement("span");
    lvTag.className = "pq-sk-tooltip-lv";
    lvTag.textContent = `Lv ${curLv} / ${node.maxLv}`;
    head.append(headLeft, lvTag);
    tip.append(head);

    const body = document.createElement("div");
    body.className = "pq-sk-tooltip-body";
    renderDetailBody(body, node, curLv, state, levels, { compactHint: true });
    tip.append(body);

    tip.hidden = false;
    const rect = cardEl.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    const margin = 10;
    let left = rect.right + margin;
    if (left + tipRect.width > window.innerWidth - 8) {
      left = rect.left - tipRect.width - margin;
    }
    if (left < 8) {
      left = Math.max(8, Math.min(rect.left, window.innerWidth - tipRect.width - 8));
    }
    let top = rect.top;
    if (left < rect.right && left + tipRect.width > rect.left) {
      top = rect.bottom + 6;
    }
    if (top + tipRect.height > window.innerHeight - 8) {
      top = Math.max(8, window.innerHeight - tipRect.height - 8);
    }
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  }

  function ensureToolbar(panel, eff, nextBranches = [], displayGraph = null) {
    const { remainingPoints, spentPoints, isPreviewSim, jobChangeAdvice } = eff;
    let bar = panel.section.querySelector(':scope > .pq-sk-toolbar[data-pq-sk="toolbar"]');
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "pq-sk-toolbar";
      bar.dataset.pqSk = "toolbar";

      const modeBtn = document.createElement("button");
      modeBtn.type = "button";
      modeBtn.className = "xp-btn small pq-sk-mode-btn";
      modeBtn.addEventListener("click", () => {
        setViewMode(viewMode === "columns" ? "native" : "columns");
        void enhanceVisiblePanel();
      });

      const noviceToggle = document.createElement("label");
      noviceToggle.className = "pq-sk-novice-toggle";
      noviceToggle.title = "二轉後預設隱藏初學者欄以騰出空間，勾選可重新顯示初學者技能";
      const noviceCb = document.createElement("input");
      noviceCb.type = "checkbox";
      noviceCb.className = "pq-sk-novice-cb";
      noviceCb.addEventListener("change", () => {
        setShowNoviceCol(noviceCb.checked);
        void enhanceVisiblePanel();
      });
      noviceToggle.append(noviceCb, document.createTextNode("顯示初學"));

      const previewGroup = document.createElement("div");
      previewGroup.className = "pq-sk-preview-group";

      const ptsBadge = document.createElement("span");
      ptsBadge.className = "pq-sk-pts-pill";

      const hint = document.createElement("span");
      hint.className = "pq-sk-hint";

      bar.append(modeBtn, noviceToggle, previewGroup, ptsBadge, hint);
      panel.section.append(bar);
    }

    const modeBtn = bar.querySelector(".pq-sk-mode-btn");
    const nextLabel = viewMode === "columns" ? "並排模式" : "原版分頁";
    if (modeBtn.textContent !== nextLabel) modeBtn.textContent = nextLabel;
    modeBtn.setAttribute("aria-pressed", String(viewMode === "columns"));
    modeBtn.title = viewMode === "columns"
      ? "切換回遊戲原版分頁清單"
      : "切換為多欄並排技能配點";

    const noviceToggle = bar.querySelector(".pq-sk-novice-toggle");
    const noviceCb = bar.querySelector(".pq-sk-novice-cb");
    const canToggleNovice = viewMode === "columns" && hasCollapsibleNoviceTier(displayGraph);
    noviceToggle.hidden = !canToggleNovice;
    if (noviceCb && noviceCb.checked !== showNoviceCol) {
      noviceCb.checked = showNoviceCol;
    }

    const previewGroup = bar.querySelector(".pq-sk-preview-group");
    const showPreviewControls = viewMode === "columns" && Array.isArray(nextBranches) && nextBranches.length > 0;
    previewGroup.hidden = !showPreviewControls;
    const prevSig = JSON.stringify([showPreviewControls, previewTargetJobId, nextBranches.map((b) => [b.id, b.name])]);
    if (previewGroup.dataset.pqSig !== prevSig) {
      previewGroup.dataset.pqSig = prevSig;
      previewGroup.replaceChildren();
      if (showPreviewControls) {
        if (!previewTargetJobId) {
          const openBtn = document.createElement("button");
          openBtn.type = "button";
          openBtn.className = "xp-btn small pq-sk-preview-btn";
          openBtn.textContent = "預覽二轉（轉職試算）";
          openBtn.title = "試算二轉技能與前置需求，幫你判斷幾等二轉才不會少技能點數（不消耗真實點數）";
          openBtn.addEventListener("click", () => {
            previewTargetJobId = nextBranches[0].id;
            simPreviewList = [];
            commitError = "";
            void enhanceVisiblePanel();
          });
          previewGroup.append(openBtn);
        } else {
          for (const br of nextBranches) {
            const bBtn = document.createElement("button");
            bBtn.type = "button";
            bBtn.className = "xp-btn small pq-sk-branch-btn";
            bBtn.textContent = br.name;
            bBtn.setAttribute("aria-pressed", String(previewTargetJobId === br.id));
            bBtn.addEventListener("click", () => {
              if (previewTargetJobId === br.id) return;
              previewTargetJobId = br.id;
              simPreviewList = [];
              void enhanceVisiblePanel();
            });
            previewGroup.append(bBtn);
          }
          const exitBtn = document.createElement("button");
          exitBtn.type = "button";
          exitBtn.className = "xp-btn small pq-sk-preview-exit-btn";
          exitBtn.textContent = "退出預覽";
          exitBtn.addEventListener("click", () => {
            previewTargetJobId = null;
            simPreviewList = [];
            void enhanceVisiblePanel();
          });
          previewGroup.append(exitBtn);
        }
      }
    }

    const ptsBadge = bar.querySelector(".pq-sk-pts-pill");
    ptsBadge.classList.toggle("is-sim", Boolean(isPreviewSim));
    let ptsText = "";
    if (isPreviewSim && jobChangeAdvice) {
      ptsText = jobChangeAdvice.overflow > 0
        ? `二轉模擬 · 超出上限 ${jobChangeAdvice.overflow} 點`
        : `二轉模擬 · 建議 Job ${jobChangeAdvice.recommendedJobLv} 二轉`;
    } else if (remainingPoints != null) {
      ptsText = spentPoints > 0
        ? `剩餘 ${remainingPoints} 點（預覽 -${spentPoints}）`
        : `剩餘 ${remainingPoints} 點`;
    } else if (spentPoints > 0) {
      ptsText = `已預覽 +${spentPoints} 點`;
    }
    ptsBadge.hidden = !ptsText;
    if (ptsBadge.textContent !== ptsText) ptsBadge.textContent = ptsText;

    const hint = bar.querySelector(".pq-sk-hint");
    const nextHint = isPreviewSim
      ? "模擬模式不會消耗點數 · 點選想學的二轉與一轉技能試算轉職等級"
      : viewMode === "columns"
        ? "滑鼠移上亮前置／後續與說明 · 點擊卡片固定說明"
        : "點擊「點滿」可快速預覽點滿";
    if (hint.textContent !== nextHint) hint.textContent = nextHint;
  }

  function renderColumnsBoard(panel, graph, eff) {
    let wrap = panel.section.querySelector(':scope > .pq-sk-board-wrap[data-pq-sk="board"]');
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.className = "pq-sk-board-wrap";
      wrap.dataset.pqSk = "board";
      panel.section.append(wrap);
    }
    wrap.hidden = false;

    const visibleTiers = getVisibleTiers(graph, showNoviceCol);
    const boardSig = JSON.stringify([
      graph.jobId,
      Boolean(eff.isPreviewSim),
      showNoviceCol,
      visibleTiers.map((t) => t.jobId),
      eff.remainingPoints,
      eff.spentPoints,
      eff.jobLv,
      eff.hasPreviewBar,
      eff.draftHasSecondJob,
      eff.firstJobQuota,
      eff.jobChangeAdvice,
      allocating,
      committing,
      commitError,
      skillIconEpoch,
      [...pinnedSkillIds].sort(),
      visibleTiers.map((t) => t.entries.map((e) => [e.id, eff.levels[e.id] || 0, eff.addedBySkill[e.id] || 0])),
    ]);
    if (wrap.dataset.pqSkSig === boardSig && wrap.firstElementChild) {
      return;
    }
    wrap.dataset.pqSkSig = boardSig;

    const board = document.createElement("div");
    board.className = `pq-sk-board pq-sk-cols-${Math.min(Math.max(visibleTiers.length, 1), 4)}`;

    const totalTiers = graph.tiers.length;
    for (const tier of visibleTiers) {
      const col = document.createElement("div");
      col.className = "pq-sk-col";
      col.dataset.pqSkTier = String(tier.tierIndex);

      let spentInTier = 0;
      const cardsFrag = document.createDocumentFragment();

      // Clean flat list order per tier — just like ro.ntome.com!
      for (const entry of tier.entries) {
        const node = graph.nodes.get(entry.id);
        if (!node) continue;
        const curLv = eff.levels[node.id] || 0;
        if (node.questJobLv == null) spentInTier += curLv;
        const added = eff.addedBySkill[node.id] || 0;
        const state = evaluateSkillState(node, eff.levels, eff.remainingPoints, {
          skillDetails: skillDetailsCache,
          jobLv: eff.evalJobLv,
          totalTiers,
        });

        const isMuted = state.kind === "disabled" || state.kind === "pending";
        const isPinned = pinnedSkillIds.has(node.id);
        const prereqPlan = (state.kind === "locked" && state.lockedBy === "prereq" && node.questJobLv == null)
          ? planPrereqSteps(graph, eff.levels, node.id)
          : null;
        const hasPoints = eff.remainingPoints == null || eff.remainingPoints > 0;
        const canAutoPrereq = Boolean(prereqPlan?.ok && prereqPlan.steps.length > 0 && hasPoints);
        const canClickAdd = state.kind === "learnable" || canAutoPrereq;

        const card = document.createElement("div");
        card.className = [
          "pq-sk-card",
          curLv > 0 ? "is-learned" : "",
          state.kind === "maxed" ? "is-maxed" : "",
          isMuted ? "is-muted" : "",
          isPinned ? "is-pinned" : "",
        ].filter(Boolean).join(" ");
        card.dataset.pqSkId = node.id;

        const top = document.createElement("div");
        top.className = "pq-sk-card-top";

        const nameWrap = document.createElement("div");
        nameWrap.className = "pq-sk-card-name";
        const iconUrl = skillIconUrls.get(node.id);
        if (iconUrl) {
          const iconImg = document.createElement("img");
          iconImg.className = "pq-sk-icon";
          iconImg.src = iconUrl;
          iconImg.alt = "";
          iconImg.width = 24;
          iconImg.height = 24;
          iconImg.decoding = "async";
          nameWrap.append(iconImg);
        }
        const nameText = document.createElement("span");
        nameText.className = "pq-sk-name-txt";
        nameText.textContent = node.name;
        nameWrap.append(nameText);

        const weaponLabel = SKILL_WEAPON_LABELS[node.id] || "";
        if (weaponLabel) {
          const wTag = document.createElement("span");
          wTag.className = "pq-sk-tag is-weapon";
          wTag.textContent = weaponLabel;
          wTag.title = `限定武器：${weaponLabel}`;
          nameWrap.append(wTag);
        }

        const tagText = state.kind === "disabled"
          ? "停用"
          : state.kind === "pending"
            ? "未開放"
            : node.questJobLv != null
              ? "任務"
              : "";
        if (tagText) {
          const tag = document.createElement("span");
          tag.className = "pq-sk-tag";
          tag.textContent = tagText;
          nameWrap.append(tag);
        }

        const ctrl = document.createElement("div");
        ctrl.className = "pq-sk-card-ctrl";

        const lvEl = document.createElement("span");
        lvEl.className = `pq-sk-lv${added > 0 ? " is-preview" : state.kind === "maxed" ? " is-max" : curLv > 0 ? " is-has" : ""}`;
        lvEl.textContent = `${curLv}/${node.maxLv}`;
        lvEl.title = added > 0 ? `預覽 +${added}（目前 Lv ${curLv} / ${node.maxLv}）` : `Lv ${curLv} / ${node.maxLv}`;
        ctrl.append(lvEl);

        const minInfo = computeSkillMinTarget(graph, eff.baseSkills, eff.levels, node.id);
        const canUndo = added > 0 && !allocating && !committing;
        const canStepUp = !isMuted && state.kind !== "maxed" && canClickAdd && !allocating && !committing;
        const canMaxOut = canStepUp && node.maxLv > 1 && curLv < node.maxLv;

        // Fixed 4-slot button strip [0/min] [−] [＋] [滿] so buttons NEVER shift position while clicking!
        const clearBtn = document.createElement("button");
        clearBtn.type = "button";
        clearBtn.className = "xp-btn small pq-sk-mini-btn pq-sk-clear-btn";
        clearBtn.textContent = added > 0 ? String(minInfo.nextLv) : String(minInfo.baseLv);
        clearBtn.disabled = !canUndo;
        clearBtn.title = added > 0
          ? (minInfo.nextLv > minInfo.baseLv
            ? `退回前置最低需求 Lv ${minInfo.nextLv}（保留後續技能；再按一次可退回 Lv ${minInfo.baseLv}）`
            : `一鍵退回最低 Lv ${minInfo.baseLv}`)
          : "此技能尚無預覽點數";
        clearBtn.setAttribute("aria-label", `${node.name} 退回最低`);
        clearBtn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          void runClearSkillPreview(node.id);
        });

        const minusBtn = document.createElement("button");
        minusBtn.type = "button";
        minusBtn.className = "xp-btn small pq-sk-mini-btn";
        minusBtn.textContent = "−";
        minusBtn.disabled = !canUndo;
        minusBtn.title = added > 0 ? "取消預覽 1 級" : "此技能尚無預覽點數";
        minusBtn.setAttribute("aria-label", `${node.name} −1`);
        minusBtn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          void runRemoveOne(node.id);
        });

        const plusBtn = document.createElement("button");
        plusBtn.type = "button";
        plusBtn.className = "xp-btn small pq-sk-mini-btn";
        plusBtn.textContent = "＋";
        plusBtn.disabled = !canStepUp;
        plusBtn.title = state.kind === "maxed"
          ? "已達最高等級"
          : canAutoPrereq
            ? `自動補前置（${prereqPlan.totalCost} 點）並點 1 級`
            : state.kind === "learnable"
              ? (state.quest ? "預覽學習任務技能（不耗點數）" : "預覽 +1")
              : (state.reason || "目前無法學習");
        plusBtn.setAttribute("aria-label", `${node.name} +1`);
        plusBtn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          void runSmartAllocate(node.id, "one");
        });

        const maxBtn = document.createElement("button");
        maxBtn.type = "button";
        maxBtn.className = "xp-btn small pq-sk-mini-btn pq-sk-max-btn";
        maxBtn.textContent = "滿";
        maxBtn.disabled = !canMaxOut;
        const needSelf = node.maxLv - curLv;
        maxBtn.title = state.kind === "maxed"
          ? "已達最高等級"
          : node.maxLv <= 1
            ? "最高 1 級，直接點 ＋ 即可"
            : canAutoPrereq
              ? `自動補前置（${prereqPlan.totalCost} 點）並點到滿級 Lv ${node.maxLv}`
              : state.kind === "learnable"
                ? `一鍵預覽點滿至 Lv ${node.maxLv}（需 ${needSelf} 點）`
                : (state.reason || "目前無法學習");
        maxBtn.setAttribute("aria-label", `${node.name} 一鍵點滿`);
        maxBtn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          void runSmartAllocate(node.id, "max");
        });

        ctrl.append(clearBtn, minusBtn, plusBtn, maxBtn);

        top.append(nameWrap, ctrl);
        card.append(top);

        // Inline description ONLY when user clicked card to pin it
        if (isPinned) {
          const drawer = document.createElement("div");
          drawer.className = "pq-sk-card-desc";
          renderDetailBody(drawer, node, curLv, state, eff.levels, { compactHint: false });
          card.append(drawer);
        }

        // Click card body to toggle pinned description
        card.addEventListener("click", (e) => {
          if (e.target.closest("button")) return;
          if (pinnedSkillIds.has(node.id)) pinnedSkillIds.delete(node.id);
          else pinnedSkillIds.add(node.id);
          hideTooltip();
          void enhanceVisiblePanel();
        });

        // Right-click on a previewed card cancels 1 level (ro.ntome.com ergonomics!)
        card.addEventListener("contextmenu", (e) => {
          if (added > 0) {
            e.preventDefault();
            e.stopPropagation();
            void runRemoveOne(node.id);
          }
        });

        // Hover card: highlight prereqs (amber + 需N) & downstream unlocks (blue + 後續) + show tooltip
        card.addEventListener("mouseenter", () => {
          applyChainHighlights(board, graph, node.id);
          showTooltipForCard(card, node, curLv, state, eff.levels);
        });
        card.addEventListener("mouseleave", () => {
          clearChainHighlights(board);
          if (hoveredSkillId === node.id) hideTooltip();
        });

        cardsFrag.append(card);
      }

      const colHead = document.createElement("div");
      colHead.className = "pq-sk-col-head";
      const colTitle = document.createElement("span");
      colTitle.className = "pq-sk-col-title";
      const adv = eff.isPreviewSim ? eff.jobChangeAdvice : null;
      const isSimFirstTier = Boolean(adv && tier.tierIndex === adv.firstTierIndex);
      const isSimSecondTier = Boolean(adv && tier.tierIndex === adv.secondTierIndex);
      colTitle.textContent = isSimSecondTier ? `${tier.shortLabel}（預覽）` : tier.shortLabel;
      const spentBadge = document.createElement("span");
      const isFirstJobWithQuota = Boolean(!eff.isPreviewSim && eff.firstJobQuota && tier.tierIndex === eff.firstJobQuota.firstTierIndex && eff.firstJobQuota.required > 0);
      if (isSimFirstTier && adv) {
        spentBadge.className = `pq-sk-col-spent ${adv.borrowFromSecond > 0 ? "is-quota-short" : "is-sim-badge"}`;
        spentBadge.textContent = `模擬 ${adv.firstSpent}/${adv.firstMaxPts}`;
      } else if (isSimSecondTier && adv) {
        spentBadge.className = `pq-sk-col-spent ${adv.overflow > 0 ? "is-quota-short" : "is-sim-badge"}`;
        spentBadge.textContent = `模擬 ${adv.secondSpent}/${adv.secondPoolCap}`;
      } else if (isFirstJobWithQuota) {
        const q = eff.firstJobQuota;
        spentBadge.className = `pq-sk-col-spent ${q.met ? "is-quota-met" : "is-quota-short"}`;
        spentBadge.textContent = q.met
          ? `已點 ${q.spent}/${q.required} ✓`
          : `已點 ${q.spent}/${q.required}（差 ${q.remaining}）`;
      } else {
        spentBadge.className = "pq-sk-col-spent";
        spentBadge.textContent = `已點 ${spentInTier}`;
      }
      colHead.append(colTitle, spentBadge);

      const colBody = document.createElement("div");
      colBody.className = "pq-sk-col-body";
      colBody.append(cardsFrag);

      col.append(colHead);
      if (isSimFirstTier && adv) {
        const simNote = document.createElement("div");
        simNote.className = `pq-sk-sim-note${adv.alreadyReached ? " is-ready" : adv.borrowFromSecond > 0 ? " is-warn" : ""}`;
        const parts = [`建議至少 Job ${adv.recommendedJobLv} 二轉`];
        if (adv.currentJobLv != null) {
          parts.push(adv.alreadyReached ? `目前 Job ${adv.currentJobLv} 已達標 ✓` : `距目前 Job ${adv.currentJobLv} 差 ${adv.levelsToGo} 級`);
        }
        if (adv.borrowFromSecond > 0) {
          parts.push(`超過 ${adv.firstMaxPts} 點，需借二轉 ${adv.borrowFromSecond} 點`);
        } else if (adv.earlyLossAt40 > 0) {
          parts.push(`若 Job ${adv.minChangeJobLv} 早轉會少 ${adv.earlyLossAt40} 點`);
        } else {
          parts.push(`Job ${adv.minChangeJobLv} 轉職即可不缺點`);
        }
        simNote.textContent = parts.join(" · ");
        col.append(simNote);
      } else if (isFirstJobWithQuota && !eff.firstJobQuota.met) {
        const q = eff.firstJobQuota;
        const notice = document.createElement("div");
        notice.className = "pq-sk-quota-note";
        notice.textContent = `需點滿 ${q.required} 點才能套用二轉技能（尚差 ${q.remaining} 點，可先試點二轉）`;
        col.append(notice);
      }
      col.append(colBody);
      board.append(col);
    }

    const frag = document.createDocumentFragment();
    frag.append(board);

    if (eff.isPreviewSim && eff.jobChangeAdvice) {
      const adv = eff.jobChangeAdvice;
      const draftBar = document.createElement("div");
      draftBar.className = "pq-sk-draft-bar is-sim";
      draftBar.setAttribute("role", "region");
      draftBar.setAttribute("aria-label", "二轉技能與轉職等級試算");

      const msg = document.createElement("span");
      msg.className = "pq-sk-draft-msg";
      if (adv.overflow > 0) {
        msg.classList.add("is-error");
        msg.textContent = `⚠ 總計 ${adv.totalSpent}/${adv.totalMaxPts} 點（超出上限 ${adv.overflow} 點），即使 Job ${adv.firstMaxJobLv} 二轉仍點不完，請刪減技能`;
      } else {
        const statusTail = adv.currentJobLv != null
          ? (adv.alreadyReached ? `（目前 Job ${adv.currentJobLv} 已達標 ✓）` : `（目前 Job ${adv.currentJobLv}，再練 ${adv.levelsToGo} 級）`)
          : "";
        const borrowAlt = adv.secondSpent > 0 && adv.minBuildJobLv < adv.recommendedJobLv
          ? ` · 若願用二轉餘點補一轉，最快 Job ${adv.minBuildJobLv} 可轉`
          : "";
        msg.textContent = `【${adv.secondJobName}試算】一轉 ${adv.firstSpent}/${adv.firstMaxPts} ＋ 二轉 ${adv.secondSpent}/${adv.secondMaxPts} → 建議 Job ${adv.recommendedJobLv} 二轉${statusTail}${borrowAlt}`;
      }

      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "xp-btn small";
      resetBtn.textContent = "重設模擬";
      resetBtn.disabled = simPreviewList.length === 0;
      resetBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        void runResetDraft();
      });

      const exitBtn = document.createElement("button");
      exitBtn.type = "button";
      exitBtn.className = "xp-btn small pq-sk-preview-exit-btn";
      exitBtn.textContent = "退出預覽";
      exitBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        previewTargetJobId = null;
        simPreviewList = [];
        void enhanceVisiblePanel();
      });

      draftBar.append(msg, resetBtn, exitBtn);
      frag.append(draftBar);
    } else if (localPreviewList.length > 0 || commitError) {
      const draftBar = document.createElement("div");
      draftBar.className = "pq-sk-draft-bar";
      draftBar.setAttribute("role", "region");
      draftBar.setAttribute("aria-label", "三欄技能配點預覽");

      const msg = document.createElement("span");
      msg.className = "pq-sk-draft-msg";
      const quotaBlocked = Boolean(eff.draftHasSecondJob && eff.firstJobQuota && !eff.firstJobQuota.met);
      if (commitError) {
        msg.classList.add("is-error");
        msg.textContent = commitError;
      } else if (quotaBlocked) {
        msg.classList.add("is-warn");
        msg.textContent = `預覽共 ${eff.spentPoints} 點 · 一轉尚差 ${eff.firstJobQuota.remaining} 點（${eff.firstJobQuota.spent}/${eff.firstJobQuota.required}），補滿即可按確定`;
      } else {
        msg.textContent = `預覽中（共 ${eff.spentPoints} 點）：按「確定學習」一次套用`;
      }

      const confirmBtn = document.createElement("button");
      confirmBtn.type = "button";
      confirmBtn.className = "xp-btn small pq-sk-confirm-btn";
      confirmBtn.textContent = committing ? "套用中…" : "確定學習";
      confirmBtn.disabled = committing || quotaBlocked || localPreviewList.length === 0;
      confirmBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        void runCommitDraft();
      });

      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "xp-btn small";
      resetBtn.textContent = "重設";
      resetBtn.disabled = committing;
      resetBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        void runResetDraft();
      });

      draftBar.append(msg, confirmBtn, resetBtn);
      frag.append(draftBar);
    }

    wrap.replaceChildren(frag);
  }

  function enhanceNativeListView(panel, graph, rowInfos) {
    for (const info of rowInfos) {
      const node = info.skillId ? graph.nodes.get(info.skillId) : null;
      if (info.skillId) info.li.dataset.pqSkId = info.skillId;
      let btn = info.headerRow?.querySelector(':scope > button[data-pq-sk="action"]');
      const canMax = !info.plusBtn.disabled && info.maxLv > 1 && info.currentLv < info.maxLv;
      if (!canMax) {
        if (btn) btn.remove();
        continue;
      }
      if (!btn && info.headerRow) {
        btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.pqSk = "action";
        btn.className = "xp-btn small h-7 shrink-0 pq-sk-action-btn pq-sk-max-btn";
        btn.textContent = "點滿";
        btn.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          const sid = btn.dataset.pqSkTarget;
          if (sid) void runSmartAllocate(sid, "max");
        });
        info.headerRow.append(btn);
      }
      if (btn) {
        btn.dataset.pqSkTarget = node ? node.id : "";
        btn.disabled = allocating;
      }
    }
  }

  let observer = null;

  function applyEnhanceSync(freshPanel) {
    if (!freshPanel || !skillTreesCache) return false;
    const tabTexts = freshPanel.tablist
      ? [...freshPanel.tablist.querySelectorAll('button[role="tab"]')].map((b) => b.textContent || "")
      : [];
    const headingText = freshPanel.heading.textContent || "";
    const rawLis = [...freshPanel.list.querySelectorAll(":scope > li")];
    const rowSkillNames = rawLis
      .map((li) => extractRowInfo(li)?.skillName || "")
      .filter(Boolean);

    const jobId = resolveJobIdFromDom(skillTreesCache, skillLabelsCache, {
      snapshotJobId: liveSnapshot?.character?.job || "",
      headingText,
      tabTexts,
      rowSkillNames,
    });
    if (!jobId) {
      freshPanel.section.classList.remove("pq-sk-hide-native");
      if (freshPanel.tablist) freshPanel.tablist.classList.remove("pq-sk-hidden-tablist");
      return false;
    }
    if (currentRealJobId && currentRealJobId !== jobId) {
      previewTargetJobId = null;
      simPreviewList = [];
    }
    currentRealJobId = jobId;

    const nextBranches = listNextJobBranches(skillTreesCache, jobId);
    if (previewTargetJobId && !nextBranches.some((b) => b.id === previewTargetJobId)) {
      previewTargetJobId = null;
      simPreviewList = [];
    }

    const realGraph = buildJobSkillGraph(skillTreesCache, skillLabelsCache, jobId);
    if (!realGraph) {
      freshPanel.section.classList.remove("pq-sk-hide-native");
      if (freshPanel.tablist) freshPanel.tablist.classList.remove("pq-sk-hidden-tablist");
      return false;
    }
    const isPreviewSim = viewMode === "columns" && Boolean(previewTargetJobId);
    const displayGraph = isPreviewSim
      ? (buildJobSkillGraph(skillTreesCache, skillLabelsCache, previewTargetJobId) || realGraph)
      : realGraph;
    currentGraph = displayGraph;

    enhancing = true;
    try {
      const rowInfos = collectMappedRows(freshPanel, realGraph);
      harvestIconsFromNativeRows(rowInfos);
      void loadSkillIconsForGraph(displayGraph);
      const eff = computeEffectiveState(displayGraph, rowInfos, { isPreviewSim });

      freshPanel.section.classList.add("pq-sk-panel");
      const isColMode = viewMode === "columns";
      freshPanel.section.classList.toggle("pq-sk-hide-native", isColMode);
      if (freshPanel.tablist) {
        freshPanel.tablist.classList.toggle("pq-sk-hidden-tablist", isColMode);
      }

      ensureToolbar(freshPanel, eff, nextBranches, displayGraph);

      if (isColMode) {
        renderColumnsBoard(freshPanel, displayGraph, eff);
      } else {
        const boardWrap = freshPanel.section.querySelector(':scope > .pq-sk-board-wrap[data-pq-sk="board"]');
        if (boardWrap) boardWrap.hidden = true;
        enhanceNativeListView(freshPanel, realGraph, rowInfos);
      }
      return true;
    } finally {
      if (observer) observer.takeRecords();
      enhancing = false;
    }
  }

  function enhanceVisiblePanel(initialPanel = null) {
    if (enhancing) return;
    const panel = initialPanel || findSkillPanel();
    if (!panel) {
      hideTooltip();
      return;
    }

    if (!liveSnapshot?.character?.skills) void ensureFallbackSnapshot();

    // Fast synchronous path: when catalogs are already warm, swap DOM in the
    // same MutationObserver microtask BEFORE the browser paints the native UI.
    if (skillTreesCache && skillLabelsCache && skillDetailsCache) {
      applyEnhanceSync(panel);
      return;
    }

    // Catalogs still loading on first visit: pre-hide native list in columns mode
    // before paint so old UI never flashes, then restore if catalog load fails.
    const preHide = viewMode === "columns";
    if (preHide) {
      enhancing = true;
      try {
        panel.section.classList.add("pq-sk-panel", "pq-sk-hide-native");
        if (panel.tablist) panel.tablist.classList.add("pq-sk-hidden-tablist");
      } finally {
        if (observer) observer.takeRecords();
        enhancing = false;
      }
    }

    void ensureCatalogs().then((ok) => {
      const freshPanel = findSkillPanel();
      if (!freshPanel) return;
      if (!ok || !skillTreesCache) {
        freshPanel.section.classList.remove("pq-sk-hide-native");
        if (freshPanel.tablist) freshPanel.tablist.classList.remove("pq-sk-hidden-tablist");
        return;
      }
      if (!enhancing && !allocating) applyEnhanceSync(freshPanel);
    });
  }

  function scheduleEnhance(immediate = false) {
    if (enhancing || allocating) return;
    if (immediate) {
      if (scheduleTimer) {
        window.clearTimeout(scheduleTimer);
        scheduleTimer = 0;
      }
      enhanceVisiblePanel();
      return;
    }
    if (scheduleTimer) return;
    scheduleTimer = window.setTimeout(() => {
      scheduleTimer = 0;
      enhanceVisiblePanel();
    }, 16);
  }

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      hideTooltip();
      if (pinnedSkillIds.size > 0) {
        pinnedSkillIds.clear();
        scheduleEnhance(true);
      }
    }
  });
  window.addEventListener("scroll", hideTooltip, true);
  window.addEventListener("resize", hideTooltip);

  // MutationObserver batches React's DOM commits before paint — apply synchronously
  // whenever the skill panel mounts or updates so native rows never flash for a frame.
  observer = new MutationObserver((mutations) => {
    if (enhancing || allocating) return;
    const panel = findSkillPanel();
    if (!panel) return;
    const mounted = viewMode === "columns"
      ? panel.section.querySelector(':scope > .pq-sk-board-wrap[data-pq-sk="board"]')
      : panel.section.querySelector(':scope > .pq-sk-toolbar[data-pq-sk="toolbar"]');
    if (!mounted) {
      enhanceVisiblePanel(panel);
      return;
    }
    for (const m of mutations) {
      const t = m.target;
      if (!t || t.nodeType !== 1) continue;
      if (t.closest?.('[data-pq-sk], #pq-sk-tooltip, #pq-ctx-menu, #pq-ctx-toast')) continue;
      if (m.type === "childList") {
        const nodes = [...m.addedNodes, ...m.removedNodes];
        if (nodes.length > 0 && nodes.every((n) => n.nodeType === 1 && n.hasAttribute?.("data-pq-sk"))) continue;
      }
      // Ignore unrelated page mutations (combat logs, HP bars, chat) outside the skill container!
      if (panel.container && panel.container.contains(t)) {
        enhanceVisiblePanel(panel);
        return;
      }
    }
  });

  observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true,
    characterData: false,
  });

  // Preload skill tree catalogs immediately at page startup so entering 「職業」 is 100% synchronous & zero-flash.
  void ensureCatalogs();
  if (findSkillPanel()) {
    enhanceVisiblePanel();
  }
})(typeof globalThis !== "undefined" ? globalThis : this);


      // [Module 4/4] pet-supply-enhancer.js
(function (root) {
  const M = root.QuickConfigModel;
  const RETRYABLE_CODES = new Set(["BUSY_CATCHING_UP", "SERVER_BUSY", "RATE_LIMITED", "REVISION_CONFLICT"]);
  const PRESETS = [
    { id: "light", label: "輕量", below: 5, qty: 30 },
    { id: "normal", label: "標準", below: 10, qty: 60 },
    { id: "long", label: "長掛", below: 20, qty: 120 },
  ];

  function estimatePetFeedsPerHour(petDef) {
    if (!petDef || !(Number(petDef.fullness) > 0) || !(Number(petDef.hungryDelayMs) > 0)) return null;
    const fullness = Number(petDef.fullness);
    const delayMs = Number(petDef.hungryDelayMs);
    const gain = Number(petDef.hungerIncrease) > 0 ? Number(petDef.hungerIncrease) : 20;
    const feedEveryMin = (gain / fullness) * (delayMs / 60000);
    if (!(feedEveryMin > 0)) return null;
    const perHour = 60 / feedEveryMin;
    return {
      feedEveryMin: Math.round(feedEveryMin * 10) / 10,
      feedsPerHour: Math.round(perHour * 10) / 10,
    };
  }

  function readPetFoodSupplyState(snapshot, foodId) {
    const id = Number(foodId);
    const cfg = snapshot?.config && typeof snapshot.config === "object" ? snapshot.config : {};
    const inv = Array.isArray(snapshot?.inventory) ? snapshot.inventory : [];
    const bagQty = inv
      .filter((st) => st && Number(st.itemId) === id && !st.locked && Number(st.qty) > 0)
      .reduce((sum, st) => sum + Math.floor(Number(st.qty) || 0), 0);

    const restockRule = (Array.isArray(cfg.restock) ? cfg.restock : []).find((r) => r && Number(r.itemId) === id) || null;
    const townBuyRule = (Array.isArray(cfg.townBuy) ? cfg.townBuy : []).find((r) => r && Number(r.itemId) === id) || null;
    const activeRule = townBuyRule || restockRule;

    const conflicts = [];
    if (Array.isArray(cfg.autoSell) && cfg.autoSell.some((v) => Number(v) === id)) conflicts.push("回城賣出");
    if (Array.isArray(cfg.autoDiscard) && cfg.autoDiscard.some((v) => Number(v) === id)) conflicts.push("丟棄清單");
    if (Array.isArray(cfg.autoStorage?.items) && cfg.autoStorage.items.some((v) => Number(v) === id)) conflicts.push("自動存倉");

    return {
      foodId: id,
      bagQty,
      useRestock: Boolean(restockRule),
      useTownBuy: Boolean(townBuyRule),
      below: Number.isFinite(Number(activeRule?.below)) && Number(activeRule?.below) > 0 ? Math.floor(Number(activeRule.below)) : 10,
      qty: Number.isFinite(Number(activeRule?.qty)) && Number(activeRule?.qty) > 0 ? Math.floor(Number(activeRule.qty)) : 60,
      conflicts,
    };
  }

  function buildPetFoodSupplyPlan(model, snapshot, foodId, {
    useRestock = false,
    useTownBuy = false,
    below = 10,
    qty = 60,
    shopBuyable = true,
  } = {}) {
    const id = Number(foodId);
    if (!model || !snapshot || typeof snapshot !== "object" || !snapshot.config || !Number.isInteger(id) || id <= 0) {
      return { ok: false, changed: false, commands: [], syncedProfiles: [], cleanedConflicts: [], note: "缺少角色設定或無效飼料 ID" };
    }
    const wantRestock = Boolean(useRestock);
    const wantTownBuy = Boolean(useTownBuy) && Boolean(shopBuyable);
    const cleanBelow = Math.max(1, Math.min(9999, Math.floor(Number(below) || 0)));
    const cleanQty = Math.max(1, Math.min(9999, Math.floor(Number(qty) || 0)));

    if ((wantRestock || wantTownBuy) && cleanQty < cleanBelow) {
      return {
        ok: false,
        changed: false,
        commands: [],
        syncedProfiles: [],
        cleanedConflicts: [],
        note: "補貨目標數量不可小於觸發門檻",
      };
    }

    const baseConfig = model.ensureDraftShape(snapshot.config);
    const draft = model.clone(baseConfig);

    // Preserve any existing condition on the rule if present
    const prevRestock = (draft.restock || []).find((r) => r && Number(r.itemId) === id);
    const prevTownBuy = (draft.townBuy || []).find((r) => r && Number(r.itemId) === id);
    const existingCond = prevTownBuy?.cond || prevRestock?.cond || null;
    const extra = existingCond ? { cond: existingCond } : null;

    if (wantRestock) {
      draft.restock = model.upsertRestockRule(draft.restock, id, cleanBelow, cleanQty, extra);
    } else {
      draft.restock = model.removeRestockRule(draft.restock, id);
    }

    if (wantTownBuy) {
      draft.townBuy = model.upsertRestockRule(draft.townBuy, id, cleanBelow, cleanQty, extra);
    } else {
      draft.townBuy = model.removeRestockRule(draft.townBuy, id);
    }

    const cleanedConflicts = [];
    if (wantRestock || wantTownBuy) {
      if (Array.isArray(draft.autoSell) && draft.autoSell.some((v) => Number(v) === id)) {
        draft.autoSell = draft.autoSell.filter((v) => Number(v) !== id);
        cleanedConflicts.push("回城賣出");
      }
      if (Array.isArray(draft.autoDiscard) && draft.autoDiscard.some((v) => Number(v) === id)) {
        draft.autoDiscard = draft.autoDiscard.filter((v) => Number(v) !== id);
        cleanedConflicts.push("丟棄清單");
      }
      if (Array.isArray(draft.autoStorage?.items) && draft.autoStorage.items.some((v) => Number(v) === id)) {
        draft.autoStorage.items = draft.autoStorage.items.filter((v) => Number(v) !== id);
        cleanedConflicts.push("自動存倉");
      }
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

  function resolvePetTargetsFromSnapshot(snapshot, petCatalog) {
    if (!petCatalog || typeof petCatalog !== "object") return [];
    const out = [];
    const seenMob = new Set();
    if (snapshot?.pet && snapshot.pet.mob != null) {
      const def = petCatalog[String(snapshot.pet.mob)];
      if (def) {
        seenMob.add(def.mob);
        out.push({ ...def, active: true, petName: snapshot.pet.name || def.name });
      }
    }
    const byEgg = new Map();
    for (const def of Object.values(petCatalog)) {
      if (def && def.egg > 0) byEgg.set(def.egg, def);
    }
    for (const st of Array.isArray(snapshot?.inventory) ? snapshot.inventory : []) {
      if (!st || !st.itemId || !(Number(st.qty) > 0)) continue;
      const def = byEgg.get(Number(st.itemId));
      if (def && !seenMob.has(def.mob)) {
        seenMob.add(def.mob);
        out.push({ ...def, active: false, petName: st.pet?.name || def.name });
      }
    }
    return out;
  }

  const exported = {
    PRESETS,
    estimatePetFeedsPerHour,
    readPetFoodSupplyState,
    buildPetFoodSupplyPlan,
    resolvePetTargetsFromSnapshot,
  };

  root.PQPetSupplyEnhancer = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }

  if (typeof document === "undefined" || typeof window === "undefined" || !root.chrome?.runtime?.getURL) {
    return;
  }
  if (!/^https:\/\/playpq\.com$/i.test(window.location.origin)) {
    return;
  }

  let petCatalogCache = null;
  let catalogLoading = null;
  let catalogForceTried = false;
  let liveSnapshot = null;
  let liveCharId = null;
  const charIdByName = new Map();
  let snapshotFetchInflight = null;
  let enhancing = false;
  let saving = false;
  let scheduleTimer = 0;
  let selectedMobId = null;
  let formDraft = null; // { key, useRestock, useTownBuy, below, qty, dirty }
  let statusNotice = null; // { tone: "ok" | "error" | "busy", text }
  const itemIconUrls = new Map();
  const itemIconChecked = new Set();
  let itemIconLoading = false;
  let itemIconEpoch = 0;

  async function ensureCatalog() {
    if (petCatalogCache && Object.keys(petCatalogCache).length > 0) return true;
    if (catalogLoading) return catalogLoading;
    catalogLoading = (async () => {
      try {
        let res = await chrome.runtime.sendMessage({
          type: "ro-vault:get-catalogs",
          keys: ["petCatalog"],
        });
        let cat = res?.ok && res.catalogs?.petCatalog && typeof res.catalogs.petCatalog === "object"
          ? res.catalogs.petCatalog
          : null;
        if ((!cat || Object.keys(cat).length === 0) && !catalogForceTried) {
          catalogForceTried = true;
          res = await chrome.runtime.sendMessage({
            type: "ro-vault:get-catalogs",
            keys: ["petCatalog"],
            forceRefresh: true,
          });
          cat = res?.ok && res.catalogs?.petCatalog && typeof res.catalogs.petCatalog === "object"
            ? res.catalogs.petCatalog
            : cat;
        }
        if (cat && Object.keys(cat).length > 0) {
          petCatalogCache = cat;
        }
      } catch {}
      return Boolean(petCatalogCache && Object.keys(petCatalogCache).length > 0);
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
    const snap = data?.view?.snapshot || data?.snapshot || null;
    if (!snap?.config) throw new Error("伺服器未回傳完整角色設定");
    liveSnapshot = snap;
    liveCharId = String(charId);
    return snap;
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

  async function loadItemIcons(itemIds) {
    if (itemIconLoading || typeof indexedDB === "undefined") return;
    const missing = [...new Set(itemIds.map(Number).filter((n) => Number.isInteger(n) && n > 0 && !itemIconChecked.has(n)))];
    if (!missing.length) return;
    itemIconLoading = true;
    try {
      if (typeof indexedDB.databases === "function") {
        const dbs = await indexedDB.databases().catch(() => null);
        if (Array.isArray(dbs) && !dbs.some((d) => d && d.name === "norn-resource-pack")) {
          for (const id of missing) itemIconChecked.add(id);
          return;
        }
      }
      const cur = await new Promise((resolve) => {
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
            const getReq = tx.objectStore("packs").get("current");
            tx.oncomplete = () => { db.close(); resolve(getReq.result || null); };
            tx.onerror = () => { db.close(); resolve(null); };
            tx.onabort = () => { db.close(); resolve(null); };
          } catch {
            db.close();
            resolve(null);
          }
        };
      });
      for (const id of missing) itemIconChecked.add(id);
      if (!cur || cur.enabled === false) return;
      const fileMap = cur.files instanceof Map ? cur.files : (cur.data instanceof Map ? cur.data : null);
      if (!fileMap) return;
      let loadedAny = false;
      for (const id of missing) {
        const raw = fileMap.get(`client/item/${id}.png`);
        if (!raw) continue;
        const blob = raw instanceof Blob
          ? raw
          : (raw instanceof Uint8Array || raw instanceof ArrayBuffer || ArrayBuffer.isView(raw))
            ? new Blob([raw], { type: "image/png" })
            : null;
        if (!blob || !blob.size) continue;
        itemIconUrls.set(id, URL.createObjectURL(blob));
        loadedAny = true;
      }
      if (loadedAny) {
        itemIconEpoch += 1;
        scheduleEnhance();
      }
    } catch {
      for (const id of missing) itemIconChecked.add(id);
    } finally {
      itemIconLoading = false;
    }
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
        petCatalogCache = null;
        itemIconChecked.clear();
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
      const prevPetMob = liveSnapshot?.pet?.mob ?? null;
      const nextPetMob = msg.snapshot.pet?.mob ?? null;
      if (msg.snapshot.config && typeof msg.snapshot.config === "object") {
        liveSnapshot = msg.snapshot;
      } else if (liveSnapshot) {
        liveSnapshot = { ...liveSnapshot, ...msg.snapshot };
      } else {
        liveSnapshot = msg.snapshot;
      }
      if (nextId) liveCharId = nextId;
      if (charChanged || prevPetMob !== nextPetMob) {
        formDraft = null;
        selectedMobId = null;
        statusNotice = null;
      }
      if (findPetGrid()) scheduleEnhance();
    }
  });

  try {
    window.postMessage({ source: "ro-vault-ctx-req", type: "sync" }, window.location.origin);
  } catch {}

  function findPetGrid() {
    // Active pet card (NC) has button "餵食" + "回到蛋裡"; unhatched pet page (IC) has "攜帶用孵蛋器" or "寵物蛋" + sibling 說明 (LC)
    const buttons = document.querySelectorAll("button");
    for (const btn of buttons) {
      const txt = btn.textContent.trim();
      if (txt === "回到蛋裡" || txt === "孵化") {
        const group = btn.closest(".xp-group");
        const grid = group?.parentElement;
        if (grid && grid.classList.contains("grid")) {
          return { grid, primaryCard: group };
        }
      }
    }
    // Fallback: unhatched page with no eggs yet — match 說明 card mentioning 攜帶用孵蛋器
    for (const grp of document.querySelectorAll(".xp-group")) {
      const legend = grp.querySelector(":scope > .legend")?.textContent?.trim();
      if (legend === "說明" && grp.textContent.includes("攜帶用孵蛋器") && grp.textContent.includes("親密度")) {
        const grid = grp.parentElement;
        if (grid && grid.classList.contains("grid")) {
          const primaryCard = grid.querySelector(':scope > .xp-group:not([data-pq-pet])');
          return { grid, primaryCard };
        }
      }
    }
    return null;
  }

  async function runSaveSupply(targetDef, override = null) {
    if (saving || !M || !targetDef) return;
    saving = true;
    statusNotice = { tone: "busy", text: "儲存寵物食品補給中…" };
    await enhancePetPage(true);

    try {
      const charId = await resolveActiveCharId();
      if (!charId) throw new Error("無法確認目前角色 ID，請稍後再試");
      const freshSnap = await fetchFreshSnapshot(charId);

      const opts = override || {
        useRestock: Boolean(formDraft?.useRestock),
        useTownBuy: Boolean(formDraft?.useTownBuy),
        below: formDraft?.below ?? 10,
        qty: formDraft?.qty ?? 60,
        shopBuyable: targetDef.shopBuyable,
      };
      const plan = buildPetFoodSupplyPlan(M, freshSnap, targetDef.foodId, opts);
      if (!plan.ok) throw new Error(plan.note || "設定無效");

      if (!plan.changed) {
        formDraft = null;
        statusNotice = { tone: "ok", text: "設定未變更（已是最新狀態）" };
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
      const removed = !opts.useRestock && !opts.useTownBuy;
      const syncNote = plan.syncedProfiles.length ? `（已同步配置 ${plan.syncedProfiles.join("、")}）` : "";
      const cleanNote = plan.cleanedConflicts.length ? `；已自動移出「${plan.cleanedConflicts.join("、")}」` : "";
      statusNotice = {
        tone: "ok",
        text: removed
          ? `✓ 已移除「${targetDef.foodName}」補給設定${syncNote}`
          : `✓ 已儲存「${targetDef.foodName}」補給（<${opts.below} 補至 ${opts.qty}）${syncNote}${cleanNote}`,
      };
    } catch (err) {
      statusNotice = { tone: "error", text: `儲存失敗：${err?.message || String(err)}` };
    } finally {
      saving = false;
      await enhancePetPage(true);
    }
  }

  function renderSupplyCard(gridInfo, targets) {
    const { grid } = gridInfo;
    grid.classList.add("pq-pet-grid");

    let card = grid.querySelector(':scope > .pq-pet-supply-card[data-pq-pet="card"]');
    if (!card) {
      card = document.createElement("div");
      card.className = "xp-group pq-pet-supply-card";
      card.dataset.pqPet = "card";
      grid.append(card);
    }

    const activeTarget = (selectedMobId != null && targets.find((t) => t.mob === selectedMobId))
      || targets[0]
      || null;

    if (!activeTarget) {
      const hasUnknownActivePet = Boolean(liveSnapshot?.pet && liveSnapshot.pet.mob != null);
      const emptySig = JSON.stringify(["empty", Boolean(liveSnapshot?.config), hasUnknownActivePet]);
      if (card.dataset.pqPetSig === emptySig) return;
      card.dataset.pqPetSig = emptySig;
      card.replaceChildren();

      const legend = document.createElement("div");
      legend.className = "legend";
      legend.textContent = "寵物食品補給（快速設定）";
      const body = document.createElement("div");
      body.className = "pq-pet-body";
      const p = document.createElement("p");
      p.className = "pq-pet-muted";
      p.textContent = !liveSnapshot?.config
        ? "讀取角色寵物資料中…"
        : hasUnknownActivePet
          ? "正在同步最新寵物目錄資料，請稍候或重新整理頁面…"
          : "目前沒有攜帶中的寵物或背包內的寵物蛋；孵化寵物後即可在此一鍵設定飼料補給。";
      body.append(p);
      card.append(legend, body);
      return;
    }

    void loadItemIcons([activeTarget.foodId]);
    const state = readPetFoodSupplyState(liveSnapshot, activeTarget.foodId);
    const draftKey = `${liveCharId || ""}:${activeTarget.mob}:${activeTarget.foodId}`;
    if (!formDraft || formDraft.key !== draftKey) {
      const hasAny = state.useRestock || state.useTownBuy;
      formDraft = {
        key: draftKey,
        useRestock: hasAny ? state.useRestock : true,
        useTownBuy: hasAny ? state.useTownBuy : Boolean(activeTarget.shopBuyable),
        below: state.below,
        qty: state.qty,
        dirty: false,
      };
    }

    const sig = JSON.stringify([
      draftKey,
      targets.map((t) => t.mob),
      state,
      formDraft,
      saving,
      statusNotice,
      itemIconEpoch,
    ]);
    if (card.dataset.pqPetSig === sig && card.firstElementChild) return;
    card.dataset.pqPetSig = sig;
    card.replaceChildren();

    const legend = document.createElement("div");
    legend.className = "legend";
    legend.textContent = "寵物食品補給（快速設定）";
    card.append(legend);

    const body = document.createElement("div");
    body.className = "pq-pet-body";

    // Optional selector when multiple eggs/pets exist
    if (targets.length > 1) {
      const picker = document.createElement("div");
      picker.className = "pq-pet-row";
      const lbl = document.createElement("span");
      lbl.className = "pq-pet-lbl";
      lbl.textContent = "目標寵物：";
      const sel = document.createElement("select");
      sel.className = "xp-input pq-pet-select";
      for (const t of targets) {
        const opt = document.createElement("option");
        opt.value = String(t.mob);
        opt.textContent = `${t.petName}${t.active ? "（攜帶中）" : "（背包蛋）"} · ${t.foodName}`;
        if (t.mob === activeTarget.mob) opt.selected = true;
        sel.append(opt);
      }
      sel.addEventListener("change", () => {
        selectedMobId = Number(sel.value);
        formDraft = null;
        statusNotice = null;
        void enhancePetPage(true);
      });
      picker.append(lbl, sel);
      body.append(picker);
    }

    // Food summary header with icon + bag qty + hourly burn rate
    const head = document.createElement("div");
    head.className = "pq-pet-food-head";
    const iconUrl = itemIconUrls.get(activeTarget.foodId);
    if (iconUrl) {
      const img = document.createElement("img");
      img.className = "pq-pet-food-icon";
      img.src = iconUrl;
      img.alt = "";
      img.width = 24;
      img.height = 24;
      head.append(img);
    }
    const foodInfo = document.createElement("div");
    foodInfo.className = "pq-pet-food-info";
    const foodTitle = document.createElement("div");
    foodTitle.className = "pq-pet-food-name";
    foodTitle.textContent = `${activeTarget.foodName} `;
    const idTag = document.createElement("span");
    idTag.className = "pq-pet-id";
    idTag.textContent = `#${activeTarget.foodId}`;
    foodTitle.append(idTag);

    const rate = estimatePetFeedsPerHour(activeTarget);
    const meta = document.createElement("div");
    meta.className = "pq-pet-food-meta";
    const bagSpan = document.createElement("span");
    bagSpan.className = `pq-pet-bag${state.bagQty < 1 ? " is-empty" : ""}`;
    bagSpan.textContent = `背包 ${state.bagQty} 個`;
    meta.append(bagSpan);
    if (rate) {
      const rateSpan = document.createElement("span");
      rateSpan.textContent = `約 ${rate.feedsPerHour} 個／小時`;
      meta.append(rateSpan);
    }
    const statusPill = document.createElement("span");
    const activeSources = [state.useRestock && "倉庫", state.useTownBuy && "商店"].filter(Boolean);
    statusPill.className = `pq-pet-status-pill ${activeSources.length ? "is-on" : "is-off"}`;
    statusPill.textContent = activeSources.length
      ? `目前：${activeSources.join("＋")}（<${state.below}→${state.qty}）`
      : "目前：未設定補給";
    meta.append(statusPill);

    foodInfo.append(foodTitle, meta);
    head.append(foodInfo);
    body.append(head);

    // Quick preset pills
    const presetsRow = document.createElement("div");
    presetsRow.className = "pq-pet-presets";
    const presetLbl = document.createElement("span");
    presetLbl.className = "pq-pet-lbl";
    presetLbl.textContent = "快速套用：";
    presetsRow.append(presetLbl);
    for (const p of PRESETS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "xp-btn small pq-pet-preset-btn";
      btn.textContent = `${p.label} ${p.below}→${p.qty}`;
      btn.disabled = saving;
      if (formDraft.below === p.below && formDraft.qty === p.qty) btn.classList.add("is-active");
      btn.addEventListener("click", () => {
        formDraft = { ...formDraft, below: p.below, qty: p.qty, dirty: true };
        statusNotice = null;
        void enhancePetPage(true);
      });
      presetsRow.append(btn);
    }
    body.append(presetsRow);

    // Source checkboxes (restock + townBuy)
    const checks = document.createElement("div");
    checks.className = "pq-pet-checks";

    const mkCheck = (checked, disabled, labelText, onChange) => {
      const lbl = document.createElement("label");
      lbl.className = `pq-pet-check${disabled ? " is-disabled" : ""}`;
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = checked;
      cb.disabled = disabled || saving;
      cb.addEventListener("change", () => onChange(cb.checked));
      lbl.append(cb, document.createTextNode(labelText));
      return lbl;
    };

    checks.append(
      mkCheck(formDraft.useRestock, false, "倉庫補給（回城先從倉庫領取）", (v) => {
        formDraft = { ...formDraft, useRestock: v, dirty: true };
        statusNotice = null;
        void enhancePetPage(true);
      }),
      mkCheck(
        activeTarget.shopBuyable ? formDraft.useTownBuy : false,
        !activeTarget.shopBuyable,
        activeTarget.shopBuyable
          ? `回城購買（商店不夠自動買${activeTarget.shopPrice != null ? ` · ${activeTarget.shopPrice} Zeny` : ""}）`
          : "回城購買（此飼料商店無販售，請先放入倉庫）",
        (v) => {
          formDraft = { ...formDraft, useTownBuy: v, dirty: true };
          statusNotice = null;
          void enhancePetPage(true);
        }
      )
    );
    body.append(checks);

    // Below / Qty numeric inputs
    const nums = document.createElement("div");
    nums.className = "pq-pet-nums";
    const belowInput = document.createElement("input");
    belowInput.type = "number";
    belowInput.min = "1";
    belowInput.max = "9999";
    belowInput.className = "xp-input pq-pet-num-input";
    belowInput.value = String(formDraft.below);
    belowInput.disabled = saving;
    belowInput.setAttribute("aria-label", "寵物飼料補給觸發數量");
    belowInput.addEventListener("input", () => {
      formDraft = { ...formDraft, below: Number(belowInput.value) || 0, dirty: true };
    });

    const qtyInput = document.createElement("input");
    qtyInput.type = "number";
    qtyInput.min = "1";
    qtyInput.max = "9999";
    qtyInput.className = "xp-input pq-pet-num-input";
    qtyInput.value = String(formDraft.qty);
    qtyInput.disabled = saving;
    qtyInput.setAttribute("aria-label", "寵物飼料補貨目標數量");
    qtyInput.addEventListener("input", () => {
      formDraft = { ...formDraft, qty: Number(qtyInput.value) || 0, dirty: true };
    });

    nums.append(
      document.createTextNode("背包低於 "),
      belowInput,
      document.createTextNode(" 個時，補到 "),
      qtyInput,
      document.createTextNode(" 個")
    );
    body.append(nums);

    if (state.conflicts.length > 0 && (formDraft.useRestock || formDraft.useTownBuy)) {
      const warn = document.createElement("div");
      warn.className = "pq-pet-warn";
      warn.textContent = `⚠ 此飼料目前在「${state.conflicts.join("、")}」清單中，按儲存將自動移出以免衝突。`;
      body.append(warn);
    }

    // Action buttons
    const actions = document.createElement("div");
    actions.className = "pq-pet-actions";

    const saveBtn = document.createElement("button");
    saveBtn.type = "button";
    saveBtn.className = "xp-btn small pq-pet-save-btn";
    saveBtn.disabled = saving;
    saveBtn.textContent = saving ? "儲存中…" : "儲存補給設定";
    saveBtn.addEventListener("click", () => {
      void runSaveSupply(activeTarget);
    });
    actions.append(saveBtn);

    if (state.useRestock || state.useTownBuy) {
      const rmBtn = document.createElement("button");
      rmBtn.type = "button";
      rmBtn.className = "xp-btn small pq-pet-remove-btn";
      rmBtn.disabled = saving;
      rmBtn.textContent = "關閉此飼料補給";
      rmBtn.addEventListener("click", () => {
        void runSaveSupply(activeTarget, {
          useRestock: false,
          useTownBuy: false,
          below: formDraft.below,
          qty: formDraft.qty,
          shopBuyable: activeTarget.shopBuyable,
        });
      });
      actions.append(rmBtn);
    }
    body.append(actions);

    if (statusNotice?.text) {
      const msg = document.createElement("div");
      msg.className = `pq-pet-notice is-${statusNotice.tone || "ok"}`;
      msg.textContent = statusNotice.text;
      body.append(msg);
    }

    card.append(body);
  }

  let observer = null;

  async function enhancePetPage(force = false) {
    if (enhancing) return;
    const gridInfo = findPetGrid();
    if (!gridInfo) return;

    const ok = await ensureCatalog();
    if (!ok || !petCatalogCache) return;
    if (!liveSnapshot?.config || !liveCharId) void ensureFallbackSnapshot();

    const freshGrid = findPetGrid();
    if (!freshGrid) return;

    enhancing = true;
    try {
      const targets = resolvePetTargetsFromSnapshot(liveSnapshot, petCatalogCache);
      // Do not clobber user's unsaved form edits on background snapshot ticks unless forced
      if (!force && formDraft?.dirty) {
        const card = freshGrid.grid.querySelector(':scope > .pq-pet-supply-card[data-pq-pet="card"]');
        if (card) return;
      }
      renderSupplyCard(freshGrid, targets);
    } finally {
      if (observer) observer.takeRecords();
      enhancing = false;
    }
  }

  function scheduleEnhance() {
    if (enhancing || saving) return;
    if (scheduleTimer) return;
    scheduleTimer = window.setTimeout(() => {
      scheduleTimer = 0;
      void enhancePetPage(false);
    }, 40);
  }

  observer = new MutationObserver((mutations) => {
    if (enhancing || saving) return;
    const gridInfo = findPetGrid();
    if (!gridInfo) return;
    const existing = gridInfo.grid.querySelector(':scope > .pq-pet-supply-card[data-pq-pet="card"]');
    if (!existing) {
      scheduleEnhance();
      return;
    }
    for (const m of mutations) {
      const t = m.target;
      if (!t || t.nodeType !== 1) continue;
      if (t.closest?.('[data-pq-pet], [data-pq-sk], #pq-ctx-menu, #pq-ctx-toast')) continue;
      if (m.type === "childList") {
        const nodes = [...m.addedNodes, ...m.removedNodes];
        if (nodes.length > 0 && nodes.every((n) => n.nodeType === 1 && n.hasAttribute?.("data-pq-pet"))) continue;
      }
      if (gridInfo.grid.contains(t)) {
        scheduleEnhance();
        return;
      }
    }
  });

  observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true,
    characterData: false,
  });

  if (findPetGrid()) {
    scheduleEnhance();
  }
})(typeof globalThis !== "undefined" ? globalThis : this);

    })(sandboxRoot, undefined, chromeShim);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootEnhancers, { once: true });
  } else {
    bootEnhancers();
  }
})();
