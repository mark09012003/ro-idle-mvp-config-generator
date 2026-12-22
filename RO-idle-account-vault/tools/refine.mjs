export function skillLevel(view) {
  const character = view?.snapshot?.character;
  const skill = character?.skills?.WS_WEAPONREFINE;
  return character?.job === "whitesmith" && Number.isInteger(skill) ? Math.min(10, skill) : 0;
}

export function equipmentPlan(view, catalog, item, targetLevel, source, mode, autoEquip = false) {
  const snapshot = view?.snapshot;
  const armor = mode === "armor";
  const usesSkill = mode === "weapon";
  const definition = (armor ? catalog.armor : catalog.weapon)[item?.itemId];
  const cap = usesSkill ? skillLevel(view) : 10;
  if (view?.running !== false || cap < 1 || !definition || item.qty !== 1 ||
      item.locked || item.unidentified || item.broken) return null;
  if (!usesSkill && !catalog.refineTowns.includes(snapshot.mapId)) return null;

  const worn = source === "bag" && Object.values(snapshot.equipment).some(uid => uid != null && String(uid) === String(item.uid));
  if (worn && usesSkill) return null;
  const [name, level, equipLevel = 1, jobs = "all"] = definition;
  const from = item.refine ?? 0;
  const steps = catalog.steps[level];
  const jobLv = snapshot.character.jobLv;
  if ((usesSkill && !Number.isInteger(jobLv)) || !Number.isInteger(from) || from < 0) return null;

  const bonus = usesSkill ? Math.trunc((jobLv - 50) / 2) : 0;
  const rates = steps.map(([, , rate]) => Math.max(0, Math.min(100, rate + bonus)));
  const firstRisk = rates.findIndex(rate => rate < 100);
  const safe = firstRisk < 0 ? rates.length : firstRisk;
  const target = targetLevel || Math.min(cap, safe);
  const canWear = snapshot.character.baseLv >= equipLevel &&
    (jobs === "all" || jobs?.includes(snapshot.character.job));
  if (target <= from || target > cap || target > steps.length ||
      (!usesSkill && !worn && target > safe && !canWear)) return null;
  const method = usesSkill ? "skill" : "refineTo";
  return {source, item, name, from, target, safe, mode, method, needsEquip: false, worn, canWear,
    steps: steps.slice(from, target), rates: rates.slice(from, target)};
}

export function equipmentLocation(plan) {
  if (plan.source === "storage") return "storage";
  return plan.worn ? "worn" : "bag";
}

export function matchesEquipment(plan, query, location) {
  const term = query.trim().normalize("NFKC").toLowerCase();
  const name = plan.name.normalize("NFKC").toLowerCase();
  return (!location || equipmentLocation(plan) === location) &&
    (!term || name.includes(term) || String(plan.item.itemId) === term);
}

const maxInventorySlots = 100;
const maxWithdrawEntries = 100;

function toWeight10(weight) {
  return Math.round(weight * 10);
}

function normalizeSupply(supply) {
  if (typeof supply === "boolean") {
    return {useStorageMaterials: supply, buyShopMetals: false, buyVendingMaterials: false, vendingCaps: {}};
  }
  return {
    useStorageMaterials: Boolean(supply?.useStorageMaterials),
    buyShopMetals: Boolean(supply?.buyShopMetals),
    buyVendingMaterials: Boolean(supply?.buyVendingMaterials),
    vendingCaps: supply?.vendingCaps ?? {},
  };
}

function vendingCapFor(supply, itemId) {
  if (!supply.buyVendingMaterials) return null;
  const raw = supply.vendingCaps?.[itemId] ?? supply.vendingCaps?.[String(itemId)];
  return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
}

export function npcMetalPrice(view, catalog, itemId) {
  const basePrice = catalog?.metalShop?.prices?.[itemId] ?? catalog?.metalShop?.prices?.[String(itemId)];
  if (!Number.isSafeInteger(basePrice) || basePrice < 1) return null;
  const skills = view?.snapshot?.character?.skills ?? {};
  const granted = view?.snapshot?.derived?.grantedSkills ?? {};
  const discountLv = Math.max(skills.MC_DISCOUNT ?? 0, granted.MC_DISCOUNT ?? 0);
  const discountRate = discountLv > 0 ? 5 + discountLv * 2 - (discountLv === 10 ? 1 : 0) : 0;
  const compulsionLv = skills.RG_COMPULSION ?? 0;
  const compulsionRate = compulsionLv > 0 ? 5 + 4 * compulsionLv : 0;
  const rate = Math.max(discountRate, compulsionRate);
  return Math.max(1, Math.floor(basePrice * (100 - rate) / 100));
}

