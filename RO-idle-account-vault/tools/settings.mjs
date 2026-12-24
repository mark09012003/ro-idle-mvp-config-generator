export const storageKeys = {
  theme: "ui-theme-v1",
  keepAwake: "ui-keep-awake-v1",
  activeTab: "active-tool-tab-v1",
  refineUi: "refine-ui-prefs-v1",
  refineSupply: "refine-supply-options-v1",
  marketAutoStore: "market-auto-store-v1",
  marketStoreAfter: "market-store-after-v1",
  marketLastQuery: "market-last-query-v1",
  marketPresets: "market-presets-v1",
  mailPrefs: "mail-prefs-v1",
  blackjackPrefs: "blackjack-prefs-v1",
  handoffOptions: "handoff-options-v1",
};

const validThemes = new Set(["", "light", "dark"]);
const validTabs = new Set(["tab-refine", "tab-market", "tab-mail", "tab-blackjack", "tab-growth", "tab-handoff"]);
const validLocations = new Set(["", "bag", "worn", "storage"]);
const validHoles = new Set(["any", "non-equip", "0", "1", "2", "3", "4"]);

export const defaultHandoffOptions = {
  clearNew: true,
  autoArrows: true,
  arrowQty: 100,
  autoZeny: true,
  targetZeny: 15000000,
};

export function sanitizeHandoffOptions(raw) {
  const arrowQty = Number(raw?.arrowQty);
  const targetZeny = Number(raw?.targetZeny);
  return {
    clearNew: raw?.clearNew !== false,
    autoArrows: raw?.autoArrows !== false,
    arrowQty: Number.isInteger(arrowQty) && arrowQty >= 1 && arrowQty <= 30000 ? arrowQty : defaultHandoffOptions.arrowQty,
    autoZeny: raw?.autoZeny !== false,
    targetZeny: Number.isSafeInteger(targetZeny) && targetZeny >= 0 ? targetZeny : defaultHandoffOptions.targetZeny,
  };
}

export function sanitizeRefineUi(raw) {
  return {
    storageMaterials: raw?.storageMaterials === true,
    storageWeapons: raw?.storageWeapons === true,
    autoEquip: raw?.autoEquip === true,
    location: validLocations.has(raw?.location) ? raw.location : "",
    optionsOpen: raw?.optionsOpen === true,
  };
}

export function sanitizeMailPrefs(raw) {
  return {
    to: typeof raw?.to === "string" ? raw.to.slice(0, 40) : "",
    note: typeof raw?.note === "string" ? raw.note.slice(0, 200) : "",
    ...(raw?.includeStorage === true ? {includeStorage: true} : {}),
  };
}

const validBjBets = new Set([10000, 100000, 1000000, 5000000]);
const validBjStrategies = new Set(["basic", "basic_no_double", "conservative"]);

export function sanitizeBlackjackPrefs(raw) {
  const bet = Number(raw?.bet);
  const hands = Number(raw?.hands);
  const delayMs = Number(raw?.delayMs);
  const maxRounds = Number(raw?.maxRounds);
  const stopProfit = Number(raw?.stopProfit);
  const stopLoss = Number(raw?.stopLoss);
  return {
    bet: validBjBets.has(bet) ? bet : 10000,
    hands: Number.isInteger(hands) && hands >= 1 && hands <= 3 ? hands : 1,
    strategy: validBjStrategies.has(raw?.strategy) ? raw.strategy : "basic",
    delayMs: Number.isFinite(delayMs) ? Math.min(5000, Math.max(300, Math.round(delayMs))) : 600,
    maxRounds: Number.isInteger(maxRounds) && maxRounds >= 0 && maxRounds <= 100000 ? maxRounds : 50,
    stopProfit: Number.isSafeInteger(stopProfit) && stopProfit >= 0 ? stopProfit : 0,
    stopLoss: Number.isSafeInteger(stopLoss) && stopLoss >= 0 ? stopLoss : 0,
  };
}

export function sanitizeMarketQuery(raw) {
  const holes = validHoles.has(String(raw?.holes)) ? String(raw.holes) : "any";
  return {
    keyword: typeof raw?.keyword === "string" ? raw.keyword.slice(0, 40) : "",
    holes,
    ceiling: typeof raw?.ceiling === "string" || Number.isFinite(raw?.ceiling) ? String(raw.ceiling).trim() : "",
    quantity: typeof raw?.quantity === "string" || Number.isFinite(raw?.quantity) ? String(raw.quantity).trim() : "1",
  };
}

export function sanitizeMarketPreset(raw) {
  const query = sanitizeMarketQuery(raw);
  const ceiling = Number(query.ceiling);
  const quantity = Number(query.quantity);
  if (!query.keyword.trim() || !Number.isSafeInteger(ceiling) || ceiling < 1 ||
      !Number.isInteger(quantity) || quantity < 1 || quantity > 10000) {
    return null;
  }
  const holeLabel = {any: "不限", "non-equip": "非裝備"}[query.holes] ?? `${query.holes}洞`;
  const name = typeof raw?.name === "string" && raw.name.trim()
    ? raw.name.trim().slice(0, 60)
    : `${query.keyword.trim()}｜${holeLabel}｜≤${ceiling.toLocaleString()}｜×${quantity}`;
  return {
    id: typeof raw?.id === "string" && raw.id ? raw.id : `${query.keyword.trim()}:${query.holes}:${ceiling}:${quantity}`,
    name,
    keyword: query.keyword.trim(),
    holes: query.holes,
    ceiling: String(ceiling),
    quantity: String(quantity),
  };
}

