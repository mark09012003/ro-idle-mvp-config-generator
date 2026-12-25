// Pure helpers for Tools item grouping, card/refine badges, and owner-only tab gating.

export const OWNER_EMAIL_SHA256 = "155b9869bead2344e0d3ab1784613934748b675bf3ed4815747911b008d89b56";

export async function sha256Hex(text) {
  const normalized = String(text ?? "").trim().toLowerCase();
  if (!normalized || !globalThis.crypto?.subtle?.digest) return "";
  const bytes = new TextEncoder().encode(normalized);
  const hashBuf = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(hashBuf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

export async function isOwnerEmail(email) {
  const clean = String(email ?? "").trim().toLowerCase();
  if (!clean) return false;
  const digest = await sha256Hex(clean);
  return digest === OWNER_EMAIL_SHA256;
}

export function getSocketedCardIds(item) {
  if (!Array.isArray(item?.cards)) return [];
  return item.cards
    .map(c => Number(c))
    .filter(id => Number.isInteger(id) && id > 0);
}

export function hasSocketedCards(item) {
  return getSocketedCardIds(item).length > 0;
}

export function isRefinedEquip(item) {
  return Number.isFinite(Number(item?.refine)) && Number(item.refine) > 0;
}

export function resolveCardLabels(item, namesMap = {}) {
  const ids = getSocketedCardIds(item);
  if (!ids.length) return [];
  const counts = new Map();
  for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  const labels = [];
  for (const [id, qty] of counts) {
    const raw = namesMap?.[id] ?? namesMap?.[String(id)] ?? `#${id}`;
    labels.push(qty > 1 ? `${raw}×${qty}` : String(raw));
  }
  return labels;
}

export function groupItemsByName(entries, {
  getName,
  getItemId,
  getRefine = () => 0,
  getHasCards = () => false,
  getSourceRank = () => 0,
  getSecondaryId = () => 0,
} = {}) {
  const map = new Map();
  for (const entry of entries ?? []) {
    const rawName = String(getName ? getName(entry) : "").trim() || `#${getItemId ? getItemId(entry) : 0}`;
    const key = rawName.normalize("NFKC").toLowerCase();
    let group = map.get(key);
    if (!group) {
      group = {
        key,
        name: rawName,
        itemId: getItemId ? Number(getItemId(entry)) || 0 : 0,
        items: [],
      };
      map.set(key, group);
    }
    group.items.push(entry);
  }
  const groups = [...map.values()];
  for (const group of groups) {
    group.items.sort((a, b) => {
      const ca = getHasCards(a) ? 1 : 0;
      const cb = getHasCards(b) ? 1 : 0;
      if (ca !== cb) return ca - cb;
      const ra = Number(getRefine(a)) || 0;
      const rb = Number(getRefine(b)) || 0;
      if (ra !== rb) return ra - rb;
      const sa = Number(getSourceRank(a)) || 0;
      const sb = Number(getSourceRank(b)) || 0;
      if (sa !== sb) return sa - sb;
      const ia = Number(getItemId ? getItemId(a) : 0) || 0;
      const ib = Number(getItemId ? getItemId(b) : 0) || 0;
      if (ia !== ib) return ia - ib;
      return (Number(getSecondaryId(a)) || 0) - (Number(getSecondaryId(b)) || 0);
    });
  }
  groups.sort((a, b) => a.name.localeCompare(b.name, "zh-Hant") || (a.itemId - b.itemId));
  return groups;
}
