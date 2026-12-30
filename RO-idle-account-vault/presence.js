(() => {
  if (globalThis.__roVaultIdentityWatcher) return;
  globalThis.__roVaultIdentityWatcher = true;

  const TRACKED_PATH_RE = /^(?:client\/(?:item|monster|skill|map)\/|client\/backdrop\/map\/|avatar\/manifest\.json)/;

  async function readLocalResourcePackIndex(watchManifest = {}) {
    try {
      if (typeof indexedDB === "undefined") return { packSig: "none", paths: [] };
      if (typeof indexedDB.databases === "function") {
        const dbs = await indexedDB.databases().catch(() => null);
        if (Array.isArray(dbs) && !dbs.some(d => d && d.name === "norn-resource-pack")) {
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
              for (let i = 0; i < keys.length; i++) map.set(String(keys[i]), vals[i]);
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

      const watchKeys = [...records.keys()].filter(k => k.startsWith("watch:")).sort();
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

  async function rawEntryToDataUrl(raw) {
    try {
      let bytes = null;
      let mime = "image/png";
      if (raw instanceof Blob) {
        if (raw.type) mime = raw.type;
        bytes = new Uint8Array(await raw.arrayBuffer());
      } else if (raw instanceof Uint8Array) {
        bytes = raw;
      } else if (raw instanceof ArrayBuffer) {
        bytes = new Uint8Array(raw);
      } else if (ArrayBuffer.isView(raw)) {
        bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
      } else if (raw && typeof raw === "object") {
        if (raw.blob instanceof Blob) {
          if (raw.blob.type) mime = raw.blob.type;
          bytes = new Uint8Array(await raw.blob.arrayBuffer());
        } else if (raw.bytes) {
          if (raw.type) mime = raw.type;
          if (raw.bytes instanceof Uint8Array) bytes = raw.bytes;
          else if (raw.bytes instanceof ArrayBuffer) bytes = new Uint8Array(raw.bytes);
          else if (ArrayBuffer.isView(raw.bytes)) bytes = new Uint8Array(raw.bytes.buffer, raw.bytes.byteOffset, raw.bytes.byteLength);
        }
      }
      if (!bytes || !bytes.length) return "";
      let binary = "";
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
      }
      return `data:${mime};base64,` + btoa(binary);
    } catch {
      return "";
    }
  }

  async function readLocalItemIcons(itemIds = []) {
    const cleanIds = [...new Set(
      (Array.isArray(itemIds) ? itemIds : [])
        .map(v => Number(v))
        .filter(n => Number.isInteger(n) && n > 0),
    )].slice(0, 200);
    if (!cleanIds.length || typeof indexedDB === "undefined") return {};
    try {
      if (typeof indexedDB.databases === "function") {
        const dbs = await indexedDB.databases().catch(() => null);
        if (Array.isArray(dbs) && !dbs.some(d => d && d.name === "norn-resource-pack")) {
          return {};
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
      if (!cur || cur.enabled === false) return {};
      const fileMap = cur.files instanceof Map ? cur.files : (cur.data instanceof Map ? cur.data : null);
      if (!fileMap) return {};
      const icons = {};
      for (const id of cleanIds) {
        const raw = fileMap.get(`client/item/${id}.png`);
        if (!raw) continue;
        const url = await rawEntryToDataUrl(raw);
        if (url) icons[String(id)] = url;
      }
      return icons;
    } catch {
      return {};
    }
  }

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message?.type === "ro-vault:read-resource-pack") {
      readLocalResourcePackIndex(message.watchManifest)
        .then(result => reply({ ok: true, ...result }))
        .catch(() => reply({ ok: false, packSig: "none", paths: [] }));
      return true;
    }
    if (message?.type === "ro-vault:read-item-icons") {
      readLocalItemIcons(message.itemIds)
        .then(icons => reply({ ok: true, icons }))
        .catch(() => reply({ ok: false, icons: {} }));
      return true;
    }
  });

  // Notify background after page boot so any newly imported/removed resource pack syncs immediately
  setTimeout(() => {
    try {
      chrome.runtime.sendMessage({ type: "ro-vault:request-pack-sync" }).catch(() => {});
    } catch {}
  }, 1500);

  let last = "";
  const timer = setInterval(() => {
    const caption = document.querySelector(".xp-title .caption");
    const signature = JSON.stringify([location.href, caption ? caption.textContent.trim() : "", Boolean(document.querySelector('input[type="password"]'))]);
    if (signature === last) return;
    last = signature;
    try {
      chrome.runtime.sendMessage({ type: "ro-vault:identity-changed" }).catch(() => {});
    } catch (error) { clearInterval(timer); }
  }, 1000);
})();