export function upsertMarketPreset(presets, entry) {
  const clean = sanitizeMarketPreset(entry);
  if (!clean) throw new Error("請先填妥有效的道具名稱、單價上限與數量（1～10000），再存成常用。");
  const next = (Array.isArray(presets) ? presets : []).filter(item => item.id !== clean.id);
  next.unshift(clean);
  return next.slice(0, 30);
}

export function removeMarketPreset(presets, id) {
  return (Array.isArray(presets) ? presets : []).filter(item => item.id !== id);
}

function readJson(store, key) {
  try {
    const raw = store.getItem(key);
    return raw == null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

export function exportAllSettings(store) {
  const theme = store.getItem(storageKeys.theme) ?? "";
  const keepAwakeRaw = store.getItem(storageKeys.keepAwake);
  const activeTab = store.getItem(storageKeys.activeTab);
  const autoStoreRaw = store.getItem(storageKeys.marketAutoStore);
  const storeAfterRaw = store.getItem(storageKeys.marketStoreAfter);
  const presetsRaw = readJson(store, storageKeys.marketPresets);
  return {
    schema: "ro-idle-whitesmith-settings-v1",
    theme: validThemes.has(theme) ? theme : "",
    keepAwake: keepAwakeRaw === null ? true : keepAwakeRaw === "true",
    activeTab: validTabs.has(activeTab) ? activeTab : "tab-refine",
    refineUi: sanitizeRefineUi(readJson(store, storageKeys.refineUi)),
    refineSupply: readJson(store, storageKeys.refineSupply) ?? {shopMetals: true, buyVending: false, caps: {}},
    marketAutoStore: autoStoreRaw === null ? true : autoStoreRaw === "true",
    marketStoreAfter: storeAfterRaw === "true",
    marketLastQuery: sanitizeMarketQuery(readJson(store, storageKeys.marketLastQuery)),
    marketPresets: (Array.isArray(presetsRaw) ? presetsRaw : []).map(sanitizeMarketPreset).filter(Boolean),
    mailPrefs: sanitizeMailPrefs(readJson(store, storageKeys.mailPrefs)),
    blackjackPrefs: sanitizeBlackjackPrefs(readJson(store, storageKeys.blackjackPrefs)),
    handoffOptions: sanitizeHandoffOptions(readJson(store, storageKeys.handoffOptions)),
  };
}

export function importAllSettings(jsonText, store) {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("設定 JSON 格式不正確，請確認已完整複製。");
  }
  if (!parsed || typeof parsed !== "object" || parsed.schema !== "ro-idle-whitesmith-settings-v1") {
    throw new Error("這不是有效的「批次裝備精練」設定檔。");
  }
  if (typeof parsed.theme === "string" && validThemes.has(parsed.theme)) {
    if (parsed.theme) store.setItem(storageKeys.theme, parsed.theme);
    else store.removeItem?.(storageKeys.theme);
  }
  if (typeof parsed.keepAwake === "boolean") {
    store.setItem(storageKeys.keepAwake, String(parsed.keepAwake));
  }
  if (validTabs.has(parsed.activeTab)) store.setItem(storageKeys.activeTab, parsed.activeTab);
  store.setItem(storageKeys.refineUi, JSON.stringify(sanitizeRefineUi(parsed.refineUi)));
  if (parsed.refineSupply && typeof parsed.refineSupply === "object") {
    const caps = {};
    for (const id of [984, 985, 1010, 1011]) {
      const val = parsed.refineSupply.caps?.[id];
      caps[id] = typeof val === "string" || Number.isFinite(val) ? String(val).trim() : "";
    }
    store.setItem(storageKeys.refineSupply, JSON.stringify({
      shopMetals: parsed.refineSupply.shopMetals !== false,
      buyVending: parsed.refineSupply.buyVending === true,
      caps,
    }));
  }
  store.setItem(storageKeys.marketAutoStore, String(parsed.marketAutoStore !== false));
  store.setItem(storageKeys.marketStoreAfter, String(parsed.marketStoreAfter === true));
  store.setItem(storageKeys.marketLastQuery, JSON.stringify(sanitizeMarketQuery(parsed.marketLastQuery)));
  const presets = (Array.isArray(parsed.marketPresets) ? parsed.marketPresets : [])
    .map(sanitizeMarketPreset)
    .filter(Boolean)
    .slice(0, 30);
  store.setItem(storageKeys.marketPresets, JSON.stringify(presets));
  store.setItem(storageKeys.mailPrefs, JSON.stringify(sanitizeMailPrefs(parsed.mailPrefs)));
  if (parsed.blackjackPrefs) {
    store.setItem(storageKeys.blackjackPrefs, JSON.stringify(sanitizeBlackjackPrefs(parsed.blackjackPrefs)));
  }
  store.setItem(storageKeys.handoffOptions, JSON.stringify(sanitizeHandoffOptions(parsed.handoffOptions)));
  return exportAllSettings(store);
}