export function itemWeight(catalog, storage, itemId) {
  const fromCatalog = catalog?.weights?.[itemId];
  if (Number.isFinite(fromCatalog) && fromCatalog >= 0) return fromCatalog;
  const fromHeld = storage?.heldItems?.find(def => def.id === itemId)?.weight;
  if (Number.isFinite(fromHeld) && fromHeld >= 0) return fromHeld;
  throw new Error(`無法確認道具 #${itemId} 的重量。`);
}

function bagMaterialState(inventory, materialIds) {
  const usable = new Map();
  const hasLocked = new Map();
  const hasUnlockedStack = new Set();
  for (const id of materialIds) {
    const stacks = inventory.filter(item => item.itemId === id);
    const locked = stacks.findIndex(item => item.locked);
    const qty = stacks.slice(0, locked < 0 ? stacks.length : locked).reduce((sum, item) => sum + item.qty, 0);
    usable.set(id, qty);
    hasLocked.set(id, locked >= 0);
    if (stacks.length > 0 && locked < 0) hasUnlockedStack.add(id);
  }
  return {usable, hasLocked, hasUnlockedStack};
}

export function planNextRefineWave(view, storage, remainingPlans, supplyOption, catalog) {
  if (!remainingPlans.length) {
    return {wavePlans: [], withdraw: [], shopBuy: [], vendingBuy: [], partialMaterials: false, stepCap: null, blockedReason: null};
  }
  const supply = normalizeSupply(supplyOption);
  const snapshot = view?.snapshot;
  const weight = snapshot?.weight;
  const weightMax = snapshot?.derived?.weightMax;
  const hasWeight = Number.isFinite(weight) && Number.isFinite(weightMax) && weightMax > 0;
  let freeWeight10 = hasWeight ? Math.max(0, toWeight10(weightMax) - toWeight10(weight)) : Infinity;
  let freeSlots = Math.max(0, maxInventorySlots - (snapshot?.inventory?.length ?? 0));

  const materialNames = new Map();
  for (const plan of remainingPlans) {
    for (const [id, name] of plan.steps) materialNames.set(id, name);
  }
  const {usable: bagUsable, hasLocked, hasUnlockedStack} = bagMaterialState(snapshot.inventory, materialNames.keys());

  const storagePools = new Map();
  for (const item of storage?.items ?? []) {
    if (item.locked || !(item.qty > 0)) continue;
    const list = storagePools.get(item.itemId) ?? [];
    list.push({sid: item.sid, qty: item.qty});
    storagePools.set(item.itemId, list);
  }

  const wavePlans = [];
  const withdrawEq = [];
  const withdrawMatBySid = new Map();
  const shopBuyByMat = new Map();
  const vendingBuyByMat = new Map();
  const allocatedMatSlots = new Set();

  const canBuyShop = id => supply.buyShopMetals &&
    catalog?.metalShop?.town === snapshot.mapId &&
    npcMetalPrice(view, catalog, id) != null;

  const tryFitPlan = (plan, stepLimit) => {
    const needEq = plan.source === "storage";
    const eqWeight10 = needEq && hasWeight ? toWeight10(itemWeight(catalog, storage, plan.item.itemId)) : 0;
    const eqSlots = needEq ? 1 : 0;
    const eqEntries = needEq ? 1 : 0;

    const neededByMat = new Map();
    for (const [id] of plan.steps.slice(0, stepLimit)) {
      neededByMat.set(id, (neededByMat.get(id) ?? 0) + 1);
    }

    const bagDeductions = new Map();
    const matPulls = new Map();
    const shopAdds = new Map();
    const vendingAdds = new Map();
    const newMatSlots = new Set();
    let matWeight10 = 0;

    for (const [id, qty] of neededByMat) {
      const name = materialNames.get(id);
      const availableInBag = bagUsable.get(id) ?? 0;
      if (hasLocked.get(id) && availableInBag < qty) {
        throw new Error(`${name} 的上鎖堆疊會被精練優先消耗，請先整理背包。`);
      }
      const fromBag = Math.min(availableInBag, qty);
      bagDeductions.set(id, fromBag);
      let stillNeeded = qty - fromBag;
      if (stillNeeded <= 0) continue;

      if (hasWeight) {
        matWeight10 += toWeight10(itemWeight(catalog, storage, id)) * stillNeeded;
      }
      if (!hasUnlockedStack.has(id) && !allocatedMatSlots.has(id)) {
        newMatSlots.add(id);
      }

      if (supply.useStorageMaterials) {
        for (const stack of storagePools.get(id) ?? []) {
          if (stillNeeded === 0) break;
          const alreadyTaken = (withdrawMatBySid.get(stack.sid) ?? 0) + (matPulls.get(stack.sid) ?? 0);
          const available = stack.qty - alreadyTaken;
          if (available <= 0) continue;
          const take = Math.min(stillNeeded, available);
          matPulls.set(stack.sid, (matPulls.get(stack.sid) ?? 0) + take);
          stillNeeded -= take;
        }
      }
      if (stillNeeded > 0 && canBuyShop(id)) {
        shopAdds.set(id, (shopAdds.get(id) ?? 0) + stillNeeded);
        stillNeeded = 0;
      }
      if (stillNeeded > 0 && vendingCapFor(supply, id) != null) {
        vendingAdds.set(id, (vendingAdds.get(id) ?? 0) + stillNeeded);
        stillNeeded = 0;
      }
      if (stillNeeded > 0) {
        if (supply.buyShopMetals && npcMetalPrice(view, catalog, id) != null && catalog?.metalShop?.town !== snapshot.mapId) {
          throw new Error(`材料不足，缺少 ${name} ×${stillNeeded}。請到普隆德拉自動向金屬商人購買。`);
        }
        if (supply.buyVendingMaterials) {
          throw new Error(`材料不足，缺少 ${name} ×${stillNeeded}。請設定「${name}」的攤位可接受單價上限。`);
        }
        throw new Error(`材料不足，缺少 ${name} ×${stillNeeded}。`);
      }
    }

    let newMatEntries = 0;
    for (const sid of matPulls.keys()) {
      if (!withdrawMatBySid.has(sid)) newMatEntries++;
    }
    const addedWeight10 = eqWeight10 + matWeight10;
    const addedSlots = eqSlots + newMatSlots.size;
    const nextEntryCount = withdrawEq.length + eqEntries + withdrawMatBySid.size + newMatEntries;

    if (addedWeight10 > freeWeight10) {
      return {
        ok: false,
        reason: `目前剩餘負重（${freeWeight10 / 10}）不足以領取或購買下一件裝備與材料（需要 ${addedWeight10 / 10}），請先清理背包。`,
      };
    }
    if (addedSlots > freeSlots) {
      return {
        ok: false,
        reason: `目前背包剩餘格數（${freeSlots} 格）不足以領取或購買下一件裝備與材料（需要 ${addedSlots} 格），請先清理背包。`,
      };
    }
    if (nextEntryCount > maxWithdrawEntries) {
      return {
        ok: false,
        reason: "單次倉庫領取超過 100 項上限，請減少背包佔用後重試。",
      };
    }

    return {
      ok: true,
      commit() {
        if (needEq) withdrawEq.push({sid: plan.item.sid, qty: 1});
        for (const [id, used] of bagDeductions) bagUsable.set(id, (bagUsable.get(id) ?? 0) - used);
        for (const [sid, qty] of matPulls) withdrawMatBySid.set(sid, (withdrawMatBySid.get(sid) ?? 0) + qty);
        for (const [id, qty] of shopAdds) shopBuyByMat.set(id, (shopBuyByMat.get(id) ?? 0) + qty);
        for (const [id, qty] of vendingAdds) vendingBuyByMat.set(id, (vendingBuyByMat.get(id) ?? 0) + qty);
        for (const id of newMatSlots) allocatedMatSlots.add(id);
        freeWeight10 -= addedWeight10;
        freeSlots -= addedSlots;
      },
    };
  };

  let partialMaterials = false;
  let stepCap = null;
  let blockedReason = null;

  for (const plan of remainingPlans) {
    const attempt = tryFitPlan(plan, plan.steps.length);
    if (attempt.ok) {
      attempt.commit();
      wavePlans.push(plan);
      continue;
    }
    if (wavePlans.length > 0) break;
    if (plan.method !== "safe" && plan.steps.length > 1) {
      let fitted = null;
      for (let k = plan.steps.length - 1; k >= 1; k--) {
        const partial = tryFitPlan(plan, k);
        if (partial.ok) {
          fitted = {partial, k};
          break;
        }
      }
      if (fitted) {
        fitted.partial.commit();
        wavePlans.push(plan);
        partialMaterials = true;
        stepCap = fitted.k;
        break;
      }
    }
    blockedReason = attempt.reason;
    break;
  }

  const withdraw = [
    ...withdrawEq,
    ...[...withdrawMatBySid.entries()].map(([sid, qty]) => ({sid, qty})),
  ];
  const shopBuy = [...shopBuyByMat.entries()].map(([itemId, qty]) => {
    const unitPrice = npcMetalPrice(view, catalog, itemId);
    return {itemId, name: materialNames.get(itemId), qty, unitPrice, cost: unitPrice * qty};
  });
  const vendingBuy = [...vendingBuyByMat.entries()].map(([itemId, qty]) => {
    const maxPrice = vendingCapFor(supply, itemId);
    return {itemId, name: materialNames.get(itemId), qty, maxPrice};
  });
  return {wavePlans, withdraw, shopBuy, vendingBuy, partialMaterials, stepCap, blockedReason};
}

