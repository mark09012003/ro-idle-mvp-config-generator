export const DEFAULT_MAX_MAIL_ITEMS = 5;

export function listMailableItems(snapshot, noTradeIds = []) {
  const noTradeSet = noTradeIds instanceof Set ? noTradeIds : new Set(noTradeIds);
  const wornUids = new Set(
    Object.values(snapshot?.equipment ?? {}).filter(uid => typeof uid === "number"),
  );
  const items = [];
  const skipped = {worn: 0, locked: 0, bound: 0, noTrade: 0};

  for (const item of snapshot?.inventory ?? []) {
    if (!(item?.qty > 0)) continue;
    if (wornUids.has(item.uid)) {
      skipped.worn++;
      continue;
    }
    if (item.locked) {
      skipped.locked++;
      continue;
    }
    if (item.bound) {
      skipped.bound++;
      continue;
    }
    if (noTradeSet.has(item.itemId)) {
      skipped.noTrade++;
      continue;
    }
    items.push(item);
  }
  return {items, skipped};
}

export function formatMailItemName(item, namesMap = {}) {
  const base = namesMap[item.itemId] ?? namesMap[String(item.itemId)] ?? `#${item.itemId}`;
  const refine = item.refine > 0 ? `+${item.refine} ` : "";
  const flags = [
    item.unidentified && "未鑑定",
    item.broken && "損壞",
    item.cards?.some(Boolean) && "已插卡",
  ].filter(Boolean);
  const suffix = flags.length ? `（${flags.join("、")}）` : "";
  return `${refine}${base}${suffix}`;
}

export function planMailBatches(snapshot, selectedItems, {
  recipient,
  note = "",
  mailFee,
  storageFee,
  maxItems = DEFAULT_MAX_MAIL_ITEMS,
  maxNote = 200,
} = {}) {
  const to = typeof recipient === "string" ? recipient.trim() : "";
  if (!to) throw new Error("請輸入收件人角色名稱（須為互為好友且不同帳號的角色）。");
  if (to.length > 40) throw new Error("收件人角色名稱不可超過 40 字元。");
  if (snapshot?.activity === "dead") {
    throw new Error("角色目前處於死亡狀態，無法寄信。");
  }
  if (!Number.isFinite(storageFee)) {
    throw new Error("目前城鎮沒有卡普拉倉庫服務，請先移動到有卡普拉的城鎮再寄信。");
  }
  if (!Number.isFinite(mailFee) || mailFee < 0) {
    throw new Error("無法確認郵資設定，請先更新角色狀態。");
  }
  const perMailCap = Number.isInteger(maxItems) && maxItems >= 1 ? maxItems : DEFAULT_MAX_MAIL_ITEMS;
  const list = (selectedItems ?? []).filter(item => item && Number.isInteger(item.uid) && item.qty > 0);
  if (!list.length) {
    throw new Error("請先勾選至少 1 項要寄出的物品。");
  }

  const cleanNote = typeof note === "string"
    ? (Number.isInteger(maxNote) && maxNote >= 0 ? note.slice(0, maxNote) : note)
    : "";

  const batches = [];
  for (let i = 0; i < list.length; i += perMailCap) {
    batches.push(list.slice(i, i + perMailCap).map(item => ({
      uid: item.uid,
      qty: item.qty,
      item,
    })));
  }

  const feePerMail = mailFee + storageFee;
  const totalFee = batches.length * feePerMail;
  const zeny = snapshot?.character?.zeny ?? 0;
  if (zeny < totalFee) {
    throw new Error(`Zeny 不足，寄出 ${batches.length} 封信共需 ${totalFee.toLocaleString()} Zeny（持有 ${zeny.toLocaleString()} Zeny）。`);
  }

  const totalQty = list.reduce((sum, item) => sum + item.qty, 0);
  return {
    recipient: to,
    note: cleanNote,
    batches,
    mailCount: batches.length,
    itemCount: list.length,
    totalQty,
    mailFee,
    storageFee,
    feePerMail,
    totalFee,
  };
}

export function verifyMailBatchSent(beforeInventory, afterInventory, sentItems) {
  const beforeByUid = new Map((beforeInventory ?? []).map(item => [item.uid, item.qty ?? 0]));
  const afterByUid = new Map((afterInventory ?? []).map(item => [item.uid, item.qty ?? 0]));
  for (const {uid, qty} of sentItems) {
    const prev = beforeByUid.get(uid) ?? 0;
    const next = afterByUid.get(uid) ?? 0;
    if (prev - next !== qty) {
      throw new Error(`無法確認物品 #${uid} 已寄出，請檢查背包與寄件紀錄。`);
    }
  }
}
