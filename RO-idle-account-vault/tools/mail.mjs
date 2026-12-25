export const DEFAULT_MAX_MAIL_ITEMS = 5;
export const MAX_INVENTORY_SLOTS = 100;
export const MAX_STACK = 30000;
export const MAX_WITHDRAW_BATCH = 100;

function toWeight10(weight) {
  return Math.round(weight * 10);
}

function sameStackKind(a, b) {
  return !a?.locked === !b?.locked && !a?.bound === !b?.bound && (a?.expiresWallMs ?? 0) === (b?.expiresWallMs ?? 0);
}

function stackKeyOf(item) {
  return `${item.itemId}:${item.locked ? 1 : 0}:${item.bound ? 1 : 0}:${item.expiresWallMs ?? 0}`;
}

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

export function isStackableMailItem(item, nonStackableIds = []) {
  if (!item) return false;
  const nonStackableSet = nonStackableIds instanceof Set ? nonStackableIds : new Set(nonStackableIds);
  if (nonStackableSet.has(item.itemId)) return false;
  if ((item.refine ?? 0) > 0 || (item.cards?.length ?? 0) > 0 || item.forged || item.broken || item.unidentified || item.pet) {
    return false;
  }
  return true;
}

export function resolveMailItemWeight(itemId, weights = null, storage = null) {
  const fromWeights = weights?.[itemId] ?? weights?.[String(itemId)];
  if (Number.isFinite(fromWeights) && fromWeights >= 0) return fromWeights;
  const fromHeld = storage?.heldItems?.find(def => def.id === itemId)?.weight;
  if (Number.isFinite(fromHeld) && fromHeld >= 0) return fromHeld;
  throw new Error(`無法確認道具 #${itemId} 的重量。`);
}