export function batchPlan(view, storage, equipment, supplyOption, catalog) {
  const supply = normalizeSupply(supplyOption);
  const withdraw = equipment.filter(plan => plan.source === "storage")
    .map(({item}) => ({sid: item.sid, qty: 1}));
  const materials = new Map();
  let steps = 0;
  let zeny = 0;
  for (const plan of equipment) {
    for (const [id, name, , price = 0] of plan.steps) {
      const material = materials.get(id) ?? {id, name, qty: 0};
      material.qty++;
      materials.set(id, material);
      steps++;
      if (plan.method !== "skill") zeny += price;
    }
  }

  let shopCost = 0;
  let vendingMaxCost = 0;
  const shopBuy = [];
  const vendingBuy = [];

  for (const material of materials.values()) {
    const stacks = view.snapshot.inventory.filter(item => item.itemId === material.id);
    const locked = stacks.findIndex(item => item.locked);
    const usable = stacks.slice(0, locked < 0 ? stacks.length : locked).reduce((sum, item) => sum + item.qty, 0);
    // The game consumes from the first stack of this material, regardless of its lock.
    if (locked >= 0 && usable < material.qty) {
      throw new Error(`${material.name} 的上鎖堆疊會被精練優先消耗，請先整理背包。`);
    }
    let remaining = Math.max(0, material.qty - usable);
    let fromStorage = 0;
    for (const item of supply.useStorageMaterials ? storage?.items ?? [] : []) {
      if (remaining === 0) break;
      if (item.itemId !== material.id || item.locked) continue;
      const qty = Math.min(remaining, item.qty);
      if (qty > 0) {
        withdraw.push({sid: item.sid, qty});
        fromStorage += qty;
      }
      remaining -= qty;
    }
    material.missing = fromStorage;
    material.shopBuy = 0;
    material.vendingBuy = 0;

    if (remaining > 0 && supply.buyShopMetals && catalog?.metalShop?.town === view.snapshot.mapId) {
      const unitPrice = npcMetalPrice(view, catalog, material.id);
      if (unitPrice != null) {
        material.shopBuy = remaining;
        material.shopUnitPrice = unitPrice;
        shopCost += unitPrice * remaining;
        shopBuy.push({itemId: material.id, name: material.name, qty: remaining, unitPrice, cost: unitPrice * remaining});
        remaining = 0;
      }
    }
    if (remaining > 0) {
      const cap = vendingCapFor(supply, material.id);
      if (cap != null) {
        material.vendingBuy = remaining;
        material.vendingCap = cap;
        vendingMaxCost += cap * remaining;
        vendingBuy.push({itemId: material.id, name: material.name, qty: remaining, maxPrice: cap});
        remaining = 0;
      }
    }
    if (remaining > 0) {
      if (supply.buyShopMetals && npcMetalPrice(view, catalog, material.id) != null &&
          catalog?.metalShop?.town !== view.snapshot.mapId) {
        throw new Error(`材料不足，缺少 ${material.name} ×${remaining}。請到普隆德拉自動向金屬商人購買。`);
      }
      if (supply.buyVendingMaterials) {
        throw new Error(`材料不足，缺少 ${material.name} ×${remaining}。請設定「${material.name}」的攤位可接受單價上限。`);
      }
      throw new Error(`材料不足，缺少 ${material.name} ×${remaining}。`);
    }
  }

  const needsWithdraw = withdraw.length > 0;
  const needsExternal = needsWithdraw || shopBuy.length > 0 || vendingBuy.length > 0;
  if (needsWithdraw && view.snapshot.activity === "dead") {
    throw new Error("角色目前處於死亡狀態，無法使用倉庫。");
  }
  const fee = needsWithdraw ? storage?.fees?.[view.snapshot.mapId] : 0;
  if (!Number.isFinite(fee)) throw new Error("請先讓角色回到有卡普拉倉庫服務的城鎮。");
  const fixedZeny = fee + zeny + shopCost;
  if (fixedZeny > view.snapshot.character.zeny) {
    throw new Error(`Zeny 不足，精練、倉庫費與商店材料合計 ${fixedZeny.toLocaleString()} Zeny。`);
  }

  let waves = needsExternal ? 1 : 0;
  let firstWave = null;
  if (needsExternal && catalog) {
    firstWave = planNextRefineWave(view, storage, equipment, supply, catalog);
    if (!firstWave.wavePlans.length) {
      throw new Error(firstWave.blockedReason ?? "目前負重或背包空間不足以領取或購買材料。");
    }
    if (firstWave.wavePlans.length < equipment.length || firstWave.partialMaterials) {
      const done = Math.max(1, firstWave.wavePlans.length - (firstWave.partialMaterials ? 0.5 : 0));
      waves = Math.max(2, Math.ceil(equipment.length / done));
    }
  } else if (withdraw.length > maxWithdrawEntries) {
    waves = Math.ceil(withdraw.length / maxWithdrawEntries);
  }
  return {
    withdraw,
    needsWithdraw,
    fee,
    waves,
    steps,
    zeny,
    shopCost,
    vendingMaxCost,
    shopBuy,
    vendingBuy,
    materials: [...materials.values()],
  };
}

