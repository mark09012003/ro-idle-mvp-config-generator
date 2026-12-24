
(() => {
  if (window.__roVaultLogStreamActive) return;
  window.__roVaultLogStreamActive = true;
  let characterId = "";
  let latestSnapshotMsg = null;
  let latestGuardMsg = null;
  let latestCharsMsg = null;
  let lastSseSnapAt = 0;
  let hiddenReleaseTimer = 0;
  const SSE_SNAP_THROTTLE_MS = 2000;
  function forward(message) {
    if (message.type === "snapshot") latestSnapshotMsg = message;
    else if (message.type === "guard") latestGuardMsg = message;
    else if (message.type === "characters") latestCharsMsg = message;
    window.postMessage({source: "ro-vault-log-stream", ...message}, location.origin);
  }
  document.addEventListener("visibilitychange", () => {
    clearTimeout(hiddenReleaseTimer);
    if (document.hidden) {
      hiddenReleaseTimer = setTimeout(() => {
        if (document.hidden) {
          latestSnapshotMsg = null;
          latestCharsMsg = null;
        }
      }, 60000);
    }
  });
  window.addEventListener("message", event => {
    if (event.source !== window || event.origin !== location.origin) return;
    if (event.data?.source !== "ro-vault-ctx-req" || event.data?.type !== "sync") return;
    if (latestCharsMsg) window.postMessage({source: "ro-vault-log-stream", ...latestCharsMsg}, location.origin);
    if (latestGuardMsg) window.postMessage({source: "ro-vault-log-stream", ...latestGuardMsg}, location.origin);
    if (latestSnapshotMsg) window.postMessage({source: "ro-vault-log-stream", ...latestSnapshotMsg}, location.origin);
  });
  function eventReply(id, data, transport, lastEventId = "") {
    if (typeof data !== "string" || data.length > 2000000) return;
    characterId = id;
    forward({type: "events", characterId: id, data, transport, lastEventId});
  }
  const NativeEventSource = window.EventSource;
  window.EventSource = new Proxy(NativeEventSource, {
    construct(target, args, newTarget) {
      const stream = Reflect.construct(target, args, newTarget);
      try {
        const url = new URL(String(args[0]), location.href);
        const match = url.pathname.match(/^\/api\/characters\/([^/]+)\/stream$/);
        if (url.origin === location.origin && match) {
          characterId = match[1];
          stream.addEventListener("events", event => eventReply(match[1], event.data || "", "SSE", event.lastEventId || ""));
          stream.addEventListener("snapshot", event => {
            try {
              if (document.hidden) return;
              const now = Date.now();
              if (now - lastSseSnapAt < SSE_SNAP_THROTTLE_MS) return;
              lastSseSnapAt = now;
              if (typeof event.data === "string" && event.data.length <= 2000000) {
                const parsed = JSON.parse(event.data);
                const snap = parsed && typeof parsed === "object" ? (parsed.snapshot || parsed) : null;
                if (snap && typeof snap === "object") {
                  forward({type: "snapshot", characterId: match[1], snapshot: snap});
                }
              }
            } catch (error) {}
          });
        }
      } catch (error) {}
      return stream;
    }
  });

  const nativeFetch = window.fetch;
  window.fetch = new Proxy(nativeFetch, {
    apply(target, thisArg, args) {
      const result = Reflect.apply(target, thisArg, args);
      try {
        const url = new URL(typeof args[0] === "string" || args[0] instanceof URL ? String(args[0]) : args[0].url, location.href);
        const match = url.pathname.match(/^\/api\/characters\/([^/]+)\/events$/);
        if (url.origin === location.origin && match) {
          characterId = match[1];
          result.then(response => {
            if (!response.ok) return;
            return response.clone().json().then(payload => {
              const events = Array.isArray(payload) ? payload : payload.events;
              if (Array.isArray(events)) eventReply(match[1], JSON.stringify(events), "fetch");
            });
          }).catch(() => {});
        } else if (url.origin === location.origin) {
          const snapMatch = url.pathname.match(/^\/api\/characters\/([^/]+)(?:\/commands)?$/);
          if (snapMatch) {
            characterId = snapMatch[1];
            result.then(response => {
              if (!response.ok) return;
              return response.clone().json().then(payload => {
                if (payload?.snapshot && typeof payload.snapshot === "object") {
                  forward({type: "snapshot", characterId: snapMatch[1], snapshot: payload.snapshot});
                }
              });
            }).catch(() => {});
          } else if (url.pathname === "/api/account/item-guard") {
            let favorite = null;
            if (args[1]?.method?.toUpperCase() === "POST" && typeof args[1].body === "string") {
              const body = JSON.parse(args[1].body);
              if (body?.op === "fav" && body.ids?.length === 1 && typeof body.on === "boolean") {
                favorite = { op: "fav", itemId: Number(body.ids[0]), on: body.on };
              }
            }
            result.then(async response => {
              const payload = response.ok ? await response.clone().json() : null;
              const guard = payload?.guard && typeof payload.guard === "object" ? payload.guard : null;
              if (guard) forward({type: "guard", guard});
              if (favorite) forward({type: "guard-write", ...favorite, guard});
            }).catch(() => {
              if (favorite) forward({type: "guard-write", ...favorite, guard: null});
            });
          } else if (url.pathname === "/api/characters") {
            result.then(response => {
              if (!response.ok) return;
              return response.clone().json().then(payload => {
                if (Array.isArray(payload?.characters)) {
                  forward({type: "characters", characters: payload.characters});
                }
              });
            }).catch(() => {});
          }
        }
      } catch (error) {}
      return result;
    }
  });

  // Observe the game's rendered battle lines, preserving its own text and categories.
  const seen = new WeakMap();
  function capture(node) {
    if (!(node instanceof Element)) return;
    const lines = node.matches(".log-line") ? [node] : node.querySelectorAll(".log-line");
    for (const line of lines) {
      const container = line.closest('.log-window[role="log"]');
      if (!container || container.hasAttribute("aria-label")) continue;
      const text = line.textContent.trim();
      if (!text || seen.get(line) === text) continue;
      seen.set(line, text);
      let gameLog;
      const fiberKey = Object.keys(line).find(key => key.startsWith("__reactFiber"));
      let fiber = fiberKey ? line[fiberKey] : null;
      for (let depth = 0; fiber && depth < 8; depth++, fiber = fiber.return) {
        const candidate = fiber.memoizedProps?.l;
        if (candidate && typeof candidate.text === "string" && text.includes(candidate.text)) {
          gameLog = candidate;
          break;
        }
      }
      forward({
        type: "display",
        characterId,
        text,
        lineId: gameLog?.id ?? crypto.randomUUID(),
        seq: Number.isFinite(gameLog?.id) ? Math.floor(gameLog.id / 8) : null,
        category: gameLog?.cat,
        tone: gameLog?.tone,
        wallMs: gameLog?.wall
      });
    }
  }
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === "characterData") {
        const line = record.target.parentElement?.closest?.(".log-line");
        if (line) capture(line);
      } else {
        const targetEl = record.target instanceof Element ? record.target : null;
        if (targetEl && targetEl.closest('.log-window[role="log"]')) {
          const nearLine = targetEl.closest(".log-line");
          if (nearLine) capture(nearLine);
          for (const node of record.addedNodes) {
            if (node instanceof Element) capture(node);
          }
        } else {
          for (const node of record.addedNodes) {
            if (node instanceof Element && (node.matches('.log-window[role="log"], .log-line') || node.querySelector?.('.log-window[role="log"]'))) {
              capture(node);
            }
          }
        }
      }
    }
  }).observe(document, {subtree: true, childList: true, characterData: true});
  if (document.documentElement) capture(document.documentElement);
})();