export function listMailableItems(snapshot, noTradeIds = []) {
  const noTradeSet = noTradeIds instanceof Set ? noTradeIds : new Set(noTradeIds);
  const wornUids = new Set(
    Object.values(snapshot?.equipment ?? {}).filter(uid => uid != null).map(String),
  );
  const items = [];
  const skipped = {worn: 0, locked: 0, bound: 0, noTrade: 0};

  for (const item of snapshot?.inventory ?? []) {
    if (item?.uid == null || !(item.qty > 0)) continue;
    if (wornUids.has(String(item.uid))) {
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

export function listMailableStorageItems(storage, noTradeIds = []) {
  const noTradeSet = noTradeIds instanceof Set ? noTradeIds : new Set(noTradeIds);
  const items = [];
  const skipped = {locked: 0, bound: 0, noTrade: 0};

  for (const item of storage?.items ?? []) {
    if (item?.sid == null || !(item.qty > 0)) continue;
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

export function planNextStorageMailWave(snapshot, storage, remainingTasks, {
  weights = null,
  nonStackableIds = [],
  names = {},
  maxWithdraw = MAX_WITHDRAW_BATCH,
} = {}) {
  const tasks = (remainingTasks ?? []).filter(task => task && Number.isInteger(task.sid) && task.qty > 0);
  if (!tasks.length) {
    return {withdraw: [], remaining: [], usedWeight10: 0, blockedReason: null};
  }
  const nonStackableSet = nonStackableIds instanceof Set ? nonStackableIds : new Set(nonStackableIds);
  const weight = snapshot?.weight;
  const weightMax = snapshot?.derived?.weightMax;
  const hasWeight = Number.isFinite(weight) && Number.isFinite(weightMax) && weightMax > 0;
  const freshFreeWeight10 = hasWeight ? Math.max(0, toWeight10(weightMax) - toWeight10(weight)) : Infinity;
  let freeWeight10 = freshFreeWeight10;
  const inventory = snapshot?.inventory ?? [];
  let freeSlots = Math.max(0, MAX_INVENTORY_SLOTS - inventory.length);
  const withdrawCap = Number.isInteger(maxWithdraw) && maxWithdraw >= 1 ? Math.min(maxWithdraw, MAX_WITHDRAW_BATCH) : MAX_WITHDRAW_BATCH;

  const initialBagStackQty = new Map();
  const hasBagSlot = new Set();
  for (const inv of inventory) {
    if (!isStackableMailItem(inv, nonStackableSet)) continue;
    const key = stackKeyOf(inv);
    initialBagStackQty.set(key, (initialBagStackQty.get(key) ?? 0) + inv.qty);
    hasBagSlot.add(key);
  }
  const bagStackQty = new Map(initialBagStackQty);
  const openedSlots = new Set();
  const usedSids = new Set();

  const withdraw = [];
  const remaining = [];
  let firstBlocked = null;

  for (const task of tasks) {
    if (withdraw.length >= withdrawCap || usedSids.has(task.sid)) {
      remaining.push(task);
      continue;
    }
    const stackable = task.stackable ?? isStackableMailItem(task.item, nonStackableSet);
    const unitWeight = hasWeight ? resolveMailItemWeight(task.itemId, weights, storage) : 0;
    const unitWeight10 = hasWeight ? toWeight10(unitWeight) : 0;
    const itemLabel = formatMailItemName(task.item ?? {itemId: task.itemId}, names);

    if (!stackable) {
      if (freeSlots < 1) {
        if (!firstBlocked) firstBlocked = `背包已達 ${MAX_INVENTORY_SLOTS} 格上限，無法領出 ${itemLabel}。`;
        remaining.push(task);
        continue;
      }
      if (unitWeight10 > freeWeight10) {
        if (!firstBlocked) {
          firstBlocked = `剩餘負重 ${(freeWeight10 / 10).toFixed(1)} 不足以領出 ${itemLabel}（重量 ${unitWeight}）。`;
        }
        remaining.push(task);
        continue;
      }
      freeSlots -= 1;
      freeWeight10 -= unitWeight10;
      usedSids.add(task.sid);
      withdraw.push({sid: task.sid, qty: 1, item: task.item, stackable: false, unitWeight10});
      continue;
    }

    const key = stackKeyOf(task.item ?? {itemId: task.itemId});
    const curStackQty = bagStackQty.get(key) ?? 0;
    const needsNewSlot = !hasBagSlot.has(key) && !openedSlots.has(key);
    if (needsNewSlot && freeSlots < 1) {
      if (!firstBlocked) firstBlocked = `背包已達 ${MAX_INVENTORY_SLOTS} 格上限，無法領出 ${itemLabel}。`;
      remaining.push(task);
      continue;
    }
    const stackRoom = Math.max(0, MAX_STACK - curStackQty);
    if (stackRoom < 1) {
      if (!firstBlocked) firstBlocked = `背包中的 ${itemLabel} 已達單格 ${MAX_STACK.toLocaleString()} 上限，請先整理背包。`;
      remaining.push(task);
      continue;
    }
    const maxByWeight = unitWeight10 > 0 ? Math.floor(freeWeight10 / unitWeight10) : task.qty;
    const canTake = Math.min(task.qty, maxByWeight, stackRoom);
    if (canTake < 1) {
      if (!firstBlocked) {
        firstBlocked = `剩餘負重 ${(freeWeight10 / 10).toFixed(1)} 不足以領出 1 個 ${itemLabel}（單個重量 ${unitWeight}）。`;
      }
      remaining.push(task);
      continue;
    }

    // If this stackable item fits completely in a fresh wave, avoid splitting it across waves when the current wave already has items.
    const freshStackRoom = Math.max(0, MAX_STACK - (initialBagStackQty.get(key) ?? 0));
    const fitsFreshWhole = task.qty <= freshStackRoom &&
      (unitWeight10 === 0 || task.qty * unitWeight10 <= freshFreeWeight10);
    if (canTake < task.qty && fitsFreshWhole && withdraw.length > 0) {
      remaining.push(task);
      continue;
    }

    if (needsNewSlot) {
      freeSlots -= 1;
      openedSlots.add(key);
    }
    bagStackQty.set(key, curStackQty + canTake);
    freeWeight10 -= unitWeight10 * canTake;
    usedSids.add(task.sid);
    withdraw.push({sid: task.sid, qty: canTake, item: task.item, stackable: true, unitWeight10});
    if (canTake < task.qty) {
      remaining.push({...task, qty: task.qty - canTake});
    }
  }

  return {
    withdraw,
    remaining,
    usedWeight10: hasWeight ? freshFreeWeight10 - freeWeight10 : 0,
    blockedReason: withdraw.length ? null : (firstBlocked ?? "目前負重或背包空間不足以領出倉庫物品。"),
  };
}

export function matchWithdrawnForMail(beforeInventory, afterInventory, waveEntries) {
  const beforeByUid = new Map((beforeInventory ?? []).map(item => [item.uid, item.qty ?? 0]));
  const deltaByUid = new Map();
  const afterByUid = new Map();
  for (const item of afterInventory ?? []) {
    afterByUid.set(item.uid, item);
    const prev = beforeByUid.get(item.uid) ?? 0;
    const delta = (item.qty ?? 0) - prev;
    if (delta > 0) deltaByUid.set(item.uid, delta);
  }

  const matched = [];
  for (const entry of waveEntries ?? []) {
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
      if (pickedUid == null) {
        throw new Error(`無法在背包中確認剛領出的道具 #${entry.item.itemId} ×${entry.qty}，請檢查背包與倉庫。`);
      }
      deltaByUid.set(pickedUid, deltaByUid.get(pickedUid) - entry.qty);
      matched.push({uid: pickedUid, qty: entry.qty, item: afterByUid.get(pickedUid)});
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
      if (pickedUid == null) {
        throw new Error(`無法在背包中確認剛領出的倉庫裝備（#${entry.item.itemId}），請檢查背包與倉庫。`);
      }
      deltaByUid.set(pickedUid, 0);
      matched.push({uid: pickedUid, qty: 1, item: afterByUid.get(pickedUid)});
    }
  }
  return matched;
}

export function simulateFullMailPlan(snapshot, storage, selectedEntries, {
  recipient,
  note = "",
  mailFee,
  storageFee,
  maxItems = DEFAULT_MAX_MAIL_ITEMS,
  maxNote = 200,
  weights = null,
  nonStackableIds = [],
  names = {},
  maxWithdraw = MAX_WITHDRAW_BATCH,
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
  const nonStackableSet = nonStackableIds instanceof Set ? nonStackableIds : new Set(nonStackableIds);
  const bagSelected = [];
  const storageTasks = [];

  for (const entry of selectedEntries ?? []) {
    if (!entry?.item) continue;
    const qty = entry.qty ?? entry.item.qty;
    if (!Number.isInteger(qty) || qty < 1 || qty > entry.item.qty) continue;
    if (entry.source === "storage") {
      if (!Number.isInteger(entry.item.sid)) continue;
      storageTasks.push({
        sid: entry.item.sid,
        itemId: entry.item.itemId,
        qty,
        item: entry.item,
        stackable: isStackableMailItem(entry.item, nonStackableSet),
      });
    } else {
      if (!Number.isInteger(entry.item.uid)) continue;
      bagSelected.push({uid: entry.item.uid, qty, item: entry.item});
    }
  }

  if (!bagSelected.length && !storageTasks.length) {
    throw new Error("請先勾選至少 1 項要寄出的物品。");
  }

  const cleanNote = typeof note === "string"
    ? (Number.isInteger(maxNote) && maxNote >= 0 ? note.slice(0, maxNote) : note)
    : "";

  const bagBatches = [];
  for (let i = 0; i < bagSelected.length; i += perMailCap) {
    bagBatches.push(bagSelected.slice(i, i + perMailCap));
  }

  // Simulate post-bag-mail snapshot so storage withdrawal waves accurately use weight/slots freed by bag mails.
  let simSnapshot = snapshot;
  if (bagSelected.length && storageTasks.length) {
    const deductByUid = new Map(bagSelected.map(entry => [entry.uid, entry.qty]));
    let freedWeight10 = 0;
    const nextInv = [];
    const hasWeight = Number.isFinite(snapshot?.weight) && Number.isFinite(snapshot?.derived?.weightMax);
    for (const inv of snapshot?.inventory ?? []) {
      const deduct = deductByUid.get(inv.uid) ?? 0;
      if (deduct > 0 && hasWeight) {
        const w = weights?.[inv.itemId] ?? weights?.[String(inv.itemId)] ?? storage?.heldItems?.find(d => d.id === inv.itemId)?.weight;
        if (Number.isFinite(w) && w >= 0) freedWeight10 += toWeight10(w) * deduct;
      }
      const left = inv.qty - deduct;
      if (left > 0) nextInv.push({...inv, qty: left});
    }
    simSnapshot = {
      ...snapshot,
      inventory: nextInv,
      ...(hasWeight ? {weight: Math.max(0, (toWeight10(snapshot.weight) - freedWeight10) / 10)} : {}),
    };
  }

  const storageWaves = [];
  let remaining = storageTasks;
  let storageMailCount = 0;
  let guard = 0;
  while (remaining.length) {
    if (++guard > 1000) throw new Error("倉庫分批計算超過安全上限，請減少一次寄出的項目。");
    const wave = planNextStorageMailWave(simSnapshot, storage, remaining, {
      weights,
      nonStackableIds: nonStackableSet,
      names,
      maxWithdraw,
    });
    if (!wave.withdraw.length) {
      throw new Error(wave.blockedReason ?? "目前負重或背包空間不足以領出倉庫物品。");
    }
    const waveMailCount = Math.ceil(wave.withdraw.length / perMailCap);
    storageWaves.push({
      withdraw: wave.withdraw,
      mailCount: waveMailCount,
      usedWeight10: wave.usedWeight10,
    });
    storageMailCount += waveMailCount;
    remaining = wave.remaining;
  }

  const feePerMail = mailFee + storageFee;
  const bagMailCount = bagBatches.length;
  const mailCount = bagMailCount + storageMailCount;
  const withdrawFeeTotal = storageWaves.length * storageFee;
  const mailFeeTotal = mailCount * feePerMail;
  const totalFee = withdrawFeeTotal + mailFeeTotal;
  const zeny = snapshot?.character?.zeny ?? 0;
  if (zeny < totalFee) {
    const breakdown = storageWaves.length
      ? `（郵資 ${mailFeeTotal.toLocaleString()} + 倉庫領出費 ${withdrawFeeTotal.toLocaleString()}）`
      : "";
    throw new Error(`Zeny 不足，寄出 ${mailCount} 封信共需 ${totalFee.toLocaleString()} Zeny${breakdown}（持有 ${zeny.toLocaleString()} Zeny）。`);
  }

  const totalQty = bagSelected.reduce((s, e) => s + e.qty, 0) + storageTasks.reduce((s, t) => s + t.qty, 0);
  return {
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

export function listClaimableMails(mailMeta, {includeReturnable = false} = {}) {
  const rawInbox = Array.isArray(mailMeta?.inbox) ? mailMeta.inbox : [];
  const rawSent = Array.isArray(mailMeta?.sent) ? mailMeta.sent : [];
  const inbox = rawInbox
    .filter(m => m && m.id != null && Array.isArray(m.items) && m.items.length > 0)
    .map(m => ({
      id: m.id,
      kind: "inbox",
      from: String(m.from ?? ""),
      note: String(m.note ?? ""),
      items: m.items,
      createdMs: m.createdMs ?? 0,
      expiresMs: m.expiresMs ?? 0,
    }));
  const returnable = rawSent
    .filter(m => m && m.id != null && m.returnable === true && Array.isArray(m.items) && m.items.length > 0)
    .map(m => ({
      id: m.id,
      kind: "returned",
      to: String(m.to ?? ""),
      note: String(m.note ?? ""),
      items: m.items,
      createdMs: m.createdMs ?? 0,
      expiresMs: m.expiresMs ?? 0,
    }));
  const mails = includeReturnable ? [...inbox, ...returnable] : inbox;
  let totalItems = 0;
  let totalQty = 0;
  for (const m of mails) {
    totalItems += m.items.length;
    for (const it of m.items) totalQty += Math.max(0, Number(it?.qty) || 0);
  }
  return {
    mails,
    inboxCount: inbox.length,
    returnableCount: returnable.length,
    totalItems,
    totalQty,
  };
}

export function validateMailClaimPrereqs(snapshot, storageFee) {
  if (!snapshot) {
    throw new Error("尚未讀取角色狀態，無法收信。");
  }
  if (snapshot.activity === "dead") {
    throw new Error("角色目前處於死亡狀態，無法收信。");
  }
  if (!Number.isFinite(storageFee)) {
    throw new Error("目前城鎮沒有卡普拉倉庫服務，請先移動到有卡普拉的城鎮再收信。");
  }
}

export function buildMailClaimCommand(mailId, {toStorage = true} = {}) {
  if (mailId === undefined || mailId === null || mailId === "") {
    throw new Error("無效的信件編號。");
  }
  return {
    type: "mailClaim",
    id: mailId,
    ...(toStorage ? {toStorage: true} : {}),
  };
}

export function formatMailSummaryItems(items, namesMap = {}, slotsMap = {}) {
  return (Array.isArray(items) ? items : []).map(item => {
    const base = formatMailItemName(item, namesMap);
    const slots = slotsMap?.[item.itemId];
    const slotText = Number.isInteger(slots) ? `［${slots}洞］` : "";
    const qty = Number(item.qty) || 1;
    return `${base}${slotText}${qty > 1 ? ` ×${qty.toLocaleString()}` : ""}`;
  });
}