export function guardedCommand(view, command) {
  if (!Number.isInteger(view.commandRevision)) throw new Error("無法確認角色狀態版本。");
  return {commandId: crypto.randomUUID(), expectedCommandRevision: view.commandRevision, command};
}

export function nextRefineCommand(view, catalog, planned, uid, level) {
  const item = view.snapshot.inventory.find(item => item.uid === uid);
  const current = equipmentPlan(view, catalog, item, planned.target, "bag", planned.mode);
  const index = level - planned.from;
  if (!current || current.item.itemId !== planned.item.itemId || current.from !== level || current.method !== planned.method ||
      current.rates[0] !== planned.rates[index] || current.steps[0][0] !== planned.steps[index][0]) {
    throw new Error("裝備或角色狀態已變更。");
  }
  const [material, name] = current.steps[0];
  const stack = view.snapshot.inventory.find(item => item.itemId === material);
  if (!(stack?.qty >= 1)) throw new Error(`材料不足，缺少 ${name}。`);
  if (stack.locked) throw new Error(`${name} 已上鎖。`);
  if (current.method === "safe") {
    batchPlan(view, null, [current], false);
    return guardedCommand(view, {type: "refineSafe", uid});
  }
  if (current.method === "npc") {
    if (view.snapshot.character.zeny < current.steps[0][3]) throw new Error("Zeny 不足。");
    return guardedCommand(view, {type: "refine", uid});
  }
  if (!(view.snapshot.character.sp >= 5)) throw new Error("SP 不足。");
  return guardedCommand(view, {type: "refine", uid, skill: true});
}

