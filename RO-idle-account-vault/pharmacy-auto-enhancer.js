/* global chrome */
(function (root) {
  "use strict";

  const MEDICINE_BOWL_ID = 7134;
  const STAR_CRUMB_ID = 1000;
  const ELEMENT_STONES = [
    { id: 994, key: "fire", fallback: "火靈原石" },
    { id: 995, key: "water", fallback: "水靈原石" },
    { id: 996, key: "wind", fallback: "風靈原石" },
    { id: 997, key: "earth", fallback: "地靈原石" },
  ];
  const ANVIL_BONUS = [
    [989, 1000],
    [988, 500],
    [987, 250],
    [986, 0],
  ];
  const MAKE_ARROW_SP = 10;
  const SHOP_MAX_QTY = 30000;
  const MANUAL_CRAFT_MAX = 100;
  const CRAFT_BATCH_MAX = 1000;
  const CRAFT_LOOP_MAX = 10000;
  const MAX_INVENTORY_SLOTS = 100;
  const RETRYABLE_CODES = new Set([
    "BUSY_CATCHING_UP",
    "SERVER_BUSY",
    "RATE_LIMITED",
    "REVISION_CONFLICT",
  ]);

  const BS_CATEGORY_META = [
    { id: "all", label: "全部", match: () => true },
    { id: "ore", label: "礦石", match: (sk) => sk === "BS_IRON" || sk === "BS_STEEL" || sk === "BS_ENCHANTEDSTONE" },
    { id: "BS_DAGGER", label: "短劍", match: (sk) => sk === "BS_DAGGER" },
    { id: "BS_SWORD", label: "單手劍", match: (sk) => sk === "BS_SWORD" },
    { id: "BS_TWOHANDSWORD", label: "雙手劍", match: (sk) => sk === "BS_TWOHANDSWORD" },
    { id: "BS_AXE", label: "斧", match: (sk) => sk === "BS_AXE" },
    { id: "BS_MACE", label: "鈍器", match: (sk) => sk === "BS_MACE" },
    { id: "BS_KNUCKLE", label: "拳套", match: (sk) => sk === "BS_KNUCKLE" },
    { id: "BS_SPEAR", label: "矛", match: (sk) => sk === "BS_SPEAR" },
  ];

  // Exact Kafra storage fee table matching playpq.com gameplay.ts STORAGE_FEES
  const KAFRA_STORAGE_FEES = {
    alberta: 50,
    aldebaran: 20,
    amatsu: 50,
    ayothaya: 50,
    comodo: 80,
    einbech: 40,
    einbroch: 50,
    geffen: 30,
    gonryun: 50,
    hugel: 40,
    izlude: 40,
    lighthalzen: 40,
    louyang: 50,
    moc_ruins: 90,
    morocc: 60,
    niflheim: 150,
    pay_arche: 90,
    payon: 60,
    prontera: 40,
    umbala: 80,
    yuno: 40,
    rachel: 40,
  };

  function hasKafraStorage(mapId) {
    return Object.prototype.hasOwnProperty.call(KAFRA_STORAGE_FEES, String(mapId || ""));
  }

  function merchantRate(lv) {
    const n = Math.max(0, Math.floor(Number(lv) || 0));
    return n > 0 ? 5 + n * 2 - (n === 10 ? 1 : 0) : 0;
  }

  function computeBuyUnitPrice(character, basePrice, noDiscount = false, grantedSkills = null) {
    const base = Math.max(0, Number(basePrice) || 0);
    if (base <= 0) return 0;
    if (noDiscount) return Math.max(1, Math.floor(base));
    const skills = character?.skills || {};
    const discLv = Math.max(
      Math.floor(Number(skills.MC_DISCOUNT) || 0),
      Math.floor(Number(grantedSkills?.MC_DISCOUNT) || 0)
    );
    const compLv = Math.floor(Number(skills.RG_COMPULSION) || 0);
    const rate = Math.max(merchantRate(discLv), compLv > 0 ? 5 + 4 * compLv : 0);
    return Math.max(1, Math.floor((base * (100 - rate)) / 100));
  }

  function computeSellUnitPrice(character, baseSell) {
    const base = Math.max(0, Number(baseSell) || 0);
    if (base <= 0) return 0;
    const rate = merchantRate(character?.skills?.MC_OVERCHARGE || 0);
    return Math.floor((base * (100 + rate)) / 100);
  }

  function getRecipeSpCost(recipe, skillLv = 1) {
    const spArr = recipe?.sp;
    if (Array.isArray(spArr) && spArr.length > 0) {
      const idx = Math.max(0, Math.min(spArr.length - 1, Math.floor(Number(skillLv) || 1) - 1));
      return Math.max(0, Math.floor(Number(spArr[idx]) || 0));
    }
    if (typeof spArr === "number" && Number.isFinite(spArr) && spArr > 0) return Math.max(0, Math.floor(spArr));
    if (recipe?.skill === "AM_PHARMACY") return 5;
    if (recipe?.skill === "AL_HOLYWATER") return 10;
    if (recipe?.skill === "ASC_CDP") return 50;
    if (recipe?.skill === "SA_CREATECON") return 30;
    return 0;
  }

  function getRequiredToolSpec(recipe, craftCatalog = null) {
    const skill = String(recipe?.skill || "");
    const items = craftCatalog?.items || {};
    if (skill === "AM_PHARMACY") {
      const tid = Number(craftCatalog?.toolId) || MEDICINE_BOWL_ID;
      return {
        buyItemId: tid,
        qualifyingIds: [tid],
        label: items[String(tid)]?.n || "藥缽",
      };
    }
    const itemLv = Math.floor(Number(recipe?.itemLv) || 0);
    const tools = Array.isArray(craftCatalog?.produceTools) ? craftCatalog.produceTools : [];
    if (itemLv === 21) {
      const hit = tools.find((t) => Number(t.lv) === 21);
      const tid = hit ? Number(hit.id) : 612;
      return {
        buyItemId: tid,
        qualifyingIds: [tid],
        label: hit?.n || items[String(tid)]?.n || "攜帶用熔礦爐",
      };
    }
    if (itemLv >= 1 && itemLv <= 3) {
      const matches = tools
        .filter((t) => Number(t.lv) >= itemLv && Number(t.lv) <= 3)
        .sort((a, b) => Number(a.lv) - Number(b.lv));
      if (matches.length) {
        return {
          buyItemId: Number(matches[0].id),
          qualifyingIds: matches.map((t) => Number(t.id)),
          label: `${itemLv} 級以上鐵鎚（買 ${matches[0].n}）`,
        };
      }
      const fallbackMap = { 1: [613, 614, 615], 2: [614, 615], 3: [615] };
      const qIds = fallbackMap[itemLv] || [613];
      return {
        buyItemId: qIds[0],
        qualifyingIds: qIds,
        label: items[String(qIds[0])]?.n || `${itemLv} 級鐵鎚`,
      };
    }
    return null;
  }

  function computePharmacyRateRaw(maker, itemId, roll) {
    const base = (maker.learningPotion || 0) * 50
      + (maker.skillLv || 0) * 300
      + (maker.jobLv || 0) * 20
      + Math.floor((maker.int || 0) / 2) * 10
      + (maker.dex || 0) * 10
      + (maker.luk || 0) * 10;
    if (itemId === 501 || itemId === 503 || itemId === 504) return base + roll * 10 + 2000;
    if (itemId === 970) return base + roll * 10 + 1000;
    if (itemId === 7135 || itemId === 7136 || itemId === 7137 || itemId === 7138) return base + roll * 10;
    if (itemId === 546) return base - Math.ceil(roll / 2) * 10;
    if (itemId === 547 || itemId === 7139) return base - roll * 10;
    return base;
  }

  function computePharmacyRateRange(snapshot, itemId) {
    const c = snapshot?.character;
    const d = snapshot?.derived;
    if (!c) return { min: 0, max: 0 };
    const total = d?.total || c.stats || {};
    const maker = {
      jobLv: Math.floor(Number(c.jobLv) || 1),
      int: Math.floor(Number(total.int) || 1),
      dex: Math.floor(Number(total.dex) || 1),
      luk: Math.floor(Number(total.luk) || 1),
      skillLv: Math.floor(Number(c.skills?.AM_PHARMACY) || 0),
      learningPotion: Math.floor(Number(c.skills?.AM_LEARNINGPOTION) || 0),
    };
    const r1 = computePharmacyRateRaw(maker, Number(itemId), 1);
    const r100 = computePharmacyRateRaw(maker, Number(itemId), 100);
    const clampPct = (v) => Math.max(0, Math.min(100, Math.floor(v / 100)));
    const a = clampPct(r1);
    const b = clampPct(r100);
    return { min: Math.min(a, b), max: Math.max(a, b) };
  }

  function computeProduceRateRange(snapshot, recipe, extra = {}) {
    if (!snapshot?.character || !recipe) return { min: 0, max: 0 };
    const skill = String(recipe.skill || "AM_PHARMACY");
    const itemId = Number(recipe.item);
    if (skill === "AM_PHARMACY") return computePharmacyRateRange(snapshot, itemId);
    if (skill === "AL_HOLYWATER" || skill === "SA_CREATECON" || itemId === STAR_CRUMB_ID) {
      return { min: 100, max: 100 };
    }
    const c = snapshot.character;
    const total = snapshot.derived?.total || c.stats || {};
    const dex = Math.floor(Number(total.dex) || 1);
    const luk = Math.floor(Number(total.luk) || 1);
    const clampPct = (v) => Math.max(0, Math.min(100, Math.floor(v / 100)));
    if (skill === "ASC_CDP") {
      const p = clampPct(2000 + 40 * dex + 20 * luk);
      return { min: p, max: p };
    }
    const jobLv = Math.floor(Number(c.jobLv) || 1);
    const skillLv = Math.floor(Number(c.skills?.[skill]) || 0);
    const weaponResearch = Math.floor(Number(c.skills?.BS_WEAPONRESEARCH) || 0);
    const oridecon = Math.floor(Number(c.skills?.BS_ORIDEOCON) || 0);
    let anvil = 0;
    for (const [aid, bonus] of ANVIL_BONUS) {
      if (countBagUsable(snapshot, aid) > 0) {
        anvil = bonus;
        break;
      }
    }
    const itemLv = Math.floor(Number(recipe.itemLv) || 0);
    const hasElement = extra?.element != null && Number(extra.element) > 0;
    const stars = Math.max(0, Math.min(3, Math.floor(Number(extra?.stars) || 0)));

    const calc = (roll) => {
      const base = jobLv * 20 + dex * 10 + luk * 10 + roll * 10;
      if (itemLv === 21) {
        return base + (itemId === 998 ? 4000 : itemId === 999 ? 3000 : 1000) + skillLv * 500;
      }
      const wLv = Math.max(1, itemLv);
      return base
        + Math.floor(4 / wLv) * 1000
        + skillLv * 500
        + weaponResearch * 100
        + (wLv >= 3 ? oridecon * 100 : 0)
        - (hasElement ? 2500 : 0)
        - stars * 1500
        + anvil;
    };
    const a = clampPct(calc(1));
    const b = clampPct(calc(100));
    return { min: Math.min(a, b), max: Math.max(a, b) };
  }

  function extractCommandView(body) {
    const view = body?.view && typeof body.view === "object" ? body.view : null;
    const snapshot = (view?.snapshot && typeof view.snapshot === "object")
      ? view.snapshot
      : (body?.snapshot && typeof body.snapshot === "object" ? body.snapshot : null);
    const storage = body?.storage && typeof body.storage === "object" ? body.storage : null;
    return { view, snapshot, storage };
  }

  function getEquippedUidSet(snapshot) {
    const set = new Set();
    const eq = snapshot?.equipment;
    if (eq && typeof eq === "object") {
      for (const uid of Object.values(eq)) {
        if (uid != null) set.add(uid);
      }
    }
    return set;
  }

  function getEquippedAmmoItemId(snapshot) {
    const ammoUid = snapshot?.equipment?.ammo;
    if (ammoUid == null) return null;
    const st = (Array.isArray(snapshot?.inventory) ? snapshot.inventory : []).find((x) => x && x.uid === ammoUid);
    return st ? Number(st.itemId) : null;
  }

  function countBagUsable(snapshot, itemId) {
    const id = Number(itemId);
    const worn = getEquippedUidSet(snapshot);
    let total = 0;
    for (const st of Array.isArray(snapshot?.inventory) ? snapshot.inventory : []) {
      if (!st || Number(st.itemId) !== id || st.locked || worn.has(st.uid)) continue;
      total += Math.max(0, Math.floor(Number(st.qty) || 0));
    }
    return total;
  }

  function countBagUsableAny(snapshot, itemIds) {
    const set = new Set((Array.isArray(itemIds) ? itemIds : []).map(Number));
    const worn = getEquippedUidSet(snapshot);
    let total = 0;
    for (const st of Array.isArray(snapshot?.inventory) ? snapshot.inventory : []) {
      if (!st || !set.has(Number(st.itemId)) || st.locked || worn.has(st.uid)) continue;
      total += Math.max(0, Math.floor(Number(st.qty) || 0));
    }
    return total;
  }

  function countStorageUsable(storage, itemId) {
    const id = Number(itemId);
    let total = 0;
    for (const st of Array.isArray(storage?.items) ? storage.items : []) {
      if (!st || Number(st.itemId) !== id || st.locked) continue;
      total += Math.max(0, Math.floor(Number(st.qty) || 0));
    }
    return total;
  }

  function countStorageUsableAny(storage, itemIds) {
    const set = new Set((Array.isArray(itemIds) ? itemIds : []).map(Number));
    let total = 0;
    for (const st of Array.isArray(storage?.items) ? storage.items : []) {
      if (!st || !set.has(Number(st.itemId)) || st.locked) continue;
      total += Math.max(0, Math.floor(Number(st.qty) || 0));
    }
    return total;
  }

  function countCartUsable(snapshot, itemId) {
    const id = Number(itemId);
    let total = 0;
    for (const st of Array.isArray(snapshot?.cart?.items) ? snapshot.cart.items : []) {
      if (!st || Number(st.itemId) !== id || st.locked) continue;
      total += Math.max(0, Math.floor(Number(st.qty) || 0));
    }
    return total;
  }

  function countCartUsableAny(snapshot, itemIds) {
    const set = new Set((Array.isArray(itemIds) ? itemIds : []).map(Number));
    let total = 0;
    for (const st of Array.isArray(snapshot?.cart?.items) ? snapshot.cart.items : []) {
      if (!st || !set.has(Number(st.itemId)) || st.locked) continue;
      total += Math.max(0, Math.floor(Number(st.qty) || 0));
    }
    return total;
  }

  function estimateCartWeight(snapshot, allWeights = null) {
    const cart = snapshot?.cart;
    if (!cart || typeof cart !== "object") {
      return { hasCart: false, cartWeight: 0, cartMaxWeight: 0, cartFreeWeight: 0, cartSlots: 0, cartMaxSlots: 100 };
    }
    const pushLv = Math.min(10, Math.max(1, Math.floor(Number(snapshot?.character?.skills?.MC_PUSHCART) || 10)));
    const cartMaxWeight = Math.max(1, Number(cart.maxWeight) || (800 * pushLv));
    let cartWeight = Number(cart.weight);
    if (!Number.isFinite(cartWeight)) {
      cartWeight = 0;
      for (const st of Array.isArray(cart.items) ? cart.items : []) {
        if (!st || !st.itemId || !(Number(st.qty) > 0)) continue;
        const w = Number(allWeights?.[String(st.itemId)] ?? 0);
        if (Number.isFinite(w)) cartWeight += w * Math.floor(Number(st.qty));
      }
    }
    const cartSlots = Array.isArray(cart.items) ? cart.items.length : 0;
    const cartMaxSlots = Math.max(1, Number(cart.maxSlots) || MAX_INVENTORY_SLOTS);
    return {
      hasCart: true,
      cartWeight,
      cartMaxWeight,
      cartFreeWeight: Math.max(0, cartMaxWeight - cartWeight),
      cartSlots,
      cartMaxSlots,
    };
  }

  function estimateBagWeight(snapshot, allWeights = null) {
    const d = snapshot?.derived || {};
    const weightMax = Math.max(1, Number(d.weightMax) || 2000);
    if (allWeights && typeof allWeights === "object" && Array.isArray(snapshot?.inventory)) {
      let w = 0;
      let knownAny = false;
      for (const st of snapshot.inventory) {
        if (!st || !st.itemId || !(Number(st.qty) > 0)) continue;
        const iw = Number(allWeights[String(st.itemId)]);
        if (Number.isFinite(iw)) {
          knownAny = true;
          w += iw * Math.floor(Number(st.qty));
        }
      }
      if (knownAny || snapshot.inventory.length === 0) {
        return { bagWeight: w, weightMax, weightPct: (w / weightMax) * 100 };
      }
    }
    const pct = Math.max(0, Number(snapshot?.weightPercent) || 0);
    return { bagWeight: (weightMax * pct) / 100, weightMax, weightPct: pct };
  }

  function selectCheapestReturnKafraTown(snapshot, fallbackTown = "aldebaran") {
    const saveMap = String(snapshot?.saveMap || "");
    if (saveMap && hasKafraStorage(saveMap)) return saveMap;
    const curMap = String(snapshot?.mapId || "");
    if (curMap && hasKafraStorage(curMap)) return curMap;
    return hasKafraStorage(fallbackTown) ? fallbackTown : "aldebaran";
  }

  function findPreCraftSubRecipe(recipe, craftCatalog, skills = null) {
    if (!recipe || recipe.skill !== "AM_PHARMACY") return null;
    const allProduce = Array.isArray(craftCatalog?.produceRecipes)
      ? craftCatalog.produceRecipes
      : (Array.isArray(craftCatalog?.recipes) ? craftCatalog.recipes.map((r) => ({ ...r, skill: "AM_PHARMACY" })) : []);
    const pharmLv = skills ? Math.floor(Number(skills.AM_PHARMACY) || 0) : 10;
    if (pharmLv < 1) return null;
    const byItem = new Map();
    for (const r of allProduce) {
      if (r && r.skill === "AM_PHARMACY" && Number(r.item) !== Number(recipe.item) && pharmLv >= (r.skillLv || 1)) {
        byItem.set(Number(r.item), r);
      }
    }
    for (const m of Array.isArray(recipe.mats) ? recipe.mats : []) {
      if (!(Number(m?.qty) > 0)) continue;
      const sub = byItem.get(Number(m.item));
      if (sub) {
        return {
          baseItemId: Number(m.item),
          basePerUnit: Math.max(1, Math.floor(Number(m.qty) || 1)),
          subRecipe: sub,
        };
      }
    }
    return null;
  }

  function pickBestShopForItem(shopInfo, currentMapId, preferredTowns = null, saveMapId = null) {
    if (!shopInfo || typeof shopInfo !== "object") return null;
    if (shopInfo.general && shopInfo.generalPrice != null) {
      return {
        general: true,
        town: null,
        townName: "通用商店",
        shop: undefined,
        shopName: "通用商店",
        price: Number(shopInfo.generalPrice),
        noDiscount: false,
      };
    }
    const list = Array.isArray(shopInfo.townShops) ? shopInfo.townShops : [];
    if (!list.length) return null;
    const cur = String(currentMapId || "");
    const inCurrent = list.find((s) => s.town === cur);
    if (inCurrent) return { general: false, ...inCurrent, shopName: inCurrent.name };
    const save = String(saveMapId || "");
    if (save) {
      const inSave = list.find((s) => s.town === save);
      if (inSave) return { general: false, ...inSave, shopName: inSave.name };
    }
    if (preferredTowns && preferredTowns.size > 0) {
      const inPref = list.find((s) => preferredTowns.has(s.town));
      if (inPref) return { general: false, ...inPref, shopName: inPref.name };
    }
    const priority = ["prontera", "aldebaran", "geffen", "alberta", "yuno"];
    for (const t of priority) {
      const hit = list.find((s) => s.town === t);
      if (hit) return { general: false, ...hit, shopName: hit.name };
    }
    const kafraHit = list.find((s) => hasKafraStorage(s.town));
    const chosen = kafraHit || list[0];
    return { general: false, ...chosen, shopName: chosen.name };
  }

  function normalizeSearchTokens(query) {
    return String(query || "")
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
  }

  function filterProduceRecipes(recipes, query, craftCatalog, options = {}) {
    const tokens = normalizeSearchTokens(query);
    const items = craftCatalog?.items || {};
    const skillCat = String(options.skillCat || "all");
    const catDef = BS_CATEGORY_META.find((c) => c.id === skillCat) || BS_CATEGORY_META[0];
    return (Array.isArray(recipes) ? recipes : []).filter((r) => {
      if (skillCat !== "all" && !catDef.match(r.skill)) return false;
      if (!tokens.length) return true;
      const parts = [
        r.name,
        String(r.item),
        r.skillName || "",
        r.skill || "",
        ...(Array.isArray(r.mats) ? r.mats.map((m) => items[String(m.item)]?.n || "") : []),
      ];
      const hay = parts.join(" ").toLowerCase();
      return tokens.every((tk) => hay.includes(tk));
    });
  }

  function filterArrowRecipes(arrowRecipes, query, snapshot, storage, craftCatalog, options = {}) {
    const tokens = normalizeSearchTokens(query);
    const shops = craftCatalog?.shops || {};
    const useStorage = options.useStorage !== false;
    const onlyAvailable = options.onlyAvailable !== false && tokens.length === 0;
    const scored = [];
    for (const r of Array.isArray(arrowRecipes) ? arrowRecipes : []) {
      const bag = countBagUsable(snapshot, r.source);
      const stored = useStorage && storage ? countStorageUsable(storage, r.source) : 0;
      const have = bag + stored;
      const shopBuyable = Boolean(shops[String(r.source)]);
      if (onlyAvailable && have <= 0 && !shopBuyable) continue;
      if (tokens.length) {
        const hay = [
          r.sourceName,
          String(r.source),
          ...(r.make || []).flatMap((m) => [m.name, String(m.itemId)]),
        ].join(" ").toLowerCase();
        if (!tokens.every((tk) => hay.includes(tk))) continue;
      }
      scored.push({ recipe: r, have, shopBuyable });
    }
    scored.sort((a, b) => {
      if ((b.have > 0) !== (a.have > 0)) return b.have > 0 ? 1 : -1;
      if (b.have !== a.have) return b.have - a.have;
      if (b.shopBuyable !== a.shopBuyable) return b.shopBuyable ? 1 : -1;
      return a.recipe.sourceName.localeCompare(b.recipe.sourceName, "zh-Hant");
    });
    return scored.map((x) => x.recipe);
  }

  function analyzeProduceRecipe(snapshot, storage, craftCatalog, recipe, targetQty, options = {}) {
    const normalizedRecipe = recipe?.skill ? recipe : { ...recipe, skill: "AM_PHARMACY", itemLv: 0 };
    const c = snapshot?.character || {};
    const skillLv = Math.floor(Number(c.skills?.[normalizedRecipe.skill]) || 1);
    const spCost = getRecipeSpCost(normalizedRecipe, skillLv);
    const isInstant = spCost === 0;
    const isWeapon = normalizedRecipe.itemLv >= 1 && normalizedRecipe.itemLv <= 3;
    const useStorage = options.useStorage !== false;
    const autoBuyShop = options.autoBuyShop !== false;
    const autoBuyManual = Boolean(options.autoBuyManual);
    const preCraftBase = Boolean(options.preCraftBase);
    const extraElement = isWeapon && options.element ? Number(options.element) : null;
    const maxStars = extraElement ? 2 : 3;
    const extraStars = isWeapon ? Math.max(0, Math.min(maxStars, Math.floor(Number(options.stars) || 0))) : 0;

    const maxQtyCap = useStorage ? CRAFT_LOOP_MAX : CRAFT_BATCH_MAX;
    const qty = Math.max(1, Math.min(maxQtyCap, Math.floor(Number(targetQty) || 1)));
    const itemMeta = craftCatalog?.items || {};
    const shopMeta = craftCatalog?.shops || {};
    const granted = snapshot?.derived?.grantedSkills || null;
    const currentMapId = String(snapshot?.mapId || "");
    const saveMapId = String(snapshot?.saveMap || "");

    const subMatch = preCraftBase ? findPreCraftSubRecipe(normalizedRecipe, craftCatalog, c.skills) : null;
    let preCraftInfo = null;

    // Build exact per-item demand map so shared mats (e.g. 7134 藥缽 across Stage 1 & Stage 2) merge cleanly!
    const demandList = [];
    const demandByKey = new Map();
    const addDemand = ({ itemId, qualifyingIds, needed, perUnit, isManual, isTool, customLabel, isPreCraftBase = false, preCraftQty = 0 }) => {
      const key = `${itemId}:${isManual ? "M" : "Q"}:${isPreCraftBase ? "B" : "N"}`;
      const existing = demandByKey.get(key);
      if (existing) {
        existing.needed += needed;
        existing.perUnit += perUnit;
        return;
      }
      const entry = {
        itemId,
        qualifyingIds: qualifyingIds || [itemId],
        needed,
        perUnit,
        isManual: Boolean(isManual),
        isTool: Boolean(isTool),
        customLabel: customLabel || null,
        isPreCraftBase: Boolean(isPreCraftBase),
        preCraftQty: Math.max(0, Math.floor(Number(preCraftQty) || 0)),
      };
      demandByKey.set(key, entry);
      demandList.push(entry);
    };

    const toolSpec = getRequiredToolSpec(normalizedRecipe, craftCatalog);
    for (const m of Array.isArray(normalizedRecipe.mats) ? normalizedRecipe.mats : []) {
      const mid = Number(m.item);
      const mQty = Math.max(0, Math.floor(Number(m.qty) || 0));
      if (subMatch && mid === subMatch.baseItemId && mQty > 0) {
        const baseBag = countBagUsable(snapshot, mid);
        const baseCart = snapshot?.cart && !snapshot?.vend ? countCartUsable(snapshot, mid) : 0;
        const baseStor = storage ? countStorageUsable(storage, mid) : 0;
        const haveBase = baseBag + baseCart + (useStorage ? baseStor : 0);
        const needBase = mQty * qty;
        const shortBase = Math.max(0, needBase - haveBase);
        preCraftInfo = {
          subRecipe: subMatch.subRecipe,
          baseItemId: mid,
          baseName: itemMeta[String(mid)]?.n || subMatch.subRecipe.name || `#${mid}`,
          basePerUnit: mQty,
          haveBase,
          needBase,
          preCraftQty: shortBase,
        };
        // Keep base potion as an informational row (never bought from shop when pre-crafting!)
        addDemand({
          itemId: mid,
          needed: needBase,
          perUnit: mQty,
          isManual: false,
          isTool: false,
          isPreCraftBase: true,
          preCraftQty: shortBase,
        });
        if (shortBase > 0) {
          for (const sm of Array.isArray(subMatch.subRecipe.mats) ? subMatch.subRecipe.mats : []) {
            const smId = Number(sm.item);
            const smQty = Math.max(0, Math.floor(Number(sm.qty) || 0));
            addDemand({
              itemId: smId,
              needed: smQty === 0 ? 1 : smQty * shortBase,
              perUnit: smQty,
              isManual: smQty === 0,
              isTool: false,
            });
          }
          const subTool = getRequiredToolSpec(subMatch.subRecipe, craftCatalog);
          if (subTool) {
            addDemand({
              itemId: subTool.buyItemId,
              qualifyingIds: subTool.qualifyingIds,
              needed: shortBase,
              perUnit: 1,
              isManual: false,
              isTool: true,
              customLabel: subTool.qualifyingIds.length > 1 ? subTool.label : null,
            });
          }
        }
        continue;
      }
      addDemand({
        itemId: mid,
        needed: mQty === 0 ? 1 : mQty * qty,
        perUnit: mQty,
        isManual: mQty === 0,
        isTool: false,
      });
    }
    if (toolSpec) {
      addDemand({
        itemId: toolSpec.buyItemId,
        qualifyingIds: toolSpec.qualifyingIds,
        needed: qty,
        perUnit: 1,
        isManual: false,
        isTool: true,
        customLabel: toolSpec.qualifyingIds.length > 1 ? toolSpec.label : null,
      });
    }
    if (extraElement) {
      addDemand({ itemId: extraElement, needed: qty, perUnit: 1, isManual: false, isTool: false });
    }
    if (extraStars > 0) {
      addDemand({ itemId: STAR_CRUMB_ID, needed: extraStars * qty, perUnit: extraStars, isManual: false, isTool: false });
    }

    const preferredTowns = new Set();
    for (const m of demandList) {
      if (m.isPreCraftBase) continue;
      const sh = shopMeta[String(m.itemId)];
      if (sh && !sh.general && Array.isArray(sh.townShops) && sh.townShops.length === 1) {
        preferredTowns.add(sh.townShops[0].town);
      }
    }

    const lines = [];
    let maxByFarmMats = null;
    let totalBuyZeny = 0;
    let totalBuyWeight = 0;
    let totalMaterialsWeight = 0;
    let missingManual = false;
    const missingFarmMats = [];
    let anyFromStorage = false;
    let manualInStorageOnly = false;
    const requiredTowns = new Set();

    for (const m of demandList) {
      const key = String(m.itemId);
      const info = itemMeta[key] || { n: `#${m.itemId}`, w: 0, buy: 0 };
      const bag = m.qualifyingIds.length > 1
        ? countBagUsableAny(snapshot, m.qualifyingIds)
        : countBagUsable(snapshot, m.itemId);
      const cart = snapshot?.cart && !snapshot?.vend
        ? (m.qualifyingIds.length > 1 ? countCartUsableAny(snapshot, m.qualifyingIds) : countCartUsable(snapshot, m.itemId))
        : 0;
      const stored = storage
        ? (m.qualifyingIds.length > 1 ? countStorageUsableAny(storage, m.qualifyingIds) : countStorageUsable(storage, m.itemId))
        : 0;
      const haveTotal = bag + cart + (useStorage ? stored : 0);
      const needed = m.needed;
      const weight = Number(info.w) || 0;

      if (m.isPreCraftBase) {
        // Carry only the already-existing base potions (up to needed); the rest will be brewed on-site from herbs!
        const existingUsed = Math.min(haveTotal, needed);
        totalMaterialsWeight += existingUsed * weight;
        if (useStorage && (bag + cart) < existingUsed && stored > 0) anyFromStorage = true;
        lines.push({
          itemId: m.itemId,
          qualifyingIds: m.qualifyingIds,
          name: info.n,
          weight,
          perUnit: m.perUnit,
          isManual: false,
          isTool: false,
          isPreCraftBase: true,
          preCraftQty: m.preCraftQty,
          bag,
          cart,
          stored,
          haveTotal,
          needed,
          shortfall: 0,
          shopBuyable: false,
          shopChoice: null,
          unitPrice: 0,
          willBuyQty: 0,
          subtotal: 0,
        });
        continue;
      }

      const shopChoice = pickBestShopForItem(shopMeta[key], currentMapId, preferredTowns, saveMapId);
      const shopBuyable = Boolean(shopChoice);
      const unitPrice = shopChoice
        ? computeBuyUnitPrice(c, shopChoice.price, shopChoice.noDiscount, granted)
        : 0;

      if (!m.isManual && !shopBuyable && m.perUnit > 0) {
        // For pre-craft herb mats, max craftable = existing base potions + floor(haveHerb / subMatPerUnit)
        const isSubOnlyMat = Boolean(
          preCraftInfo
          && subMatch.subRecipe.mats.some((sm) => Number(sm.item) === m.itemId && Number(sm.qty) > 0)
          && !normalizedRecipe.mats.some((rm) => Number(rm.item) === m.itemId && Number(rm.qty) > 0)
        );
        const cap = isSubOnlyMat
          ? Math.floor(preCraftInfo.haveBase / preCraftInfo.basePerUnit) + Math.floor(haveTotal / (m.perUnit * preCraftInfo.basePerUnit))
          : Math.floor(haveTotal / m.perUnit);
        maxByFarmMats = maxByFarmMats === null ? cap : Math.min(maxByFarmMats, cap);
      }

      if (m.isManual && bag < 1 && stored >= 1) manualInStorageOnly = true;
      if (!m.isManual && useStorage && (bag + cart) < needed && stored > 0) anyFromStorage = true;

      const shortfall = Math.max(0, needed - haveTotal);
      let willBuyQty = 0;
      if (shortfall > 0 && shopBuyable) {
        if (m.isManual) {
          if (autoBuyManual) willBuyQty = 1;
          else missingManual = true;
        } else if (autoBuyShop) {
          willBuyQty = shortfall;
        }
      } else if (shortfall > 0 && !shopBuyable) {
        if (m.isManual) missingManual = true;
        else missingFarmMats.push({ itemId: m.itemId, name: m.customLabel || info.n, shortfall, haveTotal, perUnit: m.perUnit });
      }

      const subtotal = willBuyQty * unitPrice;
      totalBuyZeny += subtotal;
      totalBuyWeight += willBuyQty * weight;
      if (!m.isManual) totalMaterialsWeight += needed * weight;
      if (willBuyQty > 0 && shopChoice && !shopChoice.general && shopChoice.town) {
        requiredTowns.add(shopChoice.town);
      }

      lines.push({
        itemId: m.itemId,
        qualifyingIds: m.qualifyingIds,
        name: m.customLabel || info.n,
        weight,
        perUnit: m.perUnit,
        isManual: m.isManual,
        isTool: m.isTool,
        isPreCraftBase: false,
        preCraftQty: 0,
        bag,
        cart,
        stored,
        haveTotal,
        needed,
        shortfall,
        shopBuyable,
        shopChoice,
        unitPrice,
        willBuyQty,
        subtotal,
      });
    }

    const weightInfo = estimateBagWeight(snapshot, null);
    const productWeight = Number(normalizedRecipe.weight) || 0;
    const peakAddedWeight = Math.max(totalMaterialsWeight, productWeight * qty);
    const heavyForSingleBag = (weightInfo.bagWeight + totalBuyWeight) >= weightInfo.weightMax * 0.48
      || peakAddedWeight >= weightInfo.weightMax * 0.45
      || qty > CRAFT_BATCH_MAX;

    const rate = computeProduceRateRange(snapshot, normalizedRecipe, { element: extraElement, stars: extraStars });
    const currentZeny = Math.max(0, Math.floor(Number(c.zeny) || 0));
    const zenyShortfall = Math.max(0, totalBuyZeny - currentZeny);

    return {
      recipe: normalizedRecipe,
      qty,
      spCost,
      isInstant,
      isWeapon,
      extra: { element: extraElement, stars: extraStars },
      preCraft: preCraftInfo,
      rate,
      lines,
      maxByFarmMats,
      missingManual,
      missingFarmMats,
      manualInStorageOnly,
      anyFromStorage,
      totalBuyZeny,
      currentZeny,
      zenyShortfall,
      totalBuyWeight,
      totalMaterialsWeight,
      heavyForSingleBag,
      requiredTowns: [...requiredTowns],
      hasAnyBuy: lines.some((l) => l.willBuyQty > 0),
      canCraftNow: !missingManual && missingFarmMats.length === 0 && zenyShortfall === 0
        && lines.every((l) => l.shortfall === 0 || l.willBuyQty >= l.shortfall),
    };
  }

  function analyzePharmacyRecipe(snapshot, storage, pharmacyCatalog, recipe, targetQty, options = {}) {
    return analyzeProduceRecipe(snapshot, storage, pharmacyCatalog, recipe, targetQty, options);
  }

  function analyzeArrowRecipe(snapshot, storage, craftCatalog, arrowRecipe, targetQty, options = {}) {
    const useStorage = options.useStorage !== false;
    const autoBuyShop = options.autoBuyShop !== false;
    const maxQtyCap = useStorage ? CRAFT_LOOP_MAX : CRAFT_BATCH_MAX;
    const qty = Math.max(1, Math.min(maxQtyCap, Math.floor(Number(targetQty) || 1)));
    const itemMeta = craftCatalog?.items || {};
    const shopMeta = craftCatalog?.shops || {};
    const c = snapshot?.character || {};
    const granted = snapshot?.derived?.grantedSkills || null;
    const currentMapId = String(snapshot?.mapId || "");

    const srcId = Number(arrowRecipe.source);
    const key = String(srcId);
    const info = itemMeta[key] || { n: arrowRecipe.sourceName || `#${srcId}`, w: 0, buy: 0 };
    const bag = countBagUsable(snapshot, srcId);
    const stored = storage ? countStorageUsable(storage, srcId) : 0;
    const haveTotal = useStorage ? (bag + stored) : bag;
    const shortfall = Math.max(0, qty - haveTotal);
    const shopChoice = pickBestShopForItem(shopMeta[key], currentMapId, null);
    const shopBuyable = Boolean(shopChoice);
    const unitPrice = shopChoice
      ? computeBuyUnitPrice(c, shopChoice.price, shopChoice.noDiscount, granted)
      : 0;
    const willBuyQty = shortfall > 0 && shopBuyable && autoBuyShop ? shortfall : 0;
    const subtotal = willBuyQty * unitPrice;
    const weight = Number(info.w) || 0;
    const totalBuyWeight = willBuyQty * weight;
    const currentZeny = Math.max(0, Math.floor(Number(c.zeny) || 0));
    const zenyShortfall = Math.max(0, subtotal - currentZeny);

    const equippedAmmoId = getEquippedAmmoItemId(snapshot);
    const outputs = (arrowRecipe.make || []).map((m) => ({
      ...m,
      totalQty: m.qty * qty,
      sellPrice: computeSellUnitPrice(c, m.sell),
      isEquippedAmmo: equippedAmmoId != null && Number(m.itemId) === equippedAmmoId,
    }));
    const quiverable = outputs.some((o) => o.quiverable && !o.isEquippedAmmo);
    const anyEquippedConflict = outputs.some((o) => o.isEquippedAmmo);

    const weightInfo = estimateBagWeight(snapshot, null);
    const outputWeight = outputs.reduce((acc, o) => acc + (Number(itemMeta[String(o.itemId)]?.w) || 0.1) * o.totalQty, 0);
    const heavyForSingleBag = (weightInfo.bagWeight + totalBuyWeight) >= weightInfo.weightMax * 0.48
      || outputWeight >= weightInfo.weightMax * 0.45
      || qty > CRAFT_BATCH_MAX;

    const line = {
      itemId: srcId,
      name: info.n,
      weight,
      perUnit: 1,
      isManual: false,
      isTool: false,
      bag,
      stored,
      haveTotal,
      needed: qty,
      shortfall,
      shopBuyable,
      shopChoice,
      unitPrice,
      willBuyQty,
      subtotal,
    };

    return {
      recipe: arrowRecipe,
      qty,
      spCost: MAKE_ARROW_SP,
      line,
      lines: [line],
      outputs,
      quiverable,
      equippedAmmoId,
      anyEquippedConflict,
      maxByFarmMats: shopBuyable ? null : haveTotal,
      totalBuyZeny: subtotal,
      currentZeny,
      zenyShortfall,
      totalBuyWeight,
      heavyForSingleBag,
      anyFromStorage: useStorage && bag < qty && stored > 0,
      hasAnyBuy: willBuyQty > 0,
      canCraftNow: zenyShortfall === 0 && (shortfall === 0 || willBuyQty >= shortfall),
    };
  }

  function planPharmacyShoppingRoute(analysis, currentMapId, townsMap = {}, saveMapId = "") {
    const buys = (analysis?.lines || []).filter((l) => l.willBuyQty > 0 && l.shopChoice);
    if (!buys.length) return [];

    const cur = String(currentMapId || "");
    const save = String(saveMapId || "");
    const isCurTown = Boolean(townsMap[cur]) || hasKafraStorage(cur);
    const isSaveTown = Boolean(save && (townsMap[save] || hasKafraStorage(save)));
    const townBuckets = new Map();
    const generalItems = [];

    for (const line of buys) {
      const entry = {
        itemId: line.itemId,
        name: line.name,
        qty: line.willBuyQty,
        weight: line.weight,
        shop: line.shopChoice.general ? undefined : line.shopChoice.shop,
        shopName: line.shopChoice.shopName,
        unitPrice: line.unitPrice,
        subtotal: line.subtotal,
        isManual: line.isManual,
        general: Boolean(line.shopChoice.general),
      };
      if (line.shopChoice.general) {
        generalItems.push(entry);
      } else {
        const t = String(line.shopChoice.town);
        if (!townBuckets.has(t)) townBuckets.set(t, []);
        townBuckets.get(t).push(entry);
      }
    }

    const townOrder = [...townBuckets.keys()].sort((a, b) => {
      if (a === cur) return -1;
      if (b === cur) return 1;
      if (a === save) return -1;
      if (b === save) return 1;
      const pref = ["prontera", "aldebaran", "geffen", "alberta", "yuno"];
      const ia = pref.indexOf(a);
      const ib = pref.indexOf(b);
      if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
      return a.localeCompare(b);
    });

    const stops = [];
    if (generalItems.length) {
      if (isCurTown && townOrder[0] === cur) {
        stops.push({
          town: cur,
          townName: townsMap[cur] || cur,
          needWarp: false,
          items: [...generalItems, ...townBuckets.get(cur)],
        });
        townOrder.shift();
      } else if (isCurTown) {
        stops.push({
          town: cur,
          townName: townsMap[cur] || cur,
          needWarp: false,
          items: [...generalItems],
        });
      } else if (townOrder.length > 0) {
        const firstTown = townOrder.shift();
        stops.push({
          town: firstTown,
          townName: townsMap[firstTown] || firstTown,
          needWarp: firstTown !== cur,
          items: [...generalItems, ...townBuckets.get(firstTown)],
        });
      } else {
        // Free warp to saveMap if it's a town!
        const fallbackTown = isSaveTown ? save : (townsMap.aldebaran ? "aldebaran" : "prontera");
        stops.push({
          town: fallbackTown,
          townName: townsMap[fallbackTown] || fallbackTown,
          needWarp: fallbackTown !== cur,
          items: [...generalItems],
        });
      }
    }

    for (const t of townOrder) {
      stops.push({
        town: t,
        townName: townsMap[t] || t,
        needWarp: t !== cur,
        items: townBuckets.get(t),
      });
    }
    return stops;
  }

  function computeWeightSafeBuyChunk(itemWeight, remainingQty, currentWeight, weightMax, maxPct = 0.85) {
    const rem = Math.max(0, Math.floor(Number(remainingQty) || 0));
    if (rem <= 0) return 0;
    const w = Math.max(0, Number(itemWeight) || 0);
    if (w <= 0) return Math.min(rem, SHOP_MAX_QTY);
    const capWeight = Math.max(0, Number(weightMax) || 2000) * Math.max(0.1, Math.min(0.98, maxPct));
    const freeWeight = Math.max(0, capWeight - Math.max(0, Number(currentWeight) || 0));
    const maxByWeight = Math.floor(freeWeight / w);
    return Math.min(rem, SHOP_MAX_QTY, Math.max(0, maxByWeight));
  }

  function computeBlacksmithCraftChunk(snapshot, analysis, remainingQty, allWeights = null) {
    const rem = Math.max(0, Math.floor(Number(remainingQty) || 0));
    if (rem <= 0) return 0;
    const recipe = analysis.recipe;
    const isEquip = recipe.category === "equipment" || (recipe.itemLv >= 1 && recipe.itemLv <= 3);
    const invCount = Array.isArray(snapshot?.inventory) ? snapshot.inventory.length : 0;
    const freeSlots = Math.max(0, MAX_INVENTORY_SLOTS - invCount - 3);
    let maxBySlots = isEquip ? freeSlots : CRAFT_BATCH_MAX;
    if (isEquip && maxBySlots <= 0) return 0;

    const wInfo = estimateBagWeight(snapshot, allWeights);
    const freeW = Math.max(0, wInfo.weightMax * 0.92 - wInfo.bagWeight);
    const matsPerUnitW = analysis.lines
      .filter((l) => !l.isManual)
      .reduce((acc, l) => acc + l.weight * l.perUnit, 0);
    const prodW = Number(recipe.weight) || 0;
    const peakPerUnitW = Math.max(matsPerUnitW, prodW);
    const maxByWeight = peakPerUnitW > 0 ? Math.floor(freeW / peakPerUnitW) : CRAFT_BATCH_MAX;
    return Math.min(rem, CRAFT_BATCH_MAX, maxBySlots, Math.max(0, maxByWeight));
  }

  function computeCartCarryCapacity(snapshot, analysis, allWeights = null, options = {}) {
    const keepBagUnder50 = options.keepBagUnder50 !== false;
    const bagCapPct = keepBagUnder50 ? 0.48 : 0.92;
    const wInfo = estimateBagWeight(snapshot, allWeights);
    const cInfo = estimateCartWeight(snapshot, allWeights);
    const matIds = new Set(
      (analysis?.lines || [])
        .filter((l) => !l.isManual)
        .flatMap((l) => l.qualifyingIds || [l.itemId])
    );
    const qty = Math.max(1, Number(analysis?.qty) || 1);
    const totalNeededWeight = Number.isFinite(Number(analysis?.totalMaterialsWeight))
      ? Number(analysis.totalMaterialsWeight)
      : (analysis?.lines || []).filter((l) => !l.isManual).reduce((acc, l) => acc + l.weight * l.needed, 0);
    const perUnitMatWeight = totalNeededWeight / qty;

    // Weight already occupied by THIS recipe's materials in bag + cart (reclaimable for this trip)
    let matInBagW = 0;
    for (const st of Array.isArray(snapshot?.inventory) ? snapshot.inventory : []) {
      if (!st || !matIds.has(Number(st.itemId)) || st.locked) continue;
      const w = Number(allWeights?.[String(st.itemId)] ?? 0);
      if (w > 0) matInBagW += w * Math.floor(Number(st.qty) || 0);
    }
    let matInCartW = 0;
    for (const st of Array.isArray(snapshot?.cart?.items) ? snapshot.cart.items : []) {
      if (!st || !matIds.has(Number(st.itemId)) || st.locked) continue;
      const w = Number(allWeights?.[String(st.itemId)] ?? 0);
      if (w > 0) matInCartW += w * Math.floor(Number(st.qty) || 0);
    }

    const nonMatBagW = Math.max(0, wInfo.bagWeight - matInBagW);
    const nonMatCartW = Math.max(0, cInfo.cartWeight - matInCartW);
    const bagBudget = Math.max(0, wInfo.weightMax * bagCapPct - nonMatBagW);
    const cartBudget = cInfo.hasCart ? Math.max(0, cInfo.cartMaxWeight - nonMatCartW) : 0;
    const totalCarryBudget = bagBudget + cartBudget;
    const maxUnits = perUnitMatWeight > 0 ? Math.floor(totalCarryBudget / perUnitMatWeight) : CRAFT_LOOP_MAX;
    return {
      hasCart: cInfo.hasCart,
      cartWeight: cInfo.cartWeight,
      cartMaxWeight: cInfo.cartMaxWeight,
      cartFreeWeight: cInfo.cartFreeWeight,
      bagWeight: wInfo.bagWeight,
      weightMax: wInfo.weightMax,
      bagBudget,
      cartBudget,
      totalCarryBudget,
      perUnitMatWeight,
      totalNeededWeight,
      maxUnits: Math.max(0, Math.min(CRAFT_LOOP_MAX, maxUnits)),
      fitsSingleTrip: totalNeededWeight <= totalCarryBudget,
    };
  }

  function planCartRefillTakes(snapshot, analysis, batchQty) {
    const qty = Math.max(1, Math.floor(Number(batchQty) || 1));
    const cartItems = Array.isArray(snapshot?.cart?.items) ? snapshot.cart.items : [];
    const takes = [];
    for (const line of analysis?.lines || []) {
      const needTotal = line.isManual ? 1 : line.perUnit * qty;
      const qIds = Array.isArray(line.qualifyingIds) && line.qualifyingIds.length ? line.qualifyingIds : [line.itemId];
      const bagHave = qIds.length > 1 ? countBagUsableAny(snapshot, qIds) : countBagUsable(snapshot, line.itemId);
      let short = Math.max(0, needTotal - bagHave);
      if (short <= 0) continue;
      for (const id of qIds) {
        if (short <= 0) break;
        for (const st of cartItems) {
          if (!st || Number(st.itemId) !== Number(id) || st.locked || !(st.qty > 0)) continue;
          const take = Math.min(Math.floor(Number(st.qty)), short);
          if (take > 0) {
            takes.push({ uid: st.uid, qty: take, itemId: Number(id), name: line.name });
            short -= take;
            if (short <= 0) break;
          }
        }
      }
    }
    return takes;
  }

  function findBagSpPotionStack(snapshot, itemSupplyMeta = null) {
    const inv = Array.isArray(snapshot?.inventory) ? snapshot.inventory : [];
    const worn = getEquippedUidSet(snapshot);
    const configured = Array.isArray(snapshot?.config?.spPotion?.items)
      ? snapshot.config.spPotion.items.map(Number)
      : [];
    for (const pid of configured) {
      const hit = inv.find((st) => st && Number(st.itemId) === pid && !st.locked && !worn.has(st.uid) && st.qty > 0);
      if (hit) {
        return { uid: hit.uid, itemId: pid, name: itemSupplyMeta?.[String(pid)]?.n || `#${pid}` };
      }
    }
    if (itemSupplyMeta && typeof itemSupplyMeta === "object") {
      for (const st of inv) {
        if (!st || st.locked || worn.has(st.uid) || !(st.qty > 0)) continue;
        const meta = itemSupplyMeta[String(st.itemId)];
        if (Array.isArray(meta?.u) && meta.u.includes("sp")) {
          return { uid: st.uid, itemId: Number(st.itemId), name: meta.n || `#${st.itemId}` };
        }
      }
    }
    return null;
  }

  function computeManualProduceLimit(snapshot, recipe, craftCatalog, extra = {}) {
    const c = snapshot?.character || {};
    const skills = c.skills || {};
    const skillLv = Number(skills[recipe?.skill] || 1);
    const spCost = getRecipeSpCost(recipe, skillLv);
    const curSp = Math.max(0, Math.floor(Number(c.sp) || 0));
    const isWeapon = Number(recipe?.itemLv || 0) >= 1 && Number(recipe?.itemLv || 0) <= 3;
    const elemStone = isWeapon && extra?.element
      ? ELEMENT_STONES.find((s) => s.id === Number(extra.element) || s.key === extra.element) || null
      : null;
    const extraElement = elemStone ? elemStone.id : null;
    const extraStars = isWeapon ? Math.max(0, Math.min(3, Math.floor(Number(extra?.stars) || 0))) : 0;
    const singleOnly = Boolean(isWeapon && (extraElement || extraStars > 0));

    if (!recipe || !snapshot?.character) {
      return { maxQty: 0, bagMatMax: 0, spMax: 0, singleOnly, spCost, curSp, reason: "缺少角色或配方資料" };
    }
    if (snapshot.activity === "dead") {
      return { maxQty: 0, bagMatMax: 0, spMax: 0, singleOnly, spCost, curSp, reason: "角色處於死亡狀態" };
    }

    const itemMeta = craftCatalog?.items || {};
    let bagMatMax = MANUAL_CRAFT_MAX;
    let missingName = "";

    for (const m of (Array.isArray(recipe.mats) ? recipe.mats : [])) {
      const id = Number(m.item);
      const perUnit = Number(m.qty) || 0;
      const bag = countBagUsable(snapshot, id);
      if (perUnit === 0) {
        if (bag < 1) {
          bagMatMax = 0;
          if (!missingName) missingName = itemMeta[String(id)]?.n || `#${id}`;
        }
      } else {
        const can = Math.floor(bag / perUnit);
        if (can < bagMatMax) {
          bagMatMax = can;
          if (can === 0 && !missingName) missingName = itemMeta[String(id)]?.n || `#${id}`;
        }
      }
    }

    const toolSpec = getRequiredToolSpec(recipe, craftCatalog);
    if (toolSpec) {
      const toolBag = toolSpec.qualifyingIds.length > 1
        ? countBagUsableAny(snapshot, toolSpec.qualifyingIds)
        : countBagUsable(snapshot, toolSpec.buyItemId);
      if (toolBag < bagMatMax) {
        bagMatMax = toolBag;
        if (toolBag === 0 && !missingName) missingName = toolSpec.label;
      }
    }

    if (elemStone) {
      const stoneBag = countBagUsable(snapshot, elemStone.id);
      if (stoneBag < bagMatMax) {
        bagMatMax = stoneBag;
        if (stoneBag === 0 && !missingName) missingName = itemMeta[String(elemStone.id)]?.n || elemStone.fallback;
      }
    }
    if (extraStars > 0) {
      const starBag = countBagUsable(snapshot, STAR_CRUMB_ID);
      const canStar = Math.floor(starBag / extraStars);
      if (canStar < bagMatMax) {
        bagMatMax = canStar;
        if (canStar === 0 && !missingName) missingName = itemMeta[String(STAR_CRUMB_ID)]?.n || "星星的角";
      }
    }

    const spMax = spCost > 0 ? Math.floor(curSp / spCost) : MANUAL_CRAFT_MAX;
    const cap = singleOnly ? 1 : MANUAL_CRAFT_MAX;
    const maxQty = Math.max(0, Math.min(cap, bagMatMax, spMax));

    let reason = "";
    if (maxQty === 0) {
      if (bagMatMax <= 0) reason = missingName ? `背包缺少「${missingName}」` : "背包材料或工具不足";
      else if (spMax <= 0) reason = `SP 不足（需 ${spCost}，現有 ${curSp}）`;
    }
    return { maxQty, bagMatMax, spMax, singleOnly, spCost, curSp, reason };
  }

  function computeManualArrowLimit(snapshot, arrowRecipe) {
    const c = snapshot?.character || {};
    const curSp = Math.max(0, Math.floor(Number(c.sp) || 0));
    const spCost = MAKE_ARROW_SP;
    if (!arrowRecipe || !snapshot?.character) {
      return { maxQty: 0, bagMatMax: 0, spMax: 0, spCost, curSp, reason: "缺少角色或箭矢配方資料" };
    }
    if (snapshot.activity === "dead") {
      return { maxQty: 0, bagMatMax: 0, spMax: 0, spCost, curSp, reason: "角色處於死亡狀態" };
    }
    const bagMatMax = countBagUsable(snapshot, arrowRecipe.source);
    const spMax = Math.floor(curSp / spCost);
    const maxQty = Math.max(0, Math.min(MANUAL_CRAFT_MAX, bagMatMax, spMax));
    let reason = "";
    if (maxQty === 0) {
      if (bagMatMax <= 0) reason = `背包沒有「${arrowRecipe.sourceName || `#${arrowRecipe.source}`}」`;
      else if (spMax <= 0) reason = `SP 不足（需 ${spCost}，現有 ${curSp}）`;
    }
    return { maxQty, bagMatMax, spMax, spCost, curSp, reason };
  }

  function normalizeCraftLegendTitle(text) {
    return String(text || "").replace(/^[▶▼▸▾]\s*/, "").trim();
  }

  function findCraftGroupsInDoc(doc) {
    let produce = null;
    let arrow = null;
    if (!doc?.querySelectorAll) return { produce, arrow };
    for (const g of doc.querySelectorAll(".xp-group")) {
      if (g.dataset?.pqPharm) continue;
      if (g.closest?.('[role="dialog"]')) continue;
      const leg = g.querySelector(":scope > .legend, :scope > legend");
      if (!leg) continue;
      const t = normalizeCraftLegendTitle(leg.textContent);
      if (t !== "製作" && t !== "製作箭矢") continue;
      // Exclude item-lookup info boxes (which list craft recipes as <div> rows without a <ul>)
      const hasCraftList = Boolean(g.querySelector(":scope > ul, :scope > .pq-pharm-box"));
      if (!hasCraftList) continue;
      if (t === "製作" && !produce) produce = { group: g, legend: leg };
      else if (t === "製作箭矢" && !arrow) arrow = { group: g, legend: leg };
    }
    return { produce, arrow };
  }

  const exported = {
    MEDICINE_BOWL_ID,
    STAR_CRUMB_ID,
    ELEMENT_STONES,
    ANVIL_BONUS,
    MAKE_ARROW_SP,
    SHOP_MAX_QTY,
    MANUAL_CRAFT_MAX,
    CRAFT_BATCH_MAX,
    CRAFT_LOOP_MAX,
    KAFRA_STORAGE_FEES,
    hasKafraStorage,
    selectCheapestReturnKafraTown,
    findPreCraftSubRecipe,
    computeBuyUnitPrice,
    computeSellUnitPrice,
    getRecipeSpCost,
    getRequiredToolSpec,
    computePharmacyRateRange,
    computeProduceRateRange,
    extractCommandView,
    countBagUsable,
    countBagUsableAny,
    countStorageUsable,
    countStorageUsableAny,
    countCartUsable,
    countCartUsableAny,
    estimateCartWeight,
    computeCartCarryCapacity,
    planCartRefillTakes,
    findBagSpPotionStack,
    pickBestShopForItem,
    filterProduceRecipes,
    filterArrowRecipes,
    analyzeProduceRecipe,
    analyzePharmacyRecipe,
    analyzeArrowRecipe,
    planPharmacyShoppingRoute,
    computeWeightSafeBuyChunk,
    computeBlacksmithCraftChunk,
    computeManualProduceLimit,
    computeManualArrowLimit,
    normalizeCraftLegendTitle,
    findCraftGroupsInDoc,
  };

  root.PQPharmacyAutoEnhancer = exported;
  root.PQCraftAutoEnhancer = exported;
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  }

  if (typeof document === "undefined" || typeof window === "undefined" || !root.chrome?.runtime?.getURL) {
    return;
  }
  if (!/^https:\/\/playpq\.com$/i.test(window.location.origin)) {
    return;
  }

  let craftCatalogCache = null;
  let allWeightsCache = null;
  let itemSupplyMetaCache = null;
  let mapNameById = new Map();
  let catalogLoading = null;
  let catalogForceTried = false;
  let liveSnapshot = null;
  let liveCharId = null;
  let liveStorage = null;
  let storageLoading = false;
  let storageFetchedCharId = null;
  let partyMembers = [];
  let partyLoading = false;
  let partyFetchedCharId = null;
  const charIdByName = new Map();
  let snapshotFetchInflight = null;
  let enhancing = false;
  let scheduleTimer = 0;

  // Produce panel state
  let prodMode = "town"; // "town" | "cart_field"
  let prodSearch = "";
  let prodSkillCat = "all";
  let selectedProduceId = null;
  let prodTargetQty = 10;
  let prodExtraElement = null;
  let prodExtraStars = 0;
  let prodAutoBuyShop = true;
  let prodAutoBuyManual = false;
  let prodPreCraftBase = false;
  let prodUseStorage = true;
  let prodSelfBuffs = false;
  let prodReturnOrigin = false;
  let prodShowNative = false;
  let prodStatusNotice = null;
  let prodRunLog = [];

  // Pushcart + Teammate Map state
  let cartTargetMapId = "";
  let cartKeepBagUnder50 = true;
  let cartAutoStartField = false;
  let cartAutoDrinkSp = true;
  let cartAutoDepositAfter = true;

  // Arrow panel state
  let arrowSearch = "";
  let arrowOnlyAvail = true;
  let selectedArrowSource = null;
  let arrowTargetQty = 50;
  let arrowAutoBuyShop = true;
  let arrowUseStorage = true;
  let arrowQuiver = false;
  let arrowSelfBuffs = false;
  let arrowReturnOrigin = false;
  let arrowSellIds = [];
  let arrowShowNative = false;
  let arrowStatusNotice = null;
  let arrowRunLog = [];

  let runningKind = null; // null | "produce" | "arrow"
  let abortRequested = false;

  async function ensureCatalog(forceRefresh = false) {
    if (!forceRefresh && craftCatalogCache?.produceRecipes && craftCatalogCache?.arrowRecipes) return true;
    if (catalogLoading) return catalogLoading;
    catalogLoading = (async () => {
      try {
        let res = await chrome.runtime.sendMessage({
          type: "ro-vault:get-catalogs",
          keys: ["craftCatalog", "pharmacyCatalog", "toolsCatalog", "dropCatalog", "itemSupplyMeta"],
          ...(forceRefresh ? { forceRefresh: true } : {}),
        });
        let ccat = res?.ok && res.catalogs?.craftCatalog?.produceRecipes ? res.catalogs.craftCatalog : null;
        let weights = res?.ok && res.catalogs?.toolsCatalog?.weights ? res.catalogs.toolsCatalog.weights : null;
        let dropCat = res?.ok && res.catalogs?.dropCatalog ? res.catalogs.dropCatalog : null;
        let supplyMeta = res?.ok && res.catalogs?.itemSupplyMeta ? res.catalogs.itemSupplyMeta : null;
        if (!ccat && !catalogForceTried) {
          catalogForceTried = true;
          res = await chrome.runtime.sendMessage({
            type: "ro-vault:get-catalogs",
            keys: ["craftCatalog", "pharmacyCatalog", "toolsCatalog", "dropCatalog", "itemSupplyMeta"],
            forceRefresh: true,
          });
          ccat = res?.ok && res.catalogs?.craftCatalog?.produceRecipes ? res.catalogs.craftCatalog : ccat;
          weights = res?.ok && res.catalogs?.toolsCatalog?.weights ? res.catalogs.toolsCatalog.weights : weights;
          dropCat = res?.ok && res.catalogs?.dropCatalog ? res.catalogs.dropCatalog : dropCat;
          supplyMeta = res?.ok && res.catalogs?.itemSupplyMeta ? res.catalogs.itemSupplyMeta : supplyMeta;
        }
        if (!ccat && res?.ok && res.catalogs?.pharmacyCatalog?.recipes) {
          const pc = res.catalogs.pharmacyCatalog;
          ccat = {
            toolId: pc.toolId || MEDICINE_BOWL_ID,
            produceTools: [],
            quiverArrows: [],
            produceRecipes: pc.recipes.map((r) => ({ ...r, skill: "AM_PHARMACY", skillName: "配藥", itemLv: 0, sp: [5], category: "consumable" })),
            arrowRecipes: [],
            items: pc.items || {},
            shops: pc.shops || {},
            towns: pc.towns || {},
          };
        }
        if (ccat) craftCatalogCache = ccat;
        if (weights) allWeightsCache = weights;
        if (supplyMeta) itemSupplyMetaCache = supplyMeta;
        mapNameById = new Map();
        if (ccat?.towns) {
          for (const [mid, mname] of Object.entries(ccat.towns)) mapNameById.set(String(mid), String(mname));
        }
        if (Array.isArray(dropCat?.maps)) {
          for (const row of dropCat.maps) {
            if (Array.isArray(row) && row.length >= 2) mapNameById.set(String(row[0]), String(row[1]));
          }
        }
      } catch {}
      return Boolean(craftCatalogCache);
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
    if (!res.ok) throw new Error(`無法讀取角色狀態（HTTP ${res.status}）`);
    const data = await res.json();
    const { snapshot } = extractCommandView(data);
    if (!snapshot?.character) throw new Error("伺服器未回傳角色快照");
    liveSnapshot = snapshot;
    liveCharId = String(charId);
    return snapshot;
  }

  async function fetchFreshStorage(silent = false) {
    if (storageLoading) return liveStorage;
    storageLoading = true;
    try {
      const res = await fetch("/api/storage", {
        credentials: "same-origin",
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) {
        if (!silent) throw new Error(`無法讀取倉庫資料（HTTP ${res.status}）`);
        return liveStorage;
      }
      const data = await res.json();
      if (data?.storage && typeof data.storage === "object") {
        liveStorage = data.storage;
        storageFetchedCharId = liveCharId || "__loaded__";
      }
      return liveStorage;
    } finally {
      storageLoading = false;
    }
  }

  async function fetchPartyMembers(silent = false) {
    if (partyLoading) return partyMembers;
    partyLoading = true;
    try {
      const cid = await resolveActiveCharId();
      if (!cid) return partyMembers;
      const res = await fetch(`/api/characters/${encodeURIComponent(cid)}/party`, {
        credentials: "same-origin",
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        if (!silent) throw new Error(`無法讀取隊伍資訊（HTTP ${res.status}）`);
        return partyMembers;
      }
      const data = await res.json();
      const myName = String(liveSnapshot?.character?.name || "");
      const members = Array.isArray(data?.party?.members) ? data.party.members : [];
      partyMembers = members
        .filter((m) => m && String(m.id) !== String(cid) && String(m.name || "") !== myName && m.mapId)
        .map((m) => ({
          id: String(m.id),
          name: String(m.name || `#${m.id}`),
          mapId: String(m.mapId),
          mapName: mapNameById.get(String(m.mapId)) || String(m.mapId),
          running: Boolean(m.running),
          baseLv: Number(m.baseLv) || 0,
        }));
      partyFetchedCharId = cid;
      if (!cartTargetMapId && partyMembers.length > 0) {
        cartTargetMapId = partyMembers[0].mapId;
      }
      return partyMembers;
    } catch (err) {
      if (!silent) throw err;
      return partyMembers;
    } finally {
      partyLoading = false;
    }
  }

  async function packBagItemIntoCart(charId, itemId, maxQty = Infinity) {
    if (!liveSnapshot?.cart || liveSnapshot?.vend) return { ok: true, packed: 0 };
    const worn = getEquippedUidSet(liveSnapshot);
    const cInfo = estimateCartWeight(liveSnapshot, allWeightsCache);
    const w = Number(allWeightsCache?.[String(itemId)] ?? craftCatalogCache?.items?.[String(itemId)]?.w ?? 0);
    let freeCartW = cInfo.cartFreeWeight;
    const items = [];
    let left = maxQty;
    for (const st of Array.isArray(liveSnapshot?.inventory) ? liveSnapshot.inventory : []) {
      if (!st || Number(st.itemId) !== Number(itemId) || st.locked || worn.has(st.uid) || !(st.qty > 0)) continue;
      const byWeight = w > 0 ? Math.floor(freeCartW / w) : Math.floor(Number(st.qty));
      const take = Math.min(Math.floor(Number(st.qty)), left, Math.max(0, byWeight));
      if (take > 0) {
        items.push({ uid: st.uid, qty: take });
        left -= take;
        freeCartW -= take * w;
        if (left <= 0 || freeCartW < w) break;
      }
    }
    if (!items.length) return { ok: true, packed: 0 };
    const r = await sendCharacterCommand(charId, { type: "cartPutMany", items });
    if (!r.ok) return { ok: false, error: r.error };
    if (!r.snapshot?.character) await fetchFreshSnapshot(charId);
    return { ok: true, packed: items.reduce((a, x) => a + x.qty, 0) };
  }

  async function packRecipeMatsFromBagToCart(charId, matIdSet, excludeManualIds) {
    if (!liveSnapshot?.cart || liveSnapshot?.vend) return 0;
    const worn = getEquippedUidSet(liveSnapshot);
    const cInfo = estimateCartWeight(liveSnapshot, allWeightsCache);
    let freeCartW = cInfo.cartFreeWeight;
    const items = [];
    // Sort heaviest stacks first so Pushcart absorbs the biggest weight relief for the bag!
    const candidates = (Array.isArray(liveSnapshot?.inventory) ? liveSnapshot.inventory : [])
      .filter((st) => st && matIdSet.has(Number(st.itemId)) && !excludeManualIds.has(Number(st.itemId)) && !st.locked && !worn.has(st.uid) && st.qty > 0)
      .map((st) => ({
        uid: st.uid,
        itemId: Number(st.itemId),
        qty: Math.floor(Number(st.qty)),
        w: Number(allWeightsCache?.[String(st.itemId)] ?? craftCatalogCache?.items?.[String(st.itemId)]?.w ?? 0),
      }))
      .sort((a, b) => b.w - a.w || (b.w * b.qty) - (a.w * a.qty));

    for (const c of candidates) {
      const byW = c.w > 0 ? Math.floor(freeCartW / c.w) : c.qty;
      const take = Math.min(c.qty, Math.max(0, byW));
      if (take > 0) {
        items.push({ uid: c.uid, qty: take });
        freeCartW -= take * c.w;
      }
    }
    if (!items.length) return 0;
    const r = await sendCharacterCommand(charId, { type: "cartPutMany", items });
    if (!r.ok) throw new Error(`放入手推車失敗：${r.error}`);
    if (!r.snapshot?.character) await fetchFreshSnapshot(charId);
    return items.reduce((a, x) => a + x.qty, 0);
  }

  async function returnAndDepositProducts(charId, recipe, expectedQty, homeKafraTown, townsMap) {
    let left = Math.max(0, Math.floor(Number(expectedQty) || 0));
    if (left <= 0) return 0;

    if (liveSnapshot.activity && liveSnapshot.activity !== "stopped") {
      pushLog("produce", "停止掛機以回城存成品…");
      const stopRes = await sendCharacterCommand(charId, { type: "stop" });
      if (!stopRes.ok) throw new Error(`停止掛機失敗：${stopRes.error}`);
      if (!stopRes.snapshot?.character) await fetchFreshSnapshot(charId);
    }

    if (!hasKafraStorage(liveSnapshot.mapId)) {
      const dest = hasKafraStorage(homeKafraTown) ? homeKafraTown : "aldebaran";
      pushLog("produce", `回城至 ${townsMap[dest] || dest} 存成品進倉庫…`);
      const mv = await sendCharacterCommand(charId, { type: "selectMap", mapId: dest });
      if (!mv.ok) throw new Error(`回城存倉失敗：${mv.error}`);
      if (!mv.snapshot?.character) await fetchFreshSnapshot(charId);
    }

    let depositedTotal = 0;
    // 1) Deposit newly made products currently in Bag
    const bagHave = countBagUsable(liveSnapshot, recipe.item);
    if (bagHave > 0 && left > 0) {
      const dep = await depositBagItemToStorage(charId, recipe.item, Math.min(bagHave, left));
      if (!dep.ok) throw new Error(`成品存倉失敗：${dep.error}`);
      depositedTotal += dep.deposited;
      left -= dep.deposited;
    }

    // 2) Pull remaining newly made products from Pushcart -> deposit into Kafra storage
    const prodW = Number(allWeightsCache?.[String(recipe.item)] ?? craftCatalogCache?.items?.[String(recipe.item)]?.w ?? recipe.weight ?? 0);
    while (left > 0 && countCartUsable(liveSnapshot, recipe.item) > 0) {
      if (abortRequested) throw new Error("已手動停止");
      const cartSt = (liveSnapshot.cart?.items || []).find((x) => x && Number(x.itemId) === recipe.item && !x.locked && x.qty > 0);
      if (!cartSt) break;
      const wInfo = estimateBagWeight(liveSnapshot, allWeightsCache);
      const maxFit = prodW > 0
        ? Math.max(0, Math.floor((wInfo.weightMax * 0.9 - wInfo.bagWeight) / prodW))
        : Math.floor(Number(cartSt.qty));
      const take = Math.min(Math.floor(Number(cartSt.qty)), left, Math.max(1, maxFit));
      pushLog("produce", `從手推車取出成品 ${recipe.name} ×${take} 存入倉庫…`);
      const tk = await sendCharacterCommand(charId, { type: "cartTake", uid: cartSt.uid, qty: take });
      if (!tk.ok) throw new Error(`取出成品失敗：${tk.error}`);
      if (!tk.snapshot?.character) await fetchFreshSnapshot(charId);

      const dep = await depositBagItemToStorage(charId, recipe.item, take);
      if (!dep.ok) throw new Error(`成品存倉失敗：${dep.error}`);
      depositedTotal += dep.deposited;
      left -= dep.deposited;
    }
    return depositedTotal;
  }

  async function runCartFieldProduce(mode = "full") {
    if (runningKind || !craftCatalogCache) return;
    runningKind = "produce";
    abortRequested = false;
    prodRunLog = [];
    prodStatusNotice = {
      tone: "busy",
      text: mode === "brew_here"
        ? "準備在目前地圖以手推車材料開始製作…"
        : mode === "pack_and_warp"
          ? "準備採買並將材料塞入手推車…"
          : "準備塞入手推車、前往隊友地圖並開始製作…",
    };
    await enhanceCraftPanels(true);

    try {
      const charId = await resolveActiveCharId();
      if (!charId) throw new Error("無法確認目前角色 ID，請稍後再試");
      await fetchFreshSnapshot(charId);

      if (!liveSnapshot?.character) throw new Error("無法讀取角色資料");
      if (liveSnapshot.activity === "dead") throw new Error("角色處於死亡狀態，無法執行");
      if (!liveSnapshot.cart) throw new Error("尚未租用手推車，請先在城鎮卡普拉租用手推車");
      if (liveSnapshot.vend) throw new Error("目前開攤中，請先收攤才能操作手推車");

      const learned = getLearnedProduceRecipes();
      const recipe = learned.find((r) => r.item === selectedProduceId) || learned[0];
      if (!recipe) throw new Error("尚未學會可用的製作配方");

      const maxQty = CRAFT_LOOP_MAX;
      const qty = Math.max(1, Math.min(maxQty, Math.floor(Number(prodTargetQty) || 1)));
      const townsMap = craftCatalogCache.towns || {};
      const homeKafraTown = selectCheapestReturnKafraTown(liveSnapshot, "aldebaran");
      const subMatch = prodPreCraftBase ? findPreCraftSubRecipe(recipe, craftCatalogCache, liveSnapshot.character.skills) : null;
      const manualIds = new Set([
        ...recipe.mats.filter((m) => m.qty === 0).map((m) => Number(m.item)),
        ...(subMatch ? subMatch.subRecipe.mats.filter((m) => m.qty === 0).map((m) => Number(m.item)) : []),
      ]);

      let totalBoughtItems = 0;
      let totalSpentEstimate = 0;
      let totalDepositedProducts = 0;

      // Helper: pull mats for a single recipe step from Pushcart and call `produce`
      const runSingleProduceStep = async (stepRecipe, stepAnalysis, wantQty, tripLabel, doneSoFar, totalGoal) => {
        const spCost = stepAnalysis.spCost;
        const bagCapPct = cartKeepBagUnder50 ? 0.48 : 0.92;
        const perUnitMatW = stepAnalysis.lines.filter((l) => !l.isManual).reduce((a, l) => a + l.weight * l.perUnit, 0);
        const prodW = Number(stepRecipe.weight) || 0;

        let curSp = Math.floor(Number(liveSnapshot?.character?.sp) || 0);
        if (spCost > 0 && curSp < spCost) {
          let recovered = false;
          if (cartAutoDrinkSp) {
            const spPot = findBagSpPotionStack(liveSnapshot, itemSupplyMetaCache);
            if (spPot) {
              pushLog("produce", `${tripLabel}SP 不足，自動飲用 ${spPot.name}…`);
              const uRes = await sendCharacterCommand(charId, { type: "useItem", uid: spPot.uid });
              if (uRes.ok) {
                if (!uRes.snapshot?.character) await fetchFreshSnapshot(charId);
                curSp = Math.floor(Number(liveSnapshot?.character?.sp) || 0);
                recovered = curSp >= spCost;
              }
            }
          }
          if (!recovered) {
            const canRegenNow = liveSnapshot.activity !== "stopped" || Boolean(townsMap[liveSnapshot.mapId]);
            if (canRegenNow) {
              pushLog("produce", `${tripLabel}SP 不足（${curSp}/${spCost}），等待回復中…（${doneSoFar}/${totalGoal}）`);
              for (let tick = 0; tick < 12; tick += 1) {
                if (abortRequested) throw new Error(`已手動停止（本趟已完成 ${doneSoFar}/${totalGoal}）`);
                await new Promise((r) => setTimeout(r, 250));
              }
              await fetchFreshSnapshot(charId);
              return { waited: true, made: 0 };
            }
            throw new Error(`SP 不足（目前 ${curSp}，每次需 ${spCost}；本趟已完成 ${doneSoFar}/${totalGoal}）。野外停止狀態不會自然回 SP，請開啟掛機接隊友回魔或勾選「自動喝 SP 藥」後繼續。`);
          }
        }

        const maxBySp = spCost > 0 ? Math.max(1, Math.floor(curSp / spCost)) : 100;
        let batchQty = Math.min(wantQty, 100, maxBySp);

        let wInfo = estimateBagWeight(liveSnapshot, allWeightsCache);
        if (wInfo.weightPct >= (bagCapPct * 100 - 4) && prodW > 0) {
          const stashed = await packBagItemIntoCart(charId, recipe.item, Infinity);
          if (stashed.ok && stashed.packed > 0) {
            pushLog("produce", `${tripLabel}已將 ${stashed.packed} 個成品放入手推車騰出負重…`);
            wInfo = estimateBagWeight(liveSnapshot, allWeightsCache);
          }
        }

        const freeBagW = Math.max(0, wInfo.weightMax * bagCapPct - wInfo.bagWeight);
        const pullNeededPerUnitW = stepAnalysis.lines
          .filter((l) => !l.isManual)
          .reduce((acc, l) => {
            const qIds = l.qualifyingIds || [l.itemId];
            const bagHave = qIds.length > 1 ? countBagUsableAny(liveSnapshot, qIds) : countBagUsable(liveSnapshot, l.itemId);
            return bagHave >= l.perUnit * batchQty ? acc : acc + l.weight * l.perUnit;
          }, 0);
        if (pullNeededPerUnitW > 0) {
          const fitByPull = Math.floor(freeBagW / pullNeededPerUnitW);
          if (fitByPull >= 1) batchQty = Math.min(batchQty, fitByPull);
          else {
            const hardFreeW = Math.max(0, wInfo.weightMax * 0.92 - wInfo.bagWeight);
            const hardFit = Math.floor(hardFreeW / Math.max(1, perUnitMatW));
            if (hardFit < 1) throw new Error(`背包負重已滿（本趟已完成 ${doneSoFar}/${totalGoal}），請先清空部分物品`);
            batchQty = Math.min(batchQty, hardFit);
          }
        }

        const takes = planCartRefillTakes(liveSnapshot, stepAnalysis, batchQty);
        for (const tk of takes) {
          if (abortRequested) throw new Error(`已手動停止（本趟已完成 ${doneSoFar}/${totalGoal}）`);
          pushLog("produce", `${tripLabel}從手推車取出 ${tk.name} ×${tk.qty}…`);
          const tr = await sendCharacterCommand(charId, { type: "cartTake", uid: tk.uid, qty: tk.qty });
          if (!tr.ok) throw new Error(`從手推車取出 ${tk.name} 失敗：${tr.error}`);
          if (!tr.snapshot?.character) await fetchFreshSnapshot(charId);
        }

        let bagMakeable = batchQty;
        for (const l of stepAnalysis.lines) {
          const qIds = l.qualifyingIds || [l.itemId];
          const bagHave = qIds.length > 1 ? countBagUsableAny(liveSnapshot, qIds) : countBagUsable(liveSnapshot, l.itemId);
          if (l.isManual) { if (bagHave < 1) bagMakeable = 0; }
          else if (l.perUnit > 0) bagMakeable = Math.min(bagMakeable, Math.floor(bagHave / l.perUnit));
        }
        if (bagMakeable < 1) return { waited: false, made: 0 };

        const produceCmd = {
          type: "produce",
          itemId: stepRecipe.item,
          qty: bagMakeable,
          ...(stepRecipe.item === recipe.item && stepAnalysis.extra?.element ? { element: stepAnalysis.extra.element } : {}),
          ...(stepRecipe.item === recipe.item && stepAnalysis.extra?.stars ? { stars: stepAnalysis.extra.stars } : {}),
        };
        pushLog("produce", `${tripLabel}製作「${stepRecipe.name}」×${bagMakeable}（總進度 ${doneSoFar}/${totalGoal}）…`);
        const pr = await sendCharacterCommand(charId, produceCmd);
        if (!pr.ok) throw new Error(`製作 ${stepRecipe.name} 失敗：${pr.error}（本趟已完成 ${doneSoFar}/${totalGoal}）`);
        if (!pr.snapshot?.character) await fetchFreshSnapshot(charId);
        return { waited: false, made: bagMakeable };
      };

      const countAvailForAnalysis = (an, limit) => {
        let avail = limit;
        for (const l of an.lines) {
          const qIds = l.qualifyingIds || [l.itemId];
          const inHand = qIds.length > 1
            ? (countBagUsableAny(liveSnapshot, qIds) + countCartUsableAny(liveSnapshot, qIds))
            : (countBagUsable(liveSnapshot, l.itemId) + countCartUsable(liveSnapshot, l.itemId));
          if (l.isManual) { if (inHand < 1) avail = 0; }
          else if (l.perUnit > 0) avail = Math.min(avail, Math.floor(inHand / l.perUnit));
        }
        return Math.max(0, avail);
      };

      // Helper: brew up to `tripGoal` right on the current map using Bag + Pushcart
      // Supports interleaved 2-stage brewing (e.g. White Herb -> White Potion -> Slim White Potion) in chunks!
      const brewCurrentMapBatch = async (tripGoal, tripLabel = "") => {
        const stage2Analysis = analyzeProduceRecipe(liveSnapshot, null, craftCatalogCache, recipe, tripGoal, {
          useStorage: false,
          autoBuyShop: false,
          autoBuyManual: false,
          preCraftBase: false,
          element: prodExtraElement,
          stars: prodExtraStars,
        });
        const stage1Analysis = subMatch
          ? analyzeProduceRecipe(liveSnapshot, null, craftCatalogCache, subMatch.subRecipe, tripGoal * subMatch.basePerUnit, {
            useStorage: false,
            autoBuyShop: false,
            autoBuyManual: false,
            preCraftBase: false,
          })
          : null;

        for (const mid of manualIds) {
          if (countBagUsable(liveSnapshot, mid) < 1 && countCartUsable(liveSnapshot, mid) >= 1) {
            const st = (liveSnapshot.cart?.items || []).find((x) => x && Number(x.itemId) === mid && !x.locked && x.qty > 0);
            if (st) {
              const tk = await sendCharacterCommand(charId, { type: "cartTake", uid: st.uid, qty: 1 });
              if (!tk.ok) throw new Error(`從手推車取說明書失敗：${tk.error}`);
              if (!tk.snapshot?.character) await fetchFreshSnapshot(charId);
            }
          }
        }

        let remaining = tripGoal;
        let doneThisTrip = 0;
        const preProdCount = countBagUsable(liveSnapshot, recipe.item) + countCartUsable(liveSnapshot, recipe.item);

        while (remaining > 0) {
          if (abortRequested) throw new Error(`已手動停止（本趟已完成 ${doneThisTrip}/${tripGoal}）`);

          // If 2-stage pre-craft is enabled, brew Stage 1 base potion (e.g. White Potion) in interleaved chunks first!
          if (subMatch && stage1Analysis) {
            const baseHaveNow = countBagUsable(liveSnapshot, subMatch.baseItemId) + countCartUsable(liveSnapshot, subMatch.baseItemId);
            const targetChunkBase = Math.min(remaining, 100) * subMatch.basePerUnit;
            if (baseHaveNow < targetChunkBase) {
              const stage1Avail = countAvailForAnalysis(stage1Analysis, targetChunkBase - baseHaveNow);
              if (stage1Avail >= 1) {
                const s1 = await runSingleProduceStep(subMatch.subRecipe, stage1Analysis, stage1Avail, `${tripLabel}[前置] `, doneThisTrip, tripGoal);
                if (s1.waited) continue;
                if (s1.made > 0) await new Promise((r) => setTimeout(r, 90));
              }
            }
          }

          const availStage2 = countAvailForAnalysis(stage2Analysis, remaining);
          if (availStage2 < 1) {
            // Maybe Stage 1 can still brew more (e.g. Stage 1 failed a batch)?
            if (subMatch && stage1Analysis && countAvailForAnalysis(stage1Analysis, remaining * subMatch.basePerUnit) >= 1) {
              continue;
            }
            if (doneThisTrip === 0) throw new Error("背包與手推車內的製作材料不足（請先執行「塞車」）");
            break;
          }

          const s2 = await runSingleProduceStep(recipe, stage2Analysis, availStage2, tripLabel, doneThisTrip, tripGoal);
          if (s2.waited) continue;
          if (s2.made < 1) {
            if (doneThisTrip === 0) throw new Error("背包材料不足");
            break;
          }
          doneThisTrip += s2.made;
          remaining -= s2.made;
          if (remaining > 0) await new Promise((r) => setTimeout(r, 120));
        }

        const postProdCount = countBagUsable(liveSnapshot, recipe.item) + countCartUsable(liveSnapshot, recipe.item);
        const actualProduced = Math.max(0, postProdCount - preProdCount);
        return { doneThisTrip, actualProduced };
      };

      // ── Mode: Brew right here using what's already in Bag + Pushcart ──
      if (mode === "brew_here") {
        const { doneThisTrip, actualProduced } = await brewCurrentMapBatch(qty, "");
        if (cartAutoDepositAfter && actualProduced > 0) {
          totalDepositedProducts += await returnAndDepositProducts(charId, recipe, actualProduced, homeKafraTown, townsMap);
          await fetchFreshStorage(true);
        }
        const mapLbl = mapNameById.get(liveSnapshot.mapId) || liveSnapshot.mapId;
        const depTxt = totalDepositedProducts > 0 ? `，並已回城將 ${totalDepositedProducts.toLocaleString()} 個成品存入倉庫` : "";
        prodStatusNotice = {
          tone: "ok",
          text: `✓ 已完成推車製作「${recipe.name} ×${doneThisTrip.toLocaleString()}」${depTxt}（目前在 ${mapLbl}）`,
        };
        return;
      }

      // ── Mode: "pack_and_warp" (single trip) OR "full" (auto multi-trip with Kafra deposit!) ──
      if (prodUseStorage) {
        pushLog("produce", "讀取最新倉庫庫存…");
        await fetchFreshStorage(true);
      }
      const totalAnalysis = analyzeProduceRecipe(liveSnapshot, liveStorage, craftCatalogCache, recipe, qty, {
        useStorage: prodUseStorage,
        autoBuyShop: prodAutoBuyShop,
        autoBuyManual: prodAutoBuyManual,
        preCraftBase: prodPreCraftBase,
        element: prodExtraElement,
        stars: prodExtraStars,
      });
      if (totalAnalysis.zenyShortfall > 0) {
        throw new Error(`Zeny 不足（採買需 ${totalAnalysis.totalBuyZeny.toLocaleString()} Z，尚差 ${totalAnalysis.zenyShortfall.toLocaleString()} Z）`);
      }
      if (totalAnalysis.missingManual) {
        throw new Error("缺少製作說明書，請先購買或勾選「缺製作說明書時自動購買」");
      }
      if (totalAnalysis.missingFarmMats.length > 0) {
        throw new Error(`非商店材料不足：${totalAnalysis.missingFarmMats.map((m) => `${m.name}缺${m.shortfall}`).join("、")}`);
      }
      if (!totalAnalysis.canCraftNow) {
        throw new Error("仍有缺少的材料未勾選自動採買");
      }

      const initCap = computeCartCarryCapacity(liveSnapshot, totalAnalysis, allWeightsCache, { keepBagUnder50: cartKeepBagUnder50 });
      if (initCap.maxUnits < 1) {
        throw new Error("背包與手推車剩餘負重不足 1 份，請先清理部分物品");
      }
      const isMultiTrip = mode === "full" && !initCap.fitsSingleTrip;
      const buyGoalQty = mode === "pack_and_warp" ? Math.min(qty, initCap.maxUnits) : qty;
      const buyAnalysis = buyGoalQty === qty
        ? totalAnalysis
        : analyzeProduceRecipe(liveSnapshot, liveStorage, craftCatalogCache, recipe, buyGoalQty, {
          useStorage: prodUseStorage,
          autoBuyShop: prodAutoBuyShop,
          autoBuyManual: prodAutoBuyManual,
          preCraftBase: prodPreCraftBase,
          element: prodExtraElement,
          stars: prodExtraStars,
        });

      if (liveSnapshot.activity && liveSnapshot.activity !== "stopped") {
        pushLog("produce", "停止目前掛機…");
        const stopRes = await sendCharacterCommand(charId, { type: "stop" });
        if (!stopRes.ok) throw new Error(`停止掛機失敗：${stopRes.error}`);
        if (!stopRes.snapshot?.character) await fetchFreshSnapshot(charId);
      }

      const matIds = new Set(totalAnalysis.lines.filter((l) => !l.isManual).flatMap((l) => l.qualifyingIds || [l.itemId]));
      const prePacked = await packRecipeMatsFromBagToCart(charId, matIds, manualIds);
      if (prePacked > 0) pushLog("produce", `已先將背包內 ${prePacked} 件材料塞入手推車…`);

      // Buy all required shop materials ONCE upfront! Overflow beyond Pushcart goes into Kafra storage for later trips!
      const route = planPharmacyShoppingRoute(buyAnalysis, String(liveSnapshot.mapId || ""), townsMap, liveSnapshot.saveMap);
      for (const stop of route) {
        if (abortRequested) throw new Error("已手動停止");
        if (stop.town && liveSnapshot.mapId !== stop.town) {
          pushLog("produce", `傳送至 ${stop.townName}…`);
          const mv = await sendCharacterCommand(charId, { type: "selectMap", mapId: stop.town });
          if (!mv.ok) throw new Error(`傳送至 ${stop.townName} 失敗：${mv.error}`);
          if (!mv.snapshot?.character) await fetchFreshSnapshot(charId);
        }
        for (const item of stop.items) {
          if (abortRequested) throw new Error("已手動停止");
          let remaining = item.qty;
          const canKafraHere = hasKafraStorage(liveSnapshot.mapId);
          while (remaining > 0) {
            if (abortRequested) throw new Error("已手動停止");
            let wInfo = estimateBagWeight(liveSnapshot, allWeightsCache);
            let chunk = computeWeightSafeBuyChunk(item.weight, remaining, wInfo.bagWeight, wInfo.weightMax, 0.88);
            if (chunk <= 0) {
              const movedCart = await packRecipeMatsFromBagToCart(charId, matIds, manualIds);
              if (movedCart <= 0 && canKafraHere) {
                await offloadMatIdsToStorage(charId, matIds, 45, "produce");
              }
              wInfo = estimateBagWeight(liveSnapshot, allWeightsCache);
              chunk = computeWeightSafeBuyChunk(item.weight, remaining, wInfo.bagWeight, wInfo.weightMax, 0.88);
              if (chunk <= 0) throw new Error(`購買「${item.name}」時背包負重不足`);
            }
            const cmd = { type: "buy", itemId: item.itemId, qty: chunk };
            if (item.shop) cmd.shop = item.shop;
            pushLog("produce", `購買 ${item.name} ×${chunk.toLocaleString()}（${item.shopName}）…`);
            const br = await sendCharacterCommand(charId, cmd);
            if (!br.ok) throw new Error(`購買 ${item.name} 失敗：${br.error}`);
            if (!br.snapshot?.character) await fetchFreshSnapshot(charId);
            remaining -= chunk;
            totalBoughtItems += chunk;
            totalSpentEstimate += chunk * item.unitPrice;
            if (!item.isManual) {
              if (isMultiTrip && canKafraHere) {
                // Multi-trip: store purchased mats in Kafra so each trip loads an exact balanced loadout!
                const dep = await depositBagItemToStorage(charId, item.itemId, chunk);
                if (!dep.ok) throw new Error(`暫存材料至倉庫失敗：${dep.error}`);
              } else {
                const packed = await packBagItemIntoCart(charId, item.itemId, chunk);
                if (!packed.ok) throw new Error(`塞入手推車失敗：${packed.error}`);
                if (packed.packed < chunk && canKafraHere) {
                  await depositBagItemToStorage(charId, item.itemId, chunk - packed.packed);
                }
              }
            }
            if (remaining > 0) await new Promise((r) => setTimeout(r, 90));
          }
        }
      }

      // Helper: load exact `tripQty` materials from Kafra storage into Pushcart (+ Bag)
      const loadTripIntoCart = async (tripQty, tripLabel = "") => {
        const tripAnalysis = analyzeProduceRecipe(liveSnapshot, liveStorage, craftCatalogCache, recipe, tripQty, {
          useStorage: true,
          autoBuyShop: false,
          autoBuyManual: false,
          preCraftBase: prodPreCraftBase,
          element: prodExtraElement,
          stars: prodExtraStars,
        });
        const needStorage = tripAnalysis.lines.some((l) => {
          const wantAmt = l.isPreCraftBase ? Math.min(l.haveTotal, l.needed) : l.needed;
          const qIds = l.qualifyingIds || [l.itemId];
          const inHand = qIds.length > 1
            ? (countBagUsableAny(liveSnapshot, qIds) + countCartUsableAny(liveSnapshot, qIds))
            : (countBagUsable(liveSnapshot, l.itemId) + countCartUsable(liveSnapshot, l.itemId));
          return inHand < wantAmt;
        });
        if (needStorage) {
          if (!hasKafraStorage(liveSnapshot.mapId)) {
            pushLog("produce", `${tripLabel}前往 ${townsMap[homeKafraTown] || homeKafraTown} 開啟倉庫裝車…`);
            const mv = await sendCharacterCommand(charId, { type: "selectMap", mapId: homeKafraTown });
            if (!mv.ok) throw new Error(`前往倉庫城鎮失敗：${mv.error}`);
            if (!mv.snapshot?.character) await fetchFreshSnapshot(charId);
          }
          await fetchFreshStorage(true);
          for (const line of tripAnalysis.lines) {
            if (abortRequested) throw new Error("已手動停止");
            const wantAmt = line.isPreCraftBase ? Math.min(line.haveTotal, line.needed) : line.needed;
            const qIds = line.qualifyingIds || [line.itemId];
            const getInHand = () => (qIds.length > 1
              ? countBagUsableAny(liveSnapshot, qIds) + countCartUsableAny(liveSnapshot, qIds)
              : countBagUsable(liveSnapshot, line.itemId) + countCartUsable(liveSnapshot, line.itemId));
            let short = Math.max(0, wantAmt - getInHand());
            while (short > 0) {
              if (abortRequested) throw new Error("已手動停止");
              const wInfo = estimateBagWeight(liveSnapshot, allWeightsCache);
              const maxChunk = line.weight > 0
                ? Math.max(0, Math.floor((wInfo.weightMax * 0.88 - wInfo.bagWeight) / line.weight))
                : short;
              if (maxChunk <= 0) {
                const moved = await packRecipeMatsFromBagToCart(charId, matIds, manualIds);
                if (moved <= 0) throw new Error(`從倉庫取「${line.name}」時背包負重不足`);
                continue;
              }
              const want = Math.min(short, maxChunk);
              const wdItems = [];
              let left = want;
              for (const id of qIds) {
                if (left <= 0) break;
                for (const st of Array.isArray(liveStorage?.items) ? liveStorage.items : []) {
                  if (!st || Number(st.itemId) !== Number(id) || st.locked || !(st.qty > 0)) continue;
                  const take = Math.min(Math.floor(Number(st.qty)), left);
                  if (take > 0) {
                    wdItems.push({ sid: st.sid, qty: take });
                    left -= take;
                    if (left <= 0) break;
                  }
                }
              }
              if (!wdItems.length) break;
              const taken = wdItems.reduce((a, x) => a + x.qty, 0);
              pushLog("produce", `${tripLabel}從倉庫取出 ${line.name} ×${taken.toLocaleString()} 並裝車…`);
              const wd = await sendCharacterCommand(charId, { type: "storageWithdraw", items: wdItems });
              if (!wd.ok) throw new Error(`倉庫取出 ${line.name} 失敗：${wd.error}`);
              if (!wd.snapshot?.character) await fetchFreshSnapshot(charId);
              short -= taken;
              if (!line.isManual) await packRecipeMatsFromBagToCart(charId, matIds, manualIds);
            }
          }
        }
        for (const mid of manualIds) {
          if (countBagUsable(liveSnapshot, mid) < 1 && countCartUsable(liveSnapshot, mid) >= 1) {
            const st = (liveSnapshot.cart?.items || []).find((x) => x && Number(x.itemId) === mid && !x.locked && x.qty > 0);
            if (st) {
              const tk = await sendCharacterCommand(charId, { type: "cartTake", uid: st.uid, qty: 1 });
              if (!tk.ok) throw new Error(`從手推車取說明書失敗：${tk.error}`);
              if (!tk.snapshot?.character) await fetchFreshSnapshot(charId);
            }
          }
        }
        if (cartKeepBagUnder50) {
          await packRecipeMatsFromBagToCart(charId, matIds, manualIds);
        }
      };

      // If multi-trip and we had leftover mats already in bag/cart before Trip 1, deposit excess mats so Trip 1 packs evenly
      if (isMultiTrip && hasKafraStorage(liveSnapshot.mapId)) {
        await offloadMatIdsToStorage(charId, matIds, 45, "produce");
      }

      if (mode === "pack_and_warp") {
        await loadTripIntoCart(buyGoalQty, "");
        if (cartTargetMapId && liveSnapshot.mapId !== cartTargetMapId) {
          const targetName = mapNameById.get(cartTargetMapId) || cartTargetMapId;
          pushLog("produce", `單次傳送至隊友地圖「${targetName}」…`);
          const mv = await sendCharacterCommand(charId, { type: "selectMap", mapId: cartTargetMapId });
          if (!mv.ok) throw new Error(`傳送至 ${targetName} 失敗：${mv.error}`);
          if (!mv.snapshot?.character) await fetchFreshSnapshot(charId);
        }
        if (cartAutoStartField && liveSnapshot.activity === "stopped" && !townsMap[liveSnapshot.mapId]) {
          pushLog("produce", "開啟掛機以接受隊友增益與自然回 SP…");
          const stRes = await sendCharacterCommand(charId, { type: "start" });
          if (stRes.ok && !stRes.snapshot?.character) await fetchFreshSnapshot(charId);
        }
        const cAfter = estimateCartWeight(liveSnapshot, allWeightsCache);
        const wAfter = estimateBagWeight(liveSnapshot, allWeightsCache);
        const mapLbl = mapNameById.get(liveSnapshot.mapId) || liveSnapshot.mapId;
        const buyTxt = totalBoughtItems > 0 ? `已採買 ${totalBoughtItems.toLocaleString()} 件（約 ${totalSpentEstimate.toLocaleString()} Z），` : "";
        prodStatusNotice = {
          tone: "ok",
          text: `✓ ${buyTxt}已裝車 ${buyGoalQty} 份（推車 ${Math.round(cAfter.cartWeight)}/${cAfter.cartMaxWeight}、背包 ${Math.round(wAfter.weightPct)}%）並抵達「${mapLbl}」；就緒後可點「在目前地圖用推車製作」`,
        };
        return;
      }

      // ── Full Auto Multi-Trip Loop (1..N trips: Load Cart -> Warp -> Brew -> Return & Deposit to Storage!) ──
      let remainingTotal = qty;
      let grandDone = 0;
      let tripCount = 0;

      while (remainingTotal > 0) {
        if (abortRequested) throw new Error(`已手動停止（已完成 ${grandDone}/${qty}）`);
        tripCount += 1;
        const curCap = computeCartCarryCapacity(liveSnapshot, totalAnalysis, allWeightsCache, { keepBagUnder50: cartKeepBagUnder50 });
        const tripQty = Math.min(remainingTotal, Math.max(1, curCap.maxUnits));
        const estTrips = Math.max(tripCount, tripCount + Math.ceil(Math.max(0, remainingTotal - tripQty) / Math.max(1, curCap.maxUnits)));
        const tripLabel = estTrips > 1 ? `[第 ${tripCount}/${estTrips} 趟] ` : "";

        await loadTripIntoCart(tripQty, tripLabel);

        if (cartTargetMapId && liveSnapshot.mapId !== cartTargetMapId) {
          const targetName = mapNameById.get(cartTargetMapId) || cartTargetMapId;
          pushLog("produce", `${tripLabel}傳送至隊友地圖「${targetName}」…`);
          const mv = await sendCharacterCommand(charId, { type: "selectMap", mapId: cartTargetMapId });
          if (!mv.ok) throw new Error(`傳送至 ${targetName} 失敗：${mv.error}`);
          if (!mv.snapshot?.character) await fetchFreshSnapshot(charId);
        }

        if (cartAutoStartField && liveSnapshot.activity === "stopped" && !townsMap[liveSnapshot.mapId]) {
          pushLog("produce", `${tripLabel}開啟掛機以接隊友增益與自然回 SP…`);
          const stRes = await sendCharacterCommand(charId, { type: "start" });
          if (stRes.ok && !stRes.snapshot?.character) await fetchFreshSnapshot(charId);
        }

        const { doneThisTrip, actualProduced } = await brewCurrentMapBatch(tripQty, tripLabel);
        grandDone += doneThisTrip;
        remainingTotal -= doneThisTrip;

        // Return to Kafra town & deposit newly brewed products whenever more trips remain OR user checked auto-deposit!
        if ((remainingTotal > 0 || cartAutoDepositAfter) && actualProduced > 0) {
          totalDepositedProducts += await returnAndDepositProducts(charId, recipe, actualProduced, homeKafraTown, townsMap);
          await fetchFreshStorage(true);
        } else if (remainingTotal > 0 && !hasKafraStorage(liveSnapshot.mapId)) {
          // Even if 0 succeeded, still return to Kafra town to reload next trip
          pushLog("produce", `${tripLabel}回城至 ${townsMap[homeKafraTown] || homeKafraTown} 補下一趟材料…`);
          const mv = await sendCharacterCommand(charId, { type: "selectMap", mapId: homeKafraTown });
          if (!mv.ok) throw new Error(`回城補料失敗：${mv.error}`);
          if (!mv.snapshot?.character) await fetchFreshSnapshot(charId);
        }
      }

      const buyTxt = totalBoughtItems > 0 ? `已採買 ${totalBoughtItems.toLocaleString()} 件（約 ${totalSpentEstimate.toLocaleString()} Z），` : "";
      const tripTxt = tripCount > 1 ? `分 ${tripCount} 趟` : "";
      const depTxt = totalDepositedProducts > 0 ? `，並已將 ${totalDepositedProducts.toLocaleString()} 個成品存回倉庫` : "";
      prodStatusNotice = {
        tone: "ok",
        text: `✓ ${buyTxt}${tripTxt}完成推車製作「${recipe.name} ×${grandDone.toLocaleString()}」${depTxt}`,
      };
    } catch (err) {
      prodStatusNotice = { tone: "error", text: err?.message || String(err) };
    } finally {
      runningKind = null;
      abortRequested = false;
      await enhanceCraftPanels(true);
    }
  }

  async function ensureFallbackData() {
    if (snapshotFetchInflight) return;
    const needSnap = !liveSnapshot?.character || !liveCharId;
    const needStor = !liveStorage && storageFetchedCharId !== (liveCharId || "__loaded__");
    if (!needSnap && !needStor) return;
    snapshotFetchInflight = (async () => {
      try {
        if (needSnap) {
          const cid = await resolveActiveCharId();
          if (cid) await fetchFreshSnapshot(cid);
        }
        if (!liveStorage && (getLearnedProduceRecipes().length > 0 || hasArrowSkill())) {
          await fetchFreshStorage(true);
        }
        scheduleEnhance();
      } catch {}
    })().finally(() => {
      snapshotFetchInflight = null;
    });
  }

  async function sendCharacterCommand(charId, command) {
    const maxAttempts = ["buy", "storageDeposit", "storageWithdraw", "craftBatch"].includes(command.type) ? 2 : 4;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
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
          const { view, snapshot, storage } = extractCommandView(body);
          if (snapshot?.character) {
            liveSnapshot = snapshot;
            liveCharId = String(charId);
          }
          if (storage) liveStorage = storage;
          if (view?.snapshot || snapshot) {
            try {
              window.postMessage({
                source: "ro-vault-cmd-view",
                characterId: String(charId),
                view: view?.snapshot ? view : { snapshot },
              }, window.location.origin);
            } catch {}
          }
          return { ok: true, snapshot, view, storage };
        }
        const code = body?.error?.code || `HTTP_${res.status}`;
        const message = body?.error?.message || `HTTP ${res.status}`;
        if (attempt + 1 < maxAttempts && (RETRYABLE_CODES.has(code) || [429, 502, 503, 504].includes(res.status))) {
          await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
          continue;
        }
        return { ok: false, error: message };
      } catch (err) {
        if (attempt + 1 < maxAttempts) {
          await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
          continue;
        }
        return { ok: false, error: err?.message || String(err) };
      }
    }
    return { ok: false, error: "伺服器忙碌，重試後仍未成功" };
  }

  function pushLog(kind, msg) {
    if (kind === "arrow") arrowRunLog = [...arrowRunLog.slice(-5), msg];
    else prodRunLog = [...prodRunLog.slice(-5), msg];
    void enhanceCraftPanels(true);
  }

  async function depositBagItemToStorage(charId, itemId, maxQty = Infinity) {
    const worn = getEquippedUidSet(liveSnapshot);
    const items = [];
    let left = maxQty;
    for (const st of Array.isArray(liveSnapshot?.inventory) ? liveSnapshot.inventory : []) {
      if (!st || Number(st.itemId) !== Number(itemId) || st.locked || worn.has(st.uid) || !(st.qty > 0)) continue;
      const take = Math.min(Math.floor(Number(st.qty)), left);
      if (take > 0) {
        items.push({ uid: st.uid, qty: take });
        left -= take;
        if (left <= 0) break;
      }
    }
    if (!items.length) return { ok: true, deposited: 0 };
    const r = await sendCharacterCommand(charId, { type: "storageDeposit", items });
    if (!r.ok) return { ok: false, error: r.error };
    if (!r.snapshot?.character) await fetchFreshSnapshot(charId);
    return { ok: true, deposited: items.reduce((a, x) => a + x.qty, 0) };
  }

  async function offloadMatIdsToStorage(charId, matIdSet, targetWeightPct = 48, kind = "produce") {
    if (!hasKafraStorage(liveSnapshot?.mapId)) return true;
    const worn = getEquippedUidSet(liveSnapshot);
    const wInfo = estimateBagWeight(liveSnapshot, allWeightsCache);
    if (wInfo.weightPct < targetWeightPct) return true;

    const candidates = (Array.isArray(liveSnapshot?.inventory) ? liveSnapshot.inventory : [])
      .filter((st) => st && matIdSet.has(Number(st.itemId)) && !st.locked && !worn.has(st.uid) && st.qty > 0)
      .map((st) => ({
        uid: st.uid,
        itemId: Number(st.itemId),
        qty: Math.floor(Number(st.qty)),
        w: Number(allWeightsCache?.[String(st.itemId)] ?? craftCatalogCache?.items?.[String(st.itemId)]?.w ?? 0),
      }))
      .sort((a, b) => (b.w * b.qty) - (a.w * a.qty));

    let curW = wInfo.bagWeight;
    const targetW = wInfo.weightMax * (targetWeightPct / 100);
    const toDeposit = [];
    for (const c of candidates) {
      if (curW < targetW) break;
      if (c.w <= 0) continue;
      const depQty = Math.min(c.qty, Math.max(1, Math.ceil((curW - targetW) / c.w)));
      toDeposit.push({ uid: c.uid, qty: depQty });
      curW -= depQty * c.w;
    }
    if (!toDeposit.length) return estimateBagWeight(liveSnapshot, allWeightsCache).weightPct < targetWeightPct;

    pushLog(kind, `將超重材料先存入倉庫（維持負重 <${targetWeightPct}%）…`);
    const r = await sendCharacterCommand(charId, { type: "storageDeposit", items: toDeposit });
    if (!r.ok) throw new Error(`存入倉庫失敗：${r.error}`);
    if (!r.snapshot?.character) await fetchFreshSnapshot(charId);
    return estimateBagWeight(liveSnapshot, allWeightsCache).weightPct < targetWeightPct;
  }

  async function executeShoppingRoute(charId, route, {
    useStorage,
    needStorageDuringShop,
    offloadMatIds,
    kind,
  }) {
    let totalBoughtItems = 0;
    let totalSpentEstimate = 0;
    for (const stop of route) {
      if (abortRequested) throw new Error("已手動停止");
      if (stop.town && liveSnapshot.mapId !== stop.town) {
        pushLog(kind, `傳送至 ${stop.townName}…`);
        const mv = await sendCharacterCommand(charId, { type: "selectMap", mapId: stop.town });
        if (!mv.ok) throw new Error(`傳送至 ${stop.townName} 失敗：${mv.error}`);
        if (!mv.snapshot?.character) await fetchFreshSnapshot(charId);
      }

      for (const item of stop.items) {
        if (abortRequested) throw new Error("已手動停止");
        let remaining = item.qty;
        const canDepositHere = useStorage && hasKafraStorage(liveSnapshot.mapId);
        while (remaining > 0) {
          if (abortRequested) throw new Error("已手動停止");
          let wInfo = estimateBagWeight(liveSnapshot, allWeightsCache);
          let chunk = computeWeightSafeBuyChunk(item.weight, remaining, wInfo.bagWeight, wInfo.weightMax, 0.85);
          if (chunk <= 0 && canDepositHere && offloadMatIds.size > 0) {
            const freed = await offloadMatIdsToStorage(charId, offloadMatIds, 45, kind);
            if (freed) {
              wInfo = estimateBagWeight(liveSnapshot, allWeightsCache);
              chunk = computeWeightSafeBuyChunk(item.weight, remaining, wInfo.bagWeight, wInfo.weightMax, 0.85);
            }
          }
          if (chunk <= 0) {
            throw new Error(
              canDepositHere
                ? `購買「${item.name}」時背包負重不足，請先整理背包非製作物品`
                : `購買「${item.name}」時背包負重不足，請勾選「使用倉庫」或減少數量`
            );
          }

          const cmd = { type: "buy", itemId: item.itemId, qty: chunk };
          if (item.shop) cmd.shop = item.shop;
          pushLog(kind, `購買 ${item.name} ×${chunk.toLocaleString()}（${item.shopName}）…`);
          const buyRes = await sendCharacterCommand(charId, cmd);
          if (!buyRes.ok) throw new Error(`購買 ${item.name} 失敗：${buyRes.error}`);
          if (!buyRes.snapshot?.character) await fetchFreshSnapshot(charId);

          remaining -= chunk;
          totalBoughtItems += chunk;
          totalSpentEstimate += chunk * item.unitPrice;

          const postWeight = estimateBagWeight(liveSnapshot, allWeightsCache);
          if (!item.isManual && canDepositHere && (remaining > 0 || (needStorageDuringShop && postWeight.weightPct >= 45))) {
            pushLog(kind, `將 ${item.name} 存入倉庫（目前負重 ${Math.round(postWeight.weightPct)}%）…`);
            const dep = await depositBagItemToStorage(charId, item.itemId, chunk);
            if (!dep.ok) throw new Error(`存入倉庫失敗：${dep.error}`);
          }
          if (remaining > 0) await new Promise((r) => setTimeout(r, 90));
        }
      }
    }
    return { totalBoughtItems, totalSpentEstimate };
  }

  async function withdrawLineForChunk(charId, line, needQty) {
    const qIds = Array.isArray(line.qualifyingIds) && line.qualifyingIds.length ? line.qualifyingIds : [line.itemId];
    const haveBag = qIds.length > 1 ? countBagUsableAny(liveSnapshot, qIds) : countBagUsable(liveSnapshot, line.itemId);
    let short = Math.max(0, needQty - haveBag);
    if (short <= 0) return;
    if (!liveStorage) await fetchFreshStorage(true);
    const items = [];
    for (const id of qIds) {
      if (short <= 0) break;
      for (const st of Array.isArray(liveStorage?.items) ? liveStorage.items : []) {
        if (!st || Number(st.itemId) !== Number(id) || st.locked || !(st.qty > 0)) continue;
        const take = Math.min(Math.floor(Number(st.qty)), short);
        if (take > 0) {
          items.push({ sid: st.sid, qty: take });
          short -= take;
          if (short <= 0) break;
        }
      }
    }
    if (!items.length) return;
    const wd = await sendCharacterCommand(charId, { type: "storageWithdraw", items });
    if (!wd.ok) throw new Error(`從倉庫取出 ${line.name} 失敗：${wd.error}`);
    if (!wd.snapshot?.character) await fetchFreshSnapshot(charId);
  }

  async function runProduceAutomation(mode = "buy_and_brew") {
    if (runningKind || !craftCatalogCache) return;
    runningKind = "produce";
    abortRequested = false;
    prodRunLog = [];
    prodStatusNotice = { tone: "busy", text: mode === "buy_only" ? "準備自動採買商店材料…" : "準備自動採買並開始製作…" };
    await enhanceCraftPanels(true);

    try {
      const charId = await resolveActiveCharId();
      if (!charId) throw new Error("無法確認目前角色 ID，請稍後再試");
      await fetchFreshSnapshot(charId);
      if (prodUseStorage) {
        pushLog("produce", "讀取最新倉庫庫存…");
        await fetchFreshStorage(true);
      }

      const c = liveSnapshot?.character;
      if (!c) throw new Error("無法讀取角色資料");
      if (liveSnapshot.activity === "dead") throw new Error("角色處於死亡狀態，無法執行");
      if (mode === "buy_and_brew" && liveSnapshot.craftBatch) {
        throw new Error("目前已有進行中的批次製作，請先按「停止批次製作」");
      }

      const learned = getLearnedProduceRecipes();
      const recipe = learned.find((r) => r.item === selectedProduceId) || learned[0];
      if (!recipe) throw new Error("尚未學會可用的製作配方");

      const maxQty = prodUseStorage ? CRAFT_LOOP_MAX : CRAFT_BATCH_MAX;
      const qty = Math.max(1, Math.min(maxQty, Math.floor(Number(prodTargetQty) || 1)));
      const analysis = analyzeProduceRecipe(liveSnapshot, liveStorage, craftCatalogCache, recipe, qty, {
        useStorage: prodUseStorage,
        autoBuyShop: prodAutoBuyShop,
        autoBuyManual: prodAutoBuyManual,
        preCraftBase: prodPreCraftBase,
        element: prodExtraElement,
        stars: prodExtraStars,
      });

      if (analysis.zenyShortfall > 0) {
        throw new Error(`Zeny 不足（採買需 ${analysis.totalBuyZeny.toLocaleString()} Z，尚差 ${analysis.zenyShortfall.toLocaleString()} Z）`);
      }
      if (mode === "buy_and_brew") {
        if (analysis.missingManual) {
          throw new Error("缺少製作說明書，請先購買或勾選「缺製作說明書時自動購買」");
        }
        if (analysis.missingFarmMats.length > 0) {
          throw new Error(`非商店材料不足：${analysis.missingFarmMats.map((m) => `${m.name}缺${m.shortfall}`).join("、")}`);
        }
        if (!analysis.canCraftNow) {
          throw new Error("仍有缺少的材料未勾選自動採買");
        }
      }

      const originMap = String(liveSnapshot.mapId || "");
      const townsMap = craftCatalogCache.towns || {};
      const route = planPharmacyShoppingRoute(analysis, originMap, townsMap, liveSnapshot.saveMap);

      if (liveSnapshot.activity && liveSnapshot.activity !== "stopped") {
        pushLog("produce", "停止目前掛機…");
        const stopRes = await sendCharacterCommand(charId, { type: "stop" });
        if (!stopRes.ok) throw new Error(`停止掛機失敗：${stopRes.error}`);
        if (!stopRes.snapshot?.character) await fetchFreshSnapshot(charId);
      }

      const offloadMatIds = new Set(analysis.lines.filter((l) => !l.isManual).flatMap((l) => l.qualifyingIds || [l.itemId]));
      const needStorageDuringShop = Boolean(prodUseStorage && (analysis.heavyForSingleBag || analysis.anyFromStorage || analysis.isInstant));
      const { totalBoughtItems, totalSpentEstimate } = await executeShoppingRoute(charId, route, {
        useStorage: prodUseStorage,
        needStorageDuringShop,
        offloadMatIds,
        kind: "produce",
      });

      if (abortRequested) throw new Error("已手動停止");

      if (prodReturnOrigin && hasKafraStorage(originMap) && liveSnapshot.mapId !== originMap) {
        pushLog("produce", `返回原城鎮 ${townsMap[originMap] || originMap}…`);
        const back = await sendCharacterCommand(charId, { type: "selectMap", mapId: originMap });
        if (!back.ok) throw new Error(`返回原城鎮失敗：${back.error}`);
        if (!back.snapshot?.character) await fetchFreshSnapshot(charId);
      }

      if (mode === "buy_only") {
        if (prodUseStorage) await fetchFreshStorage(true);
        prodStatusNotice = {
          tone: "ok",
          text: totalBoughtItems > 0
            ? `✓ 採買完成：共購入 ${totalBoughtItems.toLocaleString()} 件道具（約 ${totalSpentEstimate.toLocaleString()} Z）`
            : "✓ 商店材料與工具皆已齊全，無需採買",
        };
        return;
      }

      // Ensure town / Kafra town when needed
      const curMap = String(liveSnapshot.mapId || "");
      const inTown = Boolean(townsMap[curMap]) || hasKafraStorage(curMap);
      const needsKafraTown = prodUseStorage && (analysis.anyFromStorage || analysis.heavyForSingleBag || totalBoughtItems > 0);
      if ((!analysis.isInstant && !inTown) || (needsKafraTown && !hasKafraStorage(curMap))) {
        const dest = selectCheapestReturnKafraTown(liveSnapshot, analysis.isInstant ? "prontera" : "aldebaran");
        pushLog("produce", `前往有倉庫的城鎮 ${townsMap[dest] || dest}…`);
        const mv = await sendCharacterCommand(charId, { type: "selectMap", mapId: dest });
        if (!mv.ok) throw new Error(`前往城鎮失敗：${mv.error}`);
        if (!mv.snapshot?.character) await fetchFreshSnapshot(charId);
      }

      // If 2-stage pre-craft is enabled and Stage 1 base potion still needs to be brewed, brew Stage 1 first!
      const activeTargetRecipe = (analysis.preCraft && analysis.preCraft.preCraftQty > 0)
        ? analysis.preCraft.subRecipe
        : recipe;
      const activeTargetQty = (analysis.preCraft && analysis.preCraft.preCraftQty > 0)
        ? analysis.preCraft.preCraftQty
        : qty;
      const isStartingPreCraftStage = activeTargetRecipe.item !== recipe.item;

      // Ensure recipe manual (qty === 0) is in bag
      const manualMats = activeTargetRecipe.mats.filter((m) => m.qty === 0);
      for (const mm of manualMats) {
        if (countBagUsable(liveSnapshot, mm.item) < 1) {
          await fetchFreshStorage(true);
          const stack = (liveStorage?.items || []).find((st) => st && Number(st.itemId) === mm.item && !st.locked && st.qty > 0);
          if (!stack) throw new Error(`背包與倉庫都找不到「${craftCatalogCache.items?.[String(mm.item)]?.n || `#${mm.item}`}」`);
          pushLog("produce", "從倉庫取出製作說明書…");
          const wd = await sendCharacterCommand(charId, { type: "storageWithdraw", items: [{ sid: stack.sid, qty: 1 }] });
          if (!wd.ok) throw new Error(`取出說明書失敗：${wd.error}`);
          if (!wd.snapshot?.character) await fetchFreshSnapshot(charId);
        }
      }

      const buySummary = totalBoughtItems > 0
        ? `已採買 ${totalBoughtItems.toLocaleString()} 件（約 ${totalSpentEstimate.toLocaleString()} Z），`
        : "";

      // ── Branch 1: SP = 0 Instant Crafting (Blacksmith smelting & weapon forging) ──
      if (analysis.isInstant) {
        let remaining = qty;
        let doneTotal = 0;
        const canUseKafraHere = prodUseStorage && hasKafraStorage(liveSnapshot.mapId);
        if (canUseKafraHere) await fetchFreshStorage(true);

        while (remaining > 0) {
          if (abortRequested) throw new Error(`已手動停止（已完成 ${doneTotal}/${qty}）`);
          let chunk = computeBlacksmithCraftChunk(liveSnapshot, analysis, remaining, allWeightsCache);
          if (chunk <= 0 && canUseKafraHere) {
            await offloadMatIdsToStorage(charId, offloadMatIds, 40, "produce");
            chunk = computeBlacksmithCraftChunk(liveSnapshot, analysis, remaining, allWeightsCache);
          }
          if (chunk <= 0) {
            throw new Error(`背包格數或負重不足，無法繼續製作（已完成 ${doneTotal}/${qty}）`);
          }

          // Withdraw needed mats/tools/stones for this chunk if stored in Kafra
          if (canUseKafraHere) {
            for (const line of analysis.lines) {
              if (line.isManual) continue;
              await withdrawLineForChunk(charId, line, line.perUnit * chunk);
            }
          }

          // Snapshot pre-craft inventory UIDs/qty of product so we only deposit newly created items!
          const preProdQtyByUid = new Map();
          for (const st of Array.isArray(liveSnapshot?.inventory) ? liveSnapshot.inventory : []) {
            if (st && Number(st.itemId) === recipe.item) {
              preProdQtyByUid.set(st.uid, Math.floor(Number(st.qty) || 0));
            }
          }

          const craftCmd = {
            type: "craftBatch",
            itemId: recipe.item,
            qty: chunk,
            ...(analysis.extra.element ? { element: analysis.extra.element } : {}),
            ...(analysis.extra.stars ? { stars: analysis.extra.stars } : {}),
          };
          pushLog("produce", `鍛造／冶煉「${recipe.name}」×${chunk}（進度 ${doneTotal}/${qty}）…`);
          const cr = await sendCharacterCommand(charId, craftCmd);
          if (!cr.ok) throw new Error(`製作失敗：${cr.error}`);
          if (!cr.snapshot?.character) await fetchFreshSnapshot(charId);

          doneTotal += chunk;
          remaining -= chunk;

          // Deposit newly crafted items when storage mode is active and more chunks remain (or bag is getting full)
          if (canUseKafraHere && remaining > 0) {
            const newlyMade = [];
            for (const st of Array.isArray(liveSnapshot?.inventory) ? liveSnapshot.inventory : []) {
              if (!st || Number(st.itemId) !== recipe.item || st.locked) continue;
              const prev = preProdQtyByUid.get(st.uid) || 0;
              const diff = Math.floor(Number(st.qty) || 0) - prev;
              if (diff > 0) newlyMade.push({ uid: st.uid, qty: diff });
            }
            if (newlyMade.length > 0) {
              pushLog("produce", `將剛做好的 ${recipe.name} 存入倉庫…`);
              const dep = await sendCharacterCommand(charId, { type: "storageDeposit", items: newlyMade });
              if (!dep.ok) throw new Error(`成品存倉失敗：${dep.error}`);
              if (!dep.snapshot?.character) await fetchFreshSnapshot(charId);
            }
            await new Promise((r) => setTimeout(r, 90));
          }
        }

        if (canUseKafraHere) await fetchFreshStorage(true);
        prodStatusNotice = {
          tone: "ok",
          text: `✓ ${buySummary}已完成製作「${recipe.name} ×${doneTotal.toLocaleString()}」`,
        };
        return;
      }

      // ── Branch 2: SP > 0 Server-side Sitting Batch Crafting (Alchemist / Priest / Assassin / Sage) ──
      const wBeforeCraft = estimateBagWeight(liveSnapshot, allWeightsCache);
      if (wBeforeCraft.weightPct >= 50) {
        if (prodUseStorage && hasKafraStorage(liveSnapshot.mapId)) {
          const okLight = await offloadMatIdsToStorage(charId, offloadMatIds, 48, "produce");
          if (!okLight) {
            throw new Error(`目前負重 ${Math.round(estimateBagWeight(liveSnapshot, allWeightsCache).weightPct)}% ≥ 50%，無法自然回 SP；請先存倉其他物品`);
          }
        } else {
          throw new Error(`目前負重 ${Math.round(wBeforeCraft.weightPct)}% ≥ 50%，請先減輕負重或勾選「使用倉庫」`);
        }
      }

      const useLoop = Boolean(prodUseStorage && hasKafraStorage(liveSnapshot.mapId));
      const craftCmd = {
        type: "craftBatch",
        itemId: activeTargetRecipe.item,
        qty: activeTargetQty,
        ...(useLoop ? { store: true, fetch: true } : {}),
        ...(prodSelfBuffs ? { buffs: true } : {}),
      };
      pushLog("produce", `啟動坐下批次製作「${activeTargetRecipe.name} ×${activeTargetQty.toLocaleString()}」…`);
      const craftRes = await sendCharacterCommand(charId, craftCmd);
      if (!craftRes.ok) throw new Error(`啟動批次製作失敗：${craftRes.error}`);
      if (!craftRes.snapshot?.character) await fetchFreshSnapshot(charId);
      if (prodUseStorage) await fetchFreshStorage(true);

      prodStatusNotice = {
        tone: "ok",
        text: isStartingPreCraftStage
          ? `✓ ${buySummary}已啟動第 1 階段「${activeTargetRecipe.name} ×${activeTargetQty.toLocaleString()}」（兩階段材料已備齊，完成後再按一次即可直接做「${recipe.name}」）`
          : `✓ ${buySummary}已啟動坐下批次製作「${recipe.name} ×${qty.toLocaleString()}」${useLoop ? "（含倉庫自動存／領）" : ""}`,
      };
    } catch (err) {
      prodStatusNotice = { tone: "error", text: err?.message || String(err) };
    } finally {
      runningKind = null;
      abortRequested = false;
      await enhanceCraftPanels(true);
    }
  }

  async function runManualProduce(requestedQty) {
    if (runningKind || !craftCatalogCache) return;
    runningKind = "produce";
    abortRequested = false;
    prodRunLog = [];
    prodStatusNotice = { tone: "busy", text: "手動製作中…" };
    await enhanceCraftPanels(true);

    try {
      const charId = await resolveActiveCharId();
      if (!charId) throw new Error("無法確認目前角色 ID，請稍後再試");
      await fetchFreshSnapshot(charId);

      const learned = getLearnedProduceRecipes();
      const recipe = learned.find((r) => r.item === selectedProduceId) || learned[0];
      if (!recipe) throw new Error("找不到可製作的配方");

      const isWeapon = recipe.itemLv >= 1 && recipe.itemLv <= 3;
      const extra = {
        element: isWeapon ? prodExtraElement : null,
        stars: isWeapon ? prodExtraStars : 0,
      };
      const limit = computeManualProduceLimit(liveSnapshot, recipe, craftCatalogCache, extra);
      if (limit.maxQty < 1) throw new Error(limit.reason || "背包材料或 SP 不足，無法手動製作");

      const qty = Math.max(1, Math.min(limit.maxQty, Math.floor(Number(requestedQty) || 1)));
      const beforeCount = countBagUsable(liveSnapshot, recipe.item);
      const cmd = {
        type: "produce",
        itemId: recipe.item,
        qty,
        ...(extra.element ? { element: extra.element } : {}),
        ...(extra.stars > 0 ? { stars: extra.stars } : {}),
      };
      const res = await sendCharacterCommand(charId, cmd);
      if (!res.ok) throw new Error(`手動製作失敗：${res.error}`);
      if (!res.snapshot?.character) await fetchFreshSnapshot(charId);

      const afterCount = countBagUsable(liveSnapshot, recipe.item);
      const madeDelta = Math.max(0, afterCount - beforeCount);
      prodStatusNotice = {
        tone: "ok",
        text: madeDelta > 0
          ? `✓ 手動製作「${recipe.name}」×${qty} 完成（成功獲得 ×${madeDelta}）`
          : `✓ 已送出手動製作「${recipe.name}」×${qty}（本次未成功或成品為不可堆疊裝備）`,
      };
    } catch (err) {
      prodStatusNotice = { tone: "error", text: err?.message || String(err) };
    } finally {
      runningKind = null;
      abortRequested = false;
      await enhanceCraftPanels(true);
    }
  }

  async function runManualArrow(requestedQty) {
    if (runningKind || !craftCatalogCache) return;
    runningKind = "arrow";
    abortRequested = false;
    arrowRunLog = [];
    arrowStatusNotice = { tone: "busy", text: "手動製作箭矢中…" };
    await enhanceCraftPanels(true);

    try {
      const charId = await resolveActiveCharId();
      if (!charId) throw new Error("無法確認目前角色 ID，請稍後再試");
      await fetchFreshSnapshot(charId);

      const allArrows = craftCatalogCache.arrowRecipes || [];
      const recipe = allArrows.find((r) => r.source === selectedArrowSource) || allArrows[0];
      if (!recipe) throw new Error("找不到可製作的箭矢配方");

      const limit = computeManualArrowLimit(liveSnapshot, recipe);
      if (limit.maxQty < 1) throw new Error(limit.reason || "背包材料或 SP 不足，無法手動製作箭矢");

      const qty = Math.max(1, Math.min(limit.maxQty, Math.floor(Number(requestedQty) || 1)));
      const res = await sendCharacterCommand(charId, {
        type: "makeArrow",
        itemId: recipe.source,
        qty,
      });
      if (!res.ok) throw new Error(`手動製作箭矢失敗：${res.error}`);
      if (!res.snapshot?.character) await fetchFreshSnapshot(charId);

      const outTxt = (recipe.make || []).map((o) => `${o.name} ×${(o.qty * qty).toLocaleString()}`).join("、");
      arrowStatusNotice = {
        tone: "ok",
        text: `✓ 手動製作箭矢完成：消耗 ${recipe.sourceName} ×${qty} → ${outTxt}`,
      };
    } catch (err) {
      arrowStatusNotice = { tone: "error", text: err?.message || String(err) };
    } finally {
      runningKind = null;
      abortRequested = false;
      await enhanceCraftPanels(true);
    }
  }

  async function runArrowAutomation(mode = "buy_and_brew") {
    if (runningKind || !craftCatalogCache) return;
    runningKind = "arrow";
    abortRequested = false;
    arrowRunLog = [];
    arrowStatusNotice = { tone: "busy", text: mode === "buy_only" ? "準備自動採買箭矢材料…" : "準備自動採買並開始製作箭矢…" };
    await enhanceCraftPanels(true);

    try {
      const charId = await resolveActiveCharId();
      if (!charId) throw new Error("無法確認目前角色 ID，請稍後再試");
      await fetchFreshSnapshot(charId);
      if (arrowUseStorage) {
        pushLog("arrow", "讀取最新倉庫庫存…");
        await fetchFreshStorage(true);
      }

      const c = liveSnapshot?.character;
      if (!c) throw new Error("無法讀取角色資料");
      if (liveSnapshot.activity === "dead") throw new Error("角色處於死亡狀態，無法執行");
      if (mode === "buy_and_brew" && liveSnapshot.craftBatch) {
        throw new Error("目前已有進行中的批次製作，請先按「停止批次製作」");
      }

      const allArrows = craftCatalogCache.arrowRecipes || [];
      const recipe = allArrows.find((r) => r.source === selectedArrowSource) || allArrows[0];
      if (!recipe) throw new Error("找不到可製作的箭矢配方");

      const maxQty = arrowUseStorage ? CRAFT_LOOP_MAX : CRAFT_BATCH_MAX;
      const qty = Math.max(1, Math.min(maxQty, Math.floor(Number(arrowTargetQty) || 1)));
      const analysis = analyzeArrowRecipe(liveSnapshot, liveStorage, craftCatalogCache, recipe, qty, {
        useStorage: arrowUseStorage,
        autoBuyShop: arrowAutoBuyShop,
      });

      if (analysis.zenyShortfall > 0) {
        throw new Error(`Zeny 不足（採買需 ${analysis.totalBuyZeny.toLocaleString()} Z，尚差 ${analysis.zenyShortfall.toLocaleString()} Z）`);
      }
      if (mode === "buy_and_brew" && !analysis.canCraftNow) {
        throw new Error(`材料「${analysis.line.name}」不足（缺 ${analysis.line.shortfall} 個）`);
      }

      const originMap = String(liveSnapshot.mapId || "");
      const townsMap = craftCatalogCache.towns || {};
      const route = planPharmacyShoppingRoute(analysis, originMap, townsMap, liveSnapshot.saveMap);

      if (liveSnapshot.activity && liveSnapshot.activity !== "stopped") {
        pushLog("arrow", "停止目前掛機…");
        const stopRes = await sendCharacterCommand(charId, { type: "stop" });
        if (!stopRes.ok) throw new Error(`停止掛機失敗：${stopRes.error}`);
        if (!stopRes.snapshot?.character) await fetchFreshSnapshot(charId);
      }

      const offloadMatIds = new Set([recipe.source]);
      const needStorageDuringShop = Boolean(arrowUseStorage && (analysis.heavyForSingleBag || analysis.anyFromStorage));
      const { totalBoughtItems, totalSpentEstimate } = await executeShoppingRoute(charId, route, {
        useStorage: arrowUseStorage,
        needStorageDuringShop,
        offloadMatIds,
        kind: "arrow",
      });

      if (abortRequested) throw new Error("已手動停止");

      if (arrowReturnOrigin && hasKafraStorage(originMap) && liveSnapshot.mapId !== originMap) {
        pushLog("arrow", `返回原城鎮 ${townsMap[originMap] || originMap}…`);
        const back = await sendCharacterCommand(charId, { type: "selectMap", mapId: originMap });
        if (!back.ok) throw new Error(`返回原城鎮失敗：${back.error}`);
        if (!back.snapshot?.character) await fetchFreshSnapshot(charId);
      }

      if (mode === "buy_only") {
        if (arrowUseStorage) await fetchFreshStorage(true);
        arrowStatusNotice = {
          tone: "ok",
          text: totalBoughtItems > 0
            ? `✓ 採買完成：購入 ${analysis.line.name} ×${totalBoughtItems.toLocaleString()}（約 ${totalSpentEstimate.toLocaleString()} Z）`
            : "✓ 材料已齊全，無需採買",
        };
        return;
      }

      const curMap = String(liveSnapshot.mapId || "");
      const inTown = Boolean(townsMap[curMap]) || hasKafraStorage(curMap);
      if (!inTown || (arrowUseStorage && !hasKafraStorage(curMap))) {
        const dest = hasKafraStorage(originMap) ? originMap : "aldebaran";
        pushLog("arrow", `前往有倉庫的城鎮 ${townsMap[dest] || dest}…`);
        const mv = await sendCharacterCommand(charId, { type: "selectMap", mapId: dest });
        if (!mv.ok) throw new Error(`前往城鎮失敗：${mv.error}`);
        if (!mv.snapshot?.character) await fetchFreshSnapshot(charId);
      }

      const wBeforeCraft = estimateBagWeight(liveSnapshot, allWeightsCache);
      if (wBeforeCraft.weightPct >= 50) {
        if (arrowUseStorage && hasKafraStorage(liveSnapshot.mapId)) {
          const okLight = await offloadMatIdsToStorage(charId, offloadMatIds, 48, "arrow");
          if (!okLight) {
            throw new Error(`目前負重 ${Math.round(estimateBagWeight(liveSnapshot, allWeightsCache).weightPct)}% ≥ 50%，無法製作箭矢；請先存倉其他物品`);
          }
        } else {
          throw new Error(`目前負重 ${Math.round(wBeforeCraft.weightPct)}% ≥ 50%，請先減輕負重或勾選「使用倉庫」`);
        }
      }

      const useLoop = Boolean(arrowUseStorage && hasKafraStorage(liveSnapshot.mapId) && !analysis.anyEquippedConflict);
      const validSell = arrowSellIds.filter((id) =>
        analysis.outputs.some((o) => o.itemId === id && !o.isEquippedAmmo && !o.noSell)
      );
      const craftCmd = {
        type: "craftBatch",
        itemId: recipe.source,
        qty,
        arrow: true,
        ...(useLoop ? { store: true, fetch: true } : {}),
        ...(arrowQuiver && analysis.quiverable ? { quiver: true } : {}),
        ...(arrowSelfBuffs ? { buffs: true } : {}),
        ...(validSell.length ? { sell: validSell } : {}),
      };
      pushLog("arrow", `啟動坐下批次製作箭矢「${analysis.line.name} ×${qty.toLocaleString()} 次」…`);
      const craftRes = await sendCharacterCommand(charId, craftCmd);
      if (!craftRes.ok) throw new Error(`啟動製作箭矢失敗：${craftRes.error}`);
      if (!craftRes.snapshot?.character) await fetchFreshSnapshot(charId);
      if (arrowUseStorage) await fetchFreshStorage(true);

      const buySummary = totalBoughtItems > 0
        ? `已採買 ${totalBoughtItems.toLocaleString()} 個（約 ${totalSpentEstimate.toLocaleString()} Z），`
        : "";
      arrowStatusNotice = {
        tone: "ok",
        text: `✓ ${buySummary}已啟動坐下批次製作箭矢「${analysis.line.name} ×${qty.toLocaleString()} 次」`,
      };
    } catch (err) {
      arrowStatusNotice = { tone: "error", text: err?.message || String(err) };
    } finally {
      runningKind = null;
      abortRequested = false;
      await enhanceCraftPanels(true);
    }
  }

  function getLearnedProduceRecipes() {
    const skills = liveSnapshot?.character?.skills || {};
    if (!Array.isArray(craftCatalogCache?.produceRecipes)) return [];
    return craftCatalogCache.produceRecipes.filter((r) => Number(skills[r.skill] || 0) >= (r.skillLv || 1));
  }

  function hasArrowSkill() {
    return Number(liveSnapshot?.character?.skills?.AC_MAKINGARROW || 0) >= 1
      && Array.isArray(craftCatalogCache?.arrowRecipes)
      && craftCatalogCache.arrowRecipes.length > 0;
  }

  function findCraftGroups() {
    return findCraftGroupsInDoc(document);
  }

  function ensureShellWithPersistentSearch(group, legend, panelKey, placeholder, getValue, onValueChange) {
    let box = group.querySelector(`:scope > .pq-pharm-box[data-pq-pharm="${panelKey}"]`);
    if (!box) {
      box = document.createElement("div");
      box.className = "xp-sunken pq-pharm-box";
      box.dataset.pqPharm = panelKey;

      const head = document.createElement("div");
      head.className = "pq-pharm-head";
      const searchWrap = document.createElement("div");
      searchWrap.className = "pq-pharm-search-wrap";
      const searchIn = document.createElement("input");
      searchIn.type = "search";
      searchIn.className = "xp-input pq-pharm-search-in";
      searchIn.placeholder = placeholder;
      searchIn.setAttribute("aria-label", placeholder);
      searchIn.value = getValue();
      searchIn.addEventListener("input", () => {
        onValueChange(searchIn.value);
      });
      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "xp-btn small pq-pharm-search-clear";
      clearBtn.textContent = "×";
      clearBtn.title = "清除搜尋";
      clearBtn.hidden = !searchIn.value;
      clearBtn.addEventListener("click", () => {
        searchIn.value = "";
        onValueChange("");
        searchIn.focus();
      });
      searchWrap.append(searchIn, clearBtn);

      const body = document.createElement("div");
      body.className = "pq-pharm-body";
      box.append(head, searchWrap, body);
      legend.insertAdjacentElement("afterend", box);
    }
    const searchIn = box.querySelector(":scope > .pq-pharm-search-wrap > .pq-pharm-search-in");
    const clearBtn = box.querySelector(":scope > .pq-pharm-search-wrap > .pq-pharm-search-clear");
    if (searchIn) {
      searchIn.disabled = Boolean(runningKind);
      if (document.activeElement !== searchIn && searchIn.value !== getValue()) {
        searchIn.value = getValue();
      }
    }
    if (clearBtn) clearBtn.hidden = !getValue();
    return {
      box,
      head: box.querySelector(":scope > .pq-pharm-head"),
      body: box.querySelector(":scope > .pq-pharm-body"),
    };
  }

  function renderProduceBox(panelInfo) {
    const { group, legend } = panelInfo;
    const learned = getLearnedProduceRecipes();
    if (!liveSnapshot?.character || learned.length === 0) {
      group.classList.remove("pq-pharm-replace-native");
      const old = group.querySelector(':scope > .pq-pharm-box[data-pq-pharm="produce"]');
      if (old) old.remove();
      if (liveSnapshot?.character && learned.length === 0 && !catalogForceTried) {
        catalogForceTried = true;
        void ensureCatalog(true).then(() => scheduleEnhance());
      }
      return;
    }

    group.classList.toggle("pq-pharm-replace-native", !prodShowNative);

    const hasBs = learned.some((r) => r.skill.startsWith("BS_"));
    const hasPharm = learned.some((r) => r.skill === "AM_PHARMACY");
    const hasSageCon = learned.some((r) => r.skill === "SA_CREATECON");
    const panelTitle = hasPharm && !hasBs
      ? "藥水製作自動化"
      : hasBs && !hasPharm
        ? "鍛造／冶煉自動化"
        : hasSageCon && !hasBs && !hasPharm
          ? "元素肯貝特製作"
          : "製作自動化";

    const { box, head, body } = ensureShellWithPersistentSearch(
      group,
      legend,
      "produce",
      "快速搜尋要做的物品、材料或技能…",
      () => prodSearch,
      (val) => {
        prodSearch = val;
        prodStatusNotice = null;
        void enhanceCraftPanels(true);
      }
    );

    const filtered = filterProduceRecipes(learned, prodSearch, craftCatalogCache, {
      skillCat: hasBs ? prodSkillCat : "all",
    });

    if (filtered.length > 0 && !filtered.some((r) => r.item === selectedProduceId)) {
      selectedProduceId = filtered[0].item;
    } else if (!selectedProduceId && learned.length > 0) {
      selectedProduceId = learned[0].item;
    }
    const recipe = filtered.find((r) => r.item === selectedProduceId)
      || learned.find((r) => r.item === selectedProduceId)
      || learned[0];

    const maxQtyCap = prodUseStorage ? CRAFT_LOOP_MAX : CRAFT_BATCH_MAX;
    if (prodTargetQty > maxQtyCap) prodTargetQty = maxQtyCap;
    if (prodTargetQty < 1) prodTargetQty = 1;

    const isWeapon = recipe.itemLv >= 1 && recipe.itemLv <= 3;
    if (!isWeapon) {
      prodExtraElement = null;
      prodExtraStars = 0;
    } else if (prodExtraElement && prodExtraStars > 2) {
      prodExtraStars = 2;
    }

    const subMatch = findPreCraftSubRecipe(recipe, craftCatalogCache, liveSnapshot.character.skills);
    const analysis = analyzeProduceRecipe(liveSnapshot, liveStorage, craftCatalogCache, recipe, prodTargetQty, {
      useStorage: prodUseStorage,
      autoBuyShop: prodAutoBuyShop,
      autoBuyManual: prodAutoBuyManual,
      preCraftBase: Boolean(subMatch && prodPreCraftBase),
      element: prodExtraElement,
      stars: prodExtraStars,
    });
    const route = planPharmacyShoppingRoute(analysis, liveSnapshot.mapId, craftCatalogCache.towns || {}, liveSnapshot.saveMap);
    const activeBatch = liveSnapshot.craftBatch || null;
    const weightInfo = estimateBagWeight(liveSnapshot, allWeightsCache);
    const hasCartFeature = Boolean(liveSnapshot.cart) || Number(liveSnapshot.character?.skills?.MC_PUSHCART || 0) > 0;
    const cartCap = hasCartFeature
      ? computeCartCarryCapacity(liveSnapshot, analysis, allWeightsCache, { keepBagUnder50: cartKeepBagUnder50 })
      : null;
    if (prodMode === "cart_field" && partyFetchedCharId !== liveCharId && !partyLoading) {
      void fetchPartyMembers(true).then(() => scheduleEnhance());
    }

    const manualProd = computeManualProduceLimit(liveSnapshot, recipe, craftCatalogCache, {
      element: isWeapon ? prodExtraElement : null,
      stars: isWeapon ? prodExtraStars : 0,
    });

    const sig = JSON.stringify([
      liveCharId,
      prodMode,
      prodSearch,
      prodSkillCat,
      recipe.item,
      prodTargetQty,
      prodExtraElement,
      prodExtraStars,
      prodAutoBuyShop,
      prodAutoBuyManual,
      prodPreCraftBase,
      prodUseStorage,
      prodSelfBuffs,
      prodReturnOrigin,
      prodShowNative,
      cartTargetMapId,
      cartKeepBagUnder50,
      cartAutoStartField,
      cartAutoDrinkSp,
      cartAutoDepositAfter,
      partyLoading,
      partyMembers.map((m) => [m.id, m.mapId, m.running]),
      Boolean(liveSnapshot.cart),
      Boolean(liveSnapshot.vend),
      cartCap ? [Math.round(cartCap.cartWeight), cartCap.maxUnits] : null,
      runningKind,
      storageLoading,
      Boolean(liveStorage),
      liveSnapshot.mapId,
      liveSnapshot.activity,
      liveSnapshot.character.zeny,
      Math.floor(Number(liveSnapshot.character.sp) || 0),
      manualProd.maxQty,
      manualProd.reason,
      Math.round(weightInfo.weightPct),
      activeBatch ? [activeBatch.itemId, activeBatch.remaining, activeBatch.made, activeBatch.failed] : null,
      analysis.lines.map((l) => [l.itemId, l.bag, l.cart, l.stored, l.shortfall, l.willBuyQty, l.subtotal]),
      prodStatusNotice,
      prodRunLog,
      filtered.length,
    ]);
    if (box.dataset.pqPharmSig === sig && body.firstElementChild) return;
    box.dataset.pqPharmSig = sig;

    // Update header
    head.replaceChildren();
    const titleWrap = document.createElement("div");
    titleWrap.className = "pq-pharm-title-wrap";
    const title = document.createElement("strong");
    title.textContent = panelTitle;
    const badge = document.createElement("span");
    badge.className = `pq-pharm-badge${runningKind === "produce" ? " is-run" : activeBatch ? " is-batch" : ""}`;
    badge.textContent = runningKind === "produce"
      ? "執行中…"
      : activeBatch
        ? `批次製作中（剩 ${activeBatch.remaining}）`
        : (analysis.isInstant ? "不耗 SP・自動買工具與存倉" : "自動採買商店材料");
    titleWrap.append(title, badge);

    const headRight = document.createElement("div");
    headRight.className = "pq-pharm-head-btns";
    const reloadStorBtn = document.createElement("button");
    reloadStorBtn.type = "button";
    reloadStorBtn.className = "xp-btn small";
    reloadStorBtn.disabled = Boolean(runningKind) || storageLoading;
    reloadStorBtn.textContent = storageLoading ? "讀取倉庫…" : (liveStorage ? "更新倉庫" : "讀取倉庫");
    reloadStorBtn.addEventListener("click", async () => {
      await fetchFreshStorage(true);
      void enhanceCraftPanels(true);
    });
    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "xp-btn small";
    toggleBtn.textContent = prodShowNative ? "隱藏原生" : "原生清單";
    toggleBtn.addEventListener("click", () => {
      prodShowNative = !prodShowNative;
      void enhanceCraftPanels(true);
    });
    headRight.append(reloadStorBtn, toggleBtn);
    head.append(titleWrap, headRight);

    // Update body
    body.replaceChildren();

    // Mode switcher when character has Pushcart / MC_PUSHCART (Alchemist / Blacksmith)
    if (hasCartFeature) {
      const modeRow = document.createElement("div");
      modeRow.className = "pq-pharm-mode-bar";
      const mkModeBtn = (id, label) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `xp-btn small pq-pharm-mode-btn${prodMode === id ? " is-active" : ""}`;
        b.disabled = Boolean(runningKind);
        b.textContent = label;
        b.addEventListener("click", () => {
          if (prodMode === id) return;
          prodMode = id;
          prodStatusNotice = null;
          if (id === "cart_field") void fetchPartyMembers(true).then(() => enhanceCraftPanels(true));
          else void enhanceCraftPanels(true);
        });
        return b;
      };
      modeRow.append(
        mkModeBtn("town", "城鎮倉庫模式"),
        mkModeBtn("cart_field", "🛒 推車帶去隊友地圖做")
      );
      body.append(modeRow);
    }

    // Blacksmith category pills when multiple categories exist
    if (hasBs) {
      const availCats = BS_CATEGORY_META.filter((c) => c.id === "all" || learned.some((r) => c.match(r.skill)));
      if (availCats.length > 2) {
        const catBar = document.createElement("div");
        catBar.className = "pq-pharm-cats";
        for (const c of availCats) {
          const b = document.createElement("button");
          b.type = "button";
          b.className = `xp-btn small pq-pharm-preset${prodSkillCat === c.id ? " is-active" : ""}`;
          b.disabled = Boolean(runningKind);
          b.textContent = c.label;
          b.addEventListener("click", () => {
            prodSkillCat = c.id;
            prodStatusNotice = null;
            void enhanceCraftPanels(true);
          });
          catBar.append(b);
        }
        body.append(catBar);
      }
    }

    // Quick clickable matches when user typed a search term
    if (prodSearch.trim()) {
      if (filtered.length === 0) {
        const empty = document.createElement("div");
        empty.className = "pq-pharm-muted";
        empty.textContent = `找不到符合「${prodSearch.trim()}」的已學配方。`;
        body.append(empty);
        return;
      }
      const chipWrap = document.createElement("div");
      chipWrap.className = "pq-pharm-chips";
      for (const r of filtered.slice(0, 10)) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = `xp-btn small pq-pharm-chip${r.item === recipe.item ? " is-active" : ""}`;
        chip.disabled = Boolean(runningKind);
        chip.textContent = r.name;
        chip.addEventListener("click", () => {
          selectedProduceId = r.item;
          prodStatusNotice = null;
          void enhanceCraftPanels(true);
        });
        chipWrap.append(chip);
      }
      body.append(chipWrap);
    }

    // Recipe selector + qty + presets
    const ctrlRow = document.createElement("div");
    ctrlRow.className = "pq-pharm-ctrl-row";

    const sel = document.createElement("select");
    sel.className = "xp-input pq-pharm-select";
    sel.disabled = Boolean(runningKind);
    sel.setAttribute("aria-label", "選擇自動製作配方");
    const listForSelect = filtered.length ? filtered : learned;
    for (const r of listForSelect) {
      const opt = document.createElement("option");
      opt.value = String(r.item);
      const rateR = computeProduceRateRange(liveSnapshot, r);
      const rateTxt = rateR.min === rateR.max ? `${rateR.min}%` : `${rateR.min}-${rateR.max}%`;
      const probe = analyzeProduceRecipe(liveSnapshot, liveStorage, craftCatalogCache, r, 1, { useStorage: prodUseStorage });
      const capTxt = probe.maxByFarmMats != null ? ` · 材料可做 ${probe.maxByFarmMats}` : " · 全商店材";
      opt.textContent = `${r.name}（${rateTxt}${capTxt}）`;
      if (r.item === recipe.item) opt.selected = true;
      sel.append(opt);
    }
    sel.addEventListener("change", () => {
      selectedProduceId = Number(sel.value);
      prodStatusNotice = null;
      void enhanceCraftPanels(true);
    });

    const qtyWrap = document.createElement("div");
    qtyWrap.className = "pq-pharm-qty-wrap";
    const qtyLbl = document.createElement("span");
    qtyLbl.textContent = "數量";
    const qtyIn = document.createElement("input");
    qtyIn.type = "number";
    qtyIn.min = "1";
    qtyIn.max = String(maxQtyCap);
    qtyIn.className = "xp-input pq-pharm-qty-in";
    qtyIn.value = String(prodTargetQty);
    qtyIn.disabled = Boolean(runningKind);
    qtyIn.setAttribute("aria-label", "自動製作目標數量");
    qtyIn.addEventListener("change", () => {
      prodTargetQty = Math.max(1, Math.min(maxQtyCap, Math.floor(Number(qtyIn.value) || 1)));
      prodStatusNotice = null;
      void enhanceCraftPanels(true);
    });
    qtyWrap.append(qtyLbl, qtyIn);

    const presetsWrap = document.createElement("div");
    presetsWrap.className = "pq-pharm-presets";
    const presets = isWeapon ? [1, 5, 10, 20] : [10, 50, 100, 500];
    for (const n of presets) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `xp-btn small pq-pharm-preset${prodTargetQty === n ? " is-active" : ""}`;
      b.disabled = Boolean(runningKind);
      b.textContent = String(n);
      b.addEventListener("click", () => {
        prodTargetQty = Math.min(maxQtyCap, n);
        prodStatusNotice = null;
        void enhanceCraftPanels(true);
      });
      presetsWrap.append(b);
    }
    if (analysis.maxByFarmMats != null && analysis.maxByFarmMats > 0) {
      const capped = Math.min(maxQtyCap, analysis.maxByFarmMats);
      const maxBtn = document.createElement("button");
      maxBtn.type = "button";
      maxBtn.className = `xp-btn small pq-pharm-preset${prodTargetQty === capped ? " is-active" : ""}`;
      maxBtn.disabled = Boolean(runningKind);
      maxBtn.textContent = `全做(${capped})`;
      maxBtn.addEventListener("click", () => {
        prodTargetQty = capped;
        prodStatusNotice = null;
        void enhanceCraftPanels(true);
      });
      presetsWrap.append(maxBtn);
    }

    ctrlRow.append(sel, qtyWrap, presetsWrap);
    body.append(ctrlRow);

    // 2-stage pre-craft toggle when recipe uses a craftable base potion (e.g. Slim White <- White Potion <- White Herb)
    if (subMatch) {
      const preRow = document.createElement("div");
      preRow.className = "pq-pharm-filter-row";
      const preLbl = document.createElement("label");
      preLbl.className = "pq-pharm-check";
      const preCb = document.createElement("input");
      preCb.type = "checkbox";
      preCb.checked = prodPreCraftBase;
      preCb.disabled = Boolean(runningKind);
      preCb.addEventListener("change", () => {
        prodPreCraftBase = preCb.checked;
        prodStatusNotice = null;
        void enhanceCraftPanels(true);
      });
      preLbl.append(
        preCb,
        document.createTextNode(`先自製「${subMatch.subRecipe.name}」再做「${recipe.name}」（取代直接從商店買 ${subMatch.subRecipe.name}，且單趟更輕省傳送費）`)
      );
      preRow.append(preLbl);
      body.append(preRow);
    }

    // Blacksmith weapon forging extras (element stone + star crumbs)
    if (isWeapon) {
      const extraRow = document.createElement("div");
      extraRow.className = "pq-pharm-extras";

      const elLbl = document.createElement("label");
      elLbl.className = "pq-pharm-inline";
      elLbl.textContent = "屬性石 ";
      const elSel = document.createElement("select");
      elSel.className = "xp-input";
      elSel.disabled = Boolean(runningKind);
      const noneOpt = document.createElement("option");
      noneOpt.value = "";
      noneOpt.textContent = "不加";
      elSel.append(noneOpt);
      for (const st of ELEMENT_STONES) {
        const bag = countBagUsable(liveSnapshot, st.id);
        const stor = prodUseStorage && liveStorage ? countStorageUsable(liveStorage, st.id) : 0;
        const opt = document.createElement("option");
        opt.value = String(st.id);
        const name = craftCatalogCache.items?.[String(st.id)]?.n || st.fallback;
        opt.textContent = `${name}（有 ${bag + stor} · -25%）`;
        if (prodExtraElement === st.id) opt.selected = true;
        elSel.append(opt);
      }
      elSel.addEventListener("change", () => {
        prodExtraElement = elSel.value ? Number(elSel.value) : null;
        if (prodExtraElement && prodExtraStars > 2) prodExtraStars = 2;
        void enhanceCraftPanels(true);
      });
      elLbl.append(elSel);

      const stLbl = document.createElement("label");
      stLbl.className = "pq-pharm-inline";
      const starName = craftCatalogCache.items?.[String(STAR_CRUMB_ID)]?.n || "星星的角";
      const starHave = countBagUsable(liveSnapshot, STAR_CRUMB_ID) + (prodUseStorage && liveStorage ? countStorageUsable(liveStorage, STAR_CRUMB_ID) : 0);
      stLbl.textContent = `${starName}（有 ${starHave}）`;
      const stSel = document.createElement("select");
      stSel.className = "xp-input";
      stSel.disabled = Boolean(runningKind);
      const maxS = prodExtraElement ? 2 : 3;
      for (let k = 0; k <= maxS; k += 1) {
        const opt = document.createElement("option");
        opt.value = String(k);
        opt.textContent = k === 0 ? "0 個" : `${k} 個（ATK +${k >= 3 ? 40 : 5 * k} · -${15 * k}%）`;
        if (prodExtraStars === k) opt.selected = true;
        stSel.append(opt);
      }
      stSel.addEventListener("change", () => {
        prodExtraStars = Number(stSel.value) || 0;
        void enhanceCraftPanels(true);
      });
      stLbl.append(stSel);

      extraRow.append(elLbl, stLbl);
      body.append(extraRow);
    }

    // Material breakdown table
    const table = document.createElement("div");
    table.className = "pq-pharm-mat-list";
    for (const l of analysis.lines) {
      const row = document.createElement("div");
      row.className = `pq-pharm-mat-row${l.shortfall > 0 && !l.shopBuyable ? " is-missing" : ""}${l.willBuyQty > 0 ? " is-buy" : ""}`;

      const nameEl = document.createElement("span");
      nameEl.className = "pq-pharm-mat-name";
      nameEl.textContent = `${l.name}${l.isManual ? "（說明書）" : l.isTool ? "（工具）" : ""}`;

      const countEl = document.createElement("span");
      countEl.className = "pq-pharm-mat-cnt";
      const cartPart = l.cart > 0 ? `+車${l.cart}` : "";
      const storPart = prodUseStorage && liveStorage ? `+倉${l.stored}` : "";
      countEl.textContent = `有 ${l.bag}${cartPart}${storPart} / 需 ${l.needed}`;

      const srcEl = document.createElement("span");
      srcEl.className = "pq-pharm-mat-src";
      if (l.isPreCraftBase) {
        srcEl.classList.add(l.preCraftQty > 0 ? "is-shop" : "is-ok");
        srcEl.textContent = l.preCraftQty > 0
          ? `先自製 ${l.preCraftQty.toLocaleString()} 個（不買商店）`
          : "✓ 既有足夠";
      } else if (l.shortfall === 0) {
        srcEl.classList.add("is-ok");
        srcEl.textContent = l.isManual && l.bag < 1 && l.stored >= 1 ? "✓ 倉庫取出" : "✓ 齊全";
      } else if (l.willBuyQty > 0) {
        const place = l.shopChoice.general ? "通用商店" : (l.shopChoice.townName || l.shopChoice.town);
        srcEl.classList.add("is-shop");
        srcEl.textContent = `買 ${l.willBuyQty.toLocaleString()}（${place} · ${l.subtotal.toLocaleString()} Z）`;
      } else if (l.shopBuyable && l.isManual) {
        srcEl.classList.add("is-warn");
        srcEl.textContent = `缺說明書（${l.unitPrice.toLocaleString()} Z，未勾自動買）`;
      } else if (l.shopBuyable) {
        srcEl.classList.add("is-warn");
        srcEl.textContent = `缺 ${l.shortfall}（未勾自動採買）`;
      } else {
        srcEl.classList.add("is-danger");
        srcEl.textContent = `缺 ${l.shortfall}（非商店掉落物）`;
      }

      row.append(nameEl, countEl, srcEl);
      table.append(row);
    }
    body.append(table);

    // Summary
    const sumRow = document.createElement("div");
    sumRow.className = "pq-pharm-summary";
    const rateTxt = analysis.rate.min === analysis.rate.max ? `${analysis.rate.min}%` : `${analysis.rate.min}–${analysis.rate.max}%`;
    const routeTxt = route.length
      ? `採買路線：${route.map((s) => `${s.townName}(${s.items.length}項)`).join(" → ")}`
      : "商店材料與工具皆齊全，免傳送採買";
    sumRow.textContent = `成功率 ${rateTxt} · SP ${analysis.spCost}${analysis.isInstant ? "（立即批次）" : ""} · 採買費 ${analysis.totalBuyZeny.toLocaleString()} Z（持有 ${analysis.currentZeny.toLocaleString()} Z） · ${routeTxt}`;
    body.append(sumRow);

    if (analysis.missingFarmMats.length > 0) {
      const warn = document.createElement("div");
      warn.className = "pq-pharm-warn";
      const txt = document.createElement("span");
      txt.textContent = `⚠ 非商店材料不足：${analysis.missingFarmMats.map((m) => `${m.name}缺 ${m.shortfall}`).join("、")}`;
      warn.append(txt);
      if (analysis.maxByFarmMats != null && analysis.maxByFarmMats > 0) {
        const fixBtn = document.createElement("button");
        fixBtn.type = "button";
        fixBtn.className = "xp-btn small";
        fixBtn.disabled = Boolean(runningKind);
        fixBtn.textContent = `改為最多可做 ${analysis.maxByFarmMats} 個`;
        fixBtn.addEventListener("click", () => {
          prodTargetQty = Math.min(maxQtyCap, analysis.maxByFarmMats);
          prodStatusNotice = null;
          void enhanceCraftPanels(true);
        });
        warn.append(fixBtn);
      }
      body.append(warn);
    } else if (analysis.zenyShortfall > 0) {
      const warn = document.createElement("div");
      warn.className = "pq-pharm-warn";
      warn.textContent = `⚠ Zeny 不足：還差 ${analysis.zenyShortfall.toLocaleString()} Z`;
      body.append(warn);
    }

    // Manual instant craft bar (direct `produce` with bag materials & current SP, no warp/shop/storage)
    const manualBar = document.createElement("div");
    manualBar.className = "pq-pharm-manual-bar";
    const mTitle = document.createElement("span");
    mTitle.className = "pq-pharm-manual-lbl";
    mTitle.textContent = "手動即時製作";
    manualBar.append(mTitle);

    const mBtns = document.createElement("div");
    mBtns.className = "pq-pharm-manual-btns";
    const mOneBtn = document.createElement("button");
    mOneBtn.type = "button";
    mOneBtn.className = "xp-btn small pq-pharm-manual-btn";
    mOneBtn.disabled = Boolean(runningKind) || Boolean(activeBatch) || manualProd.maxQty < 1;
    mOneBtn.textContent = "手動 ×1";
    mOneBtn.title = manualProd.maxQty >= 1
      ? `立即使用背包材料與目前 SP 製作 1 次「${recipe.name}」（不傳送、不採買）`
      : (manualProd.reason || "目前無法手動製作");
    mOneBtn.addEventListener("click", () => { void runManualProduce(1); });
    mBtns.append(mOneBtn);

    if (manualProd.maxQty > 1) {
      const targetManual = Math.min(prodTargetQty, manualProd.maxQty);
      if (targetManual > 1 && targetManual < manualProd.maxQty) {
        const mQtyBtn = document.createElement("button");
        mQtyBtn.type = "button";
        mQtyBtn.className = "xp-btn small pq-pharm-manual-btn";
        mQtyBtn.disabled = Boolean(runningKind) || Boolean(activeBatch);
        mQtyBtn.textContent = `手動 ×${targetManual}`;
        mQtyBtn.title = `立即使用背包材料與目前 SP 製作 ${targetManual} 次`;
        mQtyBtn.addEventListener("click", () => { void runManualProduce(targetManual); });
        mBtns.append(mQtyBtn);
      }
      const mMaxBtn = document.createElement("button");
      mMaxBtn.type = "button";
      mMaxBtn.className = "xp-btn small pq-pharm-manual-btn";
      mMaxBtn.disabled = Boolean(runningKind) || Boolean(activeBatch);
      mMaxBtn.textContent = `手動全做 ×${manualProd.maxQty}`;
      mMaxBtn.title = `立即以目前背包材料與 SP 製作上限 ${manualProd.maxQty} 次（單次最高 100）`;
      mMaxBtn.addEventListener("click", () => { void runManualProduce(manualProd.maxQty); });
      mBtns.append(mMaxBtn);
    }
    manualBar.append(mBtns);

    const mHint = document.createElement("span");
    mHint.className = "pq-pharm-manual-hint";
    mHint.textContent = manualProd.maxQty > 0
      ? `不傳送・不採買，直接消耗背包與 SP（最多 ${manualProd.maxQty} 次${manualProd.singleOnly ? "，屬性／強悍單次做" : ""}）`
      : `${manualProd.reason || "背包材料或 SP 不足"}`;
    manualBar.append(mHint);
    body.append(manualBar);

    if (prodMode === "cart_field" && hasCartFeature) {
      // Pushcart + Teammate Map section
      const cartBox = document.createElement("div");
      cartBox.className = "pq-pharm-cart-box";

      if (!liveSnapshot.cart) {
        const warn = document.createElement("div");
        warn.className = "pq-pharm-warn";
        warn.textContent = "⚠ 尚未租用手推車，請先在有卡普拉的城鎮租用手推車。";
        cartBox.append(warn);
      } else if (liveSnapshot.vend) {
        const warn = document.createElement("div");
        warn.className = "pq-pharm-warn";
        warn.textContent = "⚠ 目前擺攤中，請先收攤才能將材料塞入手推車或取出。";
        cartBox.append(warn);
      } else if (cartCap) {
        const capLine = document.createElement("div");
        capLine.className = "pq-pharm-cart-cap";
        capLine.textContent = `推車 ${Math.round(cartCap.cartWeight).toLocaleString()} / ${Math.round(cartCap.cartMaxWeight).toLocaleString()} 重 · 背包 ${Math.round(cartCap.bagWeight).toLocaleString()} / ${Math.round(cartCap.weightMax).toLocaleString()} 重 · 本批材料重 ${Math.round(cartCap.totalNeededWeight).toLocaleString()}（單趟最多可載 ${cartCap.maxUnits.toLocaleString()} 份）`;
        cartBox.append(capLine);

        if (!cartCap.fitsSingleTrip && cartCap.maxUnits > 0) {
          const estTrips = Math.ceil(prodTargetQty / cartCap.maxUnits);
          const info = document.createElement("div");
          info.className = "pq-pharm-info";
          const txt = document.createElement("span");
          txt.textContent = `ℹ 將自動分 ${estTrips} 趟完成（每趟載 ${cartCap.maxUnits} 份，做完自動回城存成品至倉庫再裝車繼續）`;
          const capBtn = document.createElement("button");
          capBtn.type = "button";
          capBtn.className = "xp-btn small";
          capBtn.disabled = Boolean(runningKind);
          capBtn.textContent = `改為單趟 ${cartCap.maxUnits}`;
          capBtn.addEventListener("click", () => {
            prodTargetQty = Math.max(1, cartCap.maxUnits);
            prodStatusNotice = null;
            void enhanceCraftPanels(true);
          });
          info.append(txt, capBtn);
          cartBox.append(info);
        }
      }

      // Teammate map selector
      const partyRow = document.createElement("div");
      partyRow.className = "pq-pharm-party-row";
      const pLbl = document.createElement("span");
      pLbl.textContent = "目標地圖：";
      const pSel = document.createElement("select");
      pSel.className = "xp-input pq-pharm-select";
      pSel.disabled = Boolean(runningKind);
      pSel.setAttribute("aria-label", "選擇隊友地圖");
      const stayOpt = document.createElement("option");
      stayOpt.value = "";
      stayOpt.textContent = `不傳送（留在目前地圖：${mapNameById.get(liveSnapshot.mapId) || liveSnapshot.mapId}）`;
      pSel.append(stayOpt);
      for (const m of partyMembers) {
        const opt = document.createElement("option");
        opt.value = m.mapId;
        opt.textContent = `隊友 ${m.name}：${m.mapName}${m.running ? "（掛機中）" : ""}`;
        if (cartTargetMapId === m.mapId) opt.selected = true;
        pSel.append(opt);
      }
      pSel.addEventListener("change", () => {
        cartTargetMapId = pSel.value;
        void enhanceCraftPanels(true);
      });
      const refPartyBtn = document.createElement("button");
      refPartyBtn.type = "button";
      refPartyBtn.className = "xp-btn small";
      refPartyBtn.disabled = Boolean(runningKind) || partyLoading;
      refPartyBtn.textContent = partyLoading ? "讀取中…" : "更新隊伍";
      refPartyBtn.addEventListener("click", async () => {
        await fetchPartyMembers(true);
        void enhanceCraftPanels(true);
      });
      partyRow.append(pLbl, pSel, refPartyBtn);
      cartBox.append(partyRow);

      // Cart mode options
      const optGrid = document.createElement("div");
      optGrid.className = "pq-pharm-opts";
      const mkOpt = (checked, text, onChange) => {
        const lbl = document.createElement("label");
        lbl.className = "pq-pharm-check";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = checked;
        cb.disabled = Boolean(runningKind);
        cb.addEventListener("change", () => {
          onChange(cb.checked);
          prodStatusNotice = null;
          void enhanceCraftPanels(true);
        });
        lbl.append(cb, document.createTextNode(text));
        return lbl;
      };
      optGrid.append(
        mkOpt(prodAutoBuyShop, "先自動採買商店材料與工具並直接塞進手推車", (v) => { prodAutoBuyShop = v; }),
        mkOpt(prodUseStorage, "優先從倉庫取出材料裝車", (v) => { prodUseStorage = v; }),
        mkOpt(cartAutoDepositAfter, "做完自動回城將成品存回倉庫（超載自動多趟來回）", (v) => { cartAutoDepositAfter = v; }),
        mkOpt(cartKeepBagUnder50, "維持背包負重 < 50%（方便野外掛機自然回 SP）", (v) => { cartKeepBagUnder50 = v; }),
        mkOpt(cartAutoStartField, "抵達隊友地圖後自動開始掛機（接隊友增益＋自然回 SP）", (v) => { cartAutoStartField = v; }),
        mkOpt(cartAutoDrinkSp, "野外製作 SP 不足時自動喝背包 SP 藥水", (v) => { cartAutoDrinkSp = v; })
      );
      if (analysis.lines.some((l) => l.isManual)) {
        optGrid.append(mkOpt(prodAutoBuyManual, "缺製作說明書時自動購買（10萬–24萬 Z）", (v) => { prodAutoBuyManual = v; }));
      }
      cartBox.append(optGrid);

      const cartReady = Boolean(liveSnapshot.cart) && !liveSnapshot.vend;
      const canRunTrips = cartReady && analysis.canCraftNow && Boolean(cartCap && cartCap.maxUnits >= 1);
      const estTrips = cartCap && cartCap.maxUnits > 0 ? Math.ceil(prodTargetQty / cartCap.maxUnits) : 1;
      const actions = document.createElement("div");
      actions.className = "pq-pharm-actions";

      const fullBtn = document.createElement("button");
      fullBtn.type = "button";
      fullBtn.className = "xp-btn small pq-pharm-go-btn";
      fullBtn.disabled = Boolean(runningKind) || !canRunTrips;
      fullBtn.textContent = runningKind === "produce"
        ? "執行中…"
        : estTrips > 1
          ? `一鍵自動 ${estTrips} 趟（塞車↔存倉）`
          : "一鍵塞車→傳隊友圖→開做";
      fullBtn.addEventListener("click", () => { void runCartFieldProduce("full"); });

      const packOnlyBtn = document.createElement("button");
      packOnlyBtn.type = "button";
      packOnlyBtn.className = "xp-btn small";
      packOnlyBtn.disabled = Boolean(runningKind) || !canRunTrips;
      packOnlyBtn.textContent = estTrips > 1
        ? `僅塞單趟（${cartCap.maxUnits} 份）並傳隊友圖`
        : "僅塞車（並傳隊友圖等增益）";
      packOnlyBtn.addEventListener("click", () => { void runCartFieldProduce("pack_and_warp"); });

      const brewHereBtn = document.createElement("button");
      brewHereBtn.type = "button";
      brewHereBtn.className = "xp-btn small";
      brewHereBtn.disabled = Boolean(runningKind) || !cartReady;
      brewHereBtn.textContent = "在目前地圖用推車製作";
      brewHereBtn.addEventListener("click", () => { void runCartFieldProduce("brew_here"); });

      actions.append(fullBtn, packOnlyBtn, brewHereBtn);
      if (runningKind === "produce") {
        const stopBtn = document.createElement("button");
        stopBtn.type = "button";
        stopBtn.className = "xp-btn small pq-pharm-stop-btn";
        stopBtn.textContent = "停止自動化";
        stopBtn.addEventListener("click", () => {
          abortRequested = true;
          pushLog("produce", "正在中止…");
        });
        actions.append(stopBtn);
      }
      cartBox.append(actions);
      body.append(cartBox);
    } else {
      // Town / Kafra Storage mode options & actions
      const optGrid = document.createElement("div");
      optGrid.className = "pq-pharm-opts";
      const mkOpt = (checked, text, onChange) => {
        const lbl = document.createElement("label");
        lbl.className = "pq-pharm-check";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.checked = checked;
        cb.disabled = Boolean(runningKind);
        cb.addEventListener("change", () => {
          onChange(cb.checked);
          prodStatusNotice = null;
          void enhanceCraftPanels(true);
        });
        lbl.append(cb, document.createTextNode(text));
        return lbl;
      };
      optGrid.append(
        mkOpt(
          prodAutoBuyShop,
          analysis.isInstant
            ? "自動採買商店工具與材料（熔礦爐／鐵鎚等）"
            : recipe.skill === "SA_CREATECON"
              ? "自動採買商店材料（大卷軸等）"
              : "自動採買商店材料與工具（藥缽／空瓶／空試管／藥水等）",
          (v) => { prodAutoBuyShop = v; }
        )
      );
      if (analysis.lines.some((l) => l.isManual)) {
        optGrid.append(mkOpt(prodAutoBuyManual, "缺製作說明書時自動購買（10萬–24萬 Z）", (v) => { prodAutoBuyManual = v; }));
      }
      optGrid.append(
        mkOpt(
          prodUseStorage,
          analysis.isInstant
            ? "優先使用倉庫並自動分批領料／成品存倉"
            : "優先使用倉庫並搭配倉庫來回（超重自動分批買＋存倉）",
          (v) => { prodUseStorage = v; }
        )
      );
      if (!analysis.isInstant) {
        optGrid.append(mkOpt(prodSelfBuffs, "坐下批次時自動補放對自己的輔助增益", (v) => { prodSelfBuffs = v; }));
      }
      optGrid.append(mkOpt(prodReturnOrigin, "採買完自動傳回原本城鎮", (v) => { prodReturnOrigin = v; }));
      body.append(optGrid);

      const actions = document.createElement("div");
      actions.className = "pq-pharm-actions";
      const goBtn = document.createElement("button");
      goBtn.type = "button";
      goBtn.className = "xp-btn small pq-pharm-go-btn";
      goBtn.disabled = Boolean(runningKind) || Boolean(activeBatch) || !analysis.canCraftNow;
      goBtn.textContent = runningKind === "produce" ? "執行中…" : "一鍵自動採買並開始製作";
      goBtn.addEventListener("click", () => { void runProduceAutomation("buy_and_brew"); });
      actions.append(goBtn);

      const buyOnlyBtn = document.createElement("button");
      buyOnlyBtn.type = "button";
      buyOnlyBtn.className = "xp-btn small";
      buyOnlyBtn.disabled = Boolean(runningKind) || !analysis.hasAnyBuy || analysis.zenyShortfall > 0;
      buyOnlyBtn.textContent = "僅自動採買缺料";
      buyOnlyBtn.addEventListener("click", () => { void runProduceAutomation("buy_only"); });
      actions.append(buyOnlyBtn);

      if (runningKind === "produce") {
        const stopBtn = document.createElement("button");
        stopBtn.type = "button";
        stopBtn.className = "xp-btn small pq-pharm-stop-btn";
        stopBtn.textContent = "停止自動化";
        stopBtn.addEventListener("click", () => {
          abortRequested = true;
          pushLog("produce", "正在中止…");
        });
        actions.append(stopBtn);
      }
      body.append(actions);
    }

    if (prodRunLog.length > 0 && runningKind === "produce") {
      const logBox = document.createElement("div");
      logBox.className = "pq-pharm-log";
      logBox.textContent = prodRunLog[prodRunLog.length - 1];
      body.append(logBox);
    }
    if (prodStatusNotice?.text) {
      const note = document.createElement("div");
      note.className = `pq-pharm-notice is-${prodStatusNotice.tone || "ok"}`;
      note.textContent = prodStatusNotice.text;
      body.append(note);
    }
  }

  function renderArrowBox(panelInfo) {
    const { group, legend } = panelInfo;
    if (!liveSnapshot?.character || !hasArrowSkill()) {
      group.classList.remove("pq-pharm-replace-native");
      const old = group.querySelector(':scope > .pq-pharm-box[data-pq-pharm="arrow"]');
      if (old) old.remove();
      return;
    }

    group.classList.toggle("pq-pharm-replace-native", !arrowShowNative);

    const { box, head, body } = ensureShellWithPersistentSearch(
      group,
      legend,
      "arrow",
      "快速搜尋想要的箭矢或來源材料（如：火箭、地靈、銀箭）…",
      () => arrowSearch,
      (val) => {
        arrowSearch = val;
        arrowStatusNotice = null;
        void enhanceCraftPanels(true);
      }
    );

    const allArrows = craftCatalogCache.arrowRecipes || [];
    const filtered = filterArrowRecipes(allArrows, arrowSearch, liveSnapshot, liveStorage, craftCatalogCache, {
      useStorage: arrowUseStorage,
      onlyAvailable: arrowOnlyAvail,
    });

    if (filtered.length > 0 && !filtered.some((r) => r.source === selectedArrowSource)) {
      selectedArrowSource = filtered[0].source;
    } else if (!selectedArrowSource && allArrows.length > 0) {
      selectedArrowSource = allArrows[0].source;
    }
    const recipe = filtered.find((r) => r.source === selectedArrowSource)
      || allArrows.find((r) => r.source === selectedArrowSource)
      || allArrows[0];

    const maxQtyCap = arrowUseStorage ? CRAFT_LOOP_MAX : CRAFT_BATCH_MAX;
    if (arrowTargetQty > maxQtyCap) arrowTargetQty = maxQtyCap;
    if (arrowTargetQty < 1) arrowTargetQty = 1;

    const analysis = analyzeArrowRecipe(liveSnapshot, liveStorage, craftCatalogCache, recipe, arrowTargetQty, {
      useStorage: arrowUseStorage,
      autoBuyShop: arrowAutoBuyShop,
    });
    const route = planPharmacyShoppingRoute(analysis, liveSnapshot.mapId, craftCatalogCache.towns || {});
    const activeBatch = liveSnapshot.craftBatch || null;
    const weightInfo = estimateBagWeight(liveSnapshot, allWeightsCache);

    const manualArrow = computeManualArrowLimit(liveSnapshot, recipe);

    const sig = JSON.stringify([
      liveCharId,
      arrowSearch,
      arrowOnlyAvail,
      recipe.source,
      arrowTargetQty,
      arrowAutoBuyShop,
      arrowUseStorage,
      arrowQuiver,
      arrowSelfBuffs,
      arrowReturnOrigin,
      arrowSellIds,
      arrowShowNative,
      runningKind,
      storageLoading,
      Boolean(liveStorage),
      liveSnapshot.mapId,
      liveSnapshot.activity,
      liveSnapshot.character.zeny,
      Math.floor(Number(liveSnapshot.character.sp) || 0),
      manualArrow.maxQty,
      manualArrow.reason,
      Math.round(weightInfo.weightPct),
      activeBatch ? [activeBatch.itemId, activeBatch.remaining, activeBatch.made] : null,
      analysis.line.bag,
      analysis.line.stored,
      analysis.line.willBuyQty,
      analysis.line.subtotal,
      arrowStatusNotice,
      arrowRunLog,
      filtered.length,
    ]);
    if (box.dataset.pqPharmSig === sig && body.firstElementChild) return;
    box.dataset.pqPharmSig = sig;

    // Header
    head.replaceChildren();
    const titleWrap = document.createElement("div");
    titleWrap.className = "pq-pharm-title-wrap";
    const title = document.createElement("strong");
    title.textContent = "製作箭矢自動化";
    const badge = document.createElement("span");
    badge.className = `pq-pharm-badge${runningKind === "arrow" ? " is-run" : activeBatch?.arrow ? " is-batch" : ""}`;
    badge.textContent = runningKind === "arrow"
      ? "執行中…"
      : activeBatch?.arrow
        ? `批次製箭中（剩 ${activeBatch.remaining}）`
        : "快搜箭矢・自動採買";
    titleWrap.append(title, badge);

    const headRight = document.createElement("div");
    headRight.className = "pq-pharm-head-btns";
    const reloadStorBtn = document.createElement("button");
    reloadStorBtn.type = "button";
    reloadStorBtn.className = "xp-btn small";
    reloadStorBtn.disabled = Boolean(runningKind) || storageLoading;
    reloadStorBtn.textContent = storageLoading ? "讀取倉庫…" : (liveStorage ? "更新倉庫" : "讀取倉庫");
    reloadStorBtn.addEventListener("click", async () => {
      await fetchFreshStorage(true);
      void enhanceCraftPanels(true);
    });
    const toggleBtn = document.createElement("button");
    toggleBtn.type = "button";
    toggleBtn.className = "xp-btn small";
    toggleBtn.textContent = arrowShowNative ? "隱藏原生" : "原生清單";
    toggleBtn.addEventListener("click", () => {
      arrowShowNative = !arrowShowNative;
      void enhanceCraftPanels(true);
    });
    headRight.append(reloadStorBtn, toggleBtn);
    head.append(titleWrap, headRight);

    // Body
    body.replaceChildren();

    const filterRow = document.createElement("div");
    filterRow.className = "pq-pharm-filter-row";
    const availLbl = document.createElement("label");
    availLbl.className = "pq-pharm-check";
    const availCb = document.createElement("input");
    availCb.type = "checkbox";
    availCb.checked = arrowOnlyAvail;
    availCb.disabled = Boolean(runningKind);
    availCb.addEventListener("change", () => {
      arrowOnlyAvail = availCb.checked;
      void enhanceCraftPanels(true);
    });
    availLbl.append(availCb, document.createTextNode(`只看持有／商店可買（符合 ${filtered.length} / ${allArrows.length} 項）`));
    filterRow.append(availLbl);
    body.append(filterRow);

    if (filtered.length === 0) {
      const empty = document.createElement("div");
      empty.className = "pq-pharm-muted";
      empty.textContent = arrowSearch.trim()
        ? `找不到符合「${arrowSearch.trim()}」的箭矢配方。`
        : "目前背包與倉庫沒有可製箭材料，可取消上方勾選或輸入箭矢名稱反查材料。";
      body.append(empty);
      return;
    }

    if (arrowSearch.trim()) {
      const chipWrap = document.createElement("div");
      chipWrap.className = "pq-pharm-chips";
      for (const r of filtered.slice(0, 8)) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = `xp-btn small pq-pharm-chip${r.source === recipe.source ? " is-active" : ""}`;
        chip.disabled = Boolean(runningKind);
        chip.textContent = `${r.sourceName} → ${r.make.map((m) => `${m.name}×${m.qty}`).join("+")}`;
        chip.addEventListener("click", () => {
          selectedArrowSource = r.source;
          arrowStatusNotice = null;
          void enhanceCraftPanels(true);
        });
        chipWrap.append(chip);
      }
      body.append(chipWrap);
    }

    // Selector + qty + presets
    const ctrlRow = document.createElement("div");
    ctrlRow.className = "pq-pharm-ctrl-row";

    const sel = document.createElement("select");
    sel.className = "xp-input pq-pharm-select";
    sel.disabled = Boolean(runningKind);
    sel.setAttribute("aria-label", "選擇製作箭矢材料");
    for (const r of filtered) {
      const bag = countBagUsable(liveSnapshot, r.source);
      const stor = arrowUseStorage && liveStorage ? countStorageUsable(liveStorage, r.source) : 0;
      const isShop = Boolean(craftCatalogCache.shops?.[String(r.source)]);
      const opt = document.createElement("option");
      opt.value = String(r.source);
      const outTxt = r.make.map((m) => `${m.name}×${m.qty}`).join("、");
      const tag = bag + stor > 0 ? `有 ${bag + stor}` : (isShop ? "商店可買" : "無庫存");
      opt.textContent = `${r.sourceName}（${tag}）→ ${outTxt}`;
      if (r.source === recipe.source) opt.selected = true;
      sel.append(opt);
    }
    sel.addEventListener("change", () => {
      selectedArrowSource = Number(sel.value);
      arrowStatusNotice = null;
      void enhanceCraftPanels(true);
    });

    const qtyWrap = document.createElement("div");
    qtyWrap.className = "pq-pharm-qty-wrap";
    const qtyLbl = document.createElement("span");
    qtyLbl.textContent = "次數";
    const qtyIn = document.createElement("input");
    qtyIn.type = "number";
    qtyIn.min = "1";
    qtyIn.max = String(maxQtyCap);
    qtyIn.className = "xp-input pq-pharm-qty-in";
    qtyIn.value = String(arrowTargetQty);
    qtyIn.disabled = Boolean(runningKind);
    qtyIn.setAttribute("aria-label", "製作箭矢批次次數");
    qtyIn.addEventListener("change", () => {
      arrowTargetQty = Math.max(1, Math.min(maxQtyCap, Math.floor(Number(qtyIn.value) || 1)));
      arrowStatusNotice = null;
      void enhanceCraftPanels(true);
    });
    qtyWrap.append(qtyLbl, qtyIn);

    const presetsWrap = document.createElement("div");
    presetsWrap.className = "pq-pharm-presets";
    for (const n of [10, 50, 100, 500]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `xp-btn small pq-pharm-preset${arrowTargetQty === n ? " is-active" : ""}`;
      b.disabled = Boolean(runningKind);
      b.textContent = String(n);
      b.addEventListener("click", () => {
        arrowTargetQty = Math.min(maxQtyCap, n);
        arrowStatusNotice = null;
        void enhanceCraftPanels(true);
      });
      presetsWrap.append(b);
    }
    if (analysis.line.haveTotal > 0) {
      const capped = Math.min(maxQtyCap, analysis.line.haveTotal);
      const maxBtn = document.createElement("button");
      maxBtn.type = "button";
      maxBtn.className = `xp-btn small pq-pharm-preset${arrowTargetQty === capped ? " is-active" : ""}`;
      maxBtn.disabled = Boolean(runningKind);
      maxBtn.textContent = `全做(${capped})`;
      maxBtn.addEventListener("click", () => {
        arrowTargetQty = capped;
        arrowStatusNotice = null;
        void enhanceCraftPanels(true);
      });
      presetsWrap.append(maxBtn);
    }
    ctrlRow.append(sel, qtyWrap, presetsWrap);
    body.append(ctrlRow);

    // Source & output preview
    const matBox = document.createElement("div");
    matBox.className = "pq-pharm-mat-list";
    const l = analysis.line;
    const row1 = document.createElement("div");
    row1.className = "pq-pharm-mat-row";
    const nEl = document.createElement("span");
    nEl.className = "pq-pharm-mat-name";
    nEl.textContent = `材料：${l.name}`;
    const cEl = document.createElement("span");
    cEl.className = "pq-pharm-mat-cnt";
    cEl.textContent = arrowUseStorage && liveStorage
      ? `有 ${l.bag}+倉${l.stored} / 需 ${l.needed}`
      : `有 ${l.bag} / 需 ${l.needed}`;
    const sEl = document.createElement("span");
    sEl.className = "pq-pharm-mat-src";
    if (l.shortfall === 0) {
      sEl.classList.add("is-ok");
      sEl.textContent = "✓ 齊全";
    } else if (l.willBuyQty > 0) {
      const place = l.shopChoice.general ? "通用商店" : (l.shopChoice.townName || l.shopChoice.town);
      sEl.classList.add("is-shop");
      sEl.textContent = `買 ${l.willBuyQty.toLocaleString()}（${place} · ${l.subtotal.toLocaleString()} Z）`;
    } else if (l.shopBuyable) {
      sEl.classList.add("is-warn");
      sEl.textContent = `缺 ${l.shortfall}（未勾自動採買）`;
    } else {
      sEl.classList.add("is-danger");
      sEl.textContent = `缺 ${l.shortfall}（非商店掉落物）`;
    }
    row1.append(nEl, cEl, sEl);

    const row2 = document.createElement("div");
    row2.className = "pq-pharm-mat-row";
    const outLbl = document.createElement("span");
    outLbl.className = "pq-pharm-mat-name";
    outLbl.textContent = "預計產出";
    const outVal = document.createElement("span");
    outVal.className = "pq-pharm-mat-src is-ok";
    outVal.textContent = analysis.outputs.map((o) => `${o.name} ×${o.totalQty.toLocaleString()}`).join("、");
    row2.append(outLbl, outVal);
    matBox.append(row1, row2);
    body.append(matBox);

    // Summary
    const sumRow = document.createElement("div");
    sumRow.className = "pq-pharm-summary";
    const routeTxt = route.length
      ? `採買路線：${route.map((s) => `${s.townName}(${s.items.length}項)`).join(" → ")}`
      : (l.shortfall === 0 ? "材料齊全，免傳送採買" : "此來源需透過打怪取得");
    sumRow.textContent = `成功率 100% · 每次 SP 10 · 採買費 ${analysis.totalBuyZeny.toLocaleString()} Z（持有 ${analysis.currentZeny.toLocaleString()} Z） · ${routeTxt}`;
    body.append(sumRow);

    if (analysis.anyEquippedConflict) {
      const warn = document.createElement("div");
      warn.className = "pq-pharm-warn";
      warn.textContent = "⚠ 箭矢欄正裝備同種箭矢，已自動停用存倉／打包箭矢筒／賣出以免併入裝備欄。";
      body.append(warn);
    } else if (analysis.zenyShortfall > 0) {
      const warn = document.createElement("div");
      warn.className = "pq-pharm-warn";
      warn.textContent = `⚠ Zeny 不足：還差 ${analysis.zenyShortfall.toLocaleString()} Z`;
      body.append(warn);
    }

    // Manual instant arrow craft bar (direct `makeArrow` with bag material & current SP)
    const arrowManualBar = document.createElement("div");
    arrowManualBar.className = "pq-pharm-manual-bar";
    const amTitle = document.createElement("span");
    amTitle.className = "pq-pharm-manual-lbl";
    amTitle.textContent = "手動即時製作";
    arrowManualBar.append(amTitle);

    const amBtns = document.createElement("div");
    amBtns.className = "pq-pharm-manual-btns";
    const amOneBtn = document.createElement("button");
    amOneBtn.type = "button";
    amOneBtn.className = "xp-btn small pq-pharm-manual-btn";
    amOneBtn.disabled = Boolean(runningKind) || Boolean(activeBatch) || manualArrow.maxQty < 1;
    amOneBtn.textContent = "手動 ×1";
    amOneBtn.title = manualArrow.maxQty >= 1
      ? `立即用背包「${recipe.sourceName}」×1 與 SP 10 製作箭矢（不傳送、不採買）`
      : (manualArrow.reason || "目前無法手動製作");
    amOneBtn.addEventListener("click", () => { void runManualArrow(1); });
    amBtns.append(amOneBtn);

    if (manualArrow.maxQty > 1) {
      const targetManual = Math.min(arrowTargetQty, manualArrow.maxQty);
      if (targetManual > 1 && targetManual < manualArrow.maxQty) {
        const amQtyBtn = document.createElement("button");
        amQtyBtn.type = "button";
        amQtyBtn.className = "xp-btn small pq-pharm-manual-btn";
        amQtyBtn.disabled = Boolean(runningKind) || Boolean(activeBatch);
        amQtyBtn.textContent = `手動 ×${targetManual}`;
        amQtyBtn.title = `立即製作 ${targetManual} 次（消耗 SP ${targetManual * MAKE_ARROW_SP}）`;
        amQtyBtn.addEventListener("click", () => { void runManualArrow(targetManual); });
        amBtns.append(amQtyBtn);
      }
      const amMaxBtn = document.createElement("button");
      amMaxBtn.type = "button";
      amMaxBtn.className = "xp-btn small pq-pharm-manual-btn";
      amMaxBtn.disabled = Boolean(runningKind) || Boolean(activeBatch);
      amMaxBtn.textContent = `手動全做 ×${manualArrow.maxQty}`;
      amMaxBtn.title = `立即以目前背包材料與 SP 製作上限 ${manualArrow.maxQty} 次（單次最高 100）`;
      amMaxBtn.addEventListener("click", () => { void runManualArrow(manualArrow.maxQty); });
      amBtns.append(amMaxBtn);
    }
    arrowManualBar.append(amBtns);

    const amHint = document.createElement("span");
    amHint.className = "pq-pharm-manual-hint";
    amHint.textContent = manualArrow.maxQty > 0
      ? `任何地點可做，不傳送・不採買（最多 ${manualArrow.maxQty} 次，耗 SP ${manualArrow.maxQty * MAKE_ARROW_SP}）`
      : `${manualArrow.reason || "背包材料或 SP 不足"}`;
    arrowManualBar.append(amHint);
    body.append(arrowManualBar);

    // Options
    const optGrid = document.createElement("div");
    optGrid.className = "pq-pharm-opts";
    const mkOpt = (checked, disabled, text, onChange) => {
      const lbl = document.createElement("label");
      lbl.className = `pq-pharm-check${disabled ? " is-disabled" : ""}`;
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = checked && !disabled;
      cb.disabled = Boolean(runningKind) || disabled;
      cb.addEventListener("change", () => {
        onChange(cb.checked);
        arrowStatusNotice = null;
        void enhanceCraftPanels(true);
      });
      lbl.append(cb, document.createTextNode(text));
      return lbl;
    };
    optGrid.append(
      mkOpt(arrowAutoBuyShop, !l.shopBuyable, l.shopBuyable ? "自動採買商店材料（若庫存不足）" : "自動採買商店材料（此來源商店無售）", (v) => { arrowAutoBuyShop = v; }),
      mkOpt(arrowUseStorage, analysis.anyEquippedConflict, "優先使用倉庫並搭配倉庫來回（負重 50% 自動存倉／缺料自動領倉）", (v) => { arrowUseStorage = v; }),
      mkOpt(arrowQuiver, !analysis.quiverable, analysis.quiverable ? "每 500 支自動做成箭矢筒" : "做成箭矢筒（產出箭矢無箭矢筒或正裝備中）", (v) => { arrowQuiver = v; }),
      mkOpt(arrowSelfBuffs, false, "坐下製作時自動補放對自己的輔助增益", (v) => { arrowSelfBuffs = v; }),
      mkOpt(arrowReturnOrigin, false, "採買完自動傳回原本城鎮", (v) => { arrowReturnOrigin = v; })
    );

    // Per-arrow auto-sell checkboxes
    const sellableOutputs = analysis.outputs.filter((o) => !o.noSell);
    if (sellableOutputs.length > 0) {
      const sellRow = document.createElement("div");
      sellRow.className = "pq-pharm-sell-row";
      const sellLbl = document.createElement("span");
      sellLbl.className = "pq-pharm-mat-cnt";
      sellLbl.textContent = "做完賣商店：";
      sellRow.append(sellLbl);
      for (const o of sellableOutputs) {
        const isChecked = arrowSellIds.includes(o.itemId);
        sellRow.append(
          mkOpt(
            isChecked,
            o.isEquippedAmmo,
            `${o.name}（${o.sellPrice} Z）`,
            (checked) => {
              arrowSellIds = checked
                ? [...new Set([...arrowSellIds, o.itemId])]
                : arrowSellIds.filter((x) => x !== o.itemId);
            }
          )
        );
      }
      optGrid.append(sellRow);
    }
    body.append(optGrid);

    // Actions
    const actions = document.createElement("div");
    actions.className = "pq-pharm-actions";
    const goBtn = document.createElement("button");
    goBtn.type = "button";
    goBtn.className = "xp-btn small pq-pharm-go-btn";
    goBtn.disabled = Boolean(runningKind) || Boolean(activeBatch) || !analysis.canCraftNow;
    goBtn.textContent = runningKind === "arrow" ? "執行中…" : "一鍵自動採買並開始製作箭矢";
    goBtn.addEventListener("click", () => { void runArrowAutomation("buy_and_brew"); });
    actions.append(goBtn);

    if (l.shopBuyable) {
      const buyBtn = document.createElement("button");
      buyBtn.type = "button";
      buyBtn.className = "xp-btn small";
      buyBtn.disabled = Boolean(runningKind) || !analysis.hasAnyBuy || analysis.zenyShortfall > 0;
      buyBtn.textContent = "僅自動採買材料";
      buyBtn.addEventListener("click", () => { void runArrowAutomation("buy_only"); });
      actions.append(buyBtn);
    }
    if (runningKind === "arrow") {
      const stopBtn = document.createElement("button");
      stopBtn.type = "button";
      stopBtn.className = "xp-btn small pq-pharm-stop-btn";
      stopBtn.textContent = "停止自動化";
      stopBtn.addEventListener("click", () => {
        abortRequested = true;
        pushLog("arrow", "正在中止…");
      });
      actions.append(stopBtn);
    }
    body.append(actions);

    if (arrowRunLog.length > 0 && runningKind === "arrow") {
      const logBox = document.createElement("div");
      logBox.className = "pq-pharm-log";
      logBox.textContent = arrowRunLog[arrowRunLog.length - 1];
      body.append(logBox);
    }
    if (arrowStatusNotice?.text) {
      const note = document.createElement("div");
      note.className = `pq-pharm-notice is-${arrowStatusNotice.tone || "ok"}`;
      note.textContent = arrowStatusNotice.text;
      body.append(note);
    }
  }

  let observer = null;

  function applyCraftEnhanceSync(fresh) {
    if (!fresh || (!fresh.produce && !fresh.arrow)) return;
    enhancing = true;
    try {
      if (fresh.produce) renderProduceBox(fresh.produce);
      if (fresh.arrow) renderArrowBox(fresh.arrow);
    } finally {
      if (observer) observer.takeRecords();
      enhancing = false;
    }
  }

  function enhanceCraftPanels(force = false, initialFound = null) {
    if (enhancing) return;
    const found = initialFound || findCraftGroups();
    if (!found.produce && !found.arrow) return;

    if (!liveSnapshot?.character || !liveCharId || !liveStorage) void ensureFallbackData();

    if (craftCatalogCache?.produceRecipes && craftCatalogCache?.arrowRecipes) {
      applyCraftEnhanceSync(found);
      return;
    }

    void ensureCatalog().then((ok) => {
      if (!ok || enhancing) return;
      const fresh = findCraftGroups();
      if (fresh.produce || fresh.arrow) applyCraftEnhanceSync(fresh);
    });
  }

  function scheduleEnhance(immediate = false) {
    if (enhancing) return;
    if (immediate) {
      if (scheduleTimer) {
        window.clearTimeout(scheduleTimer);
        scheduleTimer = 0;
      }
      enhanceCraftPanels(false);
      return;
    }
    if (scheduleTimer) return;
    scheduleTimer = window.setTimeout(() => {
      scheduleTimer = 0;
      enhanceCraftPanels(false);
    }, 16);
  }

  if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.pq_cat_meta_v1) {
        craftCatalogCache = null;
        allWeightsCache = null;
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
      if (msg.snapshot.character && typeof msg.snapshot.character === "object") {
        let nextSnap = msg.snapshot;
        if (!charChanged && liveSnapshot) {
          for (const k of ["config", "profiles", "stats"]) {
            if (nextSnap[k] === undefined && liveSnapshot[k] !== undefined) {
              if (nextSnap === msg.snapshot) nextSnap = { ...nextSnap };
              nextSnap[k] = liveSnapshot[k];
            }
          }
        }
        liveSnapshot = nextSnap;
      } else if (liveSnapshot && !charChanged) {
        liveSnapshot = { ...liveSnapshot, ...msg.snapshot };
      }
      if (nextId) liveCharId = nextId;
      if (charChanged) {
        selectedProduceId = null;
        selectedArrowSource = null;
        prodSearch = "";
        arrowSearch = "";
        prodSkillCat = "all";
        prodExtraElement = null;
        prodExtraStars = 0;
        arrowSellIds = [];
        prodStatusNotice = null;
        arrowStatusNotice = null;
        prodRunLog = [];
        arrowRunLog = [];
      }
      const found = findCraftGroups();
      if (found.produce || found.arrow) scheduleEnhance();
    }
  });

  try {
    window.postMessage({ source: "ro-vault-ctx-req", type: "sync" }, window.location.origin);
  } catch {}

  observer = new MutationObserver((mutations) => {
    if (enhancing) return;
    const found = findCraftGroups();
    if (!found.produce && !found.arrow) return;
    const needProduce = found.produce && !found.produce.group.querySelector(':scope > .pq-pharm-box[data-pq-pharm="produce"]');
    const needArrow = found.arrow && !found.arrow.group.querySelector(':scope > .pq-pharm-box[data-pq-pharm="arrow"]');
    if (needProduce || needArrow) {
      enhanceCraftPanels(false, found);
      return;
    }
    for (const m of mutations) {
      const t = m.target;
      if (!t || t.nodeType !== 1) continue;
      if (t.closest?.('[data-pq-pharm], [data-pq-sk], [data-pq-pet], [data-pq-bag-cfg], [data-pq-char], #pq-ctx-menu, #pq-ctx-toast')) continue;
      if (m.type === "childList") {
        const nodes = [...m.addedNodes, ...m.removedNodes];
        if (nodes.length > 0 && nodes.every((n) => n.nodeType === 1 && n.hasAttribute?.("data-pq-pharm"))) continue;
      }
      if ((found.produce && found.produce.group.contains(t)) || (found.arrow && found.arrow.group.contains(t))) {
        enhanceCraftPanels(false, found);
        return;
      }
    }
  });

  observer.observe(document.body || document.documentElement, {
    childList: true,
    subtree: true,
    characterData: false,
  });

  // Preload craft catalog eagerly so entering 「職業」 renders synchronously before paint.
  void ensureCatalog();
  const initFound = findCraftGroups();
  if (initFound.produce || initFound.arrow) enhanceCraftPanels(false, initFound);
})(typeof globalThis !== "undefined" ? globalThis : this);