export function associateWithdrawnEquipment(before, after, chosen) {
  const stored = chosen.filter(plan => plan.source === "storage");
  const oldUids = new Set(before.snapshot.inventory.map(item => item.uid));
  const newEquipment = after.snapshot.inventory
    .filter(item => !oldUids.has(item.uid) && stored.some(plan => plan.item.itemId === item.itemId))
    .sort((a, b) => a.uid - b.uid);
  // The game allocates backpack UIDs in the order of non-stackable withdrawal entries.
  if (newEquipment.length !== stored.length || stored.some(({item}, index) => {
    const moved = newEquipment[index];
    return moved.itemId !== item.itemId || (moved.refine ?? 0) !== (item.refine ?? 0) ||
      JSON.stringify(moved.cards ?? []) !== JSON.stringify(item.cards ?? []) ||
      moved.locked || moved.broken || moved.unidentified || moved.qty !== 1;
  })) throw new Error("無法確認取出裝備的背包位置。");

  const uidBySid = new Map(stored.map(({item}, index) => [item.sid, newEquipment[index].uid]));
  return chosen.map(plan => ({
    ...plan,
    uid: plan.source === "bag" ? plan.item.uid : uidBySid.get(plan.item.sid),
  }));
}


export function refineOutcome(view, plan, level) {
  const updated = view.snapshot.inventory.find(item => item.uid === plan.uid);
  if (!updated && plan.rates[level - plan.from] < 100) return "failure";
  if (updated?.itemId === plan.item.itemId && updated.refine === (plan.method === "safe" ? plan.target : level + 1) && !updated.broken) return "success";
  throw new Error("伺服器未確認預期精練結果。");
}

const REFINE_TO_STRIP_KEYS = new Set(["uid", "qty", "locked", "sellOk"]);

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).filter(k => value[k] !== undefined).sort()
      .map(k => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

// Mirrors game server's same-item fingerprint (ignores uid, qty, locked, sellOk, refine).
export function refineToGroupKey(item) {
  const normalized = {...item, refine: 0, cards: item?.cards ?? []};
  for (const key of REFINE_TO_STRIP_KEYS) delete normalized[key];
  return canonicalJson(normalized);
}

export function groupWaveForRefineTo(view, wavePlans, stepCap = null) {
  const inventory = view?.snapshot?.inventory ?? [];
  const wornSet = new Set(Object.values(view?.snapshot?.equipment ?? {}).filter(uid => typeof uid === "number"));

  if (stepCap) {
    return wavePlans.map(plan => {
      const target = Math.min(plan.target, plan.from + stepCap);
      return {
        scope: "one",
        includeWorn: false,
        target,
        overSafe: target > plan.safe,
        name: plan.name,
        plans: [plan],
      };
    });
  }

  const buckets = new Map();
  for (const plan of wavePlans) {
    const liveItem = inventory.find(inv => inv.uid === plan.uid) ?? plan.item;
    const key = `${refineToGroupKey(liveItem)}|t:${plan.target}|s:${plan.safe}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(plan);
  }

  const batches = [];
  for (const group of buckets.values()) {
    const target = group[0].target;
    const safe = group[0].safe;
    const overSafe = target > safe;
    const includeWorn = group.some(p => wornSet.has(p.uid));

    let canUseSameScope = group.length >= 2;
    if (canUseSameScope) {
      const anchorItem = inventory.find(inv => inv.uid === group[0].uid) ?? group[0].item;
      const anchorKey = refineToGroupKey(anchorItem);
      const selectedUids = new Set(group.map(p => p.uid));
      const matchingBagUids = inventory
        .filter(inv => {
          if (inv.unidentified || inv.broken || inv.locked) return false;
          if (!includeWorn && wornSet.has(inv.uid)) return false;
          if (refineToGroupKey(inv) !== anchorKey) return false;
          const isWorn = wornSet.has(inv.uid);
          const limit = Math.min(target, overSafe && (isWorn || group[0].canWear) ? 10 : safe);
          return (inv.refine ?? 0) < limit;
        })
        .map(inv => inv.uid);

      // Only batch with scope:"same" when EVERY matching unlocked item in bag is in our selected group.
      canUseSameScope = matchingBagUids.length === selectedUids.size &&
        matchingBagUids.every(uid => selectedUids.has(uid));
    }

    if (canUseSameScope) {
      batches.push({
        scope: "same",
        includeWorn,
        target,
        overSafe,
        name: group[0].name,
        plans: group,
      });
    } else {
      for (const plan of group) {
        batches.push({
          scope: "one",
          includeWorn: false,
          target: plan.target,
          overSafe: plan.target > plan.safe,
          name: plan.name,
          plans: [plan],
        });
      }
    }
  }
  return batches;
}

export function nextRefineToCommand(view, catalog, batch) {
  const inventory = view?.snapshot?.inventory ?? [];
  const activePlans = [];
  for (const plan of batch.plans) {
    const item = inventory.find(inv => inv.uid === plan.uid);
    if (!item) throw new Error(`找不到裝備 ${plan.name}（#${plan.uid}）。`);
    const current = equipmentPlan(view, catalog, item, batch.target, "bag", plan.mode);
    if (!current || current.item.itemId !== plan.item.itemId || current.method !== "refineTo") {
      throw new Error("裝備或角色狀態已變更。");
    }
    activePlans.push(current);
  }
  if (!activePlans.length) throw new Error("沒有可精練的裝備。");

  const firstStep = activePlans[0].steps[0];
  const [material, matName, , price = 0] = firstStep;
  const stack = inventory.find(inv => inv.itemId === material);
  if (!(stack?.qty >= 1)) throw new Error(`材料不足，缺少 ${matName}。`);
  if (stack.locked) throw new Error(`${matName} 已上鎖。`);
  if (view.snapshot.character.zeny < price) throw new Error("Zeny 不足。");

  const command = {
    type: "refineTo",
    uid: batch.plans[0].uid,
    target: batch.target,
    scope: batch.scope,
  };
  if (batch.scope === "same" && batch.includeWorn) command.includeWorn = true;
  if (batch.overSafe) command.overSafe = true;
  return guardedCommand(view, command);
}

export function applyRefineToResult(view, reply, batch) {
  const summary = reply?.refineTo ?? null;
  const inventory = view.snapshot.inventory;
  const reached = [];
  const broken = [];
  const pending = [];
  let fallbackAttempts = 0;

  for (const plan of batch.plans) {
    const updated = inventory.find(inv => inv.uid === plan.uid);
    if (!updated) {
      if (!batch.overSafe) throw new Error("安全精練不應損壞裝備，伺服器結果異常。");
      broken.push(plan);
      fallbackAttempts += Math.max(1, (plan.safe - plan.from) + 1);
      continue;
    }
    if (updated.itemId !== plan.item.itemId || updated.broken) {
      throw new Error("伺服器未確認預期精練結果。");
    }
    const nextRefine = updated.refine ?? 0;
    if (nextRefine < plan.from) throw new Error("伺服器未確認預期精練結果。");
    fallbackAttempts += nextRefine - plan.from;
    if (nextRefine >= batch.target) {
      reached.push({...plan, item: updated, from: nextRefine});
    } else {
      const advance = nextRefine - plan.from;
      pending.push({
        ...plan,
        item: updated,
        from: nextRefine,
        steps: plan.steps.slice(advance),
        rates: plan.rates.slice(advance),
      });
    }
  }

  const stop = summary?.stop ?? (pending.length ? "error" : "done");
  if (stop === "material" || stop === "zeny" || stop === "error") {
    throw new Error(summary?.reason ?? (stop === "zeny" ? "Zeny 不足。" : stop === "material" ? "材料不足。" : "快速精練未完成。"));
  }
  if (stop === "done" && pending.length > 0) {
    throw new Error("伺服器回報完成但仍有裝備未達目標精練值。");
  }
  const attempts = Number.isInteger(summary?.attempts) ? summary.attempts : fallbackAttempts;
  return {attempts, reached, broken, pending, stop, reason: summary?.reason ?? null};
}

// Remove the temporary item first so restoring an accessory uses its original slot.
export async function restoreEquipment(view, original, temporaryUid, catalog, send) {
  const equipment = view.snapshot.equipment;
  const temporarySlot = Object.keys(equipment).find(slot => equipment[slot] === temporaryUid);
  const unexpected = Object.keys(equipment).some(slot =>
    equipment[slot] != null && equipment[slot] !== temporaryUid && equipment[slot] !== original[slot]);
  if (unexpected) throw new Error("裝備欄已有其他變動。");
  if (temporarySlot) {
    view = await send(view, {type: "unequip", slot: temporarySlot});
    if (view.snapshot.equipment[temporarySlot] != null) throw new Error("暫時穿戴的防具未卸下。");
  }

  for (const [slot, uid] of Object.entries(original)) {
    if (uid == null || view.snapshot.equipment[slot] === uid) continue;
    const item = view.snapshot.inventory.find(item => item.uid === uid);
    if (!item) throw new Error("原裝備已不在背包。");
    const command = {type: "equip", uid};
    if (slot === "shield" && catalog.weaponIds.includes(item.itemId)) command.hand = "left";
    view = await send(view, command);
    if (view.snapshot.equipment[slot] !== uid) throw new Error("原裝備無法回到原本欄位。");
  }
  const slots = new Set([...Object.keys(view.snapshot.equipment), ...Object.keys(original)]);
  if ([...slots].some(slot => (view.snapshot.equipment[slot] ?? null) !== (original[slot] ?? null))) {
    throw new Error("原裝備欄位未完整還原。");
  }
  return view;
}
